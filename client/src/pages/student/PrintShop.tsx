import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ArrowLeft,
  ArrowRight,
  BadgeCheck,
  Banknote,
  Check,
  ChevronDown,
  Clock3,
  CreditCard,
  FileCheck2,
  FileUp,
  Layers,
  Lock,
  Minus,
  Palette,
  Plus,
  Printer,
  Search,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Timer,
  Trash2,
  UploadCloud,
  Wand2,
  X,
} from 'lucide-react';
import { api, ApiError } from '../../lib/api';
import type { PrintConfig, PrintPricing, Product, ShopDetail, Slot, UploadAnalysis } from '../../lib/types';
import { fileSize, formatSlot, formatTime, money, queueMeta } from '../../lib/format';
import { errorMessage } from '../../lib/errors';
import { findScheduleConflict } from '../../lib/schedule';
import { calculateClientPrice, perPageRate, resolveClientPageRange, type PrintOptions } from '../../lib/print';
import { ShopIcon, ProductIcon } from '../../components/ShopIcon';
import { SlotPicker, SlotConflictAlert } from '../../components/SlotPicker';
import { useToast } from '../../context/ToastContext';
import {
  Alert,
  Badge,
  Button,
  Card,
  EmptyState,
  PageSkeleton,
  ProgressBar,
  QueueBadge,
  SectionHeader,
  Toggle,
  cn,
} from '../../components/ui';

type PaymentMethod = 'upi' | 'card' | 'cash';

const PAYMENT_OPTIONS: { value: PaymentMethod; label: string; hint: string; icon: typeof Smartphone }[] = [
  { value: 'upi', label: 'UPI', hint: 'Simulated instant payment', icon: Smartphone },
  { value: 'card', label: 'Card', hint: 'Demo card gateway', icon: CreditCard },
  { value: 'cash', label: 'Pay at counter', hint: 'Collected on pickup', icon: Banknote },
];

interface PrintSubmitResponse {
  order: {
    orderId: string;
    orderNo: string;
    pickupToken: string;
    estimatedReadyAt: string;
    totalCents: number;
    printCostCents: number;
    pricing: PrintPricing;
  };
}

export function PrintShop() {
  const { slug = '' } = useParams();
  const navigate = useNavigate();
  const toast = useToast();
  const queryClient = useQueryClient();

  const [upload, setUpload] = useState<UploadAnalysis | null>(null);
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);
  const [pageRange, setPageRange] = useState('');
  const [copies, setCopies] = useState(1);
  const [paperSize, setPaperSize] = useState<'A4' | 'A3'>('A4');
  const [colorMode, setColorMode] = useState<'bw' | 'color'>('bw');
  const [sided, setSided] = useState<'single' | 'double'>('single');
  const [binding, setBinding] = useState(false);
  const [stationery, setStationery] = useState<Record<string, number>>({});
  const [selectedSlot, setSelectedSlot] = useState<Slot | null>(null);
  const [suggestedSlots, setSuggestedSlots] = useState<Slot[]>([]);
  const [payment, setPayment] = useState<PaymentMethod>('upi');
  const [notes, setNotes] = useState('');
  const [simulateFailure, setSimulateFailure] = useState(false);
  const [showMobileCheckout, setShowMobileCheckout] = useState(false);

  const query = useQuery({
    queryKey: ['shop', slug],
    queryFn: () => api.get<ShopDetail>(`/shops/${slug}`),
    refetchInterval: 45_000,
    enabled: Boolean(slug),
  });

  const detail = query.data;
  const shop = detail?.shop;
  const config = detail?.printConfig ?? null;
  const deskClosed = !shop?.isOpen || shop?.queue?.status === 'closed';

  useEffect(() => {
    const slots = detail?.slots ?? [];
    if (!slots.length) return;
    setSelectedSlot((current) => {
      const fresh = current ? slots.find((slot) => slot.id === current.id) : undefined;
      if (fresh && fresh.remaining > 0) return fresh;
      return slots.find((slot) => slot.remaining > 0) ?? null;
    });
  }, [detail]);

  const resolved = upload
    ? resolveClientPageRange(pageRange, upload.pages)
    : { count: 0, normalized: '', error: null };
  const options: PrintOptions = {
    selectedPages: resolved.count,
    copies,
    paperSize,
    colorMode,
    sided,
    binding,
  };
  const pricing = config && resolved.count > 0 && !resolved.error ? calculateClientPrice(config, options) : null;

  const products = detail?.products ?? [];
  const stationeryProducts = products.filter((product) => product.kind === 'stationery');
  const stationeryLines = stationeryProducts
    .filter((product) => (stationery[product.id] ?? 0) > 0)
    .map((product) => ({ product, quantity: stationery[product.id] }));
  const stationeryTotal = stationeryLines.reduce((sum, line) => sum + line.product.priceCents * line.quantity, 0);
  const grandTotal = (pricing?.totalCents ?? 0) + stationeryTotal;
  const conflict = selectedSlot
    ? findScheduleConflict(selectedSlot.startsAt, selectedSlot.date, detail?.schedule ?? [])
    : null;

  async function uploadFile(file: File) {
    if (!shop || !config) return;
    setUploadError(null);
    const extension = file.name.split('.').pop()?.toLowerCase();
    if (extension !== 'pdf' && extension !== 'docx') {
      setUploadError('Choose a PDF or DOCX document. Other formats are rejected by the print desk.');
      return;
    }
    if (file.size > config.maxFileMb * 1024 * 1024) {
      setUploadError(`This shop accepts files up to ${config.maxFileMb} MB.`);
      return;
    }
    setUploading(true);
    setUpload(null);
    try {
      const formData = new FormData();
      formData.append('document', file);
      formData.append('shopId', shop.id);
      const data = await api.upload<{ upload: UploadAnalysis }>('/print/analyze', formData);
      setUpload(data.upload);
      setPageRange('');
      setUploadError(null);
      toast.success('Document analysed', `${data.upload.pages} page${data.upload.pages === 1 ? '' : 's'} detected and staged privately.`);
    } catch (error) {
      setUploadError(errorMessage(error, 'The document could not be uploaded.'));
    } finally {
      setUploading(false);
      setDragging(false);
    }
  }

  function changeStationery(product: Product, delta: number) {
    setStationery((current) => {
      const next = { ...current };
      const ceiling = product.stock === null ? 10 : Math.min(10, product.stock);
      const value = Math.max(0, Math.min(ceiling, (next[product.id] ?? 0) + delta));
      if (value === 0) delete next[product.id];
      else next[product.id] = value;
      return next;
    });
  }

  const submit = useMutation({
    mutationFn: () =>
      api.post<PrintSubmitResponse>('/print/submit', {
        shopId: shop?.id,
        uploadId: upload?.id,
        slotId: selectedSlot?.id,
        pageRange: pageRange.trim(),
        copies,
        paperSize,
        colorMode,
        sided,
        binding,
        paymentMethod: payment,
        notes: notes.trim() || undefined,
        stationery: stationeryLines.map((line) => ({ productId: line.product.id, quantity: line.quantity })),
        simulatePaymentFailure: simulateFailure || undefined,
      }),
    onSuccess: (data) => {
      toast.success('Print request submitted', `${data.order.orderNo} is queued. Your private document is safely stored.`);
      queryClient.invalidateQueries({ queryKey: ['shop', slug] });
      queryClient.invalidateQueries({ queryKey: ['student-orders'] });
      queryClient.invalidateQueries({ queryKey: ['student-overview'] });
      navigate(`/app/orders/${data.order.orderId}`);
    },
    onError: (error) => {
      if (error instanceof ApiError && error.code === 'SLOT_FULL') {
        setSuggestedSlots((error.data.suggestedSlots as Slot[] | undefined) ?? []);
        setSelectedSlot(null);
        queryClient.invalidateQueries({ queryKey: ['shop', slug] });
        toast.error('Slot just filled up', 'Choose one of the alternative pickup windows.');
        return;
      }
      toast.error('Could not submit print request', errorMessage(error));
    },
  });

  const canSubmit = Boolean(
    !deskClosed && upload && selectedSlot && pricing && !resolved.error && !uploading && !submit.isPending,
  );

  if (query.isLoading) return <PageSkeleton />;
  if (query.error || !detail || !shop || !config) {
    return (
      <div className="space-y-4">
        <Link to="/app/explore" className="inline-flex items-center gap-1 text-[12px] font-semibold text-slate-500 hover:text-navy-900">
          <ArrowLeft className="h-3.5 w-3.5" /> Back to explore
        </Link>
        <Alert tone="red" title="This print shop is unavailable">{errorMessage(query.error)}</Alert>
      </div>
    );
  }

  const queue = shop.queue;
  const meta = queueMeta(queue?.status);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center gap-2 text-[12px] font-medium text-slate-400">
        <Link to="/app/explore" className="inline-flex items-center gap-1 hover:text-navy-900">
          <ArrowLeft className="h-3.5 w-3.5" /> Explore campus
        </Link>
        <span>/</span>
        <span className="text-slate-600">{shop.name}</span>
      </div>

      <Card className="overflow-hidden">
        <div className="flex flex-col gap-5 p-5 sm:p-6 lg:flex-row lg:items-center">
          <div className="flex items-start gap-4">
            <span className="flex h-16 w-16 shrink-0 items-center justify-center rounded-2xl border border-cyan-100 bg-cyan-50 text-cyan-700">
              <ShopIcon name={shop.icon} type="printing" className="h-7 w-7" />
            </span>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-2xl font-bold tracking-tight text-navy-900">{shop.name}</h1>
                <QueueBadge status={queue?.status} />
                {shop.isOpen && queue?.status !== 'closed' ? <Badge tone="green" dot>Open</Badge> : null}
              </div>
              <p className="mt-1 max-w-xl text-[13px] leading-relaxed text-slate-500">{shop.description}</p>
              <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] font-medium text-slate-400">
                <span className="inline-flex items-center gap-1"><Clock3 className="h-3.5 w-3.5" /> {shop.opensAt} – {shop.closesAt}</span>
                <span className="inline-flex items-center gap-1"><Lock className="h-3.5 w-3.5" /> Private encrypted-at-rest storage</span>
                <span className="inline-flex items-center gap-1"><BadgeCheck className="h-3.5 w-3.5" /> {config.maxFileMb} MB max</span>
              </div>
            </div>
          </div>
          <div className="grid flex-1 grid-cols-3 gap-2 lg:max-w-[360px]">
            <div className="rounded-xl bg-slate-50 px-3 py-2.5">
              <p className="text-[9px] font-bold uppercase tracking-wide text-slate-400">Queue</p>
              <p className="mt-1 text-[13px] font-bold text-navy-900">{queue?.loadPct ?? 0}%</p>
              <ProgressBar value={queue?.loadPct ?? 0} tone={meta.tone} className="mt-1.5" />
            </div>
            <div className="rounded-xl bg-slate-50 px-3 py-2.5">
              <p className="text-[9px] font-bold uppercase tracking-wide text-slate-400">ETA</p>
              <p className="mt-1 text-[13px] font-bold text-navy-900">{queue?.etaMinutes ?? shop.prepTimeMinutes} min</p>
              <p className="mt-0.5 text-[9px] text-slate-400">{queue?.pendingOrders ?? 0} in progress</p>
            </div>
            <div className="rounded-xl bg-slate-50 px-3 py-2.5">
              <p className="text-[9px] font-bold uppercase tracking-wide text-slate-400">Next slot</p>
              <p className="mt-1 text-[13px] font-bold text-navy-900">{queue?.nextSlots?.[0] ? formatTime(queue.nextSlots[0].startsAt) : '—'}</p>
              <p className="mt-0.5 text-[9px] text-slate-400">{queue?.nextSlots?.[0]?.remaining ?? 0} spaces left</p>
            </div>
          </div>
        </div>
      </Card>

      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_370px]">
        <div className="space-y-5">
          <div className="grid gap-2 sm:grid-cols-3">
            {[
              ['01', 'Upload document', 'PDF or DOCX, analysed instantly'],
              ['02', 'Choose print options', 'Pages, copies, paper, colour, binding'],
              ['03', 'Reserve & collect', 'Private storage, one-time QR pickup'],
            ].map(([step, title, hint], index) => (
              <div key={step} className={cn('rounded-xl border px-3.5 py-3', index === 0 ? 'border-cyan-200 bg-cyan-50/60' : 'border-slate-200 bg-white')}>
                <p className={cn('font-mono text-[10px] font-bold', index === 0 ? 'text-cyan-700' : 'text-slate-400')}>{step}</p>
                <p className="mt-1 text-[12px] font-bold text-navy-900">{title}</p>
                <p className="mt-0.5 text-[10.5px] leading-relaxed text-slate-500">{hint}</p>
              </div>
            ))}
          </div>

          <Card className="p-5">
            <SectionHeader
              title="Upload your document"
              description="Files are staged in a private directory and moved out of the temp area only when you submit."
              action={upload ? <Badge tone="green" dot>Analysed</Badge> : <Badge tone="slate">Step 1</Badge>}
            />

            {upload ? (
              <div className="rounded-2xl border border-cyan-200 bg-cyan-50/50 p-4">
                <div className="flex items-start gap-3">
                  <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-white text-cyan-700 ring-1 ring-cyan-200">
                    <FileCheck2 className="h-5 w-5" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[13px] font-bold text-navy-900">{upload.fileName}</p>
                    <p className="mt-0.5 text-[11px] text-slate-500">
                      {fileSize(upload.sizeBytes)} · {upload.pages} page{upload.pages === 1 ? '' : 's'} · {upload.kind.toUpperCase()}
                      {!upload.pageCountReliable ? ' · estimated page count' : ''}
                    </p>
                    <div className="mt-2 flex flex-wrap items-center gap-2">
                      <Badge tone="cyan"><Lock className="h-3 w-3" /> Staged privately</Badge>
                      <Badge tone="slate">Expires in 2 hours</Badge>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setUpload(null);
                      setPageRange('');
                      setUploadError(null);
                    }}
                    className="rounded-lg p-1.5 text-slate-400 transition hover:bg-white hover:text-rose-600"
                    aria-label="Remove uploaded document"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </div>
            ) : (
              <label
                onDragOver={(event) => {
                  event.preventDefault();
                  setDragging(true);
                }}
                onDragLeave={() => setDragging(false)}
                onDrop={(event) => {
                  event.preventDefault();
                  const file = event.dataTransfer.files?.[0];
                  if (file) void uploadFile(file);
                }}
                className={cn(
                  'flex cursor-pointer flex-col items-center justify-center rounded-2xl border-2 border-dashed px-6 py-10 text-center transition',
                  dragging ? 'border-cyan-400 bg-cyan-50/60' : 'border-slate-300 bg-slate-50/50 hover:border-cyan-300 hover:bg-cyan-50/30',
                  uploading && 'pointer-events-none opacity-70',
                )}
              >
                <input
                  type="file"
                  accept=".pdf,.docx,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
                  className="sr-only"
                  onChange={(event) => {
                    const file = event.target.files?.[0];
                    if (file) void uploadFile(file);
                    event.target.value = '';
                  }}
                />
                <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-white text-cyan-600 shadow-sm ring-1 ring-slate-200">
                  {uploading ? <UploadCloud className="h-5 w-5 animate-pulse" /> : <FileUp className="h-5 w-5" />}
                </span>
                <p className="mt-3 text-[13px] font-bold text-navy-900">{uploading ? 'Analysing document…' : 'Drop a PDF or DOCX here'}</p>
                <p className="mt-1 text-[11px] text-slate-500">or click to browse · up to {config.maxFileMb} MB · validated before pricing</p>
              </label>
            )}
            {uploadError ? <Alert tone="red" title="Upload rejected" className="mt-3">{uploadError}</Alert> : null}
          </Card>

          <Card className={cn('p-5', !upload && 'opacity-70')}>
            <SectionHeader
              title="Print options"
              description="Live pricing is recalculated by the server when you submit, so what you see is what gets charged."
              action={<Badge tone="slate">Step 2</Badge>}
            />
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label htmlFor="page-range" className="mb-1.5 block text-[11px] font-bold uppercase tracking-[0.14em] text-slate-400">
                  Page range
                </label>
                <input
                  id="page-range"
                  value={pageRange}
                  onChange={(event) => setPageRange(event.target.value)}
                  placeholder={upload ? `All pages (1-${upload.pages})` : 'Upload a document first'}
                  disabled={!upload}
                  className="h-11 w-full rounded-xl border border-slate-200 bg-white px-3.5 text-sm text-navy-900 shadow-sm placeholder:text-slate-400 focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-500/20 disabled:bg-slate-50"
                />
                <p className={cn('mt-1.5 text-[10.5px]', resolved.error ? 'font-medium text-rose-600' : 'text-slate-400')}>
                  {resolved.error || (upload ? `${resolved.count} of ${upload.pages} page${upload.pages === 1 ? '' : 's'} selected · use 1-5 or 2,4,6` : 'Example: 1-5, 8, 10-12')}
                </p>
              </div>
              <div>
                <p className="mb-1.5 text-[11px] font-bold uppercase tracking-[0.14em] text-slate-400">Copies</p>
                <div className="flex h-11 items-center gap-2 rounded-xl border border-slate-200 bg-white px-2 shadow-sm">
                  <button
                    type="button"
                    disabled={!upload || copies <= 1}
                    onClick={() => setCopies((value) => Math.max(1, value - 1))}
                    className="flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 text-slate-500 transition hover:bg-slate-50 disabled:opacity-40"
                    aria-label="Fewer copies"
                  >
                    <Minus className="h-3.5 w-3.5" />
                  </button>
                  <span className="flex-1 text-center text-[14px] font-bold text-navy-900">{copies}</span>
                  <button
                    type="button"
                    disabled={!upload || copies >= 20}
                    onClick={() => setCopies((value) => Math.min(20, value + 1))}
                    className="flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 text-slate-500 transition hover:bg-slate-50 disabled:opacity-40"
                    aria-label="More copies"
                  >
                    <Plus className="h-3.5 w-3.5" />
                  </button>
                </div>
                <p className="mt-1.5 text-[10.5px] text-slate-400">Maximum 20 copies per request.</p>
              </div>
            </div>

            <div className="mt-5 grid gap-4 sm:grid-cols-2">
              <OptionGroup
                label="Paper size"
                value={paperSize}
                onChange={(value) => setPaperSize(value as 'A4' | 'A3')}
                options={[
                  { value: 'A4', title: 'A4', hint: `${money(perPageRate(config, 'A4', colorMode))} / page` },
                  { value: 'A3', title: 'A3', hint: `${money(perPageRate(config, 'A3', colorMode))} / page` },
                ]}
              />
              <OptionGroup
                label="Ink"
                value={colorMode}
                onChange={(value) => setColorMode(value as 'bw' | 'color')}
                options={[
                  { value: 'bw', title: 'Black & white', hint: `${money(perPageRate(config, paperSize, 'bw'))} / page` },
                  { value: 'color', title: 'Colour', hint: `${money(perPageRate(config, paperSize, 'color'))} / page` },
                ]}
              />
              <OptionGroup
                label="Sides"
                value={sided}
                onChange={(value) => setSided(value as 'single' | 'double')}
                options={[
                  { value: 'single', title: 'Single-sided', hint: 'One page per sheet' },
                  { value: 'double', title: 'Duplex', hint: `Save ${config.duplexDiscountPct}%` },
                ]}
              />
              <div>
                <p className="mb-1.5 text-[11px] font-bold uppercase tracking-[0.14em] text-slate-400">Finishing</p>
                <div className={cn('rounded-xl border px-3.5 py-3', binding ? 'border-brand-300 bg-brand-50/50' : 'border-slate-200 bg-white')}>
                  <Toggle
                    checked={binding}
                    onChange={setBinding}
                    label="Spiral binding"
                    description={`${money(config.bindingCents)} per document`}
                  />
                </div>
              </div>
            </div>

            {pricing ? (
              <div className="mt-5 rounded-2xl border border-slate-200 bg-slate-50/70 p-4">
                <div className="flex items-center justify-between">
                  <p className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-[0.14em] text-slate-500">
                    <Sparkles className="h-3.5 w-3.5 text-cyan-500" /> Cost optimiser
                  </p>
                  <Badge tone="cyan">Live estimate</Badge>
                </div>
                <div className="mt-3 space-y-1.5 text-[12px]">
                  <div className="flex justify-between text-slate-500">
                    <span>{pricing.selectedPages} page{pricing.selectedPages === 1 ? '' : 's'} × {copies} cop{copies === 1 ? 'y' : 'ies'} × {money(pricing.perPageCents)}</span>
                    <span>{money(pricing.printSubtotalCents)}</span>
                  </div>
                  {pricing.duplexDiscountCents > 0 ? (
                    <div className="flex justify-between text-emerald-600"><span>Duplex discount</span><span>−{money(pricing.duplexDiscountCents)}</span></div>
                  ) : null}
                  {pricing.bindingCents ? (
                    <div className="flex justify-between text-slate-500"><span>Spiral binding</span><span>{money(pricing.bindingCents)}</span></div>
                  ) : null}
                  <div className="flex justify-between border-t border-slate-200 pt-1.5 text-[13px] font-bold text-navy-900">
                    <span>Print cost</span><span>{money(pricing.totalCents)}</span>
                  </div>
                </div>
                <div className="mt-3 grid gap-2 sm:grid-cols-2">
                  {pricing.duplexSavingsCents > 0 && sided === 'single' ? (
                    <button
                      type="button"
                      onClick={() => setSided('double')}
                      className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50/70 px-3 py-2 text-left text-[10.5px] font-medium text-emerald-800 transition hover:bg-emerald-50"
                    >
                      <Layers className="h-4 w-4 shrink-0" />
                      <span>Switch to duplex and save <strong>{money(pricing.duplexSavingsCents)}</strong></span>
                    </button>
                  ) : null}
                  {colorMode === 'color' && pricing.colorSavingsCents > 0 ? (
                    <button
                      type="button"
                      onClick={() => setColorMode('bw')}
                      className="flex items-center gap-2 rounded-xl border border-cyan-200 bg-cyan-50/70 px-3 py-2 text-left text-[10.5px] font-medium text-cyan-800 transition hover:bg-cyan-50"
                    >
                      <Palette className="h-4 w-4 shrink-0" />
                      <span>Black & white saves <strong>{money(pricing.colorSavingsCents)}</strong></span>
                    </button>
                  ) : null}
                  {pricing.duplexSavingsCents === 0 && pricing.colorSavingsCents === 0 ? (
                    <div className="flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2 text-[10.5px] font-medium text-slate-500">
                      <Wand2 className="h-4 w-4 shrink-0 text-slate-400" /> This is already the lowest-cost configuration.
                    </div>
                  ) : null}
                </div>
              </div>
            ) : null}
          </Card>

          {stationeryProducts.length ? (
            <Card className="p-5">
              <SectionHeader
                title="Add stationery"
                description="Pick up notebooks, pens or finishing supplies with the same QR pickup."
                action={<Badge tone="slate">Optional</Badge>}
              />
              <div className="grid gap-2.5 sm:grid-cols-2">
                {stationeryProducts.map((product) => {
                  const quantity = stationery[product.id] ?? 0;
                  const soldOut = !product.isAvailable || (product.stock !== null && product.stock <= 0);
                  return (
                    <div key={product.id} className={cn('flex items-center gap-3 rounded-xl border p-3', soldOut ? 'border-slate-200 bg-slate-50 opacity-60' : quantity ? 'border-brand-200 bg-brand-50/40' : 'border-slate-200 bg-white')}>
                      <ProductIcon icon={product.icon} className="h-10 w-10 text-lg" />
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-[12px] font-semibold text-navy-900">{product.name}</p>
                        <p className="text-[10.5px] text-slate-400">{money(product.priceCents)}{product.stock !== null ? ` · ${product.stock} left` : ''}</p>
                      </div>
                      {quantity ? (
                        <div className="flex items-center gap-1 rounded-lg border border-brand-200 bg-white p-0.5">
                          <button type="button" onClick={() => changeStationery(product, -1)} className="rounded p-1 text-brand-700 hover:bg-brand-50" aria-label={`Remove one ${product.name}`}><Minus className="h-3 w-3" /></button>
                          <span className="w-4 text-center text-[11px] font-bold text-brand-700">{quantity}</span>
                          <button type="button" onClick={() => changeStationery(product, 1)} disabled={soldOut || (product.stock !== null && quantity >= product.stock)} className="rounded p-1 text-brand-700 hover:bg-brand-50 disabled:opacity-40" aria-label={`Add one ${product.name}`}><Plus className="h-3 w-3" /></button>
                        </div>
                      ) : (
                        <Button size="sm" variant="secondary" disabled={soldOut} onClick={() => changeStationery(product, 1)}>Add</Button>
                      )}
                    </div>
                  );
                })}
              </div>
            </Card>
          ) : null}

          <Card className="flex items-start gap-3 bg-navy-950 p-5 text-white">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-white/10 text-cyan-300"><ShieldCheck className="h-4 w-4" /></span>
            <div>
              <p className="text-[12.5px] font-bold">Private by design</p>
              <p className="mt-1 text-[11.5px] leading-relaxed text-slate-400">
                Only you and the print desk can access this document. It is purged automatically 30 days after pickup, or immediately if you delete it from the order page.
              </p>
            </div>
          </Card>
        </div>

        {/* Checkout */}
        <div className="lg:sticky lg:top-24">
          <Card className="overflow-hidden">
            <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4">
              <div className="flex items-center gap-2">
                <Printer className="h-4 w-4 text-cyan-600" />
                <p className="text-[13px] font-bold text-navy-900">Checkout</p>
              </div>
              <Badge tone={canSubmit ? 'cyan' : 'slate'}>{upload ? `${resolved.count} pages` : 'No file'}</Badge>
            </div>

            <div className="space-y-4 px-5 py-4">
              <div>
                <div className="mb-2 flex items-center justify-between">
                  <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-slate-400">Pickup window</p>
                  {selectedSlot ? <span className="text-[10px] font-semibold text-brand-600">{formatSlot(selectedSlot.startsAt)}</span> : null}
                </div>
                {suggestedSlots.length ? (
                  <Alert tone="amber" title="That window filled while you were checking out" className="mb-3">
                    <div className="flex flex-wrap gap-1.5">
                      {suggestedSlots.map((slot) => (
                        <button
                          key={slot.id}
                          type="button"
                          onClick={() => {
                            setSelectedSlot(slot);
                            setSuggestedSlots([]);
                          }}
                          className="rounded-lg border border-amber-200 bg-white px-2 py-1 text-[10.5px] font-semibold text-amber-800 hover:bg-amber-50"
                        >
                          {formatTime(slot.startsAt)} · {slot.remaining} left
                        </button>
                      ))}
                    </div>
                  </Alert>
                ) : null}
                <SlotPicker
                  slots={detail.slots}
                  value={selectedSlot?.id ?? null}
                  onChange={(slot) => {
                    setSelectedSlot(slot);
                    setSuggestedSlots([]);
                  }}
                  schedule={detail.schedule}
                  limitPerDay={10}
                />
                <div className="mt-2.5"><SlotConflictAlert conflict={conflict} /></div>
              </div>

              <div>
                <p className="mb-2 text-[11px] font-bold uppercase tracking-[0.14em] text-slate-400">Payment</p>
                <div className="space-y-1.5">
                  {PAYMENT_OPTIONS.map((option) => (
                    <label
                      key={option.value}
                      className={cn(
                        'flex cursor-pointer items-center gap-2.5 rounded-xl border px-3 py-2 transition',
                        payment === option.value ? 'border-brand-300 bg-brand-50/50' : 'border-slate-200 hover:border-slate-300',
                      )}
                    >
                      <input type="radio" name="print-payment" value={option.value} checked={payment === option.value} onChange={() => setPayment(option.value)} className="h-3.5 w-3.5 accent-brand-600" />
                      <option.icon className="h-4 w-4 text-slate-500" />
                      <span className="min-w-0 flex-1">
                        <span className="block text-[11.5px] font-semibold text-navy-900">{option.label}</span>
                        <span className="block text-[9.5px] text-slate-400">{option.hint}</span>
                      </span>
                      {payment === option.value ? <Check className="h-3.5 w-3.5 text-brand-600" /> : null}
                    </label>
                  ))}
                </div>
              </div>

              <div>
                <label htmlFor="print-notes" className="mb-1.5 block text-[11px] font-bold uppercase tracking-[0.14em] text-slate-400">Instructions (optional)</label>
                <textarea
                  id="print-notes"
                  value={notes}
                  onChange={(event) => setNotes(event.target.value)}
                  maxLength={400}
                  rows={2}
                  placeholder="Staple each set, print page 3 in colour…"
                  className="w-full resize-none rounded-xl border border-slate-200 bg-white px-3 py-2 text-[12px] text-navy-900 placeholder:text-slate-400 focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-500/20"
                />
              </div>

              <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3">
                <Toggle checked={simulateFailure} onChange={setSimulateFailure} label="Simulate a declined payment" description="Demonstrates the failure path without creating a print job." />
              </div>

              <div className="space-y-1.5 border-t border-slate-100 pt-3 text-[12px]">
                <div className="flex justify-between text-slate-500"><span>Printing</span><span>{money(pricing?.totalCents ?? 0)}</span></div>
                {stationeryTotal ? <div className="flex justify-between text-slate-500"><span>Stationery</span><span>{money(stationeryTotal)}</span></div> : null}
                <div className="flex justify-between text-slate-500"><span>Taxes & fees</span><span className="text-emerald-600">Included</span></div>
                <div className="flex justify-between pt-1 text-[15px] font-bold text-navy-900"><span>Total</span><span>{money(grandTotal)}</span></div>
              </div>

              <Button className="w-full" size="lg" loading={submit.isPending} disabled={!canSubmit} leftIcon={<Printer className="h-4 w-4" />} onClick={() => submit.mutate()}>
                {deskClosed ? 'Print desk is closed' : `Submit print · ${money(grandTotal)}`}
              </Button>
              {!upload ? <p className="text-center text-[10.5px] text-amber-600">Upload a document to calculate pricing.</p> : null}
              {resolved.error ? <p className="text-center text-[10.5px] text-rose-600">{resolved.error}</p> : null}
              <p className="text-center text-[9.5px] leading-relaxed text-slate-400">
                Simulated payment only. The document is moved to private storage only after capacity is reserved.
              </p>
            </div>
          </Card>

          <button
            type="button"
            onClick={() => setShowMobileCheckout(true)}
            className="fixed inset-x-4 bottom-20 z-30 flex items-center justify-between rounded-2xl bg-navy-900 px-4 py-3 text-white shadow-float lg:hidden"
          >
            <span className="flex items-center gap-2 text-[12px] font-semibold"><Printer className="h-4 w-4" /> {upload ? `${resolved.count} pages` : 'Print request'}</span>
            <span className="text-[13px] font-bold">{money(grandTotal)}</span>
          </button>
        </div>
      </div>

      {showMobileCheckout ? (
        <div className="fixed inset-0 z-[80] lg:hidden" role="dialog" aria-modal="true">
          <div className="absolute inset-0 bg-navy-950/50 backdrop-blur-sm" onClick={() => setShowMobileCheckout(false)} />
          <div className="absolute inset-x-0 bottom-0 max-h-[85vh] overflow-y-auto rounded-t-3xl bg-white p-5">
            <div className="mb-3 flex items-center justify-between">
              <p className="text-sm font-bold text-navy-900">Review print request</p>
              <button type="button" onClick={() => setShowMobileCheckout(false)} className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100" aria-label="Close checkout"><X className="h-4 w-4" /></button>
            </div>
            <div className="space-y-2 text-[12px]">
              <div className="flex justify-between"><span className="text-slate-500">Document</span><span className="font-semibold text-navy-900">{upload?.fileName || 'No file'}</span></div>
              <div className="flex justify-between"><span className="text-slate-500">Pages</span><span className="font-semibold text-navy-900">{resolved.count} × {copies}</span></div>
              <div className="flex justify-between"><span className="text-slate-500">Pickup</span><span className="font-semibold text-navy-900">{selectedSlot ? formatSlot(selectedSlot.startsAt) : 'Not selected'}</span></div>
              <div className="flex justify-between border-t border-slate-100 pt-2 text-[14px] font-bold"><span>Total</span><span>{money(grandTotal)}</span></div>
            </div>
            <Button className="mt-4 w-full" disabled={!canSubmit} loading={submit.isPending} onClick={() => { setShowMobileCheckout(false); submit.mutate(); }}>
              Submit print request
            </Button>
          </div>
        </div>
      ) : null}
    </div>
  );
}

function OptionGroup({
  label,
  value,
  onChange,
  options,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  options: { value: string; title: string; hint: string }[];
}) {
  return (
    <div>
      <p className="mb-1.5 text-[11px] font-bold uppercase tracking-[0.14em] text-slate-400">{label}</p>
      <div className="grid grid-cols-2 gap-1.5">
        {options.map((option) => (
          <button
            key={option.value}
            type="button"
            onClick={() => onChange(option.value)}
            className={cn(
              'rounded-xl border px-2.5 py-2 text-left transition',
              value === option.value ? 'border-brand-400 bg-brand-50 ring-2 ring-brand-500/15' : 'border-slate-200 bg-white hover:border-slate-300',
            )}
          >
            <span className={cn('block text-[11.5px] font-bold', value === option.value ? 'text-brand-700' : 'text-navy-900')}>{option.title}</span>
            <span className="mt-0.5 block text-[9.5px] text-slate-400">{option.hint}</span>
          </button>
        ))}
      </div>
    </div>
  );
}

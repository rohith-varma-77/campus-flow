import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Building2,
  CalendarOff,
  Clock3,
  IndianRupee,
  MessageSquareWarning,
  Printer,
  Save,
  Settings2,
  ShieldCheck,
  Store,
  Timer,
  Users,
} from 'lucide-react';
import { api } from '../../lib/api';
import type { Complaint, MerchantShop, PrintConfig, ShopBreak } from '../../lib/types';
import { formatDateTime, formatTime, money, queueMeta } from '../../lib/format';
import { errorMessage } from '../../lib/errors';
import { useToast } from '../../context/ToastContext';
import { ShopIcon } from '../../components/ShopIcon';
import { BreakScheduler } from '../../components/BreakScheduler';
import {
  Alert,
  Badge,
  Button,
  Card,
  EmptyState,
  Input,
  PageHeader,
  PageSkeleton,
  ProgressBar,
  SectionHeader,
  Textarea,
  Toggle,
  cn,
} from '../../components/ui';

const ICONS = ['UtensilsCrossed', 'Printer', 'Coffee', 'Store', 'ShoppingBag', 'Croissant', 'Pizza', 'BookOpen', 'PenTool'];

interface ShopForm {
  name: string;
  description: string;
  icon: string;
  isOpen: boolean;
  opensAt: string;
  closesAt: string;
  prepTimeMinutes: string;
  slotDurationMinutes: string;
  capacityPerSlot: string;
}

interface PrintForm {
  bwA4: string;
  colorA4: string;
  bwA3: string;
  colorA3: string;
  duplexDiscountPct: string;
  binding: string;
  maxFileMb: string;
}

function shopToForm(shop: MerchantShop): ShopForm {
  return {
    name: shop.name,
    description: shop.description,
    icon: shop.icon,
    isOpen: shop.isOpen,
    opensAt: shop.opensAt,
    closesAt: shop.closesAt,
    prepTimeMinutes: String(shop.prepTimeMinutes),
    slotDurationMinutes: String(shop.slotDurationMinutes),
    capacityPerSlot: String(shop.capacityPerSlot),
  };
}

function printToForm(config: PrintConfig): PrintForm {
  return {
    bwA4: (config.bwA4Cents / 100).toString(),
    colorA4: (config.colorA4Cents / 100).toString(),
    bwA3: (config.bwA3Cents / 100).toString(),
    colorA3: (config.colorA3Cents / 100).toString(),
    duplexDiscountPct: String(config.duplexDiscountPct),
    binding: (config.bindingCents / 100).toString(),
    maxFileMb: String(config.maxFileMb),
  };
}

export function MerchantSettings() {
  const toast = useToast();
  const queryClient = useQueryClient();
  const [shopForm, setShopForm] = useState<ShopForm | null>(null);
  const [printForm, setPrintForm] = useState<PrintForm | null>(null);
  const [shopError, setShopError] = useState<string | null>(null);
  const [printError, setPrintError] = useState<string | null>(null);

  const shopQuery = useQuery({
    queryKey: ['merchant-shop'],
    queryFn: () => api.get<{ shop: MerchantShop; printConfig: PrintConfig | null; breaks: ShopBreak[] }>('/merchant/shop'),
  });

  const complaintsQuery = useQuery({
    queryKey: ['merchant-complaints'],
    queryFn: () => api.get<{ complaints: Complaint[] }>('/merchant/complaints'),
  });

  useEffect(() => {
    if (shopQuery.data?.shop) setShopForm(shopToForm(shopQuery.data.shop));
    if (shopQuery.data?.printConfig) setPrintForm(printToForm(shopQuery.data.printConfig));
  }, [shopQuery.data?.shop.id, shopQuery.data?.printConfig]);

  function invalidate() {
    queryClient.invalidateQueries({ queryKey: ['merchant-shop'] });
    queryClient.invalidateQueries({ queryKey: ['merchant-overview'] });
    queryClient.invalidateQueries({ queryKey: ['merchant-products'] });
    queryClient.invalidateQueries({ queryKey: ['shop'] });
    queryClient.invalidateQueries({ queryKey: ['student-overview'] });
  }

  const saveShop = useMutation({
    mutationFn: (payload: Record<string, unknown>) => api.patch<{ shop: MerchantShop }>('/merchant/shop', payload),
    onSuccess: () => {
      toast.success('Shop settings saved', 'Students see the updated shop, hours and capacity immediately.');
      setShopError(null);
      invalidate();
    },
    onError: (error) => setShopError(errorMessage(error)),
  });

  const savePrint = useMutation({
    mutationFn: (payload: Record<string, unknown>) => api.patch<{ printConfig: PrintConfig }>('/merchant/print-config', payload),
    onSuccess: () => {
      toast.success('Print pricing saved', 'New quotes use your latest rates.');
      setPrintError(null);
      invalidate();
    },
    onError: (error) => setPrintError(errorMessage(error)),
  });

  function submitShop() {
    if (!shopForm) return;
    const prep = Number(shopForm.prepTimeMinutes);
    const slot = Number(shopForm.slotDurationMinutes);
    const capacity = Number(shopForm.capacityPerSlot);
    if (shopForm.name.trim().length < 2) return setShopError('Shop name must be at least 2 characters.');
    if (shopForm.opensAt === shopForm.closesAt) return setShopError('Opening and closing times cannot be the same.');
    if (!Number.isInteger(prep) || prep < 1 || prep > 180) return setShopError('Preparation time must be between 1 and 180 minutes.');
    if (!Number.isInteger(slot) || slot < 5 || slot > 60) return setShopError('Slot duration must be between 5 and 60 minutes.');
    if (!Number.isInteger(capacity) || capacity < 1 || capacity > 50) return setShopError('Capacity per slot must be between 1 and 50.');
    setShopError(null);
    saveShop.mutate({
      name: shopForm.name.trim(),
      description: shopForm.description.trim(),
      icon: shopForm.icon,
      isOpen: shopForm.isOpen,
      opensAt: shopForm.opensAt,
      closesAt: shopForm.closesAt,
      prepTimeMinutes: prep,
      slotDurationMinutes: slot,
      capacityPerSlot: capacity,
    });
  }

  function submitPrint() {
    if (!printForm) return;
    const values = {
      bwA4Cents: Math.round(Number(printForm.bwA4) * 100),
      colorA4Cents: Math.round(Number(printForm.colorA4) * 100),
      bwA3Cents: Math.round(Number(printForm.bwA3) * 100),
      colorA3Cents: Math.round(Number(printForm.colorA3) * 100),
      duplexDiscountPct: Number(printForm.duplexDiscountPct),
      bindingCents: Math.round(Number(printForm.binding) * 100),
      maxFileMb: Number(printForm.maxFileMb),
    };
    if (Object.entries(values).some(([, value]) => !Number.isFinite(value) || value < 0)) {
      return setPrintError('Enter valid non-negative pricing values.');
    }
    if (values.maxFileMb < 1 || values.maxFileMb > 25) return setPrintError('Maximum file size must be between 1 and 25 MB.');
    if (values.duplexDiscountPct > 50) return setPrintError('Duplex discount cannot exceed 50%.');
    setPrintError(null);
    savePrint.mutate(values);
  }

  if (shopQuery.isLoading) return <PageSkeleton />;
  if (shopQuery.error || !shopQuery.data || !shopForm) {
    return (
      <Alert tone="red" title="Could not load shop settings">
        {errorMessage(shopQuery.error, 'Your merchant account may not be linked to a shop yet.')}
      </Alert>
    );
  }

  const shop = shopQuery.data.shop;
  const config = shopQuery.data.printConfig;
  const breaks = shopQuery.data.breaks;
  const queue = shop.queue;
  const queueStatus = queueMeta(queue?.status);
  const isPrinting = shop.type === 'printing';
  const complaints = complaintsQuery.data?.complaints ?? [];

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Shop configuration"
        title="Shop settings"
        description="Control opening hours, pickup capacity, print pricing and staff breaks. Every change is persisted immediately."
      />

      <div className="grid gap-5 xl:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)]">
        <div className="space-y-5">
          <Card className="p-5">
            <SectionHeader title="Storefront" description="Name, description and how students see your shop." />
            <div className="space-y-3.5">
              {shopError ? <Alert tone="red" title="Check the form">{shopError}</Alert> : null}
              <Input
                label="Shop name"
                value={shopForm.name}
                maxLength={80}
                onChange={(event) => setShopForm((prev) => prev && { ...prev, name: event.target.value })}
              />
              <Textarea
                label="Description"
                value={shopForm.description}
                maxLength={400}
                rows={3}
                onChange={(event) => setShopForm((prev) => prev && { ...prev, description: event.target.value })}
              />
              <div>
                <p className="mb-1.5 text-[13px] font-semibold text-navy-800">Shop icon</p>
                <div className="flex flex-wrap gap-1.5">
                  {ICONS.map((icon) => (
                    <button
                      key={icon}
                      type="button"
                      onClick={() => setShopForm((prev) => prev && { ...prev, icon })}
                      className={cn(
                        'flex h-10 w-10 items-center justify-center rounded-xl border transition',
                        shopForm.icon === icon ? 'border-brand-400 bg-brand-50 text-brand-700' : 'border-slate-200 bg-white text-slate-500 hover:border-slate-300',
                      )}
                      aria-label={`Use ${icon} icon`}
                    >
                      <ShopIcon name={icon} type={shop.type} className="h-5 w-5" />
                    </button>
                  ))}
                </div>
              </div>
              <div className="rounded-xl border border-slate-200 p-3.5">
                <Toggle
                  checked={shopForm.isOpen}
                  onChange={(value) => setShopForm((prev) => prev && { ...prev, isOpen: value })}
                  label={shopForm.isOpen ? 'Shop is open' : 'Shop is closed'}
                  description={shopForm.isOpen ? 'Students can reserve pickup slots and place orders.' : 'New orders and reservations are paused. Existing orders should still be fulfilled.'}
                />
              </div>
            </div>
          </Card>

          <Card className="p-5">
            <SectionHeader title="Opening hours & capacity" description="How pickup slots are generated and how many orders each slot can hold." />
            <div className="grid gap-3.5 sm:grid-cols-2">
              <Input
                label="Opens at"
                type="time"
                value={shopForm.opensAt}
                onChange={(event) => setShopForm((prev) => prev && { ...prev, opensAt: event.target.value })}
              />
              <Input
                label="Closes at"
                type="time"
                value={shopForm.closesAt}
                onChange={(event) => setShopForm((prev) => prev && { ...prev, closesAt: event.target.value })}
              />
              <Input
                label="Preparation time"
                hint="minutes"
                type="number"
                min={1}
                max={180}
                value={shopForm.prepTimeMinutes}
                onChange={(event) => setShopForm((prev) => prev && { ...prev, prepTimeMinutes: event.target.value })}
                leadingIcon={<Timer className="h-4 w-4" />}
              />
              <Input
                label="Slot duration"
                hint="minutes"
                type="number"
                min={5}
                max={60}
                value={shopForm.slotDurationMinutes}
                onChange={(event) => setShopForm((prev) => prev && { ...prev, slotDurationMinutes: event.target.value })}
                leadingIcon={<Clock3 className="h-4 w-4" />}
              />
              <Input
                label="Orders per pickup slot"
                hint="1 – 50"
                type="number"
                min={1}
                max={50}
                value={shopForm.capacityPerSlot}
                onChange={(event) => setShopForm((prev) => prev && { ...prev, capacityPerSlot: event.target.value })}
                leadingIcon={<Users className="h-4 w-4" />}
              />
              <div className="flex items-end">
                <div className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5">
                  <p className="text-[9.5px] font-bold uppercase tracking-wide text-slate-400">Queue load</p>
                  <div className="mt-1 flex items-center gap-2">
                    <ProgressBar value={queue?.loadPct ?? 0} tone={queueStatus.tone === 'green' ? 'green' : queueStatus.tone === 'amber' ? 'amber' : 'red'} className="h-2" />
                    <span className="text-[11px] font-bold text-navy-900">{queue?.loadPct ?? 0}%</span>
                  </div>
                </div>
              </div>
            </div>
            <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-4">
              <p className="flex items-center gap-1.5 text-[10.5px] text-slate-400">
                <ShieldCheck className="h-3.5 w-3.5 text-emerald-500" /> Capacity changes apply to future slots with no overbooking.
              </p>
              <Button leftIcon={<Save className="h-4 w-4" />} loading={saveShop.isPending} onClick={submitShop}>Save shop settings</Button>
            </div>
          </Card>

          {isPrinting ? (
            <Card className="p-5">
              <SectionHeader
                title="Print pricing"
                description="Rates used by the live quote engine. Prices are per printed page in rupees."
                action={<Badge tone="cyan"><Printer className="h-3 w-3" /> Printing shop</Badge>}
              />
              {printError ? <Alert tone="red" title="Check the pricing" className="mb-3">{printError}</Alert> : null}
              {config && printForm ? (
                <>
                  <div className="grid gap-3.5 sm:grid-cols-2">
                    {[
                      { key: 'bwA4' as const, label: 'B&W · A4' },
                      { key: 'colorA4' as const, label: 'Colour · A4' },
                      { key: 'bwA3' as const, label: 'B&W · A3' },
                      { key: 'colorA3' as const, label: 'Colour · A3' },
                      { key: 'binding' as const, label: 'Spiral binding' },
                    ].map((field) => (
                      <Input
                        key={field.key}
                        label={field.label}
                        hint="₹ per page"
                        type="number"
                        min={0}
                        step="0.5"
                        value={printForm[field.key]}
                        onChange={(event) => setPrintForm((prev) => prev && { ...prev, [field.key]: event.target.value })}
                        leadingIcon={<IndianRupee className="h-3.5 w-3.5" />}
                      />
                    ))}
                    <Input
                      label="Duplex discount"
                      hint="0 – 50 %"
                      type="number"
                      min={0}
                      max={50}
                      value={printForm.duplexDiscountPct}
                      onChange={(event) => setPrintForm((prev) => prev && { ...prev, duplexDiscountPct: event.target.value })}
                    />
                    <Input
                      label="Maximum upload size"
                      hint="1 – 25 MB"
                      type="number"
                      min={1}
                      max={25}
                      value={printForm.maxFileMb}
                      onChange={(event) => setPrintForm((prev) => prev && { ...prev, maxFileMb: event.target.value })}
                    />
                  </div>
                  <div className="mt-4 rounded-xl border border-cyan-100 bg-cyan-50/60 p-3 text-[11px] leading-relaxed text-cyan-800">
                    Example: a 10-page colour A4 duplex document prints for{' '}
                    <strong>{money(Math.round(Number(printForm.colorA4) * 100 * 10 * (1 - Number(printForm.duplexDiscountPct) / 100)))}</strong>{' '}
                    before binding. Students see a live breakdown and duplex savings before paying.
                  </div>
                  <div className="mt-4 flex justify-end">
                    <Button leftIcon={<Save className="h-4 w-4" />} loading={savePrint.isPending} onClick={submitPrint}>Save print pricing</Button>
                  </div>
                </>
              ) : (
                <EmptyState compact icon={Printer} title="No print config" description="Print pricing could not be loaded for this shop." />
              )}
            </Card>
          ) : null}

          <Card className="p-5">
            <SectionHeader
              title="Staff breaks"
              description="Hide pickup slots that fall inside a break. Cannot overlap reserved pickups."
              action={<Badge tone="amber"><CalendarOff className="h-3 w-3" /> {breaks.length} scheduled</Badge>}
            />
            <BreakScheduler breaks={breaks} />
          </Card>
        </div>

        <div className="space-y-5">
          <Card className="overflow-hidden">
            <div className="bg-navy-950 p-5 text-white">
              <div className="flex items-center gap-3">
                <span className="flex h-12 w-12 items-center justify-center rounded-xl border border-white/10 bg-white/[0.06]">
                  <ShopIcon name={shop.icon} type={shop.type} className="h-6 w-6" />
                </span>
                <div className="min-w-0">
                  <p className="truncate text-[15px] font-bold">{shop.name}</p>
                  <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">
                    {isPrinting ? 'Print & stationery' : 'Canteen'} · {shop.slug}
                  </p>
                </div>
              </div>
              <div className="mt-4 grid grid-cols-2 gap-2">
                <div className="rounded-xl bg-white/[0.06] px-3 py-2">
                  <p className="text-[9px] font-bold uppercase tracking-wide text-slate-400">Status</p>
                  <p className="mt-0.5 text-[12px] font-semibold">{shop.isOpen ? 'Open now' : 'Closed'}</p>
                </div>
                <div className="rounded-xl bg-white/[0.06] px-3 py-2">
                  <p className="text-[9px] font-bold uppercase tracking-wide text-slate-400">Today's load</p>
                  <p className="mt-0.5 text-[12px] font-semibold">{queue?.loadPct ?? 0}% · {queue?.etaMinutes ?? 0} min</p>
                </div>
                <div className="rounded-xl bg-white/[0.06] px-3 py-2">
                  <p className="text-[9px] font-bold uppercase tracking-wide text-slate-400">Hours</p>
                  <p className="mt-0.5 text-[12px] font-semibold">
                    {formatTime(`2000-01-01T${shop.opensAt}:00`)} – {formatTime(`2000-01-01T${shop.closesAt}:00`)}
                  </p>
                </div>
                <div className="rounded-xl bg-white/[0.06] px-3 py-2">
                  <p className="text-[9px] font-bold uppercase tracking-wide text-slate-400">Capacity</p>
                  <p className="mt-0.5 text-[12px] font-semibold">{shop.capacityPerSlot} / slot</p>
                </div>
              </div>
            </div>
            <div className="space-y-2 p-4 text-[11px] text-slate-500">
              <p className="flex items-center gap-2"><Store className="h-3.5 w-3.5 text-slate-400" /> Linked to {shop.collegeId ? 'your campus' : 'no campus'}.</p>
              <p className="flex items-center gap-2"><Building2 className="h-3.5 w-3.5 text-slate-400" /> Shop ID <span className="font-mono text-[10px]">{shop.id.slice(0, 8)}</span></p>
              <p className="flex items-center gap-2"><Settings2 className="h-3.5 w-3.5 text-slate-400" /> {shop.prepTimeMinutes} min prep · {shop.slotDurationMinutes} min slots</p>
            </div>
          </Card>

          <Card className="p-5">
            <SectionHeader
              title="Student reports"
              description="Complaints raised about your shop. Campus admins triage and respond."
              action={<Badge tone={complaints.some((c) => c.status !== 'resolved') ? 'amber' : 'slate'}>{complaints.length}</Badge>}
            />
            {complaintsQuery.isLoading ? (
              <div className="space-y-2">
                <div className="skeleton h-16 rounded-xl" />
                <div className="skeleton h-16 rounded-xl" />
              </div>
            ) : complaints.length ? (
              <div className="space-y-2">
                {complaints.slice(0, 5).map((complaint) => (
                  <div key={complaint.id} className="rounded-xl border border-slate-200 p-3">
                    <div className="flex items-start justify-between gap-2">
                      <p className="text-[12px] font-bold text-navy-900">{complaint.subject}</p>
                      <Badge tone={complaint.status === 'resolved' ? 'green' : complaint.status === 'in_review' ? 'blue' : 'amber'} dot>
                        {complaint.status.replace('_', ' ')}
                      </Badge>
                    </div>
                    <p className="mt-1 line-clamp-2 text-[11px] leading-relaxed text-slate-500">{complaint.message}</p>
                    <p className="mt-1.5 text-[9.5px] text-slate-400">
                      {complaint.studentName || 'Student'} · {formatDateTime(complaint.createdAt)}
                    </p>
                    {complaint.response ? (
                      <div className="mt-2 rounded-lg bg-brand-50/70 px-2.5 py-2 text-[10.5px] leading-relaxed text-brand-800">
                        <span className="font-bold">Admin response: </span>{complaint.response}
                      </div>
                    ) : null}
                  </div>
                ))}
              </div>
            ) : (
              <EmptyState compact icon={MessageSquareWarning} title="No reports" description="Student complaints about this shop will appear here." />
            )}
          </Card>

          <div className="flex items-start gap-2 rounded-xl border border-slate-200 bg-white p-3.5 text-[10.5px] leading-relaxed text-slate-500">
            <MessageSquareWarning className="mt-0.5 h-3.5 w-3.5 shrink-0 text-slate-400" />
            Complaints are read-only here. Only campus administrators can change their status or reply, which notifies the student.
          </div>
        </div>
      </div>
    </div>
  );
}

import { useEffect, useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, useSearchParams } from 'react-router-dom';
import {
  Camera,
  CameraOff,
  CheckCircle2,
  KeyRound,
  PackageCheck,
  QrCode,
  ScanLine,
  ShieldCheck,
  TriangleAlert,
  Zap,
} from 'lucide-react';
import { api } from '../../lib/api';
import type { OrderDetail } from '../../lib/types';
import { formatDateTime, formatSlot, money } from '../../lib/format';
import { errorCode, errorMessage } from '../../lib/errors';
import { useToast } from '../../context/ToastContext';
import { ProductIcon, ShopIcon } from '../../components/ShopIcon';
import {
  Alert,
  Badge,
  Button,
  Card,
  EmptyState,
  Input,
  PageHeader,
  StatusBadge,
  cn,
  useDebouncedValue,
} from '../../components/ui';

interface QrPreview {
  token: string;
  tokenStatus: string;
  expiresAt: string;
  usedAt: string | null;
  order: OrderDetail;
}

interface RecentScan {
  token: string;
  orderNo: string;
  studentName: string;
  totalCents: number;
  at: string;
}

type DetectorConstructor = new (options?: { formats?: string[] }) => {
  detect: (source: CanvasImageSource) => Promise<{ rawValue: string }[]>;
};

export function MerchantQrVerify() {
  const toast = useToast();
  const queryClient = useQueryClient();
  const [params] = useSearchParams();
  const [token, setToken] = useState((params.get('token') || '').toUpperCase());
  const [lastResult, setLastResult] = useState<{ order: OrderDetail; message: string } | null>(null);
  const [recent, setRecent] = useState<RecentScan[]>([]);
  const [inspectError, setInspectError] = useState<string | null>(null);
  const [cameraState, setCameraState] = useState<'idle' | 'starting' | 'scanning' | 'unsupported' | 'denied'>('idle');
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const rafRef = useRef<number | null>(null);

  const normalized = token.trim().toUpperCase();
  const debounced = useDebouncedValue(normalized, 450);
  const enabled = debounced.length >= 6;

  const previewQuery = useQuery({
    queryKey: ['merchant-qr', debounced],
    queryFn: () => api.get<QrPreview>(`/merchant/qr/${encodeURIComponent(debounced)}`),
    enabled,
    retry: false,
    refetchOnWindowFocus: false,
  });

  const verify = useMutation({
    mutationFn: () => api.post<{ message: string; order: OrderDetail }>('/merchant/qr/verify', { token: normalized }),
    onSuccess: (data) => {
      toast.success('Pickup verified', data.message);
      setLastResult(data);
      setInspectError(null);
      setRecent((prev) => [
        {
          token: normalized,
          orderNo: data.order.orderNo,
          studentName: data.order.student?.name || 'Student',
          totalCents: data.order.totalCents,
          at: new Date().toISOString(),
        },
        ...prev,
      ].slice(0, 6));
      queryClient.invalidateQueries({ queryKey: ['merchant-orders'] });
      queryClient.invalidateQueries({ queryKey: ['merchant-overview'] });
      queryClient.invalidateQueries({ queryKey: ['order'] });
      queryClient.invalidateQueries({ queryKey: ['merchant-qr', debounced] });
    },
    onError: (error) => {
      const message = errorMessage(error, 'Could not verify this token.');
      setInspectError(message);
      const code = errorCode(error);
      if (code === 'DUPLICATE') toast.error('Duplicate pickup blocked', message);
      else if (code === 'EXPIRED') toast.error('Token expired', message);
      else if (code === 'NOT_READY') toast.info('Order not ready', message);
      else toast.error('Verification failed', message);
    },
  });

  const stopCamera = () => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    streamRef.current?.getTracks().forEach((track) => track.stop());
    streamRef.current = null;
    if (videoRef.current) videoRef.current.srcObject = null;
    setCameraState('idle');
  };

  useEffect(() => () => stopCamera(), []);

  async function startCamera() {
    const Detector = (window as unknown as { BarcodeDetector?: DetectorConstructor }).BarcodeDetector;
    if (!Detector) {
      setCameraState('unsupported');
      return;
    }
    try {
      setCameraState('starting');
      const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } });
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play().catch(() => undefined);
      }
      const detector = new Detector({ formats: ['qr_code'] });
      setCameraState('scanning');
      const scan = async () => {
        if (!videoRef.current || !streamRef.current) return;
        try {
          const codes = await detector.detect(videoRef.current);
          if (codes.length && codes[0].rawValue) {
            setToken(codes[0].rawValue.trim().toUpperCase());
            setLastResult(null);
            stopCamera();
            return;
          }
        } catch {
          // ignore transient detection errors and keep scanning
        }
        rafRef.current = requestAnimationFrame(() => void scan());
      };
      rafRef.current = requestAnimationFrame(() => void scan());
    } catch {
      setCameraState('denied');
      stopCamera();
    }
  }

  const preview = previewQuery.data;
  const order = preview?.order;
  const tokenStatus = preview?.tokenStatus;
  const canCollect = Boolean(preview && tokenStatus === 'active' && order?.status === 'ready');
  const showNotFound = useDebouncedValue(Boolean(previewQuery.error), 450) && enabled;
  const errorText = inspectError || (previewQuery.error ? errorMessage(previewQuery.error) : null);

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Pickup station"
        title="QR pickup verification"
        description="Scan or type a student's pickup token. Each token can be verified exactly once — duplicate collections are blocked by the database."
        actions={
          <Link to="/merchant/orders?status=ready">
            <Button variant="secondary" leftIcon={<PackageCheck className="h-4 w-4" />}>Ready orders</Button>
          </Link>
        }
      />

      <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)]">
        <Card className="overflow-hidden">
          <div className="border-b border-slate-100 bg-navy-950 px-5 py-4 text-white">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-white/10 text-cyan-300">
                  <ScanLine className="h-4 w-4" />
                </span>
                <div>
                  <p className="text-[13px] font-bold">Verify a pickup</p>
                  <p className="text-[10px] text-slate-400">Token in, order collected, one time only.</p>
                </div>
              </div>
              <Badge tone="cyan" dot>Live</Badge>
            </div>
          </div>

          <div className="space-y-4 p-5">
            <div>
              <label htmlFor="qr-token" className="mb-1.5 block text-[12px] font-semibold text-navy-800">Pickup token</label>
              <div className="flex flex-col gap-2 sm:flex-row">
                <Input
                  id="qr-token"
                  value={token}
                  onChange={(event) => {
                    setToken(event.target.value.toUpperCase());
                    setLastResult(null);
                    setInspectError(null);
                  }}
                  placeholder="e.g. CF-8F2K9"
                  maxLength={40}
                  autoComplete="off"
                  leadingIcon={<KeyRound className="h-4 w-4" />}
                  className="flex-1 [&_input]:font-mono [&_input]:font-bold [&_input]:uppercase [&_input]:tracking-wider"
                />
                <Button
                  size="md"
                  className="h-11 shrink-0"
                  loading={verify.isPending}
                  disabled={!canCollect}
                  leftIcon={<Zap className="h-4 w-4" />}
                  onClick={() => verify.mutate()}
                >
                  Verify & collect
                </Button>
              </div>
              <p className="mt-1.5 text-[10.5px] text-slate-400">
                {enabled
                  ? 'The token is looked up automatically as you type.'
                  : 'Enter at least 6 characters, or scan the student QR pass.'}
              </p>
            </div>

            {errorText ? <Alert tone="red" icon={TriangleAlert} title="Token not verified">{errorText}</Alert> : null}

            {lastResult ? (
              <Alert tone="green" icon={CheckCircle2} title={`Collected ${lastResult.order.orderNo}`}>
                {lastResult.message} The student has been notified.
              </Alert>
            ) : null}

            <div className="rounded-2xl border border-slate-200 bg-slate-50/60 p-3">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Camera className="h-4 w-4 text-slate-500" />
                  <p className="text-[12px] font-semibold text-navy-900">Camera scanner</p>
                </div>
                {cameraState === 'scanning' ? (
                  <Button size="sm" variant="secondary" leftIcon={<CameraOff className="h-3.5 w-3.5" />} onClick={stopCamera}>Stop</Button>
                ) : (
                  <Button size="sm" variant="secondary" leftIcon={<Camera className="h-3.5 w-3.5" />} onClick={startCamera} loading={cameraState === 'starting'}>
                    Start camera
                  </Button>
                )}
              </div>
              <div className="relative mt-2.5 overflow-hidden rounded-xl border border-slate-200 bg-navy-950">
                <video ref={videoRef} muted playsInline className={cn('h-44 w-full object-cover', cameraState !== 'scanning' && 'opacity-30')} />
                {cameraState !== 'scanning' ? (
                  <div className="absolute inset-0 flex flex-col items-center justify-center gap-1 text-center">
                    <QrCode className="h-7 w-7 text-slate-500" />
                    <p className="text-[11px] font-semibold text-slate-400">Camera preview</p>
                  </div>
                ) : (
                  <div className="pointer-events-none absolute inset-8 rounded-lg border-2 border-cyan-300/80 shadow-[0_0_0_999px_rgba(7,13,24,0.35)]" />
                )}
              </div>
              {cameraState === 'unsupported' ? (
                <p className="mt-2 text-[10.5px] leading-relaxed text-amber-600">
                  This browser does not support in-app QR detection. Type the token manually — it is printed under the student's QR pass.
                </p>
              ) : null}
              {cameraState === 'denied' ? (
                <p className="mt-2 text-[10.5px] leading-relaxed text-rose-600">
                  Camera access was blocked. Allow camera permission or type the token manually.
                </p>
              ) : null}
              {cameraState === 'scanning' ? (
                <p className="mt-2 text-[10.5px] text-emerald-600">Scanning… hold the student's QR pass inside the frame.</p>
              ) : null}
            </div>

            <div className="flex items-start gap-2 rounded-xl border border-slate-200 bg-white p-3 text-[10.5px] leading-relaxed text-slate-500">
              <ShieldCheck className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-500" />
              Only orders marked <strong className="font-semibold text-navy-800">ready</strong> can be collected. Expired or reused tokens are rejected automatically and logged.
            </div>
          </div>
        </Card>

        <Card className="overflow-hidden">
          <div className="flex items-center justify-between border-b border-slate-100 px-5 py-3.5">
            <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-slate-400">Token preview</p>
            {preview ? (
              <div className="flex items-center gap-2">
                <Badge tone={tokenStatus === 'active' ? 'green' : tokenStatus === 'used' ? 'slate' : 'red'} dot>
                  {tokenStatus === 'active' ? 'Active' : tokenStatus === 'used' ? 'Already used' : 'Expired'}
                </Badge>
                {order ? <StatusBadge status={order.status} type={order.type} /> : null}
              </div>
            ) : null}
          </div>

          {preview && order ? (
            <div className="p-5">
              <div className="flex items-start gap-3">
                <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl border border-brand-100 bg-brand-50 text-brand-700">
                  <ShopIcon name={order.shop?.icon} type={order.type} className="h-5 w-5" />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="font-mono text-[12px] font-bold text-navy-900">{order.orderNo}</p>
                  <p className="mt-0.5 text-[11px] text-slate-500">
                    {order.student?.name} · {order.student?.email}
                  </p>
                  <p className="mt-0.5 text-[10.5px] text-slate-400">
                    Token valid until {formatDateTime(preview.expiresAt)}
                    {preview.usedAt ? ` · used ${formatDateTime(preview.usedAt)}` : ''}
                  </p>
                </div>
                <p className="text-[15px] font-bold text-navy-900">{money(order.totalCents)}</p>
              </div>

              <div className="mt-4 rounded-xl border border-slate-200">
                <div className="flex items-center justify-between border-b border-slate-100 px-3.5 py-2 text-[10px] font-bold uppercase tracking-wide text-slate-400">
                  <span>Items</span>
                  <span>{order.items.length} line{order.items.length === 1 ? '' : 's'}</span>
                </div>
                <div className="divide-y divide-slate-50">
                  {order.items.map((item) => (
                    <div key={item.id} className="flex items-center gap-2.5 px-3.5 py-2.5">
                      <ProductIcon icon={item.icon} className="h-8 w-8 text-base" />
                      <p className="min-w-0 flex-1 truncate text-[12px] font-semibold text-navy-900">{item.name}</p>
                      <p className="text-[11px] font-bold text-slate-500">× {item.quantity}</p>
                      <p className="w-14 text-right text-[11.5px] font-semibold text-navy-900">{money(item.unitPriceCents * item.quantity)}</p>
                    </div>
                  ))}
                </div>
              </div>

              <div className="mt-3 grid grid-cols-2 gap-2 text-[11px]">
                <div className="rounded-lg bg-slate-50 px-3 py-2">
                  <p className="text-[9px] font-bold uppercase tracking-wide text-slate-400">Pickup window</p>
                  <p className="mt-0.5 font-semibold text-navy-900">{formatSlot(order.pickupSlot?.startsAt)}</p>
                </div>
                <div className="rounded-lg bg-slate-50 px-3 py-2">
                  <p className="text-[9px] font-bold uppercase tracking-wide text-slate-400">Payment</p>
                  <p className="mt-0.5 font-semibold capitalize text-navy-900">{order.paymentMethod} · {order.paymentStatus}</p>
                </div>
              </div>

              {order.notes ? (
                <div className="mt-3 rounded-lg border border-amber-200/70 bg-amber-50/70 px-3 py-2 text-[11px] text-amber-800">
                  <span className="font-bold">Note: </span>{order.notes}
                </div>
              ) : null}

              {canCollect ? (
                <Button
                  className="mt-4 w-full"
                  size="lg"
                  variant="success"
                  loading={verify.isPending}
                  leftIcon={<PackageCheck className="h-4 w-4" />}
                  onClick={() => verify.mutate()}
                >
                  Confirm pickup · {money(order.totalCents)}
                </Button>
              ) : (
                <Alert
                  tone={tokenStatus === 'used' ? 'amber' : order.status !== 'ready' ? 'blue' : 'red'}
                  className="mt-4"
                  title={
                    tokenStatus === 'used'
                      ? 'Token already used'
                      : order.status !== 'ready'
                        ? `Order is ${order.status}`
                        : 'Token cannot be used'
                  }
                >
                  {tokenStatus === 'used'
                    ? 'This pickup was already verified. Duplicate collection is blocked; check the order timeline if you need to investigate.'
                    : order.status !== 'ready'
                      ? 'Move the order to “ready” from the orders page before verifying pickup.'
                      : 'Check the token and try again.'}
                </Alert>
              )}
            </div>
          ) : (
            <div className="p-5">
              <EmptyState
                icon={QrCode}
                title={showNotFound ? 'No order matches this token' : 'Waiting for a token'}
                description={
                  showNotFound
                    ? 'Double-check the code printed under the student QR pass, or scan it with the camera.'
                    : 'Type a pickup token or use the camera. The matching order, student and items will appear here before you confirm.'
                }
              />
            </div>
          )}
        </Card>
      </div>

      <Card className="p-5">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-bold text-navy-900">Verified in this session</h2>
            <p className="mt-0.5 text-[11px] text-slate-500">A local audit trail for the counter tablet. Every verification is also stored in the order timeline.</p>
          </div>
          <Badge tone="slate">{recent.length}</Badge>
        </div>
        {recent.length ? (
          <div className="mt-3 divide-y divide-slate-50">
            {recent.map((entry) => (
              <div key={`${entry.token}-${entry.at}`} className="flex items-center gap-3 py-2.5">
                <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-emerald-50 text-emerald-600">
                  <CheckCircle2 className="h-4 w-4" />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[12px] font-semibold text-navy-900">
                    <span className="font-mono">{entry.orderNo}</span> · {entry.studentName}
                  </p>
                  <p className="text-[10px] text-slate-400">Token {entry.token} · {formatDateTime(entry.at)}</p>
                </div>
                <p className="text-[12px] font-bold text-navy-900">{money(entry.totalCents)}</p>
              </div>
            ))}
          </div>
        ) : (
          <EmptyState compact icon={Camera} title="No pickups verified yet" description="Successful verifications will appear here until you refresh the page." />
        )}
      </Card>
    </div>
  );
}

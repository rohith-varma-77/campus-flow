import { useState, type ReactNode } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ArrowDownToLine,
  CalendarClock,
  Check,
  CircleAlert,
  CreditCard,
  FileText,
  Loader2,
  Lock,
  MapPin,
  PackageCheck,
  ReceiptText,
  ShieldCheck,
  Trash2,
  UserRound,
  X,
} from 'lucide-react';
import { api, downloadPrintFile } from '../lib/api';
import type { OrderDetail } from '../lib/types';
import {
  ORDER_STEPS,
  fileSize,
  formatDateTime,
  formatSlot,
  formatTime,
  money,
  statusMeta,
} from '../lib/format';
import { errorMessage } from '../lib/errors';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { QrPass } from './QrPass';
import { ShopIcon } from './ShopIcon';
import { ProductIcon } from './ShopIcon';
import { Alert, Badge, Button, Card, Skeleton, StatusBadge, cn } from './ui';

export function OrderDetailPanel({
  orderId,
  actions,
  onChanged,
  className,
}: {
  orderId: string;
  actions?: ReactNode;
  onChanged?: () => void;
  className?: string;
}) {
  const { user } = useAuth();
  const toast = useToast();
  const queryClient = useQueryClient();
  const [downloading, setDownloading] = useState(false);

  const query = useQuery({
    queryKey: ['order', orderId],
    queryFn: () => api.get<{ order: OrderDetail }>(`/orders/${orderId}`),
    refetchInterval: 30000,
  });

  const cancel = useMutation({
    mutationFn: () => api.post<{ order: OrderDetail }>(`/orders/${orderId}/cancel`, { reason: 'Cancelled by student' }),
    onSuccess: () => {
      toast.success('Order cancelled', 'Any reserved pickup capacity has been released.');
      invalidate();
    },
    onError: (error) => toast.error('Could not cancel order', errorMessage(error)),
  });

  const removeDocument = useMutation({
    mutationFn: (jobId: string) => api.delete(`/print/jobs/${jobId}`),
    onSuccess: () => {
      toast.success('Document deleted', 'The private file has been removed from storage.');
      invalidate();
    },
    onError: (error) => toast.error('Could not delete document', errorMessage(error)),
  });

  function invalidate() {
    queryClient.invalidateQueries({ queryKey: ['order', orderId] });
    queryClient.invalidateQueries({ queryKey: ['orders'] });
    queryClient.invalidateQueries({ queryKey: ['student-overview'] });
    queryClient.invalidateQueries({ queryKey: ['merchant-orders'] });
    queryClient.invalidateQueries({ queryKey: ['admin-orders'] });
    onChanged?.();
  }

  if (query.isLoading) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-24 rounded-2xl" />
        <div className="grid gap-4 lg:grid-cols-2">
          <Skeleton className="h-64 rounded-2xl" />
          <Skeleton className="h-64 rounded-2xl" />
        </div>
      </div>
    );
  }

  if (query.error || !query.data) {
    return (
      <Alert tone="red" title="Order unavailable">
        {errorMessage(query.error, 'We could not load this order.')}
      </Alert>
    );
  }

  const order = query.data.order;
  const meta = statusMeta(order.status);
  const isClosed = ['collected', 'cancelled', 'rejected'].includes(order.status);
  const activeStep = ORDER_STEPS.indexOf(order.status as (typeof ORDER_STEPS)[number]);
  const canCancel = user?.role === 'student' && ['pending', 'accepted'].includes(order.status);
  const documentAvailable = order.printJob ? order.printJob.fileAvailable !== false : false;
  const canDeleteDocument =
    user?.role === 'student' &&
    order.printJob &&
    documentAvailable &&
    ['pending', 'rejected', 'cancelled'].includes(order.status);
  const qrActive = order.qr && order.status === 'ready' && order.qr.status === 'active';

  async function handleDownload() {
    if (!order.printJob || !documentAvailable) return;
    setDownloading(true);
    try {
      await downloadPrintFile(order.printJob.id, order.printJob.fileName);
    } catch (error) {
      toast.error('Download failed', errorMessage(error));
    } finally {
      setDownloading(false);
    }
  }

  return (
    <div className={cn('space-y-5', className)}>
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="flex items-start gap-3">
          <span
            className={cn(
              'flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl border',
              order.type === 'printing' ? 'border-cyan-100 bg-cyan-50 text-cyan-700' : 'border-brand-100 bg-brand-50 text-brand-700',
            )}
          >
            <ShopIcon name={order.shop?.icon} type={order.type} className="h-5 w-5" />
          </span>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-lg font-bold tracking-tight text-navy-900">{order.shop?.name || 'Campus order'}</h2>
              <StatusBadge status={order.status} type={order.type} />
            </div>
            <p className="mt-1 font-mono text-[11px] font-semibold text-slate-400">{order.orderNo}</p>
            <p className="mt-1 text-[12px] font-medium text-slate-500">{meta.description}</p>
          </div>
        </div>
        <div className="text-left sm:text-right">
          <p className="text-[10px] font-bold uppercase tracking-[0.14em] text-slate-400">Order total</p>
          <p className="mt-0.5 text-xl font-bold text-navy-900">{money(order.totalCents)}</p>
          <p className="mt-0.5 text-[10px] font-medium capitalize text-slate-400">{order.paymentMethod} · {order.paymentStatus}</p>
        </div>
      </div>

      {order.status === 'cancelled' || order.status === 'rejected' ? (
        <Alert tone={order.status === 'rejected' ? 'red' : 'slate'} title={order.status === 'rejected' ? 'Order rejected' : 'Order cancelled'}>
          {order.events.length ? order.events[order.events.length - 1].note || meta.description : meta.description}
        </Alert>
      ) : null}

      {qrActive ? (
        <QrPass
          token={order.qr!.token}
          orderNo={order.orderNo}
          status={order.qr!.status}
          expiresAt={order.qr!.expiresAt}
          usedAt={order.qr!.usedAt}
        />
      ) : null}

      {order.status === 'collected' && order.qr ? (
        <Alert tone="green" icon={PackageCheck} title="Pickup complete">
          Verified at the counter {formatDateTime(order.collectedAt)}. Your QR token can no longer be reused.
        </Alert>
      ) : null}

      {!isClosed ? (
        <Card className="p-5">
          <div className="flex items-center justify-between gap-2">
            <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-slate-400">Order progress</p>
            <Badge tone={meta.tone} dot>{meta.label}</Badge>
          </div>
          <div className="mt-5 grid grid-cols-5 gap-1">
            {ORDER_STEPS.map((step, index) => {
              const done = index < activeStep || (order.status === 'collected' && index === ORDER_STEPS.length - 1);
              const current = index === activeStep;
              return (
                <div key={step} className="flex flex-col items-center text-center">
                  <div className="flex w-full items-center">
                    <div className={cn('h-0.5 flex-1', index === 0 ? 'bg-transparent' : done || current ? 'bg-brand-500' : 'bg-slate-200')} />
                    <span
                      className={cn(
                        'flex h-7 w-7 shrink-0 items-center justify-center rounded-full border-2 text-[10px] font-bold transition',
                        done
                          ? 'border-brand-500 bg-brand-500 text-white'
                          : current
                            ? 'border-brand-500 bg-white text-brand-600 ring-4 ring-brand-100'
                            : 'border-slate-200 bg-white text-slate-400',
                      )}
                    >
                      {done ? <Check className="h-3.5 w-3.5" /> : index + 1}
                    </span>
                    <div className={cn('h-0.5 flex-1', index === ORDER_STEPS.length - 1 ? 'bg-transparent' : done ? 'bg-brand-500' : 'bg-slate-200')} />
                  </div>
                  <p className={cn('mt-2 text-[10px] font-semibold leading-tight', current || done ? 'text-navy-900' : 'text-slate-400')}>
                    {order.type === 'printing' ? statusMeta(step).printLabel : statusMeta(step).label}
                  </p>
                </div>
              );
            })}
          </div>
        </Card>
      ) : null}

      <div className="grid gap-5 lg:grid-cols-[1.55fr_1fr]">
        <div className="space-y-5">
          <Card className="overflow-hidden">
            <div className="flex items-center justify-between border-b border-slate-100 px-5 py-3.5">
              <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-slate-400">Order items</p>
              <span className="text-[11px] font-semibold text-slate-500">{order.items.length} line{order.items.length === 1 ? '' : 's'}</span>
            </div>
            <div className="divide-y divide-slate-50">
              {order.items.map((item) => (
                <div key={item.id} className="flex items-center gap-3 px-5 py-3">
                  <ProductIcon icon={item.icon} className="h-10 w-10 text-lg" />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[13px] font-semibold text-navy-900">{item.name}</p>
                    <p className="text-[11px] text-slate-400">{money(item.unitPriceCents)} each</p>
                  </div>
                  <p className="text-[12px] font-semibold text-slate-500">× {item.quantity}</p>
                  <p className="w-16 text-right text-[13px] font-bold text-navy-900">{money(item.unitPriceCents * item.quantity)}</p>
                </div>
              ))}
            </div>
            <div className="space-y-1.5 border-t border-slate-100 bg-slate-50/60 px-5 py-4 text-[12px]">
              <div className="flex justify-between text-slate-500">
                <span>Subtotal</span><span>{money(order.subtotalCents)}</span>
              </div>
              <div className="flex justify-between text-slate-500">
                <span>Taxes &amp; fees</span><span className="text-emerald-600">Included</span>
              </div>
              <div className="mt-1 flex justify-between border-t border-slate-200 pt-2 text-[14px] font-bold text-navy-900">
                <span>Total</span><span>{money(order.totalCents)}</span>
              </div>
            </div>
          </Card>

          {order.printJob ? (
            <Card className="p-5">
              <div className="flex items-start gap-3">
                <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-cyan-50 text-cyan-700">
                  <FileText className="h-5 w-5" />
                </span>
                <div className="min-w-0 flex-1">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="truncate text-[13px] font-bold text-navy-900">{order.printJob.fileName}</p>
                      <p className="mt-0.5 text-[11px] text-slate-400">
                        {fileSize(order.printJob.sizeBytes)} · {order.printJob.pages} pages · {order.printJob.pageRange}
                      </p>
                    </div>
                    <Badge tone={documentAvailable ? 'cyan' : 'slate'} className="shrink-0">
                      {documentAvailable ? (
                        <>
                          <Lock className="h-3 w-3" /> Private
                        </>
                      ) : (
                        <>
                          <Trash2 className="h-3 w-3" /> Deleted
                        </>
                      )}
                    </Badge>
                  </div>
                  <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
                    {[
                      ['Copies', String(order.printJob.copies)],
                      ['Paper', order.printJob.paperSize],
                      ['Colour', order.printJob.colorMode === 'color' ? 'Colour' : 'B&W'],
                      ['Sided', order.printJob.sided === 'double' ? 'Duplex' : 'Single'],
                    ].map(([label, value]) => (
                      <div key={label} className="rounded-lg bg-slate-50 px-2.5 py-2">
                        <p className="text-[9px] font-bold uppercase tracking-wide text-slate-400">{label}</p>
                        <p className="mt-0.5 text-[12px] font-semibold text-navy-900">{value}</p>
                      </div>
                    ))}
                  </div>
                  {documentAvailable ? (
                    <div className="mt-3 flex flex-wrap items-center gap-2">
                      <Button size="sm" variant="secondary" leftIcon={<ArrowDownToLine className="h-3.5 w-3.5" />} loading={downloading} onClick={handleDownload}>
                        Download document
                      </Button>
                      {canDeleteDocument ? (
                        <Button
                          size="sm"
                          variant="ghost"
                          className="text-rose-600 hover:bg-rose-50 hover:text-rose-700"
                          leftIcon={<Trash2 className="h-3.5 w-3.5" />}
                          loading={removeDocument.isPending}
                          onClick={() => {
                            if (window.confirm('Delete this private document now? This cannot be undone.')) {
                              removeDocument.mutate(order.printJob!.id);
                            }
                          }}
                        >
                          Delete document
                        </Button>
                      ) : null}
                    </div>
                  ) : (
                    <p className="mt-3 inline-flex items-center gap-1.5 rounded-lg bg-slate-50 px-2.5 py-2 text-[11px] font-semibold text-slate-500">
                      <Trash2 className="h-3 w-3" /> This private document has been deleted.
                    </p>
                  )}
                  <p className="mt-3 flex items-start gap-1.5 text-[10px] leading-relaxed text-slate-400">
                    <ShieldCheck className="mt-0.5 h-3 w-3 shrink-0" />
                    {documentAvailable
                      ? 'Stored privately and automatically purged 30 days after pickup. Only you and this shop can access it.'
                      : 'The file is no longer stored. Order details and pricing remain in your history.'}
                  </p>
                </div>
              </div>
            </Card>
          ) : null}

          <Card className="p-5">
            <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-slate-400">Activity</p>
            <div className="mt-4 space-y-0">
              {order.events.map((event, index) => (
                <div key={event.id} className="flex gap-3">
                  <div className="flex flex-col items-center">
                    <span
                      className={cn(
                        'mt-1 flex h-2.5 w-2.5 shrink-0 rounded-full ring-4 ring-white',
                        index === order.events.length - 1 ? 'bg-brand-500' : 'bg-slate-300',
                      )}
                    />
                    {index < order.events.length - 1 ? <span className="w-px flex-1 bg-slate-200" /> : null}
                  </div>
                  <div className="pb-4">
                    <p className="text-[12.5px] font-semibold capitalize text-navy-900">{event.status.replace(/_/g, ' ')}</p>
                    {event.note ? <p className="mt-0.5 text-[11px] leading-relaxed text-slate-500">{event.note}</p> : null}
                    <p className="mt-0.5 text-[10px] font-medium text-slate-400">{formatDateTime(event.createdAt)}</p>
                  </div>
                </div>
              ))}
            </div>
          </Card>
        </div>

        <div className="space-y-5">
          <Card className="p-5">
            <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-slate-400">Pickup</p>
            <div className="mt-3 flex items-start gap-2.5">
              <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-brand-500" />
              <div>
                <p className="text-[13px] font-semibold text-navy-900">{formatSlot(order.pickupSlot?.startsAt)}</p>
                <p className="mt-0.5 text-[11px] text-slate-500">
                  {order.pickupSlot ? `${formatTime(order.pickupSlot.startsAt)} – ${formatTime(order.pickupSlot.endsAt)}` : 'No slot selected'}
                </p>
                {order.estimatedReadyAt ? (
                  <p className="mt-2 inline-flex items-center gap-1 rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-600">
                    <CalendarClock className="h-3 w-3" /> Estimated ready {formatTime(order.estimatedReadyAt)}
                  </p>
                ) : null}
              </div>
            </div>
            {order.notes ? (
              <div className="mt-4 rounded-xl bg-slate-50 p-3">
                <p className="text-[9px] font-bold uppercase tracking-wide text-slate-400">Order note</p>
                <p className="mt-1 text-[11.5px] leading-relaxed text-slate-600">{order.notes}</p>
              </div>
            ) : null}
          </Card>

          <Card className="p-5">
            <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-slate-400">Payment</p>
            <div className="mt-3 flex items-center gap-3">
              <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600">
                <CreditCard className="h-4 w-4" />
              </span>
              <div className="min-w-0 flex-1">
                <p className="text-[12.5px] font-semibold capitalize text-navy-900">{order.paymentMethod} · {order.paymentStatus}</p>
                <p className="mt-0.5 truncate font-mono text-[10px] text-slate-400">{order.payment?.reference || 'Simulated demo payment'}</p>
              </div>
              <Badge tone={order.paymentStatus === 'paid' ? 'green' : order.paymentStatus === 'failed' ? 'red' : 'amber'} dot>
                {order.paymentStatus}
              </Badge>
            </div>
            <div className="mt-3 flex items-center justify-between border-t border-slate-100 pt-3 text-[12px]">
              <span className="text-slate-500">Amount charged</span>
              <span className="font-bold text-navy-900">{money(order.totalCents)}</span>
            </div>
          </Card>

          {user?.role !== 'student' && order.student ? (
            <Card className="p-5">
              <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-slate-400">Student</p>
              <div className="mt-3 flex items-center gap-2.5">
                <span className="flex h-9 w-9 items-center justify-center rounded-full bg-navy-900 text-[10px] font-bold text-white">
                  <UserRound className="h-4 w-4" />
                </span>
                <div className="min-w-0">
                  <p className="truncate text-[12.5px] font-semibold text-navy-900">{order.student.name}</p>
                  <p className="truncate text-[10.5px] text-slate-400">{order.student.email}</p>
                </div>
              </div>
            </Card>
          ) : null}

          {canCancel ? (
            <Button
              variant="secondary"
              className="w-full border-rose-200 text-rose-600 hover:border-rose-300 hover:bg-rose-50"
              leftIcon={<X className="h-4 w-4" />}
              loading={cancel.isPending}
              onClick={() => {
                if (window.confirm('Cancel this order? Reserved pickup capacity will be released.')) cancel.mutate();
              }}
            >
              Cancel order
            </Button>
          ) : null}

          {actions ? <div className="space-y-2">{actions}</div> : null}

          <div className="flex items-start gap-2 rounded-xl border border-slate-200 bg-slate-50/70 p-3 text-[10.5px] leading-relaxed text-slate-500">
            <CircleAlert className="mt-0.5 h-3.5 w-3.5 shrink-0 text-slate-400" />
            Need help? Raise a report from your profile. Campus admins review every complaint.
          </div>
        </div>
      </div>
    </div>
  );
}

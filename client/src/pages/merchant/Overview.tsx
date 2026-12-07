import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  CalendarOff,
  CheckCircle2,
  ChefHat,
  ClipboardList,
  Clock3,
  Flame,
  IndianRupee,
  Package,
  PackageCheck,
  Printer,
  Radar,
  ShoppingBag,
  Sparkles,
  Timer,
  TrendingUp,
  Users,
  UtensilsCrossed,
  Zap,
} from 'lucide-react';
import { api } from '../../lib/api';
import type {
  MerchantShop,
  MerchantStats,
  OrderSummary,
  PrintConfig,
  RushForecast,
  ShopBreak,
} from '../../lib/types';
import { formatSlot, formatTime, money, queueMeta, relativeTime, statusMeta } from '../../lib/format';
import { errorMessage } from '../../lib/errors';
import { useToast } from '../../context/ToastContext';
import { ShopIcon } from '../../components/ShopIcon';
import { TrendChart, StatusPie, RushChart } from '../../components/Charts';
import { BreakScheduler } from '../../components/BreakScheduler';
import {
  Alert,
  Badge,
  Button,
  Card,
  EmptyState,
  PageHeader,
  PageSkeleton,
  ProgressBar,
  SectionHeader,
  StatCard,
  StatusBadge,
  cn,
} from '../../components/ui';

const STATUS_COLORS: Record<string, string> = {
  pending: '#F59E0B',
  accepted: '#3B82F6',
  preparing: '#8B5CF6',
  ready: '#10B981',
  collected: '#94A3B8',
  cancelled: '#EF4444',
  rejected: '#F43F5E',
};

const NEXT_ACTION: Record<string, { status: string; label: string } | null> = {
  pending: { status: 'accepted', label: 'Accept order' },
  accepted: { status: 'preparing', label: 'Start preparing' },
  preparing: { status: 'ready', label: 'Mark ready' },
  ready: { status: 'collected', label: 'Collected' },
  collected: null,
  cancelled: null,
  rejected: null,
};

interface MerchantStatsResponse {
  stats: MerchantStats;
  shop: MerchantShop;
  rush: RushForecast;
}

interface MerchantShopResponse {
  shop: MerchantShop;
  printConfig: PrintConfig | null;
  breaks: ShopBreak[];
}

export function MerchantOverview() {
  const toast = useToast();
  const queryClient = useQueryClient();

  const statsQuery = useQuery({
    queryKey: ['merchant-overview'],
    queryFn: () => api.get<MerchantStatsResponse>('/merchant/stats'),
    refetchInterval: 30_000,
  });

  const shopQuery = useQuery({
    queryKey: ['merchant-shop'],
    queryFn: () => api.get<MerchantShopResponse>('/merchant/shop'),
    refetchInterval: 60_000,
  });

  const ordersQuery = useQuery({
    queryKey: ['merchant-orders', 'active'],
    queryFn: () => api.get<{ orders: OrderSummary[] }>('/merchant/orders?status=active'),
    refetchInterval: 20_000,
  });

  const updateStatus = useMutation({
    mutationFn: ({ id, status }: { id: string; status: string }) =>
      api.patch(`/merchant/orders/${id}/status`, { status }),
    onSuccess: (_data, variables) => {
      toast.success(
        variables.status === 'ready'
          ? 'Order is ready'
          : variables.status === 'collected'
            ? 'Pickup confirmed'
            : 'Order updated',
        variables.status === 'ready' ? 'The student has been notified with a QR pickup pass.' : undefined,
      );
      queryClient.invalidateQueries({ queryKey: ['merchant-orders'] });
      queryClient.invalidateQueries({ queryKey: ['merchant-overview'] });
      queryClient.invalidateQueries({ queryKey: ['merchant-shop'] });
    },
    onError: (error) => toast.error('Could not update order', errorMessage(error)),
  });

  if (statsQuery.isLoading) return <PageSkeleton />;
  if (statsQuery.error || !statsQuery.data) {
    return (
      <Alert tone="red" title="Could not load your dashboard">
        {errorMessage(statsQuery.error, 'Make sure your merchant account is linked to a shop.')}
      </Alert>
    );
  }

  const { stats, shop, rush } = statsQuery.data;
  const activeOrders = ordersQuery.data?.orders ?? [];
  const breaks = shopQuery.data?.breaks ?? [];
  const queue = shop.queue;
  const queueStatus = queueMeta(queue?.status);
  const readyCount = stats.today.ready;
  const statusPie = stats.statuses.map((entry) => ({
    name: statusMeta(entry.status).label,
    value: entry.count,
    color: STATUS_COLORS[entry.status] ?? '#94A3B8',
  }));
  const isPrinting = shop.type === 'printing';

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow={isPrinting ? 'Print counter' : 'Kitchen operations'}
        title={shop.name}
        description={
          shop.isOpen
            ? `Open today ${formatTime(`2000-01-01T${shop.opensAt}:00`)} – ${formatTime(`2000-01-01T${shop.closesAt}:00`)} · ${shop.prepTimeMinutes} min average preparation`
            : 'Your shop is currently closed. Students cannot reserve new pickup slots.'
        }
        actions={
          <>
            <Link to="/merchant/orders">
              <Button variant="secondary" leftIcon={<ClipboardList className="h-4 w-4" />}>All orders</Button>
            </Link>
            <Link to="/merchant/qr">
              <Button leftIcon={<Zap className="h-4 w-4" />}>Scan pickup</Button>
            </Link>
          </>
        }
      />

      {!shop.isOpen ? (
        <Alert tone="amber" icon={CalendarOff} title="Shop is closed">
          Reopen from <Link to="/merchant/settings" className="font-semibold underline">shop settings</Link> to accept new reservations.
        </Alert>
      ) : null}

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label="Orders today" value={stats.today.orders} icon={ShoppingBag} tone="blue" hint={`${stats.allTime.orders} lifetime orders`} />
        <StatCard label="Revenue today" value={money(stats.today.revenueCents)} icon={IndianRupee} tone="green" hint="Paid, non-cancelled orders" />
        <StatCard label="Ready for pickup" value={readyCount} icon={PackageCheck} tone="violet" hint="Students waiting for a QR scan" />
        <StatCard
          label="Avg. preparation"
          value={stats.avgPrepMinutes === null ? '—' : `${stats.avgPrepMinutes} min`}
          icon={Timer}
          tone="cyan"
          hint="Accepted → ready, last 30 days"
        />
      </div>

      <div className="grid gap-5 xl:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
        <div className="space-y-5">
          <Card className="p-5">
            <SectionHeader
              title="Queue radar"
              description="Live capacity and wait estimate for your counter."
              action={<Badge tone={queueStatus.tone} dot>{queueStatus.label}</Badge>}
            />
            <div className="grid gap-4 sm:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)]">
              <div className="rounded-2xl border border-slate-200 bg-slate-50/60 p-4">
                <div className="flex items-end justify-between">
                  <div>
                    <p className="text-[10px] font-bold uppercase tracking-[0.16em] text-slate-400">Current load</p>
                    <p className="mt-1 text-3xl font-bold tracking-tight text-navy-900">{queue ? `${queue.loadPct}%` : '—'}</p>
                  </div>
                  <div className="text-right">
                    <p className="text-[10px] font-bold uppercase tracking-[0.16em] text-slate-400">Est. wait</p>
                    <p className="mt-1 text-lg font-bold text-navy-900">{queue ? `${queue.etaMinutes} min` : '—'}</p>
                  </div>
                </div>
                <ProgressBar value={queue?.loadPct ?? 0} tone={queueStatus.tone === 'green' ? 'green' : queueStatus.tone === 'amber' ? 'amber' : 'red'} className="mt-3 h-2" />
                <p className="mt-2 text-[11px] leading-relaxed text-slate-500">
                  {queue ? `${queue.activeOrders} active · ${queue.pendingOrders} awaiting acceptance · ${queue.todayOrders} orders today` : 'Queue data will appear once orders start arriving.'}
                </p>
                <div className="mt-3 grid grid-cols-3 gap-2">
                  {queue?.nextSlots.slice(0, 3).map((slot) => (
                    <div key={slot.id} className="rounded-lg border border-slate-200 bg-white px-2 py-1.5">
                      <p className="text-[10px] font-bold text-navy-900">{formatTime(slot.startsAt)}</p>
                      <p className="text-[9px] text-slate-400">{slot.remaining}/{slot.capacity} free</p>
                    </div>
                  ))}
                </div>
              </div>
              <div className="space-y-2">
                {[
                  { label: 'Pending', value: stats.today.pending, tone: 'amber' as const, icon: Clock3 },
                  { label: 'In progress', value: stats.today.preparing, tone: 'blue' as const, icon: ChefHat },
                  { label: 'Ready', value: stats.today.ready, tone: 'green' as const, icon: PackageCheck },
                  { label: 'Completed', value: stats.today.completed, tone: 'slate' as const, icon: CheckCircle2 },
                ].map((entry) => (
                  <div key={entry.label} className="flex items-center gap-2.5 rounded-xl border border-slate-200 px-3 py-2.5">
                    <span
                      className={cn(
                        'flex h-8 w-8 items-center justify-center rounded-lg',
                        entry.tone === 'amber' && 'bg-amber-50 text-amber-600',
                        entry.tone === 'blue' && 'bg-brand-50 text-brand-600',
                        entry.tone === 'green' && 'bg-emerald-50 text-emerald-600',
                        entry.tone === 'slate' && 'bg-slate-100 text-slate-500',
                      )}
                    >
                      <entry.icon className="h-4 w-4" />
                    </span>
                    <p className="flex-1 text-[12px] font-semibold text-slate-600">{entry.label}</p>
                    <p className="text-[15px] font-bold text-navy-900">{entry.value}</p>
                  </div>
                ))}
              </div>
            </div>
          </Card>

          <Card className="p-5">
            <SectionHeader
              title="Live order queue"
              description="Accept, prepare and hand over orders. Students see every change instantly."
              action={
                <Link to="/merchant/orders" className="inline-flex items-center gap-1 text-[11px] font-bold text-brand-600 hover:text-brand-700">
                  View all <ArrowRight className="h-3 w-3" />
                </Link>
              }
            />
            {ordersQuery.isLoading ? (
              <div className="space-y-2">
                <div className="skeleton h-14 rounded-xl" />
                <div className="skeleton h-14 rounded-xl" />
              </div>
            ) : activeOrders.length ? (
              <div className="space-y-2">
                {activeOrders.slice(0, 6).map((order) => {
                  const next = NEXT_ACTION[order.status];
                  return (
                    <div key={order.id} className="flex flex-col gap-2 rounded-xl border border-slate-200 p-3 sm:flex-row sm:items-center">
                      <div className="flex min-w-0 flex-1 items-center gap-3">
                        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-slate-100 font-mono text-[10px] font-bold text-slate-500">
                          {order.itemCount}
                        </span>
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <p className="truncate font-mono text-[11.5px] font-bold text-navy-900">{order.orderNo}</p>
                            <StatusBadge status={order.status} type={order.type} />
                          </div>
                          <p className="mt-0.5 truncate text-[11px] text-slate-500">
                            {order.studentName} · {order.itemSummary || 'Order items'} · {formatSlot(order.pickupStartsAt)}
                          </p>
                        </div>
                      </div>
                      <div className="flex items-center gap-2">
                        <p className="mr-1 text-[12px] font-bold text-navy-900">{money(order.totalCents)}</p>
                        {next ? (
                          <Button
                            size="sm"
                            variant={order.status === 'ready' ? 'success' : 'secondary'}
                            loading={updateStatus.isPending && updateStatus.variables?.id === order.id}
                            onClick={() => updateStatus.mutate({ id: order.id, status: next.status })}
                          >
                            {next.label}
                          </Button>
                        ) : null}
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : (
              <EmptyState
                compact
                icon={ClipboardList}
                title="No active orders"
                description="New student orders will appear here automatically as they arrive."
              />
            )}
          </Card>

          <div className="grid gap-5 lg:grid-cols-2">
            <Card className="p-5">
              <SectionHeader title="Orders this week" description="Daily volume across the last 7 days." action={<TrendingUp className="h-4 w-4 text-slate-400" />} />
              <TrendChart data={stats.week} metric="orders" height={190} />
            </Card>
            <Card className="p-5">
              <SectionHeader title="Revenue this week" description="Paid orders, excluding cancellations." action={<IndianRupee className="h-4 w-4 text-slate-400" />} />
              <TrendChart data={stats.week} metric="revenueCents" height={190} color="#10B981" />
            </Card>
          </div>
        </div>

        <div className="space-y-5">
          <Card className="p-5">
            <SectionHeader title="Today's mix" description="Where today's orders are in the pipeline." />
            <StatusPie data={statusPie} height={150} />
            <div className="mt-2 space-y-1.5">
              {statusPie.length ? (
                statusPie.map((entry) => (
                  <div key={entry.name} className="flex items-center gap-2 text-[11.5px]">
                    <span className="h-2 w-2 rounded-full" style={{ backgroundColor: entry.color }} />
                    <span className="flex-1 text-slate-500">{entry.name}</span>
                    <span className="font-bold text-navy-900">{entry.value}</span>
                  </div>
                ))
              ) : (
                <p className="py-2 text-center text-[11px] text-slate-400">No orders yet today.</p>
              )}
            </div>
          </Card>

          <Card className="p-5">
            <SectionHeader
              title="Rush forecast"
              description="Plan staffing around your busy hours."
              action={<Badge tone={rush.confidence === 'medium' ? 'blue' : rush.confidence === 'low' ? 'amber' : 'slate'}>{rush.confidence} confidence</Badge>}
            />
            <RushChart rush={rush} height={150} />
            {!rush.hasEnoughData ? (
              <p className="mt-2 text-[10.5px] leading-relaxed text-amber-600">
                Only {rush.sampleSize} historical orders in the last 14 days — the forecast is a rough early signal.
              </p>
            ) : null}
          </Card>

          <Card className="p-5">
            <SectionHeader
              title="Most popular"
              description="Top sellers across the last 14 days."
              action={isPrinting ? <Printer className="h-4 w-4 text-slate-400" /> : <Flame className="h-4 w-4 text-slate-400" />}
            />
            {stats.popular.length ? (
              <div className="space-y-2">
                {stats.popular.map((item, index) => (
                  <div key={item.name} className="flex items-center gap-2.5">
                    <span className="flex h-6 w-6 items-center justify-center rounded-md bg-slate-100 text-[10px] font-bold text-slate-500">
                      {index + 1}
                    </span>
                    <p className="min-w-0 flex-1 truncate text-[12px] font-semibold text-navy-900">{item.name}</p>
                    <p className="text-[11px] font-bold text-slate-500">× {item.quantity}</p>
                    <p className="w-14 text-right text-[11px] font-semibold text-slate-600">{money(item.revenueCents)}</p>
                  </div>
                ))}
              </div>
            ) : (
              <EmptyState compact icon={Package} title="No sales data yet" description="Popular items appear once students order." />
            )}
          </Card>

          <Card className="p-5">
            <SectionHeader
              title="Staff breaks"
              description="Pause pickup reservations without closing the shop."
              action={<Link to="/merchant/settings" className="text-[11px] font-bold text-brand-600 hover:text-brand-700">Manage</Link>}
            />
            <BreakScheduler breaks={breaks} compact />
          </Card>

          <Card className="overflow-hidden bg-navy-950 p-5 text-white">
            <div className="flex items-center gap-2">
              <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-white/10 text-cyan-300">
                {isPrinting ? <Printer className="h-4 w-4" /> : <UtensilsCrossed className="h-4 w-4" />}
              </span>
              <div>
                <p className="text-[12px] font-bold">Counter quick actions</p>
                <p className="text-[10px] text-slate-400">Everything is stored in your live database.</p>
              </div>
            </div>
            <div className="mt-4 grid gap-2">
              <Link to="/merchant/qr">
                <Button className="w-full justify-start bg-white/10 text-white hover:bg-white/15" variant="ghost" leftIcon={<Zap className="h-4 w-4 text-cyan-300" />}>
                  Verify a QR pickup token
                </Button>
              </Link>
              <Link to="/merchant/orders?status=ready">
                <Button className="w-full justify-start bg-white/10 text-white hover:bg-white/15" variant="ghost" leftIcon={<PackageCheck className="h-4 w-4 text-emerald-300" />}>
                  {readyCount} order{readyCount === 1 ? '' : 's'} waiting for pickup
                </Button>
              </Link>
              <Link to="/merchant/products">
                <Button className="w-full justify-start bg-white/10 text-white hover:bg-white/15" variant="ghost" leftIcon={<Package className="h-4 w-4 text-brand-300" />}>
                  Manage {isPrinting ? 'stationery & services' : 'menu & products'}
                </Button>
              </Link>
            </div>
            <div className="mt-4 flex items-center gap-2 rounded-xl bg-white/[0.06] px-3 py-2 text-[10px] text-slate-400">
              <Radar className="h-3.5 w-3.5 text-cyan-300" />
              Queue capacity is enforced atomically — no overbooking, ever.
            </div>
          </Card>

          <div className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white px-4 py-3 text-[11px] text-slate-500">
            <span className="inline-flex items-center gap-1.5">
              <Sparkles className="h-3.5 w-3.5 text-brand-500" /> Data refreshed {relativeTime(stats.generatedAt)}
            </span>
            <Link to="/merchant/settings" className="font-semibold text-brand-600 hover:text-brand-700">Settings</Link>
          </div>
        </div>
      </div>
    </div>
  );
}

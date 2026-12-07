import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  ArrowUpRight,
  Bell,
  CalendarClock,
  ChevronRight,
  ClipboardList,
  Clock3,
  Coffee,
  Flame,
  QrCode,
  ShoppingBag,
  Sparkles,
  Timer,
  TrendingUp,
  Users,
  UtensilsCrossed,
  Wallet,
} from 'lucide-react';
import { api } from '../../lib/api';
import { useAuth } from '../../context/AuthContext';
import type { NotificationItem, OrderSummary, Queue, Shop, Slot } from '../../lib/types';
import { formatSlot, formatTime, greeting, money, relativeTime, statusMeta } from '../../lib/format';
import { errorMessage } from '../../lib/errors';
import { ShopIcon } from '../../components/ShopIcon';
import { OrderMiniRow } from '../../components/OrderSummaryCard';
import { Alert, Badge, Button, Card, EmptyState, PageSkeleton, ProgressBar, QueueBadge, SectionHeader, StatCard, StatusBadge, cn } from '../../components/ui';

interface OverviewShop extends Omit<Shop, 'productCount' | 'imageUrl'> {
  queue: Queue;
}

interface StudentOverview {
  shops: OverviewShop[];
  activeOrders: OrderSummary[];
  recentOrders: OrderSummary[];
  notifications: NotificationItem[];
  unread: number;
  popular: { id: string; name: string; icon: string; imageUrl: string | null; priceCents: number; shopName: string; shopSlug: string; ordered: number }[];
  nextClass: { label: string; startTime: string; endTime: string; dayOfWeek: number; isTomorrow: boolean; dayLabel: string } | null;
  stats: { activeOrders: number; completedOrders: number; totalSpentCents: number };
  openGroup: { id: string; code: string; status: string; shopName: string; shopSlug: string; shopIcon: string } | null;
}

const STEPS = ['pending', 'accepted', 'preparing', 'ready', 'collected'];

export function StudentHome() {
  const { user } = useAuth();
  const query = useQuery({
    queryKey: ['student-overview'],
    queryFn: () => api.get<StudentOverview>('/student/overview'),
    refetchInterval: 30000,
  });

  if (query.isLoading) return <PageSkeleton />;
  if (query.error || !query.data) {
    return (
      <Alert tone="red" title="Could not load your campus">
        {errorMessage(query.error)}
      </Alert>
    );
  }

  const data = query.data;
  const shopTypeBySlug = Object.fromEntries(data.shops.map((shop) => [shop.slug, shop.type]));
  const primary = data.activeOrders[0];
  const shopPath = (shop: Pick<Shop, 'slug' | 'type'>) => (shop.type === 'printing' ? `/app/print/${shop.slug}` : `/app/canteen/${shop.slug}`);
  const today = new Date();

  return (
    <div className="space-y-7">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-[11px] font-bold uppercase tracking-[0.18em] text-brand-600">
            {today.toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long' })}
          </p>
          <h1 className="mt-1 text-2xl font-bold tracking-tight text-navy-900 sm:text-[30px]">
            {greeting()}, {user?.name.split(' ')[0]}.
          </h1>
          <p className="mt-1 text-[13.5px] text-slate-500">
            {data.activeOrders.length
              ? `You have ${data.activeOrders.length} active order${data.activeOrders.length === 1 ? '' : 's'} on campus.`
              : 'Nothing queued up. Your time is yours.'}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link to="/app/explore"><Button variant="secondary" leftIcon={<UtensilsCrossed className="h-4 w-4" />}>Order food or print</Button></Link>
          {data.openGroup ? (
            <Link to={`/app/group/${data.openGroup.code}`}>
              <Button leftIcon={<Users className="h-4 w-4" />}>Open group · {data.openGroup.code}</Button>
            </Link>
          ) : (
            <Link to="/app/explore"><Button leftIcon={<Users className="h-4 w-4" />}>Start group order</Button></Link>
          )}
        </div>
      </div>

      {/* Active order spotlight */}
      {primary ? (
        <Card className="overflow-hidden border-brand-200/80">
          <div className="flex flex-col gap-4 border-b border-slate-100 bg-gradient-to-r from-brand-50/80 to-cyan-50/30 px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-center gap-3">
              <span className={cn(
                'flex h-11 w-11 items-center justify-center rounded-xl border',
                primary.shopType === 'printing' ? 'border-cyan-200 bg-white text-cyan-700' : 'border-brand-200 bg-white text-brand-700',
              )}>
                <ShopIcon name={primary.shopIcon} type={primary.shopType} />
              </span>
              <div>
                <p className="text-[10px] font-bold uppercase tracking-[0.14em] text-brand-600">Happening now</p>
                <p className="mt-0.5 text-[14px] font-bold text-navy-900">{primary.shopName}</p>
                <p className="text-[11px] text-slate-500">{primary.orderNo} · {formatSlot(primary.pickupStartsAt)}</p>
              </div>
            </div>
            <div className="flex items-center gap-3">
              <div className="text-right">
                <p className="text-[10px] font-medium text-slate-400">Order total</p>
                <p className="text-[15px] font-bold text-navy-900">{money(primary.totalCents)}</p>
              </div>
              <Link to={`/app/orders/${primary.id}`}>
                <Button size="sm" rightIcon={<ArrowRight className="h-3.5 w-3.5" />}>Track order</Button>
              </Link>
            </div>
          </div>
          <div className="px-5 py-5">
            <div className="grid grid-cols-5 gap-1">
              {STEPS.map((step, index) => {
                const active = STEPS.indexOf(primary.status) >= index;
                return (
                  <div key={step} className="flex flex-col items-center text-center">
                    <div className="flex w-full items-center">
                      <span className={cn('h-0.5 flex-1', index === 0 ? 'bg-transparent' : active ? 'bg-brand-500' : 'bg-slate-200')} />
                      <span className={cn(
                        'flex h-7 w-7 shrink-0 items-center justify-center rounded-full border-2 text-[10px] font-bold',
                        active ? 'border-brand-500 bg-brand-500 text-white' : 'border-slate-200 bg-white text-slate-400',
                      )}>
                        {active ? '✓' : index + 1}
                      </span>
                      <span className={cn('h-0.5 flex-1', index === STEPS.length - 1 ? 'bg-transparent' : STEPS.indexOf(primary.status) > index ? 'bg-brand-500' : 'bg-slate-200')} />
                    </div>
                    <p className={cn('mt-1.5 text-[9.5px] font-semibold capitalize', active ? 'text-navy-900' : 'text-slate-400')}>
                      {step === 'ready' ? 'Ready' : step}
                    </p>
                  </div>
                );
              })}
            </div>
            <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl bg-slate-50 px-4 py-3">
              <div className="flex items-center gap-2 text-[11.5px] font-medium text-slate-600">
                <StatusBadge status={primary.status} type={primary.type} />
                {primary.status === 'ready' ? 'Show your QR pass at the counter.' : statusMeta(primary.status).description}
              </div>
              <div className="flex items-center gap-3 text-[11px] font-semibold text-slate-500">
                {primary.status === 'ready' ? (
                  <Link to={`/app/orders/${primary.id}`} className="inline-flex items-center gap-1 rounded-lg bg-emerald-50 px-2.5 py-1 text-emerald-700 hover:bg-emerald-100">
                    <QrCode className="h-3.5 w-3.5" /> View QR pass
                  </Link>
                ) : (
                  <span className="inline-flex items-center gap-1"><Clock3 className="h-3.5 w-3.5" /> Est. {formatTime(primary.estimatedReadyAt)}</span>
                )}
                <Link to={`/app/orders/${primary.id}`} className="inline-flex items-center gap-0.5 text-brand-600 hover:text-brand-700">
                  Details <ChevronRight className="h-3.5 w-3.5" />
                </Link>
              </div>
            </div>
          </div>
        </Card>
      ) : (
        <Card className="flex flex-col items-center justify-between gap-4 bg-navy-950 p-6 text-white sm:flex-row">
          <div className="flex items-center gap-4">
            <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-white/10 text-cyan-300"><Sparkles className="h-6 w-6" /></span>
            <div>
              <p className="text-[15px] font-bold">Your next meal, minus the queue</p>
              <p className="mt-0.5 text-[12px] text-slate-400">Reserve a pickup slot now and walk in when it's ready.</p>
            </div>
          </div>
          <Link to="/app/explore">
            <Button variant="primary" rightIcon={<ArrowRight className="h-4 w-4" />}>Browse campus shops</Button>
          </Link>
        </Card>
      )}

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label="Active orders" value={data.stats.activeOrders} icon={ClipboardList} tone="blue" hint="Live on campus" />
        <StatCard label="Completed pickups" value={data.stats.completedOrders} icon={ShoppingBag} tone="green" hint="All time" />
        <StatCard label="Campus spend" value={money(data.stats.totalSpentCents)} icon={Wallet} tone="violet" hint="Paid demo orders" />
        <StatCard label="Next class" value={data.nextClass ? data.nextClass.startTime : 'Free'} icon={CalendarClock} tone="amber" hint={data.nextClass ? `${data.nextClass.label} · ${data.nextClass.dayLabel}` : 'No classes scheduled'} />
      </div>

      <div className="grid gap-5 lg:grid-cols-[1.65fr_1fr]">
        <div>
          <SectionHeader
            title="Campus right now"
            description="Live queue load, honest ETAs and the next pickup windows."
            action={<Link to="/app/explore" className="inline-flex items-center gap-1 text-[11px] font-semibold text-brand-600 hover:text-brand-700">Explore all <ArrowUpRight className="h-3.5 w-3.5" /></Link>}
          />
          <div className="space-y-3">
            {data.shops.map((shop) => {
              const next = shop.queue?.nextSlots?.[0];
              return (
                <Link key={shop.id} to={shopPath(shop)} className="group card block p-4 transition hover:-translate-y-0.5 hover:border-slate-300 hover:shadow-lift">
                  <div className="flex items-start gap-3.5">
                    <span className={cn(
                      'flex h-12 w-12 shrink-0 items-center justify-center rounded-xl border',
                      shop.type === 'printing' ? 'border-cyan-100 bg-cyan-50 text-cyan-700' : 'border-brand-100 bg-brand-50 text-brand-700',
                    )}>
                      <ShopIcon name={shop.icon} type={shop.type} />
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <p className="text-[14px] font-bold text-navy-900">{shop.name}</p>
                          <p className="mt-0.5 line-clamp-1 text-[11.5px] text-slate-500">{shop.description}</p>
                        </div>
                        <QueueBadge status={shop.queue?.status} />
                      </div>
                      <div className="mt-3 grid grid-cols-3 gap-2 rounded-xl bg-slate-50 px-3 py-2.5 text-[10.5px]">
                        <div>
                          <p className="text-[9px] font-bold uppercase tracking-wide text-slate-400">Queue</p>
                          <p className="mt-0.5 font-semibold text-navy-900">{shop.queue?.loadPct ?? 0}% load</p>
                          <ProgressBar value={shop.queue?.loadPct ?? 0} tone={(shop.queue?.loadPct ?? 0) > 75 ? 'red' : (shop.queue?.loadPct ?? 0) > 40 ? 'amber' : 'green'} className="mt-1.5" />
                        </div>
                        <div>
                          <p className="text-[9px] font-bold uppercase tracking-wide text-slate-400">ETA</p>
                          <p className="mt-0.5 font-semibold text-navy-900">{shop.queue?.etaMinutes ?? shop.prepTimeMinutes} min</p>
                          <p className="mt-1 text-[9px] text-slate-400">{shop.queue?.pendingOrders ?? 0} in prep</p>
                        </div>
                        <div>
                          <p className="text-[9px] font-bold uppercase tracking-wide text-slate-400">Next slot</p>
                          <p className="mt-0.5 font-semibold text-navy-900">{next ? formatTime(next.startsAt) : '—'}</p>
                          <p className="mt-1 text-[9px] text-slate-400">{next ? `${next.remaining} seats left` : 'Check hours'}</p>
                        </div>
                      </div>
                      <div className="mt-2.5 flex items-center justify-between text-[10.5px] font-medium text-slate-400">
                        <span>{shop.isOpen ? `Open until ${shop.closesAt}` : 'Closed right now'} · {shop.type === 'printing' ? 'Print & stationery' : 'Canteen'}</span>
                        <span className="inline-flex items-center gap-0.5 font-semibold text-brand-600 opacity-0 transition group-hover:opacity-100">
                          Order ahead <ArrowRight className="h-3 w-3" />
                        </span>
                      </div>
                    </div>
                  </div>
                </Link>
              );
            })}
          </div>
        </div>

        <div className="space-y-5">
          <Card className="overflow-hidden">
            <div className="flex items-center justify-between border-b border-slate-100 px-5 py-3.5">
              <div className="flex items-center gap-2">
                <CalendarClock className="h-4 w-4 text-brand-500" />
                <p className="text-[12px] font-bold text-navy-900">Your day</p>
              </div>
              <Link to="/app/profile" className="text-[10px] font-semibold text-brand-600 hover:text-brand-700">Timetable</Link>
            </div>
            <div className="p-5">
              {data.nextClass ? (
                <>
                  <p className="text-[10px] font-bold uppercase tracking-wide text-slate-400">{data.nextClass.dayLabel}</p>
                  <p className="mt-1 text-[19px] font-bold tracking-tight text-navy-900">{data.nextClass.startTime} – {data.nextClass.endTime}</p>
                  <p className="mt-0.5 text-[12px] font-semibold text-slate-600">{data.nextClass.label}</p>
                  <div className="mt-3 flex items-start gap-2 rounded-xl bg-amber-50/80 p-3 text-[11px] leading-relaxed text-amber-800">
                    <Clock3 className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                    Pickup slots near this class trigger a break-conflict warning before you order.
                  </div>
                </>
              ) : (
                <div className="py-3 text-center">
                  <p className="text-[13px] font-semibold text-navy-900">No classes in your timetable</p>
                  <p className="mt-1 text-[11px] text-slate-500">Add your weekly classes to get pickup conflict warnings.</p>
                  <Link to="/app/profile" className="mt-3 inline-flex"><Button size="sm" variant="secondary">Add timetable</Button></Link>
                </div>
              )}
              {data.openGroup ? (
                <Link to={`/app/group/${data.openGroup.code}`} className="mt-4 flex items-center gap-2.5 rounded-xl border border-violet-100 bg-violet-50/60 p-3 transition hover:bg-violet-50">
                  <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-violet-100 text-violet-700"><Users className="h-4 w-4" /></span>
                  <div className="min-w-0 flex-1">
                    <p className="text-[11px] font-bold text-violet-900">Group order {data.openGroup.code}</p>
                    <p className="truncate text-[10px] text-violet-600">{data.openGroup.shopName}</p>
                  </div>
                  <ArrowRight className="h-3.5 w-3.5 text-violet-500" />
                </Link>
              ) : null}
            </div>
          </Card>

          <Card className="p-5">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Bell className="h-4 w-4 text-slate-400" />
                <p className="text-[12px] font-bold text-navy-900">Latest updates</p>
              </div>
              <Link to="/app/notifications" className="text-[10px] font-semibold text-brand-600 hover:text-brand-700">View all</Link>
            </div>
            {data.notifications.length ? (
              <div className="mt-3 divide-y divide-slate-50">
                {data.notifications.slice(0, 4).map((item) => (
                  <div key={item.id} className="flex gap-2.5 py-2.5">
                    <span className={cn('mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full', item.isRead ? 'bg-slate-200' : 'bg-brand-500')} />
                    <div className="min-w-0">
                      <p className="truncate text-[11.5px] font-semibold text-navy-900">{item.title}</p>
                      <p className="mt-0.5 line-clamp-1 text-[10.5px] text-slate-500">{item.body}</p>
                      <p className="mt-0.5 text-[9px] text-slate-400">{relativeTime(item.createdAt)}</p>
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <EmptyState compact icon={Bell} title="No updates yet" description="Order updates and campus announcements land here." />
            )}
          </Card>
        </div>
      </div>

      <div>
        <SectionHeader
          title="Popular on campus"
          description="What students have been ordering over the last three weeks."
          action={<Link to="/app/explore" className="inline-flex items-center gap-1 text-[11px] font-semibold text-brand-600 hover:text-brand-700">See menu <ArrowRight className="h-3.5 w-3.5" /></Link>}
        />
        {data.popular.length ? (
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
            {data.popular.map((item) => (
              <Link
                key={item.id}
                to={shopTypeBySlug[item.shopSlug] === 'printing' ? `/app/print/${item.shopSlug}` : `/app/canteen/${item.shopSlug}`}
                className="group rounded-2xl border border-slate-200/80 bg-white p-3.5 shadow-card transition hover:-translate-y-0.5 hover:shadow-lift"
              >
                <div className="flex items-start justify-between">
                  <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-slate-50 text-[22px]">{item.icon || '🍽️'}</span>
                  <span className="inline-flex items-center gap-0.5 rounded-full bg-amber-50 px-1.5 py-0.5 text-[9px] font-bold text-amber-700"><Flame className="h-2.5 w-2.5" /> {item.ordered}</span>
                </div>
                <p className="mt-2.5 line-clamp-2 text-[12px] font-semibold leading-snug text-navy-900">{item.name}</p>
                <p className="mt-1 truncate text-[10px] text-slate-400">{item.shopName}</p>
                <p className="mt-1.5 text-[12.5px] font-bold text-brand-600">{money(item.priceCents)}</p>
              </Link>
            ))}
          </div>
        ) : (
          <Card><EmptyState icon={Coffee} title="No popular items yet" description="Once students start ordering, the most-loved picks will appear here." /></Card>
        )}
      </div>

      <div className="grid gap-5 lg:grid-cols-[1.65fr_1fr]">
        <div>
          <SectionHeader title="Recent orders" action={<Link to="/app/orders" className="inline-flex items-center gap-1 text-[11px] font-semibold text-brand-600 hover:text-brand-700">All orders <ArrowRight className="h-3.5 w-3.5" /></Link>} />
          <Card className="p-2">
            {data.recentOrders.length ? (
              <div className="divide-y divide-slate-50">
                {data.recentOrders.map((order) => <OrderMiniRow key={order.id} order={order} to={`/app/orders/${order.id}`} />)}
              </div>
            ) : (
              <EmptyState compact icon={ClipboardList} title="No orders yet" description="Your first canteen or print order will appear here." action={<Link to="/app/explore"><Button size="sm">Explore shops</Button></Link>} />
            )}
          </Card>
        </div>
        <Card className="p-5">
          <div className="flex items-center gap-2">
            <TrendingUp className="h-4 w-4 text-emerald-500" />
            <p className="text-[12px] font-bold text-navy-900">Flow tip</p>
          </div>
          <p className="mt-2 text-[12px] leading-relaxed text-slate-500">
            Canteen queue peaks between 12:00 and 13:00. Reserving a 13:15 slot usually saves 8–12 minutes compared to walking in.
          </p>
          <div className="mt-4 grid grid-cols-2 gap-2">
            <div className="rounded-xl bg-slate-50 p-3">
              <p className="text-[9px] font-bold uppercase tracking-wide text-slate-400">Peak window</p>
              <p className="mt-1 text-[12px] font-semibold text-navy-900">12:00 – 13:00</p>
            </div>
            <div className="rounded-xl bg-emerald-50 p-3">
              <p className="text-[9px] font-bold uppercase tracking-wide text-emerald-600">Calm window</p>
              <p className="mt-1 text-[12px] font-semibold text-emerald-800">13:15 – 14:30</p>
            </div>
          </div>
          <div className="mt-4 flex items-center gap-2 text-[10px] font-medium text-slate-400">
            <Timer className="h-3.5 w-3.5" /> Heuristic based on recent campus order history.
          </div>
        </Card>
      </div>
    </div>
  );
}

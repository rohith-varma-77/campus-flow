import { useState } from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  ArrowUpRight,
  Building2,
  CalendarClock,
  CheckCircle2,
  ClipboardList,
  IndianRupee,
  Megaphone,
  MessageSquareWarning,
  Radio,
  Send,
  ShoppingBag,
  Store,
  TrendingUp,
  Users,
} from 'lucide-react';
import { api } from '../../lib/api';
import type { AdminStats } from '../../lib/types';
import { formatSlot, money, relativeTime, statusMeta } from '../../lib/format';
import { errorMessage } from '../../lib/errors';
import { useToast } from '../../context/ToastContext';
import { ShopIcon } from '../../components/ShopIcon';
import { TrendChart, StatusPie } from '../../components/Charts';
import {
  Alert,
  Badge,
  Button,
  Card,
  EmptyState,
  Input,
  Modal,
  PageHeader,
  PageSkeleton,
  SectionHeader,
  StatCard,
  StatusBadge,
  Textarea,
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

export function AdminOverview() {
  const toast = useToast();
  const [broadcastOpen, setBroadcastOpen] = useState(false);
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');

  const query = useQuery({
    queryKey: ['admin-overview'],
    queryFn: () => api.get<{ stats: AdminStats }>('/admin/stats'),
    refetchInterval: 30_000,
  });

  const broadcast = useMutation({
    mutationFn: () => api.post<{ sent: number }>('/admin/broadcast', { title: title.trim(), body: body.trim() }),
    onSuccess: (data) => {
      toast.success('Broadcast sent', `Delivered to ${data.sent} active student and merchant account${data.sent === 1 ? '' : 's'}.`);
      setBroadcastOpen(false);
      setTitle('');
      setBody('');
    },
    onError: (error) => toast.error('Could not send broadcast', errorMessage(error)),
  });

  if (query.isLoading) return <PageSkeleton />;
  if (query.error || !query.data) {
    return <Alert tone="red" title="Could not load campus analytics">{errorMessage(query.error)}</Alert>;
  }

  const { stats } = query.data;
  const { totals } = stats;
  const pie = stats.statusBreakdown.map((entry) => ({
    name: statusMeta(entry.status).label,
    value: entry.count,
    color: STATUS_COLORS[entry.status] ?? '#94A3B8',
  }));

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Campus command centre"
        title="Operations overview"
        description="Live campus-wide health across canteens, print counters, students and merchants — with one-tap broadcasting."
        actions={
          <>
            <Link to="/admin/reports">
              <Button variant="secondary" leftIcon={<MessageSquareWarning className="h-4 w-4" />}>
                Reports {stats.complaints.open ? <span className="ml-1 rounded-full bg-rose-100 px-1.5 text-[10px] font-bold text-rose-600">{stats.complaints.open}</span> : null}
              </Button>
            </Link>
            <Button leftIcon={<Megaphone className="h-4 w-4" />} onClick={() => setBroadcastOpen(true)}>Broadcast</Button>
          </>
        }
      />

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label="Students" value={totals.students} icon={Users} tone="blue" hint="Active campus accounts" />
        <StatCard label="Merchants" value={totals.merchants} icon={Store} tone="violet" hint={`${totals.shops} shops on campus`} />
        <StatCard label="Orders" value={totals.orders} icon={ClipboardList} tone="cyan" hint={`${totals.activeOrders} active · ${totals.completedOrders} collected`} />
        <StatCard label="Campus revenue" value={money(totals.revenueCents)} icon={IndianRupee} tone="green" hint="Paid demo orders" />
      </div>

      <div className="grid gap-5 xl:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
        <div className="space-y-5">
          <div className="grid gap-5 lg:grid-cols-2">
            <Card className="p-5">
              <SectionHeader title="Order volume" description="Campus-wide orders over the last 7 days." action={<TrendingUp className="h-4 w-4 text-slate-400" />} />
              <TrendChart data={stats.trends} metric="orders" height={200} />
            </Card>
            <Card className="p-5">
              <SectionHeader title="Revenue trend" description="Paid orders, excluding cancellations." action={<IndianRupee className="h-4 w-4 text-slate-400" />} />
              <TrendChart data={stats.trends} metric="revenueCents" height={200} color="#10B981" />
            </Card>
          </div>

          <Card className="overflow-hidden">
            <div className="flex items-center justify-between gap-2 border-b border-slate-100 px-5 py-4">
              <div>
                <h2 className="text-sm font-bold text-navy-900">Shop performance</h2>
                <p className="mt-0.5 text-[11.5px] text-slate-500">Orders, revenue and live load by shop.</p>
              </div>
              <Link to="/admin/shops" className="inline-flex items-center gap-1 text-[11px] font-bold text-brand-600 hover:text-brand-700">
                Manage shops <ArrowRight className="h-3 w-3" />
              </Link>
            </div>
            {stats.shops.length ? (
              <div className="divide-y divide-slate-50">
                {stats.shops.map((shop) => (
                  <div key={shop.id} className="flex items-center gap-3 px-5 py-3">
                    <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-slate-200 bg-slate-50 text-slate-600">
                      <ShopIcon name={shop.icon} type={shop.type as 'canteen' | 'printing'} className="h-4.5 w-4.5" />
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <p className="truncate text-[12.5px] font-bold text-navy-900">{shop.name}</p>
                        <Badge tone={shop.isOpen ? 'green' : 'slate'} dot>{shop.isOpen ? 'Open' : 'Closed'}</Badge>
                        <Badge tone={shop.type === 'printing' ? 'cyan' : 'blue'}>{shop.type === 'printing' ? 'Print' : 'Canteen'}</Badge>
                      </div>
                      <p className="mt-0.5 text-[10.5px] text-slate-400">
                        {shop.orders} orders · {shop.activeOrders} active · {shop.avgPrepMinutes === null ? 'no prep data' : `${shop.avgPrepMinutes} min prep`}
                      </p>
                    </div>
                    <div className="text-right">
                      <p className="text-[12.5px] font-bold text-navy-900">{money(shop.revenueCents)}</p>
                      <p className="text-[9.5px] text-slate-400">revenue</p>
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <EmptyState compact icon={Building2} title="No shops yet" description="Create the first campus shop to get started." action={<Link to="/admin/shops"><Button size="sm">Create a shop</Button></Link>} />
            )}
          </Card>

          <Card className="overflow-hidden">
            <div className="flex items-center justify-between gap-2 border-b border-slate-100 px-5 py-4">
              <div>
                <h2 className="text-sm font-bold text-navy-900">Recent orders</h2>
                <p className="mt-0.5 text-[11.5px] text-slate-500">The latest activity across every campus shop.</p>
              </div>
              <Link to="/admin/orders" className="inline-flex items-center gap-1 text-[11px] font-bold text-brand-600 hover:text-brand-700">
                All orders <ArrowRight className="h-3 w-3" />
              </Link>
            </div>
            {stats.recentOrders.length ? (
              <div className="divide-y divide-slate-50">
                {stats.recentOrders.map((order) => (
                  <Link key={order.id} to={`/admin/orders?focus=${order.id}`} className="flex items-center gap-3 px-5 py-3 transition hover:bg-slate-50/70">
                    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-slate-500">
                      <ShopIcon name={order.shopIcon} type={order.type} className="h-4 w-4" />
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <p className="truncate font-mono text-[11px] font-bold text-navy-900">{order.orderNo}</p>
                        <StatusBadge status={order.status} type={order.type} />
                      </div>
                      <p className="mt-0.5 truncate text-[10.5px] text-slate-500">{order.studentName} · {order.shopName} · {relativeTime(order.createdAt)}</p>
                    </div>
                    <p className="text-[12px] font-bold text-navy-900">{money(order.totalCents)}</p>
                    <ArrowUpRight className="h-3.5 w-3.5 shrink-0 text-slate-300" />
                  </Link>
                ))}
              </div>
            ) : (
              <EmptyState compact icon={ShoppingBag} title="No orders yet" description="Orders appear here as soon as students start buying." />
            )}
          </Card>
        </div>

        <div className="space-y-5">
          <Card className="p-5">
            <SectionHeader title="Campus pipeline" description="Every order in the system, by status." />
            <StatusPie data={pie} height={160} />
            <div className="mt-2 space-y-1.5">
              {pie.length ? (
                pie.map((entry) => (
                  <div key={entry.name} className="flex items-center gap-2 text-[11.5px]">
                    <span className="h-2 w-2 rounded-full" style={{ backgroundColor: entry.color }} />
                    <span className="flex-1 text-slate-500">{entry.name}</span>
                    <span className="font-bold text-navy-900">{entry.value}</span>
                  </div>
                ))
              ) : (
                <p className="py-2 text-center text-[11px] text-slate-400">No orders on campus yet.</p>
              )}
            </div>
          </Card>

          <div className="grid grid-cols-2 gap-3">
            <Card className="p-4">
              <p className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wide text-slate-400">
                <CheckCircle2 className="h-3.5 w-3.5 text-emerald-500" /> Completed
              </p>
              <p className="mt-1.5 text-[24px] font-bold leading-none text-navy-900">{totals.completedOrders}</p>
              <p className="mt-1 text-[10px] text-slate-400">collected orders</p>
            </Card>
            <Card className="p-4">
              <p className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wide text-slate-400">
                <CalendarClock className="h-3.5 w-3.5 text-amber-500" /> Active now
              </p>
              <p className="mt-1.5 text-[24px] font-bold leading-none text-navy-900">{totals.activeOrders}</p>
              <p className="mt-1 text-[10px] text-slate-400">in the kitchen or queue</p>
            </Card>
          </div>

          <Card className="p-5">
            <SectionHeader
              title="Reports inbox"
              description="Student complaints waiting for triage."
              action={<Badge tone={stats.complaints.open ? 'amber' : 'green'} dot>{stats.complaints.open} open</Badge>}
            />
            <div className="rounded-xl border border-slate-200 bg-slate-50/60 p-4">
              <div className="flex items-end justify-between">
                <div>
                  <p className="text-[10px] font-bold uppercase tracking-wide text-slate-400">Total reports</p>
                  <p className="mt-1 text-2xl font-bold text-navy-900">{stats.complaints.total}</p>
                </div>
                <div className="text-right">
                  <p className="text-[10px] font-bold uppercase tracking-wide text-slate-400">Open</p>
                  <p className="mt-1 text-2xl font-bold text-amber-600">{stats.complaints.open}</p>
                </div>
              </div>
            </div>
            <Link to="/admin/reports" className="mt-3 block">
              <Button variant="secondary" className="w-full" rightIcon={<ArrowRight className="h-3.5 w-3.5" />}>
                Review student reports
              </Button>
            </Link>
          </Card>

          <Card className="overflow-hidden bg-navy-950 p-5 text-white">
            <div className="flex items-center gap-2">
              <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-white/10 text-cyan-300">
                <Radio className="h-4 w-4" />
              </span>
              <div>
                <p className="text-[12px] font-bold">Campus broadcast</p>
                <p className="text-[10px] text-slate-400">Reach every student and merchant at once.</p>
              </div>
            </div>
            <p className="mt-3 text-[11px] leading-relaxed text-slate-400">
              Use broadcasts for closures, new shops, maintenance windows or urgent pickup notices. Every recipient gets an in-app notification instantly.
            </p>
            <Button
              className="mt-4 w-full bg-white text-navy-900 hover:bg-slate-100"
              variant="secondary"
              leftIcon={<Megaphone className="h-4 w-4" />}
              onClick={() => setBroadcastOpen(true)}
            >
              Compose broadcast
            </Button>
            <p className="mt-3 flex items-center gap-1.5 text-[9.5px] text-slate-500">
              <Send className="h-3 w-3" /> Delivery is recorded per recipient in the database.
            </p>
          </Card>

          <div className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white px-4 py-3 text-[10.5px] text-slate-500">
            <span>Updated {relativeTime(stats.generatedAt)}</span>
            <span className="inline-flex items-center gap-1 font-semibold text-emerald-600">
              <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-emerald-500" /> Live data
            </span>
          </div>
        </div>
      </div>

      <Modal
        open={broadcastOpen}
        onClose={() => setBroadcastOpen(false)}
        title="Send a campus broadcast"
        description="Every active student and merchant account will receive an in-app notification."
        footer={
          <>
            <Button variant="ghost" onClick={() => setBroadcastOpen(false)}>Cancel</Button>
            <Button
              leftIcon={<Send className="h-4 w-4" />}
              loading={broadcast.isPending}
              disabled={title.trim().length < 3 || body.trim().length < 3}
              onClick={() => broadcast.mutate()}
            >
              Send broadcast
            </Button>
          </>
        }
      >
        <div className="space-y-3.5">
          <Input
            label="Title"
            value={title}
            maxLength={100}
            onChange={(event) => setTitle(event.target.value)}
            placeholder="Canteen closed for maintenance"
          />
          <Textarea
            label="Message"
            value={body}
            maxLength={500}
            rows={4}
            onChange={(event) => setBody(event.target.value)}
            placeholder="The Rustic Table will close at 4 PM today for equipment servicing. Pickup slots after 4 PM are cancelled and refunded."
          />
          <Alert tone="blue" title="This cannot be unsent">
            Notifications are stored per recipient and also pushed live to anyone with Campus Flow open.
          </Alert>
        </div>
      </Modal>
    </div>
  );
}

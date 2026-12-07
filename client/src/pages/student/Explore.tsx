import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, useNavigate } from 'react-router-dom';
import {
  ArrowRight,
  ArrowUpRight,
  Clock3,
  Compass,
  Plus,
  Printer,
  Radar,
  Search,
  Store,
  Timer,
  Users,
  UtensilsCrossed,
} from 'lucide-react';
import { api } from '../../lib/api';
import type { Queue, Shop } from '../../lib/types';
import { formatTime, queueMeta } from '../../lib/format';
import { errorMessage } from '../../lib/errors';
import { ShopIcon } from '../../components/ShopIcon';
import { Alert, Badge, Button, Card, EmptyState, PageSkeleton, ProgressBar, QueueBadge, SearchField, SectionHeader, Tabs, cn } from '../../components/ui';
import { useToast } from '../../context/ToastContext';

type ExploreShop = Shop & { queue: Queue };
type MyGroup = { id: string; code: string; status: string; shop: { name: string; slug: string; icon: string } | null; itemCount: number; createdAt: string };

const FILTERS = [
  { value: 'all', label: 'All services' },
  { value: 'canteen', label: 'Canteen' },
  { value: 'printing', label: 'Print & stationery' },
];

export function Explore() {
  const [filter, setFilter] = useState<'all' | 'canteen' | 'printing'>('all');
  const [search, setSearch] = useState('');
  const [joinCode, setJoinCode] = useState('');
  const navigate = useNavigate();
  const toast = useToast();
  const queryClient = useQueryClient();

  const shopsQuery = useQuery({
    queryKey: ['shops', filter],
    queryFn: () => api.get<{ shops: ExploreShop[] }>(`/shops${filter === 'all' ? '' : `?type=${filter}`}`),
    refetchInterval: 45000,
  });

  const groupsQuery = useQuery({
    queryKey: ['my-groups'],
    queryFn: () => api.get<{ groups: MyGroup[] }>('/groups/mine'),
  });

  const join = useMutation({
    mutationFn: (code: string) => api.post<{ group: { code: string } }>('/groups/join', { code }),
    onSuccess: (data) => {
      toast.success('Joined group order', 'Add your items to the shared cart.');
      queryClient.invalidateQueries({ queryKey: ['my-groups'] });
      navigate(`/app/group/${data.group.code}`);
    },
    onError: (error) => toast.error('Could not join group', errorMessage(error)),
  });

  const startGroup = useMutation({
    mutationFn: (shopId: string) => api.post<{ group: { code: string } }>('/groups', { shopId }),
    onSuccess: (data) => {
      queryClient.invalidateQueries({ queryKey: ['my-groups'] });
      navigate(`/app/group/${data.group.code}`);
    },
    onError: (error) => toast.error('Could not start group order', errorMessage(error)),
  });

  const shops = (shopsQuery.data?.shops ?? []).filter((shop) =>
    search ? `${shop.name} ${shop.description}`.toLowerCase().includes(search.toLowerCase()) : true,
  );
  const queueSorted = [...(shopsQuery.data?.shops ?? [])].sort((a, b) => (b.queue?.loadPct ?? 0) - (a.queue?.loadPct ?? 0));
  const groups = groupsQuery.data?.groups ?? [];

  return (
    <div className="space-y-7">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-[11px] font-bold uppercase tracking-[0.18em] text-brand-600">Campus services</p>
          <h1 className="mt-1 text-2xl font-bold tracking-tight text-navy-900 sm:text-[30px]">Explore campus</h1>
          <p className="mt-1 text-[13.5px] text-slate-500">Compare live queues, reserve a pickup window or join a shared group order.</p>
        </div>
        <div className="flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2 text-[11px] font-semibold text-slate-500 shadow-sm">
          <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-emerald-500" /> Live queue data refreshes automatically
        </div>
      </div>

      <div className="grid gap-5 lg:grid-cols-[1.65fr_1fr]">
        <div>
          <SectionHeader title="Find a service" description="Search the canteens, print desk and stationery counter for this campus." />
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
            <SearchField value={search} onChange={setSearch} placeholder="Search shops or services..." className="sm:max-w-xs" />
            <Tabs tabs={FILTERS} value={filter} onChange={(value) => setFilter(value as typeof filter)} />
          </div>

          {shopsQuery.isLoading ? (
            <div className="mt-5 space-y-3">
              {Array.from({ length: 2 }).map((_, index) => <div key={index} className="skeleton h-44 rounded-2xl" />)}
            </div>
          ) : shopsQuery.error ? (
            <Alert tone="red" title="Could not load shops" className="mt-5">{errorMessage(shopsQuery.error)}</Alert>
          ) : shops.length ? (
            <div className="mt-5 space-y-3">
              {shops.map((shop) => {
                const path = shop.type === 'printing' ? `/app/print/${shop.slug}` : `/app/canteen/${shop.slug}`;
                return (
                  <Card key={shop.id} hover className="overflow-hidden p-0">
                    <div className="flex flex-col gap-4 p-5 sm:flex-row">
                      <span className={cn(
                        'flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl border',
                        shop.type === 'printing' ? 'border-cyan-100 bg-cyan-50 text-cyan-700' : 'border-brand-100 bg-brand-50 text-brand-700',
                      )}>
                        <ShopIcon name={shop.icon} type={shop.type} className="h-6 w-6" />
                      </span>
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-start justify-between gap-2">
                          <div>
                            <div className="flex flex-wrap items-center gap-2">
                              <h2 className="text-[16px] font-bold text-navy-900">{shop.name}</h2>
                              <QueueBadge status={shop.queue?.status} />
                              {!shop.isOpen ? <Badge tone="slate">Closed</Badge> : null}
                            </div>
                            <p className="mt-1 max-w-xl text-[12.5px] leading-relaxed text-slate-500">{shop.description}</p>
                          </div>
                          <div className="text-right">
                            <p className="text-[10px] font-bold uppercase tracking-wide text-slate-400">ETA</p>
                            <p className="text-[16px] font-bold text-navy-900">{shop.queue?.etaMinutes ?? shop.prepTimeMinutes} min</p>
                          </div>
                        </div>

                        <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
                          {[
                            ['Queue load', `${shop.queue?.loadPct ?? 0}%`],
                            ['In preparation', String(shop.queue?.pendingOrders ?? 0)],
                            ['Next slot', shop.queue?.nextSlots?.[0] ? formatTime(shop.queue.nextSlots[0].startsAt) : '—'],
                            ['Products', String(shop.productCount ?? 0)],
                          ].map(([label, value]) => (
                            <div key={label} className="rounded-lg bg-slate-50 px-2.5 py-2">
                              <p className="text-[9px] font-bold uppercase tracking-wide text-slate-400">{label}</p>
                              <p className="mt-0.5 text-[12px] font-semibold text-navy-900">{value}</p>
                            </div>
                          ))}
                        </div>
                        <ProgressBar value={shop.queue?.loadPct ?? 0} tone={(shop.queue?.loadPct ?? 0) >= 80 ? 'red' : (shop.queue?.loadPct ?? 0) >= 40 ? 'amber' : 'green'} className="mt-3" />

                        <div className="mt-4 flex flex-wrap items-center gap-2">
                          <Link to={path}>
                            <Button size="sm" rightIcon={<ArrowRight className="h-3.5 w-3.5" />}>
                              {shop.type === 'printing' ? 'Start a print request' : 'Order from menu'}
                            </Button>
                          </Link>
                          {shop.type === 'canteen' ? (
                            <Button
                              size="sm"
                              variant="secondary"
                              leftIcon={<Users className="h-3.5 w-3.5" />}
                              loading={startGroup.isPending && startGroup.variables === shop.id}
                              onClick={() => startGroup.mutate(shop.id)}
                            >
                              Start group order
                            </Button>
                          ) : (
                            <span className="inline-flex items-center gap-1.5 text-[10.5px] font-medium text-slate-400">
                              <Printer className="h-3.5 w-3.5" /> PDF / DOCX · private storage
                            </span>
                          )}
                          <span className="ml-auto text-[10px] font-medium text-slate-400">
                            {shop.isOpen ? `Open ${shop.opensAt}–${shop.closesAt}` : 'Closed · check hours'}
                          </span>
                        </div>
                      </div>
                    </div>
                  </Card>
                );
              })}
            </div>
          ) : (
            <Card className="mt-5">
              <EmptyState icon={Search} title="No shops match your search" description="Try another keyword or switch the service filter." />
            </Card>
          )}
        </div>

        <div className="space-y-5">
          <Card className="overflow-hidden">
            <div className="flex items-center justify-between border-b border-slate-100 px-5 py-3.5">
              <div className="flex items-center gap-2">
                <Radar className="h-4 w-4 text-brand-500" />
                <p className="text-[12px] font-bold text-navy-900">Queue radar</p>
              </div>
              <Badge tone="green" dot>Live</Badge>
            </div>
            <div className="space-y-4 p-5">
              {queueSorted.map((shop) => {
                const meta = queueMeta(shop.queue?.status);
                return (
                  <div key={shop.id}>
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex min-w-0 items-center gap-2">
                        <span className={cn('flex h-7 w-7 items-center justify-center rounded-lg', meta.tone === 'green' ? 'bg-emerald-50 text-emerald-600' : meta.tone === 'amber' ? 'bg-amber-50 text-amber-600' : 'bg-rose-50 text-rose-600')}>
                          <Store className="h-3.5 w-3.5" />
                        </span>
                        <span className="truncate text-[11.5px] font-semibold text-navy-900">{shop.name}</span>
                      </div>
                      <span className="shrink-0 text-[10px] font-bold" style={{ color: meta.color }}>{meta.label}</span>
                    </div>
                    <div className="mt-1.5 flex items-center gap-2">
                      <ProgressBar value={shop.queue?.loadPct ?? 0} tone={meta.tone} className="flex-1" />
                      <span className="w-8 text-right text-[10px] font-semibold text-slate-500">{shop.queue?.loadPct ?? 0}%</span>
                    </div>
                    <p className="mt-1 text-[9.5px] text-slate-400">
                      {shop.queue?.pendingOrders ?? 0} in preparation · ETA {shop.queue?.etaMinutes ?? shop.prepTimeMinutes} min
                    </p>
                  </div>
                );
              })}
            </div>
            <div className="border-t border-slate-100 bg-slate-50/60 px-5 py-3 text-[10px] leading-relaxed text-slate-400">
              Queue load is capacity booked over the next two hours. ETAs include prep waves and active orders.
            </div>
          </Card>

          <Card className="p-5">
            <div className="flex items-center gap-2">
              <Users className="h-4 w-4 text-violet-500" />
              <p className="text-[12px] font-bold text-navy-900">Join a group order</p>
            </div>
            <p className="mt-1.5 text-[11.5px] leading-relaxed text-slate-500">Have an invite code? Jump into a friend's shared cart and add your own items.</p>
            <form
              className="mt-3 flex gap-2"
              onSubmit={(event) => {
                event.preventDefault();
                if (joinCode.trim().length >= 4) join.mutate(joinCode.trim().toUpperCase());
              }}
            >
              <input
                value={joinCode}
                onChange={(event) => setJoinCode(event.target.value.toUpperCase())}
                placeholder="e.g. FLOW25"
                maxLength={10}
                className="h-10 w-full rounded-xl border border-slate-200 bg-white px-3 font-mono text-[13px] font-bold uppercase tracking-wider text-navy-900 placeholder:font-sans placeholder:font-normal placeholder:normal-case placeholder:tracking-normal placeholder:text-slate-400 focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-500/20"
              />
              <Button type="submit" size="sm" className="h-10 shrink-0" loading={join.isPending}>Join</Button>
            </form>
            {groups.length ? (
              <div className="mt-4 space-y-2">
                <p className="text-[9px] font-bold uppercase tracking-wide text-slate-400">Your open groups</p>
                {groups.map((group) => (
                  <Link key={group.id} to={`/app/group/${group.code}`} className="flex items-center gap-2.5 rounded-xl border border-slate-200 px-3 py-2.5 transition hover:border-violet-300 hover:bg-violet-50/40">
                    <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-violet-50 text-violet-700"><Users className="h-3.5 w-3.5" /></span>
                    <div className="min-w-0 flex-1">
                      <p className="text-[11px] font-bold text-navy-900">{group.shop?.name || 'Group order'}</p>
                      <p className="text-[9.5px] text-slate-400"><span className="font-mono">{group.code}</span> · {group.itemCount} item{group.itemCount === 1 ? '' : 's'}</p>
                    </div>
                    <ArrowUpRight className="h-3.5 w-3.5 text-slate-400" />
                  </Link>
                ))}
              </div>
            ) : null}
          </Card>

          <Card className="bg-navy-950 p-5 text-white">
            <div className="flex items-center gap-2 text-cyan-300">
              <Compass className="h-4 w-4" />
              <p className="text-[10px] font-bold uppercase tracking-[0.16em]">How pickup works</p>
            </div>
            <p className="mt-2 text-[12px] leading-relaxed text-slate-300">
              Slots are reserved atomically. If someone takes the last seat while you're checking out, Campus Flow immediately offers the next best alternatives.
            </p>
            <div className="mt-4 flex flex-wrap gap-2">
              <span className="inline-flex items-center gap-1 rounded-full bg-white/10 px-2 py-1 text-[9px] font-semibold text-slate-200"><Timer className="h-3 w-3" /> 15 min windows</span>
              <span className="inline-flex items-center gap-1 rounded-full bg-white/10 px-2 py-1 text-[9px] font-semibold text-slate-200"><Clock3 className="h-3 w-3" /> 3-day horizon</span>
            </div>
          </Card>
        </div>
      </div>
    </div>
  );
}

import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { ClipboardList, Compass, History, Search, Timer, TrendingUp } from 'lucide-react';
import { api } from '../../lib/api';
import type { OrderSummary } from '../../lib/types';
import { money } from '../../lib/format';
import { errorMessage } from '../../lib/errors';
import { OrderSummaryCard } from '../../components/OrderSummaryCard';
import {
  Alert,
  Button,
  Card,
  EmptyState,
  PageHeader,
  PageSkeleton,
  SearchField,
  StatCard,
  Tabs,
} from '../../components/ui';

type Filter = 'all' | 'active' | 'history';
const ACTIVE = new Set(['pending', 'accepted', 'preparing', 'ready']);

export function StudentOrders() {
  const [filter, setFilter] = useState<Filter>('all');
  const [search, setSearch] = useState('');

  const query = useQuery({
    queryKey: ['student-orders'],
    queryFn: () => api.get<{ orders: OrderSummary[] }>('/student/orders'),
    refetchInterval: 20_000,
  });

  const orders = query.data?.orders ?? [];
  const activeOrders = orders.filter((order) => ACTIVE.has(order.status));
  const historyOrders = orders.filter((order) => !ACTIVE.has(order.status));
  const completed = orders.filter((order) => order.status === 'collected');
  const spent = completed.reduce((sum, order) => sum + order.totalCents, 0);

  const visible = useMemo(() => {
    const pool = filter === 'active' ? activeOrders : filter === 'history' ? historyOrders : orders;
    if (!search.trim()) return pool;
    const term = search.trim().toLowerCase();
    return pool.filter((order) =>
      `${order.orderNo} ${order.shopName} ${order.itemSummary || ''} ${order.status}`.toLowerCase().includes(term),
    );
  }, [filter, orders, activeOrders, historyOrders, search]);

  if (query.isLoading) return <PageSkeleton />;
  if (query.error) {
    return (
      <Alert tone="red" title="Could not load your orders">
        {errorMessage(query.error)}
      </Alert>
    );
  }

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Your activity"
        title="My orders"
        description="Every canteen order and print request, with live pickup status and QR collection passes."
        actions={
          <Link to="/app/explore">
            <Button leftIcon={<Compass className="h-4 w-4" />}>Order something new</Button>
          </Link>
        }
      />

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label="Active orders" value={activeOrders.length} icon={Timer} tone="blue" hint="Being prepared or ready" />
        <StatCard label="Total orders" value={orders.length} icon={ClipboardList} tone="violet" hint="All time on this campus" />
        <StatCard label="Collected" value={completed.length} icon={History} tone="green" hint="Successful pickups" />
        <StatCard label="Spent on campus" value={money(spent)} icon={TrendingUp} tone="cyan" hint="Paid demo orders" />
      </div>

      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <Tabs
          tabs={[
            { value: 'all', label: 'All orders', count: orders.length },
            { value: 'active', label: 'Active', count: activeOrders.length },
            { value: 'history', label: 'History', count: historyOrders.length },
          ]}
          value={filter}
          onChange={(value) => setFilter(value as Filter)}
        />
        <SearchField value={search} onChange={setSearch} placeholder="Search order number or shop..." className="lg:w-80" />
      </div>

      {visible.length ? (
        <div className="grid gap-3 xl:grid-cols-2">
          {visible.map((order) => (
            <OrderSummaryCard key={order.id} order={order} to={`/app/orders/${order.id}`} />
          ))}
        </div>
      ) : (
        <Card>
          <EmptyState
            icon={search ? Search : ClipboardList}
            title={search ? 'No orders match your search' : filter === 'active' ? 'No active orders right now' : 'No orders here yet'}
            description={
              search
                ? 'Try a different order number or shop name.'
                : filter === 'active'
                  ? 'When you reserve a pickup slot, live progress appears here.'
                  : 'Order food or a printout and it will show up in this list.'
            }
            action={
              search ? (
                <Button variant="secondary" onClick={() => setSearch('')}>Clear search</Button>
              ) : (
                <Link to="/app/explore"><Button>Explore campus shops</Button></Link>
              )
            }
          />
        </Card>
      )}
    </div>
  );
}

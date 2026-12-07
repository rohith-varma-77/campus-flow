import { useEffect, useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useSearchParams } from 'react-router-dom';
import {
  ClipboardList,
  Search,
  Store,
  Timer,
  XCircle,
} from 'lucide-react';
import { api } from '../../lib/api';
import type { AdminShop, OrderSummary } from '../../lib/types';
import { formatSlot, money, relativeTime } from '../../lib/format';
import { errorMessage } from '../../lib/errors';
import { useToast } from '../../context/ToastContext';
import { OrderDetailPanel } from '../../components/OrderDetailPanel';
import { ShopIcon } from '../../components/ShopIcon';
import {
  Alert,
  Badge,
  Button,
  Card,
  EmptyState,
  Modal,
  PageHeader,
  PageSkeleton,
  SearchField,
  Select,
  StatusBadge,
  Tabs,
  useDebouncedValue,
} from '../../components/ui';

type Filter = 'all' | 'active' | 'pending' | 'preparing' | 'ready' | 'collected' | 'cancelled';

const FILTERS: { value: Filter; label: string }[] = [
  { value: 'all', label: 'All' },
  { value: 'active', label: 'Active' },
  { value: 'pending', label: 'Pending' },
  { value: 'preparing', label: 'Preparing' },
  { value: 'ready', label: 'Ready' },
  { value: 'collected', label: 'Collected' },
  { value: 'cancelled', label: 'Cancelled' },
];

export function AdminOrders() {
  const toast = useToast();
  const queryClient = useQueryClient();
  const [params] = useSearchParams();
  const focus = params.get('focus');
  const [filter, setFilter] = useState<Filter>('all');
  const [shopId, setShopId] = useState('all');
  const [search, setSearch] = useState('');
  const debounced = useDebouncedValue(search, 250);
  const [selected, setSelected] = useState<string | null>(focus);

  useEffect(() => {
    if (focus) setSelected(focus);
  }, [focus]);

  const ordersQuery = useQuery({
    queryKey: ['admin-orders', filter, shopId, debounced],
    queryFn: () => {
      const query = new URLSearchParams({ status: filter });
      if (shopId !== 'all') query.set('shopId', shopId);
      if (debounced) query.set('search', debounced);
      return api.get<{ orders: OrderSummary[] }>(`/admin/orders?${query.toString()}`);
    },
    refetchInterval: 25_000,
  });

  const shopsQuery = useQuery({
    queryKey: ['admin-shops'],
    queryFn: () => api.get<{ shops: AdminShop[] }>('/admin/shops'),
  });

  const cancelOrder = useMutation({
    mutationFn: (id: string) => api.post(`/orders/${id}/cancel`, { reason: 'Cancelled by campus administrator' }),
    onSuccess: () => {
      toast.success('Order cancelled', 'Reserved pickup capacity has been released and the student notified.');
      queryClient.invalidateQueries({ queryKey: ['admin-orders'] });
      queryClient.invalidateQueries({ queryKey: ['admin-overview'] });
      queryClient.invalidateQueries({ queryKey: ['order'] });
    },
    onError: (error) => toast.error('Could not cancel order', errorMessage(error)),
  });

  const orders = ordersQuery.data?.orders ?? [];
  const shops = shopsQuery.data?.shops ?? [];
  const selectedOrder = useMemo(() => orders.find((order) => order.id === selected), [orders, selected]);
  const counts = useMemo(
    () =>
      orders.reduce<Record<string, number>>((acc, order) => {
        acc[order.status] = (acc[order.status] ?? 0) + 1;
        return acc;
      }, {}),
    [orders],
  );

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Campus-wide audit"
        title="All orders"
        description="Every canteen order and print request across campus, with full timelines, items and pickup tokens."
        actions={<Badge tone="slate" dot>{orders.length} in current view</Badge>}
      />

      <div className="grid gap-3 lg:grid-cols-[minmax(0,1fr)_240px]">
        <SearchField value={search} onChange={setSearch} placeholder="Search order number, student, item or shop…" />
        <Select value={shopId} onChange={(event) => setShopId(event.target.value)} aria-label="Filter by shop">
          <option value="all">All shops</option>
          {shops.map((shop) => (
            <option key={shop.id} value={shop.id}>{shop.name}</option>
          ))}
        </Select>
      </div>

      <Tabs tabs={FILTERS} value={filter} onChange={(value) => setFilter(value as Filter)} />

      {ordersQuery.isLoading ? <PageSkeleton /> : null}
      {ordersQuery.error ? <Alert tone="red" title="Could not load orders">{errorMessage(ordersQuery.error)}</Alert> : null}

      {!ordersQuery.isLoading && !ordersQuery.error ? (
        orders.length ? (
          <>
            <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-500">
              {FILTERS.filter((entry) => entry.value !== 'all' && counts[entry.value]).map((entry) => (
                <Badge key={entry.value} tone="slate">{counts[entry.value]} {entry.label.toLowerCase()}</Badge>
              ))}
              {debounced ? <span>matching “{debounced}”</span> : null}
            </div>
            <Card className="overflow-hidden">
              <div className="hidden grid-cols-[1.1fr_1.2fr_0.9fr_0.7fr_0.7fr_auto] gap-3 border-b border-slate-100 bg-slate-50/60 px-4 py-2.5 text-[10px] font-bold uppercase tracking-wide text-slate-400 lg:grid">
                <span>Order</span>
                <span>Student</span>
                <span>Shop</span>
                <span>Status</span>
                <span className="text-right">Total</span>
                <span className="text-right">Open</span>
              </div>
              <div className="divide-y divide-slate-50">
                {orders.map((order) => (
                  <button
                    key={order.id}
                    type="button"
                    onClick={() => setSelected(order.id)}
                    className="grid w-full gap-2 px-4 py-3 text-left transition hover:bg-slate-50/70 lg:grid-cols-[1.1fr_1.2fr_0.9fr_0.7fr_0.7fr_auto] lg:items-center lg:gap-3"
                  >
                    <div className="min-w-0">
                      <p className="truncate font-mono text-[11.5px] font-bold text-navy-900">{order.orderNo}</p>
                      <p className="mt-0.5 truncate text-[10px] text-slate-400">{relativeTime(order.createdAt)} · {formatSlot(order.pickupStartsAt)}</p>
                    </div>
                    <div className="min-w-0">
                      <p className="truncate text-[11.5px] font-semibold text-navy-900">{order.studentName}</p>
                      <p className="mt-0.5 truncate text-[10px] text-slate-400">{order.studentEmail}</p>
                    </div>
                    <div className="flex min-w-0 items-center gap-1.5">
                      <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-slate-500">
                        <ShopIcon name={order.shopIcon} type={order.shopType} className="h-3.5 w-3.5" />
                      </span>
                      <p className="truncate text-[11px] font-semibold text-slate-600">{order.shopName}</p>
                    </div>
                    <div><StatusBadge status={order.status} type={order.type} /></div>
                    <p className="text-[12px] font-bold text-navy-900 lg:text-right">{money(order.totalCents)}</p>
                    <span className="text-[10.5px] font-bold text-brand-600 lg:text-right">Details</span>
                  </button>
                ))}
              </div>
            </Card>
          </>
        ) : (
          <Card>
            <EmptyState
              icon={search ? Search : ClipboardList}
              title={search ? 'No orders match your filters' : 'No orders in this view'}
              description={
                search
                  ? 'Try a different order number, student or shop, or clear the shop filter.'
                  : 'Orders appear as students place them. Try a different status filter.'
              }
              action={
                search || shopId !== 'all' ? (
                  <Button variant="secondary" onClick={() => { setSearch(''); setShopId('all'); }}>Reset filters</Button>
                ) : (
                  <Button variant="secondary" onClick={() => setFilter('all')}>Show all orders</Button>
                )
              }
            />
          </Card>
        )
      ) : null}

      <Modal
        open={Boolean(selected)}
        onClose={() => setSelected(null)}
        title={selectedOrder ? `Order ${selectedOrder.orderNo}` : 'Order detail'}
        description={selectedOrder ? `${selectedOrder.shopName} · ${selectedOrder.studentName}` : undefined}
        size="xl"
      >
        {selected ? (
          <>
            <OrderDetailPanel orderId={selected} />
            {selectedOrder && !['collected', 'cancelled', 'rejected'].includes(selectedOrder.status) ? (
              <div className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-rose-100 bg-rose-50/60 p-3.5">
                <div>
                  <p className="flex items-center gap-1.5 text-[12px] font-bold text-rose-800"><Timer className="h-3.5 w-3.5" /> Administrative cancellation</p>
                  <p className="mt-0.5 text-[10.5px] text-rose-600">Releases the pickup slot and notifies the student. This cannot be undone.</p>
                </div>
                <Button
                  size="sm"
                  variant="danger"
                  leftIcon={<XCircle className="h-3.5 w-3.5" />}
                  loading={cancelOrder.isPending}
                  onClick={() => {
                    if (window.confirm(`Cancel ${selectedOrder.orderNo} as a campus administrator?`)) cancelOrder.mutate(selectedOrder.id);
                  }}
                >
                  Cancel order
                </Button>
              </div>
            ) : null}
          </>
        ) : null}
      </Modal>

      <div className="flex items-start gap-2 rounded-xl border border-slate-200 bg-white p-3.5 text-[10.5px] leading-relaxed text-slate-500">
        <Store className="mt-0.5 h-3.5 w-3.5 shrink-0 text-slate-400" />
        Admins can inspect every order and cancel active ones in exceptional cases. Routine fulfilment stays with each shop's merchant.
      </div>
    </div>
  );
}

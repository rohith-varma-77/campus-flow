import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import {
  ClipboardList,
  Filter,
  PackageCheck,
  QrCode,
  Search,
  Timer,
  XCircle,
  Zap,
} from 'lucide-react';
import { api } from '../../lib/api';
import type { OrderSummary } from '../../lib/types';
import { formatSlot, money, relativeTime, statusMeta } from '../../lib/format';
import { errorMessage } from '../../lib/errors';
import { useToast } from '../../context/ToastContext';
import { OrderDetailPanel } from '../../components/OrderDetailPanel';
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
  StatusBadge,
  Tabs,
  cn,
  useDebouncedValue,
} from '../../components/ui';

type Filter = 'all' | 'active' | 'pending' | 'preparing' | 'ready' | 'completed';

const FILTERS: { value: Filter; label: string }[] = [
  { value: 'all', label: 'All' },
  { value: 'active', label: 'Active' },
  { value: 'pending', label: 'Pending' },
  { value: 'preparing', label: 'Preparing' },
  { value: 'ready', label: 'Ready' },
  { value: 'completed', label: 'Completed' },
];

const NEXT_ACTION: Record<string, { status: string; label: string } | null> = {
  pending: { status: 'accepted', label: 'Accept order' },
  accepted: { status: 'preparing', label: 'Start preparing' },
  preparing: { status: 'ready', label: 'Mark ready' },
  ready: { status: 'collected', label: 'Mark collected' },
  collected: null,
  cancelled: null,
  rejected: null,
};

export function MerchantOrders() {
  const toast = useToast();
  const queryClient = useQueryClient();
  const [filter, setFilter] = useState<Filter>('all');
  const [search, setSearch] = useState('');
  const debouncedSearch = useDebouncedValue(search, 250);
  const [selected, setSelected] = useState<string | null>(null);

  const query = useQuery({
    queryKey: ['merchant-orders', filter, debouncedSearch],
    queryFn: () =>
      api.get<{ orders: OrderSummary[] }>(
        `/merchant/orders?status=${filter}${debouncedSearch ? `&search=${encodeURIComponent(debouncedSearch)}` : ''}`,
      ),
    refetchInterval: 20_000,
  });

  const updateStatus = useMutation({
    mutationFn: ({ id, status, note }: { id: string; status: string; note?: string }) =>
      api.patch(`/merchant/orders/${id}/status`, { status, note }),
    onSuccess: (_data, variables) => {
      toast.success(
        variables.status === 'ready'
          ? 'Order marked ready'
          : variables.status === 'collected'
            ? 'Pickup confirmed'
            : variables.status === 'rejected'
              ? 'Order rejected'
              : 'Order updated',
        variables.status === 'ready' ? 'The student received a QR pickup pass.' : undefined,
      );
      queryClient.invalidateQueries({ queryKey: ['merchant-orders'] });
      queryClient.invalidateQueries({ queryKey: ['merchant-overview'] });
      queryClient.invalidateQueries({ queryKey: ['order'], exact: false });
    },
    onError: (error) => toast.error('Could not update order', errorMessage(error)),
  });

  const orders = query.data?.orders ?? [];
  const counts = orders.reduce<Record<string, number>>((acc, order) => {
    acc[order.status] = (acc[order.status] ?? 0) + 1;
    return acc;
  }, {});

  const selectedOrder = selected ? orders.find((order) => order.id === selected) : null;

  function actionButtons(order: OrderSummary) {
    const next = NEXT_ACTION[order.status];
    const canReject = ['pending', 'accepted', 'preparing'].includes(order.status);
    return (
      <div className="mt-4 flex flex-wrap gap-2">
        {next ? (
          <Button
            size="sm"
            variant={order.status === 'ready' ? 'success' : 'primary'}
            loading={updateStatus.isPending && updateStatus.variables?.id === order.id}
            onClick={() => updateStatus.mutate({ id: order.id, status: next.status })}
          >
            {next.label}
          </Button>
        ) : null}
        {order.status === 'ready' ? (
          <Link to={`/merchant/qr?token=${order.qrToken || ''}`}>
            <Button size="sm" variant="secondary" leftIcon={<QrCode className="h-3.5 w-3.5" />}>Open QR verify</Button>
          </Link>
        ) : null}
        {canReject ? (
          <Button
            size="sm"
            variant="ghost"
            className="text-rose-600 hover:bg-rose-50 hover:text-rose-700"
            leftIcon={<XCircle className="h-3.5 w-3.5" />}
            onClick={() => {
              const reason = window.prompt('Reason for rejecting this order? The student will be notified.');
              if (reason !== null) updateStatus.mutate({ id: order.id, status: 'rejected', note: reason || 'Rejected by shop' });
            }}
          >
            Reject
          </Button>
        ) : null}
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Order operations"
        title="Orders"
        description="A single queue for every canteen order and print request in your shop, updated live."
        actions={
          <Link to="/merchant/qr">
            <Button leftIcon={<Zap className="h-4 w-4" />}>QR pickup station</Button>
          </Link>
        }
      />

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {[
          { label: 'Pending', value: counts.pending ?? 0, tone: 'amber' as const, icon: Timer },
          { label: 'In progress', value: (counts.accepted ?? 0) + (counts.preparing ?? 0), tone: 'blue' as const, icon: Filter },
          { label: 'Ready', value: counts.ready ?? 0, tone: 'green' as const, icon: PackageCheck },
          { label: 'Completed', value: counts.collected ?? 0, tone: 'slate' as const, icon: ClipboardList },
        ].map((entry) => (
          <Card key={entry.label} className="flex items-center gap-3 p-4">
            <span
              className={cn(
                'flex h-10 w-10 items-center justify-center rounded-xl',
                entry.tone === 'amber' && 'bg-amber-50 text-amber-600',
                entry.tone === 'blue' && 'bg-brand-50 text-brand-600',
                entry.tone === 'green' && 'bg-emerald-50 text-emerald-600',
                entry.tone === 'slate' && 'bg-slate-100 text-slate-500',
              )}
            >
              <entry.icon className="h-5 w-5" />
            </span>
            <div>
              <p className="text-[20px] font-bold leading-none text-navy-900">{entry.value}</p>
              <p className="mt-1 text-[10.5px] font-semibold uppercase tracking-wide text-slate-400">{entry.label}</p>
            </div>
          </Card>
        ))}
      </div>

      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <Tabs
          tabs={FILTERS.map((entry) => ({
            value: entry.value,
            label: entry.label,
            count:
              entry.value === 'all'
                ? orders.length
                : entry.value === 'active'
                  ? ['pending', 'accepted', 'preparing', 'ready'].reduce((sum, status) => sum + (counts[status] ?? 0), 0)
                  : entry.value === 'completed'
                    ? ['collected', 'cancelled', 'rejected'].reduce((sum, status) => sum + (counts[status] ?? 0), 0)
                    : counts[entry.value] ?? 0,
          }))}
          value={filter}
          onChange={(value) => setFilter(value as Filter)}
        />
        <SearchField value={search} onChange={setSearch} placeholder="Search order number, item or shop…" className="lg:w-80" />
      </div>

      {query.isLoading ? <PageSkeleton /> : null}

      {query.error ? (
        <Alert tone="red" title="Could not load orders">{errorMessage(query.error)}</Alert>
      ) : null}

      {!query.isLoading && !query.error ? (
        orders.length ? (
          <Card className="overflow-hidden">
            <div className="hidden grid-cols-[1.4fr_1fr_0.8fr_0.8fr_auto] gap-3 border-b border-slate-100 bg-slate-50/60 px-4 py-2.5 text-[10px] font-bold uppercase tracking-wide text-slate-400 lg:grid">
              <span>Order</span>
              <span>Student & pickup</span>
              <span>Status</span>
              <span className="text-right">Total</span>
              <span className="text-right">Action</span>
            </div>
            <div className="divide-y divide-slate-50">
              {orders.map((order) => {
                const next = NEXT_ACTION[order.status];
                return (
                  <div
                    key={order.id}
                    className="grid gap-2 px-4 py-3 transition hover:bg-slate-50/60 lg:grid-cols-[1.4fr_1fr_0.8fr_0.8fr_auto] lg:items-center lg:gap-3"
                  >
                    <button type="button" onClick={() => setSelected(order.id)} className="min-w-0 text-left">
                      <p className="truncate font-mono text-[12px] font-bold text-navy-900">{order.orderNo}</p>
                      <p className="mt-0.5 truncate text-[11px] text-slate-500">
                        {order.itemSummary || `${order.itemCount} items`} · {relativeTime(order.createdAt)}
                      </p>
                    </button>
                    <button type="button" onClick={() => setSelected(order.id)} className="min-w-0 text-left">
                      <p className="truncate text-[11.5px] font-semibold text-navy-900">{order.studentName}</p>
                      <p className="mt-0.5 truncate text-[10.5px] text-slate-400">{formatSlot(order.pickupStartsAt)}</p>
                    </button>
                    <div><StatusBadge status={order.status} type={order.type} /></div>
                    <p className="text-[12.5px] font-bold text-navy-900 lg:text-right">{money(order.totalCents)}</p>
                    <div className="flex items-center gap-1.5 lg:justify-end">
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
                      <Button size="sm" variant="ghost" onClick={() => setSelected(order.id)}>Details</Button>
                    </div>
                  </div>
                );
              })}
            </div>
          </Card>
        ) : (
          <Card>
            <EmptyState
              icon={search ? Search : ClipboardList}
              title={search ? 'No orders match your search' : `No ${filter === 'all' ? '' : filter + ' '}orders right now`}
              description={
                search
                  ? 'Try a different order number, student or item name.'
                  : 'New orders arrive automatically. Keep this page open during service hours.'
              }
              action={
                search ? (
                  <Button variant="secondary" onClick={() => setSearch('')}>Clear search</Button>
                ) : (
                  <Link to="/merchant/qr"><Button variant="secondary" leftIcon={<QrCode className="h-4 w-4" />}>Open QR station</Button></Link>
                )
              }
            />
          </Card>
        )
      ) : null}

      <Modal
        open={Boolean(selected)}
        onClose={() => setSelected(null)}
        title={selectedOrder ? `Order ${selectedOrder.orderNo}` : 'Order details'}
        description={
          selectedOrder
            ? `${selectedOrder.studentName} · ${statusMeta(selectedOrder.status).description}`
            : undefined
        }
        size="xl"
      >
        {selected ? (
          <>
            <OrderDetailPanel orderId={selected} />
            {selectedOrder ? actionButtons(selectedOrder) : null}
          </>
        ) : null}
      </Modal>
    </div>
  );
}

import { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import {
  Bell,
  BellOff,
  CheckCheck,
  CircleAlert,
  Inbox,
  Info,
  Megaphone,
  PackageCheck,
  ShoppingBag,
  Trash2,
  Users,
} from 'lucide-react';
import { api } from '../../lib/api';
import type { NotificationItem } from '../../lib/types';
import { relativeTime } from '../../lib/format';
import { errorMessage } from '../../lib/errors';
import { useToast } from '../../context/ToastContext';
import {
  Alert,
  Badge,
  Button,
  Card,
  EmptyState,
  PageHeader,
  PageSkeleton,
  Tabs,
  cn,
} from '../../components/ui';

type Filter = 'all' | 'unread';

function notificationStyle(kind: string) {
  switch (kind) {
    case 'success':
      return { icon: PackageCheck, tone: 'bg-emerald-50 text-emerald-600', label: 'Success' };
    case 'warning':
      return { icon: CircleAlert, tone: 'bg-amber-50 text-amber-600', label: 'Attention' };
    case 'order':
      return { icon: ShoppingBag, tone: 'bg-brand-50 text-brand-600', label: 'Order' };
    case 'system':
      return { icon: Megaphone, tone: 'bg-violet-50 text-violet-600', label: 'Campus' };
    case 'group':
      return { icon: Users, tone: 'bg-cyan-50 text-cyan-600', label: 'Group' };
    default:
      return { icon: Info, tone: 'bg-slate-100 text-slate-500', label: 'Update' };
  }
}

export function Notifications() {
  const toast = useToast();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [filter, setFilter] = useState<Filter>('all');

  const query = useQuery({
    queryKey: ['notifications', 'all'],
    queryFn: () => api.get<{ notifications: NotificationItem[]; unread: number }>('/notifications?limit=100'),
    refetchInterval: 30_000,
  });

  const notifications = query.data?.notifications ?? [];
  const unread = query.data?.unread ?? 0;
  const visible = useMemo(
    () => (filter === 'unread' ? notifications.filter((item) => !item.isRead) : notifications),
    [filter, notifications],
  );

  function invalidate() {
    queryClient.invalidateQueries({ queryKey: ['notifications'] });
    queryClient.invalidateQueries({ queryKey: ['student-overview'] });
  }

  const markAll = useMutation({
    mutationFn: () => api.patch('/notifications/read', {}),
    onSuccess: () => {
      toast.success('All caught up', 'Every notification is marked as read.');
      invalidate();
    },
    onError: (error) => toast.error('Could not mark notifications read', errorMessage(error)),
  });

  const markOne = useMutation({
    mutationFn: (id: string) => api.patch('/notifications/read', { ids: [id] }),
    onSuccess: invalidate,
  });

  const remove = useMutation({
    mutationFn: (id: string) => api.delete(`/notifications/${id}`),
    onSuccess: () => {
      toast.info('Notification removed');
      invalidate();
    },
    onError: (error) => toast.error('Could not remove notification', errorMessage(error)),
  });

  function open(item: NotificationItem) {
    if (!item.isRead) markOne.mutate(item.id);
    if (item.orderId) navigate(`/app/orders/${item.orderId}`);
    else if (item.shopName) navigate('/app/explore');
  }

  if (query.isLoading) return <PageSkeleton />;
  if (query.error) {
    return <Alert tone="red" title="Could not load notifications">{errorMessage(query.error)}</Alert>;
  }

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Stay in the loop"
        title="Notifications"
        description="Order progress, QR pickup passes, group orders and campus announcements in one place."
        actions={
          <Button
            variant="secondary"
            leftIcon={<CheckCheck className="h-4 w-4" />}
            loading={markAll.isPending}
            disabled={unread === 0}
            onClick={() => markAll.mutate()}
          >
            Mark all read
          </Button>
        }
      />

      <div className="flex flex-wrap items-center justify-between gap-3">
        <Tabs
          tabs={[
            { value: 'all', label: 'All updates', count: notifications.length },
            { value: 'unread', label: 'Unread', count: unread },
          ]}
          value={filter}
          onChange={(value) => setFilter(value as Filter)}
        />
        <Badge tone={unread ? 'blue' : 'green'} dot>
          {unread ? `${unread} unread` : 'All caught up'}
        </Badge>
      </div>

      {visible.length ? (
        <Card className="overflow-hidden">
          <div className="divide-y divide-slate-100">
            {visible.map((item) => {
              const style = notificationStyle(item.kind);
              const Icon = style.icon;
              return (
                <div
                  key={item.id}
                  className={cn('group flex gap-3.5 px-4 py-4 transition hover:bg-slate-50/70 sm:px-5', !item.isRead && 'bg-brand-50/25')}
                >
                  <span className={cn('flex h-10 w-10 shrink-0 items-center justify-center rounded-xl', style.tone)}>
                    <Icon className="h-[18px] w-[18px]" />
                  </span>
                  <button type="button" onClick={() => open(item)} className="min-w-0 flex-1 text-left">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className={cn('text-[13px] text-navy-900', item.isRead ? 'font-medium' : 'font-bold')}>{item.title}</p>
                      {!item.isRead ? <span className="h-1.5 w-1.5 rounded-full bg-brand-500" aria-label="Unread" /> : null}
                      <span className="ml-auto text-[10px] font-medium text-slate-400">{relativeTime(item.createdAt)}</span>
                    </div>
                    <p className="mt-1 text-[12px] leading-relaxed text-slate-500">{item.body}</p>
                    <div className="mt-2 flex flex-wrap items-center gap-2">
                      <span className="text-[9px] font-bold uppercase tracking-wide text-slate-400">{style.label}</span>
                      {item.shopName ? <span className="text-[9.5px] text-slate-400">· {item.shopName}</span> : null}
                      {item.orderId ? (
                        <span className="text-[9.5px] font-semibold text-brand-600 group-hover:text-brand-700">View order →</span>
                      ) : null}
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() => remove.mutate(item.id)}
                    className="self-start rounded-lg p-1.5 text-slate-300 transition hover:bg-rose-50 hover:text-rose-500"
                    aria-label="Delete notification"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              );
            })}
          </div>
        </Card>
      ) : (
        <Card>
          <EmptyState
            icon={filter === 'unread' ? BellOff : Inbox}
            title={filter === 'unread' ? 'You are all caught up' : 'No notifications yet'}
            description={
              filter === 'unread'
                ? 'New order updates and campus announcements will appear here.'
                : 'Order progress, pickup reminders and campus broadcasts will land here.'
            }
            action={filter === 'unread' ? <Button variant="secondary" onClick={() => setFilter('all')}>View all updates</Button> : undefined}
          />
        </Card>
      )}

      <div className="flex items-start gap-2.5 rounded-xl border border-slate-200 bg-white/70 p-3.5 text-[11px] leading-relaxed text-slate-500">
        <Bell className="mt-0.5 h-4 w-4 shrink-0 text-slate-400" />
        Notifications refresh automatically. Clicking an order update opens the live order with your QR pickup pass.
      </div>
    </div>
  );
}

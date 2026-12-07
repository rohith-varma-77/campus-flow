import { useEffect, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import { Bell, CheckCheck, Inbox } from 'lucide-react';
import { api } from '../lib/api';
import { relativeTime } from '../lib/format';
import type { NotificationItem } from '../lib/types';
import { useAuth } from '../context/AuthContext';
import { cn, EmptyState, Skeleton } from './ui';

export function NotificationBell({ dark = false }: { dark?: boolean }) {
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const { user } = useAuth();

  const query = useQuery({
    queryKey: ['notifications', 'bell'],
    queryFn: () => api.get<{ notifications: NotificationItem[]; unread: number }>('/notifications?limit=8'),
    refetchInterval: 30000,
  });

  useEffect(() => {
    if (!open) return;
    const handler = (event: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, [open]);

  const unread = query.data?.unread ?? 0;

  const markAllRead = async () => {
    await api.patch('/notifications/read', {});
    queryClient.invalidateQueries({ queryKey: ['notifications'] });
  };

  const handleClick = async (item: NotificationItem) => {
    if (!item.isRead) {
      await api.patch('/notifications/read', { ids: [item.id] }).catch(() => undefined);
      queryClient.invalidateQueries({ queryKey: ['notifications'] });
    }
    setOpen(false);
    if (!user) return;
    if (user.role === 'student') navigate(item.orderId ? `/app/orders/${item.orderId}` : '/app/notifications');
    else if (user.role === 'merchant') navigate(item.orderId ? '/merchant/orders' : '/merchant');
    else navigate('/admin');
  };

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((value) => !value)}
        className={cn(
          'relative flex h-10 w-10 items-center justify-center rounded-xl border transition',
          dark
            ? 'border-white/10 bg-white/5 text-slate-300 hover:bg-white/10 hover:text-white'
            : 'border-slate-200 bg-white text-slate-500 hover:border-slate-300 hover:text-navy-900',
        )}
        aria-label={`Notifications${unread ? `, ${unread} unread` : ''}`}
      >
        <Bell className="h-[18px] w-[18px]" />
        {unread > 0 ? (
          <span className="absolute -right-0.5 -top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-brand-600 px-1 text-[9px] font-bold text-white ring-2 ring-white">
            {unread > 9 ? '9+' : unread}
          </span>
        ) : null}
      </button>

      {open ? (
        <div className="absolute right-0 top-12 z-50 w-[340px] max-w-[calc(100vw-2rem)] overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-float animate-fade-up">
          <div className="flex items-center justify-between border-b border-slate-100 px-4 py-3">
            <div>
              <p className="text-sm font-bold text-navy-900">Notifications</p>
              <p className="text-[11px] text-slate-400">{unread ? `${unread} unread update${unread === 1 ? '' : 's'}` : 'You are all caught up'}</p>
            </div>
            {unread > 0 ? (
              <button
                type="button"
                onClick={markAllRead}
                className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-semibold text-brand-600 hover:bg-brand-50"
              >
                <CheckCheck className="h-3.5 w-3.5" /> Mark all
              </button>
            ) : null}
          </div>
          <div className="max-h-[390px] overflow-y-auto">
            {query.isLoading ? (
              <div className="space-y-2 p-4">
                {Array.from({ length: 3 }).map((_, i) => (
                  <div key={i} className="flex gap-3">
                    <Skeleton className="h-8 w-8 rounded-full" />
                    <div className="flex-1">
                      <Skeleton className="h-3 w-2/3" />
                      <Skeleton className="mt-1.5 h-2.5 w-full" />
                    </div>
                  </div>
                ))}
              </div>
            ) : query.data?.notifications.length ? (
              <div className="divide-y divide-slate-50">
                {query.data.notifications.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => handleClick(item)}
                    className={cn('flex w-full gap-3 px-4 py-3 text-left transition hover:bg-slate-50', !item.isRead && 'bg-brand-50/30')}
                  >
                    <span className="mt-1.5 flex h-2 w-2 shrink-0 rounded-full bg-brand-500" style={{ opacity: item.isRead ? 0.18 : 1 }} />
                    <span className="min-w-0 flex-1">
                      <span className="flex items-baseline justify-between gap-2">
                        <span className="truncate text-[12.5px] font-semibold text-navy-900">{item.title}</span>
                        <span className="shrink-0 text-[10px] text-slate-400">{relativeTime(item.createdAt)}</span>
                      </span>
                      <span className="mt-0.5 line-clamp-2 block text-[11.5px] leading-relaxed text-slate-500">{item.body}</span>
                    </span>
                  </button>
                ))}
              </div>
            ) : (
              <EmptyState compact icon={Inbox} title="No notifications yet" description="Order updates and campus announcements will appear here." />
            )}
          </div>
          {user?.role === 'student' ? (
            <button
              type="button"
              onClick={() => {
                setOpen(false);
                navigate('/app/notifications');
              }}
              className="block w-full border-t border-slate-100 bg-slate-50/60 px-4 py-2.5 text-center text-[11px] font-semibold text-slate-600 transition hover:bg-slate-100"
            >
              View all notifications
            </button>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

import { useEffect } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';

/**
 * Subscribes to the API's Server-Sent Events stream. Order, notification, group and
 * broadcast events invalidate the relevant React Query caches so every dashboard stays
 * synchronised without manual refresh.
 */
export function useRealtime() {
  const { user, token } = useAuth();
  const queryClient = useQueryClient();
  const toast = useToast();

  useEffect(() => {
    if (!token || !user) return;
    let source: EventSource | null = null;
    try {
      source = new EventSource(`/api/events?token=${encodeURIComponent(token)}`);
    } catch {
      return;
    }

    const refreshAll = () => {
      queryClient.invalidateQueries();
    };

    const onNotification = (event: MessageEvent) => {
      try {
        const data = JSON.parse(event.data);
        if (data.payload?.title && typeof data.payload.title === 'string') {
          toast.toast({
            title: data.payload.title,
            description: data.payload.body,
            tone: data.payload.title.toLowerCase().includes('ready') ? 'success' : 'info',
          });
        }
      } catch {
        // ignore malformed events
      }
      refreshAll();
    };

    const onOrder = () => refreshAll();
    const onGroup = () => refreshAll();
    const onBroadcast = (event: MessageEvent) => {
      try {
        const data = JSON.parse(event.data);
        toast.info(data.payload?.title || 'Campus announcement', 'Open your notifications to read the full update.');
      } catch {
        // ignore
      }
      refreshAll();
    };

    source.addEventListener('notification', onNotification as EventListener);
    source.addEventListener('order', onOrder);
    source.addEventListener('group', onGroup);
    source.addEventListener('broadcast', onBroadcast as EventListener);

    return () => {
      source?.removeEventListener('notification', onNotification as EventListener);
      source?.removeEventListener('order', onOrder);
      source?.removeEventListener('group', onGroup);
      source?.removeEventListener('broadcast', onBroadcast as EventListener);
      source?.close();
    };
  }, [token, user, queryClient, toast]);
}

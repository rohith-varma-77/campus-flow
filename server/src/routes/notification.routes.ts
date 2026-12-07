import { Router } from 'express';
import { z } from 'zod';
import { all, one, run } from '../db';
import { requireAuth } from '../auth';
import { asyncHandler } from '../http';
import { markNotificationsRead, unreadCount } from '../notifications';

export const notificationRouter = Router();
notificationRouter.use(requireAuth);

notificationRouter.get(
  '/',
  asyncHandler((req, res) => {
    const limit = Math.min(100, Math.max(1, Number(req.query.limit) || 50));
    const notifications = all<Record<string, unknown>>(
      `SELECT n.id, n.title, n.body, n.kind, n.is_read AS isRead, n.created_at AS createdAt,
              n.order_id AS orderId, n.shop_id AS shopId, s.name AS shopName
       FROM notifications n LEFT JOIN shops s ON s.id = n.shop_id
       WHERE n.profile_id = ? ORDER BY n.created_at DESC LIMIT ?`,
      req.user!.id,
      limit,
    );
    res.json({
      notifications: notifications.map((n) => ({ ...n, isRead: Number(n.isRead) === 1 })),
      unread: unreadCount(req.user!.id),
    });
  }),
);

notificationRouter.patch(
  '/read',
  asyncHandler((req, res) => {
    const input = z.object({ ids: z.array(z.string()).optional() }).parse(req.body ?? {});
    markNotificationsRead(req.user!.id, input.ids);
    res.json({ ok: true, unread: unreadCount(req.user!.id) });
  }),
);

notificationRouter.delete(
  '/:id',
  asyncHandler((req, res) => {
    run('DELETE FROM notifications WHERE id = ? AND profile_id = ?', req.params.id, req.user!.id);
    res.status(204).end();
  }),
);

notificationRouter.get(
  '/unread-count',
  asyncHandler((req, res) => {
    res.json({ unread: unreadCount(req.user!.id) });
  }),
);

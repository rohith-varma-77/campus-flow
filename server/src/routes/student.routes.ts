import { Router } from 'express';
import { z } from 'zod';
import { all, nowIso, one, run, uuid } from '../db';
import { requireAuth } from '../auth';
import { ApiError } from '../errors';
import { asyncHandler } from '../http';
import { getQueue } from '../queue';
import { listOrderSummaries } from '../queries';
import { addNotification, notifyAdmins, unreadCount } from '../notifications';

export const studentRouter = Router();
studentRouter.use(requireAuth);

studentRouter.get(
  '/overview',
  asyncHandler((req, res) => {
    if (req.user!.role !== 'student') throw new ApiError(403, 'Student access only.');
    const studentId = req.user!.id;
    const collegeId = req.user!.collegeId;
    if (!collegeId) throw new ApiError(400, 'Your account is not linked to a college.');

    const shops = all<Record<string, unknown>>(
      `SELECT id, name, slug, type, description, icon, is_open, opens_at, closes_at,
              prep_time_minutes, slot_duration_minutes, capacity_per_slot
       FROM shops WHERE college_id = ? ORDER BY type, name`,
      collegeId,
    ).map((shop) => ({
      id: shop.id,
      name: shop.name,
      slug: shop.slug,
      type: shop.type,
      description: shop.description,
      icon: shop.icon,
      isOpen: Number(shop.is_open) === 1,
      opensAt: shop.opens_at,
      closesAt: shop.closes_at,
      prepTimeMinutes: shop.prep_time_minutes,
      slotDurationMinutes: shop.slot_duration_minutes,
      capacityPerSlot: shop.capacity_per_slot,
      queue: getQueue(String(shop.id)),
    }));

    const activeOrders = listOrderSummaries({
      where: "o.student_id = ? AND o.status IN ('pending','accepted','preparing','ready')",
      params: [studentId],
      limit: 6,
    });
    const recentOrders = listOrderSummaries({
      where: 'o.student_id = ?',
      params: [studentId],
      limit: 5,
    });

    const notifications = all<Record<string, unknown>>(
      `SELECT id, title, body, kind, is_read AS isRead, created_at AS createdAt, order_id AS orderId
       FROM notifications WHERE profile_id = ? ORDER BY created_at DESC LIMIT 5`,
      studentId,
    ).map((n) => ({ ...n, isRead: Number(n.isRead) === 1 }));

    const popular = all<Record<string, unknown>>(
      `SELECT p.id, p.name, p.icon, p.image_url AS imageUrl, p.price_cents AS priceCents,
              s.name AS shopName, s.slug AS shopSlug, SUM(oi.quantity) AS ordered
       FROM order_items oi
       JOIN orders o ON o.id = oi.order_id
       JOIN products p ON p.id = oi.product_id
       JOIN shops s ON s.id = p.shop_id
       WHERE o.college_id = ? AND o.created_at >= ? AND o.status NOT IN ('cancelled','rejected')
         AND p.is_available = 1
       GROUP BY p.id ORDER BY ordered DESC LIMIT 6`,
      collegeId,
      new Date(Date.now() - 21 * 86400_000).toISOString(),
    ).map((p) => ({ ...p, ordered: Number(p.ordered), priceCents: Number(p.priceCents) }));

    const now = new Date();
    const day = now.getDay();
    const time = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
    let nextClass = one<Record<string, unknown>>(
      `SELECT label, start_time AS startTime, end_time AS endTime, day_of_week AS dayOfWeek
       FROM class_schedules WHERE profile_id = ? AND day_of_week = ? AND start_time >= ?
       ORDER BY start_time LIMIT 1`,
      studentId,
      day,
      time,
    );
    let classDay = day;
    if (!nextClass) {
      const tomorrow = (day + 1) % 7;
      nextClass = one<Record<string, unknown>>(
        `SELECT label, start_time AS startTime, end_time AS endTime, day_of_week AS dayOfWeek
         FROM class_schedules WHERE profile_id = ? AND day_of_week = ?
         ORDER BY start_time LIMIT 1`,
        studentId,
        tomorrow,
      );
      classDay = tomorrow;
    }

    const spent =
      one<{ total: number }>(
        `SELECT SUM(total_cents) as total FROM orders
         WHERE student_id = ? AND payment_status = 'paid' AND status NOT IN ('cancelled','rejected')`,
        studentId,
      )?.total ?? 0;
    const completed =
      one<{ count: number }>("SELECT COUNT(*) as count FROM orders WHERE student_id = ? AND status = 'collected'", studentId)
        ?.count ?? 0;

    const openGroup = one<Record<string, unknown>>(
      `SELECT g.id, g.code, g.status, s.name AS shopName, s.slug AS shopSlug, s.icon AS shopIcon
       FROM group_orders g JOIN shops s ON s.id = g.shop_id
       JOIN group_order_members m ON m.group_id = g.id
       WHERE m.profile_id = ? AND g.status = 'open' ORDER BY g.created_at DESC LIMIT 1`,
      studentId,
    );

    res.json({
      shops,
      activeOrders,
      recentOrders,
      notifications,
      unread: unreadCount(studentId),
      popular,
      nextClass: nextClass
        ? {
            ...nextClass,
            isTomorrow: classDay !== day,
            dayLabel: ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'][classDay],
          }
        : null,
      stats: {
        activeOrders: activeOrders.length,
        completedOrders: completed,
        totalSpentCents: spent,
      },
      openGroup,
      generatedAt: nowIso(),
    });
  }),
);

studentRouter.get(
  '/orders',
  asyncHandler((req, res) => {
    if (req.user!.role !== 'student') throw new ApiError(403, 'Student access only.');
    const filter = String(req.query.filter || 'all');
    let where = 'o.student_id = ?';
    if (filter === 'active') where += " AND o.status IN ('pending','accepted','preparing','ready')";
    else if (filter === 'history') where += " AND o.status IN ('collected','cancelled','rejected')";
    const orders = listOrderSummaries({ where, params: [req.user!.id], limit: 100 });
    res.json({ orders });
  }),
);

studentRouter.get(
  '/complaints',
  asyncHandler((req, res) => {
    if (req.user!.role !== 'student') throw new ApiError(403, 'Student access only.');
    const complaints = all<Record<string, unknown>>(
      `SELECT c.id, c.subject, c.message, c.status, c.response, c.created_at AS createdAt,
              c.resolved_at AS resolvedAt, s.name AS shopName
       FROM complaints c LEFT JOIN shops s ON s.id = c.shop_id
       WHERE c.student_id = ? ORDER BY c.created_at DESC`,
      req.user!.id,
    );
    res.json({ complaints });
  }),
);

studentRouter.post(
  '/complaints',
  asyncHandler((req, res) => {
    if (req.user!.role !== 'student') throw new ApiError(403, 'Student access only.');
    const input = z
      .object({
        subject: z.string().trim().min(3).max(120),
        message: z.string().trim().min(10).max(1500),
        shopId: z.string().optional().nullable(),
      })
      .parse(req.body);
    if (!req.user!.collegeId) throw new ApiError(400, 'Your account is not linked to a college.');
    let shopId: string | null = input.shopId || null;
    if (shopId) {
      const shop = one<{ id: string }>('SELECT id FROM shops WHERE id = ? AND college_id = ?', shopId, req.user!.collegeId);
      if (!shop) throw new ApiError(400, 'Select a valid shop.');
    } else {
      shopId = null;
    }
    const id = uuid();
    run(
      `INSERT INTO complaints (id, college_id, student_id, shop_id, subject, message, status, created_at)
       VALUES (?, ?, ?, ?, ?, ?, 'open', ?)`,
      id,
      req.user!.collegeId,
      req.user!.id,
      shopId,
      input.subject,
      input.message,
      nowIso(),
    );
    notifyAdmins(req.user!.collegeId, {
      title: 'New student report',
      body: `${req.user!.name}: ${input.subject}`,
      kind: 'warning',
    });
    addNotification({
      profileId: req.user!.id,
      title: 'Report submitted',
      body: 'Your campus admin has received your report. You can track the response on your profile.',
      kind: 'info',
    });
    res.status(201).json({ id });
  }),
);

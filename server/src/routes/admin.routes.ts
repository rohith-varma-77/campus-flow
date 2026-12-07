import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { all, nowIso, one, run, transaction, uuid } from '../db';
import { requireAuth } from '../auth';
import { ApiError } from '../errors';
import { asyncHandler } from '../http';
import { getAdminStats } from '../analytics';
import { listOrderSummaries } from '../queries';
import { getQueue } from '../queue';
import { addNotification, notifyAdmins } from '../notifications';
import { emitToUsers } from '../events';

export const adminRouter = Router();
adminRouter.use(requireAuth);
adminRouter.use((req, _res, next) => {
  if (req.user!.role !== 'admin') return next(new ApiError(403, 'Administrator access only.'));
  next();
});

function requireCollege(req: { user?: { collegeId: string | null } }): string {
  if (!req.user?.collegeId) throw new ApiError(400, 'Your admin account is not linked to a college.');
  return req.user.collegeId;
}

function slugify(name: string): string {
  const base = name
    .toLowerCase()
    .replace(/&/g, 'and')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);
  return base || 'campus-shop';
}

function uniqueSlug(name: string): string {
  const base = slugify(name);
  let candidate = base;
  for (let i = 0; i < 30; i++) {
    if (!one<{ id: string }>('SELECT id FROM shops WHERE slug = ?', candidate)) return candidate;
    candidate = `${base}-${i + 1}`;
  }
  return `${base}-${Date.now().toString(36)}`;
}

function setupShop(input: {
  collegeId: string;
  name: string;
  type: 'canteen' | 'printing';
  description?: string;
  icon?: string;
  opensAt?: string;
  closesAt?: string;
  prepTimeMinutes?: number;
  slotDurationMinutes?: number;
  capacityPerSlot?: number;
  ownerProfileId?: string | null;
}) {
  const shopId = uuid();
  const timestamp = nowIso();
  const slug = uniqueSlug(input.name);
  run(
    `INSERT INTO shops (id, college_id, name, slug, type, description, icon, image_url, is_open,
      opens_at, closes_at, prep_time_minutes, slot_duration_minutes, capacity_per_slot, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, NULL, 1, ?, ?, ?, ?, ?, ?, ?)`,
    shopId,
    input.collegeId,
    input.name,
    slug,
    input.type,
    input.description ?? (input.type === 'canteen' ? 'Fresh campus food, ready when you are.' : 'Print, copy and stationery in one stop.'),
    input.icon ?? (input.type === 'canteen' ? 'UtensilsCrossed' : 'Printer'),
    input.opensAt ?? '08:00',
    input.closesAt ?? '21:00',
    input.prepTimeMinutes ?? (input.type === 'canteen' ? 12 : 8),
    input.slotDurationMinutes ?? (input.type === 'canteen' ? 15 : 20),
    input.capacityPerSlot ?? (input.type === 'canteen' ? 5 : 4),
    timestamp,
    timestamp,
  );

  const defaultCategories = input.type === 'canteen' ? ["Chef's picks", 'Snacks', 'Beverages'] : ['Stationery', 'Print services'];
  defaultCategories.forEach((name, index) => {
    run(
      'INSERT INTO categories (id, shop_id, name, sort_order, created_at) VALUES (?, ?, ?, ?, ?)',
      uuid(),
      shopId,
      name,
      index,
      timestamp,
    );
  });

  if (input.type === 'printing') {
    run(
      `INSERT INTO print_configs (shop_id, bw_a4_cents, color_a4_cents, bw_a3_cents, color_a3_cents,
        duplex_discount_pct, binding_cents, max_file_mb, updated_at)
       VALUES (?, 200, 1200, 400, 2000, 10, 4000, 10, ?)`,
      shopId,
      timestamp,
    );
  }

  if (input.ownerProfileId) {
    const owner = one<{ id: string; role: string }>('SELECT id, role FROM profiles WHERE id = ?', input.ownerProfileId);
    if (!owner || owner.role !== 'merchant') throw new ApiError(400, 'Select a valid merchant account.');
    run(
      'INSERT INTO shop_members (id, shop_id, profile_id, role, created_at) VALUES (?, ?, ?, ?, ?)',
      uuid(),
      shopId,
      input.ownerProfileId,
      'owner',
      timestamp,
    );
  }
  return shopId;
}

adminRouter.get(
  '/stats',
  asyncHandler((req, res) => {
    const stats = getAdminStats(requireCollege(req));
    res.json({ stats });
  }),
);

adminRouter.get(
  '/users',
  asyncHandler((req, res) => {
    const collegeId = requireCollege(req);
    const role = String(req.query.role || 'student');
    if (!['student', 'merchant', 'admin'].includes(role)) throw new ApiError(400, 'Invalid role filter.');
    const search = String(req.query.search || '').trim();
    const params: (string | number)[] = [collegeId, role];
    let sql = `SELECT p.id, p.name, p.email, p.role, p.status, p.phone, p.created_at AS createdAt,
      (SELECT COUNT(*) FROM orders o WHERE o.student_id = p.id) AS orderCount,
      (SELECT COUNT(*) FROM complaints c WHERE c.student_id = p.id) AS complaintCount
      FROM profiles p WHERE p.college_id = ? AND p.role = ?`;
    if (search) {
      sql += ' AND (p.name LIKE ? OR p.email LIKE ?)';
      params.push(`%${search}%`, `%${search}%`);
    }
    sql += ' ORDER BY p.created_at DESC LIMIT 200';
    res.json({ users: all<Record<string, unknown>>(sql, ...params) });
  }),
);

adminRouter.patch(
  '/users/:id',
  asyncHandler((req, res) => {
    const collegeId = requireCollege(req);
    const input = z
      .object({
        status: z.enum(['active', 'suspended']).optional(),
        name: z.string().trim().min(2).max(80).optional(),
      })
      .parse(req.body);
    const user = one<{ id: string; role: string; name: string; college_id: string; status: string }>(
      'SELECT id, role, name, college_id, status FROM profiles WHERE id = ?',
      req.params.id,
    );
    if (!user || user.college_id !== collegeId) throw new ApiError(404, 'User not found in your campus.');
    if (user.id === req.user!.id && input.status === 'suspended') {
      throw new ApiError(400, 'You cannot suspend your own admin account.');
    }
    if (input.status) {
      run('UPDATE profiles SET status = ?, updated_at = ? WHERE id = ?', input.status, nowIso(), user.id);
      if (user.role === 'merchant') {
        run(
          'UPDATE shops SET is_open = 0, updated_at = ? WHERE id IN (SELECT shop_id FROM shop_members WHERE profile_id = ?)',
          nowIso(),
          user.id,
        );
      }
      addNotification({
        profileId: user.id,
        title: input.status === 'suspended' ? 'Account suspended' : 'Account reactivated',
        body:
          input.status === 'suspended'
            ? 'Your Campus Flow account has been suspended by your campus admin.'
            : 'Your Campus Flow account is active again. Welcome back.',
        kind: input.status === 'suspended' ? 'warning' : 'success',
      });
    }
    if (input.name) run('UPDATE profiles SET name = ?, updated_at = ? WHERE id = ?', input.name, nowIso(), user.id);
    res.json({ ok: true });
  }),
);

adminRouter.get(
  '/merchants',
  asyncHandler((req, res) => {
    const collegeId = requireCollege(req);
    const merchants = all<Record<string, unknown>>(
      `SELECT p.id, p.name, p.email, p.phone, p.status, p.created_at AS createdAt,
              s.id AS shopId, s.name AS shopName, s.type AS shopType, s.icon AS shopIcon, s.is_open AS shopIsOpen,
              s.slug AS shopSlug,
              (SELECT COUNT(*) FROM orders o WHERE o.shop_id = s.id) AS orderCount,
              (SELECT COALESCE(SUM(total_cents),0) FROM orders o WHERE o.shop_id = s.id AND o.payment_status='paid'
                AND o.status NOT IN ('cancelled','rejected')) AS revenueCents
       FROM profiles p
       LEFT JOIN shop_members sm ON sm.profile_id = p.id
       LEFT JOIN shops s ON s.id = sm.shop_id
       WHERE p.college_id = ? AND p.role = 'merchant'
       ORDER BY p.created_at DESC`,
      collegeId,
    );
    res.json({
      merchants: merchants.map((m) => ({
        ...m,
        shopIsOpen: m.shopIsOpen === null ? null : Number(m.shopIsOpen) === 1,
        orderCount: Number(m.orderCount ?? 0),
        revenueCents: Number(m.revenueCents ?? 0),
      })),
    });
  }),
);

adminRouter.post(
  '/merchants',
  asyncHandler((req, res) => {
    const collegeId = requireCollege(req);
    const input = z
      .object({
        name: z.string().trim().min(2).max(80),
        email: z.string().trim().email().max(160),
        password: z.string().min(8).max(100),
        shopName: z.string().trim().min(2).max(80),
        shopType: z.enum(['canteen', 'printing']),
        shopDescription: z.string().max(400).optional(),
        shopIcon: z.string().max(40).optional(),
        capacityPerSlot: z.number().int().min(1).max(50).optional(),
        prepTimeMinutes: z.number().int().min(1).max(180).optional(),
      })
      .parse(req.body);
    if (one<{ id: string }>('SELECT id FROM profiles WHERE email = ?', input.email)) {
      throw new ApiError(409, 'An account with this email already exists.');
    }
    const college = one<{ id: string }>('SELECT id FROM colleges WHERE id = ?', collegeId);
    if (!college) throw new ApiError(400, 'College not found.');
    const merchantId = uuid();
    const timestamp = nowIso();
    let shopId = '';
    transaction(() => {
      run(
        `INSERT INTO profiles (id, role, name, email, password_hash, college_id, phone, status, created_at, updated_at)
         VALUES (?, 'merchant', ?, ?, ?, ?, NULL, 'active', ?, ?)`,
        merchantId,
        input.name,
        input.email,
        bcrypt.hashSync(input.password, 10),
        collegeId,
        timestamp,
        timestamp,
      );
      shopId = setupShop({
        collegeId,
        name: input.shopName,
        type: input.shopType,
        description: input.shopDescription,
        icon: input.shopIcon,
        capacityPerSlot: input.capacityPerSlot,
        prepTimeMinutes: input.prepTimeMinutes,
        ownerProfileId: merchantId,
      });
    });
    res.status(201).json({ merchantId, shopId });
  }),
);

adminRouter.get(
  '/shops',
  asyncHandler((req, res) => {
    const collegeId = requireCollege(req);
    const shops = all<Record<string, unknown>>(
      `SELECT s.id, s.name, s.slug, s.type, s.description, s.icon, s.is_open AS isOpen,
              s.opens_at AS opensAt, s.closes_at AS closesAt, s.prep_time_minutes AS prepTimeMinutes,
              s.slot_duration_minutes AS slotDurationMinutes, s.capacity_per_slot AS capacityPerSlot,
              (SELECT COUNT(*) FROM products p WHERE p.shop_id = s.id) AS productCount,
              (SELECT COUNT(*) FROM orders o WHERE o.shop_id = s.id) AS orderCount,
              (SELECT COUNT(*) FROM orders o WHERE o.shop_id = s.id AND o.status IN ('pending','accepted','preparing','ready')) AS activeOrders,
              (SELECT GROUP_CONCAT(pr.name, ', ') FROM shop_members sm JOIN profiles pr ON pr.id = sm.profile_id
                WHERE sm.shop_id = s.id) AS owners
       FROM shops s WHERE s.college_id = ? ORDER BY s.created_at`,
      collegeId,
    );
    res.json({
      shops: shops.map((s) => ({
        ...s,
        isOpen: Number(s.isOpen) === 1,
        productCount: Number(s.productCount),
        orderCount: Number(s.orderCount),
        activeOrders: Number(s.activeOrders),
        queue: getQueue(String(s.id)),
      })),
    });
  }),
);

const shopInputSchema = z.object({
  name: z.string().trim().min(2).max(80),
  type: z.enum(['canteen', 'printing']),
  description: z.string().max(400).optional(),
  icon: z.string().max(40).optional(),
  opensAt: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/).optional(),
  closesAt: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/).optional(),
  prepTimeMinutes: z.number().int().min(1).max(180).optional(),
  slotDurationMinutes: z.number().int().min(5).max(60).optional(),
  capacityPerSlot: z.number().int().min(1).max(50).optional(),
  ownerProfileId: z.string().nullable().optional(),
});

adminRouter.post(
  '/shops',
  asyncHandler((req, res) => {
    const collegeId = requireCollege(req);
    const input = shopInputSchema.parse(req.body);
    const shopId = transaction(() => setupShop({ collegeId, ...input }));
    res.status(201).json({ shopId });
  }),
);

adminRouter.patch(
  '/shops/:id',
  asyncHandler((req, res) => {
    const collegeId = requireCollege(req);
    const shop = one<{
      id: string;
      name: string;
      description: string;
      icon: string;
      is_open: number;
      opens_at: string;
      closes_at: string;
      prep_time_minutes: number;
      slot_duration_minutes: number;
      capacity_per_slot: number;
    }>('SELECT * FROM shops WHERE id = ? AND college_id = ?', req.params.id, collegeId);
    if (!shop) throw new ApiError(404, 'Shop not found.');
    const input = z
      .object({
        name: z.string().trim().min(2).max(80).optional(),
        description: z.string().max(400).optional(),
        icon: z.string().max(40).optional(),
        isOpen: z.boolean().optional(),
        opensAt: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/).optional(),
        closesAt: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/).optional(),
        prepTimeMinutes: z.number().int().min(1).max(180).optional(),
        slotDurationMinutes: z.number().int().min(5).max(60).optional(),
        capacityPerSlot: z.number().int().min(1).max(50).optional(),
        ownerProfileId: z.string().nullable().optional(),
      })
      .parse(req.body);
    run(
      `UPDATE shops SET name = ?, description = ?, icon = ?, is_open = ?, opens_at = ?, closes_at = ?,
        prep_time_minutes = ?, slot_duration_minutes = ?, capacity_per_slot = ?, updated_at = ? WHERE id = ?`,
      input.name ?? shop.name,
      input.description ?? shop.description,
      input.icon ?? shop.icon,
      input.isOpen === undefined ? shop.is_open : input.isOpen ? 1 : 0,
      input.opensAt ?? shop.opens_at,
      input.closesAt ?? shop.closes_at,
      input.prepTimeMinutes ?? shop.prep_time_minutes,
      input.slotDurationMinutes ?? shop.slot_duration_minutes,
      input.capacityPerSlot ?? shop.capacity_per_slot,
      nowIso(),
      String(shop.id),
    );
    if (input.ownerProfileId !== undefined) {
      if (input.ownerProfileId) {
        const owner = one<{ id: string; role: string; college_id: string }>(
          'SELECT id, role, college_id FROM profiles WHERE id = ?',
          input.ownerProfileId,
        );
        if (!owner || owner.role !== 'merchant' || owner.college_id !== collegeId) {
          throw new ApiError(400, 'Select a valid merchant from this campus.');
        }
      }
      run('DELETE FROM shop_members WHERE shop_id = ?', shop.id);
      if (input.ownerProfileId) {
        run(
          'INSERT INTO shop_members (id, shop_id, profile_id, role, created_at) VALUES (?, ?, ?, ?, ?)',
          uuid(),
          shop.id,
          input.ownerProfileId,
          'owner',
          nowIso(),
        );
      }
    }
    run(
      'UPDATE pickup_slots SET capacity = ? WHERE shop_id = ? AND starts_at > ? AND booked_count <= ?',
      input.capacityPerSlot ?? shop.capacity_per_slot,
      shop.id,
      nowIso(),
      input.capacityPerSlot ?? shop.capacity_per_slot,
    );
    res.json({ ok: true });
  }),
);

adminRouter.delete(
  '/shops/:id',
  asyncHandler((req, res) => {
    const collegeId = requireCollege(req);
    const shop = one<{ id: string }>('SELECT id FROM shops WHERE id = ? AND college_id = ?', req.params.id, collegeId);
    if (!shop) throw new ApiError(404, 'Shop not found.');
    const orderCount = one<{ count: number }>('SELECT COUNT(*) as count FROM orders WHERE shop_id = ?', shop.id)?.count ?? 0;
    if (orderCount > 0) {
      throw new ApiError(
        409,
        'This shop has order history and cannot be deleted. Close it instead to preserve campus records.',
        'SHOP_HAS_ORDERS',
      );
    }
    run('DELETE FROM shops WHERE id = ?', shop.id);
    res.status(204).end();
  }),
);

adminRouter.get(
  '/orders',
  asyncHandler((req, res) => {
    const collegeId = requireCollege(req);
    const status = String(req.query.status || 'all');
    const shopId = req.query.shopId ? String(req.query.shopId) : null;
    const search = String(req.query.search || '').trim();
    let where = 'o.college_id = ?';
    const params: (string | number)[] = [collegeId];
    const valid = ['pending', 'accepted', 'preparing', 'ready', 'collected', 'cancelled', 'rejected'];
    if (status === 'active') where += " AND o.status IN ('pending','accepted','preparing','ready')";
    else if (status !== 'all') {
      if (!valid.includes(status)) throw new ApiError(400, 'Invalid status filter.');
      where += ' AND o.status = ?';
      params.push(status);
    }
    if (shopId) {
      where += ' AND o.shop_id = ?';
      params.push(shopId);
    }
    if (search) {
      where += ' AND (o.order_no LIKE ? OR p.name LIKE ? OR s.name LIKE ?)';
      params.push(`%${search}%`, `%${search}%`, `%${search}%`);
    }
    res.json({ orders: listOrderSummaries({ where, params, limit: 200 }) });
  }),
);

adminRouter.get(
  '/complaints',
  asyncHandler((req, res) => {
    const collegeId = requireCollege(req);
    const status = String(req.query.status || 'all');
    let where = 'c.college_id = ?';
    const params: string[] = [collegeId];
    if (status !== 'all') {
      where += ' AND c.status = ?';
      params.push(status);
    }
    const complaints = all<Record<string, unknown>>(
      `SELECT c.id, c.subject, c.message, c.status, c.response, c.created_at AS createdAt,
              c.resolved_at AS resolvedAt, p.name AS studentName, p.email AS studentEmail,
              s.name AS shopName, s.id AS shopId
       FROM complaints c JOIN profiles p ON p.id = c.student_id
       LEFT JOIN shops s ON s.id = c.shop_id
       WHERE ${where} ORDER BY c.created_at DESC LIMIT 150`,
      ...params,
    );
    res.json({ complaints });
  }),
);

adminRouter.patch(
  '/complaints/:id',
  asyncHandler((req, res) => {
    const collegeId = requireCollege(req);
    const input = z
      .object({
        status: z.enum(['open', 'in_review', 'resolved']),
        response: z.string().max(1000).optional(),
      })
      .parse(req.body);
    const complaint = one<{
      id: string;
      student_id: string;
      status: string;
      college_id: string;
      response: string | null;
    }>('SELECT id, student_id, status, college_id, response FROM complaints WHERE id = ?', req.params.id);
    if (!complaint || complaint.college_id !== collegeId) throw new ApiError(404, 'Report not found.');
    const resolvedAt = input.status === 'resolved' ? nowIso() : null;
    run(
      'UPDATE complaints SET status = ?, response = ?, resolved_at = ? WHERE id = ?',
      input.status,
      input.response ?? complaint.response,
      resolvedAt,
      complaint.id,
    );
    addNotification({
      profileId: complaint.student_id,
      title: input.status === 'resolved' ? 'Your report was resolved' : 'Your report is being reviewed',
      body: input.response ? String(input.response).slice(0, 300) : 'Your campus admin updated your report.',
      kind: input.status === 'resolved' ? 'success' : 'info',
    });
    res.json({ ok: true });
  }),
);

adminRouter.post(
  '/broadcast',
  asyncHandler((req, res) => {
    const collegeId = requireCollege(req);
    const input = z
      .object({
        title: z.string().trim().min(3).max(100),
        body: z.string().trim().min(3).max(500),
      })
      .parse(req.body);
    const recipients = all<{ id: string }>(
      "SELECT id FROM profiles WHERE college_id = ? AND status = 'active' AND role != 'admin'",
      collegeId,
    );
    for (const recipient of recipients) {
      addNotification({
        profileId: recipient.id,
        title: input.title,
        body: input.body,
        kind: 'system',
      });
    }
    emitToUsers(recipients.map((r) => r.id), 'broadcast', { title: input.title });
    res.status(201).json({ sent: recipients.length });
  }),
);

import { Router } from 'express';
import { z } from 'zod';
import { all, nowIso, one, run, uuid } from '../db';
import { requireAuth } from '../auth';
import { ApiError } from '../errors';
import { asyncHandler } from '../http';
import { getMerchantStats, getRushForecast } from '../analytics';
import { listOrderSummaries } from '../queries';
import { serializeOrderDetail, updateOrderStatus, markCollectedByQr, previewQrToken } from '../orders';
import { ensureSlots, getQueue, getShopBreaks, serializeBreak, serializeSlot, type BreakRow } from '../queue';
import { getPrintConfig, serializePrintConfig } from '../print';

export const merchantRouter = Router();
merchantRouter.use(requireAuth);
merchantRouter.use((req, _res, next) => {
  if (req.user!.role !== 'merchant') return next(new ApiError(403, 'Merchant access only.'));
  next();
});

interface MerchantShop {
  id: string;
  college_id: string;
  name: string;
  slug: string;
  type: 'canteen' | 'printing';
  description: string;
  icon: string;
  is_open: number;
  opens_at: string;
  closes_at: string;
  prep_time_minutes: number;
  slot_duration_minutes: number;
  capacity_per_slot: number;
}

function getMerchantShop(profileId: string): MerchantShop {
  const shop = one<MerchantShop>(
    `SELECT s.* FROM shops s JOIN shop_members sm ON sm.shop_id = s.id
     WHERE sm.profile_id = ? ORDER BY sm.created_at LIMIT 1`,
    profileId,
  );
  if (!shop) throw new ApiError(404, 'No shop is linked to this merchant account. Ask your campus admin.');
  return shop;
}

function serializeMerchantShop(shop: MerchantShop) {
  return {
    id: shop.id,
    collegeId: shop.college_id,
    name: shop.name,
    slug: shop.slug,
    type: shop.type,
    description: shop.description,
    icon: shop.icon,
    isOpen: shop.is_open === 1,
    opensAt: shop.opens_at,
    closesAt: shop.closes_at,
    prepTimeMinutes: shop.prep_time_minutes,
    slotDurationMinutes: shop.slot_duration_minutes,
    capacityPerSlot: shop.capacity_per_slot,
    queue: getQueue(shop.id),
  };
}

merchantRouter.get(
  '/shop',
  asyncHandler((req, res) => {
    const shop = getMerchantShop(req.user!.id);
    const config = shop.type === 'printing' ? serializePrintConfig(getPrintConfig(shop.id)) : null;
    res.json({ shop: serializeMerchantShop(shop), printConfig: config, breaks: getShopBreaks(shop.id).map(serializeBreak) });
  }),
);

const shopSettingsSchema = z.object({
  name: z.string().trim().min(2).max(80).optional(),
  description: z.string().max(400).optional(),
  icon: z.string().max(40).optional(),
  isOpen: z.boolean().optional(),
  opensAt: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/).optional(),
  closesAt: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/).optional(),
  prepTimeMinutes: z.number().int().min(1).max(180).optional(),
  slotDurationMinutes: z.number().int().min(5).max(60).optional(),
  capacityPerSlot: z.number().int().min(1).max(50).optional(),
});

merchantRouter.patch(
  '/shop',
  asyncHandler((req, res) => {
    const shop = getMerchantShop(req.user!.id);
    const input = shopSettingsSchema.parse(req.body);
    const next = {
      name: input.name ?? shop.name,
      description: input.description ?? shop.description,
      icon: input.icon ?? shop.icon,
      isOpen: input.isOpen === undefined ? shop.is_open : input.isOpen ? 1 : 0,
      opensAt: input.opensAt ?? shop.opens_at,
      closesAt: input.closesAt ?? shop.closes_at,
      prepTimeMinutes: input.prepTimeMinutes ?? shop.prep_time_minutes,
      slotDurationMinutes: input.slotDurationMinutes ?? shop.slot_duration_minutes,
      capacityPerSlot: input.capacityPerSlot ?? shop.capacity_per_slot,
    };
    if (next.opensAt === next.closesAt) throw new ApiError(400, 'Opening and closing times cannot be the same.');
    run(
      `UPDATE shops SET name = ?, description = ?, icon = ?, is_open = ?, opens_at = ?, closes_at = ?,
        prep_time_minutes = ?, slot_duration_minutes = ?, capacity_per_slot = ?, updated_at = ?
       WHERE id = ?`,
      next.name,
      next.description,
      next.icon,
      next.isOpen,
      next.opensAt,
      next.closesAt,
      next.prepTimeMinutes,
      next.slotDurationMinutes,
      next.capacityPerSlot,
      nowIso(),
      shop.id,
    );
    // Keep existing future slots consistent with the new capacity where possible.
    run(
      `UPDATE pickup_slots SET capacity = ? WHERE shop_id = ? AND starts_at > ? AND booked_count <= ?`,
      next.capacityPerSlot,
      shop.id,
      nowIso(),
      next.capacityPerSlot,
    );
    const updated = getMerchantShop(req.user!.id);
    res.json({ shop: serializeMerchantShop(updated) });
  }),
);

merchantRouter.patch(
  '/print-config',
  asyncHandler((req, res) => {
    const shop = getMerchantShop(req.user!.id);
    if (shop.type !== 'printing') throw new ApiError(400, 'Print pricing is only available for printing shops.');
    const input = z
      .object({
        bwA4Cents: z.number().int().min(0).max(10000).optional(),
        colorA4Cents: z.number().int().min(0).max(20000).optional(),
        bwA3Cents: z.number().int().min(0).max(20000).optional(),
        colorA3Cents: z.number().int().min(0).max(40000).optional(),
        duplexDiscountPct: z.number().int().min(0).max(50).optional(),
        bindingCents: z.number().int().min(0).max(50000).optional(),
        maxFileMb: z.number().int().min(1).max(25).optional(),
      })
      .parse(req.body);
    const config = getPrintConfig(shop.id);
    run(
      `UPDATE print_configs SET bw_a4_cents = ?, color_a4_cents = ?, bw_a3_cents = ?, color_a3_cents = ?,
        duplex_discount_pct = ?, binding_cents = ?, max_file_mb = ?, updated_at = ? WHERE shop_id = ?`,
      input.bwA4Cents ?? config.bw_a4_cents,
      input.colorA4Cents ?? config.color_a4_cents,
      input.bwA3Cents ?? config.bw_a3_cents,
      input.colorA3Cents ?? config.color_a3_cents,
      input.duplexDiscountPct ?? config.duplex_discount_pct,
      input.bindingCents ?? config.binding_cents,
      input.maxFileMb ?? config.max_file_mb,
      nowIso(),
      shop.id,
    );
    res.json({ printConfig: serializePrintConfig(getPrintConfig(shop.id)) });
  }),
);

merchantRouter.get(
  '/stats',
  asyncHandler((req, res) => {
    const shop = getMerchantShop(req.user!.id);
    res.json({
      stats: getMerchantStats(shop.id),
      shop: serializeMerchantShop(shop),
      rush: getRushForecast(shop.id),
    });
  }),
);

merchantRouter.get(
  '/orders',
  asyncHandler((req, res) => {
    const shop = getMerchantShop(req.user!.id);
    const status = String(req.query.status || 'all');
    const search = String(req.query.search || '').trim();
    let where = 'o.shop_id = ?';
    const params: (string | number)[] = [shop.id];
    if (status === 'active') {
      where += " AND o.status IN ('pending','accepted','preparing','ready')";
    } else if (status === 'completed') {
      where += " AND o.status IN ('collected','cancelled','rejected')";
    } else if (status !== 'all') {
      const valid = ['pending', 'accepted', 'preparing', 'ready', 'collected', 'cancelled', 'rejected'];
      if (!valid.includes(status)) throw new ApiError(400, 'Invalid status filter.');
      where += ' AND o.status = ?';
      params.push(status);
    }
    if (search) {
      where += ' AND (o.order_no LIKE ? OR p.name LIKE ?)';
      params.push(`%${search}%`, `%${search}%`);
    }
    res.json({ orders: listOrderSummaries({ where, params, limit: 150 }) });
  }),
);

merchantRouter.patch(
  '/orders/:id/status',
  asyncHandler((req, res) => {
    const shop = getMerchantShop(req.user!.id);
    const order = one<{ id: string; shop_id: string }>('SELECT id, shop_id FROM orders WHERE id = ?', req.params.id);
    if (!order || order.shop_id !== shop.id) throw new ApiError(404, 'Order not found for your shop.');
    const input = z
      .object({
        status: z.enum(['accepted', 'preparing', 'ready', 'collected', 'cancelled', 'rejected']),
        note: z.string().max(200).optional(),
      })
      .parse(req.body);
    const result = updateOrderStatus({ orderId: order.id, user: req.user!, status: input.status, note: input.note });
    res.json({ order: serializeOrderDetail(result.order.id, req.user!) });
  }),
);

merchantRouter.get(
  '/products',
  asyncHandler((req, res) => {
    const shop = getMerchantShop(req.user!.id);
    const categories = all<Record<string, unknown>>(
      'SELECT id, name, sort_order AS sortOrder FROM categories WHERE shop_id = ? ORDER BY sort_order, name',
      shop.id,
    );
    const products = all<Record<string, unknown>>(
      `SELECT id, category_id AS categoryId, name, description, price_cents AS priceCents, icon,
              image_url AS imageUrl, is_available AS isAvailable, stock, kind, created_at AS createdAt
       FROM products WHERE shop_id = ? ORDER BY kind, name`,
      shop.id,
    ).map((p) => ({
      ...p,
      priceCents: Number(p.priceCents),
      isAvailable: Number(p.isAvailable) === 1,
      stock: p.stock === null ? null : Number(p.stock),
    }));
    res.json({ products, categories });
  }),
);

merchantRouter.post(
  '/products',
  asyncHandler((req, res) => {
    const shop = getMerchantShop(req.user!.id);
    const input = z
      .object({
        name: z.string().trim().min(2).max(100),
        description: z.string().max(300).optional().default(''),
        priceCents: z.number().int().min(0).max(1_000_000),
        icon: z.string().max(40).optional().default('Package'),
        imageUrl: z.string().url().max(500).optional().nullable(),
        categoryId: z.string().optional().nullable(),
        isAvailable: z.boolean().optional().default(true),
        stock: z.number().int().min(0).max(10000).optional().nullable(),
        kind: z.enum(['food', 'stationery', 'service']).optional(),
      })
      .parse(req.body);
    if (input.categoryId) {
      const category = one<{ id: string }>(
        'SELECT id FROM categories WHERE id = ? AND shop_id = ?',
        input.categoryId,
        shop.id,
      );
      if (!category) throw new ApiError(400, 'Select a valid category.');
    }
    const id = uuid();
    const timestamp = nowIso();
    run(
      `INSERT INTO products (id, shop_id, category_id, name, description, price_cents, icon, image_url,
        is_available, stock, kind, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      id,
      shop.id,
      input.categoryId ?? null,
      input.name,
      input.description ?? '',
      input.priceCents,
      input.icon,
      input.imageUrl ?? null,
      input.isAvailable ? 1 : 0,
      input.stock ?? null,
      input.kind ?? (shop.type === 'printing' ? 'stationery' : 'food'),
      timestamp,
      timestamp,
    );
    res.status(201).json({ id });
  }),
);

merchantRouter.patch(
  '/products/:id',
  asyncHandler((req, res) => {
    const shop = getMerchantShop(req.user!.id);
    const product = one<{
      id: string;
      name: string;
      description: string;
      price_cents: number;
      icon: string;
      image_url: string | null;
      category_id: string | null;
      is_available: number;
      stock: number | null;
    }>('SELECT * FROM products WHERE id = ? AND shop_id = ?', req.params.id, shop.id);
    if (!product) throw new ApiError(404, 'Product not found.');
    const input = z
      .object({
        name: z.string().trim().min(2).max(100).optional(),
        description: z.string().max(300).optional(),
        priceCents: z.number().int().min(0).max(1_000_000).optional(),
        icon: z.string().max(40).optional(),
        imageUrl: z.string().url().max(500).nullable().optional(),
        categoryId: z.string().nullable().optional(),
        isAvailable: z.boolean().optional(),
        stock: z.number().int().min(0).max(10000).nullable().optional(),
      })
      .parse(req.body);
    if (input.categoryId) {
      const category = one<{ id: string }>(
        'SELECT id FROM categories WHERE id = ? AND shop_id = ?',
        input.categoryId,
        shop.id,
      );
      if (!category) throw new ApiError(400, 'Select a valid category.');
    }
    run(
      `UPDATE products SET name = ?, description = ?, price_cents = ?, icon = ?, image_url = ?,
        category_id = ?, is_available = ?, stock = ?, updated_at = ? WHERE id = ?`,
      input.name ?? product.name,
      input.description ?? product.description,
      input.priceCents ?? product.price_cents,
      input.icon ?? product.icon,
      input.imageUrl === undefined ? product.image_url : input.imageUrl,
      input.categoryId === undefined ? product.category_id : input.categoryId,
      input.isAvailable === undefined ? product.is_available : input.isAvailable ? 1 : 0,
      input.stock === undefined ? product.stock : input.stock,
      nowIso(),
      product.id,
    );
    res.json({ ok: true });
  }),
);

merchantRouter.delete(
  '/products/:id',
  asyncHandler((req, res) => {
    const shop = getMerchantShop(req.user!.id);
    const result = run('DELETE FROM products WHERE id = ? AND shop_id = ?', req.params.id, shop.id);
    if (Number(result.changes) !== 1) throw new ApiError(404, 'Product not found.');
    res.status(204).end();
  }),
);

merchantRouter.post(
  '/categories',
  asyncHandler((req, res) => {
    const shop = getMerchantShop(req.user!.id);
    const input = z.object({ name: z.string().trim().min(2).max(60) }).parse(req.body);
    const existing = one<{ id: string }>(
      'SELECT id FROM categories WHERE shop_id = ? AND lower(name) = lower(?)',
      shop.id,
      input.name,
    );
    if (existing) throw new ApiError(409, 'A category with that name already exists.');
    const id = uuid();
    const maxOrder =
      one<{ value: number }>('SELECT COALESCE(MAX(sort_order),0) as value FROM categories WHERE shop_id = ?', shop.id)
        ?.value ?? 0;
    run(
      'INSERT INTO categories (id, shop_id, name, sort_order, created_at) VALUES (?, ?, ?, ?, ?)',
      id,
      shop.id,
      input.name,
      maxOrder + 1,
      nowIso(),
    );
    res.status(201).json({ id });
  }),
);

merchantRouter.get(
  '/breaks',
  asyncHandler((req, res) => {
    const shop = getMerchantShop(req.user!.id);
    res.json({ breaks: getShopBreaks(shop.id).map(serializeBreak) });
  }),
);

merchantRouter.post(
  '/breaks',
  asyncHandler((req, res) => {
    const shop = getMerchantShop(req.user!.id);
    const input = z
      .object({
        date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD'),
        startTime: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Use HH:MM'),
        endTime: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Use HH:MM'),
        reason: z.string().trim().max(80).optional(),
      })
      .parse(req.body);
    const starts = new Date(`${input.date}T${input.startTime}:00`);
    const ends = new Date(`${input.date}T${input.endTime}:00`);
    if (Number.isNaN(starts.getTime()) || Number.isNaN(ends.getTime())) {
      throw new ApiError(400, 'Enter a valid break date and time.');
    }
    if (ends.getTime() <= starts.getTime()) throw new ApiError(400, 'Break end time must be after the start time.');
    if (ends.getTime() - starts.getTime() > 4 * 60 * 60_000) {
      throw new ApiError(400, 'A staff break cannot be longer than 4 hours. Close the shop for longer pauses.');
    }
    if (ends.getTime() < Date.now()) throw new ApiError(400, 'Choose a break that ends in the future.');
    if (starts.getTime() > Date.now() + 7 * 86400_000) {
      throw new ApiError(400, 'Breaks can be scheduled up to 7 days ahead.');
    }

    const startsIso = starts.toISOString();
    const endsIso = ends.toISOString();

    const existingBreak = one<{ id: string }>(
      'SELECT id FROM shop_breaks WHERE shop_id = ? AND starts_at < ? AND ends_at > ? LIMIT 1',
      shop.id,
      endsIso,
      startsIso,
    );
    if (existingBreak) throw new ApiError(409, 'That time overlaps an existing staff break.');

    const reservedSlot = one<{ starts_at: string; booked_count: number }>(
      `SELECT starts_at, booked_count FROM pickup_slots
       WHERE shop_id = ? AND booked_count > 0 AND starts_at < ? AND ends_at > ? LIMIT 1`,
      shop.id,
      endsIso,
      startsIso,
    );
    if (reservedSlot) {
      throw new ApiError(
        409,
        'This break overlaps a pickup window that already has student reservations. Choose a later time or close the shop instead.',
        'BREAK_HAS_RESERVATIONS',
      );
    }

    const id = uuid();
    run(
      'INSERT INTO shop_breaks (id, shop_id, starts_at, ends_at, reason, created_at) VALUES (?, ?, ?, ?, ?, ?)',
      id,
      shop.id,
      startsIso,
      endsIso,
      input.reason || 'Staff break',
      nowIso(),
    );
    res.status(201).json({
      breaks: getShopBreaks(shop.id).map(serializeBreak),
      break: serializeBreak(one<BreakRow>('SELECT * FROM shop_breaks WHERE id = ?', id)!),
    });
  }),
);

merchantRouter.delete(
  '/breaks/:id',
  asyncHandler((req, res) => {
    const shop = getMerchantShop(req.user!.id);
    const result = run('DELETE FROM shop_breaks WHERE id = ? AND shop_id = ?', req.params.id, shop.id);
    if (Number(result.changes) !== 1) throw new ApiError(404, 'Break not found.');
    res.status(204).end();
  }),
);

merchantRouter.get(
  '/slots',
  asyncHandler((req, res) => {
    const shop = getMerchantShop(req.user!.id);
    ensureSlots(shop.id);
    const date = req.query.date ? String(req.query.date) : null;
    const slots = all<{
      id: string;
      shop_id: string;
      slot_date: string;
      starts_at: string;
      ends_at: string;
      capacity: number;
      booked_count: number;
    }>(
      `SELECT * FROM pickup_slots WHERE shop_id = ? ${date ? 'AND slot_date = ?' : 'AND starts_at > ?'} ORDER BY starts_at LIMIT 150`,
      ...(date ? [shop.id, date] : [shop.id, nowIso()]),
    );
    res.json({ slots: slots.map(serializeSlot), queue: getQueue(shop.id) });
  }),
);

merchantRouter.get(
  '/rush',
  asyncHandler((req, res) => {
    const shop = getMerchantShop(req.user!.id);
    res.json({ rush: getRushForecast(shop.id) });
  }),
);

merchantRouter.get(
  '/complaints',
  asyncHandler((req, res) => {
    const shop = getMerchantShop(req.user!.id);
    const complaints = all<Record<string, unknown>>(
      `SELECT c.id, c.subject, c.message, c.status, c.response, c.created_at AS createdAt,
              p.name AS studentName
       FROM complaints c JOIN profiles p ON p.id = c.student_id
       WHERE c.shop_id = ? ORDER BY c.created_at DESC`,
      shop.id,
    );
    res.json({ complaints });
  }),
);

merchantRouter.post(
  '/qr/verify',
  asyncHandler((req, res) => {
    const input = z.object({ token: z.string().trim().min(4).max(80) }).parse(req.body);
    const result = markCollectedByQr(input.token, req.user!);
    res.json({
      message: `Pickup verified for ${result.orderNo}. Marked as collected.`,
      order: serializeOrderDetail(result.order.id, req.user!),
    });
  }),
);

merchantRouter.get(
  '/qr/:token',
  asyncHandler((req, res) => {
    const preview = previewQrToken(req.params.token, req.user!);
    res.json(preview);
  }),
);

import { Router } from 'express';
import { all, one } from '../db';
import { requireAuth } from '../auth';
import { ApiError } from '../errors';
import { asyncHandler } from '../http';
import { availableSlots, getQueue } from '../queue';
import { getPrintConfig, serializePrintConfig } from '../print';
import { getRushForecast } from '../analytics';

export const shopRouter = Router();
shopRouter.use(requireAuth);

interface ShopListRow {
  id: string;
  college_id: string;
  name: string;
  slug: string;
  type: 'canteen' | 'printing';
  description: string;
  icon: string;
  image_url: string | null;
  is_open: number;
  opens_at: string;
  closes_at: string;
  prep_time_minutes: number;
  slot_duration_minutes: number;
  capacity_per_slot: number;
  product_count: number;
}

function serializeShop(row: ShopListRow) {
  const queue = getQueue(row.id);
  return {
    id: row.id,
    name: row.name,
    slug: row.slug,
    type: row.type,
    description: row.description,
    icon: row.icon,
    imageUrl: row.image_url,
    isOpen: row.is_open === 1,
    opensAt: row.opens_at,
    closesAt: row.closes_at,
    prepTimeMinutes: row.prep_time_minutes,
    slotDurationMinutes: row.slot_duration_minutes,
    capacityPerSlot: row.capacity_per_slot,
    productCount: row.product_count,
    queue,
  };
}

shopRouter.get(
  '/',
  asyncHandler((req, res) => {
    const type = req.query.type ? String(req.query.type) : null;
    if (type && !['canteen', 'printing'].includes(type)) throw new ApiError(400, 'Invalid shop type.');
    const collegeId = req.user!.collegeId;
    if (!collegeId) throw new ApiError(400, 'Your account is not linked to a college.');
    const rows = all<ShopListRow>(
      `SELECT s.*, (SELECT COUNT(*) FROM products p WHERE p.shop_id = s.id AND p.is_available = 1) as product_count
       FROM shops s WHERE s.college_id = ? ${type ? 'AND s.type = ?' : 'ORDER BY s.type, s.name'}`,
      ...(type ? [collegeId, type] : [collegeId]),
    );
    res.json({ shops: rows.map(serializeShop) });
  }),
);

shopRouter.get(
  '/:slug',
  asyncHandler((req, res) => {
    const shop = one<ShopListRow>(
      `SELECT s.*, (SELECT COUNT(*) FROM products p WHERE p.shop_id = s.id AND p.is_available = 1) as product_count
       FROM shops s WHERE s.slug = ?`,
      req.params.slug,
    );
    if (!shop) throw new ApiError(404, 'Shop not found.');
    if (req.user!.role !== 'admin' && req.user!.collegeId !== shop.college_id) {
      throw new ApiError(403, 'This shop belongs to another campus.');
    }

    const categories = all<{ id: string; name: string; sortOrder: number }>(
      'SELECT id, name, sort_order AS sortOrder FROM categories WHERE shop_id = ? ORDER BY sort_order, name',
      shop.id,
    );
    const products = all<Record<string, unknown>>(
      `SELECT id, category_id AS categoryId, name, description, price_cents AS priceCents, icon,
              image_url AS imageUrl, is_available AS isAvailable, stock, kind
       FROM products WHERE shop_id = ? ORDER BY name`,
      shop.id,
    );
    const slots = availableSlots(shop.id, 80);
    const config = shop.type === 'printing' ? serializePrintConfig(getPrintConfig(shop.id)) : null;
    const schedule = all<Record<string, unknown>>(
      `SELECT id, day_of_week AS dayOfWeek, start_time AS startTime, end_time AS endTime, label
       FROM class_schedules WHERE profile_id = ? ORDER BY day_of_week, start_time`,
      req.user!.id,
    );
    const members = all<{ id: string; name: string }>(
      `SELECT p.id, p.name FROM shop_members sm JOIN profiles p ON p.id = sm.profile_id WHERE sm.shop_id = ?`,
      shop.id,
    );

    res.json({
      shop: serializeShop(shop),
      categories,
      products: products.map((p) => ({
        ...p,
        priceCents: Number(p.priceCents),
        isAvailable: Number(p.isAvailable) === 1,
        stock: p.stock === null ? null : Number(p.stock),
      })),
      slots,
      printConfig: config,
      schedule,
      members,
      rush: getRushForecast(shop.id),
    });
  }),
);

shopRouter.get(
  '/:id/slots',
  asyncHandler((req, res) => {
    const shop = one<{ id: string; college_id: string }>('SELECT id, college_id FROM shops WHERE id = ?', req.params.id);
    if (!shop) throw new ApiError(404, 'Shop not found.');
    if (req.user!.role !== 'admin' && req.user!.collegeId !== shop.college_id) {
      throw new ApiError(403, 'This shop belongs to another campus.');
    }
    res.json({ slots: availableSlots(shop.id, 100), queue: getQueue(shop.id) });
  }),
);

shopRouter.get(
  '/:id/rush',
  asyncHandler((req, res) => {
    const shop = one<{ id: string; college_id: string }>('SELECT id, college_id FROM shops WHERE id = ?', req.params.id);
    if (!shop) throw new ApiError(404, 'Shop not found.');
    if (req.user!.role !== 'admin' && req.user!.collegeId !== shop.college_id) {
      throw new ApiError(403, 'This shop belongs to another campus.');
    }
    res.json({ rush: getRushForecast(shop.id) });
  }),
);

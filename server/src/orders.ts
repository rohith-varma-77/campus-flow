import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { PRIVATE_UPLOAD_DIR } from './config';
import { all, one, run, transaction, uuid } from './db';
import { ApiError } from './errors';
import type { AuthUser } from './auth';
import { emitToUsers } from './events';
import { addNotification, getShopMemberIds } from './notifications';
import {
  availableSlots,
  computeEtaMinutes,
  getQueue,
  releaseSlot,
  reserveSlot,
  shopOpenNow,
  type ShopRow,
  type SlotRow,
} from './queue';

export const ACTIVE_STATUSES = ['pending', 'accepted', 'preparing', 'ready'] as const;

export const STATUS_TRANSITIONS: Record<string, string[]> = {
  pending: ['accepted', 'preparing', 'ready', 'cancelled', 'rejected'],
  accepted: ['preparing', 'ready', 'cancelled'],
  preparing: ['ready', 'cancelled'],
  ready: ['collected', 'cancelled'],
  collected: [],
  cancelled: [],
  rejected: [],
};

export interface OrderRow {
  id: string;
  order_no: string;
  college_id: string;
  student_id: string;
  shop_id: string;
  type: 'canteen' | 'printing';
  status: string;
  pickup_slot_id: string | null;
  group_order_id: string | null;
  subtotal_cents: number;
  total_cents: number;
  payment_method: string;
  payment_status: string;
  notes: string | null;
  estimated_ready_at: string | null;
  created_at: string;
  updated_at: string;
  accepted_at: string | null;
  ready_at: string | null;
  collected_at: string | null;
}

const STATUS_LABEL: Record<string, string> = {
  pending: 'pending confirmation',
  accepted: 'accepted',
  preparing: 'being prepared',
  ready: 'ready for pickup',
  collected: 'collected',
  cancelled: 'cancelled',
  rejected: 'rejected',
};

export function generateOrderNo(): string {
  const now = new Date();
  const stamp = `${String(now.getFullYear()).slice(2)}${String(now.getMonth() + 1).padStart(2, '0')}${String(
    now.getDate(),
  ).padStart(2, '0')}`;
  for (let i = 0; i < 20; i++) {
    const suffix = crypto.randomBytes(2).toString('hex').toUpperCase();
    const candidate = `CF-${stamp}-${suffix}`;
    const existing = one<{ id: string }>('SELECT id FROM orders WHERE order_no = ?', candidate);
    if (!existing) return candidate;
  }
  return `CF-${stamp}-${Date.now().toString(36).toUpperCase().slice(-4)}`;
}

export function generateQrToken(): string {
  return `CFQ-${crypto.randomBytes(8).toString('hex').toUpperCase()}`;
}

export interface CartInputItem {
  productId: string;
  quantity: number;
}

interface ProductRow {
  id: string;
  shop_id: string;
  name: string;
  price_cents: number;
  is_available: number;
  stock: number | null;
}

export interface CreateOrderParams {
  student: AuthUser;
  shopId: string;
  items: CartInputItem[];
  slotId: string;
  paymentMethod: 'upi' | 'card' | 'cash';
  notes?: string;
  groupOrderId?: string | null;
}

export interface CreatedOrder {
  orderId: string;
  orderNo: string;
  pickupToken: string;
  estimatedReadyAt: string;
  totalCents: number;
  slot: { id: string; startsAt: string; endsAt: string };
}

function assertShopOpen(shop: ShopRow) {
  if (!shop.is_open || !shopOpenNow(shop)) {
    throw new ApiError(409, 'This shop is currently closed. Please check operating hours.');
  }
}

function loadProducts(shopId: string, items: CartInputItem[]): { product: ProductRow; quantity: number }[] {
  if (!items.length) throw new ApiError(400, 'Your cart is empty.');
  const merged = new Map<string, number>();
  for (const item of items) {
    const quantity = Math.floor(Number(item.quantity));
    if (!item.productId || !Number.isFinite(quantity) || quantity < 1 || quantity > 50) {
      throw new ApiError(400, 'Invalid item quantity.');
    }
    merged.set(item.productId, (merged.get(item.productId) ?? 0) + quantity);
  }
  const resolved: { product: ProductRow; quantity: number }[] = [];
  for (const [productId, quantity] of merged) {
    const product = one<ProductRow>('SELECT * FROM products WHERE id = ? AND shop_id = ?', productId, shopId);
    if (!product) throw new ApiError(400, 'One of the products is no longer available at this shop.');
    if (!product.is_available) throw new ApiError(409, `${product.name} is currently unavailable.`);
    if (product.stock !== null && product.stock < quantity) {
      throw new ApiError(409, `Only ${product.stock} × ${product.name} left in stock.`);
    }
    resolved.push({ product, quantity });
  }
  return resolved;
}

function validateSlot(shopId: string, slotId: string): SlotRow {
  const slot = one<SlotRow>('SELECT * FROM pickup_slots WHERE id = ? AND shop_id = ?', slotId, shopId);
  if (!slot) throw new ApiError(400, 'Select a valid pickup slot.');
  if (new Date(slot.starts_at).getTime() <= Date.now()) {
    throw new ApiError(409, 'That pickup slot has already started. Choose the next available slot.');
  }
  return slot;
}

export function createCanteenOrder(params: CreateOrderParams): CreatedOrder {
  const shop = one<ShopRow>('SELECT * FROM shops WHERE id = ?', params.shopId);
  if (!shop) throw new ApiError(404, 'Shop not found.');
  assertShopOpen(shop);
  const lineItems = loadProducts(shop.id, params.items);
  const slot = validateSlot(shop.id, params.slotId);
  const subtotal = lineItems.reduce((sum, line) => sum + line.product.price_cents * line.quantity, 0);
  const orderId = uuid();
  const orderNo = generateOrderNo();
  const pickupToken = generateQrToken();
  const now = new Date();
  const queue = getQueue(shop.id);
  const eta = queue?.etaMinutes ?? shop.prep_time_minutes;
  const estimatedReady = new Date(now.getTime() + eta * 60_000);
  const expiresAt = new Date(new Date(slot.ends_at).getTime() + 3 * 60 * 60_000).toISOString();
  const paymentStatus = params.paymentMethod === 'cash' ? 'pending' : 'paid';

  transaction(() => {
    if (!reserveSlot(slot.id, shop.id)) {
      throw new ApiError(409, 'That pickup slot just filled up.', 'SLOT_FULL', { shopId: shop.id });
    }

    run(
      `INSERT INTO orders
        (id, order_no, college_id, student_id, shop_id, type, status, pickup_slot_id, group_order_id,
         subtotal_cents, total_cents, payment_method, payment_status, notes, estimated_ready_at,
         created_at, updated_at, accepted_at, ready_at, collected_at)
       VALUES (?, ?, ?, ?, ?, 'canteen', 'pending', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, NULL, NULL)`,
      orderId,
      orderNo,
      shop.college_id,
      params.student.id,
      shop.id,
      slot.id,
      params.groupOrderId ?? null,
      subtotal,
      subtotal,
      params.paymentMethod,
      paymentStatus,
      params.notes?.slice(0, 400) ?? null,
      estimatedReady.toISOString(),
      now.toISOString(),
      now.toISOString(),
    );

    for (const line of lineItems) {
      run(
        'INSERT INTO order_items (id, order_id, product_id, name, unit_price_cents, quantity) VALUES (?, ?, ?, ?, ?, ?)',
        uuid(),
        orderId,
        line.product.id,
        line.product.name,
        line.product.price_cents,
        line.quantity,
      );
      if (line.product.stock !== null) {
        const result = run(
          'UPDATE products SET stock = stock - ?, updated_at = ? WHERE id = ? AND stock >= ?',
          line.quantity,
          now.toISOString(),
          line.product.id,
          line.quantity,
        );
        if (Number(result.changes) !== 1) {
          throw new ApiError(409, `${line.product.name} just sold out.`);
        }
      }
    }

    run(
      `INSERT INTO payments (id, order_id, amount_cents, method, status, reference, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      uuid(),
      orderId,
      subtotal,
      params.paymentMethod,
      paymentStatus,
      `SIM-${crypto.randomBytes(5).toString('hex').toUpperCase()}`,
      now.toISOString(),
    );

    run(
      `INSERT INTO qr_tokens (id, order_id, token, status, expires_at, used_at, used_by, created_at)
       VALUES (?, ?, ?, 'active', ?, NULL, NULL, ?)`,
      uuid(),
      orderId,
      pickupToken,
      expiresAt,
      now.toISOString(),
    );

    run(
      'INSERT INTO order_events (id, order_id, status, note, created_at) VALUES (?, ?, ?, ?, ?)',
      uuid(),
      orderId,
      'pending',
      'Order received by Campus Flow',
      now.toISOString(),
    );

    if (params.groupOrderId) {
      run("UPDATE group_orders SET status = 'ordered', updated_at = ? WHERE id = ?", now.toISOString(), params.groupOrderId);
      run('DELETE FROM group_cart_items WHERE group_id = ?', params.groupOrderId);
    }
  });

  addNotification({
    profileId: params.student.id,
    shopId: shop.id,
    orderId,
    title: 'Order received',
    body: `${orderNo} was sent to ${shop.name}. Estimated prep ${eta} min.`,
    kind: 'order',
  });
  for (const memberId of getShopMemberIds(shop.id)) {
    addNotification({
      profileId: memberId,
      shopId: shop.id,
      orderId,
      title: `New order · ${orderNo}`,
      body: `${lineItems.length} item(s) · ₹${(subtotal / 100).toFixed(0)}. Pickup slot reserved.`,
      kind: 'order',
    });
  }
  emitToUsers([params.student.id, ...getShopMemberIds(shop.id)], 'order', { orderId, orderNo });

  return {
    orderId,
    orderNo,
    pickupToken,
    estimatedReadyAt: estimatedReady.toISOString(),
    totalCents: subtotal,
    slot: { id: slot.id, startsAt: slot.starts_at, endsAt: slot.ends_at },
  };
}

export function slotSuggestions(shopId: string, count = 4) {
  return availableSlots(shopId, count);
}

function isShopMember(shopId: string, profileId: string): boolean {
  return !!one<{ id: string }>(
    'SELECT id FROM shop_members WHERE shop_id = ? AND profile_id = ?',
    shopId,
    profileId,
  );
}

export function assertCanViewOrder(order: OrderRow, user: AuthUser) {
  if (user.role === 'admin') {
    if (order.college_id !== user.collegeId) throw new ApiError(403, 'This order belongs to another campus.');
    return;
  }
  if (user.role === 'student' && order.student_id === user.id) return;
  if (user.role === 'merchant' && isShopMember(order.shop_id, user.id)) return;
  throw new ApiError(403, 'You are not authorised to view this order.');
}

export function getOrderRow(orderId: string): OrderRow {
  const order = one<OrderRow>('SELECT * FROM orders WHERE id = ?', orderId);
  if (!order) throw new ApiError(404, 'Order not found.');
  return order;
}

export function serializeOrderDetail(orderId: string, user: AuthUser) {
  const order = getOrderRow(orderId);
  assertCanViewOrder(order, user);
  const shop = one<Record<string, unknown>>(
    'SELECT id, name, slug, type, icon, prep_time_minutes, capacity_per_slot, opens_at, closes_at FROM shops WHERE id = ?',
    order.shop_id,
  );
  const student = one<{ id: string; name: string; email: string }>(
    'SELECT id, name, email FROM profiles WHERE id = ?',
    order.student_id,
  );
  const items = all<Record<string, unknown>>(
    `SELECT oi.id, oi.product_id AS productId, oi.name, oi.unit_price_cents AS unitPriceCents,
            oi.quantity, p.icon, p.image_url AS imageUrl
     FROM order_items oi LEFT JOIN products p ON p.id = oi.product_id
     WHERE oi.order_id = ?`,
    orderId,
  );
  const slot = order.pickup_slot_id
    ? one<SlotRow>('SELECT * FROM pickup_slots WHERE id = ?', order.pickup_slot_id)
    : undefined;
  const events = all<{ id: string; status: string; note: string | null; created_at: string }>(
    'SELECT id, status, note, created_at FROM order_events WHERE order_id = ? ORDER BY created_at ASC',
    orderId,
  );
  const qr = one<{ token: string; status: string; expires_at: string; used_at: string | null }>(
    'SELECT token, status, expires_at, used_at FROM qr_tokens WHERE order_id = ?',
    orderId,
  );
  const printJobRow = one<Record<string, unknown>>(
    `SELECT id, file_name AS fileName, mime_type AS mimeType, size_bytes AS sizeBytes, pages,
            page_range AS pageRange, copies, paper_size AS paperSize, color_mode AS colorMode,
            sided, binding, print_cost_cents AS printCostCents, stored_name AS storedName
     FROM print_jobs WHERE order_id = ?`,
    orderId,
  );
  const printJob = printJobRow
    ? (() => {
        const { storedName, ...rest } = printJobRow;
        return { ...rest, fileAvailable: Boolean(storedName) };
      })()
    : null;
  const payment = one<Record<string, unknown>>(
    'SELECT amount_cents AS amountCents, method, status, reference, created_at AS createdAt FROM payments WHERE order_id = ? ORDER BY created_at DESC LIMIT 1',
    orderId,
  );

  return {
    id: order.id,
    orderNo: order.order_no,
    type: order.type,
    status: order.status,
    subtotalCents: order.subtotal_cents,
    totalCents: order.total_cents,
    paymentMethod: order.payment_method,
    paymentStatus: order.payment_status,
    notes: order.notes,
    estimatedReadyAt: order.estimated_ready_at,
    createdAt: order.created_at,
    updatedAt: order.updated_at,
    acceptedAt: order.accepted_at,
    readyAt: order.ready_at,
    collectedAt: order.collected_at,
    shop: shop
      ? {
          id: shop.id,
          name: shop.name,
          slug: shop.slug,
          type: shop.type,
          icon: shop.icon,
          prepTimeMinutes: shop.prep_time_minutes,
          capacityPerSlot: shop.capacity_per_slot,
          opensAt: shop.opens_at,
          closesAt: shop.closes_at,
        }
      : null,
    student,
    items,
    pickupSlot: slot
      ? { id: slot.id, startsAt: slot.starts_at, endsAt: slot.ends_at, date: slot.slot_date }
      : null,
    qr: qr ? { token: qr.token, status: qr.status, expiresAt: qr.expires_at, usedAt: qr.used_at } : null,
    printJob,
    events: events.map((e) => ({ id: e.id, status: e.status, note: e.note, createdAt: e.created_at })),
    payment,
    groupOrderId: order.group_order_id,
  };
}

export function updateOrderStatus(params: {
  orderId: string;
  user: AuthUser;
  status: string;
  note?: string;
}): { order: OrderRow; token?: string } {
  const { orderId, user, status } = params;
  if (!STATUS_TRANSITIONS[status]) throw new ApiError(400, 'Unknown order status.');

  const order = getOrderRow(orderId);
  if (user.role === 'merchant') {
    if (!isShopMember(order.shop_id, user.id)) throw new ApiError(403, 'You can only manage your own shop orders.');
  } else if (user.role === 'admin') {
    if (order.college_id !== user.collegeId) throw new ApiError(403, 'This order belongs to another campus.');
  } else if (user.role === 'student') {
    if (order.student_id !== user.id) throw new ApiError(403, 'You can only manage your own orders.');
    if (status !== 'cancelled') throw new ApiError(403, 'Students can only cancel their own orders.');
  }

  const allowed = STATUS_TRANSITIONS[order.status] ?? [];
  if (!allowed.includes(status)) {
    throw new ApiError(
      409,
      `Cannot move this order from ${order.status} to ${status}.`,
      'INVALID_TRANSITION',
    );
  }

  const shop = one<ShopRow>('SELECT * FROM shops WHERE id = ?', order.shop_id);
  const now = new Date();
  const nowIso = now.toISOString();
  let token: string | undefined;
  const printDoc = one<{ stored_name: string }>(
    'SELECT stored_name FROM print_jobs WHERE order_id = ?',
    orderId,
  );

  transaction(() => {
    run(
      `UPDATE orders SET status = ?, updated_at = ?,
        accepted_at = CASE WHEN ? = 'accepted' THEN COALESCE(accepted_at, ?) ELSE accepted_at END,
        ready_at = CASE WHEN ? = 'ready' THEN COALESCE(ready_at, ?) ELSE ready_at END,
        collected_at = CASE WHEN ? = 'collected' THEN COALESCE(collected_at, ?) ELSE collected_at END,
        estimated_ready_at = CASE WHEN ? = 'accepted' AND ? IS NOT NULL
          THEN ? ELSE estimated_ready_at END
       WHERE id = ?`,
      status,
      nowIso,
      status,
      nowIso,
      status,
      nowIso,
      status,
      nowIso,
      status,
      shop?.prep_time_minutes ?? null,
      shop ? new Date(now.getTime() + shop.prep_time_minutes * 60_000).toISOString() : nowIso,
      orderId,
    );

    run(
      'INSERT INTO order_events (id, order_id, status, note, created_at) VALUES (?, ?, ?, ?, ?)',
      uuid(),
      orderId,
      status,
      params.note ?? null,
      nowIso,
    );

    if (status === 'ready') {
      const qr = one<{ token: string; status: string; expires_at: string }>(
        'SELECT token, status, expires_at FROM qr_tokens WHERE order_id = ?',
        orderId,
      );
      if (qr && qr.status === 'active' && new Date(qr.expires_at).getTime() < now.getTime()) {
        run("UPDATE qr_tokens SET status = 'expired' WHERE order_id = ?", orderId);
      }
      token = qr?.token;
    }

    if (status === 'collected') {
      // A collected pickup no longer occupies the window, so return the seat to
      // the live capacity counter (seats are live inventory, not historical usage).
      if (order.pickup_slot_id) releaseSlot(order.pickup_slot_id, order.shop_id);
      const qr = one<{ token: string }>('SELECT token FROM qr_tokens WHERE order_id = ?', orderId);
      token = qr?.token;
      run(
        "UPDATE qr_tokens SET status = 'used', used_at = COALESCE(used_at, ?), used_by = COALESCE(used_by, ?) WHERE order_id = ?",
        nowIso,
        user.id,
        orderId,
      );
      run(
        "UPDATE payments SET status = 'paid' WHERE order_id = ? AND status = 'pending'",
        orderId,
      );
    }

    if (status === 'cancelled' || status === 'rejected') {
      if (order.pickup_slot_id) releaseSlot(order.pickup_slot_id, order.shop_id);
      run("UPDATE qr_tokens SET status = 'expired' WHERE order_id = ? AND status = 'active'", orderId);
      run("UPDATE payments SET status = 'refunded' WHERE order_id = ? AND status = 'paid'", orderId);
      if (shop) {
        run(
          "UPDATE print_jobs SET stored_name = '' WHERE order_id = ?",
          orderId,
        );
      }
    }
  });

  const label = STATUS_LABEL[status] ?? status;
  if ((status === 'cancelled' || status === 'rejected') && printDoc?.stored_name) {
    const filePath = path.join(PRIVATE_UPLOAD_DIR, printDoc.stored_name);
    if (fs.existsSync(filePath)) {
      try {
        fs.unlinkSync(filePath);
      } catch {
        // retention cleanup will retry
      }
    }
  }
  addNotification({
    profileId: order.student_id,
    shopId: order.shop_id,
    orderId,
    title: `Order ${label}`,
    body:
      status === 'ready'
        ? order.type === 'printing'
          ? `${order.order_no} is printed and ready. Show your pickup token at the counter.`
          : `${order.order_no} is ready. Show your pickup token at the counter.`
        : status === 'collected'
          ? `${order.order_no} was collected. Thanks for using Campus Flow.`
          : `${order.order_no} is now ${label}.`,
    kind: status === 'ready' || status === 'collected' ? 'success' : status === 'cancelled' || status === 'rejected' ? 'warning' : 'order',
  });
  emitToUsers([order.student_id, ...getShopMemberIds(order.shop_id)], 'order', { orderId, status });
  return { order: getOrderRow(orderId), token };
}

export function markCollectedByQr(token: string, merchant: AuthUser) {
  const qr = one<{ id: string; order_id: string; status: string; expires_at: string; used_at: string | null }>(
    'SELECT id, order_id, status, expires_at, used_at FROM qr_tokens WHERE token = ?',
    token.trim().toUpperCase(),
  );
  if (!qr) throw new ApiError(404, 'Invalid pickup token. No order matches this code.');
  const order = getOrderRow(qr.order_id);
  if (!isShopMember(order.shop_id, merchant.id)) {
    throw new ApiError(403, 'This token belongs to another shop.');
  }
  if (qr.status === 'used') {
    throw new ApiError(409, 'This token has already been used. Duplicate collection blocked.', 'DUPLICATE', {
      collectedAt: qr.used_at,
    });
  }
  if (qr.status === 'expired' || new Date(qr.expires_at).getTime() < Date.now()) {
    if (qr.status !== 'expired') run("UPDATE qr_tokens SET status = 'expired' WHERE id = ?", qr.id);
    throw new ApiError(410, 'This pickup token has expired.', 'EXPIRED');
  }
  if (order.status !== 'ready') {
    throw new ApiError(409, `Order is not ready for pickup yet (currently ${order.status}).`, 'NOT_READY');
  }

  const nowIso = new Date().toISOString();
  transaction(() => {
    const result = run(
      "UPDATE qr_tokens SET status = 'used', used_at = ?, used_by = ? WHERE id = ? AND status = 'active'",
      nowIso,
      merchant.id,
      qr.id,
    );
    if (Number(result.changes) !== 1) {
      throw new ApiError(409, 'This token was just used by another station.', 'DUPLICATE');
    }
    run(
      `UPDATE orders SET status = 'collected', collected_at = COALESCE(collected_at, ?), updated_at = ? WHERE id = ?`,
      nowIso,
      nowIso,
      order.id,
    );
    // Free the pickup seat so the window can be booked again.
    if (order.pickup_slot_id) releaseSlot(order.pickup_slot_id, order.shop_id);
    run("INSERT INTO order_events (id, order_id, status, note, created_at) VALUES (?, ?, 'collected', ?, ?)",
      uuid(),
      order.id,
      'Verified by QR pickup token',
      nowIso,
    );
    run("UPDATE payments SET status = 'paid' WHERE order_id = ? AND status = 'pending'", order.id);
  });

  addNotification({
    profileId: order.student_id,
    shopId: order.shop_id,
    orderId: order.id,
    title: 'Order collected',
    body: `${order.order_no} was verified at ${order.pickup_slot_id ? 'the pickup counter' : 'the counter'}. Enjoy!`,
    kind: 'success',
  });
  emitToUsers([order.student_id, ...getShopMemberIds(order.shop_id)], 'order', {
    orderId: order.id,
    status: 'collected',
  });

  return { order: getOrderRow(order.id), orderNo: order.order_no, collectedAt: nowIso };
}

export function previewQrToken(token: string, merchant: AuthUser) {
  const qr = one<{
    order_id: string;
    token: string;
    status: string;
    expires_at: string;
    used_at: string | null;
  }>('SELECT order_id, token, status, expires_at, used_at FROM qr_tokens WHERE token = ?', token.trim().toUpperCase());
  if (!qr) throw new ApiError(404, 'Invalid pickup token.');
  const order = getOrderRow(qr.order_id);
  if (!isShopMember(order.shop_id, merchant.id)) throw new ApiError(403, 'This token belongs to another shop.');
  const detail = serializeOrderDetail(order.id, merchant);
  return {
    token: qr.token,
    tokenStatus: qr.status,
    expiresAt: qr.expires_at,
    usedAt: qr.used_at,
    order: detail,
  };
}

export function computePrepMinutes(shop: ShopRow, pending: number): number {
  return computeEtaMinutes(shop, pending);
}

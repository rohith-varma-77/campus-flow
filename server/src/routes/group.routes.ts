import { Router } from 'express';
import crypto from 'node:crypto';
import { z } from 'zod';
import { all, nowIso, one, run, transaction, uuid } from '../db';
import { requireAuth } from '../auth';
import { ApiError } from '../errors';
import { asyncHandler } from '../http';
import { createCanteenOrder, slotSuggestions } from '../orders';
import { addNotification } from '../notifications';
import { emitToUsers } from '../events';
import { listOrderSummaries } from '../queries';

export const groupRouter = Router();
groupRouter.use(requireAuth);

interface GroupRow {
  id: string;
  code: string;
  shop_id: string;
  host_id: string;
  status: string;
  created_at: string;
  updated_at: string;
}

function generateCode(): string {
  for (let i = 0; i < 30; i++) {
    const code = crypto.randomBytes(4).toString('hex').toUpperCase().slice(0, 6);
    if (!one<{ id: string }>('SELECT id FROM group_orders WHERE code = ?', code)) return code;
  }
  return `G${Date.now().toString(36).toUpperCase().slice(-5)}`;
}

function getGroupByCode(code: string): GroupRow {
  const group = one<GroupRow>('SELECT * FROM group_orders WHERE code = ?', code.trim().toUpperCase());
  if (!group) throw new ApiError(404, 'Group order not found. Check the invite code.');
  return group;
}

function assertMember(groupId: string, profileId: string) {
  const member = one<{ id: string }>(
    'SELECT id FROM group_order_members WHERE group_id = ? AND profile_id = ?',
    groupId,
    profileId,
  );
  if (!member) throw new ApiError(403, 'Join this group order to see the shared cart.');
}

function groupDetail(group: GroupRow, profileId: string) {
  assertMember(group.id, profileId);
  const shop = one<Record<string, unknown>>(
    'SELECT id, name, slug, icon, type, college_id, is_open FROM shops WHERE id = ?',
    group.shop_id,
  );
  const host = one<{ id: string; name: string }>('SELECT id, name FROM profiles WHERE id = ?', group.host_id);
  const members = all<{ id: string; name: string; joinedAt: string }>(
    `SELECT p.id, p.name, m.joined_at AS joinedAt FROM group_order_members m
     JOIN profiles p ON p.id = m.profile_id WHERE m.group_id = ? ORDER BY m.joined_at`,
    group.id,
  );
  const items = all<Record<string, unknown>>(
    `SELECT gi.id, gi.product_id AS productId, gi.quantity, gi.added_by AS addedBy,
            p.name, p.price_cents AS priceCents, p.icon, p.image_url AS imageUrl, p.is_available AS isAvailable,
            u.name AS addedByName
     FROM group_cart_items gi
     JOIN products p ON p.id = gi.product_id
     JOIN profiles u ON u.id = gi.added_by
     WHERE gi.group_id = ? ORDER BY gi.created_at`,
    group.id,
  ).map((item) => ({
    ...item,
    priceCents: Number(item.priceCents),
    isAvailable: Number(item.isAvailable) === 1,
    lineTotalCents: Number(item.priceCents) * Number(item.quantity),
  }));
  const subtotal = items.reduce((sum, item) => sum + Number(item.lineTotalCents), 0);
  const latestOrder = one<{ id: string }>(
    'SELECT id FROM orders WHERE group_order_id = ? ORDER BY created_at DESC LIMIT 1',
    group.id,
  );
  const order = latestOrder
    ? listOrderSummaries({ where: 'o.id = ?', params: [latestOrder.id], limit: 1 })[0] ?? null
    : null;

  return {
    id: group.id,
    code: group.code,
    status: group.status,
    shop,
    host,
    members,
    items,
    subtotalCents: subtotal,
    order,
    isHost: group.host_id === profileId,
    createdAt: group.created_at,
  };
}

groupRouter.post(
  '/',
  asyncHandler((req, res) => {
    if (req.user!.role !== 'student') throw new ApiError(403, 'Only students can start group orders.');
    const input = z.object({ shopId: z.string().min(1) }).parse(req.body);
    const shop = one<{ id: string; type: string; college_id: string }>(
      'SELECT id, type, college_id FROM shops WHERE id = ?',
      input.shopId,
    );
    if (!shop) throw new ApiError(404, 'Shop not found.');
    if (shop.type !== 'canteen') throw new ApiError(400, 'Group ordering is available for canteen shops.');
    if (shop.college_id !== req.user!.collegeId) throw new ApiError(403, 'This shop belongs to another campus.');

    const existing = one<GroupRow>(
      "SELECT * FROM group_orders WHERE host_id = ? AND shop_id = ? AND status = 'open'",
      req.user!.id,
      shop.id,
    );
    if (existing) return res.json({ group: groupDetail(existing, req.user!.id) });

    const id = uuid();
    const code = generateCode();
    const timestamp = nowIso();
    transaction(() => {
      run(
        `INSERT INTO group_orders (id, code, shop_id, host_id, status, created_at, updated_at)
         VALUES (?, ?, ?, ?, 'open', ?, ?)`,
        id,
        code,
        shop.id,
        req.user!.id,
        timestamp,
        timestamp,
      );
      run(
        'INSERT INTO group_order_members (id, group_id, profile_id, joined_at) VALUES (?, ?, ?, ?)',
        uuid(),
        id,
        req.user!.id,
        timestamp,
      );
    });
    const group = one<GroupRow>('SELECT * FROM group_orders WHERE id = ?', id)!;
    res.status(201).json({ group: groupDetail(group, req.user!.id) });
  }),
);

groupRouter.post(
  '/join',
  asyncHandler((req, res) => {
    if (req.user!.role !== 'student') throw new ApiError(403, 'Only students can join group orders.');
    const input = z.object({ code: z.string().trim().min(4).max(10) }).parse(req.body);
    const group = getGroupByCode(input.code);
    if (group.status !== 'open') throw new ApiError(409, 'This group order is no longer accepting members.');
    const shop = one<{ college_id: string }>('SELECT college_id FROM shops WHERE id = ?', group.shop_id);
    if (!shop || shop.college_id !== req.user!.collegeId) throw new ApiError(403, 'This group belongs to another campus.');
    const existing = one<{ id: string }>(
      'SELECT id FROM group_order_members WHERE group_id = ? AND profile_id = ?',
      group.id,
      req.user!.id,
    );
    if (!existing) {
      run(
        'INSERT INTO group_order_members (id, group_id, profile_id, joined_at) VALUES (?, ?, ?, ?)',
        uuid(),
        group.id,
        req.user!.id,
        nowIso(),
      );
      addNotification({
        profileId: group.host_id,
        title: 'Friend joined your group order',
        body: `${req.user!.name} joined group ${group.code}.`,
        kind: 'info',
      });
      emitToUsers([group.host_id], 'group', { groupId: group.id });
    }
    res.json({ group: groupDetail(group, req.user!.id) });
  }),
);

groupRouter.get(
  '/mine',
  asyncHandler((req, res) => {
    const groups = all<GroupRow>(
      `SELECT g.* FROM group_orders g
       JOIN group_order_members m ON m.group_id = g.id
       WHERE m.profile_id = ? AND g.status = 'open' ORDER BY g.created_at DESC LIMIT 5`,
      req.user!.id,
    );
    res.json({
      groups: groups.map((group) => {
        const shop = one<{ name: string; slug: string; icon: string }>(
          'SELECT name, slug, icon FROM shops WHERE id = ?',
          group.shop_id,
        );
        const count = one<{ count: number }>(
          'SELECT COUNT(*) as count FROM group_cart_items WHERE group_id = ?',
          group.id,
        )?.count ?? 0;
        return { id: group.id, code: group.code, status: group.status, shop, itemCount: count, createdAt: group.created_at };
      }),
    });
  }),
);

groupRouter.get(
  '/:code',
  asyncHandler((req, res) => {
    const group = getGroupByCode(req.params.code);
    const shop = one<{ college_id: string }>('SELECT college_id FROM shops WHERE id = ?', group.shop_id);
    if (shop?.college_id !== req.user!.collegeId) throw new ApiError(403, 'This group belongs to another campus.');
    res.json({ group: groupDetail(group, req.user!.id) });
  }),
);

groupRouter.post(
  '/:code/items',
  asyncHandler((req, res) => {
    if (req.user!.role !== 'student') throw new ApiError(403, 'Student access only.');
    const group = getGroupByCode(req.params.code);
    if (group.status !== 'open') throw new ApiError(409, 'This group order is locked.');
    assertMember(group.id, req.user!.id);
    const input = z
      .object({ productId: z.string().min(1), quantity: z.number().int().min(1).max(10) })
      .parse(req.body);
    const product = one<{ id: string; name: string; is_available: number; stock: number | null; shop_id: string }>(
      'SELECT id, name, is_available, stock, shop_id FROM products WHERE id = ? AND shop_id = ?',
      input.productId,
      group.shop_id,
    );
    if (!product) throw new ApiError(404, 'Product not found in this shop.');
    if (!product.is_available) throw new ApiError(409, `${product.name} is currently unavailable.`);

    const existing = one<{ quantity: number }>(
      'SELECT quantity FROM group_cart_items WHERE group_id = ? AND product_id = ?',
      group.id,
      product.id,
    );
    const nextQuantity = (existing?.quantity ?? 0) + input.quantity;
    if (nextQuantity > 20) throw new ApiError(409, 'Maximum 20 of one item per group order.');
    if (product.stock !== null && nextQuantity > product.stock) {
      throw new ApiError(409, `Only ${product.stock} × ${product.name} available.`);
    }

    if (existing) {
      run(
        'UPDATE group_cart_items SET quantity = ? WHERE group_id = ? AND product_id = ?',
        nextQuantity,
        group.id,
        product.id,
      );
    } else {
      run(
        `INSERT INTO group_cart_items (id, group_id, product_id, added_by, quantity, created_at)
         VALUES (?, ?, ?, ?, ?, ?)`,
        uuid(),
        group.id,
        product.id,
        req.user!.id,
        input.quantity,
        nowIso(),
      );
    }
    const members = all<{ profile_id: string }>(
      'SELECT profile_id FROM group_order_members WHERE group_id = ?',
      group.id,
    ).map((m) => m.profile_id);
    emitToUsers(members, 'group', { groupId: group.id });
    res.json({ group: groupDetail(group, req.user!.id) });
  }),
);

groupRouter.delete(
  '/:code/items/:itemId',
  asyncHandler((req, res) => {
    const group = getGroupByCode(req.params.code);
    if (group.status !== 'open') throw new ApiError(409, 'This group order is locked.');
    assertMember(group.id, req.user!.id);
    const item = one<{ id: string; added_by: string }>(
      'SELECT id, added_by FROM group_cart_items WHERE id = ? AND group_id = ?',
      req.params.itemId,
      group.id,
    );
    if (!item) throw new ApiError(404, 'Item not found in the shared cart.');
    if (item.added_by !== req.user!.id && group.host_id !== req.user!.id) {
      throw new ApiError(403, 'Only the person who added an item (or the host) can remove it.');
    }
    run('DELETE FROM group_cart_items WHERE id = ?', item.id);
    const members = all<{ profile_id: string }>(
      'SELECT profile_id FROM group_order_members WHERE group_id = ?',
      group.id,
    ).map((m) => m.profile_id);
    emitToUsers(members, 'group', { groupId: group.id });
    res.json({ group: groupDetail(group, req.user!.id) });
  }),
);

groupRouter.post(
  '/:code/checkout',
  asyncHandler((req, res) => {
    if (req.user!.role !== 'student') throw new ApiError(403, 'Student access only.');
    const group = getGroupByCode(req.params.code);
    if (group.host_id !== req.user!.id) throw new ApiError(403, 'Only the group host can place the order.');
    if (group.status !== 'open') throw new ApiError(409, 'This group order has already been placed.');
    assertMember(group.id, req.user!.id);
    const input = z
      .object({
        slotId: z.string().min(1),
        paymentMethod: z.enum(['upi', 'card', 'cash']),
        notes: z.string().max(400).optional(),
      })
      .parse(req.body);

    const cart = all<{ product_id: string; quantity: number }>(
      'SELECT product_id, quantity FROM group_cart_items WHERE group_id = ?',
      group.id,
    );
    if (!cart.length) throw new ApiError(400, 'The shared cart is empty.');
    const members = all<{ profile_id: string; name: string }>(
      `SELECT m.profile_id, p.name FROM group_order_members m JOIN profiles p ON p.id = m.profile_id
       WHERE m.group_id = ?`,
      group.id,
    );

    try {
      const created = createCanteenOrder({
        student: req.user!,
        shopId: group.shop_id,
        items: cart.map((c) => ({ productId: c.product_id, quantity: c.quantity })),
        slotId: input.slotId,
        paymentMethod: input.paymentMethod,
        notes: input.notes ? `Group order ${group.code} · ${input.notes}` : `Group order ${group.code}`,
        groupOrderId: group.id,
      });
      for (const member of members) {
        if (member.profile_id === req.user!.id) continue;
        addNotification({
          profileId: member.profile_id,
          shopId: group.shop_id,
          orderId: created.orderId,
          title: 'Group order placed',
          body: `${req.user!.name} placed group order ${group.code}. ₹${(created.totalCents / 100).toFixed(0)} · pickup confirmed.`,
          kind: 'order',
        });
      }
      emitToUsers(members.map((m) => m.profile_id), 'group', { groupId: group.id, orderId: created.orderId });
      res.status(201).json({ order: created });
    } catch (error) {
      if (error instanceof ApiError && error.code === 'SLOT_FULL') {
        return res.status(409).json({
          error: 'That pickup slot just filled up. Choose another available slot.',
          code: 'SLOT_FULL',
          suggestedSlots: slotSuggestions(group.shop_id, 4),
        });
      }
      throw error;
    }
  }),
);

groupRouter.post(
  '/:code/cancel',
  asyncHandler((req, res) => {
    const group = getGroupByCode(req.params.code);
    if (group.host_id !== req.user!.id) throw new ApiError(403, 'Only the host can cancel this group.');
    if (group.status !== 'open') throw new ApiError(409, 'Only open groups can be cancelled.');
    run("UPDATE group_orders SET status = 'cancelled', updated_at = ? WHERE id = ?", nowIso(), group.id);
    res.json({ ok: true });
  }),
);

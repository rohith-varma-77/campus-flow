import { all } from './db';

/**
 * Shared SQL projection so student, merchant and admin order lists stay consistent.
 * The caller supplies a WHERE fragment (without the WHERE keyword) and ordered params.
 */
export const ORDER_SUMMARY_SELECT = `
  SELECT o.id,
    o.order_no AS orderNo,
    o.type,
    o.status,
    o.subtotal_cents AS subtotalCents,
    o.total_cents AS totalCents,
    o.payment_method AS paymentMethod,
    o.payment_status AS paymentStatus,
    o.notes,
    o.estimated_ready_at AS estimatedReadyAt,
    o.created_at AS createdAt,
    o.updated_at AS updatedAt,
    o.accepted_at AS acceptedAt,
    o.ready_at AS readyAt,
    o.collected_at AS collectedAt,
    o.group_order_id AS groupOrderId,
    s.id AS shopId,
    s.name AS shopName,
    s.slug AS shopSlug,
    s.icon AS shopIcon,
    s.type AS shopType,
    p.name AS studentName,
    p.email AS studentEmail,
    p.phone AS studentPhone,
    sl.starts_at AS pickupStartsAt,
    sl.ends_at AS pickupEndsAt,
    (SELECT COUNT(*) FROM order_items oi WHERE oi.order_id = o.id) AS itemCount,
    (SELECT GROUP_CONCAT(oi.name || ' ×' || oi.quantity, ', ') FROM order_items oi WHERE oi.order_id = o.id) AS itemSummary,
    (SELECT qr.token FROM qr_tokens qr WHERE qr.order_id = o.id) AS qrToken,
    (SELECT qr.status FROM qr_tokens qr WHERE qr.order_id = o.id) AS qrStatus
  FROM orders o
  JOIN shops s ON s.id = o.shop_id
  JOIN profiles p ON p.id = o.student_id
  LEFT JOIN pickup_slots sl ON sl.id = o.pickup_slot_id
`;

export function listOrderSummaries(options: {
  where: string;
  params: (string | number)[];
  limit?: number;
  offset?: number;
}): Record<string, unknown>[] {
  const limit = Math.min(250, Math.max(1, options.limit ?? 100));
  const offset = Math.max(0, options.offset ?? 0);
  return all<Record<string, unknown>>(
    `${ORDER_SUMMARY_SELECT} WHERE ${options.where} ORDER BY o.created_at DESC LIMIT ? OFFSET ?`,
    ...options.params,
    limit,
    offset,
  );
}

import { Router } from 'express';
import { z } from 'zod';
import { one } from '../db';
import { requireAuth } from '../auth';
import { ApiError } from '../errors';
import { asyncHandler } from '../http';
import {
  createCanteenOrder,
  getOrderRow,
  serializeOrderDetail,
  slotSuggestions,
  updateOrderStatus,
} from '../orders';

export const orderRouter = Router();
orderRouter.use(requireAuth);

const createOrderSchema = z.object({
  shopId: z.string().min(1),
  slotId: z.string().min(1, 'Select a pickup slot'),
  items: z
    .array(z.object({ productId: z.string().min(1), quantity: z.number().int().min(1).max(50) }))
    .min(1, 'Your cart is empty'),
  paymentMethod: z.enum(['upi', 'card', 'cash']),
  notes: z.string().max(400).optional(),
  simulatePaymentFailure: z.boolean().optional(),
});

orderRouter.post(
  '/',
  asyncHandler((req, res) => {
    if (req.user!.role !== 'student') throw new ApiError(403, 'Only students can place orders.');
    const input = createOrderSchema.parse(req.body);
    const shop = one<{ id: string; type: string; college_id: string }>(
      'SELECT id, type, college_id FROM shops WHERE id = ?',
      input.shopId,
    );
    if (!shop) throw new ApiError(404, 'Shop not found.');
    if (shop.type !== 'canteen') throw new ApiError(400, 'Use the print request flow for printing shops.');
    if (shop.college_id !== req.user!.collegeId) throw new ApiError(403, 'This shop belongs to another campus.');
    if (input.simulatePaymentFailure) {
      throw new ApiError(402, 'Payment was declined by the demo gateway. No order was created.', 'PAYMENT_FAILED');
    }

    try {
      const created = createCanteenOrder({
        student: req.user!,
        shopId: shop.id,
        items: input.items,
        slotId: input.slotId,
        paymentMethod: input.paymentMethod,
        notes: input.notes,
      });
      res.status(201).json({ order: created });
    } catch (error) {
      if (error instanceof ApiError && error.code === 'SLOT_FULL') {
        return res.status(409).json({
          error: 'That pickup slot just filled up. Here are the next available slots.',
          code: 'SLOT_FULL',
          suggestedSlots: slotSuggestions(shop.id, 4),
        });
      }
      throw error;
    }
  }),
);

orderRouter.get(
  '/:id',
  asyncHandler((req, res) => {
    res.json({ order: serializeOrderDetail(req.params.id, req.user!) });
  }),
);

orderRouter.post(
  '/:id/cancel',
  asyncHandler((req, res) => {
    const order = getOrderRow(req.params.id);
    if (req.user!.role === 'student' && order.student_id !== req.user!.id) {
      throw new ApiError(403, 'You can only cancel your own order.');
    }
    if (req.user!.role === 'student' && !['pending', 'accepted'].includes(order.status)) {
      throw new ApiError(409, 'This order can no longer be cancelled. Contact the shop if you need help.');
    }
    const result = updateOrderStatus({
      orderId: order.id,
      user: req.user!,
      status: 'cancelled',
      note: req.body?.reason ? String(req.body.reason).slice(0, 200) : 'Cancelled',
    });
    res.json({ order: serializeOrderDetail(result.order.id, req.user!) });
  }),
);

import fs from 'node:fs';
import path from 'node:path';
import { Router } from 'express';
import multer from 'multer';
import { z } from 'zod';
import crypto from 'node:crypto';
import { all, nowIso, one, run, transaction, uuid } from '../db';
import { requireAuth } from '../auth';
import { ApiError } from '../errors';
import { asyncHandler } from '../http';
import { DOCUMENT_RETENTION_DAYS, PRIVATE_UPLOAD_DIR, TEMP_UPLOAD_DIR } from '../config';
import {
  analyzeDocument,
  calculatePrintPrice,
  getPrintConfig,
  resolvePageRange,
  safeFileName,
} from '../print';
import { availableSlots, getQueue, releaseSlot, reserveSlot, shopOpenNow } from '../queue';
import { assertCanViewOrder, generateOrderNo, generateQrToken, getOrderRow, slotSuggestions, updateOrderStatus } from '../orders';
import { addNotification, getShopMemberIds } from '../notifications';
import { emitToUsers } from '../events';

export const printRouter = Router();
printRouter.use(requireAuth);

const upload = multer({
  storage: multer.diskStorage({
    destination: (_req, _file, cb) => cb(null, TEMP_UPLOAD_DIR),
    filename: (_req, file, cb) => {
      const ext = path.extname(file.originalname).toLowerCase();
      cb(null, `${crypto.randomUUID()}${['.pdf', '.docx'].includes(ext) ? ext : '.bin'}`);
    },
  }),
  limits: { fileSize: 20 * 1024 * 1024, files: 1 },
});

printRouter.post(
  '/analyze',
  upload.single('document'),
  asyncHandler(async (req, res) => {
    const file = req.file;
    if (!file) throw new ApiError(400, 'Choose a PDF or DOCX file to upload.');
    if (req.user!.role !== 'student') {
      if (fs.existsSync(file.path)) fs.unlinkSync(file.path);
      throw new ApiError(403, 'Only students can upload print documents.');
    }
    try {
      const shopId = String(req.body.shopId || '');
      const shop = one<{ id: string; type: string; college_id: string }>(
        'SELECT id, type, college_id FROM shops WHERE id = ?',
        shopId,
      );
      if (!shop || shop.type !== 'printing') throw new ApiError(404, 'Printing shop not found.');
      if (shop.college_id !== req.user!.collegeId) throw new ApiError(403, 'This shop belongs to another campus.');

      const config = getPrintConfig(shop.id);
      if (file.size > config.max_file_mb * 1024 * 1024) {
        throw new ApiError(413, `File is too large. This shop accepts up to ${config.max_file_mb} MB.`, 'FILE_TOO_LARGE');
      }

      const originalName = safeFileName(Buffer.from(file.originalname, 'latin1').toString('utf8'));
      const analysis = await analyzeDocument(file.path, originalName);
      const uploadId = uuid();
      run(
        `INSERT INTO upload_documents (id, profile_id, file_name, stored_name, mime_type, size_bytes, pages, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        uploadId,
        req.user!.id,
        originalName,
        file.filename,
        file.mimetype || (analysis.kind === 'pdf' ? 'application/pdf' : 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'),
        file.size,
        analysis.pages,
        nowIso(),
      );

      res.status(201).json({
        upload: {
          id: uploadId,
          fileName: originalName,
          sizeBytes: file.size,
          pages: analysis.pages,
          pageCountReliable: analysis.pageCountReliable,
          kind: analysis.kind,
          maxFileMb: config.max_file_mb,
        },
      });
    } catch (error) {
      if (fs.existsSync(file.path)) {
        try {
          fs.unlinkSync(file.path);
        } catch {
          // ignored
        }
      }
      throw error;
    }
  }),
);

const submitSchema = z.object({
  shopId: z.string().min(1),
  uploadId: z.string().min(1),
  slotId: z.string().min(1, 'Select a pickup slot'),
  pageRange: z.string().max(120).optional().default(''),
  copies: z.number().int().min(1, 'At least one copy').max(20, 'Maximum 20 copies'),
  paperSize: z.enum(['A4', 'A3']),
  colorMode: z.enum(['bw', 'color']),
  sided: z.enum(['single', 'double']),
  binding: z.boolean().default(false),
  paymentMethod: z.enum(['upi', 'card', 'cash']),
  notes: z.string().max(400).optional(),
  stationery: z
    .array(z.object({ productId: z.string().min(1), quantity: z.number().int().min(1).max(20) }))
    .max(20)
    .optional()
    .default([]),
  simulatePaymentFailure: z.boolean().optional(),
});

printRouter.post(
  '/submit',
  asyncHandler((req, res) => {
    if (req.user!.role !== 'student') throw new ApiError(403, 'Only students can submit print requests.');
    const input = submitSchema.parse(req.body);
    if (input.simulatePaymentFailure) {
      throw new ApiError(402, 'Payment was declined by the demo gateway. No print request was created.', 'PAYMENT_FAILED');
    }

    const shop = one<{
      id: string;
      name: string;
      college_id: string;
      type: string;
      is_open: number;
      prep_time_minutes: number;
      opens_at: string;
      closes_at: string;
      capacity_per_slot: number;
      slot_duration_minutes: number;
    }>('SELECT * FROM shops WHERE id = ?', input.shopId);
    if (!shop || shop.type !== 'printing') throw new ApiError(404, 'Printing shop not found.');
    if (shop.college_id !== req.user!.collegeId) throw new ApiError(403, 'This shop belongs to another campus.');
    if (!shop.is_open || !shopOpenNow(shop)) {
      throw new ApiError(409, 'This print shop is currently closed. Please check operating hours.');
    }

    const config = getPrintConfig(shop.id);
    const uploadRow = one<{
      id: string;
      profile_id: string;
      file_name: string;
      stored_name: string;
      mime_type: string;
      size_bytes: number;
      pages: number;
      created_at: string;
    }>('SELECT * FROM upload_documents WHERE id = ?', input.uploadId);
    if (!uploadRow) throw new ApiError(400, 'Uploaded document not found. Please upload it again.');
    if (uploadRow.profile_id !== req.user!.id) throw new ApiError(403, 'This document belongs to another student.');
    if (Date.now() - new Date(uploadRow.created_at).getTime() > 2 * 60 * 60_000) {
      throw new ApiError(410, 'This upload has expired. Please upload the document again.');
    }
    const sourcePath = path.join(TEMP_UPLOAD_DIR, uploadRow.stored_name);
    if (!fs.existsSync(sourcePath)) {
      throw new ApiError(410, 'The staged document is no longer available. Please upload it again.');
    }

    const resolved = resolvePageRange(input.pageRange, uploadRow.pages);
    const pricing = calculatePrintPrice(config, {
      selectedPages: resolved.count,
      copies: input.copies,
      paper: input.paperSize,
      colorMode: input.colorMode,
      sided: input.sided,
      binding: input.binding,
    });
    pricing.normalizedRange = resolved.normalized;

    const slot = one<{ id: string; starts_at: string; ends_at: string; capacity: number; booked_count: number }>(
      'SELECT * FROM pickup_slots WHERE id = ? AND shop_id = ?',
      input.slotId,
      shop.id,
    );
    if (!slot) throw new ApiError(400, 'Select a valid pickup slot.');
    if (new Date(slot.starts_at).getTime() <= Date.now()) {
      throw new ApiError(409, 'That pickup slot has already started. Choose the next available slot.');
    }

    const stationeryLines: { productId: string; name: string; priceCents: number; quantity: number; stock: number | null }[] = [];
    const merged = new Map<string, number>();
    for (const line of input.stationery) {
      merged.set(line.productId, (merged.get(line.productId) ?? 0) + line.quantity);
    }
    for (const [productId, quantity] of merged) {
      const product = one<{ id: string; name: string; price_cents: number; is_available: number; stock: number | null; kind: string }>(
        'SELECT id, name, price_cents, is_available, stock, kind FROM products WHERE id = ? AND shop_id = ?',
        productId,
        shop.id,
      );
      if (!product) throw new ApiError(400, 'A stationery item is no longer available.');
      if (!product.is_available) throw new ApiError(409, `${product.name} is currently unavailable.`);
      if (product.stock !== null && product.stock < quantity) {
        throw new ApiError(409, `Only ${product.stock} × ${product.name} left.`);
      }
      stationeryLines.push({
        productId: product.id,
        name: product.name,
        priceCents: product.price_cents,
        quantity,
        stock: product.stock,
      });
    }
    const stationeryTotal = stationeryLines.reduce((sum, line) => sum + line.priceCents * line.quantity, 0);
    const total = pricing.totalCents + stationeryTotal;

    const newStoredName = `${uuid()}${path.extname(uploadRow.file_name).toLowerCase()}`;
    const privatePath = path.join(PRIVATE_UPLOAD_DIR, newStoredName);
    fs.renameSync(sourcePath, privatePath);

    const orderId = uuid();
    const orderNo = generateOrderNo();
    const pickupToken = generateQrToken();
    const now = new Date();
    const nowIsoValue = now.toISOString();
    const queue = getQueue(shop.id);
    const prepBuffer = Math.ceil((resolved.count * input.copies) / 20) * 2;
    const eta = (queue?.etaMinutes ?? shop.prep_time_minutes) + prepBuffer;
    const estimatedReady = new Date(now.getTime() + eta * 60_000);
    const expiresAt = new Date(new Date(slot.ends_at).getTime() + 3 * 60 * 60_000).toISOString();
    const paymentStatus = input.paymentMethod === 'cash' ? 'pending' : 'paid';

    try {
      transaction(() => {
        if (!reserveSlot(slot.id, shop.id)) {
          throw new ApiError(409, 'That pickup slot just filled up.', 'SLOT_FULL', { shopId: shop.id });
        }
        run(
          `INSERT INTO orders
            (id, order_no, college_id, student_id, shop_id, type, status, pickup_slot_id, group_order_id,
             subtotal_cents, total_cents, payment_method, payment_status, notes, estimated_ready_at,
             created_at, updated_at, accepted_at, ready_at, collected_at)
           VALUES (?, ?, ?, ?, ?, 'printing', 'pending', ?, NULL, ?, ?, ?, ?, ?, ?, ?, ?, NULL, NULL, NULL)`,
          orderId,
          orderNo,
          shop.college_id,
          req.user!.id,
          shop.id,
          slot.id,
          total,
          total,
          input.paymentMethod,
          paymentStatus,
          input.notes?.slice(0, 400) ?? null,
          estimatedReady.toISOString(),
          nowIsoValue,
          nowIsoValue,
        );

        run(
          `INSERT INTO order_items (id, order_id, product_id, name, unit_price_cents, quantity)
           VALUES (?, ?, NULL, ?, ?, 1)`,
          uuid(),
          orderId,
          `Print · ${uploadRow.file_name} (${resolved.normalized} · ${input.paperSize} · ${input.colorMode === 'bw' ? 'B&W' : 'Colour'}${input.sided === 'double' ? ' · duplex' : ''})`,
          pricing.totalCents,
        );
        for (const line of stationeryLines) {
          run(
            'INSERT INTO order_items (id, order_id, product_id, name, unit_price_cents, quantity) VALUES (?, ?, ?, ?, ?, ?)',
            uuid(),
            orderId,
            line.productId,
            line.name,
            line.priceCents,
            line.quantity,
          );
          if (line.stock !== null) {
            const result = run(
              'UPDATE products SET stock = stock - ?, updated_at = ? WHERE id = ? AND stock >= ?',
              line.quantity,
              nowIsoValue,
              line.productId,
              line.quantity,
            );
            if (Number(result.changes) !== 1) throw new ApiError(409, `${line.name} just sold out.`);
          }
        }

        run(
          `INSERT INTO print_jobs
            (id, order_id, upload_id, file_name, stored_name, mime_type, size_bytes, pages, page_range,
             copies, paper_size, color_mode, sided, binding, print_cost_cents, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          uuid(),
          orderId,
          uploadRow.id,
          uploadRow.file_name,
          newStoredName,
          uploadRow.mime_type,
          uploadRow.size_bytes,
          uploadRow.pages,
          resolved.normalized,
          input.copies,
          input.paperSize,
          input.colorMode,
          input.sided,
          input.binding ? 1 : 0,
          pricing.totalCents,
          nowIsoValue,
        );

        run(
          `INSERT INTO payments (id, order_id, amount_cents, method, status, reference, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?)`,
          uuid(),
          orderId,
          total,
          input.paymentMethod,
          paymentStatus,
          `SIM-${crypto.randomBytes(5).toString('hex').toUpperCase()}`,
          nowIsoValue,
        );
        run(
          `INSERT INTO qr_tokens (id, order_id, token, status, expires_at, used_at, used_by, created_at)
           VALUES (?, ?, ?, 'active', ?, NULL, NULL, ?)`,
          uuid(),
          orderId,
          pickupToken,
          expiresAt,
          nowIsoValue,
        );
        run(
          'INSERT INTO order_events (id, order_id, status, note, created_at) VALUES (?, ?, ?, ?, ?)',
          uuid(),
          orderId,
          'pending',
          'Print request submitted · document stored privately',
          nowIsoValue,
        );
      });
    } catch (error) {
      try {
        fs.renameSync(privatePath, sourcePath);
      } catch {
        // ignored
      }
      if (error instanceof ApiError && error.code === 'SLOT_FULL') {
        return res.status(409).json({
          error: 'That pickup slot just filled up. Here are the next available slots.',
          code: 'SLOT_FULL',
          suggestedSlots: slotSuggestions(shop.id, 4),
        });
      }
      throw error;
    }

    addNotification({
      profileId: req.user!.id,
      shopId: shop.id,
      orderId,
      title: 'Print request received',
      body: `${orderNo} · ${resolved.count} page(s) × ${input.copies} copy(ies). Estimated ready in ${eta} min.`,
      kind: 'order',
    });
    for (const memberId of getShopMemberIds(shop.id)) {
      addNotification({
        profileId: memberId,
        shopId: shop.id,
        orderId,
        title: `New print request · ${orderNo}`,
        body: `${uploadRow.file_name} · ${resolved.count} page(s) × ${input.copies}. Pickup slot reserved.`,
        kind: 'order',
      });
    }
    emitToUsers([req.user!.id, ...getShopMemberIds(shop.id)], 'order', { orderId, orderNo });

    res.status(201).json({
      order: {
        orderId,
        orderNo,
        pickupToken,
        estimatedReadyAt: estimatedReady.toISOString(),
        totalCents: total,
        printCostCents: pricing.totalCents,
        slot: { id: slot.id, startsAt: slot.starts_at, endsAt: slot.ends_at },
        pricing,
      },
    });
  }),
);

printRouter.get(
  '/jobs/:jobId/file',
  asyncHandler((req, res) => {
    const job = one<{
      id: string;
      order_id: string;
      file_name: string;
      stored_name: string;
      mime_type: string;
    }>('SELECT id, order_id, file_name, stored_name, mime_type FROM print_jobs WHERE id = ?', req.params.jobId);
    if (!job) throw new ApiError(404, 'Document not found.');
    const order = getOrderRow(job.order_id);
    assertCanViewOrder(order, req.user!);
    if (!job.stored_name) throw new ApiError(410, 'This document has been deleted or its retention period expired.');
    const filePath = path.join(PRIVATE_UPLOAD_DIR, job.stored_name);
    if (!fs.existsSync(filePath)) throw new ApiError(410, 'The document file is no longer available.');
    res.setHeader('Content-Type', job.mime_type);
    res.setHeader('Cache-Control', 'private, no-store');
    res.setHeader('Content-Disposition', `inline; filename*=UTF-8''${encodeURIComponent(job.file_name)}`);
    res.sendFile(filePath);
  }),
);

printRouter.delete(
  '/jobs/:jobId',
  asyncHandler((req, res) => {
    if (req.user!.role !== 'student') throw new ApiError(403, 'Only the student who uploaded a document can delete it.');
    const job = one<{ id: string; order_id: string; stored_name: string }>(
      'SELECT id, order_id, stored_name FROM print_jobs WHERE id = ?',
      req.params.jobId,
    );
    if (!job) throw new ApiError(404, 'Document not found.');
    const order = getOrderRow(job.order_id);
    if (order.student_id !== req.user!.id) throw new ApiError(403, 'This document belongs to another student.');
    if (!['pending', 'rejected', 'cancelled'].includes(order.status)) {
      throw new ApiError(409, 'This document cannot be deleted while the shop is working on it.');
    }

    if (order.status === 'pending') {
      updateOrderStatus({ orderId: order.id, user: req.user!, status: 'cancelled', note: 'Document deleted by student' });
    }
    const filePath = path.join(PRIVATE_UPLOAD_DIR, job.stored_name);
    if (job.stored_name && fs.existsSync(filePath)) {
      try {
        fs.unlinkSync(filePath);
      } catch {
        // ignored
      }
    }
    run("UPDATE print_jobs SET stored_name = '' WHERE id = ?", job.id);
    run(
      'INSERT INTO order_events (id, order_id, status, note, created_at) VALUES (?, ?, ?, ?, ?)',
      uuid(),
      order.id,
      'document_deleted',
      'Document deleted at student request',
      nowIso(),
    );
    res.status(204).end();
  }),
);

export function cleanupDocuments() {
  const cutoff = new Date(Date.now() - DOCUMENT_RETENTION_DAYS * 86400_000).toISOString();
  const expired = all<{ id: string; stored_name: string }>(
    `SELECT pj.id, pj.stored_name FROM print_jobs pj JOIN orders o ON o.id = pj.order_id
     WHERE pj.stored_name != '' AND o.status = 'collected' AND o.collected_at IS NOT NULL AND o.collected_at < ?`,
    cutoff,
  );
  for (const job of expired) {
    const filePath = path.join(PRIVATE_UPLOAD_DIR, job.stored_name);
    if (fs.existsSync(filePath)) {
      try {
        fs.unlinkSync(filePath);
      } catch {
        // ignored
      }
    }
    run("UPDATE print_jobs SET stored_name = '' WHERE id = ?", job.id);
  }

  const staleUploads = all<{ id: string; stored_name: string }>(
    `SELECT u.id, u.stored_name FROM upload_documents u
     WHERE u.created_at < ? AND NOT EXISTS (SELECT 1 FROM print_jobs pj WHERE pj.upload_id = u.id)`,
    new Date(Date.now() - 24 * 60 * 60_000).toISOString(),
  );
  for (const upload of staleUploads) {
    const filePath = path.join(TEMP_UPLOAD_DIR, upload.stored_name);
    if (fs.existsSync(filePath)) {
      try {
        fs.unlinkSync(filePath);
      } catch {
        // ignored
      }
    }
    run('DELETE FROM upload_documents WHERE id = ?', upload.id);
  }
}

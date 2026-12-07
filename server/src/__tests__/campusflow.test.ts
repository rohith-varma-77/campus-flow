import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';

// The API reads its configuration once at import time, so point it at an isolated
// database and upload directory before any application module is loaded.
const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'campusflow-test-'));
process.env.DATA_DIR = path.join(tempRoot, 'data');
process.env.UPLOAD_DIR = path.join(tempRoot, 'uploads');
process.env.DATABASE_FILE = path.join(process.env.DATA_DIR, 'campusflow.db');
process.env.JWT_SECRET = 'campus-flow-test-secret';
process.env.DOCUMENT_RETENTION_DAYS = '30';

type Json = Record<string, any>;

let app: import('express').Express;
let db: { close: () => void };
let one: (sql: string, ...params: any[]) => Json | undefined;
let studentToken = '';
let merchantToken = '';
let printMerchantToken = '';
let adminToken = '';
let secondStudentToken = '';
let shop: Json;
let createdOrder: Json;
let fullSlot: Json;

const auth = (token: string) => ({ Authorization: `Bearer ${token}` });

async function login(email: string, password: string) {
  const response = await request(app).post('/api/auth/login').send({ email, password });
  expect(response.status).toBe(200);
  return response.body.token as string;
}

beforeAll(async () => {
  const { seedDatabase } = await import('../seed');
  await seedDatabase({ force: true });

  const dbModule = await import('../db');
  db = dbModule.db as unknown as { close: () => void };
  one = dbModule.one;

  const { app: expressApp } = await import('../app');
  app = expressApp;

  studentToken = await login('student@campusflow.app', 'Student@123');
  secondStudentToken = await login('priya@campusflow.app', 'Student@123');
  merchantToken = await login('canteen@campusflow.app', 'Merchant@123');
  printMerchantToken = await login('print@campusflow.app', 'Merchant@123');
  adminToken = await login('admin@campusflow.app', 'Admin@123');

  // Make sure opening hours never make the suite time-dependent.
  await request(app)
    .patch('/api/merchant/shop')
    .set(auth(merchantToken))
    .send({ opensAt: '00:00', closesAt: '23:59' })
    .expect(200);
  await request(app)
    .patch('/api/merchant/shop')
    .set(auth(printMerchantToken))
    .send({ opensAt: '00:00', closesAt: '23:59' })
    .expect(200);

  const shopResponse = await request(app).get('/api/shops/rustic-table').set(auth(studentToken)).expect(200);
  shop = shopResponse.body;
});

afterAll(() => {
  try {
    db?.close();
  } catch {
    // ignored
  }
  try {
    fs.rmSync(tempRoot, { recursive: true, force: true });
  } catch {
    // Windows may still hold a WAL handle; temp files are harmless.
  }
});

describe('health, auth and RBAC', () => {
  it('reports the local demo mode', async () => {
    const response = await request(app).get('/api/health').expect(200);
    expect(response.body.ok).toBe(true);
    expect(response.body.mode).toBe('local-demo');
  });

  it('rejects a wrong password', async () => {
    const response = await request(app)
      .post('/api/auth/login')
      .send({ email: 'student@campusflow.app', password: 'not-the-password' });
    expect(response.status).toBe(401);
  });

  it('blocks students from merchant and admin APIs', async () => {
    await request(app).get('/api/merchant/stats').set(auth(studentToken)).expect(403);
    await request(app).get('/api/admin/stats').set(auth(studentToken)).expect(403);
  });

  it('blocks merchants from admin APIs but allows their own dashboard', async () => {
    await request(app).get('/api/merchant/stats').set(auth(merchantToken)).expect(200);
    await request(app).get('/api/admin/stats').set(auth(merchantToken)).expect(403);
    await request(app).get('/api/admin/stats').set(auth(adminToken)).expect(200);
  });

  it('returns all timetable entries on shop detail so cross-day conflicts work', async () => {
    const tomorrow = (new Date().getDay() + 1) % 7;
    const created = await request(app)
      .post('/api/auth/me/schedule')
      .set(auth(studentToken))
      .send({ dayOfWeek: tomorrow, startTime: '09:00', endTime: '10:00', label: 'Test lecture' })
      .expect(201);

    const detail = await request(app).get('/api/shops/rustic-table').set(auth(studentToken)).expect(200);
    const entry = (detail.body.schedule as Json[]).find((row) => row.label === 'Test lecture');
    expect(entry).toBeTruthy();
    expect(entry?.dayOfWeek).toBe(tomorrow);

    await request(app).delete(`/api/auth/me/schedule/${created.body.id}`).set(auth(studentToken)).expect(204);
  });
});

describe('queue capacity and order lifecycle', () => {
  it('does not reserve capacity when the simulated payment fails', async () => {
    const slot = shop.slots[0] as Json;
    const product = (shop.products as Json[]).find(
      (item) => item.isAvailable && (item.stock === null || item.stock >= 8),
    );
    expect(product).toBeTruthy();

    const before = one('SELECT booked_count FROM pickup_slots WHERE id = ?', slot.id) as Json;
    const response = await request(app)
      .post('/api/orders')
      .set(auth(studentToken))
      .send({
        shopId: shop.shop.id,
        slotId: slot.id,
        items: [{ productId: product!.id, quantity: 1 }],
        paymentMethod: 'upi',
        simulatePaymentFailure: true,
      });
    expect(response.status).toBe(402);
    expect(response.body.code).toBe('PAYMENT_FAILED');

    const after = one('SELECT booked_count FROM pickup_slots WHERE id = ?', slot.id) as Json;
    expect(after.booked_count).toBe(before.booked_count);
  });

  it('enforces slot capacity atomically and never overbooks', async () => {
    // Pick an untouched slot so the seed's active orders cannot interfere.
    const freshShop = await request(app).get('/api/shops/rustic-table').set(auth(studentToken)).expect(200);
    const slot = (freshShop.body.slots as Json[]).find((entry) => entry.remaining >= entry.capacity);
    expect(slot).toBeTruthy();
    fullSlot = slot;
    const product = (freshShop.body.products as Json[]).find(
      (item) => item.isAvailable && (item.stock === null || item.stock >= slot.capacity),
    );
    expect(product).toBeTruthy();

    for (let index = 0; index < slot.capacity; index += 1) {
      const response = await request(app)
        .post('/api/orders')
        .set(auth(studentToken))
        .send({
          shopId: freshShop.body.shop.id,
          slotId: slot.id,
          items: [{ productId: product!.id, quantity: 1 }],
          paymentMethod: 'upi',
        });
      expect(response.status).toBe(201);
      createdOrder = response.body.order;
    }

    const overflow = await request(app)
      .post('/api/orders')
      .set(auth(studentToken))
      .send({
        shopId: freshShop.body.shop.id,
        slotId: slot.id,
        items: [{ productId: product!.id, quantity: 1 }],
        paymentMethod: 'upi',
      });
    expect(overflow.status).toBe(409);
    expect(overflow.body.code).toBe('SLOT_FULL');
    expect(Array.isArray(overflow.body.suggestedSlots)).toBe(true);
    expect(overflow.body.suggestedSlots.length).toBeGreaterThan(0);

    const persisted = one('SELECT booked_count, capacity FROM pickup_slots WHERE id = ?', slot.id) as Json;
    expect(persisted.booked_count).toBe(persisted.capacity);
  });

  it('marks an order ready and blocks duplicate QR collection', async () => {
    await request(app)
      .patch(`/api/merchant/orders/${createdOrder.orderId}/status`)
      .set(auth(merchantToken))
      .send({ status: 'ready' })
      .expect(200);

    const ready = await request(app).get('/api/merchant/orders?status=ready').set(auth(merchantToken)).expect(200);
    const readyOrder = (ready.body.orders as Json[]).find((order) => order.id === createdOrder.orderId);
    expect(readyOrder?.qrToken).toBe(createdOrder.pickupToken);

    const first = await request(app)
      .post('/api/merchant/qr/verify')
      .set(auth(merchantToken))
      .send({ token: createdOrder.pickupToken });
    expect(first.status).toBe(200);
    expect(first.body.order.id).toBe(createdOrder.orderId);

    // Collecting a pickup frees its seat for future orders.
    const released = one('SELECT booked_count, capacity FROM pickup_slots WHERE id = ?', fullSlot.id) as Json;
    expect(released.booked_count).toBe(released.capacity - 1);

    const duplicate = await request(app)
      .post('/api/merchant/qr/verify')
      .set(auth(merchantToken))
      .send({ token: createdOrder.pickupToken });
    expect(duplicate.status).toBe(409);
    expect(duplicate.body.code).toBe('DUPLICATE');

    const used = await request(app)
      .get(`/api/merchant/qr/${createdOrder.pickupToken}`)
      .set(auth(merchantToken))
      .expect(200);
    expect(used.body.tokenStatus).toBe('used');
  });
});

describe('print workflow', () => {
  let samplePdf: Buffer;
  let printShop: Json;

  beforeAll(async () => {
    const { PDFDocument } = await import('pdf-lib');
    const pdf = await PDFDocument.create();
    for (let index = 0; index < 3; index += 1) pdf.addPage();
    samplePdf = Buffer.from(await pdf.save());

    const detail = await request(app).get('/api/shops/inkwell-print').set(auth(studentToken)).expect(200);
    printShop = detail.body;
  });

  it('analyses an uploaded PDF and prices the selected pages', async () => {
    const analyzed = await request(app)
      .post('/api/print/analyze')
      .set(auth(studentToken))
      .field('shopId', printShop.shop.id as string)
      .attach('document', samplePdf, { filename: 'test-pages.pdf', contentType: 'application/pdf' });
    expect(analyzed.status).toBe(201);
    expect(analyzed.body.upload.pages).toBe(3);
    expect(analyzed.body.upload.pageCountReliable).toBe(true);

    const slot = (printShop.slots as Json[])[0];
    const base = {
      shopId: printShop.shop.id,
      uploadId: analyzed.body.upload.id,
      slotId: slot.id,
      copies: 2,
      paperSize: 'A4',
      colorMode: 'bw',
      sided: 'single',
      binding: false,
      paymentMethod: 'upi',
    };

    const invalid = await request(app).post('/api/print/submit').set(auth(studentToken)).send({ ...base, pageRange: '9' });
    expect(invalid.status).toBe(400);

    const submitted = await request(app)
      .post('/api/print/submit')
      .set(auth(studentToken))
      .send({ ...base, pageRange: '1-2' });
    expect(submitted.status).toBe(201);
    expect(submitted.body.order.totalCents).toBe(printShop.printConfig.bwA4Cents * 2 * 2);

    const jobDetail = await request(app)
      .get(`/api/orders/${submitted.body.order.orderId}`)
      .set(auth(studentToken))
      .expect(200);
    const jobId = jobDetail.body.order.printJob.id as string;
    expect(jobId).toBeTruthy();

    const download = await request(app)
      .get(`/api/print/jobs/${jobId}/file`)
      .set(auth(studentToken))
      .expect(200);
    expect(download.headers['content-type']).toContain('application/pdf');

    await request(app)
      .get(`/api/print/jobs/${jobId}/file`)
      .set(auth(secondStudentToken))
      .expect(403);

    // Deleting the private file must immediately hide the download from the API
    // shape, even though the order and its pricing stay in history.
    await request(app).delete(`/api/print/jobs/${jobId}`).set(auth(studentToken)).expect(204);
    const afterDelete = await request(app)
      .get(`/api/orders/${submitted.body.order.orderId}`)
      .set(auth(studentToken))
      .expect(200);
    expect(afterDelete.body.order.printJob.fileAvailable).toBe(false);
    expect(afterDelete.body.order.printJob).not.toHaveProperty('storedName');
    expect(afterDelete.body.order.status).toBe('cancelled');
    await request(app).get(`/api/print/jobs/${jobId}/file`).set(auth(studentToken)).expect(410);
  });
});

describe('admin operations', () => {
  it('broadcasts to active campus accounts', async () => {
    const response = await request(app)
      .post('/api/admin/broadcast')
      .set(auth(adminToken))
      .send({ title: 'Test broadcast', body: 'Automated test message for the demo suite.' })
      .expect(201);
    expect(response.body.sent).toBeGreaterThan(0);
  });

  it('lists campus users and shops for the admin dashboard', async () => {
    const users = await request(app).get('/api/admin/users?role=student').set(auth(adminToken)).expect(200);
    expect((users.body.users as Json[]).length).toBeGreaterThanOrEqual(3);

    const shops = await request(app).get('/api/admin/shops').set(auth(adminToken)).expect(200);
    expect((shops.body.shops as Json[]).length).toBeGreaterThanOrEqual(2);
  });
});

import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';
import { all, db, nowIso, one, run, transaction, uuid } from './db';
import { PRIVATE_UPLOAD_DIR } from './config';
import { addNotification } from './notifications';
import { availableSlots, ensureSlots, reserveSlot } from './queue';

interface SeedAccount {
  id: string;
  email: string;
  name: string;
}

interface SeedShop {
  id: string;
  name: string;
  type: 'canteen' | 'printing';
}

interface SeedResult {
  seeded: boolean;
  collegeId: string;
  accounts: Record<string, SeedAccount & { password: string }>;
  shops: SeedShop[];
}

const PASSWORD_STUDENT = 'Student@123';
const PASSWORD_MERCHANT = 'Merchant@123';
const PASSWORD_ADMIN = 'Admin@123';

function iso(d: Date) {
  return d.toISOString();
}

function minsAfter(date: Date, mins: number) {
  return new Date(date.getTime() + mins * 60_000);
}

function atLocal(daysAgo: number, hour: number, minute = 0) {
  const d = new Date();
  d.setDate(d.getDate() - daysAgo);
  d.setHours(hour, minute, 0, 0);
  return d;
}

function orderNoAt(date: Date) {
  const stamp = `${String(date.getFullYear()).slice(2)}${String(date.getMonth() + 1).padStart(2, '0')}${String(
    date.getDate(),
  ).padStart(2, '0')}`;
  return `CF-${stamp}-${crypto.randomBytes(2).toString('hex').toUpperCase()}`;
}

function qrToken() {
  return `CFQ-${crypto.randomBytes(8).toString('hex').toUpperCase()}`;
}

let documentCounter = 0;
async function createSamplePdf(title: string, lines: string[], pages = 3): Promise<string> {
  const pdf = await PDFDocument.create();
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  for (let i = 1; i <= pages; i++) {
    const page = pdf.addPage([595, 842]);
    page.drawRectangle({ x: 0, y: 772, width: 595, height: 70, color: rgb(0.067, 0.094, 0.153) });
    page.drawText('CAMPUS FLOW · SAMPLE DOCUMENT', {
      x: 42,
      y: 808,
      size: 11,
      font: bold,
      color: rgb(0.22, 0.51, 0.96),
    });
    page.drawText(title, { x: 42, y: 786, size: 17, font: bold, color: rgb(1, 1, 1) });
    page.drawText(`Page ${i} of ${pages}`, { x: 490, y: 786, size: 10, font, color: rgb(0.82, 0.85, 0.9) });

    let y = 715;
    page.drawText(i === 1 ? 'Overview' : 'Continued notes', { x: 42, y, size: 15, font: bold, color: rgb(0.12, 0.16, 0.23) });
    y -= 28;
    for (const line of lines) {
      page.drawText(line, { x: 42, y, size: 11, font, color: rgb(0.25, 0.3, 0.38) });
      y -= 19;
      if (y < 80) break;
    }
    page.drawText('Uploaded to Campus Flow · stored privately · demo document', {
      x: 42,
      y: 42,
      size: 8,
      font,
      color: rgb(0.55, 0.6, 0.68),
    });
  }
  const bytes = await pdf.save();
  const name = `${uuid()}-${++documentCounter}.pdf`;
  fs.writeFileSync(path.join(PRIVATE_UPLOAD_DIR, name), bytes);
  return name;
}

export async function seedDatabase(options: { force?: boolean } = {}): Promise<SeedResult> {
  const profileCount = one<{ count: number }>('SELECT COUNT(*) as count FROM profiles')?.count ?? 0;
  if (profileCount > 0 && !options.force) {
    const college = one<{ id: string }>('SELECT id FROM colleges LIMIT 1');
    return {
      seeded: false,
      collegeId: college?.id ?? '',
      accounts: {},
      shops: [],
    };
  }

  if (options.force) {
    transaction(() => {
      for (const table of [
        'notifications',
        'shop_breaks',
        'qr_tokens',
        'payments',
        'order_events',
        'print_jobs',
        'upload_documents',
        'order_items',
        'orders',
        'group_cart_items',
        'group_order_members',
        'group_orders',
        'pickup_slots',
        'products',
        'categories',
        'print_configs',
        'shop_members',
        'shops',
        'class_schedules',
        'complaints',
        'profiles',
        'colleges',
      ]) {
        run(`DELETE FROM ${table}`);
      }
    });
  }

  const now = new Date();
  const timestamp = now.toISOString();
  const collegeId = uuid();

  run(
    'INSERT INTO colleges (id, name, short_name, city, created_at) VALUES (?, ?, ?, ?, ?)',
    collegeId,
    'Northbridge Institute of Technology',
    'NIT',
    'Bengaluru',
    timestamp,
  );

  const accounts: Record<string, SeedAccount & { password: string }> = {};
  const addAccount = (key: string, role: 'student' | 'merchant' | 'admin', name: string, email: string, password: string) => {
    const id = uuid();
    run(
      `INSERT INTO profiles (id, role, name, email, password_hash, college_id, phone, status, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, 'active', ?, ?)`,
      id,
      role,
      name,
      email,
      bcrypt.hashSync(password, 10),
      collegeId,
      role === 'student' ? '98765 4321' + Math.floor(Math.random() * 9) : null,
      timestamp,
      timestamp,
    );
    accounts[key] = { id, name, email, password };
    return id;
  };

  const adminId = addAccount('admin', 'admin', 'Dev Malhotra', 'admin@campusflow.app', PASSWORD_ADMIN);
  const canteenMerchantId = addAccount(
    'canteenMerchant',
    'merchant',
    'Kabir Rao',
    'canteen@campusflow.app',
    PASSWORD_MERCHANT,
  );
  const printMerchantId = addAccount('printMerchant', 'merchant', 'Meera Iyer', 'print@campusflow.app', PASSWORD_MERCHANT);
  const studentId = addAccount('student', 'student', 'Aarav Sharma', 'student@campusflow.app', PASSWORD_STUDENT);
  const priyaId = addAccount('student2', 'student', 'Priya Nair', 'priya@campusflow.app', PASSWORD_STUDENT);
  const rohanId = addAccount('student3', 'student', 'Rohan Verma', 'rohan@campusflow.app', PASSWORD_STUDENT);

  const canteenId = uuid();
  const printShopId = uuid();

  run(
    `INSERT INTO shops (id, college_id, name, slug, type, description, icon, image_url, is_open, opens_at, closes_at,
      prep_time_minutes, slot_duration_minutes, capacity_per_slot, created_at, updated_at)
     VALUES (?, ?, ?, ?, 'canteen', ?, ?, ?, 1, '08:00', '23:00', 12, 15, 5, ?, ?)`,
    canteenId,
    collegeId,
    'The Rustic Table',
    'rustic-table',
    'Slow-cooked bowls, fresh grills and campus classics — ordered ahead, picked up without the queue.',
    'UtensilsCrossed',
    'https://images.unsplash.com/photo-1517248135467-4c7edcad34c4?auto=format&fit=crop&w=1200&q=80',
    timestamp,
    timestamp,
  );

  run(
    `INSERT INTO shops (id, college_id, name, slug, type, description, icon, image_url, is_open, opens_at, closes_at,
      prep_time_minutes, slot_duration_minutes, capacity_per_slot, created_at, updated_at)
     VALUES (?, ?, ?, ?, 'printing', ?, ?, ?, 1, '08:30', '23:00', 8, 20, 4, ?, ?)`,
    printShopId,
    collegeId,
    'InkWell Print & Stationery',
    'inkwell-print',
    'Upload once, collect later. Crisp prints, binding and everyday stationery — with live cost estimates.',
    'Printer',
    'https://images.unsplash.com/photo-1562654501-a0ccc0fc3fb1?auto=format&fit=crop&w=1200&q=80',
    timestamp,
    timestamp,
  );

  for (const [shopId, profileId] of [
    [canteenId, canteenMerchantId],
    [printShopId, printMerchantId],
  ]) {
    run(
      'INSERT INTO shop_members (id, shop_id, profile_id, role, created_at) VALUES (?, ?, ?, ?, ?)',
      uuid(),
      shopId,
      profileId,
      'owner',
      timestamp,
    );
  }

  run(
    `INSERT INTO print_configs (shop_id, bw_a4_cents, color_a4_cents, bw_a3_cents, color_a3_cents,
      duplex_discount_pct, binding_cents, max_file_mb, updated_at)
     VALUES (?, 200, 1200, 400, 2000, 10, 4000, 10, ?)`,
    printShopId,
    timestamp,
  );

  const canteenCategories = ["Chef's bowls", 'Snacks & grills', 'Beverages', 'Something sweet'];
  const canteenCategoryIds: Record<string, string> = {};
  canteenCategories.forEach((name, index) => {
    const id = uuid();
    canteenCategoryIds[name] = id;
    run('INSERT INTO categories (id, shop_id, name, sort_order, created_at) VALUES (?, ?, ?, ?, ?)', id, canteenId, name, index, timestamp);
  });

  const canteenProducts = [
    {
      cat: "Chef's bowls",
      name: 'Paneer Power Bowl',
      description: 'Smoky paneer, brown rice, roasted veggies and house dressing.',
      price: 18000,
      icon: '🥗',
      image: 'https://images.unsplash.com/photo-1546069901-ba9599a7e63c?auto=format&fit=crop&w=800&q=80',
      stock: 30,
    },
    {
      cat: "Chef's bowls",
      name: 'Chicken Burrito Bowl',
      description: 'Chipotle chicken, rice, beans, corn salsa and lime crema.',
      price: 21000,
      icon: '🌯',
      image: 'https://images.unsplash.com/photo-1512621776951-a57141f2eefd?auto=format&fit=crop&w=800&q=80',
      stock: 24,
    },
    {
      cat: "Chef's bowls",
      name: 'Rajma Chawal Bowl',
      description: 'Slow-cooked rajma, steamed rice, onion salad and pickle.',
      price: 14000,
      icon: '🍛',
      image: 'https://images.unsplash.com/photo-1585937421612-70a008356fbe?auto=format&fit=crop&w=800&q=80',
      stock: 35,
    },
    {
      cat: 'Snacks & grills',
      name: 'Peri Peri Fries',
      description: 'Crispy fries tossed in peri peri, served with garlic aioli.',
      price: 9000,
      icon: '🍟',
      image: 'https://images.unsplash.com/photo-1573080496219-bb080dd4f877?auto=format&fit=crop&w=800&q=80',
      stock: 40,
    },
    {
      cat: 'Snacks & grills',
      name: 'Grilled Paneer Wrap',
      description: 'Tandoori paneer, crunchy slaw and mint mayo in a warm wrap.',
      price: 13000,
      icon: '🌮',
      image: 'https://images.unsplash.com/photo-1626700051175-6818013e1d4f?auto=format&fit=crop&w=800&q=80',
      stock: 18,
    },
    {
      cat: 'Snacks & grills',
      name: 'Classic Veg Burger',
      description: 'House veg patty, cheddar, lettuce and smoked tomato relish.',
      price: 11000,
      icon: '🍔',
      image: 'https://images.unsplash.com/photo-1568901346375-23c9450c58cd?auto=format&fit=crop&w=800&q=80',
      stock: 22,
    },
    {
      cat: 'Snacks & grills',
      name: 'Masala Maggi',
      description: 'Campus favourite, loaded with veggies and a soft-boiled egg.',
      price: 6000,
      icon: '🍜',
      image: 'https://images.unsplash.com/photo-1612929633738-8fe44f7ec841?auto=format&fit=crop&w=800&q=80',
      stock: 50,
    },
    {
      cat: 'Beverages',
      name: 'Cold Coffee',
      description: 'Double-shot cold brew blended with milk and cocoa.',
      price: 9000,
      icon: '🥤',
      image: 'https://images.unsplash.com/photo-1461023058943-07fcbe16d735?auto=format&fit=crop&w=800&q=80',
      stock: 40,
    },
    {
      cat: 'Beverages',
      name: 'Masala Chai',
      description: 'Assam tea, ginger, cardamom and a hint of fennel.',
      price: 3000,
      icon: '☕',
      image: 'https://images.unsplash.com/photo-1544787219-7f47ccb76574?auto=format&fit=crop&w=800&q=80',
      stock: 60,
    },
    {
      cat: 'Beverages',
      name: 'Fresh Lime Soda',
      description: 'Sparkling lime, black salt and mint. Sweet or salted.',
      price: 5000,
      icon: '🍋',
      image: 'https://images.unsplash.com/photo-1523677011781-c91d1bbe2f9f?auto=format&fit=crop&w=800&q=80',
      stock: 50,
    },
    {
      cat: 'Something sweet',
      name: 'Chocolate Brownie',
      description: 'Dark chocolate brownie with a fudgy centre.',
      price: 8000,
      icon: '🍫',
      image: 'https://images.unsplash.com/photo-1606313564200-e75d5e30476c?auto=format&fit=crop&w=800&q=80',
      stock: 20,
    },
    {
      cat: 'Something sweet',
      name: 'Seasonal Fruit Cup',
      description: 'Chilled, freshly cut fruit with a squeeze of lime.',
      price: 6000,
      icon: '🍓',
      image: 'https://images.unsplash.com/photo-1490474418585-ba9bad8fd0ea?auto=format&fit=crop&w=800&q=80',
      stock: 15,
    },
  ];

  const productIds: Record<string, string> = {};
  for (const product of canteenProducts) {
    const id = uuid();
    productIds[product.name] = id;
    run(
      `INSERT INTO products (id, shop_id, category_id, name, description, price_cents, icon, image_url,
        is_available, stock, kind, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1, ?, 'food', ?, ?)`,
      id,
      canteenId,
      canteenCategoryIds[product.cat],
      product.name,
      product.description,
      product.price,
      product.icon,
      product.image,
      product.stock,
      timestamp,
      timestamp,
    );
  }

  const stationeryCategoryId = uuid();
  const printServiceCategoryId = uuid();
  run('INSERT INTO categories (id, shop_id, name, sort_order, created_at) VALUES (?, ?, ?, 0, ?)', stationeryCategoryId, printShopId, 'Stationery', timestamp);
  run('INSERT INTO categories (id, shop_id, name, sort_order, created_at) VALUES (?, ?, ?, 1, ?)', printServiceCategoryId, printShopId, 'Print services', timestamp);

  const stationeryProducts = [
    {
      name: 'A4 Spiral Notebook',
      description: '160 ruled pages, sturdy spiral binding.',
      price: 6000,
      icon: '📒',
      image: 'https://images.unsplash.com/photo-1531346878377-a5be20888e57?auto=format&fit=crop&w=800&q=80',
      stock: 60,
    },
    {
      name: 'Gel Pen · Blue',
      description: 'Smooth 0.5mm gel pen for exams and notes.',
      price: 2000,
      icon: '🖊️',
      image: 'https://images.unsplash.com/photo-1583485088034-697b5bc54ccd?auto=format&fit=crop&w=800&q=80',
      stock: 120,
    },
    {
      name: 'Document Folder',
      description: 'Water-resistant A4 folder with elastic closure.',
      price: 3500,
      icon: '📁',
      image: 'https://images.unsplash.com/photo-1517842645767-c639042777db?auto=format&fit=crop&w=800&q=80',
      stock: 45,
    },
    {
      name: 'Sticky Notes · Pack',
      description: 'Five colour-coded pads, 400 sheets total.',
      price: 4500,
      icon: '🗒️',
      image: null,
      stock: 80,
    },
    {
      name: 'A3 Sketch Pad',
      description: 'Heavyweight cartridge sheets for studio work.',
      price: 12000,
      icon: '🎨',
      image: null,
      stock: 18,
    },
  ];

  for (const product of stationeryProducts) {
    const id = uuid();
    productIds[product.name] = id;
    run(
      `INSERT INTO products (id, shop_id, category_id, name, description, price_cents, icon, image_url,
        is_available, stock, kind, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1, ?, 'stationery', ?, ?)`,
      id,
      printShopId,
      stationeryCategoryId,
      product.name,
      product.description,
      product.price,
      product.icon,
      product.image,
      product.stock,
      timestamp,
      timestamp,
    );
  }

  ensureSlots(canteenId);
  ensureSlots(printShopId);
  const canteenSlots = availableSlots(canteenId, 40);
  const printSlots = availableSlots(printShopId, 40);

  interface SeedLine {
    name: string;
    productId?: string;
    price: number;
    qty: number;
  }

  let eventCounter = 0;
  function makeOrder(params: {
    student: string;
    shop: SeedShop;
    type: 'canteen' | 'printing';
    status: 'pending' | 'accepted' | 'preparing' | 'ready' | 'collected' | 'cancelled' | 'rejected';
    createdAt: Date;
    lines: SeedLine[];
    slotId?: string | null;
    print?: { storedName: string; fileName: string; pages: number; copies: number; paper: string; color: string; sided: string; binding: number; printCost: number; range: string };
    note?: string;
  }) {
    const total = params.lines.reduce((sum, line) => sum + line.price * line.qty, 0);
    const id = uuid();
    const acceptedAt = ['accepted', 'preparing', 'ready', 'collected'].includes(params.status)
      ? minsAfter(params.createdAt, 2)
      : null;
    const readyAt = ['ready', 'collected'].includes(params.status) ? minsAfter(params.createdAt, 10) : null;
    const collectedAt = params.status === 'collected' ? minsAfter(params.createdAt, 16) : null;
    const updatedAt = collectedAt ?? readyAt ?? acceptedAt ?? params.createdAt;
    const estimatedReadyAt = minsAfter(params.createdAt, params.shop.id === canteenId ? 12 : 8);
    const paymentStatus = 'paid';
    const qrStatus =
      params.status === 'ready' ? 'active' : params.status === 'collected' ? 'used' : params.status === 'pending' || params.status === 'accepted' || params.status === 'preparing' ? 'active' : 'expired';
    const token = qrToken();
    const expiresAt = iso(new Date(Date.now() + 2 * 24 * 60 * 60_000));

    run(
      `INSERT INTO orders (id, order_no, college_id, student_id, shop_id, type, status, pickup_slot_id, group_order_id,
        subtotal_cents, total_cents, payment_method, payment_status, notes, estimated_ready_at,
        created_at, updated_at, accepted_at, ready_at, collected_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, NULL, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      id,
      orderNoAt(params.createdAt),
      collegeId,
      params.student,
      params.shop.id,
      params.type,
      params.status,
      params.slotId ?? null,
      total,
      total,
      'upi',
      paymentStatus,
      params.note ?? null,
      iso(estimatedReadyAt),
      iso(params.createdAt),
      iso(updatedAt),
      acceptedAt ? iso(acceptedAt) : null,
      readyAt ? iso(readyAt) : null,
      collectedAt ? iso(collectedAt) : null,
    );

    for (const line of params.lines) {
      run(
        'INSERT INTO order_items (id, order_id, product_id, name, unit_price_cents, quantity) VALUES (?, ?, ?, ?, ?, ?)',
        uuid(),
        id,
        line.productId ?? null,
        line.name,
        line.price,
        line.qty,
      );
    }

    if (params.print) {
      run(
        `INSERT INTO print_jobs (id, order_id, upload_id, file_name, stored_name, mime_type, size_bytes, pages,
          page_range, copies, paper_size, color_mode, sided, binding, print_cost_cents, created_at)
         VALUES (?, ?, NULL, ?, ?, 'application/pdf', 184320, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        uuid(),
        id,
        params.print.fileName,
        params.print.storedName,
        params.print.pages,
        params.print.range,
        params.print.copies,
        params.print.paper,
        params.print.color,
        params.print.sided,
        params.print.binding,
        params.print.printCost,
        iso(params.createdAt),
      );
    }

    const events: { status: string; note: string; at: Date }[] = [
      { status: 'pending', note: 'Order received by Campus Flow', at: params.createdAt },
    ];
    if (acceptedAt) events.push({ status: 'accepted', note: 'Accepted by the shop', at: acceptedAt });
    if (readyAt) events.push({ status: 'ready', note: 'Ready for pickup', at: readyAt });
    if (collectedAt) events.push({ status: 'collected', note: 'Collected at the counter', at: collectedAt });
    if (params.status === 'cancelled') events.push({ status: 'cancelled', note: 'Cancelled', at: minsAfter(params.createdAt, 3) });
    if (params.status === 'rejected') events.push({ status: 'rejected', note: 'Rejected by the shop', at: minsAfter(params.createdAt, 3) });
    for (const event of events) {
      run(
        'INSERT INTO order_events (id, order_id, status, note, created_at) VALUES (?, ?, ?, ?, ?)',
        uuid(),
        id,
        event.status,
        event.note,
        iso(event.at),
      );
    }

    run(
      `INSERT INTO qr_tokens (id, order_id, token, status, expires_at, used_at, used_by, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      uuid(),
      id,
      token,
      qrStatus,
      expiresAt,
      params.status === 'collected' ? iso(collectedAt!) : null,
      params.status === 'collected' ? printMerchantId : null,
      iso(params.createdAt),
    );

    run(
      `INSERT INTO payments (id, order_id, amount_cents, method, status, reference, created_at)
       VALUES (?, ?, ?, 'upi', ?, ?, ?)`,
      uuid(),
      id,
      total,
      paymentStatus,
      `SIM-${crypto.randomBytes(5).toString('hex').toUpperCase()}`,
      iso(params.createdAt),
    );

    if (params.slotId) reserveSlot(params.slotId, params.shop.id);
    eventCounter++;
    return { id, token, total };
  }

  const canteen: SeedShop = { id: canteenId, name: 'The Rustic Table', type: 'canteen' };
  const printShop: SeedShop = { id: printShopId, name: 'InkWell Print & Stationery', type: 'printing' };

  const orderable = canteenProducts.map((p) => ({ name: p.name, productId: productIds[p.name], price: p.price }));
  const pickLines = (seed: number): SeedLine[] => {
    const count = 1 + (seed % 3);
    const lines: SeedLine[] = [];
    for (let i = 0; i < count; i++) {
      const item = orderable[(seed * 5 + i * 3) % orderable.length];
      if (!lines.some((l) => l.name === item.name)) {
        lines.push({ name: item.name, productId: item.productId, price: item.price, qty: 1 + ((seed + i) % 2) });
      }
    }
    return lines;
  };

  // Historical orders for realistic analytics and rush forecast (persisted, not hardcoded UI data).
  for (let daysAgo = 6; daysAgo >= 1; daysAgo--) {
    const count = 6 + ((daysAgo * 3) % 5);
    for (let i = 0; i < count; i++) {
      const hour = 9 + ((i * 3 + daysAgo) % 10);
      const createdAt = atLocal(daysAgo, hour, (i * 7) % 60);
      const seed = daysAgo * 17 + i * 11;
      const status: 'collected' | 'cancelled' | 'rejected' = i % 11 === 0 ? 'cancelled' : i % 17 === 0 ? 'rejected' : 'collected';
      if (i % 6 === 0) {
        const file = await createSamplePdf(
          `Assignment ${daysAgo}-${i}`,
          ['Student: Aarav Sharma · Course: CS304', 'This sample file was created by the Campus Flow seed script.', 'It demonstrates the private document workflow end to end.'],
          2,
        );
        makeOrder({
          student: [studentId, priyaId, rohanId][i % 3],
          shop: printShop,
          type: 'printing',
          status,
          createdAt,
          lines: [
            { name: `Print · Assignment-${daysAgo}-${i}.pdf (1-2 · A4 · B&W)`, price: 400 + (i % 2) * 1000, qty: 1 },
            ...(i % 4 === 0 ? [{ name: 'Gel Pen · Blue', productId: productIds['Gel Pen · Blue'], price: 2000, qty: 1 }] : []),
          ],
          print: {
            storedName: file,
            fileName: `Assignment-${daysAgo}-${i}.pdf`,
            pages: 2,
            copies: 1,
            paper: 'A4',
            color: i % 5 === 0 ? 'color' : 'bw',
            sided: i % 3 === 0 ? 'double' : 'single',
            binding: 0,
            printCost: 400 + (i % 2) * 1000,
            range: '1-2',
          },
        });
      } else {
        makeOrder({
          student: [studentId, priyaId, rohanId][i % 3],
          shop: canteen,
          type: 'canteen',
          status,
          createdAt,
          lines: pickLines(seed),
          note: i === 2 ? 'Less spicy, please.' : undefined,
        });
      }
    }
  }

  // A couple of completed orders earlier today.
  const todayMorning = new Date();
  todayMorning.setHours(Math.max(8, Math.min(now.getHours() - 2, 17)), 15, 0, 0);
  if (todayMorning.getTime() < now.getTime()) {
    makeOrder({
      student: priyaId,
      shop: canteen,
      type: 'canteen',
      status: 'collected',
      createdAt: todayMorning,
      lines: [
        { name: 'Cold Coffee', productId: productIds['Cold Coffee'], price: 9000, qty: 1 },
        { name: 'Peri Peri Fries', productId: productIds['Peri Peri Fries'], price: 9000, qty: 1 },
      ],
    });
  }
  const todayLater = new Date();
  todayLater.setHours(Math.max(8, Math.min(now.getHours() - 1, 18)), 40, 0, 0);
  if (todayLater.getTime() < now.getTime()) {
    makeOrder({
      student: rohanId,
      shop: canteen,
      type: 'canteen',
      status: 'collected',
      createdAt: todayLater,
      lines: [{ name: 'Paneer Power Bowl', productId: productIds['Paneer Power Bowl'], price: 18000, qty: 1 }],
    });
  }

  // Active workflow orders for the live demo.
  const canteenSlot1 = canteenSlots[0]?.id ?? null;
  const canteenSlot2 = canteenSlots[1]?.id ?? canteenSlot1;
  const printSlot1 = printSlots[0]?.id ?? null;
  const printSlot2 = printSlots[1]?.id ?? printSlot1;
  const activeBase = new Date(Date.now() - 9 * 60_000);
  const activeCreatedAt = new Date(Date.now() - 14 * 60_000);

  const readyOrder = makeOrder({
    student: studentId,
    shop: canteen,
    type: 'canteen',
    status: 'ready',
    createdAt: activeCreatedAt,
    slotId: canteenSlot1,
    lines: [
      { name: 'Paneer Power Bowl', productId: productIds['Paneer Power Bowl'], price: 18000, qty: 1 },
      { name: 'Cold Coffee', productId: productIds['Cold Coffee'], price: 9000, qty: 1 },
    ],
    note: 'Pickup before the 11am lecture.',
  });

  makeOrder({
    student: priyaId,
    shop: canteen,
    type: 'canteen',
    status: 'preparing',
    createdAt: activeBase,
    slotId: canteenSlot1,
    lines: [
      { name: 'Chicken Burrito Bowl', productId: productIds['Chicken Burrito Bowl'], price: 21000, qty: 1 },
      { name: 'Fresh Lime Soda', productId: productIds['Fresh Lime Soda'], price: 5000, qty: 1 },
    ],
  });

  const pendingPrintDoc = await createSamplePdf(
    'Design Thinking Report',
    ['Student: Aarav Sharma · Course: DS201', 'A concise report prepared for the design thinking studio.', 'Submitted through Campus Flow for duplex printing and spiral binding.'],
    3,
  );
  const activePrintOrder = makeOrder({
    student: studentId,
    shop: printShop,
    type: 'printing',
    status: 'preparing',
    createdAt: new Date(Date.now() - 14 * 60_000),
    slotId: printSlot1,
    lines: [
      { name: 'Print · Design-Thinking-Report.pdf (1-3 · A4 · B&W · duplex)', price: 5400, qty: 1 },
      { name: 'Gel Pen · Blue', productId: productIds['Gel Pen · Blue'], price: 2000, qty: 1 },
    ],
    print: {
      storedName: pendingPrintDoc,
      fileName: 'Design-Thinking-Report.pdf',
      pages: 3,
      copies: 1,
      paper: 'A4',
      color: 'bw',
      sided: 'double',
      binding: 0,
      printCost: 5400,
      range: '1-3',
    },
  });

  const secondPrintDoc = await createSamplePdf(
    'Lab Manual',
    ['Student: Priya Nair · Course: EC202', 'Lab manual excerpt for the electronics workshop.', 'Two pages, A4, black and white.'],
    2,
  );
  makeOrder({
    student: priyaId,
    shop: printShop,
    type: 'printing',
    status: 'pending',
    createdAt: new Date(Date.now() - 3 * 60_000),
    slotId: printSlot2,
    lines: [{ name: 'Print · Lab-Manual.pdf (1-2 · A4 · B&W)', price: 400, qty: 1 }],
    print: {
      storedName: secondPrintDoc,
      fileName: 'Lab-Manual.pdf',
      pages: 2,
      copies: 1,
      paper: 'A4',
      color: 'bw',
      sided: 'single',
      binding: 0,
      printCost: 400,
      range: '1-2',
    },
  });

  makeOrder({
    student: rohanId,
    shop: canteen,
    type: 'canteen',
    status: 'pending',
    createdAt: new Date(Date.now() - 2 * 60_000),
    slotId: canteenSlot2,
    lines: [
      { name: 'Classic Veg Burger', productId: productIds['Classic Veg Burger'], price: 11000, qty: 1 },
      { name: 'Masala Chai', productId: productIds['Masala Chai'], price: 3000, qty: 2 },
    ],
  });

  // Group order demo.
  const groupId = uuid();
  run(
    `INSERT INTO group_orders (id, code, shop_id, host_id, status, created_at, updated_at)
     VALUES (?, 'FLOW25', ?, ?, 'open', ?, ?)`,
    groupId,
    canteenId,
    priyaId,
    iso(new Date(Date.now() - 20 * 60_000)),
    iso(new Date(Date.now() - 5 * 60_000)),
  );
  run('INSERT INTO group_order_members (id, group_id, profile_id, joined_at) VALUES (?, ?, ?, ?)', uuid(), groupId, priyaId, iso(new Date(Date.now() - 20 * 60_000)));
  run('INSERT INTO group_order_members (id, group_id, profile_id, joined_at) VALUES (?, ?, ?, ?)', uuid(), groupId, studentId, iso(new Date(Date.now() - 12 * 60_000)));
  for (const [productName, qty] of [
    ['Peri Peri Fries', 2],
    ['Cold Coffee', 1],
    ['Chocolate Brownie', 1],
  ] as [string, number][]) {
    run(
      `INSERT INTO group_cart_items (id, group_id, product_id, added_by, quantity, created_at)
       VALUES (?, ?, ?, ?, ?, ?)`,
      uuid(),
      groupId,
      productIds[productName],
      studentId,
      qty,
      iso(new Date()),
    );
  }

  // Class schedule for break-slot warnings.
  const todayDow = now.getDay();
  const nextClass = new Date(Date.now() + 105 * 60_000);
  if (nextClass.getHours() < 20) {
    run(
      `INSERT INTO class_schedules (id, profile_id, day_of_week, start_time, end_time, label, created_at)
       VALUES (?, ?, ?, ?, ?, 'Data Structures', ?)`,
      uuid(),
      studentId,
      todayDow,
      `${String(nextClass.getHours()).padStart(2, '0')}:${String(nextClass.getMinutes()).padStart(2, '0')}`,
      `${String(nextClass.getHours() + 1).padStart(2, '0')}:${String(nextClass.getMinutes()).padStart(2, '0')}`,
      timestamp,
    );
  }
  for (const [dayOffset, start, end, label] of [
    [1, '10:00', '11:30', 'Data Structures'],
    [2, '14:00', '15:30', 'Design Studio'],
    [3, '09:00', '10:30', 'Discrete Maths'],
    [4, '11:00', '12:30', 'Operating Systems'],
  ] as [number, string, string, string][]) {
    run(
      `INSERT INTO class_schedules (id, profile_id, day_of_week, start_time, end_time, label, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      uuid(),
      studentId,
      (todayDow + dayOffset) % 7,
      start,
      end,
      label,
      timestamp,
    );
  }

  // Staff break scheduler demo. These windows hide matching pickup slots everywhere.
  const breakWindow = (dayOffset: number, start: string, end: string) => {
    const day = new Date(now.getFullYear(), now.getMonth(), now.getDate() + dayOffset);
    const [sh, sm] = start.split(':').map(Number);
    const [eh, em] = end.split(':').map(Number);
    return {
      startsAt: new Date(day.getFullYear(), day.getMonth(), day.getDate(), sh, sm, 0, 0).toISOString(),
      endsAt: new Date(day.getFullYear(), day.getMonth(), day.getDate(), eh, em, 0, 0).toISOString(),
    };
  };
  for (const [shopId, dayOffset, start, end, reason] of [
    [canteenId, 1, '15:00', '15:30', 'Kitchen deep-clean'],
    [printShopId, 1, '16:00', '16:15', 'Toner replacement'],
  ] as [string, number, string, string, string][]) {
    const window = breakWindow(dayOffset, start, end);
    run(
      'INSERT INTO shop_breaks (id, shop_id, starts_at, ends_at, reason, created_at) VALUES (?, ?, ?, ?, ?, ?)',
      uuid(),
      shopId,
      window.startsAt,
      window.endsAt,
      reason,
      timestamp,
    );
  }

  // Notifications.
  addNotification({
    profileId: studentId,
    shopId: canteenId,
    orderId: readyOrder.id,
    title: 'Your order is ready',
    body: 'Paneer Power Bowl × 1, Cold Coffee × 1 is ready at The Rustic Table. Show your QR token at the counter.',
    kind: 'success',
  });
  addNotification({
    profileId: studentId,
    shopId: printShopId,
    orderId: activePrintOrder.id,
    title: 'Printing has started',
    body: 'InkWell Print & Stationery started printing Design-Thinking-Report.pdf.',
    kind: 'order',
  });
  addNotification({
    profileId: studentId,
    title: 'Welcome to Campus Flow',
    body: 'Your campus, your time, your flow. Order food and prints ahead — skip the queue.',
    kind: 'system',
  });
  addNotification({
    profileId: canteenMerchantId,
    shopId: canteenId,
    title: 'New order waiting',
    body: 'Rohan Verma placed an order for ₹170. Accept it from your live queue.',
    kind: 'order',
  });
  addNotification({
    profileId: printMerchantId,
    shopId: printShopId,
    orderId: activePrintOrder.id,
    title: 'Print job in progress',
    body: 'Design-Thinking-Report.pdf is marked as printing.',
    kind: 'info',
  });
  addNotification({
    profileId: adminId,
    title: 'Daily campus summary',
    body: 'Campus Flow is live. Review queue health and merchant performance from your admin dashboard.',
    kind: 'system',
  });

  run(
    `INSERT INTO complaints (id, college_id, student_id, shop_id, subject, message, status, response, created_at, resolved_at)
     VALUES (?, ?, ?, ?, ?, ?, 'open', NULL, ?, NULL)`,
    uuid(),
    collegeId,
    priyaId,
    canteenId,
    'Pickup counter wait time',
    'The app estimated 10 minutes but the counter was busy for 20 minutes during lunch. Could the pickup slot estimate be more accurate?',
    iso(new Date(Date.now() - 26 * 60 * 60_000)),
  );

  return {
    seeded: true,
    collegeId,
    accounts,
    shops: [canteen, printShop],
  };
}

export function resetSeed() {
  return seedDatabase({ force: true });
}

export const seedSummary = async (options: { force?: boolean } = {}) => {
  const result = await seedDatabase(options);
  return result;
};

export function countRows(table: string): number {
  return one<{ count: number }>(`SELECT COUNT(*) as count FROM ${table}`)?.count ?? 0;
}

export function listProfiles() {
  return all<Record<string, unknown>>('SELECT id, name, email, role FROM profiles ORDER BY role, name');
}

import { all, one, run, uuid } from './db';
import { emitToUsers } from './events';

export interface ShopRow {
  id: string;
  college_id: string;
  name: string;
  type: 'canteen' | 'printing';
  is_open: number;
  opens_at: string;
  closes_at: string;
  prep_time_minutes: number;
  slot_duration_minutes: number;
  capacity_per_slot: number;
}

export interface SlotRow {
  id: string;
  shop_id: string;
  slot_date: string;
  starts_at: string;
  ends_at: string;
  capacity: number;
  booked_count: number;
}

export interface BreakRow {
  id: string;
  shop_id: string;
  starts_at: string;
  ends_at: string;
  reason: string;
  created_at: string;
}

function overlaps(aStart: string, aEnd: string, bStart: string, bEnd: string): boolean {
  return new Date(aStart).getTime() < new Date(bEnd).getTime() && new Date(aEnd).getTime() > new Date(bStart).getTime();
}

export function serializeBreak(row: BreakRow) {
  return {
    id: row.id,
    startsAt: row.starts_at,
    endsAt: row.ends_at,
    reason: row.reason,
    createdAt: row.created_at,
  };
}

/** Future (or optionally all) staff breaks for a shop, ordered chronologically. */
export function getShopBreaks(shopId: string, includePast = false): BreakRow[] {
  return all<BreakRow>(
    `SELECT * FROM shop_breaks WHERE shop_id = ? ${includePast ? '' : 'AND ends_at > ?'} ORDER BY starts_at`,
    ...(includePast ? [shopId] : [shopId, new Date().toISOString()]),
  );
}

/** True when a slot overlaps any persisted staff break. */
export function slotFallsInBreak(shopId: string, startsAt: string, endsAt: string): boolean {
  return getShopBreaks(shopId).some((entry) => overlaps(startsAt, endsAt, entry.starts_at, entry.ends_at));
}


function dateKey(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function atLocalTime(day: Date, hhmm: string): Date {
  const [h, m] = hhmm.split(':').map(Number);
  return new Date(day.getFullYear(), day.getMonth(), day.getDate(), h, m, 0, 0);
}

export function shopOpenNow(shop: Pick<ShopRow, 'is_open' | 'opens_at' | 'closes_at'>): boolean {
  if (!shop.is_open) return false;
  const now = new Date();
  const minutes = now.getHours() * 60 + now.getMinutes();
  const parse = (value: string) => {
    const [h, m] = value.split(':').map(Number);
    return h * 60 + m;
  };
  const open = parse(shop.opens_at);
  const close = parse(shop.closes_at);
  if (open === close) return true;
  if (close > open) return minutes >= open && minutes < close;
  return minutes >= open || minutes < close;
}

/**
 * Slots are generated lazily for the next 3 calendar days, anchored to the shop's
 * operating window, slot duration and capacity. INSERT OR IGNORE makes generation
 * idempotent even if several requests race.
 */
export function ensureSlots(shopId: string, days = 3): SlotRow[] {
  const shop = one<ShopRow>('SELECT * FROM shops WHERE id = ?', shopId);
  if (!shop) return [];
  const now = new Date();
  const createdAt = now.toISOString();

  for (let offset = 0; offset < days; offset++) {
    const day = new Date(now.getFullYear(), now.getMonth(), now.getDate() + offset);
    const open = atLocalTime(day, shop.opens_at);
    const close = atLocalTime(day, shop.closes_at);
    const duration = Math.max(5, shop.slot_duration_minutes) * 60_000;

    for (let start = open.getTime(); start + duration <= close.getTime(); start += duration) {
      if (start <= now.getTime()) continue;
      const startsAt = new Date(start);
      const endsAt = new Date(start + duration);
      run(
        `INSERT OR IGNORE INTO pickup_slots
          (id, shop_id, slot_date, starts_at, ends_at, capacity, booked_count, created_at)
         VALUES (?, ?, ?, ?, ?, ?, 0, ?)`,
        uuid(),
        shopId,
        dateKey(startsAt),
        startsAt.toISOString(),
        endsAt.toISOString(),
        shop.capacity_per_slot,
        createdAt,
      );
    }
  }

  return all<SlotRow>(
    'SELECT * FROM pickup_slots WHERE shop_id = ? AND starts_at > ? ORDER BY starts_at ASC',
    shopId,
    now.toISOString(),
  );
}

export function serializeSlot(slot: SlotRow) {
  return {
    id: slot.id,
    date: slot.slot_date,
    startsAt: slot.starts_at,
    endsAt: slot.ends_at,
    capacity: slot.capacity,
    booked: slot.booked_count,
    remaining: Math.max(0, slot.capacity - slot.booked_count),
    isFull: slot.booked_count >= slot.capacity,
  };
}

export function availableSlots(shopId: string, limit = 40) {
  const slots = ensureSlots(shopId);
  const breaks = getShopBreaks(shopId);
  return slots
    .filter((slot) => slot.booked_count < slot.capacity)
    .filter((slot) => !breaks.some((entry) => overlaps(slot.starts_at, slot.ends_at, entry.starts_at, entry.ends_at)))
    .slice(0, limit)
    .map(serializeSlot);
}

export function computeEtaMinutes(shop: ShopRow, pendingOrders: number): number {
  const waves = Math.ceil(Math.max(1, pendingOrders) / Math.max(1, shop.capacity_per_slot));
  return Math.max(shop.prep_time_minutes, waves * shop.prep_time_minutes);
}

export function getQueue(shopId: string) {
  const shop = one<ShopRow>('SELECT * FROM shops WHERE id = ?', shopId);
  if (!shop) return null;

  const slots = ensureSlots(shopId);
  const now = new Date();
  const breaks = getShopBreaks(shopId);
  const selectable = slots.filter(
    (slot) => !breaks.some((entry) => overlaps(slot.starts_at, slot.ends_at, entry.starts_at, entry.ends_at)),
  );
  const soon = selectable.filter((s) => new Date(s.starts_at).getTime() <= now.getTime() + 2 * 60 * 60_000);
  const upcoming = (soon.length ? soon : selectable).slice(0, 8);

  const capacity = upcoming.reduce((sum, s) => sum + s.capacity, 0);
  const booked = upcoming.reduce((sum, s) => sum + s.booked_count, 0);
  const load = capacity > 0 ? booked / capacity : 1;

  const pendingOrders = one<{ count: number }>(
    `SELECT COUNT(*) as count FROM orders
     WHERE shop_id = ? AND status IN ('pending','accepted','preparing')`,
    shopId,
  )?.count ?? 0;

  const activeOrders = one<{ count: number }>(
    `SELECT COUNT(*) as count FROM orders
     WHERE shop_id = ? AND status IN ('pending','accepted','preparing','ready')`,
    shopId,
  )?.count ?? 0;

  const todayOrders = one<{ count: number }>(
    `SELECT COUNT(*) as count FROM orders WHERE shop_id = ? AND date(created_at) = date('now')`,
    shopId,
  )?.count ?? 0;

  let status: 'available' | 'moderate' | 'busy' | 'closed' = 'available';
  if (!shopOpenNow(shop)) status = 'closed';
  else if (capacity === 0) status = 'busy';
  else if (load >= 0.8) status = 'busy';
  else if (load >= 0.4) status = 'moderate';

  return {
    shopId,
    status,
    loadPct: Math.round(load * 100),
    pendingOrders,
    activeOrders,
    todayOrders,
    etaMinutes: computeEtaMinutes(shop, pendingOrders),
    capacityPerSlot: shop.capacity_per_slot,
    slotMinutes: shop.slot_duration_minutes,
    nextSlots: upcoming.slice(0, 4).map(serializeSlot),
  };
}

/**
 * Atomically reserves capacity. The conditional UPDATE is the database-level guard:
 * if another request filled the last seat, zero rows change and the caller gets a
 * conflict. Wrapped in an immediate transaction by the caller for multi-write safety.
 */
export function reserveSlot(slotId: string, shopId: string): boolean {
  const slot = one<SlotRow>('SELECT * FROM pickup_slots WHERE id = ? AND shop_id = ?', slotId, shopId);
  if (!slot) return false;
  if (new Date(slot.starts_at).getTime() <= Date.now()) return false;
  if (slotFallsInBreak(shopId, slot.starts_at, slot.ends_at)) return false;
  const result = run(
    'UPDATE pickup_slots SET booked_count = booked_count + 1 WHERE id = ? AND shop_id = ? AND booked_count < capacity',
    slotId,
    shopId,
  );
  return Number(result.changes) === 1;
}

export function releaseSlot(slotId: string, shopId: string) {
  run(
    'UPDATE pickup_slots SET booked_count = MAX(0, booked_count - 1) WHERE id = ? AND shop_id = ?',
    slotId,
    shopId,
  );
}

export function checkSlotConflict(slotStartsAt: string, classStart: string, classEnd: string): boolean {
  const slot = new Date(slotStartsAt).getTime();
  const start = new Date(classStart).getTime();
  const end = new Date(classEnd).getTime();
  return slot >= start - 10 * 60_000 && slot <= end + 10 * 60_000;
}

export function notifyUsers(userIds: string[], type = 'refresh') {
  emitToUsers(userIds, type);
}

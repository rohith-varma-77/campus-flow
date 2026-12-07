import { all, one } from './db';

export function localDateKey(input: string | Date): string {
  const d = typeof input === 'string' ? new Date(input) : input;
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function dayLabel(d: Date): string {
  return d.toLocaleDateString('en-US', { weekday: 'short' });
}

function lastSevenDays(): { key: string; label: string; date: string }[] {
  const result = [];
  for (let i = 6; i >= 0; i--) {
    const d = new Date();
    d.setHours(0, 0, 0, 0);
    d.setDate(d.getDate() - i);
    result.push({ key: localDateKey(d), label: dayLabel(d), date: d.toISOString() });
  }
  return result;
}

export function getMerchantStats(shopId: string) {
  const todayKey = localDateKey(new Date());
  const monthAgo = new Date(Date.now() - 30 * 86400_000).toISOString();

  const orders = all<{
    id: string;
    status: string;
    total_cents: number;
    payment_status: string;
    created_at: string;
    accepted_at: string | null;
    ready_at: string | null;
    collected_at: string | null;
  }>(
    `SELECT id, status, total_cents, payment_status, created_at, accepted_at, ready_at, collected_at
     FROM orders WHERE shop_id = ? AND created_at >= ?`,
    shopId,
    new Date(Date.now() - 8 * 86400_000).toISOString(),
  );

  const todayOrders = orders.filter((o) => localDateKey(o.created_at) === todayKey);
  const revenueToday = todayOrders
    .filter((o) => !['cancelled', 'rejected'].includes(o.status) && o.payment_status === 'paid')
    .reduce((sum, o) => sum + o.total_cents, 0);

  const prepTimes = all<{ diff: number }>(
    `SELECT (julianday(ready_at) - julianday(accepted_at)) * 24 * 60 AS diff
     FROM orders WHERE shop_id = ? AND accepted_at IS NOT NULL AND ready_at IS NOT NULL AND created_at >= ?`,
    shopId,
    monthAgo,
  )
    .map((r) => r.diff)
    .filter((n) => Number.isFinite(n) && n >= 0);
  const avgPrep = prepTimes.length
    ? Math.round(prepTimes.reduce((sum, n) => sum + n, 0) / prepTimes.length)
    : null;

  const days = lastSevenDays();
  const week = days.map((day) => {
    const dayOrders = orders.filter((o) => localDateKey(o.created_at) === day.key);
    return {
      date: day.key,
      label: day.label,
      orders: dayOrders.length,
      revenueCents: dayOrders
        .filter((o) => !['cancelled', 'rejected'].includes(o.status) && o.payment_status === 'paid')
        .reduce((sum, o) => sum + o.total_cents, 0),
    };
  });

  const todayStatuses = todayOrders.reduce<Record<string, number>>((acc, order) => {
    acc[order.status] = (acc[order.status] ?? 0) + 1;
    return acc;
  }, {});

  const popular = all<{ name: string; quantity: number; revenueCents: number }>(
    `SELECT oi.name, SUM(oi.quantity) as quantity, SUM(oi.quantity * oi.unit_price_cents) as revenueCents
     FROM order_items oi JOIN orders o ON o.id = oi.order_id
     WHERE o.shop_id = ? AND o.created_at >= ? AND o.status NOT IN ('cancelled','rejected')
     GROUP BY oi.name ORDER BY quantity DESC LIMIT 6`,
    shopId,
    new Date(Date.now() - 14 * 86400_000).toISOString(),
  );

  const totalOrders =
    one<{ count: number }>('SELECT COUNT(*) as count FROM orders WHERE shop_id = ?', shopId)?.count ?? 0;

  return {
    today: {
      orders: todayOrders.length,
      revenueCents: revenueToday,
      pending: todayStatuses.pending ?? 0,
      preparing: (todayStatuses.accepted ?? 0) + (todayStatuses.preparing ?? 0),
      ready: todayStatuses.ready ?? 0,
      completed: todayOrders.filter((o) => o.status === 'collected').length,
      rejected: (todayStatuses.rejected ?? 0) + (todayStatuses.cancelled ?? 0),
    },
    allTime: { orders: totalOrders },
    avgPrepMinutes: avgPrep,
    week,
    statuses: Object.entries(todayStatuses).map(([status, count]) => ({ status, count })),
    popular,
    generatedAt: new Date().toISOString(),
  };
}

export function getAdminStats(collegeId: string) {
  const totalStudents =
    one<{ count: number }>("SELECT COUNT(*) as count FROM profiles WHERE role = 'student' AND college_id = ?", collegeId)
      ?.count ?? 0;
  const totalMerchants =
    one<{ count: number }>("SELECT COUNT(*) as count FROM profiles WHERE role = 'merchant' AND college_id = ?", collegeId)
      ?.count ?? 0;
  const totalShops =
    one<{ count: number }>('SELECT COUNT(*) as count FROM shops WHERE college_id = ?', collegeId)?.count ?? 0;
  const orders = one<{
    orders: number;
    active: number;
    completed: number;
    cancelled: number;
    revenue: number;
  }>(
    `SELECT COUNT(*) as orders,
      SUM(CASE WHEN status IN ('pending','accepted','preparing','ready') THEN 1 ELSE 0 END) as active,
      SUM(CASE WHEN status = 'collected' THEN 1 ELSE 0 END) as completed,
      SUM(CASE WHEN status IN ('cancelled','rejected') THEN 1 ELSE 0 END) as cancelled,
      SUM(CASE WHEN payment_status = 'paid' AND status NOT IN ('cancelled','rejected') THEN total_cents ELSE 0 END) as revenue
     FROM orders WHERE college_id = ?`,
    collegeId,
  );

  const recentRows = all<{
    created_at: string;
    total_cents: number;
    status: string;
    payment_status: string;
  }>(
    `SELECT created_at, total_cents, status, payment_status FROM orders
     WHERE college_id = ? AND created_at >= ?`,
    collegeId,
    new Date(Date.now() - 8 * 86400_000).toISOString(),
  );

  const days = lastSevenDays();
  const trends = days.map((day) => {
    const dayOrders = recentRows.filter((o) => localDateKey(o.created_at) === day.key);
    return {
      date: day.key,
      label: day.label,
      orders: dayOrders.length,
      revenueCents: dayOrders
        .filter((o) => !['cancelled', 'rejected'].includes(o.status) && o.payment_status === 'paid')
        .reduce((sum, o) => sum + o.total_cents, 0),
    };
  });

  const shops = all<{
    id: string;
    name: string;
    type: string;
    icon: string;
    is_open: number;
    orders: number;
    active: number;
    revenue: number;
    avg_prep: number | null;
  }>(
    `SELECT s.id, s.name, s.type, s.icon, s.is_open,
       COUNT(o.id) as orders,
       SUM(CASE WHEN o.status IN ('pending','accepted','preparing','ready') THEN 1 ELSE 0 END) as active,
       SUM(CASE WHEN o.payment_status = 'paid' AND o.status NOT IN ('cancelled','rejected') THEN o.total_cents ELSE 0 END) as revenue,
       AVG(CASE WHEN o.accepted_at IS NOT NULL AND o.ready_at IS NOT NULL
         THEN (julianday(o.ready_at) - julianday(o.accepted_at)) * 24 * 60 END) as avg_prep
     FROM shops s LEFT JOIN orders o ON o.shop_id = s.id
     WHERE s.college_id = ?
     GROUP BY s.id ORDER BY orders DESC`,
    collegeId,
  );

  const statusBreakdown = all<{ status: string; count: number }>(
    'SELECT status, COUNT(*) as count FROM orders WHERE college_id = ? GROUP BY status',
    collegeId,
  );

  const recentOrders = all<Record<string, unknown>>(
    `SELECT o.id, o.order_no AS orderNo, o.type, o.status, o.total_cents AS totalCents,
            o.created_at AS createdAt, s.name AS shopName, s.icon AS shopIcon, p.name AS studentName
     FROM orders o JOIN shops s ON s.id = o.shop_id JOIN profiles p ON p.id = o.student_id
     WHERE o.college_id = ? ORDER BY o.created_at DESC LIMIT 8`,
    collegeId,
  );

  const complaints =
    one<{ total: number; open: number }>(
      `SELECT COUNT(*) as total,
        SUM(CASE WHEN status != 'resolved' THEN 1 ELSE 0 END) as open
       FROM complaints WHERE college_id = ?`,
      collegeId,
    ) ?? { total: 0, open: 0 };

  return {
    totals: {
      students: totalStudents,
      merchants: totalMerchants,
      shops: totalShops,
      orders: orders?.orders ?? 0,
      activeOrders: orders?.active ?? 0,
      completedOrders: orders?.completed ?? 0,
      cancelledOrders: orders?.cancelled ?? 0,
      revenueCents: orders?.revenue ?? 0,
    },
    trends,
    shops: shops.map((s) => ({
      id: s.id,
      name: s.name,
      type: s.type,
      icon: s.icon,
      isOpen: s.is_open === 1,
      orders: s.orders,
      activeOrders: s.active ?? 0,
      revenueCents: s.revenue ?? 0,
      avgPrepMinutes: s.avg_prep ? Math.round(s.avg_prep) : null,
    })),
    statusBreakdown,
    recentOrders,
    complaints,
    generatedAt: new Date().toISOString(),
  };
}

const HOURS = [8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20];

export function getRushForecast(shopId: string) {
  const since = new Date(Date.now() - 14 * 86400_000).toISOString();
  const rows = all<{ created_at: string }>(
    `SELECT created_at FROM orders WHERE shop_id = ? AND created_at >= ? AND status NOT IN ('cancelled','rejected')`,
    shopId,
    since,
  );
  const sampleSize = rows.length;
  const byHour = new Map<string, number>();
  const byWeekdayHour = new Map<string, number>();

  for (const row of rows) {
    const d = new Date(row.created_at);
    const hour = d.getHours();
    byHour.set(String(hour), (byHour.get(String(hour)) ?? 0) + 1);
    byWeekdayHour.set(`${d.getDay()}-${hour}`, (byWeekdayHour.get(`${d.getDay()}-${hour}`) ?? 0) + 1);
  }

  const now = new Date();
  const forecast = [];
  for (let i = 0; i < 6; i++) {
    const d = new Date(now.getTime() + i * 3600_000);
    const avg = (byWeekdayHour.get(`${d.getDay()}-${d.getHours()}`) ?? 0) / 2;
    forecast.push({
      hour: d.getHours(),
      label: d.toLocaleTimeString('en-US', { hour: 'numeric' }),
      predictedOrders: Math.round(avg * 10) / 10,
    });
  }

  return {
    hasEnoughData: sampleSize >= 8,
    confidence: sampleSize >= 40 ? 'medium' : sampleSize >= 8 ? 'low' : 'insufficient',
    sampleSize,
    hourly: HOURS.map((hour) => ({ hour, label: `${hour}:00`, orders: byHour.get(String(hour)) ?? 0 })),
    forecast,
    methodology:
      'Heuristic weekday/hour historical average over the last 14 days. Not a trained machine-learning model.',
    generatedAt: new Date().toISOString(),
  };
}

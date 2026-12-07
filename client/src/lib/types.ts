export type Role = 'student' | 'merchant' | 'admin';

export interface College {
  id: string;
  name: string;
  shortName: string;
  city?: string | null;
}

export interface User {
  id: string;
  role: Role;
  name: string;
  email: string;
  phone?: string | null;
  status: string;
  collegeId: string | null;
  college: College | null;
  shop?: { id: string; name: string; slug: string; type: string; icon: string } | null;
}

export interface Queue {
  shopId: string;
  status: 'available' | 'moderate' | 'busy' | 'closed';
  loadPct: number;
  pendingOrders: number;
  activeOrders: number;
  todayOrders: number;
  etaMinutes: number;
  capacityPerSlot: number;
  slotMinutes: number;
  nextSlots: Slot[];
}

export interface Slot {
  id: string;
  date: string;
  startsAt: string;
  endsAt: string;
  capacity: number;
  booked: number;
  remaining: number;
  isFull: boolean;
}

export interface Shop {
  id: string;
  name: string;
  slug: string;
  type: 'canteen' | 'printing';
  description: string;
  icon: string;
  imageUrl?: string | null;
  isOpen: boolean;
  opensAt: string;
  closesAt: string;
  prepTimeMinutes: number;
  slotDurationMinutes: number;
  capacityPerSlot: number;
  productCount?: number;
  queue: Queue | null;
}

export interface Category {
  id: string;
  name: string;
  sortOrder: number;
}

export interface Product {
  id: string;
  categoryId: string | null;
  name: string;
  description: string;
  priceCents: number;
  icon: string;
  imageUrl: string | null;
  isAvailable: boolean;
  stock: number | null;
  kind: 'food' | 'stationery' | 'service';
}

export interface PrintConfig {
  bwA4Cents: number;
  colorA4Cents: number;
  bwA3Cents: number;
  colorA3Cents: number;
  duplexDiscountPct: number;
  bindingCents: number;
  maxFileMb: number;
}

export interface ProductCategory {
  id: string;
  name: string;
  sortOrder: number;
}

export interface ShopDetail {
  shop: Shop;
  categories: Category[];
  products: Product[];
  slots: Slot[];
  printConfig: PrintConfig | null;
  schedule: { id: string; startTime: string; endTime: string; label: string }[];
  members: { id: string; name: string }[];
  rush: RushForecast;
}

export interface RushForecast {
  hasEnoughData: boolean;
  confidence: 'insufficient' | 'low' | 'medium';
  sampleSize: number;
  hourly: { hour: number; label: string; orders: number }[];
  forecast: { hour: number; label: string; predictedOrders: number }[];
  methodology: string;
  generatedAt: string;
}

export interface OrderSummary {
  id: string;
  orderNo: string;
  type: 'canteen' | 'printing';
  status: OrderStatus;
  subtotalCents: number;
  totalCents: number;
  paymentMethod: 'upi' | 'card' | 'cash';
  paymentStatus: 'pending' | 'paid' | 'failed' | 'refunded';
  notes: string | null;
  estimatedReadyAt: string | null;
  createdAt: string;
  updatedAt: string;
  acceptedAt: string | null;
  readyAt: string | null;
  collectedAt: string | null;
  shopId: string;
  shopName: string;
  shopSlug: string;
  shopIcon: string;
  shopType: 'canteen' | 'printing';
  studentName: string;
  studentEmail: string;
  pickupStartsAt: string | null;
  pickupEndsAt: string | null;
  itemCount: number;
  itemSummary: string | null;
  qrToken: string | null;
  qrStatus: 'active' | 'used' | 'expired' | null;
  groupOrderId: string | null;
}

export type OrderStatus = 'pending' | 'accepted' | 'preparing' | 'ready' | 'collected' | 'cancelled' | 'rejected';

export interface OrderDetail extends Omit<OrderSummary, 'shopId' | 'shopName' | 'shopSlug' | 'shopIcon' | 'shopType' | 'studentName' | 'studentEmail' | 'pickupStartsAt' | 'pickupEndsAt' | 'itemSummary'> {
  shop: Shop;
  student: { id: string; name: string; email: string };
  items: {
    id: string;
    productId: string | null;
    name: string;
    unitPriceCents: number;
    quantity: number;
    icon: string | null;
    imageUrl: string | null;
  }[];
  pickupSlot: { id: string; startsAt: string; endsAt: string; date: string } | null;
  qr: { token: string; status: string; expiresAt: string; usedAt: string | null } | null;
  printJob: {
    id: string;
    fileName: string;
    mimeType: string;
    sizeBytes: number;
    pages: number;
    pageRange: string;
    copies: number;
    paperSize: string;
    colorMode: string;
    sided: string;
    binding: number;
    printCostCents: number;
    fileAvailable: boolean;
  } | null;
  events: { id: string; status: string; note: string | null; createdAt: string }[];
  payment: { amountCents: number; method: string; status: string; reference: string; createdAt: string } | null;
  groupOrderId: string | null;
}

export interface NotificationItem {
  id: string;
  title: string;
  body: string;
  kind: string;
  isRead: boolean;
  createdAt: string;
  orderId: string | null;
  shopId?: string | null;
  shopName?: string | null;
}

export interface MerchantShop extends Shop {
  collegeId: string;
}

export interface ShopBreak {
  id: string;
  startsAt: string;
  endsAt: string;
  reason: string;
  createdAt: string;
}

export interface MerchantStats {
  today: {
    orders: number;
    revenueCents: number;
    pending: number;
    preparing: number;
    ready: number;
    completed: number;
    rejected: number;
  };
  allTime: { orders: number };
  avgPrepMinutes: number | null;
  week: { date: string; label: string; orders: number; revenueCents: number }[];
  statuses: { status: string; count: number }[];
  popular: { name: string; quantity: number; revenueCents: number }[];
  generatedAt: string;
}

export interface AdminStats {
  totals: {
    students: number;
    merchants: number;
    shops: number;
    orders: number;
    activeOrders: number;
    completedOrders: number;
    cancelledOrders: number;
    revenueCents: number;
  };
  trends: { date: string; label: string; orders: number; revenueCents: number }[];
  shops: {
    id: string;
    name: string;
    type: string;
    icon: string;
    isOpen: boolean;
    orders: number;
    activeOrders: number;
    revenueCents: number;
    avgPrepMinutes: number | null;
  }[];
  statusBreakdown: { status: string; count: number }[];
  recentOrders: {
    id: string;
    orderNo: string;
    type: 'canteen' | 'printing';
    status: OrderStatus;
    totalCents: number;
    createdAt: string;
    shopName: string;
    shopIcon: string;
    studentName: string;
  }[];
  complaints: { total: number; open: number };
  generatedAt: string;
}

export interface Complaint {
  id: string;
  subject: string;
  message: string;
  status: 'open' | 'in_review' | 'resolved';
  response: string | null;
  createdAt: string;
  resolvedAt: string | null;
  shopName?: string | null;
  studentName?: string;
  studentEmail?: string;
  shopId?: string | null;
}

export interface AdminUser {
  id: string;
  name: string;
  email: string;
  role: Role;
  status: string;
  phone: string | null;
  createdAt: string;
  orderCount: number;
  complaintCount: number;
}

export interface AdminMerchant {
  id: string;
  name: string;
  email: string;
  phone: string | null;
  status: string;
  createdAt: string;
  shopId: string | null;
  shopName: string | null;
  shopType: 'canteen' | 'printing' | null;
  shopIcon: string | null;
  shopIsOpen: boolean | null;
  shopSlug: string | null;
  orderCount: number;
  revenueCents: number;
}

export interface AdminShop {
  id: string;
  name: string;
  slug: string;
  type: 'canteen' | 'printing';
  description: string;
  icon: string;
  isOpen: boolean;
  opensAt: string;
  closesAt: string;
  prepTimeMinutes: number;
  slotDurationMinutes: number;
  capacityPerSlot: number;
  productCount: number;
  orderCount: number;
  activeOrders: number;
  owners: string | null;
  queue: Queue | null;
}

export interface UploadAnalysis {
  id: string;
  fileName: string;
  sizeBytes: number;
  pages: number;
  pageCountReliable: boolean;
  kind: 'pdf' | 'docx';
  maxFileMb: number;
}

export interface PrintPricing {
  selectedPages: number;
  copies: number;
  perPageCents: number;
  printSubtotalCents: number;
  duplexDiscountCents: number;
  bindingCents: number;
  totalCents: number;
  singleSidedTotalCents: number;
  duplexSavingsCents: number;
  colorAlternativeCents: number;
  colorSavingsCents: number;
  normalizedRange: string;
}

export interface GroupOrder {
  id: string;
  code: string;
  status: 'open' | 'locked' | 'ordered' | 'cancelled';
  shop: { id: string; name: string; slug: string; icon: string; type: string; is_open: number };
  host: { id: string; name: string };
  members: { id: string; name: string; joinedAt: string }[];
  items: {
    id: string;
    productId: string;
    name: string;
    quantity: number;
    priceCents: number;
    icon: string;
    imageUrl: string | null;
    isAvailable: boolean;
    addedBy: string;
    addedByName: string;
    lineTotalCents: number;
  }[];
  subtotalCents: number;
  order: OrderSummary | null;
  isHost: boolean;
  createdAt: string;
}

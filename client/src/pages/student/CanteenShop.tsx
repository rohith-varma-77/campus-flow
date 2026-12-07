import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ArrowLeft,
  ArrowRight,
  BadgeCheck,
  Banknote,
  Check,
  ChevronDown,
  Clock3,
  CreditCard,
  Minus,
  Plus,
  Search,
  ShoppingBag,
  Smartphone,
  Store,
  Timer,
  Users,
  UtensilsCrossed,
  X,
} from 'lucide-react';
import { api, ApiError } from '../../lib/api';
import type { Product, ShopDetail, Slot } from '../../lib/types';
import { formatSlot, formatTime, money, queueMeta } from '../../lib/format';
import { errorMessage } from '../../lib/errors';
import { findScheduleConflict } from '../../lib/schedule';
import { ShopIcon, ProductIcon } from '../../components/ShopIcon';
import { SlotPicker, SlotConflictAlert } from '../../components/SlotPicker';
import { useToast } from '../../context/ToastContext';
import {
  Alert,
  Badge,
  Button,
  Card,
  EmptyState,
  PageSkeleton,
  ProgressBar,
  QueueBadge,
  SearchField,
  SectionHeader,
  Toggle,
  cn,
} from '../../components/ui';

type PaymentMethod = 'upi' | 'card' | 'cash';

interface CreatedOrder {
  orderId: string;
  orderNo: string;
  pickupToken: string;
  estimatedReadyAt: string;
  totalCents: number;
}

const PAYMENT_OPTIONS: { value: PaymentMethod; label: string; hint: string; icon: typeof Smartphone }[] = [
  { value: 'upi', label: 'UPI', hint: 'Simulated instant payment', icon: Smartphone },
  { value: 'card', label: 'Card', hint: 'Demo card gateway', icon: CreditCard },
  { value: 'cash', label: 'Pay at counter', hint: 'Collected on pickup', icon: Banknote },
];

export function CanteenShop() {
  const { slug = '' } = useParams();
  const navigate = useNavigate();
  const toast = useToast();
  const queryClient = useQueryClient();

  const [cart, setCart] = useState<Record<string, number>>({});
  const [selectedSlot, setSelectedSlot] = useState<Slot | null>(null);
  const [payment, setPayment] = useState<PaymentMethod>('upi');
  const [notes, setNotes] = useState('');
  const [simulateFailure, setSimulateFailure] = useState(false);
  const [suggestedSlots, setSuggestedSlots] = useState<Slot[]>([]);
  const [category, setCategory] = useState('all');
  const [search, setSearch] = useState('');
  const [showMobileCart, setShowMobileCart] = useState(false);

  const query = useQuery({
    queryKey: ['shop', slug],
    queryFn: () => api.get<ShopDetail>(`/shops/${slug}`),
    refetchInterval: 45_000,
    enabled: Boolean(slug),
  });

  const detail = query.data;
  const shop = detail?.shop;

  useEffect(() => {
    const slots = detail?.slots ?? [];
    if (!slots.length) return;
    setSelectedSlot((current) => {
      const fresh = current ? slots.find((slot) => slot.id === current.id) : undefined;
      if (fresh && fresh.remaining > 0) return fresh;
      return slots.find((slot) => slot.remaining > 0) ?? null;
    });
  }, [detail]);

  const startGroup = useMutation({
    mutationFn: () => api.post<{ group: { code: string } }>('/groups', { shopId: shop?.id }),
    onSuccess: (data) => {
      queryClient.invalidateQueries({ queryKey: ['my-groups'] });
      navigate(`/app/group/${data.group.code}`);
    },
    onError: (error) => toast.error('Could not start group order', errorMessage(error)),
  });

  const placeOrder = useMutation({
    mutationFn: (body: Record<string, unknown>) => api.post<{ order: CreatedOrder }>('/orders', body),
    onSuccess: (data) => {
      toast.success('Order placed', `${data.order.orderNo} is with the kitchen. Your QR pass is ready when it is.`);
      queryClient.invalidateQueries({ queryKey: ['student-overview'] });
      queryClient.invalidateQueries({ queryKey: ['student-orders'] });
      queryClient.invalidateQueries({ queryKey: ['shop', slug] });
      navigate(`/app/orders/${data.order.orderId}`);
    },
    onError: (error) => {
      if (error instanceof ApiError && error.code === 'SLOT_FULL') {
        const alternatives = (error.data.suggestedSlots as Slot[] | undefined) ?? [];
        setSuggestedSlots(alternatives);
        setSelectedSlot(null);
        queryClient.invalidateQueries({ queryKey: ['shop', slug] });
        toast.error('Slot just filled up', 'Pick one of the alternative pickup windows to continue.');
        return;
      }
      toast.error('Could not place order', errorMessage(error));
    },
  });

  const products = detail?.products ?? [];
  const categories = detail?.categories ?? [];
  const lines = useMemo(
    () =>
      products
        .filter((product) => (cart[product.id] ?? 0) > 0)
        .map((product) => ({ product, quantity: cart[product.id] })),
    [products, cart],
  );
  const subtotal = lines.reduce((sum, line) => sum + line.product.priceCents * line.quantity, 0);
  const itemCount = lines.reduce((sum, line) => sum + line.quantity, 0);
  const conflict = selectedSlot
    ? findScheduleConflict(selectedSlot.startsAt, selectedSlot.date, detail?.schedule ?? [])
    : null;

  const visibleProducts = products.filter((product) => {
    if (category !== 'all' && product.categoryId !== category) return false;
    if (search && !`${product.name} ${product.description}`.toLowerCase().includes(search.toLowerCase())) return false;
    return true;
  });

  function changeQuantity(product: Product, delta: number) {
    setCart((current) => {
      const next = { ...current };
      const value = Math.max(0, (next[product.id] ?? 0) + delta);
      const ceiling = product.stock === null ? 20 : Math.min(20, product.stock);
      if (value === 0) delete next[product.id];
      else next[product.id] = Math.min(ceiling, value);
      return next;
    });
  }

  function submitOrder() {
    if (!shop || !selectedSlot || !lines.length) return;
    placeOrder.mutate({
      shopId: shop.id,
      slotId: selectedSlot.id,
      items: lines.map((line) => ({ productId: line.product.id, quantity: line.quantity })),
      paymentMethod: payment,
      notes: notes.trim() || undefined,
      simulatePaymentFailure: simulateFailure || undefined,
    });
  }

  if (query.isLoading) return <PageSkeleton />;
  if (query.error || !detail || !shop) {
    return (
      <div className="space-y-4">
        <Link to="/app/explore" className="inline-flex items-center gap-1 text-[12px] font-semibold text-slate-500 hover:text-navy-900">
          <ArrowLeft className="h-3.5 w-3.5" /> Back to explore
        </Link>
        <Alert tone="red" title="This shop is unavailable">{errorMessage(query.error)}</Alert>
      </div>
    );
  }

  const queue = shop.queue;
  const meta = queueMeta(queue?.status);
  const acceptingOrders = shop.isOpen && queue?.status !== 'closed';

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center gap-2 text-[12px] font-medium text-slate-400">
        <Link to="/app/explore" className="inline-flex items-center gap-1 hover:text-navy-900">
          <ArrowLeft className="h-3.5 w-3.5" /> Explore campus
        </Link>
        <span>/</span>
        <span className="text-slate-600">{shop.name}</span>
      </div>

      <Card className="overflow-hidden">
        <div className="flex flex-col gap-5 p-5 sm:p-6 lg:flex-row lg:items-center">
          <div className="flex items-start gap-4">
            <span className="flex h-16 w-16 shrink-0 items-center justify-center rounded-2xl border border-brand-100 bg-brand-50 text-brand-700">
              <ShopIcon name={shop.icon} type="canteen" className="h-7 w-7" />
            </span>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-2xl font-bold tracking-tight text-navy-900">{shop.name}</h1>
                <QueueBadge status={queue?.status} />
                {shop.isOpen && queue?.status !== 'closed' ? <Badge tone="green" dot>Open</Badge> : null}
              </div>
              <p className="mt-1 max-w-xl text-[13px] leading-relaxed text-slate-500">{shop.description}</p>
              <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] font-medium text-slate-400">
                <span className="inline-flex items-center gap-1"><Clock3 className="h-3.5 w-3.5" /> {shop.opensAt} – {shop.closesAt}</span>
                <span className="inline-flex items-center gap-1"><Timer className="h-3.5 w-3.5" /> {shop.prepTimeMinutes} min prep</span>
                <span className="inline-flex items-center gap-1"><BadgeCheck className="h-3.5 w-3.5" /> Capacity enforced in database</span>
              </div>
            </div>
          </div>
          <div className="grid flex-1 grid-cols-3 gap-2 lg:max-w-[360px]">
            <div className="rounded-xl bg-slate-50 px-3 py-2.5">
              <p className="text-[9px] font-bold uppercase tracking-wide text-slate-400">Queue</p>
              <p className="mt-1 text-[13px] font-bold text-navy-900">{queue?.loadPct ?? 0}%</p>
              <ProgressBar value={queue?.loadPct ?? 0} tone={meta.tone} className="mt-1.5" />
            </div>
            <div className="rounded-xl bg-slate-50 px-3 py-2.5">
              <p className="text-[9px] font-bold uppercase tracking-wide text-slate-400">ETA</p>
              <p className="mt-1 text-[13px] font-bold text-navy-900">{queue?.etaMinutes ?? shop.prepTimeMinutes} min</p>
              <p className="mt-0.5 text-[9px] text-slate-400">{queue?.pendingOrders ?? 0} in prep</p>
            </div>
            <div className="rounded-xl bg-slate-50 px-3 py-2.5">
              <p className="text-[9px] font-bold uppercase tracking-wide text-slate-400">Next slot</p>
              <p className="mt-1 text-[13px] font-bold text-navy-900">{queue?.nextSlots?.[0] ? formatTime(queue.nextSlots[0].startsAt) : '—'}</p>
              <p className="mt-0.5 text-[9px] text-slate-400">{queue?.nextSlots?.[0]?.remaining ?? 0} seats left</p>
            </div>
          </div>
          <Button
            variant="secondary"
            className="shrink-0"
            leftIcon={<Users className="h-4 w-4" />}
            loading={startGroup.isPending}
            onClick={() => startGroup.mutate()}
          >
            Start group order
          </Button>
        </div>
        {queue && queue.loadPct >= 75 ? (
          <div className="flex flex-wrap items-center gap-2 border-t border-amber-100 bg-amber-50/70 px-5 py-3 text-[11.5px] text-amber-800">
            <Timer className="h-3.5 w-3.5" />
            This counter is busy right now. Booking a later slot is usually faster than walking in.
            {queue.nextSlots[2] ? <span className="font-semibold">Try {formatTime(queue.nextSlots[2].startsAt)}.</span> : null}
          </div>
        ) : null}
      </Card>

      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_370px]">
        <div className="space-y-5">
          <Card className="p-4 sm:p-5">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <p className="text-[11px] font-bold uppercase tracking-[0.16em] text-brand-600">Menu</p>
                <h2 className="mt-1 text-lg font-bold tracking-tight text-navy-900">Build your order</h2>
              </div>
              <SearchField value={search} onChange={setSearch} placeholder="Search the menu…" className="sm:max-w-[240px]" />
            </div>
            <div className="no-scrollbar mt-4 flex gap-1.5 overflow-x-auto pb-1">
              <button
                type="button"
                onClick={() => setCategory('all')}
                className={cn(
                  'shrink-0 rounded-full border px-3 py-1.5 text-[11px] font-semibold transition',
                  category === 'all' ? 'border-navy-900 bg-navy-900 text-white' : 'border-slate-200 bg-white text-slate-500 hover:border-slate-300',
                )}
              >
                All items
              </button>
              {categories.map((entry) => (
                <button
                  key={entry.id}
                  type="button"
                  onClick={() => setCategory(entry.id)}
                  className={cn(
                    'shrink-0 rounded-full border px-3 py-1.5 text-[11px] font-semibold transition',
                    category === entry.id ? 'border-navy-900 bg-navy-900 text-white' : 'border-slate-200 bg-white text-slate-500 hover:border-slate-300',
                  )}
                >
                  {entry.name}
                </button>
              ))}
            </div>
          </Card>

          {visibleProducts.length ? (
            categories
              .filter((entry) => category === 'all' || category === entry.id)
              .map((entry) => {
                const items = visibleProducts.filter((product) => product.categoryId === entry.id);
                if (!items.length) return null;
                return (
                  <section key={entry.id}>
                    <SectionHeader title={entry.name} description={`${items.length} item${items.length === 1 ? '' : 's'}`} />
                    <div className="grid gap-3 sm:grid-cols-2">
                      {items.map((product) => (
                        <ProductCard
                          key={product.id}
                          product={product}
                          quantity={cart[product.id] ?? 0}
                          onAdd={() => changeQuantity(product, 1)}
                          onRemove={() => changeQuantity(product, -1)}
                        />
                      ))}
                    </div>
                  </section>
                );
              })
          ) : (
            <Card>
              <EmptyState icon={Search} title="No matching items" description="Try a different search or category." />
            </Card>
          )}

          {visibleProducts.length && categories.some((entry) => !visibleProducts.some((p) => p.categoryId === entry.id)) ? null : null}

          <Card className="flex items-start gap-3 bg-navy-950 p-5 text-white">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-white/10 text-cyan-300">
              <UtensilsCrossed className="h-4 w-4" />
            </span>
            <div>
              <p className="text-[12.5px] font-bold">How pickup works here</p>
              <p className="mt-1 text-[11.5px] leading-relaxed text-slate-400">
                Choose a 15-minute window, pay in the simulated gateway, and show your QR pass at the counter. The kitchen starts
                preparing before you arrive.
              </p>
            </div>
          </Card>
        </div>

        {/* Cart */}
        <div className="lg:sticky lg:top-24">
          <Card className="overflow-hidden">
            <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4">
              <div className="flex items-center gap-2">
                <ShoppingBag className="h-4 w-4 text-brand-500" />
                <p className="text-[13px] font-bold text-navy-900">Your order</p>
              </div>
              <Badge tone={itemCount ? 'blue' : 'slate'}>{itemCount} item{itemCount === 1 ? '' : 's'}</Badge>
            </div>

            {lines.length ? (
              <div className="divide-y divide-slate-50">
                {lines.map(({ product, quantity }) => (
                  <div key={product.id} className="flex items-center gap-3 px-5 py-3">
                    <ProductIcon icon={product.icon} className="h-9 w-9 text-lg" />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-[12.5px] font-semibold text-navy-900">{product.name}</p>
                      <p className="text-[10.5px] text-slate-400">{money(product.priceCents)} each</p>
                    </div>
                    <div className="flex items-center gap-1 rounded-lg border border-slate-200 px-1 py-0.5">
                      <button type="button" onClick={() => changeQuantity(product, -1)} className="rounded p-1 text-slate-500 hover:bg-slate-100" aria-label={`Remove one ${product.name}`}>
                        <Minus className="h-3 w-3" />
                      </button>
                      <span className="w-5 text-center text-[11px] font-bold text-navy-900">{quantity}</span>
                      <button type="button" onClick={() => changeQuantity(product, 1)} className="rounded p-1 text-slate-500 hover:bg-slate-100" aria-label={`Add one ${product.name}`}>
                        <Plus className="h-3 w-3" />
                      </button>
                    </div>
                    <p className="w-14 text-right text-[12px] font-bold text-navy-900">{money(product.priceCents * quantity)}</p>
                  </div>
                ))}
              </div>
            ) : (
              <EmptyState
                compact
                icon={ShoppingBag}
                title="Your cart is empty"
                description="Add something from the menu to reserve a pickup slot."
              />
            )}

            <div className="space-y-4 border-t border-slate-100 px-5 py-4">
              <div>
                <div className="mb-2 flex items-center justify-between">
                  <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-slate-400">Pickup window</p>
                  {selectedSlot ? <span className="text-[10px] font-semibold text-brand-600">{formatSlot(selectedSlot.startsAt)}</span> : null}
                </div>
                {suggestedSlots.length ? (
                  <Alert tone="amber" title="That slot filled while you were checking out" className="mb-3">
                    <div className="flex flex-wrap gap-1.5">
                      {suggestedSlots.map((slot) => (
                        <button
                          key={slot.id}
                          type="button"
                          onClick={() => {
                            setSelectedSlot(slot);
                            setSuggestedSlots([]);
                          }}
                          className="rounded-lg border border-amber-200 bg-white px-2 py-1 text-[10.5px] font-semibold text-amber-800 hover:bg-amber-50"
                        >
                          {formatTime(slot.startsAt)} · {slot.remaining} left
                        </button>
                      ))}
                    </div>
                  </Alert>
                ) : null}
                <SlotPicker
                  slots={detail.slots}
                  value={selectedSlot?.id ?? null}
                  onChange={(slot) => {
                    setSelectedSlot(slot);
                    setSuggestedSlots([]);
                  }}
                  schedule={detail.schedule}
                  limitPerDay={10}
                />
                <div className="mt-2.5"><SlotConflictAlert conflict={conflict} /></div>
              </div>

              <div>
                <p className="mb-2 text-[11px] font-bold uppercase tracking-[0.14em] text-slate-400">Payment</p>
                <div className="space-y-1.5">
                  {PAYMENT_OPTIONS.map((option) => (
                    <label
                      key={option.value}
                      className={cn(
                        'flex cursor-pointer items-center gap-2.5 rounded-xl border px-3 py-2 transition',
                        payment === option.value ? 'border-brand-300 bg-brand-50/50' : 'border-slate-200 hover:border-slate-300',
                      )}
                    >
                      <input
                        type="radio"
                        name="payment"
                        value={option.value}
                        checked={payment === option.value}
                        onChange={() => setPayment(option.value)}
                        className="h-3.5 w-3.5 accent-brand-600"
                      />
                      <option.icon className="h-4 w-4 text-slate-500" />
                      <span className="min-w-0 flex-1">
                        <span className="block text-[11.5px] font-semibold text-navy-900">{option.label}</span>
                        <span className="block text-[9.5px] text-slate-400">{option.hint}</span>
                      </span>
                      {payment === option.value ? <Check className="h-3.5 w-3.5 text-brand-600" /> : null}
                    </label>
                  ))}
                </div>
              </div>

              <div>
                <label htmlFor="order-notes" className="mb-1.5 block text-[11px] font-bold uppercase tracking-[0.14em] text-slate-400">Order note (optional)</label>
                <textarea
                  id="order-notes"
                  value={notes}
                  onChange={(event) => setNotes(event.target.value)}
                  maxLength={400}
                  rows={2}
                  placeholder="Less spicy, no cutlery, etc."
                  className="w-full resize-none rounded-xl border border-slate-200 bg-white px-3 py-2 text-[12px] text-navy-900 placeholder:text-slate-400 focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-500/20"
                />
              </div>

              <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3">
                <Toggle
                  checked={simulateFailure}
                  onChange={setSimulateFailure}
                  label="Simulate a declined payment"
                  description="Demonstrates the failure path without creating an order."
                />
              </div>

              <div className="space-y-1.5 border-t border-slate-100 pt-3 text-[12px]">
                <div className="flex justify-between text-slate-500"><span>Subtotal</span><span>{money(subtotal)}</span></div>
                <div className="flex justify-between text-slate-500"><span>Taxes & fees</span><span className="text-emerald-600">Included</span></div>
                <div className="flex justify-between pt-1 text-[15px] font-bold text-navy-900"><span>Total</span><span>{money(subtotal)}</span></div>
              </div>

              <Button
                className="w-full"
                size="lg"
                loading={placeOrder.isPending}
                disabled={!lines.length || !selectedSlot || !acceptingOrders}
                leftIcon={<ShoppingBag className="h-4 w-4" />}
                onClick={submitOrder}
              >
                {acceptingOrders ? `Place order · ${money(subtotal)}` : 'Shop is closed'}
              </Button>
              {!selectedSlot ? <p className="text-center text-[10.5px] text-amber-600">Select a pickup window to continue.</p> : null}
              <p className="text-center text-[9.5px] leading-relaxed text-slate-400">
                Simulated payment only. Capacity is reserved atomically, so you never arrive to a full counter.
              </p>
            </div>
          </Card>

          <button
            type="button"
            onClick={() => setShowMobileCart(true)}
            className="fixed inset-x-4 bottom-20 z-30 flex items-center justify-between rounded-2xl bg-navy-900 px-4 py-3 text-white shadow-float lg:hidden"
          >
            <span className="flex items-center gap-2 text-[12px] font-semibold"><ShoppingBag className="h-4 w-4" /> {itemCount} item{itemCount === 1 ? '' : 's'}</span>
            <span className="text-[13px] font-bold">{money(subtotal)}</span>
          </button>
        </div>
      </div>

      {showMobileCart ? (
        <div className="fixed inset-0 z-[80] lg:hidden" role="dialog" aria-modal="true">
          <div className="absolute inset-0 bg-navy-950/50 backdrop-blur-sm" onClick={() => setShowMobileCart(false)} />
          <div className="absolute inset-x-0 bottom-0 max-h-[85vh] overflow-y-auto rounded-t-3xl bg-white p-5">
            <div className="mb-3 flex items-center justify-between">
              <p className="text-sm font-bold text-navy-900">Your order · {itemCount} items</p>
              <button type="button" onClick={() => setShowMobileCart(false)} className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100" aria-label="Close cart">
                <X className="h-4 w-4" />
              </button>
            </div>
            {lines.map(({ product, quantity }) => (
              <div key={product.id} className="flex items-center gap-3 border-b border-slate-50 py-2.5">
                <ProductIcon icon={product.icon} className="h-8 w-8 text-base" />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[12px] font-semibold text-navy-900">{product.name}</p>
                  <p className="text-[10px] text-slate-400">{money(product.priceCents)} × {quantity}</p>
                </div>
                <Button size="sm" variant="secondary" onClick={() => setShowMobileCart(false)}>Review</Button>
              </div>
            ))}
            {!lines.length ? <p className="py-6 text-center text-[12px] text-slate-400">Your cart is empty.</p> : null}
            <Button className="mt-4 w-full" onClick={() => setShowMobileCart(false)}>Continue to checkout</Button>
          </div>
        </div>
      ) : null}
    </div>
  );
}

function ProductCard({
  product,
  quantity,
  onAdd,
  onRemove,
}: {
  product: Product;
  quantity: number;
  onAdd: () => void;
  onRemove: () => void;
}) {
  const soldOut = !product.isAvailable || (product.stock !== null && product.stock <= 0);
  const lowStock = product.stock !== null && product.stock > 0 && product.stock <= 5;
  return (
    <Card className={cn('flex flex-col p-4 transition', soldOut ? 'opacity-60' : 'hover:border-slate-300 hover:shadow-lift')}>
      <div className="flex items-start gap-3">
        <ProductIcon icon={product.icon} className="h-12 w-12 text-[24px]" />
        <div className="min-w-0 flex-1">
          <div className="flex items-start justify-between gap-2">
            <p className="text-[13.5px] font-bold leading-snug text-navy-900">{product.name}</p>
            {soldOut ? <Badge tone="slate">Sold out</Badge> : lowStock ? <Badge tone="amber">{product.stock} left</Badge> : null}
          </div>
          <p className="mt-1 line-clamp-2 text-[11.5px] leading-relaxed text-slate-500">{product.description || 'Freshly prepared on campus.'}</p>
        </div>
      </div>
      <div className="mt-3 flex items-center justify-between gap-3 border-t border-slate-50 pt-3">
        <p className="text-[14px] font-bold text-navy-900">{money(product.priceCents)}</p>
        {quantity > 0 ? (
          <div className="flex items-center gap-1 rounded-xl border border-brand-200 bg-brand-50 p-0.5">
            <button type="button" onClick={onRemove} className="rounded-lg p-1.5 text-brand-700 hover:bg-white" aria-label={`Remove one ${product.name}`}>
              <Minus className="h-3.5 w-3.5" />
            </button>
            <span className="w-6 text-center text-[12px] font-bold text-brand-700">{quantity}</span>
            <button
              type="button"
              onClick={onAdd}
              disabled={soldOut || (product.stock !== null && quantity >= product.stock)}
              className="rounded-lg p-1.5 text-brand-700 hover:bg-white disabled:cursor-not-allowed disabled:opacity-40"
              aria-label={`Add one ${product.name}`}
            >
              <Plus className="h-3.5 w-3.5" />
            </button>
          </div>
        ) : (
          <Button size="sm" variant="secondary" leftIcon={<Plus className="h-3.5 w-3.5" />} disabled={soldOut} onClick={onAdd}>
            Add
          </Button>
        )}
      </div>
    </Card>
  );
}

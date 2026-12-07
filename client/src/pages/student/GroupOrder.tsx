import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ArrowLeft,
  ArrowRight,
  Banknote,
  Check,
  Clock3,
  Copy,
  CreditCard,
  Crown,
  Lock,
  Minus,
  Plus,
  Search,
  ShoppingBag,
  Smartphone,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import { api, ApiError } from '../../lib/api';
import type { Category, GroupOrder, Product, ShopDetail, Slot } from '../../lib/types';
import { formatSlot, formatTime, money, relativeTime } from '../../lib/format';
import { errorMessage } from '../../lib/errors';
import { ShopIcon, ProductIcon } from '../../components/ShopIcon';
import { SlotPicker } from '../../components/SlotPicker';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import {
  Alert,
  Badge,
  Button,
  Card,
  EmptyState,
  PageSkeleton,
  ProgressBar,
  SearchField,
  SectionHeader,
  cn,
} from '../../components/ui';

type PaymentMethod = 'upi' | 'card' | 'cash';

const PAYMENT_OPTIONS: { value: PaymentMethod; label: string; hint: string; icon: typeof Smartphone }[] = [
  { value: 'upi', label: 'UPI', hint: 'Simulated instant payment', icon: Smartphone },
  { value: 'card', label: 'Card', hint: 'Demo card gateway', icon: CreditCard },
  { value: 'cash', label: 'Pay at counter', hint: 'Collected on pickup', icon: Banknote },
];

interface CreatedGroupOrder {
  order: { orderId: string; orderNo: string; totalCents: number };
}

export function GroupOrderPage() {
  const { code = '' } = useParams();
  const normalized = code.trim().toUpperCase();
  const { user } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const [category, setCategory] = useState('all');
  const [search, setSearch] = useState('');
  const [selectedSlot, setSelectedSlot] = useState<Slot | null>(null);
  const [payment, setPayment] = useState<PaymentMethod>('upi');
  const [notes, setNotes] = useState('');
  const [suggestedSlots, setSuggestedSlots] = useState<Slot[]>([]);
  const [showCheckout, setShowCheckout] = useState(false);

  const groupQuery = useQuery({
    queryKey: ['group', normalized],
    queryFn: () => api.get<{ group: GroupOrder }>(`/groups/${normalized}`),
    refetchInterval: 20_000,
    retry: false,
  });

  const group = groupQuery.data?.group ?? null;
  const isMember = Boolean(group);
  const isForbidden = groupQuery.error instanceof ApiError && groupQuery.error.status === 403;

  const shopQuery = useQuery({
    queryKey: ['shop', group?.shop?.slug],
    queryFn: () => api.get<ShopDetail>(`/shops/${group!.shop.slug}`),
    enabled: Boolean(group?.shop?.slug),
    refetchInterval: 45_000,
  });

  useEffect(() => {
    const slots = shopQuery.data?.slots ?? [];
    if (!slots.length) return;
    setSelectedSlot((current) => {
      const fresh = current ? slots.find((slot) => slot.id === current.id) : undefined;
      if (fresh && fresh.remaining > 0) return fresh;
      return slots.find((slot) => slot.remaining > 0) ?? null;
    });
  }, [shopQuery.data]);

  function invalidateGroup() {
    queryClient.invalidateQueries({ queryKey: ['group', normalized] });
    queryClient.invalidateQueries({ queryKey: ['my-groups'] });
    queryClient.invalidateQueries({ queryKey: ['student-overview'] });
  }

  const join = useMutation({
    mutationFn: () => api.post<{ group: GroupOrder }>('/groups/join', { code: normalized }),
    onSuccess: () => {
      toast.success('Joined group order', 'Add your items to the shared cart.');
      groupQuery.refetch();
      invalidateGroup();
    },
    onError: (error) => toast.error('Could not join group', errorMessage(error)),
  });

  const addItem = useMutation({
    mutationFn: (productId: string) => api.post<{ group: GroupOrder }>(`/groups/${normalized}/items`, { productId, quantity: 1 }),
    onSuccess: (data) => {
      queryClient.setQueryData(['group', normalized], data);
      invalidateGroup();
    },
    onError: (error) => toast.error('Could not add item', errorMessage(error)),
  });

  const removeItem = useMutation({
    mutationFn: (itemId: string) => api.delete<{ group: GroupOrder }>(`/groups/${normalized}/items/${itemId}`),
    onSuccess: (data) => {
      queryClient.setQueryData(['group', normalized], data);
      invalidateGroup();
    },
    onError: (error) => toast.error('Could not remove item', errorMessage(error)),
  });

  const cancelGroup = useMutation({
    mutationFn: () => api.post(`/groups/${normalized}/cancel`, {}),
    onSuccess: () => {
      toast.info('Group order cancelled', 'The shared cart is closed. No order was placed.');
      invalidateGroup();
    },
    onError: (error) => toast.error('Could not cancel group', errorMessage(error)),
  });

  const checkout = useMutation({
    mutationFn: () =>
      api.post<CreatedGroupOrder>(`/groups/${normalized}/checkout`, {
        slotId: selectedSlot?.id,
        paymentMethod: payment,
        notes: notes.trim() || undefined,
      }),
    onSuccess: (data) => {
      toast.success('Group order placed', `${data.order.orderNo} is with the kitchen. Every member has been notified.`);
      invalidateGroup();
      queryClient.invalidateQueries({ queryKey: ['student-orders'] });
      navigate(`/app/orders/${data.order.orderId}`);
    },
    onError: (error) => {
      if (error instanceof ApiError && error.code === 'SLOT_FULL') {
        setSuggestedSlots((error.data.suggestedSlots as Slot[] | undefined) ?? []);
        setSelectedSlot(null);
        shopQuery.refetch();
        toast.error('Slot just filled up', 'Pick one of the alternative pickup windows.');
        return;
      }
      toast.error('Could not place group order', errorMessage(error));
    },
  });

  const products = shopQuery.data?.products ?? [];
  const categories = shopQuery.data?.categories ?? [];
  const items = group?.items ?? [];
  const itemCount = items.reduce((sum, item) => sum + item.quantity, 0);

  const visibleByCategory = useMemo(() => {
    return categories
      .map((entry: Category) => ({
        category: entry,
        products: products.filter(
          (product: Product) =>
            product.categoryId === entry.id &&
            (category === 'all' || category === entry.id) &&
            (search ? `${product.name} ${product.description}`.toLowerCase().includes(search.toLowerCase()) : true),
        ),
      }))
      .filter((grouped) => grouped.products.length);
  }, [categories, products, category, search]);

  if (groupQuery.isLoading) return <PageSkeleton />;

  if (isForbidden) {
    return (
      <div className="mx-auto max-w-lg space-y-5 py-4">
        <Link to="/app/explore" className="inline-flex items-center gap-1 text-[12px] font-semibold text-slate-500 hover:text-navy-900">
          <ArrowLeft className="h-3.5 w-3.5" /> Back to explore
        </Link>
        <Card className="p-6 text-center">
          <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-violet-50 text-violet-600">
            <Users className="h-6 w-6" />
          </span>
          <h1 className="mt-4 text-xl font-bold tracking-tight text-navy-900">Join this group order</h1>
          <p className="mt-2 text-[13px] leading-relaxed text-slate-500">
            You need to be a member to see the shared cart. Join with the invite code{' '}
            <strong className="font-mono text-navy-800">{normalized}</strong>.
          </p>
          <Button className="mt-5 w-full" size="lg" loading={join.isPending} leftIcon={<Users className="h-4 w-4" />} onClick={() => join.mutate()}>
            Join group order
          </Button>
          <p className="mt-3 text-[10.5px] text-slate-400">Only students from your campus can join. The host will be notified.</p>
        </Card>
      </div>
    );
  }

  if (groupQuery.error || !group) {
    return (
      <div className="space-y-4">
        <Link to="/app/explore" className="inline-flex items-center gap-1 text-[12px] font-semibold text-slate-500 hover:text-navy-900">
          <ArrowLeft className="h-3.5 w-3.5" /> Back to explore
        </Link>
        <Alert tone="red" title="Group order unavailable">{errorMessage(groupQuery.error, 'Check the invite code and try again.')}</Alert>
      </div>
    );
  }

  const open = group.status === 'open';
  const shopOpen = group.shop.is_open === 1;
  const hostName = group.host?.name || 'Host';
  const canEdit = open && isMember;

  function canRemove(addedBy: string) {
    return group!.isHost || addedBy === user?.id;
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center gap-2 text-[12px] font-medium text-slate-400">
        <Link to="/app/explore" className="inline-flex items-center gap-1 hover:text-navy-900">
          <ArrowLeft className="h-3.5 w-3.5" /> Explore campus
        </Link>
        <span>/</span>
        <span className="text-slate-600">Group {group.code}</span>
      </div>

      <Card className="overflow-hidden">
        <div className="flex flex-col gap-4 p-5 sm:flex-row sm:items-center sm:p-6">
          <span className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl border border-violet-100 bg-violet-50 text-violet-700">
            <ShopIcon name={group.shop.icon} type="canteen" className="h-6 w-6" />
          </span>
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-xl font-bold tracking-tight text-navy-900">{group.shop.name}</h1>
              <span className="rounded-md bg-slate-100 px-1.5 py-0.5 font-mono text-[10px] font-bold tracking-wide text-slate-600">
                {group.code}
              </span>
              <Badge tone={open ? 'green' : group.status === 'ordered' ? 'blue' : 'slate'} dot>
                {open ? 'Open' : group.status === 'ordered' ? 'Order placed' : group.status === 'locked' ? 'Locked' : 'Cancelled'}
              </Badge>
              {!shopOpen ? <Badge tone="slate">Shop closed</Badge> : null}
            </div>
            <p className="mt-1 text-[12px] text-slate-500">
              Hosted by {hostName} · opened {relativeTime(group.createdAt)} · {group.members.length} member
              {group.members.length === 1 ? '' : 's'}
            </p>
            <div className="mt-2 flex flex-wrap items-center gap-2">
              {group.members.slice(0, 6).map((member) => (
                <span
                  key={member.id}
                  className={cn(
                    'inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-semibold',
                    member.id === group.host.id ? 'border-amber-200 bg-amber-50 text-amber-700' : 'border-slate-200 bg-white text-slate-600',
                  )}
                >
                  {member.id === group.host.id ? <Crown className="h-2.5 w-2.5" /> : null}
                  {member.name}
                </span>
              ))}
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button
              size="sm"
              variant="secondary"
              leftIcon={<Copy className="h-3.5 w-3.5" />}
              onClick={async () => {
                try {
                  await navigator.clipboard.writeText(group.code);
                  toast.success('Code copied', 'Share it with friends to add them to the cart.');
                } catch {
                  toast.error('Could not copy', `Share the code ${group.code} manually.`);
                }
              }}
            >
              Copy code
            </Button>
            {group.isHost && open ? (
              <Button
                size="sm"
                variant="ghost"
                className="text-rose-600 hover:bg-rose-50"
                loading={cancelGroup.isPending}
                onClick={() => {
                  if (window.confirm('Cancel this group order? The shared cart will be closed.')) cancelGroup.mutate();
                }}
              >
                Cancel group
              </Button>
            ) : null}
          </div>
        </div>
      </Card>

      {!open ? (
        <Alert tone={group.status === 'ordered' ? 'blue' : 'slate'} title={group.status === 'ordered' ? 'This group order was placed' : 'This group order is closed'}>
          {group.order ? (
            <span className="flex flex-wrap items-center gap-2">
              The shared cart became order <strong className="font-mono">{group.order.orderNo}</strong>.
              <Link to={`/app/orders/${group.order.id}`} className="font-semibold underline">
                View live status and QR pass
              </Link>
            </span>
          ) : (
            'The host closed this cart before checkout. Start a new group from any canteen.'
          )}
        </Alert>
      ) : null}

      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_390px]">
        <div className="space-y-5">
          {open ? (
            <>
              <Card className="p-4 sm:p-5">
                <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                  <div>
                    <p className="text-[11px] font-bold uppercase tracking-[0.16em] text-violet-600">Shared menu</p>
                    <h2 className="mt-1 text-lg font-bold tracking-tight text-navy-900">Add your items</h2>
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

              {shopQuery.isLoading ? (
                <div className="space-y-3">
                  <div className="skeleton h-24 rounded-2xl" />
                  <div className="skeleton h-24 rounded-2xl" />
                </div>
              ) : visibleByCategory.length ? (
                visibleByCategory.map(({ category: entry, products: entries }) => (
                  <section key={entry.id}>
                    <SectionHeader title={entry.name} description={`${entries.length} item${entries.length === 1 ? '' : 's'}`} />
                    <div className="grid gap-3 sm:grid-cols-2">
                      {entries.map((product) => {
                        const inCart = items.find((item) => item.productId === product.id);
                        const soldOut = !product.isAvailable || (product.stock !== null && product.stock <= 0);
                        return (
                          <Card key={product.id} className={cn('flex flex-col p-4', soldOut && 'opacity-60')}>
                            <div className="flex items-start gap-3">
                              <ProductIcon icon={product.icon} className="h-11 w-11 text-[22px]" />
                              <div className="min-w-0 flex-1">
                                <p className="text-[13px] font-bold leading-snug text-navy-900">{product.name}</p>
                                <p className="mt-0.5 line-clamp-2 text-[11px] leading-relaxed text-slate-500">
                                  {product.description || 'Freshly prepared on campus.'}
                                </p>
                                {inCart ? (
                                  <p className="mt-1 text-[10px] font-semibold text-violet-600">
                                    {inCart.quantity} in cart · added by {inCart.addedByName}
                                  </p>
                                ) : null}
                              </div>
                            </div>
                            <div className="mt-3 flex items-center justify-between gap-3 border-t border-slate-50 pt-3">
                              <p className="text-[13.5px] font-bold text-navy-900">{money(product.priceCents)}</p>
                              <Button
                                size="sm"
                                variant={inCart ? 'soft' : 'secondary'}
                                leftIcon={<Plus className="h-3.5 w-3.5" />}
                                disabled={soldOut || !group.shop.is_open}
                                loading={addItem.isPending && addItem.variables === product.id}
                                onClick={() => addItem.mutate(product.id)}
                              >
                                {inCart ? 'Add another' : 'Add'}
                              </Button>
                            </div>
                          </Card>
                        );
                      })}
                    </div>
                  </section>
                ))
              ) : (
                <Card>
                  <EmptyState icon={Search} title="No matching items" description="Try a different search or category." />
                </Card>
              )}
            </>
          ) : null}

          <Card className="p-5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Users className="h-4 w-4 text-violet-500" />
                <h2 className="text-sm font-bold text-navy-900">Who is in this group</h2>
              </div>
              <Badge tone="violet">{group.members.length} member{group.members.length === 1 ? '' : 's'}</Badge>
            </div>
            <div className="mt-3 grid gap-2 sm:grid-cols-2">
              {group.members.map((member) => (
                <div key={member.id} className="flex items-center gap-2.5 rounded-xl border border-slate-200 px-3 py-2">
                  <span
                    className={cn(
                      'flex h-8 w-8 items-center justify-center rounded-full text-[10px] font-bold text-white',
                      member.id === group.host.id ? 'bg-amber-500' : 'bg-slate-500',
                    )}
                  >
                    {member.name.split(' ').map((part) => part[0]).slice(0, 2).join('')}
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[12px] font-semibold text-navy-900">{member.name}</p>
                    <p className="text-[9.5px] text-slate-400">Joined {relativeTime(member.joinedAt)}</p>
                  </div>
                  {member.id === group.host.id ? <Crown className="h-3.5 w-3.5 text-amber-500" /> : null}
                </div>
              ))}
            </div>
          </Card>
        </div>

        <div className="lg:sticky lg:top-24">
          <Card className="overflow-hidden">
            <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4">
              <div className="flex items-center gap-2">
                <ShoppingBag className="h-4 w-4 text-violet-500" />
                <p className="text-[13px] font-bold text-navy-900">Shared cart</p>
              </div>
              <Badge tone={itemCount ? 'violet' : 'slate'}>{itemCount} item{itemCount === 1 ? '' : 's'}</Badge>
            </div>

            {items.length ? (
              <div className="divide-y divide-slate-50">
                {items.map((item) => (
                  <div key={item.id} className="flex items-center gap-3 px-5 py-3">
                    <ProductIcon icon={item.icon} className="h-9 w-9 text-lg" />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-[12px] font-semibold text-navy-900">{item.name}</p>
                      <p className="text-[10px] text-slate-400">
                        {money(item.priceCents)} each · {item.addedByName}
                      </p>
                    </div>
                    <span className="text-[11px] font-bold text-slate-500">× {item.quantity}</span>
                    <p className="w-14 text-right text-[12px] font-bold text-navy-900">{money(item.lineTotalCents)}</p>
                    {canEdit && canRemove(item.addedBy) ? (
                      <button
                        type="button"
                        onClick={() => removeItem.mutate(item.id)}
                        disabled={removeItem.isPending && removeItem.variables === item.id}
                        className="rounded-md p-1 text-slate-300 transition hover:bg-rose-50 hover:text-rose-500 disabled:opacity-50"
                        aria-label={`Remove ${item.name}`}
                      >
                        <Minus className="h-3.5 w-3.5" />
                      </button>
                    ) : null}
                  </div>
                ))}
              </div>
            ) : (
              <EmptyState
                compact
                icon={ShoppingBag}
                title="The shared cart is empty"
                description="Add items from the menu — everyone's picks appear here."
              />
            )}

            <div className="space-y-4 border-t border-slate-100 px-5 py-4">
              <div className="space-y-1.5 text-[12px]">
                <div className="flex justify-between text-slate-500"><span>Subtotal</span><span>{money(group.subtotalCents)}</span></div>
                <div className="flex justify-between text-slate-500"><span>Taxes & fees</span><span className="text-emerald-600">Included</span></div>
                <div className="flex justify-between border-t border-slate-100 pt-2 text-[15px] font-bold text-navy-900">
                  <span>Total</span><span>{money(group.subtotalCents)}</span>
                </div>
              </div>

              {open ? (
                group.isHost ? (
                  <>
                    <div>
                      <div className="mb-2 flex items-center justify-between">
                        <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-slate-400">Pickup window</p>
                        {selectedSlot ? <span className="text-[10px] font-semibold text-brand-600">{formatSlot(selectedSlot.startsAt)}</span> : null}
                      </div>
                      {suggestedSlots.length ? (
                        <Alert tone="amber" title="That slot filled up" className="mb-3">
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
                        slots={shopQuery.data?.slots ?? []}
                        value={selectedSlot?.id ?? null}
                        onChange={(slot) => {
                          setSelectedSlot(slot);
                          setSuggestedSlots([]);
                        }}
                        schedule={shopQuery.data?.schedule ?? []}
                        limitPerDay={8}
                      />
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
                              name="group-payment"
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
                      <label htmlFor="group-notes" className="mb-1.5 block text-[11px] font-bold uppercase tracking-[0.14em] text-slate-400">
                        Group note (optional)
                      </label>
                      <textarea
                        id="group-notes"
                        value={notes}
                        onChange={(event) => setNotes(event.target.value)}
                        maxLength={400}
                        rows={2}
                        placeholder="One combined pickup, no cutlery…"
                        className="w-full resize-none rounded-xl border border-slate-200 bg-white px-3 py-2 text-[12px] text-navy-900 placeholder:text-slate-400 focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-500/20"
                      />
                    </div>

                    <Button
                      className="w-full"
                      size="lg"
                      loading={checkout.isPending}
                      disabled={!items.length || !selectedSlot || !group.shop.is_open}
                      leftIcon={<Lock className="h-4 w-4" />}
                      onClick={() => {
                        if (window.confirm(`Place one shared order for ${money(group.subtotalCents)}? Every member will be notified.`)) {
                          checkout.mutate();
                        }
                      }}
                    >
                      {group.shop.is_open ? `Place group order · ${money(group.subtotalCents)}` : 'Shop is closed'}
                    </Button>
                    <p className="text-center text-[9.5px] leading-relaxed text-slate-400">
                      Only the host can check out. Capacity is reserved atomically for the whole group.
                    </p>
                  </>
                ) : (
                  <div className="rounded-xl border border-violet-100 bg-violet-50/60 p-4 text-center">
                    <Crown className="mx-auto h-5 w-5 text-amber-500" />
                    <p className="mt-2 text-[12px] font-bold text-violet-900">Waiting for the host</p>
                    <p className="mt-1 text-[11px] leading-relaxed text-violet-600">
                      {hostName} will reserve one pickup window and place the combined order. Keep adding your items.
                    </p>
                  </div>
                )
              ) : (
                <Button className="w-full" variant="secondary" leftIcon={<ArrowRight className="h-4 w-4" />} onClick={() => navigate(group.order ? `/app/orders/${group.order.id}` : '/app/explore')}>
                  {group.order ? 'View group order' : 'Back to explore'}
                </Button>
              )}
            </div>
          </Card>

          <div className="mt-4 flex items-start gap-2 rounded-xl border border-slate-200 bg-white/70 p-3 text-[10.5px] leading-relaxed text-slate-500">
            <Clock3 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-slate-400" />
            The shared cart refreshes live. If the host places the order, everyone gets a notification with the same QR pickup pass.
          </div>
        </div>
      </div>
    </div>
  );
}

import { useEffect, useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Building2,
  Clock3,
  IndianRupee,
  Plus,
  Search,
  Settings2,
  Store,
  Timer,
  Trash2,
  Users,
} from 'lucide-react';
import { api } from '../../lib/api';
import type { AdminMerchant, AdminShop } from '../../lib/types';
import { money, formatTime, queueMeta } from '../../lib/format';
import { errorCode, errorMessage } from '../../lib/errors';
import { useToast } from '../../context/ToastContext';
import { ShopIcon } from '../../components/ShopIcon';
import {
  Alert,
  Badge,
  Button,
  Card,
  EmptyState,
  Input,
  Modal,
  PageHeader,
  PageSkeleton,
  ProgressBar,
  SearchField,
  SectionHeader,
  Select,
  Textarea,
  Toggle,
  cn,
} from '../../components/ui';

const ICONS = ['UtensilsCrossed', 'Printer', 'Coffee', 'Store', 'ShoppingBag', 'Croissant', 'Pizza', 'BookOpen', 'PenTool'];
const TYPES = [
  { value: 'all', label: 'All shops' },
  { value: 'canteen', label: 'Canteens' },
  { value: 'printing', label: 'Print & stationery' },
] as const;

interface ShopForm {
  name: string;
  type: 'canteen' | 'printing';
  description: string;
  icon: string;
  isOpen: boolean;
  opensAt: string;
  closesAt: string;
  prepTimeMinutes: string;
  slotDurationMinutes: string;
  capacityPerSlot: string;
  ownerProfileId: string;
}

const EMPTY: ShopForm = {
  name: '',
  type: 'canteen',
  description: '',
  icon: 'UtensilsCrossed',
  isOpen: true,
  opensAt: '08:00',
  closesAt: '21:00',
  prepTimeMinutes: '12',
  slotDurationMinutes: '15',
  capacityPerSlot: '5',
  ownerProfileId: '',
};

export function AdminShops() {
  const toast = useToast();
  const queryClient = useQueryClient();
  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState<(typeof TYPES)[number]['value']>('all');
  const [editor, setEditor] = useState<{ mode: 'create' | 'edit'; shop?: AdminShop } | null>(null);
  const [form, setForm] = useState<ShopForm>(EMPTY);
  const [error, setError] = useState<string | null>(null);

  const shopsQuery = useQuery({
    queryKey: ['admin-shops'],
    queryFn: () => api.get<{ shops: AdminShop[] }>('/admin/shops'),
    refetchInterval: 30_000,
  });

  const merchantsQuery = useQuery({
    queryKey: ['admin-merchants'],
    queryFn: () => api.get<{ merchants: AdminMerchant[] }>('/admin/merchants'),
  });

  const merchants = merchantsQuery.data?.merchants ?? [];
  const shops = shopsQuery.data?.shops ?? [];

  useEffect(() => {
    if (!editor) return;
    if (editor.mode === 'create') {
      setForm(EMPTY);
      return;
    }
    const shop = editor.shop;
    if (!shop) return;
    const owner = merchants.find((merchant) => merchant.shopId === shop.id);
    setForm({
      name: shop.name,
      type: shop.type,
      description: shop.description,
      icon: shop.icon,
      isOpen: shop.isOpen,
      opensAt: shop.opensAt,
      closesAt: shop.closesAt,
      prepTimeMinutes: String(shop.prepTimeMinutes),
      slotDurationMinutes: String(shop.slotDurationMinutes),
      capacityPerSlot: String(shop.capacityPerSlot),
      ownerProfileId: owner?.id ?? '',
    });
  }, [editor, merchants]);

  function invalidate() {
    queryClient.invalidateQueries({ queryKey: ['admin-shops'] });
    queryClient.invalidateQueries({ queryKey: ['admin-overview'] });
    queryClient.invalidateQueries({ queryKey: ['admin-merchants'] });
    queryClient.invalidateQueries({ queryKey: ['student-overview'] });
  }

  const saveShop = useMutation({
    mutationFn: ({ mode, id, payload }: { mode: 'create' | 'edit'; id?: string; payload: Record<string, unknown> }) =>
      mode === 'create' ? api.post<{ shopId: string }>('/admin/shops', payload) : api.patch(`/admin/shops/${id}`, payload),
    onSuccess: (_data, variables) => {
      toast.success(variables.mode === 'create' ? 'Shop created' : 'Shop updated', variables.mode === 'create' ? 'Students can order from it immediately.' : undefined);
      setEditor(null);
      setError(null);
      invalidate();
    },
    onError: (err) => setError(errorMessage(err)),
  });

  const toggleOpen = useMutation({
    mutationFn: ({ id, isOpen }: { id: string; isOpen: boolean }) => api.patch(`/admin/shops/${id}`, { isOpen }),
    onSuccess: (_data, variables) => {
      toast.success(variables.isOpen ? 'Shop opened' : 'Shop closed');
      invalidate();
    },
    onError: (err) => toast.error('Could not update shop', errorMessage(err)),
  });

  const deleteShop = useMutation({
    mutationFn: (id: string) => api.delete(`/admin/shops/${id}`),
    onSuccess: () => {
      toast.success('Shop deleted');
      invalidate();
    },
    onError: (err) => {
      if (errorCode(err) === 'SHOP_HAS_ORDERS') {
        toast.error('Shop has order history', errorMessage(err));
      } else {
        toast.error('Could not delete shop', errorMessage(err));
      }
    },
  });

  const visible = useMemo(() => {
    const term = search.trim().toLowerCase();
    return shops.filter((shop) => {
      const matchesType = typeFilter === 'all' || shop.type === typeFilter;
      const matchesSearch = !term || `${shop.name} ${shop.description} ${shop.owners || ''}`.toLowerCase().includes(term);
      return matchesType && matchesSearch;
    });
  }, [shops, typeFilter, search]);

  const openShops = shops.filter((shop) => shop.isOpen).length;
  const totalRevenue = shops.reduce((sum, shop) => sum + shop.orderCount * 0, 0);

  function openCreate() {
    setForm(EMPTY);
    setError(null);
    setEditor({ mode: 'create' });
  }

  function openEdit(shop: AdminShop) {
    setEditor({ mode: 'edit', shop });
    setError(null);
  }

  function submit() {
    if (form.name.trim().length < 2) return setError('Enter a shop name with at least 2 characters.');
    if (form.opensAt === form.closesAt) return setError('Opening and closing times cannot be the same.');
    const prep = Number(form.prepTimeMinutes);
    const slot = Number(form.slotDurationMinutes);
    const capacity = Number(form.capacityPerSlot);
    if (!Number.isInteger(prep) || prep < 1 || prep > 180) return setError('Preparation time must be between 1 and 180 minutes.');
    if (!Number.isInteger(slot) || slot < 5 || slot > 60) return setError('Slot duration must be between 5 and 60 minutes.');
    if (!Number.isInteger(capacity) || capacity < 1 || capacity > 50) return setError('Capacity per slot must be between 1 and 50.');
    if (!editor) return;
    setError(null);
    const payload: Record<string, unknown> = {
      name: form.name.trim(),
      description: form.description.trim(),
      icon: form.icon,
      isOpen: form.isOpen,
      opensAt: form.opensAt,
      closesAt: form.closesAt,
      prepTimeMinutes: prep,
      slotDurationMinutes: slot,
      capacityPerSlot: capacity,
      ownerProfileId: form.ownerProfileId || null,
    };
    if (editor.mode === 'create') payload.type = form.type;
    saveShop.mutate({ mode: editor.mode, id: editor.shop?.id, payload });
  }

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Campus infrastructure"
        title="Shops"
        description="Create, configure and assign every canteen and print counter on campus."
        actions={<Button leftIcon={<Plus className="h-4 w-4" />} onClick={openCreate}>Create shop</Button>}
      />

      <div className="grid gap-3 sm:grid-cols-3">
        <Card className="flex items-center gap-3 p-4">
          <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-brand-50 text-brand-600"><Building2 className="h-5 w-5" /></span>
          <div><p className="text-[20px] font-bold leading-none text-navy-900">{shops.length}</p><p className="mt-1 text-[10.5px] font-semibold uppercase tracking-wide text-slate-400">Total shops</p></div>
        </Card>
        <Card className="flex items-center gap-3 p-4">
          <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600"><Store className="h-5 w-5" /></span>
          <div><p className="text-[20px] font-bold leading-none text-navy-900">{openShops}</p><p className="mt-1 text-[10.5px] font-semibold uppercase tracking-wide text-slate-400">Open now</p></div>
        </Card>
        <Card className="flex items-center gap-3 p-4">
          <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-slate-100 text-slate-600"><Settings2 className="h-5 w-5" /></span>
          <div><p className="text-[20px] font-bold leading-none text-navy-900">{shops.filter((shop) => shop.owners).length}</p><p className="mt-1 text-[10.5px] font-semibold uppercase tracking-wide text-slate-400">Owner assigned</p></div>
        </Card>
      </div>

      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex gap-1.5">
          {TYPES.map((entry) => (
            <button
              key={entry.value}
              type="button"
              onClick={() => setTypeFilter(entry.value)}
              className={cn(
                'rounded-full border px-3 py-1.5 text-[11.5px] font-semibold transition',
                typeFilter === entry.value ? 'border-navy-900 bg-navy-900 text-white' : 'border-slate-200 bg-white text-slate-500 hover:border-slate-300',
              )}
            >
              {entry.label}
            </button>
          ))}
        </div>
        <SearchField value={search} onChange={setSearch} placeholder="Search shops or owners…" className="lg:w-80" />
      </div>

      {shopsQuery.isLoading ? <PageSkeleton /> : null}
      {shopsQuery.error ? <Alert tone="red" title="Could not load shops">{errorMessage(shopsQuery.error)}</Alert> : null}

      {!shopsQuery.isLoading && !shopsQuery.error ? (
        visible.length ? (
          <div className="grid gap-4 xl:grid-cols-2">
            {visible.map((shop) => {
              const queue = shop.queue;
              const queueStatus = queueMeta(queue?.status);
              return (
                <Card key={shop.id} className="overflow-hidden">
                  <div className="flex items-start gap-3 border-b border-slate-100 p-4">
                    <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-slate-200 bg-slate-50 text-slate-600">
                      <ShopIcon name={shop.icon} type={shop.type} className="h-5 w-5" />
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <p className="truncate text-[13.5px] font-bold text-navy-900">{shop.name}</p>
                        <Badge tone={shop.type === 'printing' ? 'cyan' : 'blue'}>{shop.type === 'printing' ? 'Print' : 'Canteen'}</Badge>
                        <Badge tone={shop.isOpen ? 'green' : 'slate'} dot>{shop.isOpen ? 'Open' : 'Closed'}</Badge>
                      </div>
                      <p className="mt-0.5 line-clamp-2 text-[10.5px] leading-relaxed text-slate-500">{shop.description}</p>
                      <p className="mt-1 flex flex-wrap items-center gap-2 text-[10px] text-slate-400">
                        <span className="font-mono">{shop.slug}</span>
                        <span>·</span>
                        <span>{shop.owners || 'No owner assigned'}</span>
                      </p>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-2 border-b border-slate-100 p-4 sm:grid-cols-4">
                    <div className="rounded-lg bg-slate-50 px-2.5 py-2">
                      <p className="text-[9px] font-bold uppercase tracking-wide text-slate-400">Orders</p>
                      <p className="mt-0.5 text-[12px] font-bold text-navy-900">{shop.orderCount}</p>
                    </div>
                    <div className="rounded-lg bg-slate-50 px-2.5 py-2">
                      <p className="text-[9px] font-bold uppercase tracking-wide text-slate-400">Active</p>
                      <p className="mt-0.5 text-[12px] font-bold text-navy-900">{shop.activeOrders}</p>
                    </div>
                    <div className="rounded-lg bg-slate-50 px-2.5 py-2">
                      <p className="text-[9px] font-bold uppercase tracking-wide text-slate-400">Products</p>
                      <p className="mt-0.5 text-[12px] font-bold text-navy-900">{shop.productCount}</p>
                    </div>
                    <div className="rounded-lg bg-slate-50 px-2.5 py-2">
                      <p className="text-[9px] font-bold uppercase tracking-wide text-slate-400">Queue</p>
                      <p className="mt-0.5 text-[12px] font-bold text-navy-900">{queue ? `${queue.loadPct}%` : '—'}</p>
                    </div>
                  </div>

                  <div className="p-4">
                    <div className="flex items-center justify-between gap-2 text-[10.5px] text-slate-500">
                      <span className="inline-flex items-center gap-1"><Clock3 className="h-3 w-3" /> {formatTime(`2000-01-01T${shop.opensAt}:00`)} – {formatTime(`2000-01-01T${shop.closesAt}:00`)}</span>
                      <span className="inline-flex items-center gap-1"><Timer className="h-3 w-3" /> {shop.prepTimeMinutes} min prep</span>
                      <span className="inline-flex items-center gap-1"><Users className="h-3 w-3" /> {shop.capacityPerSlot}/slot</span>
                    </div>
                    <div className="mt-2 flex items-center gap-2">
                      <ProgressBar value={queue?.loadPct ?? 0} tone={queueStatus.tone === 'green' ? 'green' : queueStatus.tone === 'amber' ? 'amber' : 'red'} className="h-1.5" />
                      <span className="shrink-0 text-[9.5px] font-semibold text-slate-400">{queueStatus.label}</span>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 bg-slate-50/40 px-4 py-2.5">
                    <div className="flex items-center gap-1.5">
                      <Button size="sm" variant="ghost" leftIcon={<Settings2 className="h-3.5 w-3.5" />} onClick={() => openEdit(shop)}>Configure</Button>
                      <Button size="sm" variant="ghost" onClick={() => toggleOpen.mutate({ id: shop.id, isOpen: !shop.isOpen })}>
                        {shop.isOpen ? 'Close' : 'Open'}
                      </Button>
                    </div>
                    <Button
                      size="sm"
                      variant="ghost"
                      className="text-rose-600 hover:bg-rose-50"
                      leftIcon={<Trash2 className="h-3.5 w-3.5" />}
                      loading={deleteShop.isPending && deleteShop.variables === shop.id}
                      onClick={() => {
                        if (window.confirm(`Delete ${shop.name}? Shops with order history cannot be deleted.`)) deleteShop.mutate(shop.id);
                      }}
                    >
                      Delete
                    </Button>
                  </div>
                </Card>
              );
            })}
          </div>
        ) : (
          <Card>
            <EmptyState
              icon={search ? Search : Building2}
              title={search ? 'No shops match your search' : 'No shops yet'}
              description={search ? 'Try a different name, owner or type.' : 'Create a canteen or print counter for your campus.'}
              action={<Button leftIcon={<Plus className="h-4 w-4" />} onClick={openCreate}>Create shop</Button>}
            />
          </Card>
        )
      ) : null}

      <Modal
        open={Boolean(editor)}
        onClose={() => setEditor(null)}
        title={editor?.mode === 'edit' ? 'Configure shop' : 'Create a shop'}
        description={editor?.mode === 'edit' ? 'Update capacity, hours and ownership. Future slots adopt new capacity automatically.' : 'Shops are created with default categories and print pricing where relevant.'}
        footer={
          <>
            <Button variant="ghost" onClick={() => setEditor(null)}>Cancel</Button>
            <Button loading={saveShop.isPending} onClick={submit}>{editor?.mode === 'edit' ? 'Save changes' : 'Create shop'}</Button>
          </>
        }
      >
        <div className="space-y-3.5">
          {error ? <Alert tone="red" title="Check the form">{error}</Alert> : null}
          <div className="grid gap-3 sm:grid-cols-2">
            <Input label="Shop name" value={form.name} maxLength={80} onChange={(event) => setForm((prev) => ({ ...prev, name: event.target.value }))} placeholder="Garden Café" />
            <Select
              label="Shop type"
              value={form.type}
              disabled={editor?.mode === 'edit'}
              hint={editor?.mode === 'edit' ? 'Type is fixed after creation' : undefined}
              onChange={(event) => setForm((prev) => ({ ...prev, type: event.target.value as ShopForm['type'] }))}
            >
              <option value="canteen">Canteen / food</option>
              <option value="printing">Print & stationery</option>
            </Select>
          </div>
          <Textarea label="Description" value={form.description} maxLength={400} rows={2} onChange={(event) => setForm((prev) => ({ ...prev, description: event.target.value }))} placeholder="What students can expect at this shop." />
          <div>
            <p className="mb-1.5 text-[13px] font-semibold text-navy-800">Shop icon</p>
            <div className="flex flex-wrap gap-1.5">
              {ICONS.map((icon) => (
                <button
                  key={icon}
                  type="button"
                  onClick={() => setForm((prev) => ({ ...prev, icon }))}
                  className={cn(
                    'flex h-10 w-10 items-center justify-center rounded-xl border transition',
                    form.icon === icon ? 'border-brand-400 bg-brand-50 text-brand-700' : 'border-slate-200 bg-white text-slate-500 hover:border-slate-300',
                  )}
                  aria-label={`Use ${icon} icon`}
                >
                  <ShopIcon name={icon} type={form.type} className="h-5 w-5" />
                </button>
              ))}
            </div>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <Input label="Opens at" type="time" value={form.opensAt} onChange={(event) => setForm((prev) => ({ ...prev, opensAt: event.target.value }))} />
            <Input label="Closes at" type="time" value={form.closesAt} onChange={(event) => setForm((prev) => ({ ...prev, closesAt: event.target.value }))} />
            <Input label="Preparation time" hint="minutes" type="number" min={1} max={180} value={form.prepTimeMinutes} onChange={(event) => setForm((prev) => ({ ...prev, prepTimeMinutes: event.target.value }))} />
            <Input label="Slot duration" hint="minutes" type="number" min={5} max={60} value={form.slotDurationMinutes} onChange={(event) => setForm((prev) => ({ ...prev, slotDurationMinutes: event.target.value }))} />
            <Input label="Capacity per slot" type="number" min={1} max={50} value={form.capacityPerSlot} onChange={(event) => setForm((prev) => ({ ...prev, capacityPerSlot: event.target.value }))} />
            <Select
              label="Merchant owner"
              value={form.ownerProfileId}
              onChange={(event) => setForm((prev) => ({ ...prev, ownerProfileId: event.target.value }))}
            >
              <option value="">Unassigned</option>
              {merchants.map((merchant) => (
                <option key={merchant.id} value={merchant.id}>
                  {merchant.name}{merchant.shopName ? ` — ${merchant.shopName}` : ''}
                </option>
              ))}
            </Select>
          </div>
          <div className="rounded-xl border border-slate-200 p-3.5">
            <Toggle
              checked={form.isOpen}
              onChange={(value) => setForm((prev) => ({ ...prev, isOpen: value }))}
              label={form.isOpen ? 'Open for orders' : 'Closed'}
              description="Closed shops keep their menu but cannot accept new pickup reservations."
            />
          </div>
        </div>
      </Modal>
    </div>
  );
}

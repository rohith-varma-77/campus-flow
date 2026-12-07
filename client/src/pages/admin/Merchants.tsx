import { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import {
  Building2,
  IndianRupee,
  KeyRound,
  Mail,
  Plus,
  Search,
  ShieldCheck,
  ShieldOff,
  Store,
  Users,
} from 'lucide-react';
import { api } from '../../lib/api';
import type { AdminMerchant } from '../../lib/types';
import { money, relativeTime } from '../../lib/format';
import { errorMessage } from '../../lib/errors';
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
  SearchField,
  SectionHeader,
  Select,
  Textarea,
  cn,
} from '../../components/ui';

interface MerchantForm {
  name: string;
  email: string;
  password: string;
  shopName: string;
  shopType: 'canteen' | 'printing';
  shopDescription: string;
  shopIcon: string;
  capacityPerSlot: string;
  prepTimeMinutes: string;
}

const EMPTY: MerchantForm = {
  name: '',
  email: '',
  password: '',
  shopName: '',
  shopType: 'canteen',
  shopDescription: '',
  shopIcon: 'UtensilsCrossed',
  capacityPerSlot: '5',
  prepTimeMinutes: '12',
};

export function AdminMerchants() {
  const toast = useToast();
  const queryClient = useQueryClient();
  const [search, setSearch] = useState('');
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState<MerchantForm>(EMPTY);
  const [error, setError] = useState<string | null>(null);

  const query = useQuery({
    queryKey: ['admin-merchants'],
    queryFn: () => api.get<{ merchants: AdminMerchant[] }>('/admin/merchants'),
  });

  function invalidate() {
    queryClient.invalidateQueries({ queryKey: ['admin-merchants'] });
    queryClient.invalidateQueries({ queryKey: ['admin-overview'] });
    queryClient.invalidateQueries({ queryKey: ['admin-shops'] });
    queryClient.invalidateQueries({ queryKey: ['admin-users'] });
  }

  const createMerchant = useMutation({
    mutationFn: (payload: Record<string, unknown>) => api.post<{ merchantId: string; shopId: string }>('/admin/merchants', payload),
    onSuccess: () => {
      toast.success('Merchant created', `${form.name} can now sign in with the credentials you set. Their shop is live.`);
      setOpen(false);
      setForm(EMPTY);
      setError(null);
      invalidate();
    },
    onError: (err) => setError(errorMessage(err)),
  });

  const updateUser = useMutation({
    mutationFn: ({ id, status }: { id: string; status: string }) => api.patch(`/admin/users/${id}`, { status }),
    onSuccess: (_data, variables) => {
      toast.success(variables.status === 'suspended' ? 'Merchant suspended' : 'Merchant reactivated');
      invalidate();
    },
    onError: (err) => toast.error('Could not update merchant', errorMessage(err)),
  });

  const toggleShop = useMutation({
    mutationFn: ({ id, isOpen }: { id: string; isOpen: boolean }) => api.patch(`/admin/shops/${id}`, { isOpen }),
    onSuccess: (_data, variables) => {
      toast.success(variables.isOpen ? 'Shop opened' : 'Shop closed');
      invalidate();
    },
    onError: (err) => toast.error('Could not update shop', errorMessage(err)),
  });

  const merchants = query.data?.merchants ?? [];
  const visible = useMemo(() => {
    const term = search.trim().toLowerCase();
    if (!term) return merchants;
    return merchants.filter((merchant) =>
      `${merchant.name} ${merchant.email} ${merchant.shopName || ''}`.toLowerCase().includes(term),
    );
  }, [merchants, search]);

  const linked = merchants.filter((merchant) => merchant.shopId).length;
  const revenue = merchants.reduce((sum, merchant) => sum + merchant.revenueCents, 0);

  function submit() {
    if (form.name.trim().length < 2) return setError('Enter the merchant’s full name.');
    if (!/^\S+@\S+\.\S+$/.test(form.email.trim())) return setError('Enter a valid email address.');
    if (form.password.length < 8) return setError('Password must be at least 8 characters.');
    if (form.shopName.trim().length < 2) return setError('Enter a shop name.');
    const capacity = Number(form.capacityPerSlot);
    const prep = Number(form.prepTimeMinutes);
    if (!Number.isInteger(capacity) || capacity < 1 || capacity > 50) return setError('Capacity must be between 1 and 50.');
    if (!Number.isInteger(prep) || prep < 1 || prep > 180) return setError('Preparation time must be between 1 and 180 minutes.');
    setError(null);
    createMerchant.mutate({
      name: form.name.trim(),
      email: form.email.trim(),
      password: form.password,
      shopName: form.shopName.trim(),
      shopType: form.shopType,
      shopDescription: form.shopDescription.trim() || undefined,
      shopIcon: form.shopIcon,
      capacityPerSlot: capacity,
      prepTimeMinutes: prep,
    });
  }

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Campus partners"
        title="Merchants"
        description="Onboard canteen and print partners, link them to a shop and monitor their performance."
        actions={
          <Button leftIcon={<Plus className="h-4 w-4" />} onClick={() => { setForm(EMPTY); setError(null); setOpen(true); }}>
            Add merchant
          </Button>
        }
      />

      <div className="grid gap-3 sm:grid-cols-3">
        <Card className="flex items-center gap-3 p-4">
          <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-violet-50 text-violet-600"><Users className="h-5 w-5" /></span>
          <div><p className="text-[20px] font-bold leading-none text-navy-900">{merchants.length}</p><p className="mt-1 text-[10.5px] font-semibold uppercase tracking-wide text-slate-400">Merchant accounts</p></div>
        </Card>
        <Card className="flex items-center gap-3 p-4">
          <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-brand-50 text-brand-600"><Building2 className="h-5 w-5" /></span>
          <div><p className="text-[20px] font-bold leading-none text-navy-900">{linked}</p><p className="mt-1 text-[10.5px] font-semibold uppercase tracking-wide text-slate-400">Linked shops</p></div>
        </Card>
        <Card className="flex items-center gap-3 p-4">
          <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600"><IndianRupee className="h-5 w-5" /></span>
          <div><p className="text-[20px] font-bold leading-none text-navy-900">{money(revenue)}</p><p className="mt-1 text-[10.5px] font-semibold uppercase tracking-wide text-slate-400">Partner revenue</p></div>
        </Card>
      </div>

      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-[11.5px] text-slate-500">Each merchant is linked to exactly one shop. Reassign owners from the Shops page.</p>
        <SearchField value={search} onChange={setSearch} placeholder="Search merchants or shops…" className="sm:w-72" />
      </div>

      {query.isLoading ? <PageSkeleton /> : null}
      {query.error ? <Alert tone="red" title="Could not load merchants">{errorMessage(query.error)}</Alert> : null}

      {!query.isLoading && !query.error ? (
        visible.length ? (
          <div className="grid gap-4 lg:grid-cols-2">
            {visible.map((merchant) => {
              const suspended = merchant.status !== 'active';
              return (
                <Card key={merchant.id} className={cn('overflow-hidden', suspended && 'opacity-80')}>
                  <div className="flex items-start gap-3 border-b border-slate-100 p-4">
                    <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-slate-200 bg-slate-50 text-slate-600">
                      {merchant.shopType ? <ShopIcon name={merchant.shopIcon} type={merchant.shopType} className="h-5 w-5" /> : <Store className="h-5 w-5" />}
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <p className="truncate text-[13.5px] font-bold text-navy-900">{merchant.name}</p>
                        <Badge tone={suspended ? 'red' : 'green'} dot>{suspended ? 'Suspended' : 'Active'}</Badge>
                        {merchant.shopIsOpen === null ? null : <Badge tone={merchant.shopIsOpen ? 'blue' : 'slate'}>{merchant.shopIsOpen ? 'Shop open' : 'Shop closed'}</Badge>}
                      </div>
                      <p className="mt-0.5 flex items-center gap-1 truncate text-[11px] text-slate-500">
                        <Mail className="h-3 w-3" /> {merchant.email}
                      </p>
                      <p className="mt-0.5 text-[10px] text-slate-400">
                        Joined {relativeTime(merchant.createdAt)} · {merchant.phone || 'no phone'}
                      </p>
                    </div>
                  </div>
                  <div className="grid grid-cols-3 gap-2 p-4">
                    <div className="rounded-xl bg-slate-50 px-3 py-2">
                      <p className="text-[9px] font-bold uppercase tracking-wide text-slate-400">Shop</p>
                      <p className="mt-0.5 truncate text-[11.5px] font-semibold text-navy-900">{merchant.shopName || 'Not linked'}</p>
                    </div>
                    <div className="rounded-xl bg-slate-50 px-3 py-2">
                      <p className="text-[9px] font-bold uppercase tracking-wide text-slate-400">Orders</p>
                      <p className="mt-0.5 text-[11.5px] font-semibold text-navy-900">{merchant.orderCount}</p>
                    </div>
                    <div className="rounded-xl bg-slate-50 px-3 py-2">
                      <p className="text-[9px] font-bold uppercase tracking-wide text-slate-400">Revenue</p>
                      <p className="mt-0.5 truncate text-[11.5px] font-semibold text-navy-900">{money(merchant.revenueCents)}</p>
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 bg-slate-50/40 px-4 py-2.5">
                    <div className="flex items-center gap-1.5">
                      {merchant.shopId ? (
                        <Button
                          size="sm"
                          variant="ghost"
                          loading={toggleShop.isPending && toggleShop.variables?.id === merchant.shopId}
                          onClick={() => merchant.shopId && toggleShop.mutate({ id: merchant.shopId, isOpen: !merchant.shopIsOpen })}
                        >
                          {merchant.shopIsOpen ? 'Close shop' : 'Open shop'}
                        </Button>
                      ) : (
                        <Link to="/admin/shops"><Button size="sm" variant="ghost">Link a shop</Button></Link>
                      )}
                      <Button
                        size="sm"
                        variant="ghost"
                        className={suspended ? 'text-emerald-600 hover:bg-emerald-50' : 'text-rose-600 hover:bg-rose-50'}
                        leftIcon={suspended ? <ShieldCheck className="h-3.5 w-3.5" /> : <ShieldOff className="h-3.5 w-3.5" />}
                        loading={updateUser.isPending && updateUser.variables?.id === merchant.id}
                        onClick={() => {
                          if (suspended) updateUser.mutate({ id: merchant.id, status: 'active' });
                          else if (window.confirm(`Suspend ${merchant.name}? Their shop will close and they cannot sign in.`)) {
                            updateUser.mutate({ id: merchant.id, status: 'suspended' });
                          }
                        }}
                      >
                        {suspended ? 'Reactivate' : 'Suspend'}
                      </Button>
                    </div>
                    <Link to="/admin/shops" className="text-[10.5px] font-bold text-brand-600 hover:text-brand-700">
                      Manage shop details
                    </Link>
                  </div>
                </Card>
              );
            })}
          </div>
        ) : (
          <Card>
            <EmptyState
              icon={search ? Search : Store}
              title={search ? 'No merchants match your search' : 'No merchants yet'}
              description={search ? 'Try a different name, email or shop.' : 'Add your first canteen or print partner to start taking orders.'}
              action={<Button leftIcon={<Plus className="h-4 w-4" />} onClick={() => setOpen(true)}>Add merchant</Button>}
            />
          </Card>
        )
      ) : null}

      <Modal
        open={open}
        onClose={() => setOpen(false)}
        title="Add a campus merchant"
        description="Creates the merchant account and a linked shop in one atomic step."
        footer={
          <>
            <Button variant="ghost" onClick={() => setOpen(false)}>Cancel</Button>
            <Button loading={createMerchant.isPending} onClick={submit} leftIcon={<Plus className="h-4 w-4" />}>Create merchant</Button>
          </>
        }
      >
        <div className="space-y-4">
          {error ? <Alert tone="red" title="Check the form">{error}</Alert> : null}

          <div>
            <SectionHeader title="Account" description="The merchant signs in with these credentials." className="mb-2" />
            <div className="space-y-3">
              <Input label="Full name" value={form.name} maxLength={80} onChange={(event) => setForm((prev) => ({ ...prev, name: event.target.value }))} placeholder="Riya Kapoor" />
              <Input label="Email" type="email" value={form.email} maxLength={160} onChange={(event) => setForm((prev) => ({ ...prev, email: event.target.value }))} placeholder="partner@campusflow.app" leadingIcon={<Mail className="h-4 w-4" />} />
              <div className="flex items-end gap-2">
                <Input
                  label="Temporary password"
                  type="text"
                  value={form.password}
                  maxLength={100}
                  onChange={(event) => setForm((prev) => ({ ...prev, password: event.target.value }))}
                  placeholder="At least 8 characters"
                  leadingIcon={<KeyRound className="h-4 w-4" />}
                  className="flex-1"
                />
                <Button
                  size="md"
                  variant="secondary"
                  className="h-11 shrink-0"
                  onClick={() => {
                    const generated = `Cf${Math.random().toString(36).slice(2, 8)}!${Math.floor(10 + Math.random() * 89)}`;
                    setForm((prev) => ({ ...prev, password: generated }));
                  }}
                >
                  Generate
                </Button>
              </div>
              <p className="text-[10px] text-slate-400">Share this password securely. The merchant can change it later from their profile.</p>
            </div>
          </div>

          <div>
            <SectionHeader title="Linked shop" description="A shop is created automatically with sensible defaults." className="mb-2" />
            <div className="space-y-3">
              <div className="grid gap-3 sm:grid-cols-2">
                <Input label="Shop name" value={form.shopName} maxLength={80} onChange={(event) => setForm((prev) => ({ ...prev, shopName: event.target.value }))} placeholder="Garden Café" />
                <Select
                  label="Shop type"
                  value={form.shopType}
                  onChange={(event) => {
                    const shopType = event.target.value as MerchantForm['shopType'];
                    setForm((prev) => ({
                      ...prev,
                      shopType,
                      shopIcon: shopType === 'printing' ? 'Printer' : 'UtensilsCrossed',
                      capacityPerSlot: shopType === 'printing' ? '4' : '5',
                      prepTimeMinutes: shopType === 'printing' ? '8' : '12',
                    }));
                  }}
                >
                  <option value="canteen">Canteen / food</option>
                  <option value="printing">Print & stationery</option>
                </Select>
              </div>
              <Textarea label="Shop description" value={form.shopDescription} maxLength={400} rows={2} onChange={(event) => setForm((prev) => ({ ...prev, shopDescription: event.target.value }))} placeholder="Optional — shown to students on the storefront." />
              <div className="grid gap-3 sm:grid-cols-2">
                <Input label="Orders per pickup slot" type="number" min={1} max={50} value={form.capacityPerSlot} onChange={(event) => setForm((prev) => ({ ...prev, capacityPerSlot: event.target.value }))} />
                <Input label="Preparation time" hint="minutes" type="number" min={1} max={180} value={form.prepTimeMinutes} onChange={(event) => setForm((prev) => ({ ...prev, prepTimeMinutes: event.target.value }))} />
              </div>
            </div>
          </div>
        </div>
      </Modal>
    </div>
  );
}

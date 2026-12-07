import { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Edit3,
  FolderPlus,
  Package,
  PackagePlus,
  Plus,
  Search,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { api } from '../../lib/api';
import type { Category, MerchantShop, PrintConfig, Product, ShopBreak } from '../../lib/types';
import { money } from '../../lib/format';
import { errorMessage } from '../../lib/errors';
import { useToast } from '../../context/ToastContext';
import { ProductIcon } from '../../components/ShopIcon';
import {
  Alert,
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
  Toggle,
  cn,
} from '../../components/ui';

interface ProductForm {
  name: string;
  description: string;
  price: string;
  icon: string;
  categoryId: string;
  stock: string;
  isAvailable: boolean;
  kind: 'food' | 'stationery' | 'service';
}

const EMPTY_FORM: ProductForm = {
  name: '',
  description: '',
  price: '',
  icon: '🍽️',
  categoryId: '',
  stock: '',
  isAvailable: true,
  kind: 'food',
};

const QUICK_ICONS = ['🍔', '🍕', '🍜', '🥗', '☕', '🥤', '🍰', '📚', '✏️', '📄', '🖨️', '📎'];

const KIND_LABELS = { food: 'Food', stationery: 'Stationery', service: 'Service' } as const;

export function MerchantProducts() {
  const toast = useToast();
  const queryClient = useQueryClient();
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [editorOpen, setEditorOpen] = useState(false);
  const [editing, setEditing] = useState<Product | null>(null);
  const [form, setForm] = useState<ProductForm>(EMPTY_FORM);
  const [formError, setFormError] = useState<string | null>(null);
  const [categoryOpen, setCategoryOpen] = useState(false);
  const [categoryName, setCategoryName] = useState('');

  const productsQuery = useQuery({
    queryKey: ['merchant-products'],
    queryFn: () => api.get<{ products: Product[]; categories: Category[] }>('/merchant/products'),
  });

  const shopQuery = useQuery({
    queryKey: ['merchant-shop'],
    queryFn: () => api.get<{ shop: MerchantShop; printConfig: PrintConfig | null; breaks: ShopBreak[] }>('/merchant/shop'),
  });

  const isPrinting = shopQuery.data?.shop.type === 'printing';

  function invalidate() {
    queryClient.invalidateQueries({ queryKey: ['merchant-products'] });
    queryClient.invalidateQueries({ queryKey: ['merchant-overview'] });
    queryClient.invalidateQueries({ queryKey: ['shop'] });
  }

  const saveProduct = useMutation({
    mutationFn: (payload: Record<string, unknown>) =>
      editing ? api.patch(`/merchant/products/${editing.id}`, payload) : api.post<{ id: string }>('/merchant/products', payload),
    onSuccess: () => {
      toast.success(editing ? 'Product updated' : 'Product added', editing ? undefined : 'It is now live on your storefront.');
      setEditorOpen(false);
      setEditing(null);
      setForm(EMPTY_FORM);
      setFormError(null);
      invalidate();
    },
    onError: (error) => setFormError(errorMessage(error)),
  });

  const toggleAvailability = useMutation({
    mutationFn: (product: Product) => api.patch(`/merchant/products/${product.id}`, { isAvailable: !product.isAvailable }),
    onSuccess: (_data, product) => {
      toast.success(product.isAvailable ? 'Marked sold out' : 'Back on sale', `${product.name} ${product.isAvailable ? 'is hidden from students' : 'can be ordered again'}.`);
      invalidate();
    },
    onError: (error) => toast.error('Could not update product', errorMessage(error)),
  });

  const deleteProduct = useMutation({
    mutationFn: (product: Product) => api.delete(`/merchant/products/${product.id}`),
    onSuccess: () => {
      toast.success('Product removed');
      invalidate();
    },
    onError: (error) => toast.error('Could not remove product', errorMessage(error)),
  });

  const addCategory = useMutation({
    mutationFn: () => api.post<{ id: string }>('/merchant/categories', { name: categoryName.trim() }),
    onSuccess: () => {
      toast.success('Category added');
      setCategoryName('');
      setCategoryOpen(false);
      invalidate();
    },
    onError: (error) => toast.error('Could not add category', errorMessage(error)),
  });

  const products = productsQuery.data?.products ?? [];
  const categories = productsQuery.data?.categories ?? [];

  const filtered = useMemo(() => {
    const term = search.trim().toLowerCase();
    return products.filter((product) => {
      const matchesCategory = categoryFilter === 'all' || product.categoryId === categoryFilter;
      const matchesSearch = !term || `${product.name} ${product.description}`.toLowerCase().includes(term);
      return matchesCategory && matchesSearch;
    });
  }, [products, categoryFilter, search]);

  function openCreate() {
    setEditing(null);
    setForm({
      ...EMPTY_FORM,
      icon: isPrinting ? '📄' : '🍽️',
      kind: isPrinting ? 'stationery' : 'food',
      categoryId: categories[0]?.id ?? '',
    });
    setFormError(null);
    setEditorOpen(true);
  }

  function openEdit(product: Product) {
    setEditing(product);
    setForm({
      name: product.name,
      description: product.description,
      price: (product.priceCents / 100).toFixed(product.priceCents % 100 === 0 ? 0 : 2),
      icon: product.icon || (isPrinting ? '📄' : '🍽️'),
      categoryId: product.categoryId ?? '',
      stock: product.stock === null ? '' : String(product.stock),
      isAvailable: product.isAvailable,
      kind: product.kind,
    });
    setFormError(null);
    setEditorOpen(true);
  }

  function submit() {
    if (form.name.trim().length < 2) return setFormError('Enter a product name with at least 2 characters.');
    const price = Number(form.price);
    if (!Number.isFinite(price) || price < 0) return setFormError('Enter a valid price in rupees.');
    if (form.stock !== '' && (!Number.isInteger(Number(form.stock)) || Number(form.stock) < 0)) {
      return setFormError('Stock must be a whole number, or leave it empty for unlimited.');
    }
    setFormError(null);
    saveProduct.mutate({
      name: form.name.trim(),
      description: form.description.trim(),
      priceCents: Math.round(price * 100),
      icon: form.icon.trim() || (isPrinting ? '📄' : '🍽️'),
      categoryId: form.categoryId || null,
      stock: form.stock === '' ? null : Number(form.stock),
      isAvailable: form.isAvailable,
      kind: form.kind,
    });
  }

  if (productsQuery.isLoading) return <PageSkeleton />;

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow={isPrinting ? 'Catalogue' : 'Menu management'}
        title={isPrinting ? 'Stationery & services' : 'Menu & products'}
        description={
          isPrinting
            ? 'Manage the stationery items and print services students can add to a request.'
            : 'Keep your menu, prices and stock accurate. Changes go live for students immediately.'
        }
        actions={
          <>
            <Button variant="secondary" leftIcon={<FolderPlus className="h-4 w-4" />} onClick={() => setCategoryOpen(true)}>
              New category
            </Button>
            <Button leftIcon={<Plus className="h-4 w-4" />} onClick={openCreate}>Add product</Button>
          </>
        }
      />

      {productsQuery.error ? (
        <Alert tone="red" title="Could not load your catalogue">{errorMessage(productsQuery.error)}</Alert>
      ) : null}

      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div className="no-scrollbar flex gap-1.5 overflow-x-auto pb-1">
          <button
            type="button"
            onClick={() => setCategoryFilter('all')}
            className={cn(
              'shrink-0 rounded-full border px-3 py-1.5 text-[11.5px] font-semibold transition',
              categoryFilter === 'all' ? 'border-navy-900 bg-navy-900 text-white' : 'border-slate-200 bg-white text-slate-500 hover:border-slate-300',
            )}
          >
            All items <span className="ml-1 opacity-70">{products.length}</span>
          </button>
          {categories.map((category) => {
            const count = products.filter((product) => product.categoryId === category.id).length;
            return (
              <button
                key={category.id}
                type="button"
                onClick={() => setCategoryFilter(category.id)}
                className={cn(
                  'shrink-0 rounded-full border px-3 py-1.5 text-[11.5px] font-semibold transition',
                  categoryFilter === category.id ? 'border-navy-900 bg-navy-900 text-white' : 'border-slate-200 bg-white text-slate-500 hover:border-slate-300',
                )}
              >
                {category.name} <span className="ml-1 opacity-70">{count}</span>
              </button>
            );
          })}
        </div>
        <SearchField value={search} onChange={setSearch} placeholder="Search products…" className="lg:w-72" />
      </div>

      {filtered.length ? (
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {filtered.map((product) => {
            const category = categories.find((entry) => entry.id === product.categoryId);
            const outOfStock = product.stock !== null && product.stock <= 0;
            return (
              <Card key={product.id} className={cn('flex flex-col p-4', !product.isAvailable && 'bg-slate-50/60')}>
                <div className="flex items-start gap-3">
                  <ProductIcon icon={product.icon} className="h-12 w-12 text-2xl" />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-start justify-between gap-2">
                      <p className="truncate text-[13.5px] font-bold text-navy-900">{product.name}</p>
                      <p className="shrink-0 text-[13px] font-bold text-navy-900">{money(product.priceCents)}</p>
                    </div>
                    <p className="mt-0.5 line-clamp-2 text-[11px] leading-relaxed text-slate-500">
                      {product.description || 'No description yet.'}
                    </p>
                    <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                      {category ? (
                        <span className="rounded-md bg-slate-100 px-1.5 py-0.5 text-[9.5px] font-semibold text-slate-500">{category.name}</span>
                      ) : null}
                      <span className="rounded-md bg-slate-100 px-1.5 py-0.5 text-[9.5px] font-semibold text-slate-500">
                        {KIND_LABELS[product.kind]}
                      </span>
                      {product.stock !== null ? (
                        <span className={cn('rounded-md px-1.5 py-0.5 text-[9.5px] font-semibold', outOfStock ? 'bg-rose-50 text-rose-600' : 'bg-emerald-50 text-emerald-600')}>
                          {outOfStock ? 'Out of stock' : `${product.stock} in stock`}
                        </span>
                      ) : null}
                    </div>
                  </div>
                </div>
                <div className="mt-3 flex items-center justify-between gap-2 border-t border-slate-100 pt-3">
                  <div className="flex items-center gap-2 text-[10.5px] font-semibold text-slate-500">
                    <button
                      type="button"
                      role="switch"
                      aria-checked={product.isAvailable}
                      onClick={() => toggleAvailability.mutate(product)}
                      className={cn(
                        'relative h-5 w-9 shrink-0 rounded-full transition-colors',
                        product.isAvailable ? 'bg-emerald-500' : 'bg-slate-300',
                      )}
                    >
                      <span className={cn('absolute top-0.5 h-4 w-4 rounded-full bg-white shadow transition-transform', product.isAvailable ? 'translate-x-[18px]' : 'translate-x-0.5')} />
                    </button>
                    {product.isAvailable ? 'On sale' : 'Hidden'}
                  </div>
                  <div className="flex items-center gap-1">
                    <Button size="sm" variant="ghost" leftIcon={<Edit3 className="h-3.5 w-3.5" />} onClick={() => openEdit(product)}>Edit</Button>
                    <button
                      type="button"
                      onClick={() => {
                        if (window.confirm(`Remove ${product.name}? Past orders keep their history.`)) deleteProduct.mutate(product);
                      }}
                      className="rounded-lg p-2 text-slate-400 transition hover:bg-rose-50 hover:text-rose-600"
                      aria-label={`Delete ${product.name}`}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              </Card>
            );
          })}
        </div>
      ) : (
        <Card>
          <EmptyState
            icon={search ? Search : Package}
            title={search ? 'No products match your search' : 'Your catalogue is empty'}
            description={
              search
                ? 'Try another name or clear the category filter.'
                : 'Add your first product so students can start ordering from your shop.'
            }
            action={<Button leftIcon={<PackagePlus className="h-4 w-4" />} onClick={openCreate}>Add your first product</Button>}
          />
        </Card>
      )}

      {categories.length === 0 && products.length ? (
        <Alert tone="amber" title="Add categories">
          Categories help students browse your catalogue. Create one from “New category”.
        </Alert>
      ) : null}

      <Modal
        open={editorOpen}
        onClose={() => {
          setEditorOpen(false);
          setEditing(null);
        }}
        title={editing ? 'Edit product' : 'Add a product'}
        description={editing ? 'Update price, stock or visibility. Students see changes instantly.' : 'Products appear on your storefront as soon as you save.'}
        footer={
          <>
            <Button variant="ghost" onClick={() => setEditorOpen(false)}>Cancel</Button>
            <Button loading={saveProduct.isPending} onClick={submit}>{editing ? 'Save changes' : 'Add product'}</Button>
          </>
        }
      >
        <div className="space-y-3.5">
          {formError ? <Alert tone="red" title="Check the form">{formError}</Alert> : null}
          <Input
            label="Product name"
            value={form.name}
            maxLength={100}
            onChange={(event) => setForm((prev) => ({ ...prev, name: event.target.value }))}
            placeholder={isPrinting ? 'A4 colour print' : 'Paneer wrap'}
          />
          <Textarea
            label="Description"
            value={form.description}
            maxLength={300}
            rows={3}
            onChange={(event) => setForm((prev) => ({ ...prev, description: event.target.value }))}
            placeholder="A short, appetising description students will see."
          />
          <div className="grid gap-3 sm:grid-cols-2">
            <Input
              label="Price (₹)"
              type="number"
              min={0}
              step="0.5"
              value={form.price}
              onChange={(event) => setForm((prev) => ({ ...prev, price: event.target.value }))}
              leadingIcon={<span className="text-[11px] font-bold">₹</span>}
            />
            <Input
              label="Stock"
              hint="Empty = unlimited"
              type="number"
              min={0}
              value={form.stock}
              onChange={(event) => setForm((prev) => ({ ...prev, stock: event.target.value }))}
              placeholder="Unlimited"
            />
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <Select
              label="Category"
              value={form.categoryId}
              onChange={(event) => setForm((prev) => ({ ...prev, categoryId: event.target.value }))}
            >
              <option value="">Uncategorised</option>
              {categories.map((category) => (
                <option key={category.id} value={category.id}>{category.name}</option>
              ))}
            </Select>
            <Select
              label="Type"
              value={form.kind}
              onChange={(event) => setForm((prev) => ({ ...prev, kind: event.target.value as ProductForm['kind'] }))}
            >
              {isPrinting ? (
                <>
                  <option value="stationery">Stationery</option>
                  <option value="service">Service</option>
                </>
              ) : (
                <option value="food">Food</option>
              )}
            </Select>
          </div>
          <Input
            label="Icon (emoji)"
            value={form.icon}
            maxLength={8}
            onChange={(event) => setForm((prev) => ({ ...prev, icon: event.target.value }))}
          />
          <div className="flex flex-wrap gap-1.5">
            {QUICK_ICONS.map((emoji) => (
              <button
                key={emoji}
                type="button"
                onClick={() => setForm((prev) => ({ ...prev, icon: emoji }))}
                className={cn(
                  'flex h-9 w-9 items-center justify-center rounded-lg border text-lg transition',
                  form.icon === emoji ? 'border-brand-400 bg-brand-50' : 'border-slate-200 bg-white hover:border-slate-300',
                )}
                aria-label={`Use ${emoji} icon`}
              >
                {emoji}
              </button>
            ))}
          </div>
          <div className="rounded-xl border border-slate-200 p-3">
            <Toggle
              checked={form.isAvailable}
              onChange={(value) => setForm((prev) => ({ ...prev, isAvailable: value }))}
              label="Available to order"
              description="Turn off to hide this item without deleting it."
            />
          </div>
          <p className="flex items-start gap-1.5 text-[10.5px] leading-relaxed text-slate-400">
            <Sparkles className="mt-0.5 h-3 w-3 shrink-0" />
            Tip: keep descriptions short. Students browse quickly between lectures.
          </p>
        </div>
      </Modal>

      <Modal
        open={categoryOpen}
        onClose={() => setCategoryOpen(false)}
        title="New category"
        description="Group products so students can find things faster."
        size="sm"
        footer={
          <>
            <Button variant="ghost" onClick={() => setCategoryOpen(false)}>Cancel</Button>
            <Button loading={addCategory.isPending} disabled={categoryName.trim().length < 2} onClick={() => addCategory.mutate()}>
              Create category
            </Button>
          </>
        }
      >
        <Input
          label="Category name"
          value={categoryName}
          maxLength={60}
          onChange={(event) => setCategoryName(event.target.value)}
          placeholder={isPrinting ? 'Binding & finishing' : 'Combos'}
        />
        <div className="mt-4">
          <SectionHeader title="Existing categories" className="mb-2" />
          {categories.length ? (
            <div className="flex flex-wrap gap-1.5">
              {categories.map((category) => (
                <span key={category.id} className="rounded-full border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-600">
                  {category.name}
                </span>
              ))}
            </div>
          ) : (
            <p className="text-[11.5px] text-slate-400">No categories yet.</p>
          )}
        </div>
      </Modal>
    </div>
  );
}

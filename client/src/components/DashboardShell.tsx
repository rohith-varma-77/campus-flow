import { useEffect, useState } from 'react';
import { NavLink, Outlet, useLocation } from 'react-router-dom';
import {
  Building2,
  ClipboardList,
  LayoutDashboard,
  Menu,
  MessageSquareWarning,
  Package,
  QrCode,
  Settings,
  ShieldCheck,
  Store,
  Users,
  X,
  type LucideIcon,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useRealtime } from '../hooks/useRealtime';
import { cn } from './ui';
import { Logo } from './Brand';
import { NotificationBell } from './NotificationBell';
import { AccountMenu } from './AccountMenu';
import { ShopIcon } from './ShopIcon';

type NavItem = { to: string; label: string; icon: LucideIcon; end?: boolean };

const MERCHANT_NAV: NavItem[] = [
  { to: '/merchant', label: 'Overview', icon: LayoutDashboard, end: true },
  { to: '/merchant/orders', label: 'Orders', icon: ClipboardList },
  { to: '/merchant/products', label: 'Menu & products', icon: Package },
  { to: '/merchant/qr', label: 'QR pickup', icon: QrCode },
  { to: '/merchant/settings', label: 'Shop settings', icon: Settings },
];

const ADMIN_NAV: NavItem[] = [
  { to: '/admin', label: 'Overview', icon: LayoutDashboard, end: true },
  { to: '/admin/users', label: 'Users', icon: Users },
  { to: '/admin/merchants', label: 'Merchants', icon: Store },
  { to: '/admin/shops', label: 'Shops', icon: Building2 },
  { to: '/admin/orders', label: 'Orders', icon: ClipboardList },
  { to: '/admin/reports', label: 'Reports', icon: MessageSquareWarning },
];

export function DashboardShell({ role }: { role: 'merchant' | 'admin' }) {
  const { user } = useAuth();
  const location = useLocation();
  const [drawer, setDrawer] = useState(false);
  useRealtime();

  const nav = role === 'merchant' ? MERCHANT_NAV : ADMIN_NAV;
  const current = nav.find((item) => (item.end ? location.pathname === item.to : location.pathname.startsWith(item.to)));
  const workspace = role === 'merchant' ? 'Merchant workspace' : 'Campus administration';

  useEffect(() => {
    setDrawer(false);
  }, [location.pathname]);

  useEffect(() => {
    if (!drawer) return;
    const handler = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setDrawer(false);
    };
    document.addEventListener('keydown', handler);
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', handler);
      document.body.style.overflow = '';
    };
  }, [drawer]);

  const sidebar = (
    <div className="flex h-full flex-col bg-navy-950">
      <div className="flex h-16 items-center justify-between px-5">
        <NavLink to={role === 'merchant' ? '/merchant' : '/admin'} aria-label="Campus Flow dashboard">
          <Logo dark />
        </NavLink>
        <button
          type="button"
          onClick={() => setDrawer(false)}
          className="rounded-lg p-1.5 text-slate-400 hover:bg-white/5 hover:text-white lg:hidden"
          aria-label="Close menu"
        >
          <X className="h-5 w-5" />
        </button>
      </div>

      <div className="px-4">
        <div className="flex items-center gap-2.5 rounded-xl border border-white/10 bg-white/[0.04] px-3 py-2.5">
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-gradient-to-br from-brand-500 to-cyan-500 text-white">
            {role === 'merchant' && user?.shop ? <ShopIcon name={user.shop.icon} type={user.shop.type as 'canteen' | 'printing'} className="h-4 w-4" /> : <ShieldCheck className="h-4 w-4" />}
          </span>
          <div className="min-w-0">
            <p className="truncate text-[12px] font-semibold text-white">
              {role === 'merchant' ? user?.shop?.name || 'Your shop' : user?.college?.shortName || 'Campus'}
            </p>
            <p className="truncate text-[9px] font-bold uppercase tracking-[0.14em] text-slate-400">{workspace}</p>
          </div>
        </div>
      </div>

      <nav className="mt-5 flex-1 space-y-0.5 px-3.5">
        <p className="mb-2 px-3 text-[10px] font-bold uppercase tracking-[0.16em] text-slate-500">Workspace</p>
        {nav.map((item) => (
          <NavLink
            key={item.to}
            to={item.to}
            end={item.end}
            className={({ isActive }) =>
              cn(
                'group flex items-center gap-3 rounded-xl px-3 py-2.5 text-[13px] font-semibold transition',
                isActive ? 'bg-white/[0.08] text-white' : 'text-slate-400 hover:bg-white/[0.04] hover:text-white',
              )
            }
          >
            {({ isActive }) => (
              <>
                <item.icon className={cn('h-[18px] w-[18px]', isActive ? 'text-cyan-400' : 'text-slate-500 group-hover:text-slate-300')} />
                {item.label}
                {isActive ? <span className="ml-auto h-1.5 w-1.5 rounded-full bg-cyan-400" /> : null}
              </>
            )}
          </NavLink>
        ))}
      </nav>

      <div className="m-3.5 rounded-2xl border border-white/10 bg-white/[0.04] p-4">
        <p className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-[0.14em] text-cyan-400">
          <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-emerald-400" /> Local demo mode
        </p>
        <p className="mt-2 text-[11px] leading-relaxed text-slate-400">
          SQLite persistence · simulated payments · private file storage. Everything on this dashboard is a real database workflow.
        </p>
      </div>

      <div className="border-t border-white/10 px-4 py-3">
        <p className="truncate text-[10px] font-semibold text-slate-400">{user?.college?.name || 'Northbridge Institute of Technology'}</p>
        <p className="mt-0.5 text-[9px] font-medium uppercase tracking-wide text-slate-500">{role === 'merchant' ? 'Merchant account' : 'Administrator'}</p>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-surface">
      <aside className="fixed inset-y-0 left-0 z-40 hidden w-[260px] lg:block">{sidebar}</aside>

      {drawer ? (
        <div className="fixed inset-0 z-[90] lg:hidden">
          <div className="absolute inset-0 bg-navy-950/60 backdrop-blur-sm animate-fade-in" onClick={() => setDrawer(false)} />
          <div className="absolute inset-y-0 left-0 w-[280px] shadow-float animate-fade-in">{sidebar}</div>
        </div>
      ) : null}

      <div className="lg:pl-[260px]">
        <header className="sticky top-0 z-30 border-b border-slate-200/70 bg-white/85 backdrop-blur-xl">
          <div className="flex h-16 items-center justify-between gap-3 px-4 sm:px-6 lg:px-10">
            <div className="flex items-center gap-2.5">
              <button
                type="button"
                onClick={() => setDrawer(true)}
                className="rounded-xl border border-slate-200 bg-white p-2 text-slate-500 transition hover:text-navy-900 lg:hidden"
                aria-label="Open menu"
              >
                <Menu className="h-5 w-5" />
              </button>
              <div>
                <p className="text-[10px] font-bold uppercase tracking-[0.16em] text-slate-400">{workspace}</p>
                <p className="text-[13.5px] font-semibold text-navy-900">{current?.label || 'Dashboard'}</p>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <span className="hidden items-center gap-1.5 rounded-full border border-slate-200 bg-white px-2.5 py-1 text-[10px] font-bold uppercase tracking-wide text-slate-500 sm:inline-flex">
                <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-emerald-500" /> Live
              </span>
              <NotificationBell />
              <AccountMenu />
            </div>
          </div>
        </header>

        <main className="page-container pb-12 pt-6 lg:pt-8">
          <Outlet />
        </main>
      </div>
    </div>
  );
}

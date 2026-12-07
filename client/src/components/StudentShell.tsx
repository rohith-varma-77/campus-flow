import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import {
  Bell,
  Compass,
  Home,
  LogOut,
  PlusCircle,
  Sparkles,
  UserRound,
  ClipboardList,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useRealtime } from '../hooks/useRealtime';
import { api } from '../lib/api';
import { cn } from './ui';
import { Logo } from './Brand';
import { NotificationBell } from './NotificationBell';
import { AccountMenu } from './AccountMenu';

const NAV = [
  { to: '/app', label: 'Home', icon: Home, end: true },
  { to: '/app/explore', label: 'Explore', icon: Compass },
  { to: '/app/orders', label: 'My Orders', icon: ClipboardList },
  { to: '/app/notifications', label: 'Notifications', icon: Bell },
  { to: '/app/profile', label: 'Profile', icon: UserRound },
];

export function StudentShell() {
  const { user, logout } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  useRealtime();

  const unreadQuery = useQuery({
    queryKey: ['notifications', 'unread'],
    queryFn: () => api.get<{ unread: number }>('/notifications/unread-count'),
    refetchInterval: 45000,
  });
  const unread = unreadQuery.data?.unread ?? 0;

  const current = NAV.find((item) => (item.end ? location.pathname === item.to : location.pathname.startsWith(item.to)));

  return (
    <div className="min-h-screen bg-surface">
      {/* Desktop sidebar */}
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-[252px] flex-col border-r border-slate-200/80 bg-white lg:flex">
        <div className="flex h-16 items-center px-6">
          <NavLink to="/app" aria-label="Campus Flow home">
            <Logo />
          </NavLink>
        </div>

        <div className="px-3.5">
          <button
            type="button"
            onClick={() => navigate('/app/explore')}
            className="flex w-full items-center gap-2.5 rounded-xl bg-navy-900 px-3.5 py-2.5 text-[13px] font-semibold text-white shadow-sm transition hover:bg-navy-800"
          >
            <PlusCircle className="h-4 w-4 text-cyan-400" />
            New order
            <span className="ml-auto rounded-md bg-white/10 px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wide text-slate-300">
              Skip queue
            </span>
          </button>
        </div>

        <nav className="mt-6 flex-1 space-y-0.5 px-3.5">
          <p className="mb-2 px-3 text-[10px] font-bold uppercase tracking-[0.16em] text-slate-400">Student workspace</p>
          {NAV.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.end}
              className={({ isActive }) =>
                cn(
                  'group flex items-center gap-3 rounded-xl px-3 py-2.5 text-[13px] font-semibold transition',
                  isActive ? 'bg-brand-50 text-brand-700' : 'text-slate-500 hover:bg-slate-50 hover:text-navy-900',
                )
              }
            >
              {({ isActive }) => (
                <>
                  <item.icon className={cn('h-[18px] w-[18px]', isActive ? 'text-brand-600' : 'text-slate-400 group-hover:text-slate-600')} />
                  {item.label}
                  {item.label === 'Notifications' && unread > 0 ? (
                    <span className="ml-auto flex h-5 min-w-5 items-center justify-center rounded-full bg-brand-600 px-1.5 text-[10px] font-bold text-white">
                      {unread > 9 ? '9+' : unread}
                    </span>
                  ) : null}
                </>
              )}
            </NavLink>
          ))}
        </nav>

        <div className="m-3.5 rounded-2xl border border-brand-100 bg-gradient-to-br from-brand-50 to-cyan-50/50 p-4">
          <div className="flex items-center gap-2 text-[11px] font-bold uppercase tracking-wide text-brand-700">
            <Sparkles className="h-3.5 w-3.5" /> Queue tip
          </div>
          <p className="mt-2 text-[12px] leading-relaxed text-slate-600">
            Pick a slot between classes. Campus Flow warns you before a pickup clashes with a lecture.
          </p>
          <NavLink to="/app/profile" className="mt-3 inline-flex text-[11px] font-bold text-brand-700 hover:text-brand-800">
            Set class schedule →
          </NavLink>
        </div>

        <div className="border-t border-slate-100 px-4 py-3">
          <div className="flex items-center gap-2.5">
            <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-navy-900 text-[9px] font-bold text-white">
              {user?.college?.shortName || 'CF'}
            </span>
            <div className="min-w-0">
              <p className="truncate text-[11px] font-semibold text-navy-900">{user?.college?.name || 'Campus'}</p>
              <p className="text-[9px] font-medium uppercase tracking-wide text-slate-400">Local demo · SQLite</p>
            </div>
          </div>
        </div>
      </aside>

      <div className="lg:pl-[252px]">
        {/* Top bar */}
        <header className="sticky top-0 z-40 border-b border-slate-200/70 bg-white/85 backdrop-blur-xl">
          <div className="flex h-16 items-center justify-between gap-3 px-4 sm:px-6 lg:px-10">
            <div className="flex items-center gap-3">
              <NavLink to="/app" className="lg:hidden" aria-label="Campus Flow home">
                <Logo compact />
              </NavLink>
              <div className="hidden lg:block">
                <p className="text-[10px] font-bold uppercase tracking-[0.16em] text-slate-400">Student workspace</p>
                <p className="text-[13px] font-semibold text-navy-900">{current?.label || 'Campus Flow'}</p>
              </div>
              <div className="lg:hidden">
                <p className="text-[10px] font-bold uppercase tracking-[0.16em] text-slate-400">{user?.college?.shortName || 'Campus'}</p>
                <p className="text-[13px] font-semibold text-navy-900">{current?.label || 'Home'}</p>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <span className="hidden items-center gap-1.5 rounded-full border border-slate-200 bg-white px-2.5 py-1 text-[10px] font-bold uppercase tracking-wide text-slate-500 sm:inline-flex">
                <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" /> Demo mode
              </span>
              <NotificationBell />
              <AccountMenu />
            </div>
          </div>
        </header>

        <main className="page-container pb-28 pt-6 lg:pb-12 lg:pt-8">
          <Outlet />
        </main>
      </div>

      {/* Mobile bottom navigation */}
      <nav className="safe-bottom fixed inset-x-0 bottom-0 z-40 border-t border-slate-200/80 bg-white/95 backdrop-blur-xl lg:hidden">
        <div className="grid grid-cols-5">
          {NAV.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.end}
              className={({ isActive }) =>
                cn(
                  'relative flex flex-col items-center gap-1 px-1 pb-2 pt-2.5 text-[10px] font-semibold transition',
                  isActive ? 'text-brand-600' : 'text-slate-400',
                )
              }
            >
              {({ isActive }) => (
                <>
                  <span className="relative">
                    <item.icon className={cn('h-[19px] w-[19px]', isActive && 'stroke-[2.4]')} />
                    {item.label === 'Notifications' && unread > 0 ? (
                      <span className="absolute -right-2 -top-1 flex h-3.5 min-w-3.5 items-center justify-center rounded-full bg-brand-600 px-0.5 text-[8px] font-bold text-white ring-2 ring-white">
                        {unread > 9 ? '9+' : unread}
                      </span>
                    ) : null}
                  </span>
                  {item.label}
                  {isActive ? <span className="absolute top-0 h-0.5 w-8 rounded-full bg-brand-500" /> : null}
                </>
              )}
            </NavLink>
          ))}
        </div>
      </nav>
    </div>
  );
}

export function StudentStandalone({ children }: { children: React.ReactNode }) {
  const { logout } = useAuth();
  return (
    <div className="min-h-screen bg-surface">
      <header className="border-b border-slate-200 bg-white">
        <div className="page-container flex h-16 items-center justify-between">
          <Logo />
          <button type="button" onClick={logout} className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-500">
            <LogOut className="h-4 w-4" /> Sign out
          </button>
        </div>
      </header>
      <main className="page-container py-8">{children}</main>
    </div>
  );
}

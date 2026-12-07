import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ChevronDown, LogOut, Repeat2, UserRound } from 'lucide-react';
import { useAuth, roleHome } from '../context/AuthContext';
import { cn, Avatar } from './ui';

const ROLE_LABELS = { student: 'Student', merchant: 'Merchant', admin: 'Administrator' };

export function AccountMenu({ dark = false, compact = false }: { dark?: boolean; compact?: boolean }) {
  const { user, logout } = useAuth();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const navigate = useNavigate();

  useEffect(() => {
    if (!open) return;
    const handler = (event: MouseEvent) => {
      if (ref.current && !ref.current.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, [open]);

  if (!user) return null;

  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        onClick={() => setOpen((value) => !value)}
        className={cn(
          'flex items-center gap-2 rounded-xl p-1 pr-1.5 transition',
          dark ? 'hover:bg-white/5' : 'hover:bg-slate-100',
          compact && 'pr-1',
        )}
        aria-label="Account menu"
      >
        <Avatar name={user.name} size="sm" />
        {!compact ? (
          <span className="hidden text-left sm:block">
            <span className={cn('block text-[12.5px] font-semibold leading-tight', dark ? 'text-white' : 'text-navy-900')}>
              {user.name}
            </span>
            <span className="block text-[10px] font-medium leading-tight text-slate-400">{ROLE_LABELS[user.role]}</span>
          </span>
        ) : null}
        {!compact ? <ChevronDown className={cn('hidden h-3.5 w-3.5 sm:block', dark ? 'text-slate-400' : 'text-slate-400')} /> : null}
      </button>

      {open ? (
        <div className="absolute right-0 top-12 z-50 w-64 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-float animate-fade-up">
          <div className="border-b border-slate-100 px-4 py-3">
            <p className="text-sm font-bold text-navy-900">{user.name}</p>
            <p className="mt-0.5 truncate text-[11px] text-slate-500">{user.email}</p>
            <p className="mt-1.5 inline-flex items-center rounded-full bg-brand-50 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-brand-700">
              {ROLE_LABELS[user.role]}
            </p>
          </div>
          <div className="p-1.5">
            <button
              type="button"
              onClick={() => {
                setOpen(false);
                navigate(roleHome(user.role));
              }}
              className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-[13px] font-medium text-slate-600 transition hover:bg-slate-50 hover:text-navy-900"
            >
              <UserRound className="h-4 w-4" /> {user.role === 'student' ? 'My profile' : 'Dashboard'}
            </button>
            <button
              type="button"
              onClick={() => {
                setOpen(false);
                logout();
                navigate('/login');
              }}
              className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-[13px] font-medium text-slate-600 transition hover:bg-slate-50 hover:text-navy-900"
            >
              <Repeat2 className="h-4 w-4" /> Switch demo account
            </button>
            <button
              type="button"
              onClick={() => {
                setOpen(false);
                logout();
                navigate('/');
              }}
              className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-[13px] font-medium text-rose-600 transition hover:bg-rose-50"
            >
              <LogOut className="h-4 w-4" /> Sign out
            </button>
          </div>
        </div>
      ) : null}
    </div>
  );
}

import { cn } from './ui';

export function Logo({
  dark = false,
  compact = false,
  className,
}: {
  dark?: boolean;
  compact?: boolean;
  className?: string;
}) {
  return (
    <span className={cn('inline-flex items-center gap-2.5', className)}>
      <span
        className={cn(
          'relative flex h-9 w-9 shrink-0 items-center justify-center overflow-hidden rounded-xl',
          dark ? 'bg-white/10 ring-1 ring-white/15' : 'bg-navy-900',
        )}
      >
        <svg viewBox="0 0 32 32" className="h-7 w-7" fill="none" aria-hidden="true">
          <path d="M6 10h11a5 5 0 0 1 0 10h-6" stroke="#38BDF8" strokeWidth="2.6" strokeLinecap="round" />
          <path d="M15 16l4 4-4 4" stroke="#3B82F6" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />
          <path d="M20 8l4 4-4 4" stroke="#FFFFFF" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </span>
      {!compact ? (
        <span className="flex flex-col leading-none">
          <span className={cn('text-[17px] font-bold tracking-tight', dark ? 'text-white' : 'text-navy-900')}>
            Campus<span className="text-brand-500">Flow</span>
          </span>
          <span className={cn('mt-1 text-[8px] font-semibold uppercase tracking-[0.22em]', dark ? 'text-slate-400' : 'text-slate-400')}>
            Campus service OS
          </span>
        </span>
      ) : null}
    </span>
  );
}

export function DemoModePill({ className }: { className?: string }) {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-white px-2.5 py-1 text-[10px] font-bold uppercase tracking-wide text-slate-500',
        className,
      )}
      title="Local demo mode · SQLite persistence · payments are simulated"
    >
      <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
      Demo mode
    </span>
  );
}

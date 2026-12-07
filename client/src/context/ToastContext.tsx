import React, { createContext, useCallback, useContext, useMemo, useState } from 'react';
import { AlertTriangle, CheckCircle2, Info, X, XCircle } from 'lucide-react';

type ToastTone = 'success' | 'error' | 'info' | 'warning';

interface ToastInput {
  title: string;
  description?: string;
  tone?: ToastTone;
  duration?: number;
}

interface ToastItem extends ToastInput {
  id: string;
  tone: ToastTone;
}

interface ToastContextValue {
  toast: (input: ToastInput) => void;
  success: (title: string, description?: string) => void;
  error: (title: string, description?: string) => void;
  info: (title: string, description?: string) => void;
}

const ToastContext = createContext<ToastContextValue | null>(null);

const TONE_STYLES: Record<ToastTone, { icon: React.ComponentType<{ className?: string }>; bar: string; iconColor: string }> = {
  success: { icon: CheckCircle2, bar: 'bg-emerald-500', iconColor: 'text-emerald-500' },
  error: { icon: XCircle, bar: 'bg-rose-500', iconColor: 'text-rose-500' },
  warning: { icon: AlertTriangle, bar: 'bg-amber-500', iconColor: 'text-amber-500' },
  info: { icon: Info, bar: 'bg-brand-500', iconColor: 'text-brand-500' },
};

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  const remove = useCallback((id: string) => {
    setToasts((current) => current.filter((item) => item.id !== id));
  }, []);

  const toast = useCallback(
    (input: ToastInput) => {
      const id = `${Date.now()}-${Math.random().toString(36).slice(2)}`;
      const item: ToastItem = { ...input, id, tone: input.tone || 'info' };
      setToasts((current) => [...current.slice(-3), item]);
      const duration = input.duration ?? 4800;
      if (duration > 0) setTimeout(() => remove(id), duration);
    },
    [remove],
  );

  const value = useMemo<ToastContextValue>(
    () => ({
      toast,
      success: (title, description) => toast({ title, description, tone: 'success' }),
      error: (title, description) => toast({ title, description, tone: 'error' }),
      info: (title, description) => toast({ title, description, tone: 'info' }),
    }),
    [toast],
  );

  return (
    <ToastContext.Provider value={value}>
      {children}
      <div className="pointer-events-none fixed inset-x-0 top-0 z-[120] flex flex-col items-center gap-2 px-4 pt-4 sm:inset-x-auto sm:right-5 sm:top-5 sm:items-end sm:px-0 sm:pt-0">
        {toasts.map((item) => {
          const styles = TONE_STYLES[item.tone];
          const Icon = styles.icon;
          return (
            <div
              key={item.id}
              className="pointer-events-auto relative flex w-full max-w-sm items-start gap-3 overflow-hidden rounded-2xl border border-slate-200/80 bg-white p-4 pr-10 shadow-lift animate-fade-up"
              role="status"
            >
              <span className={`absolute inset-y-0 left-0 w-1 ${styles.bar}`} />
              <Icon className={`mt-0.5 h-5 w-5 shrink-0 ${styles.iconColor}`} />
              <div className="min-w-0">
                <p className="text-sm font-semibold text-navy-900">{item.title}</p>
                {item.description ? <p className="mt-0.5 text-sm leading-relaxed text-slate-500">{item.description}</p> : null}
              </div>
              <button
                type="button"
                onClick={() => remove(item.id)}
                className="absolute right-3 top-3 rounded-lg p-1 text-slate-400 transition hover:bg-slate-100 hover:text-slate-600"
                aria-label="Dismiss notification"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          );
        })}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast() {
  const context = useContext(ToastContext);
  if (!context) throw new Error('useToast must be used inside ToastProvider');
  return context;
}

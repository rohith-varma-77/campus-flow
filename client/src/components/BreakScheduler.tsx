import { useMemo, useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { CalendarOff, Clock3, Plus, Trash2, TriangleAlert } from 'lucide-react';
import { api } from '../lib/api';
import type { ShopBreak } from '../lib/types';
import { errorCode, errorMessage } from '../lib/errors';
import { formatSlot, formatTime } from '../lib/format';
import { useToast } from '../context/ToastContext';
import { Alert, Button, Input, cn } from './ui';

function dateInput(date: Date): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

export function BreakScheduler({
  breaks,
  compact = false,
  className,
}: {
  breaks: ShopBreak[];
  compact?: boolean;
  className?: string;
}) {
  const toast = useToast();
  const queryClient = useQueryClient();

  const tomorrow = useMemo(() => {
    const d = new Date();
    d.setDate(d.getDate() + 1);
    return d;
  }, []);
  const maxDate = useMemo(() => {
    const d = new Date();
    d.setDate(d.getDate() + 7);
    return d;
  }, []);

  const [date, setDate] = useState(dateInput(tomorrow));
  const [startTime, setStartTime] = useState('15:00');
  const [endTime, setEndTime] = useState('15:30');
  const [reason, setReason] = useState('Staff break');
  const [error, setError] = useState<string | null>(null);

  function invalidate() {
    queryClient.invalidateQueries({ queryKey: ['merchant-shop'] });
    queryClient.invalidateQueries({ queryKey: ['merchant-overview'] });
    queryClient.invalidateQueries({ queryKey: ['merchant-breaks'] });
    queryClient.invalidateQueries({ queryKey: ['shop'] });
  }

  const addBreak = useMutation({
    mutationFn: () => api.post<{ breaks: ShopBreak[] }>('/merchant/breaks', { date, startTime, endTime, reason: reason.trim() || 'Staff break' }),
    onSuccess: () => {
      setError(null);
      toast.success('Break scheduled', 'Pickup slots that clash with this break are hidden from students.');
      invalidate();
    },
    onError: (err) => {
      const message = errorMessage(err, 'Could not schedule this break.');
      setError(message);
      if (errorCode(err) === 'BREAK_HAS_RESERVATIONS') {
        toast.error('Break overlaps reserved pickups', message);
      } else {
        toast.error('Could not schedule break', message);
      }
    },
  });

  const removeBreak = useMutation({
    mutationFn: (id: string) => api.delete(`/merchant/breaks/${id}`),
    onSuccess: () => {
      toast.success('Break removed', 'Those pickup windows are available again.');
      invalidate();
    },
    onError: (err) => toast.error('Could not remove break', errorMessage(err)),
  });

  return (
    <div className={cn('space-y-4', className)}>
      <div className="space-y-3">
        {breaks.length ? (
          breaks.map((entry) => (
            <div key={entry.id} className="flex items-center gap-3 rounded-xl border border-slate-200 bg-white px-3.5 py-3">
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-amber-50 text-amber-600">
                <CalendarOff className="h-4 w-4" />
              </span>
              <div className="min-w-0 flex-1">
                <p className="text-[12.5px] font-semibold text-navy-900">
                  {formatSlot(entry.startsAt)} – {formatTime(entry.endsAt)}
                </p>
                <p className="mt-0.5 truncate text-[11px] text-slate-500">{entry.reason}</p>
              </div>
              <button
                type="button"
                onClick={() => removeBreak.mutate(entry.id)}
                disabled={removeBreak.isPending && removeBreak.variables === entry.id}
                className="rounded-lg p-2 text-slate-400 transition hover:bg-rose-50 hover:text-rose-600 disabled:opacity-50"
                aria-label={`Remove break ${entry.reason}`}
              >
                <Trash2 className="h-4 w-4" />
              </button>
            </div>
          ))
        ) : (
          <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50/60 px-4 py-5 text-center">
            <Clock3 className="mx-auto h-5 w-5 text-slate-400" />
            <p className="mt-2 text-[12.5px] font-semibold text-navy-900">No staff breaks scheduled</p>
            <p className="mt-1 text-[11px] text-slate-500">Add a break to pause pickup reservations without closing the shop.</p>
          </div>
        )}
      </div>

      {error ? (
        <Alert tone={error.toLowerCase().includes('reservation') ? 'amber' : 'red'} icon={TriangleAlert} title="Break not scheduled">
          {error}
        </Alert>
      ) : null}

      {compact ? null : (
        <div className="rounded-xl border border-slate-200 bg-slate-50/50 p-3.5">
          <p className="text-[10px] font-bold uppercase tracking-[0.14em] text-slate-400">Schedule a break</p>
          <div className="mt-2.5 grid gap-2 sm:grid-cols-3">
            <Input
              type="date"
              aria-label="Break date"
              value={date}
              min={dateInput(new Date())}
              max={dateInput(maxDate)}
              onChange={(event) => setDate(event.target.value)}
              className="[&_input]:h-10"
            />
            <Input
              type="time"
              aria-label="Break start time"
              value={startTime}
              onChange={(event) => setStartTime(event.target.value)}
              className="[&_input]:h-10"
            />
            <Input
              type="time"
              aria-label="Break end time"
              value={endTime}
              onChange={(event) => setEndTime(event.target.value)}
              className="[&_input]:h-10"
            />
          </div>
          <div className="mt-2 flex flex-col gap-2 sm:flex-row">
            <Input
              aria-label="Break reason"
              value={reason}
              maxLength={80}
              placeholder="Reason (optional)"
              onChange={(event) => setReason(event.target.value)}
              className="flex-1 [&_input]:h-10"
            />
            <Button
              size="sm"
              className="h-10 shrink-0"
              leftIcon={<Plus className="h-3.5 w-3.5" />}
              loading={addBreak.isPending}
              onClick={() => addBreak.mutate()}
            >
              Add break
            </Button>
          </div>
          <p className="mt-2 text-[10px] leading-relaxed text-slate-400">
            Breaks can be scheduled up to 7 days ahead. A break cannot overlap a pickup window that already has reservations.
          </p>
        </div>
      )}
    </div>
  );
}

import { CalendarClock, TriangleAlert } from 'lucide-react';
import type { Slot } from '../lib/types';
import { formatTime, slotDateLabel } from '../lib/format';
import { findScheduleConflict } from '../lib/schedule';
import type { ScheduleEntry } from '../lib/schedule';
import { cn } from './ui';

export function SlotPicker({
  slots,
  value,
  onChange,
  schedule = [],
  limitPerDay,
  className,
}: {
  slots: Slot[];
  value: string | null;
  onChange: (slot: Slot) => void;
  schedule?: ScheduleEntry[];
  limitPerDay?: number;
  className?: string;
}) {
  const grouped = slots.reduce<Record<string, Slot[]>>((acc, slot) => {
    (acc[slot.date] ||= []).push(slot);
    return acc;
  }, {});
  const dates = Object.keys(grouped).sort();

  if (!slots.length) {
    return (
      <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50/60 p-5 text-center">
        <CalendarClock className="mx-auto h-5 w-5 text-slate-400" />
        <p className="mt-2 text-[13px] font-semibold text-navy-800">No pickup slots left</p>
        <p className="mt-1 text-xs text-slate-500">The shop may be closed or fully booked. Check back shortly.</p>
      </div>
    );
  }

  return (
    <div className={cn('space-y-4', className)}>
      {dates.map((date) => {
        const daySlots = (limitPerDay ? grouped[date].slice(0, limitPerDay) : grouped[date]).sort((a, b) =>
          a.startsAt.localeCompare(b.startsAt),
        );
        return (
          <div key={date}>
            <p className="mb-2 text-[11px] font-bold uppercase tracking-[0.14em] text-slate-400">
              {slotDateLabel(date, daySlots[0].startsAt)}
            </p>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
              {daySlots.map((slot) => {
                const selected = value === slot.id;
                const conflict = findScheduleConflict(slot.startsAt, slot.date, schedule);
                return (
                  <button
                    key={slot.id}
                    type="button"
                    disabled={slot.isFull}
                    onClick={() => onChange(slot)}
                    className={cn(
                      'relative rounded-xl border px-3 py-2.5 text-left transition',
                      selected
                        ? 'border-brand-500 bg-brand-50 ring-2 ring-brand-500/20'
                        : slot.isFull
                          ? 'cursor-not-allowed border-slate-200 bg-slate-50 opacity-60'
                          : 'border-slate-200 bg-white hover:border-brand-300 hover:bg-brand-50/40',
                    )}
                  >
                    <span className={cn('block text-[13px] font-bold', selected ? 'text-brand-700' : 'text-navy-900')}>
                      {formatTime(slot.startsAt)} – {formatTime(slot.endsAt)}
                    </span>
                    <span className="mt-0.5 flex items-center gap-1 text-[10px] font-medium text-slate-500">
                      {slot.isFull ? 'Fully booked' : `${slot.remaining} of ${slot.capacity} left`}
                      {conflict ? (
                        <span className="inline-flex items-center gap-0.5 text-amber-600" title={`Clashes with ${conflict.entry.label}`}>
                          <TriangleAlert className="h-3 w-3" /> class
                        </span>
                      ) : null}
                    </span>
                    {selected ? <span className="absolute right-2 top-2 h-1.5 w-1.5 rounded-full bg-brand-600" /> : null}
                  </button>
                );
              })}
            </div>
          </div>
        );
      })}
    </div>
  );
}

export function SlotConflictAlert({ conflict }: { conflict: ReturnType<typeof findScheduleConflict> }) {
  if (!conflict) return null;
  return (
    <div className="flex items-start gap-2.5 rounded-xl border border-amber-200/80 bg-amber-50/80 p-3 text-[12px] text-amber-800">
      <TriangleAlert className="mt-0.5 h-4 w-4 shrink-0" />
      <div>
        <p className="font-semibold">This slot overlaps {conflict.entry.label}</p>
        <p className="mt-0.5 leading-relaxed text-amber-700">
          Class runs {formatTime(conflict.startsAt)} – {formatTime(conflict.endsAt)}. Pick another slot or leave early.
        </p>
      </div>
    </div>
  );
}

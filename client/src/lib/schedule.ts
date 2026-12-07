export interface ScheduleEntry {
  id?: string;
  dayOfWeek?: number;
  startTime: string;
  endTime: string;
  label: string;
}

export interface ScheduleConflict {
  entry: ScheduleEntry;
  startsAt: string;
  endsAt: string;
}

function toLocalDate(base: Date, hhmm: string): Date {
  const [h, m] = hhmm.split(':').map(Number);
  return new Date(base.getFullYear(), base.getMonth(), base.getDate(), h, m, 0, 0);
}

/**
 * Checks a pickup slot against the student's classes for that day. A 10 minute buffer
 * on either side protects walking time between the counter and the classroom.
 */
export function findScheduleConflict(
  slotStartsAt: string | null | undefined,
  slotDate: string | null | undefined,
  schedule: ScheduleEntry[],
  bufferMinutes = 10,
): ScheduleConflict | null {
  if (!slotStartsAt || !schedule.length) return null;
  const slot = new Date(slotStartsAt);
  if (Number.isNaN(slot.getTime())) return null;

  const dateKey = `${slot.getFullYear()}-${String(slot.getMonth() + 1).padStart(2, '0')}-${String(slot.getDate()).padStart(2, '0')}`;
  if (slotDate && slotDate !== dateKey) return null;

  const weekday = slot.getDay();
  for (const entry of schedule) {
    if (entry.dayOfWeek !== undefined && entry.dayOfWeek !== weekday) continue;
    const start = toLocalDate(slot, entry.startTime);
    const end = toLocalDate(slot, entry.endTime);
    const slotMs = slot.getTime();
    if (slotMs >= start.getTime() - bufferMinutes * 60_000 && slotMs <= end.getTime() + bufferMinutes * 60_000) {
      return { entry, startsAt: start.toISOString(), endsAt: end.toISOString() };
    }
  }
  return null;
}

export function nextClassAfterNow(
  schedule: ScheduleEntry[],
  now = new Date(),
): { entry: ScheduleEntry; isTomorrow: boolean; dayLabel: string } | null {
  const minutes = now.getHours() * 60 + now.getMinutes();
  const today = schedule
    .filter((entry) => entry.dayOfWeek === now.getDay())
    .filter((entry) => {
      const [h, m] = entry.startTime.split(':').map(Number);
      return h * 60 + m >= minutes;
    })
    .sort((a, b) => a.startTime.localeCompare(b.startTime));
  if (today[0]) return { entry: today[0], isTomorrow: false, dayLabel: 'Today' };

  for (let offset = 1; offset <= 7; offset += 1) {
    const day = (now.getDay() + offset) % 7;
    const entries = schedule
      .filter((entry) => entry.dayOfWeek === day)
      .sort((a, b) => a.startTime.localeCompare(b.startTime));
    if (entries[0]) {
      const labels = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
      return { entry: entries[0], isTomorrow: offset === 1, dayLabel: labels[day] };
    }
  }
  return null;
}

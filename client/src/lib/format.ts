import type { OrderStatus, OrderSummary } from './types';

export function money(cents: number | null | undefined): string {
  if (cents === null || cents === undefined || Number.isNaN(Number(cents))) return '₹0';
  const value = Number(cents) / 100;
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: value % 1 === 0 ? 0 : 2,
    minimumFractionDigits: 0,
  }).format(value);
}

export function moneyShort(cents: number): string {
  const value = Math.round(Number(cents) / 100);
  if (value >= 100000) return `₹${(value / 100000).toFixed(1)}L`;
  if (value >= 1000) return `₹${(value / 1000).toFixed(value >= 10000 ? 0 : 1)}k`;
  return `₹${value}`;
}

export function formatTime(iso: string | null | undefined): string {
  if (!iso) return '—';
  const d = new Date(iso);
  return d.toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' });
}

export function formatDate(iso: string | null | undefined): string {
  if (!iso) return '—';
  const d = new Date(iso);
  return d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
}

export function formatDateTime(iso: string | null | undefined): string {
  if (!iso) return '—';
  const d = new Date(iso);
  return `${d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })} · ${d.toLocaleTimeString('en-IN', {
    hour: 'numeric',
    minute: '2-digit',
  })}`;
}

export function formatSlot(iso: string | null | undefined): string {
  if (!iso) return 'Choose a slot';
  const d = new Date(iso);
  const today = new Date();
  const tomorrow = new Date();
  tomorrow.setDate(tomorrow.getDate() + 1);
  const sameDay = (a: Date, b: Date) =>
    a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
  const day = sameDay(d, today) ? 'Today' : sameDay(d, tomorrow) ? 'Tomorrow' : d.toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short' });
  return `${day}, ${formatTime(iso)}`;
}

export function slotDateLabel(dateKey: string, fallbackIso: string): string {
  const d = new Date(fallbackIso);
  const today = new Date();
  const tomorrow = new Date();
  tomorrow.setDate(tomorrow.getDate() + 1);
  if (d.toDateString() === today.toDateString()) return 'Today';
  if (d.toDateString() === tomorrow.toDateString()) return 'Tomorrow';
  return d.toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short' });
}

export function relativeTime(iso: string | null | undefined): string {
  if (!iso) return '';
  const diff = Date.now() - new Date(iso).getTime();
  const abs = Math.abs(diff);
  const mins = Math.round(abs / 60000);
  if (mins < 1) return 'Just now';
  if (mins < 60) return diff >= 0 ? `${mins}m ago` : `in ${mins}m`;
  const hours = Math.round(mins / 60);
  if (hours < 24) return diff >= 0 ? `${hours}h ago` : `in ${hours}h`;
  const days = Math.round(hours / 24);
  if (days < 7) return diff >= 0 ? `${days}d ago` : `in ${days}d`;
  return formatDate(iso);
}

export function greeting(): string {
  const hour = new Date().getHours();
  if (hour < 12) return 'Good morning';
  if (hour < 17) return 'Good afternoon';
  return 'Good evening';
}

export const ORDER_STEPS: OrderStatus[] = ['pending', 'accepted', 'preparing', 'ready', 'collected'];

export type Tone = 'slate' | 'blue' | 'green' | 'amber' | 'red' | 'violet' | 'cyan';

export interface StatusMeta {
  label: string;
  printLabel: string;
  tone: Tone;
  description: string;
}

export function statusMeta(status: OrderStatus | string): StatusMeta {
  switch (status) {
    case 'pending':
      return { label: 'Pending', printLabel: 'Submitted', tone: 'amber', description: 'Waiting for the shop to confirm' };
    case 'accepted':
      return { label: 'Accepted', printLabel: 'Accepted', tone: 'blue', description: 'The shop has accepted your order' };
    case 'preparing':
      return { label: 'Preparing', printLabel: 'Printing', tone: 'violet', description: 'Your order is being prepared' };
    case 'ready':
      return { label: 'Ready for pickup', printLabel: 'Ready for pickup', tone: 'green', description: 'Show your QR token at the counter' };
    case 'collected':
      return { label: 'Collected', printLabel: 'Collected', tone: 'slate', description: 'Pickup verified' };
    case 'cancelled':
      return { label: 'Cancelled', printLabel: 'Cancelled', tone: 'red', description: 'This order was cancelled' };
    case 'rejected':
      return { label: 'Rejected', printLabel: 'Rejected', tone: 'red', description: 'The shop could not accept this order' };
    default:
      return { label: status, printLabel: status, tone: 'slate', description: '' };
  }
}

export function orderStatusLabel(order: Pick<OrderSummary, 'status' | 'type'>): string {
  const meta = statusMeta(order.status);
  return order.type === 'printing' ? meta.printLabel : meta.label;
}

export function statusTone(status: string): Tone {
  return statusMeta(status).tone;
}

export function queueMeta(status: string | undefined) {
  switch (status) {
    case 'available':
      return { label: 'Available', tone: 'green' as Tone, color: '#10B981' };
    case 'moderate':
      return { label: 'Moderate', tone: 'amber' as Tone, color: '#F59E0B' };
    case 'busy':
      return { label: 'Busy', tone: 'red' as Tone, color: '#EF4444' };
    case 'closed':
      return { label: 'Closed', tone: 'slate' as Tone, color: '#94A3B8' };
    default:
      return { label: 'Checking', tone: 'slate' as Tone, color: '#94A3B8' };
  }
}

export function initials(name: string): string {
  return name
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase())
    .join('');
}

export function pluralize(count: number, word: string): string {
  return `${count} ${word}${count === 1 ? '' : 's'}`;
}

export function timeUntil(iso: string): string {
  const diff = new Date(iso).getTime() - Date.now();
  if (diff <= 0) return 'Started';
  const mins = Math.floor(diff / 60000);
  if (mins < 60) return `in ${mins} min`;
  const hours = Math.floor(mins / 60);
  return `in ${hours}h ${mins % 60}m`;
}

export function fileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function dayName(day: number): string {
  return ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'][day] ?? '';
}

export function statusOrder(status: string): number {
  return ['pending', 'accepted', 'preparing', 'ready', 'collected'].indexOf(status);
}

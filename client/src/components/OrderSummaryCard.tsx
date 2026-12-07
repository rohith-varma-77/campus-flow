import { Link } from 'react-router-dom';
import { ArrowUpRight, MapPin, QrCode } from 'lucide-react';
import type { OrderSummary } from '../lib/types';
import { formatSlot, money, orderStatusLabel, relativeTime } from '../lib/format';
import { ShopIcon } from './ShopIcon';
import { Card, StatusBadge, cn } from './ui';

export function OrderSummaryCard({
  order,
  to,
  className,
}: {
  order: OrderSummary;
  to: string;
  className?: string;
}) {
  const ready = order.status === 'ready';
  return (
    <Link
      to={to}
      className={cn(
        'group block rounded-2xl border border-slate-200/80 bg-white p-4 shadow-card transition hover:-translate-y-0.5 hover:border-slate-300 hover:shadow-lift',
        className,
      )}
    >
      <div className="flex items-start gap-3">
        <span
          className={cn(
            'flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border',
            order.shopType === 'printing' ? 'border-cyan-100 bg-cyan-50 text-cyan-700' : 'border-brand-100 bg-brand-50 text-brand-700',
          )}
        >
          <ShopIcon name={order.shopIcon} type={order.shopType} />
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <p className="truncate text-[13.5px] font-bold text-navy-900">{order.shopName}</p>
              <p className="mt-0.5 truncate font-mono text-[10.5px] font-semibold text-slate-400">{order.orderNo}</p>
            </div>
            <StatusBadge status={order.status} type={order.type} />
          </div>
          <p className="mt-2 line-clamp-1 text-[12px] text-slate-500">{order.itemSummary || 'No items'}</p>
          <div className="mt-2.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] font-medium text-slate-500">
            <span className="inline-flex items-center gap-1">
              <MapPin className="h-3 w-3 text-slate-400" />
              {formatSlot(order.pickupStartsAt)}
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="text-slate-300">•</span> {relativeTime(order.createdAt)}
            </span>
            {ready ? (
              <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-bold text-emerald-700">
                <QrCode className="h-3 w-3" /> QR ready
              </span>
            ) : null}
          </div>
        </div>
        <div className="flex shrink-0 flex-col items-end justify-between self-stretch">
          <p className="text-[14px] font-bold text-navy-900">{money(order.totalCents)}</p>
          <span className="inline-flex items-center gap-0.5 text-[10px] font-semibold text-slate-400 transition group-hover:text-brand-600">
            {orderStatusLabel(order)} <ArrowUpRight className="h-3 w-3" />
          </span>
        </div>
      </div>
    </Link>
  );
}

export function OrderMiniRow({ order, to }: { order: OrderSummary; to: string }) {
  return (
    <Link
      to={to}
      className="flex items-center gap-3 rounded-xl border border-transparent px-2.5 py-2.5 transition hover:border-slate-200 hover:bg-slate-50"
    >
      <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-slate-100 text-slate-600">
        <ShopIcon name={order.shopIcon} type={order.shopType} className="h-4 w-4" />
      </span>
      <div className="min-w-0 flex-1">
        <div className="flex items-center justify-between gap-2">
          <p className="truncate text-[12.5px] font-semibold text-navy-900">{order.shopName}</p>
          <StatusBadge status={order.status} type={order.type} />
        </div>
        <p className="mt-0.5 truncate text-[11px] text-slate-500">
          <span className="font-mono">{order.orderNo}</span> · {formatSlot(order.pickupStartsAt)}
        </p>
      </div>
      <p className="shrink-0 text-[12px] font-bold text-navy-900">{money(order.totalCents)}</p>
    </Link>
  );
}

export function OrderCountCard({ count, label }: { count: number; label: string }) {
  return (
    <Card className="flex items-center justify-between p-4">
      <p className="text-[12px] font-semibold text-slate-500">{label}</p>
      <p className="text-lg font-bold text-navy-900">{count}</p>
    </Card>
  );
}

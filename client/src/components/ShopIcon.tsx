import {
  BookOpen,
  Coffee,
  Croissant,
  PenTool,
  Pizza,
  Printer,
  ShoppingBag,
  Store,
  UtensilsCrossed,
  type LucideIcon,
} from 'lucide-react';
import { cn } from './ui';

const SHOP_ICONS: Record<string, LucideIcon> = {
  UtensilsCrossed,
  Printer,
  Coffee,
  Store,
  ShoppingBag,
  Croissant,
  Pizza,
  BookOpen,
  PenTool,
};

export function ShopIcon({
  name,
  className,
  type,
}: {
  name?: string | null;
  className?: string;
  type?: 'canteen' | 'printing';
}) {
  const Icon = (name && SHOP_ICONS[name]) || (type === 'printing' ? Printer : UtensilsCrossed);
  return <Icon className={cn('h-5 w-5', className)} />;
}

export function ProductIcon({ icon, className }: { icon?: string | null; className?: string }) {
  return (
    <span className={cn('flex h-11 w-11 items-center justify-center rounded-xl bg-slate-50 text-[22px] leading-none', className)} aria-hidden="true">
      {icon || '📦'}
    </span>
  );
}

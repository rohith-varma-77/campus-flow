import { QRCodeSVG } from 'qrcode.react';
import { CheckCircle2, Clock3, ShieldCheck } from 'lucide-react';
import { CopyButton, Badge } from './ui';
import { formatDateTime } from '../lib/format';
import { cn } from './ui';

export function QrPass({
  token,
  orderNo,
  status,
  expiresAt,
  usedAt,
  compact = false,
  className,
}: {
  token: string;
  orderNo: string;
  status: string;
  expiresAt: string;
  usedAt?: string | null;
  compact?: boolean;
  className?: string;
}) {
  const used = status === 'used';
  const expired = status === 'expired';

  return (
    <div className={cn('overflow-hidden rounded-2xl border border-slate-200 bg-white', className)}>
      <div className={cn('flex items-center justify-between gap-3 px-5 py-3.5', used ? 'bg-emerald-50' : expired ? 'bg-slate-100' : 'bg-brand-50')}>
        <div className="flex items-center gap-2">
          {used ? <CheckCircle2 className="h-4 w-4 text-emerald-600" /> : <ShieldCheck className="h-4 w-4 text-brand-600" />}
          <div>
            <p className={cn('text-[12px] font-bold', used ? 'text-emerald-800' : 'text-brand-800')}>
              {used ? 'Pickup verified' : expired ? 'Token expired' : 'Pickup pass'}
            </p>
            <p className="text-[10px] font-medium text-slate-500">{orderNo}</p>
          </div>
        </div>
        <Badge tone={used ? 'green' : expired ? 'slate' : 'blue'} dot>
          {used ? 'Used' : expired ? 'Expired' : 'Active'}
        </Badge>
      </div>
      <div className="flex flex-col items-center gap-4 px-5 py-5 sm:flex-row sm:items-center">
        <div className={cn('relative shrink-0 rounded-xl bg-white p-2.5 ring-1 ring-slate-200', (used || expired) && 'opacity-45 grayscale')}>
          <QRCodeSVG value={token} size={compact ? 116 : 148} level="M" />
          <span className="absolute left-1.5 top-1.5 h-3 w-3 rounded-tl-md border-l-2 border-t-2 border-brand-500" />
          <span className="absolute right-1.5 top-1.5 h-3 w-3 rounded-tr-md border-r-2 border-t-2 border-brand-500" />
          <span className="absolute bottom-1.5 left-1.5 h-3 w-3 rounded-bl-md border-b-2 border-l-2 border-brand-500" />
          <span className="absolute bottom-1.5 right-1.5 h-3 w-3 rounded-br-md border-b-2 border-r-2 border-brand-500" />
        </div>
        <div className="min-w-0 flex-1 text-center sm:text-left">
          <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-slate-400">Pickup token</p>
          <p className="mt-1 break-all font-mono text-[15px] font-bold tracking-wide text-navy-900">{token}</p>
          <div className="mt-3 flex flex-wrap items-center justify-center gap-2 sm:justify-start">
            <CopyButton value={token} label="Copy token" />
            <span className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-500">
              <Clock3 className="h-3.5 w-3.5" />
              {used && usedAt ? `Used ${formatDateTime(usedAt)}` : `Valid until ${formatDateTime(expiresAt)}`}
            </span>
          </div>
          <p className="mt-3 text-[11px] leading-relaxed text-slate-500">
            Show this code at the counter. The shop scans it once — duplicate pickups are blocked automatically.
          </p>
        </div>
      </div>
    </div>
  );
}

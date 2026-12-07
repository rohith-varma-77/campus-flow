import { Link, useParams } from 'react-router-dom';
import { ArrowLeft, LifeBuoy } from 'lucide-react';
import { OrderDetailPanel } from '../../components/OrderDetailPanel';

export function StudentOrderDetail() {
  const { id = '' } = useParams();

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link
          to="/app/orders"
          className="inline-flex items-center gap-1.5 rounded-lg text-[12px] font-semibold text-slate-500 transition hover:text-navy-900"
        >
          <ArrowLeft className="h-4 w-4" /> Back to my orders
        </Link>
        <Link
          to="/app/profile?tab=reports"
          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-[11px] font-semibold text-slate-600 shadow-sm transition hover:border-slate-300 hover:text-navy-900"
        >
          <LifeBuoy className="h-3.5 w-3.5" /> Report an issue
        </Link>
      </div>

      <OrderDetailPanel orderId={id} />
    </div>
  );
}

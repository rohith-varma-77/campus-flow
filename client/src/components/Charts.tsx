import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { moneyShort } from '../lib/format';
import type { RushForecast } from '../lib/types';

const AXIS = { fontSize: 10, fill: '#94a3b8', fontWeight: 600 } as const;
const GRID = '#f1f5f9';

function TooltipShell({
  active,
  payload,
  label,
  valuePrefix = '',
  valueSuffix = '',
}: {
  active?: boolean;
  payload?: Array<{ value?: number | string; name?: string; color?: string }>;
  label?: string | number;
  valuePrefix?: string;
  valueSuffix?: string;
}) {
  if (!active || !payload?.length) return null;
  return (
    <div className="rounded-xl border border-slate-200 bg-white px-3 py-2 shadow-lift">
      <p className="text-[10px] font-bold uppercase tracking-wide text-slate-400">{label}</p>
      {payload.map((entry, index) => (
        <p key={index} className="mt-0.5 text-[12px] font-semibold text-navy-900">
          {entry.name ? <span className="mr-1 text-slate-500">{entry.name}</span> : null}
          {valuePrefix}
          {typeof entry.value === 'number' ? entry.value.toLocaleString('en-IN') : entry.value}
          {valueSuffix}
        </p>
      ))}
    </div>
  );
}

export function TrendChart({
  data,
  metric = 'orders',
  height = 220,
  color = '#3B82F6',
}: {
  data: { label: string; orders?: number; revenueCents?: number }[];
  metric?: 'orders' | 'revenueCents';
  height?: number;
  color?: string;
}) {
  const isRevenue = metric === 'revenueCents';
  return (
    <div style={{ height }} className="w-full">
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart data={data} margin={{ top: 8, right: 4, left: isRevenue ? -8 : -22, bottom: 0 }}>
          <defs>
            <linearGradient id={`trend-${metric}`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={color} stopOpacity={0.24} />
              <stop offset="100%" stopColor={color} stopOpacity={0} />
            </linearGradient>
          </defs>
          <CartesianGrid stroke={GRID} vertical={false} />
          <XAxis dataKey="label" tick={AXIS} axisLine={false} tickLine={false} dy={6} />
          <YAxis
            tick={AXIS}
            axisLine={false}
            tickLine={false}
            width={isRevenue ? 58 : 32}
            tickFormatter={(value: number) => (isRevenue ? moneyShort(value) : String(value))}
          />
          <Tooltip
            content={
              <TooltipShell
                valuePrefix={isRevenue ? '₹' : ''}
              />
            }
          />
          <Area
            type="monotone"
            dataKey={metric}
            stroke={color}
            strokeWidth={2.4}
            fill={`url(#trend-${metric})`}
            dot={{ r: 2.5, fill: color, strokeWidth: 0 }}
            activeDot={{ r: 4, fill: color, strokeWidth: 0 }}
            name={isRevenue ? 'Revenue' : 'Orders'}
          />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}

export function MiniBars({
  data,
  color = '#38BDF8',
  height = 90,
  suffix = '',
}: {
  data: { label: string; value: number }[];
  color?: string;
  height?: number;
  suffix?: string;
}) {
  return (
    <div style={{ height }} className="w-full">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} margin={{ top: 4, right: 0, left: 0, bottom: 0 }} barCategoryGap="24%">
          <Tooltip content={<TooltipShell valueSuffix={suffix} />} cursor={{ fill: '#f8fafc' }} />
          <XAxis dataKey="label" hide />
          <YAxis hide />
          <Bar dataKey="value" fill={color} radius={[4, 4, 2, 2]} name="Orders" />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

export function RushChart({ rush, height = 170 }: { rush: RushForecast; height?: number }) {
  return (
    <div>
      <div style={{ height }} className="w-full">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={rush.hourly} margin={{ top: 8, right: 0, left: -28, bottom: 0 }} barCategoryGap="22%">
            <CartesianGrid stroke={GRID} vertical={false} />
            <XAxis dataKey="label" tick={AXIS} axisLine={false} tickLine={false} interval={1} />
            <YAxis tick={AXIS} axisLine={false} tickLine={false} allowDecimals={false} />
            <Tooltip content={<TooltipShell />} cursor={{ fill: '#f8fafc' }} />
            <Bar dataKey="orders" radius={[5, 5, 2, 2]} name="Historical orders">
              {rush.hourly.map((entry, index) => {
                const max = Math.max(1, ...rush.hourly.map((h) => h.orders));
                const ratio = entry.orders / max;
                return <Cell key={index} fill={ratio > 0.75 ? '#F59E0B' : ratio > 0.4 ? '#3B82F6' : '#BAE6FD'} />;
              })}
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      </div>
      <p className="mt-2 flex items-center gap-1.5 text-[10px] font-medium leading-relaxed text-slate-400">
        <span className="rounded bg-slate-100 px-1.5 py-0.5 font-bold uppercase tracking-wide text-slate-500">Heuristic</span>
        {rush.methodology}
      </p>
    </div>
  );
}

export function StatusPie({
  data,
  height = 170,
}: {
  data: { name: string; value: number; color: string }[];
  height?: number;
}) {
  const total = data.reduce((sum, entry) => sum + entry.value, 0);
  if (!total) {
    return (
      <div className="flex items-center justify-center text-center text-xs text-slate-400" style={{ height }}>
        No orders yet today
      </div>
    );
  }
  return (
    <div style={{ height }} className="w-full">
      <ResponsiveContainer width="100%" height="100%">
        <PieChart>
          <Pie data={data} dataKey="value" nameKey="name" innerRadius="62%" outerRadius="90%" paddingAngle={3} strokeWidth={0}>
            {data.map((entry) => (
              <Cell key={entry.name} fill={entry.color} />
            ))}
          </Pie>
          <Tooltip content={<TooltipShell />} />
        </PieChart>
      </ResponsiveContainer>
    </div>
  );
}

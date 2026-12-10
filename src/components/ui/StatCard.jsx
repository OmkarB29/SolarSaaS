import React from 'react';
import { ArrowUpRight, ArrowDownRight } from 'lucide-react';

const StatCard = ({
  title,
  value,
  unit,
  icon,
  trend,
  trendUp = true,
  colorClass,
  className = '',
  style,
}) => (
  <div
    style={style}
    className={`animate-dash-enter group relative overflow-hidden rounded-2xl border border-slate-200/80 bg-white p-5 shadow-[0_8px_28px_-14px_rgba(11,20,36,0.08)] transition-all duration-300 hover:-translate-y-1 hover:border-[#F5A623]/45 hover:shadow-[0_18px_38px_-14px_rgba(11,20,36,0.14)] sm:p-6 ${className}`}
  >
    {/* Subtle top-edge golden-to-green highlight on hover */}
    <div
      className="pointer-events-none absolute inset-x-0 top-0 h-[2px] bg-gradient-to-r from-[#F5A623] via-[#FFC857] to-[#10B981] opacity-0 transition-opacity duration-300 group-hover:opacity-100"
      aria-hidden="true"
    />

    <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
      <div
        className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl transition-transform duration-300 group-hover:scale-105 ${colorClass}`}
      >
        {React.createElement(icon, { size: 21, strokeWidth: 2 })}
      </div>
      {trend && (
        <div
          className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-semibold leading-tight ${
            trendUp
              ? 'bg-emerald-50 text-[#10B981] ring-1 ring-emerald-200/60'
              : 'bg-rose-50 text-rose-600 ring-1 ring-rose-200/60'
          }`}
          title={trend}
        >
          {trendUp ? <ArrowUpRight size={13} className="shrink-0" /> : <ArrowDownRight size={13} className="shrink-0" />}
          <span>{trend}</span>
        </div>
      )}
    </div>

    <div className="space-y-1">
      <h3 className="text-[13px] font-medium text-[#64748B]">{title}</h3>
      <div className="flex items-baseline gap-1.5">
        <span className="font-display text-2xl font-extrabold tracking-tight text-[#172033] tabular-nums sm:text-[26px]">
          {value}
        </span>
        {unit && <span className="text-sm font-semibold text-[#64748B]">{unit}</span>}
      </div>
    </div>
  </div>
);

export default StatCard;

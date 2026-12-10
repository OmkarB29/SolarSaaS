import React from 'react';
import { ResponsiveContainer } from 'recharts';

const formatTooltipValue = (value, maximumFractionDigits = 1) =>
  typeof value === 'number'
    ? new Intl.NumberFormat('en-IN', { maximumFractionDigits }).format(value)
    : value;

export const ChartContainer = ({ children, height = 'h-72', className = '' }) => (
  <div className={`${height} w-full ${className}`}>
    <ResponsiveContainer width="100%" height="100%">
      {children}
    </ResponsiveContainer>
  </div>
);

export const SolarChartTooltip = ({
  active,
  payload,
  label,
  unit = '',
  prefix = '',
  labelFormatter,
}) => {
  if (!active || !payload?.length) return null;

  const displayLabel = labelFormatter ? labelFormatter(label, payload) : label;

  return (
    <div className="rounded-xl border border-[#F5A623]/25 bg-[#0B1424]/95 px-3.5 py-2.5 text-xs text-white shadow-[0_14px_30px_-10px_rgba(11,20,36,0.6)] backdrop-blur-md">
      <div className="mb-1.5 font-display text-[11px] font-bold uppercase tracking-wider text-[#FFC857]">
        {displayLabel}
      </div>
      <div className="space-y-1">
        {payload.map((entry, idx) => (
          <div key={idx} className="flex items-center justify-between gap-4">
            <span className="flex items-center gap-1.5 text-slate-300">
              <span
                className="h-2 w-2 rounded-full"
                style={{ backgroundColor: entry.color || '#F5A623' }}
              />
              <span className="capitalize">{entry.name}</span>
            </span>
            <span className="font-display font-bold text-white tabular-nums">
              {prefix}
              {formatTooltipValue(entry.value)}
              {unit}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
};

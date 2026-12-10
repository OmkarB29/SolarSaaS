import React from 'react';

export const Card = ({ children, className = '' }) => (
  <div
    className={`relative rounded-2xl border border-slate-200/80 bg-white p-6 shadow-[0_8px_28px_-14px_rgba(11,20,36,0.08)] transition-all duration-300 ${className}`}
  >
    {children}
  </div>
);

export const CardHeader = ({ title, subtitle, action, className = '' }) => (
  <div className={`mb-6 flex flex-wrap items-center justify-between gap-4 ${className}`}>
    <div>
      <h3 className="font-display text-lg font-bold tracking-tight text-[#172033]">{title}</h3>
      {subtitle && <p className="mt-1 text-sm text-[#64748B]">{subtitle}</p>}
    </div>
    {action && <div className="shrink-0">{action}</div>}
  </div>
);

export const CardContent = ({ children, className = '' }) => (
  <div className={`px-6 pb-6 ${className}`}>{children}</div>
);

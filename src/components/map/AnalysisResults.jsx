import React from 'react';
import { AlertCircle, Banknote, CloudSun, Leaf, PanelsTopLeft, TrendingUp, Zap } from 'lucide-react';
import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { SolarChartTooltip } from '../ui/Chart';
import { useLanguage } from '../../context/LanguageContext';

const formatNumber = (value, digits = 0) =>
  value === null || value === undefined
    ? '-'
    : new Intl.NumberFormat('en-IN', { maximumFractionDigits: digits }).format(value);
const formatCurrency = (value) =>
  new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 0,
  }).format(value);

const AnalysisResults = ({ results }) => {
  const { t } = useLanguage();

  if (!results) return null;

  const metricCards = [
    { key: 'monthlyGeneration', label: t('monthlyGeneration'), unit: 'kWh', icon: Zap, tone: 'bg-amber-50 text-[#F5A623] ring-1 ring-amber-200/70' },
    { key: 'installationCost', label: t('installationCost'), unit: '', icon: Banknote, tone: 'bg-sky-50 text-sky-600 ring-1 ring-sky-200/70' },
    { key: 'roi', label: t('projectedRoi'), unit: '%', icon: TrendingUp, tone: 'bg-emerald-50 text-[#10B981] ring-1 ring-emerald-200/70' },
    { key: 'co2Reduction', label: t('co2Reduction'), unit: 'kg/yr', icon: Leaf, tone: 'bg-emerald-50 text-[#10B981] ring-1 ring-emerald-200/70' },
  ];

  const formatValue = (key, value) => {
    if (key === 'installationCost') return formatCurrency(value);
    return formatNumber(value);
  };

  const weather = results.weather;

  return (
    <div className="space-y-6">
      {results.weatherWarning && (
        <div className="rounded-xl border border-amber-200/80 bg-amber-50 px-4 py-3 text-sm font-medium text-amber-800">
          <div className="flex items-center gap-2">
            <AlertCircle size={16} className="shrink-0 text-[#F5A623]" />
            <span>{results.weatherWarning}</span>
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-4">
        {metricCards.map((item) => {
          const Icon = item.icon;

          return (
            <div
              key={item.key}
              className="group relative overflow-hidden rounded-2xl border border-slate-200/80 bg-white p-5 shadow-[0_8px_28px_-14px_rgba(11,20,36,0.08)] transition-all duration-300 hover:-translate-y-0.5 hover:border-[#F5A623]/45 hover:shadow-[0_16px_34px_-14px_rgba(11,20,36,0.12)]"
            >
              <div className="pointer-events-none absolute inset-x-0 top-0 h-[2px] bg-gradient-to-r from-[#F5A623] via-[#FFC857] to-[#10B981] opacity-0 transition-opacity duration-300 group-hover:opacity-100" />
              <div className="mb-4 flex items-center justify-between gap-2">
                <div className={`flex h-11 w-11 items-center justify-center rounded-xl ${item.tone}`}>
                  <Icon size={21} />
                </div>
                <span className="rounded-full border border-slate-200/80 bg-[#F5F7FB] px-2.5 py-1 text-[11px] font-semibold text-[#64748B]">
                  {t('liveEstimate')}
                </span>
              </div>
              <p className="text-[13px] font-medium text-[#64748B]">{item.label}</p>
              <div className="mt-1 flex flex-wrap items-baseline gap-x-1.5 gap-y-0.5">
                <span className="break-all font-display text-xl font-extrabold tracking-tight text-[#172033] tabular-nums sm:text-2xl">
                  {formatValue(item.key, results[item.key])}
                </span>
                {item.unit && <span className="shrink-0 text-sm font-semibold text-[#64748B]">{item.unit}</span>}
              </div>

              {item.key === 'installationCost' && (
                <p className="mt-2 inline-flex items-center gap-1 rounded-md border border-sky-200/70 bg-sky-50/80 px-2 py-0.5 text-[11px] font-semibold text-sky-800 tabular-nums">
                  <span>₹{results.costPerKw ? results.costPerKw.toLocaleString('en-IN') : '30,000'}/kW</span>
                  <span>•</span>
                  <span>{results.pricingTier || 'C&I Commercial'}</span>
                </p>
              )}

              {item.key === 'roi' && results.paybackPeriod && (
                <p className="mt-2 inline-block rounded-md border border-emerald-200/70 bg-emerald-50/80 px-2 py-0.5 text-[11px] font-semibold text-emerald-700 tabular-nums">
                  {t('paybackPeriod')}: ~{results.paybackPeriod} {t('paybackPeriod')?.includes('वर्ष') ? 'वर्षे' : (t('paybackPeriod')?.includes('ವರ್ಷ') ? 'ವರ್ಷಗಳು' : 'years')}
                </p>
              )}
            </div>
          );
        })}
      </div>

      {weather && (
        <div className="rounded-2xl border border-slate-200/80 bg-white p-6 shadow-[0_8px_28px_-14px_rgba(11,20,36,0.08)]">
          <div className="mb-5 flex items-center gap-3">
            <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-sky-50 text-sky-600 ring-1 ring-sky-200/70">
              <CloudSun size={21} />
            </div>
            <div>
              <h3 className="font-display text-lg font-bold tracking-tight text-[#172033]">{t('liveWeatherAdj')}</h3>
              <p className="text-sm text-[#64748B]">{t('openMeteoConditions')}</p>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-5">
            <div className="rounded-xl border border-slate-100 bg-[#F5F7FB]/80 p-3.5">
              <p className="text-xs font-medium text-[#64748B]">{t('temperature')}</p>
              <p className="mt-1 font-display text-xl font-bold text-[#172033] tabular-nums">
                {formatNumber(weather.temperature, 1)} <span className="text-xs font-semibold text-[#64748B]">°C</span>
              </p>
            </div>
            <div className="rounded-xl border border-slate-100 bg-[#F5F7FB]/80 p-3.5">
              <p className="text-xs font-medium text-[#64748B]">{t('cloudCover')}</p>
              <p className="mt-1 font-display text-xl font-bold text-[#172033] tabular-nums">
                {formatNumber(weather.cloudCover)} <span className="text-xs font-semibold text-[#64748B]">%</span>
              </p>
            </div>
            <div className="rounded-xl border border-slate-100 bg-[#F5F7FB]/80 p-3.5">
              <p className="text-xs font-medium text-[#64748B]">{t('sunshineHours')}</p>
              <p className="mt-1 font-display text-xl font-bold text-[#172033] tabular-nums">{formatNumber(weather.sunshineHours, 1)}</p>
            </div>
            <div className="rounded-xl border border-slate-100 bg-[#F5F7FB]/80 p-3.5">
              <p className="text-xs font-medium text-[#64748B]">{t('details')}</p>
              <p className="mt-1 font-display text-base font-bold text-[#172033]">{weather.weatherSummary}</p>
            </div>
            <div className="col-span-2 rounded-xl border border-emerald-200/70 bg-emerald-50/50 p-3.5 sm:col-span-1">
              <p className="text-xs font-medium text-[#64748B]">{t('weatherImpact')}</p>
              <p className="mt-1 font-display text-xl font-bold text-[#172033] tabular-nums">
                {formatNumber(results.weatherAdjustedMonthlyGeneration)} <span className="text-xs font-semibold text-[#64748B]">kWh/mo</span>
              </p>
              <p className="mt-0.5 text-xs font-semibold text-[#10B981] tabular-nums">
                {results.weatherAdjustmentPercent > 0 ? '+' : ''}{results.weatherAdjustmentPercent}% vs base
              </p>
            </div>
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-[1.5fr_0.8fr]">
        <div className="overflow-hidden rounded-2xl border border-slate-200/80 bg-white shadow-[0_8px_28px_-14px_rgba(11,20,36,0.08)]">
          <div className="pointer-events-none relative h-0.5 w-full overflow-hidden bg-slate-100">
            <div className="animate-dash-shimmer h-full w-1/3 bg-gradient-to-r from-transparent via-[#F5A623] to-transparent" />
          </div>
          <div className="p-6">
            <div className="mb-5 flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="font-display text-lg font-bold tracking-tight text-[#172033]">{t('monthlyEnergyGeneration')}</h3>
                <p className="text-sm text-[#64748B]">{t('systemAnalysisSubtitle')}</p>
              </div>
              <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-200/80 bg-amber-50/80 px-2.5 py-1 text-[11px] font-semibold text-amber-800">
                <span className="h-1.5 w-1.5 rounded-full bg-[#F5A623]" />
                kWh Yield
              </span>
            </div>
            <div className="h-72">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={results.monthlySeries}>
                  <defs>
                    <linearGradient id="generationGradient" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#F5A623" stopOpacity={0.36} />
                      <stop offset="95%" stopColor="#F5A623" stopOpacity={0.02} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#E2E8F0" />
                  <XAxis dataKey="month" axisLine={false} tickLine={false} tick={{ fill: '#64748B', fontSize: 12 }} />
                  <YAxis
                    width={54}
                    axisLine={false}
                    tickLine={false}
                    tick={{ fill: '#64748B', fontSize: 12 }}
                    tickFormatter={(v) =>
                      v >= 1_000_000
                        ? `${(v / 1_000_000).toFixed(1).replace(/\.0$/, '')}M`
                        : v >= 1_000
                        ? `${(v / 1_000).toFixed(0)}k`
                        : v
                    }
                  />
                  <Tooltip content={<SolarChartTooltip unit=" kWh" />} />
                  <Area
                    type="monotone"
                    dataKey="generation"
                    name="Generation"
                    stroke="#F5A623"
                    strokeWidth={3}
                    fill="url(#generationGradient)"
                    activeDot={{ r: 6, fill: '#FFC857', stroke: '#0B1424', strokeWidth: 2 }}
                  />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          </div>
        </div>

        <div className="relative overflow-hidden rounded-2xl border border-slate-800/80 bg-gradient-to-b from-[#0B1424] to-[#101E32] p-6 text-white shadow-[0_20px_44px_-20px_rgba(11,20,36,0.55)]">
          <div className="pointer-events-none absolute -right-12 -top-12 h-36 w-36 rounded-full bg-[#F5A623]/12 blur-2xl" />
          <div className="relative z-10 mb-6 flex items-center gap-3">
            <div className="flex h-11 w-11 items-center justify-center rounded-xl border border-[#F5A623]/30 bg-[#F5A623]/15 text-[#FFC857]">
              <PanelsTopLeft size={21} />
            </div>
            <div>
              <h3 className="font-display text-lg font-bold">{t('dynamicSystemDesign')}</h3>
              <p className="text-xs text-slate-400">{t('usableArea')}</p>
            </div>
          </div>
          <div className="relative z-10 space-y-4 text-sm">
            <div className="flex justify-between border-b border-white/10 pb-3">
              <span className="text-slate-400">{t('estPanelCount')}</span>
              <span className="font-display font-bold text-white tabular-nums">{formatNumber(results.panels)}</span>
            </div>
            <div className="flex justify-between border-b border-white/10 pb-3">
              <span className="text-slate-400">{t('annualGeneration')}</span>
              <span className="font-display font-bold text-[#FFC857] tabular-nums">{formatNumber(results.yearlyGeneration)} kWh</span>
            </div>
            {'weatherAdjustedYearlyGeneration' in results && (
              <div className="flex justify-between border-b border-white/10 pb-3">
                <span className="text-slate-400">{t('liveWeatherAdj')}</span>
                <span className="font-display font-bold text-white tabular-nums">{formatNumber(results.weatherAdjustedYearlyGeneration)} kWh</span>
              </div>
            )}
            <div className="flex justify-between border-b border-white/10 pb-3">
              <span className="text-slate-400">{t('annualSavings')}</span>
              <span className="font-display font-bold text-[#10B981] tabular-nums">{formatCurrency(results.yearlySavings)}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-400">{t('paybackPeriod')}</span>
              <span className="font-display font-bold text-white tabular-nums">
                {results.paybackPeriod} {t('paybackPeriod')?.includes('वर्ष') ? 'वर्ष' : 'years'}
              </span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

export default AnalysisResults;

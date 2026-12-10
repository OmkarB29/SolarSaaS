import React, { useState, useEffect, useMemo } from 'react';
import {
  Sun,
  CloudSun,
  Cloud,
  CloudRain,
  CloudLightning,
  Zap,
  Banknote,
  TrendingUp,
  Gauge,
  CalendarDays,
} from 'lucide-react';
import {
  AreaChart,
  Area,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
} from 'recharts';
import { Card } from '../ui/Card';
import { SolarChartTooltip } from '../ui/Chart';
import { getForecast } from '../../services/forecastService';

const getWeatherIcon = (type) => {
  switch (type?.toLowerCase()) {
    case 'sunny':
      return <Sun size={16} className="text-[#F5A623]" />;
    case 'partly cloudy':
      return <CloudSun size={16} className="text-amber-500" />;
    case 'cloudy':
      return <Cloud size={16} className="text-slate-400" />;
    case 'rain':
      return <CloudRain size={16} className="text-sky-500" />;
    case 'heavy rain':
      return <CloudLightning size={16} className="text-indigo-500" />;
    default:
      return <Sun size={16} className="text-[#F5A623]" />;
  }
};

const getWeatherBadgeClass = (type) => {
  switch (type?.toLowerCase()) {
    case 'sunny':
      return 'border-amber-200/80 bg-amber-50/90 text-amber-800';
    case 'partly cloudy':
      return 'border-orange-200/80 bg-orange-50/90 text-orange-800';
    case 'cloudy':
      return 'border-slate-200 bg-slate-100 text-slate-700';
    case 'rain':
      return 'border-sky-200/80 bg-sky-50 text-sky-700';
    case 'heavy rain':
      return 'border-indigo-200/80 bg-indigo-50 text-indigo-700';
    default:
      return 'border-amber-200/80 bg-amber-50/90 text-amber-800';
  }
};

const ForecastSection = ({ analysis, lat = 18.5204, lon = 73.8567 }) => {
  const [forecastData, setForecastData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [activeChart, setActiveChart] = useState('energy'); // 'energy', 'impact', 'savings'

  const effectiveLat = analysis?.latitude || lat;
  const effectiveLon = analysis?.longitude || lon;
  const effectiveId = analysis?.id || null;

  useEffect(() => {
    let isMounted = true;
    const loadForecast = async () => {
      setLoading(true);
      try {
        const data = await getForecast(effectiveLat, effectiveLon, effectiveId);
        if (isMounted) {
          setForecastData(data);
        }
      } catch (err) {
        console.error('Failed to load 10-day forecast:', err);
      } finally {
        if (isMounted) setLoading(false);
      }
    };

    loadForecast();
    return () => {
      isMounted = false;
    };
  }, [effectiveLat, effectiveLon, effectiveId]);

  const items = useMemo(() => forecastData?.forecast || [], [forecastData]);

  // Summary Metrics
  const summary = useMemo(() => {
    if (!items.length) {
      return { totalEnergy: 0, avgDaily: 0, totalSavings: 0, avgImpact: 100 };
    }
    const totalGen = items.reduce((sum, d) => sum + (d.predictedGeneration || 0), 0);
    const totalSav = items.reduce((sum, d) => sum + (d.predictedSavings || 0), 0);
    const avgGen = totalGen / items.length;

    // Theoretical max if 100% sunny
    const baseDailyGen = (forecastData?.baseGeneration || totalGen * 36.5) / 365.0;
    const impact = baseDailyGen > 0 ? (avgGen / baseDailyGen) * 100 : 92.5;

    return {
      totalEnergy: Math.round(totalGen * 10) / 10,
      avgDaily: Math.round(avgGen * 10) / 10,
      totalSavings: Math.round(totalSav),
      avgImpact: Math.min(100, Math.round(impact * 10) / 10),
    };
  }, [items, forecastData]);

  // Chart preparation
  const chartData = useMemo(() => {
    const baseDailyGen = (forecastData?.baseGeneration || 1000) / 365.0;
    return items.map((item) => {
      const parts = item.date.split('-');
      const shortDate = parts.length === 3 ? `${parts[1]}/${parts[2]}` : item.date;
      const efficiency =
        baseDailyGen > 0
          ? Math.min(100, Math.round((item.predictedGeneration / baseDailyGen) * 100))
          : Math.round(100 - (item.cloudCover || 0) * 0.4);

      return {
        date: shortDate,
        fullDate: item.date,
        energy: item.predictedGeneration,
        savings: item.predictedSavings,
        weather: item.weather,
        impact: efficiency,
        temperature: item.temperature,
      };
    });
  }, [items, forecastData]);

  if (loading) {
    return (
      <Card className="p-8">
        <div className="flex flex-col items-center justify-center space-y-3">
          <div className="h-8 w-8 animate-spin rounded-full border-4 border-[#F5A623] border-t-transparent" />
          <p className="text-sm font-medium text-[#64748B]">
            Querying NASA POWER & Open-Meteo 10-Day Solar Forecast...
          </p>
        </div>
      </Card>
    );
  }

  return (
    <div className="space-y-5">
      {/* Section Header */}
      <div className="flex flex-col justify-between gap-4 border-b border-slate-200/80 pb-4 xl:flex-row xl:items-center">
        <div>
          <div className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-amber-50 text-[#F5A623] ring-1 ring-amber-200/70">
              <CalendarDays size={19} />
            </span>
            <h2 className="font-display text-xl font-bold tracking-tight text-[#172033]">
              10-Day Solar Energy & Weather Forecast
            </h2>
          </div>
          <p className="mt-1.5 text-sm text-[#64748B]">
            Dynamic solar yield projection based on live satellite weather forecasts & rooftop solar specs
          </p>
        </div>

        <div className="inline-flex w-fit shrink-0 flex-wrap items-center gap-1 rounded-xl border border-slate-200/80 bg-white p-1 shadow-sm">
          <button
            type="button"
            onClick={() => setActiveChart('energy')}
            className={`cursor-pointer whitespace-nowrap rounded-lg px-3 py-1.5 text-xs font-semibold transition-all ${
              activeChart === 'energy'
                ? 'bg-[#0B1424] text-white shadow-sm'
                : 'text-[#64748B] hover:text-[#172033]'
            }`}
          >
            Energy Output
          </button>
          <button
            type="button"
            onClick={() => setActiveChart('impact')}
            className={`cursor-pointer whitespace-nowrap rounded-lg px-3 py-1.5 text-xs font-semibold transition-all ${
              activeChart === 'impact'
                ? 'bg-[#0B1424] text-white shadow-sm'
                : 'text-[#64748B] hover:text-[#172033]'
            }`}
          >
            Weather Impact %
          </button>
          <button
            type="button"
            onClick={() => setActiveChart('savings')}
            className={`cursor-pointer whitespace-nowrap rounded-lg px-3 py-1.5 text-xs font-semibold transition-all ${
              activeChart === 'savings'
                ? 'bg-[#0B1424] text-white shadow-sm'
                : 'text-[#64748B] hover:text-[#172033]'
            }`}
          >
            Projected Savings
          </button>
        </div>
      </div>

      {/* 4 Forecast Summary Cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="group relative overflow-hidden rounded-2xl border border-slate-200/80 bg-white p-5 shadow-[0_8px_28px_-14px_rgba(11,20,36,0.08)] transition-all duration-300 hover:-translate-y-0.5 hover:border-[#F5A623]/45 hover:shadow-[0_16px_34px_-14px_rgba(11,20,36,0.12)]">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold uppercase tracking-wider text-[#64748B]">
              Total Forecast Energy
            </span>
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-amber-50 text-[#F5A623] ring-1 ring-amber-200/70">
              <Zap size={18} />
            </div>
          </div>
          <div className="mt-3 flex items-baseline gap-1.5">
            <span className="font-display text-2xl font-extrabold tracking-tight text-[#172033] tabular-nums">
              {summary.totalEnergy.toLocaleString('en-IN')}
            </span>
            <span className="text-xs font-semibold text-[#64748B]">kWh (10 days)</span>
          </div>
          <p className="mt-1.5 text-xs font-medium text-amber-700/90">Sum of projected generation</p>
        </div>

        <div className="group relative overflow-hidden rounded-2xl border border-slate-200/80 bg-white p-5 shadow-[0_8px_28px_-14px_rgba(11,20,36,0.08)] transition-all duration-300 hover:-translate-y-0.5 hover:border-sky-300 hover:shadow-[0_16px_34px_-14px_rgba(11,20,36,0.12)]">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold uppercase tracking-wider text-[#64748B]">
              Average Daily Energy
            </span>
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-sky-50 text-sky-600 ring-1 ring-sky-200/70">
              <TrendingUp size={18} />
            </div>
          </div>
          <div className="mt-3 flex items-baseline gap-1.5">
            <span className="font-display text-2xl font-extrabold tracking-tight text-[#172033] tabular-nums">
              {summary.avgDaily.toLocaleString('en-IN')}
            </span>
            <span className="text-xs font-semibold text-[#64748B]">kWh / day</span>
          </div>
          <p className="mt-1.5 text-xs font-medium text-sky-700/90">Average daily rooftop yield</p>
        </div>

        <div className="group relative overflow-hidden rounded-2xl border border-slate-200/80 bg-white p-5 shadow-[0_8px_28px_-14px_rgba(11,20,36,0.08)] transition-all duration-300 hover:-translate-y-0.5 hover:border-[#10B981]/50 hover:shadow-[0_16px_34px_-14px_rgba(11,20,36,0.12)]">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold uppercase tracking-wider text-[#64748B]">
              Expected Savings
            </span>
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-50 text-[#10B981] ring-1 ring-emerald-200/70">
              <Banknote size={18} />
            </div>
          </div>
          <div className="mt-3 flex items-baseline gap-1.5">
            <span className="font-display text-2xl font-extrabold tracking-tight text-[#172033] tabular-nums">
              ₹{summary.totalSavings.toLocaleString('en-IN')}
            </span>
            <span className="text-xs font-semibold text-[#64748B]">estimated</span>
          </div>
          <p className="mt-1.5 text-xs font-medium text-emerald-700/90">Based on benchmark ₹8.5/kWh</p>
        </div>

        <div className="group relative overflow-hidden rounded-2xl border border-slate-200/80 bg-white p-5 shadow-[0_8px_28px_-14px_rgba(11,20,36,0.08)] transition-all duration-300 hover:-translate-y-0.5 hover:border-indigo-300 hover:shadow-[0_16px_34px_-14px_rgba(11,20,36,0.12)]">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold uppercase tracking-wider text-[#64748B]">
              Weather Efficiency
            </span>
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-indigo-50 text-indigo-600 ring-1 ring-indigo-200/70">
              <Gauge size={18} />
            </div>
          </div>
          <div className="mt-3 flex items-baseline gap-1.5">
            <span className="font-display text-2xl font-extrabold tracking-tight text-[#172033] tabular-nums">
              {summary.avgImpact}%
            </span>
            <span className="text-xs font-semibold text-[#64748B]">of peak potential</span>
          </div>
          <p className="mt-1.5 text-xs font-medium text-indigo-700/90">
            Adjusted for cloud & precipitation
          </p>
        </div>
      </div>

      {/* Forecast Chart Card */}
      <Card className="overflow-hidden p-0">
        <div className="pointer-events-none relative h-0.5 w-full overflow-hidden bg-slate-100">
          <div className="animate-dash-shimmer h-full w-1/3 bg-gradient-to-r from-transparent via-[#F5A623] to-transparent" />
        </div>
        <div className="p-6">
          <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="font-display text-lg font-bold tracking-tight text-[#172033]">
                {activeChart === 'energy' && '10-Day Solar Energy Yield Trend (kWh)'}
                {activeChart === 'impact' && 'Weather Efficiency & Cloud Impact Factor (%)'}
                {activeChart === 'savings' && 'Projected Daily Monetary Savings (₹)'}
              </h3>
              <p className="mt-0.5 text-xs text-[#64748B]">
                Daily breakdown across the 10-day forecast window
              </p>
            </div>
            <span className="inline-flex items-center gap-1.5 rounded-full border border-slate-200/80 bg-[#F5F7FB] px-2.5 py-1 text-[11px] font-semibold text-[#64748B]">
              Open-Meteo & NASA POWER
            </span>
          </div>

          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              {activeChart === 'energy' ? (
                <AreaChart data={chartData} margin={{ top: 10, right: 10, left: -16, bottom: 0 }}>
                  <defs>
                    <linearGradient id="energyGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#F5A623" stopOpacity={0.38} />
                      <stop offset="95%" stopColor="#F5A623" stopOpacity={0.02} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#E2E8F0" />
                  <XAxis
                    dataKey="date"
                    axisLine={false}
                    tickLine={false}
                    tick={{ fill: '#64748B', fontSize: 12 }}
                  />
                  <YAxis
                    axisLine={false}
                    tickLine={false}
                    tick={{ fill: '#64748B', fontSize: 12 }}
                  />
                  <Tooltip
                    content={
                      <SolarChartTooltip
                        unit=" kWh"
                        labelFormatter={(label, payload) => payload?.[0]?.payload?.fullDate || label}
                      />
                    }
                  />
                  <Area
                    type="monotone"
                    dataKey="energy"
                    name="Predicted Energy"
                    stroke="#F5A623"
                    strokeWidth={3}
                    fillOpacity={1}
                    fill="url(#energyGrad)"
                    activeDot={{ r: 6, fill: '#FFC857', stroke: '#0B1424', strokeWidth: 2 }}
                  />
                </AreaChart>
              ) : activeChart === 'impact' ? (
                <BarChart data={chartData} margin={{ top: 10, right: 10, left: -16, bottom: 0 }}>
                  <defs>
                    <linearGradient id="impactBarGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="#818CF8" stopOpacity={1} />
                      <stop offset="100%" stopColor="#4F46E5" stopOpacity={0.85} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#E2E8F0" />
                  <XAxis
                    dataKey="date"
                    axisLine={false}
                    tickLine={false}
                    tick={{ fill: '#64748B', fontSize: 12 }}
                  />
                  <YAxis
                    domain={[0, 100]}
                    axisLine={false}
                    tickLine={false}
                    tick={{ fill: '#64748B', fontSize: 12 }}
                  />
                  <Tooltip
                    cursor={{ fill: 'rgba(99, 102, 241, 0.08)', radius: 8 }}
                    content={
                      <SolarChartTooltip
                        unit="%"
                        labelFormatter={(label, payload) => payload?.[0]?.payload?.fullDate || label}
                      />
                    }
                  />
                  <Bar
                    dataKey="impact"
                    name="Solar Efficiency"
                    fill="url(#impactBarGrad)"
                    radius={[7, 7, 2, 2]}
                    barSize={28}
                  />
                </BarChart>
              ) : (
                <BarChart data={chartData} margin={{ top: 10, right: 10, left: -16, bottom: 0 }}>
                  <defs>
                    <linearGradient id="savingsBarGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="#34D399" stopOpacity={1} />
                      <stop offset="100%" stopColor="#10B981" stopOpacity={0.85} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#E2E8F0" />
                  <XAxis
                    dataKey="date"
                    axisLine={false}
                    tickLine={false}
                    tick={{ fill: '#64748B', fontSize: 12 }}
                  />
                  <YAxis
                    axisLine={false}
                    tickLine={false}
                    tick={{ fill: '#64748B', fontSize: 12 }}
                  />
                  <Tooltip
                    cursor={{ fill: 'rgba(16, 185, 129, 0.08)', radius: 8 }}
                    content={
                      <SolarChartTooltip
                        prefix="₹"
                        labelFormatter={(label, payload) => payload?.[0]?.payload?.fullDate || label}
                      />
                    }
                  />
                  <Bar
                    dataKey="savings"
                    name="Projected Savings"
                    fill="url(#savingsBarGrad)"
                    radius={[7, 7, 2, 2]}
                    barSize={28}
                  />
                </BarChart>
              )}
            </ResponsiveContainer>
          </div>
        </div>
      </Card>

      {/* Forecast Data Table */}
      <Card className="overflow-hidden p-0">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200/80 bg-[#F5F7FB]/80 px-6 py-4">
          <h3 className="font-display text-sm font-bold text-[#172033]">
            Detailed 10-Day Solar Projection Table
          </h3>
          <span className="text-xs font-medium text-[#64748B]">
            Source: Open-Meteo & NASA POWER
          </span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-slate-200/80 bg-[#F5F7FB] text-[11px] font-bold uppercase tracking-wider text-[#64748B]">
              <tr>
                <th className="px-5 py-3">Date</th>
                <th className="px-5 py-3">Weather</th>
                <th className="px-5 py-3 text-right">Temp (°C)</th>
                <th className="px-5 py-3 text-right">Cloud Cover</th>
                <th className="px-5 py-3 text-right">Sunshine Hours</th>
                <th className="px-5 py-3 text-right font-bold text-amber-700">Predicted Energy</th>
                <th className="px-5 py-3 text-right font-bold text-emerald-700">Predicted Savings</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-[#172033]">
              {items.map((day, idx) => (
                <tr key={day.date || idx} className="transition-colors hover:bg-[#F5F7FB]/80">
                  <td className="whitespace-nowrap px-5 py-3.5 font-medium text-[#172033] tabular-nums">
                    {day.date}
                  </td>
                  <td className="whitespace-nowrap px-5 py-3.5">
                    <span
                      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-semibold ${getWeatherBadgeClass(
                        day.weather
                      )}`}
                    >
                      {getWeatherIcon(day.weather)}
                      <span>{day.weather}</span>
                    </span>
                  </td>
                  <td className="px-5 py-3.5 text-right font-medium tabular-nums">
                    {day.temperature != null ? `${day.temperature}°` : '--'}
                  </td>
                  <td className="px-5 py-3.5 text-right text-[#64748B] tabular-nums">
                    {day.cloudCover != null ? `${Math.round(day.cloudCover)}%` : '--'}
                  </td>
                  <td className="px-5 py-3.5 text-right font-medium text-[#172033] tabular-nums">
                    {day.sunshineHours != null ? `${day.sunshineHours} hrs` : '--'}
                  </td>
                  <td className="px-5 py-3.5 text-right font-bold text-amber-700 tabular-nums">
                    {day.predictedGeneration != null
                      ? `${day.predictedGeneration.toFixed(1)} kWh`
                      : '--'}
                  </td>
                  <td className="px-5 py-3.5 text-right font-bold text-[#10B981] tabular-nums">
                    {day.predictedSavings != null ? `₹${day.predictedSavings.toFixed(1)}` : '--'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
};

export default ForecastSection;

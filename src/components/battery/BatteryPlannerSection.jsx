import React, { useState, useEffect, useMemo } from 'react';
import {
  BatteryCharging,
  Clock,
  Layers,
  ArrowUpRight,
  ArrowDownRight,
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
  Legend,
} from 'recharts';
import { Card } from '../ui/Card';
import { SolarChartTooltip } from '../ui/Chart';
import { getBatteryPlan } from '../../services/batteryService';

const getStatusBadge = (status) => {
  switch (status) {
    case 'Charging':
      return 'border-emerald-200/80 bg-emerald-50 text-emerald-700';
    case 'Full / Export':
      return 'border-sky-200/80 bg-sky-50 text-sky-700';
    case 'Discharging':
      return 'border-amber-200/80 bg-amber-50 text-amber-800';
    case 'Empty / Import':
      return 'border-rose-200/80 bg-rose-50 text-rose-700';
    default:
      return 'border-slate-200 bg-slate-100 text-slate-700';
  }
};

const BatteryPlannerSection = ({ analysis, lat = 18.5204, lon = 73.8567 }) => {
  const [selectedCapacity, setSelectedCapacity] = useState(null); // null = use recommended
  const [planData, setPlanData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState('level'); // 'level' or 'surplusDeficit'

  const effectiveLat = analysis?.latitude || lat;
  const effectiveLon = analysis?.longitude || lon;
  const effectiveId = analysis?.id || null;

  useEffect(() => {
    let isMounted = true;
    const fetchPlan = async () => {
      setLoading(true);
      try {
        const data = await getBatteryPlan(effectiveLat, effectiveLon, effectiveId, selectedCapacity);
        if (isMounted) {
          setPlanData(data);
        }
      } catch (err) {
        console.error('Failed to load battery plan:', err);
      } finally {
        if (isMounted) setLoading(false);
      }
    };

    fetchPlan();
    return () => {
      isMounted = false;
    };
  }, [effectiveLat, effectiveLon, effectiveId, selectedCapacity]);

  const simulation = useMemo(() => planData?.dailySimulation || [], [planData]);

  const chartData = useMemo(() => {
    return simulation.map((item) => {
      const parts = item.date.split('-');
      const shortDate = parts.length === 3 ? `${parts[1]}/${parts[2]}` : item.date;
      return {
        date: shortDate,
        fullDate: item.date,
        batteryLevel: item.batteryLevel,
        batterySoc: item.batterySoc,
        generation: item.generation,
        consumption: item.consumption,
        surplus: item.surplus,
        deficit: item.deficit,
        status: item.status,
      };
    });
  }, [simulation]);

  if (loading && !planData) {
    return (
      <Card className="p-8">
        <div className="flex flex-col items-center justify-center space-y-3">
          <div className="h-8 w-8 animate-spin rounded-full border-4 border-[#10B981] border-t-transparent" />
          <p className="text-sm font-medium text-[#64748B]">
            Simulating Battery Storage & Deficit Dynamics...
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
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-emerald-50 text-[#10B981] ring-1 ring-emerald-200/70">
              <BatteryCharging size={20} />
            </span>
            <h2 className="font-display text-xl font-bold tracking-tight text-[#172033]">
              Battery Storage Planner & Energy Deficit Prediction
            </h2>
          </div>
          <p className="mt-1.5 text-sm text-[#64748B]">
            Simulate 10-day rooftop solar storage cycles, eliminate grid deficits, and optimize battery pack sizing
          </p>
        </div>

        {/* Capacity Selector Buttons */}
        <div className="inline-flex w-fit shrink-0 flex-wrap items-center gap-1 rounded-xl border border-slate-200/80 bg-white p-1 shadow-sm">
          <span className="hidden px-2 text-xs font-semibold text-[#64748B] sm:inline">Size:</span>
          <button
            type="button"
            onClick={() => setSelectedCapacity(null)}
            className={`cursor-pointer whitespace-nowrap rounded-lg px-3 py-1.5 text-xs font-semibold transition-all ${
              selectedCapacity === null
                ? 'bg-[#0B1424] text-[#10B981] shadow-sm'
                : 'text-[#64748B] hover:text-[#172033]'
            }`}
          >
            Auto Recommended
          </button>
          {[15, 30, 50].map((cap) => (
            <button
              key={cap}
              type="button"
              onClick={() => setSelectedCapacity(cap)}
              className={`cursor-pointer whitespace-nowrap rounded-lg px-3 py-1.5 text-xs font-semibold transition-all ${
                selectedCapacity === cap
                  ? 'bg-[#0B1424] text-[#10B981] shadow-sm'
                  : 'text-[#64748B] hover:text-[#172033]'
              }`}
            >
              {cap} kWh
            </button>
          ))}
        </div>
      </div>

      {/* 4 Storage Summary Cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="group relative overflow-hidden rounded-2xl border border-slate-200/80 bg-white p-5 shadow-[0_8px_28px_-14px_rgba(11,20,36,0.08)] transition-all duration-300 hover:-translate-y-0.5 hover:border-[#10B981]/50 hover:shadow-[0_16px_34px_-14px_rgba(11,20,36,0.12)]">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold uppercase tracking-wider text-[#64748B]">
              Recommended Battery Size
            </span>
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-50 text-[#10B981] ring-1 ring-emerald-200/70">
              <Layers size={18} />
            </div>
          </div>
          <div className="mt-3 flex items-baseline gap-1.5">
            <span className="font-display text-2xl font-extrabold tracking-tight text-[#172033] tabular-nums">
              {planData?.recommendedCapacity || 30}
            </span>
            <span className="text-xs font-semibold text-[#64748B]">kWh LFP</span>
          </div>
          <p className="mt-1.5 text-xs font-medium text-emerald-700/90 tabular-nums">
            Est. Cost: ₹{(planData?.estimatedCost || 450000).toLocaleString('en-IN')}
          </p>
        </div>

        <div className="group relative overflow-hidden rounded-2xl border border-slate-200/80 bg-white p-5 shadow-[0_8px_28px_-14px_rgba(11,20,36,0.08)] transition-all duration-300 hover:-translate-y-0.5 hover:border-sky-300 hover:shadow-[0_16px_34px_-14px_rgba(11,20,36,0.12)]">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold uppercase tracking-wider text-[#64748B]">
              Expected Backup Days
            </span>
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-sky-50 text-sky-600 ring-1 ring-sky-200/70">
              <Clock size={18} />
            </div>
          </div>
          <div className="mt-3 flex items-baseline gap-1.5">
            <span className="font-display text-2xl font-extrabold tracking-tight text-[#172033] tabular-nums">
              {planData?.expectedBackupDays || 1.8}
            </span>
            <span className="text-xs font-semibold text-[#64748B]">Days of autonomy</span>
          </div>
          <p className="mt-1.5 text-xs font-medium text-sky-700/90">
            Under 100% zero solar grid blackout
          </p>
        </div>

        <div className="group relative overflow-hidden rounded-2xl border border-slate-200/80 bg-white p-5 shadow-[0_8px_28px_-14px_rgba(11,20,36,0.08)] transition-all duration-300 hover:-translate-y-0.5 hover:border-[#F5A623]/45 hover:shadow-[0_16px_34px_-14px_rgba(11,20,36,0.12)]">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold uppercase tracking-wider text-[#64748B]">
              Forecast Energy Surplus
            </span>
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-amber-50 text-[#F5A623] ring-1 ring-amber-200/70">
              <ArrowUpRight size={18} />
            </div>
          </div>
          <div className="mt-3 flex items-baseline gap-1.5">
            <span className="font-display text-2xl font-extrabold tracking-tight text-[#172033] tabular-nums">
              {planData?.total10DaySurplus || 0}
            </span>
            <span className="text-xs font-semibold text-[#64748B]">kWh (10 days)</span>
          </div>
          <p className="mt-1.5 text-xs font-medium text-amber-700/90">
            Available for storage or export
          </p>
        </div>

        <div className="group relative overflow-hidden rounded-2xl border border-slate-200/80 bg-white p-5 shadow-[0_8px_28px_-14px_rgba(11,20,36,0.08)] transition-all duration-300 hover:-translate-y-0.5 hover:border-rose-300 hover:shadow-[0_16px_34px_-14px_rgba(11,20,36,0.12)]">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold uppercase tracking-wider text-[#64748B]">
              Forecast Energy Deficit
            </span>
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-rose-50 text-rose-600 ring-1 ring-rose-200/70">
              <ArrowDownRight size={18} />
            </div>
          </div>
          <div className="mt-3 flex items-baseline gap-1.5">
            <span className="font-display text-2xl font-extrabold tracking-tight text-[#172033] tabular-nums">
              {planData?.total10DayDeficit || 0}
            </span>
            <span className="text-xs font-semibold text-[#64748B]">kWh (10 days)</span>
          </div>
          <p className="mt-1.5 text-xs font-medium text-rose-700/90 tabular-nums">
            Self-Sufficiency: {planData?.selfSufficiencyScore || 80}%
          </p>
        </div>
      </div>

      {/* Chart Card */}
      <Card className="overflow-hidden p-0">
        <div className="pointer-events-none relative h-0.5 w-full overflow-hidden bg-slate-100">
          <div
            className="animate-dash-shimmer h-full w-1/3 bg-gradient-to-r from-transparent via-[#10B981] to-transparent"
            style={{ animationDelay: '1.5s' }}
          />
        </div>
        <div className="p-6">
          <div className="mb-5 flex flex-col justify-between gap-3 lg:flex-row lg:items-center">
            <div>
              <h3 className="font-display text-lg font-bold tracking-tight text-[#172033]">
                {activeTab === 'level'
                  ? 'Battery State of Charge & Energy Level Forecast (kWh)'
                  : '10-Day Energy Balance: Surplus vs Deficit (kWh)'}
              </h3>
              <p className="mt-0.5 text-xs text-[#64748B]">
                {activeTab === 'level'
                  ? 'Shows projected stored kilowatt-hours at the end of each daily solar cycle'
                  : 'Daily rooftop generation minus baseline facility consumption'}
              </p>
            </div>

            <div className="inline-flex w-fit shrink-0 items-center gap-1 rounded-xl border border-slate-200/80 bg-[#F5F7FB] p-1">
              <button
                type="button"
                onClick={() => setActiveTab('level')}
                className={`cursor-pointer whitespace-nowrap rounded-lg px-3 py-1.5 text-xs font-semibold transition-all ${
                  activeTab === 'level'
                    ? 'bg-[#0B1424] text-white shadow-sm'
                    : 'text-[#64748B] hover:text-[#172033]'
                }`}
              >
                Battery Level (kWh)
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('surplusDeficit')}
                className={`cursor-pointer whitespace-nowrap rounded-lg px-3 py-1.5 text-xs font-semibold transition-all ${
                  activeTab === 'surplusDeficit'
                    ? 'bg-[#0B1424] text-white shadow-sm'
                    : 'text-[#64748B] hover:text-[#172033]'
                }`}
              >
                Surplus vs Deficit
              </button>
            </div>
          </div>

          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              {activeTab === 'level' ? (
                <AreaChart data={chartData} margin={{ top: 10, right: 10, left: -16, bottom: 0 }}>
                  <defs>
                    <linearGradient id="batteryGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#10B981" stopOpacity={0.38} />
                      <stop offset="95%" stopColor="#10B981" stopOpacity={0.02} />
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
                    dataKey="batteryLevel"
                    name="Stored Energy"
                    stroke="#10B981"
                    strokeWidth={3}
                    fillOpacity={1}
                    fill="url(#batteryGrad)"
                    activeDot={{ r: 6, fill: '#10B981', stroke: '#FFFFFF', strokeWidth: 2 }}
                  />
                </AreaChart>
              ) : (
                <BarChart data={chartData} margin={{ top: 10, right: 10, left: -16, bottom: 0 }}>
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
                    cursor={{ fill: 'rgba(11, 20, 36, 0.05)', radius: 8 }}
                    content={
                      <SolarChartTooltip
                        unit=" kWh"
                        labelFormatter={(label, payload) => payload?.[0]?.payload?.fullDate || label}
                      />
                    }
                  />
                  <Legend wrapperStyle={{ fontSize: '12px', paddingTop: '8px' }} />
                  <Bar dataKey="surplus" fill="#10B981" name="Surplus (+)" radius={[6, 6, 2, 2]} />
                  <Bar dataKey="deficit" fill="#F43F5E" name="Deficit (-)" radius={[6, 6, 2, 2]} />
                </BarChart>
              )}
            </ResponsiveContainer>
          </div>
        </div>
      </Card>

      {/* 10-Day Simulation Table */}
      <Card className="overflow-hidden p-0">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200/80 bg-[#F5F7FB]/80 px-6 py-4">
          <h3 className="font-display text-sm font-bold text-[#172033]">
            10-Day Battery Dispatch & Deficit Schedule
          </h3>
          <span className="text-xs font-medium text-[#64748B] tabular-nums">
            Facility Base Load: {planData?.dailyConsumption || 32} kWh/day
          </span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-slate-200/80 bg-[#F5F7FB] text-[11px] font-bold uppercase tracking-wider text-[#64748B]">
              <tr>
                <th className="px-5 py-3">Date</th>
                <th className="px-5 py-3 text-right">Generation</th>
                <th className="px-5 py-3 text-right">Consumption</th>
                <th className="px-5 py-3 text-right font-semibold text-emerald-700">Surplus</th>
                <th className="px-5 py-3 text-right font-semibold text-rose-600">Deficit</th>
                <th className="px-5 py-3 text-right font-bold text-[#172033]">Stored Level</th>
                <th className="px-5 py-3 text-right">SOC %</th>
                <th className="px-5 py-3 text-center">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-[#172033]">
              {simulation.map((day, idx) => (
                <tr key={day.date || idx} className="transition-colors hover:bg-[#F5F7FB]/80">
                  <td className="whitespace-nowrap px-5 py-3.5 font-medium text-[#172033] tabular-nums">
                    {day.date}
                  </td>
                  <td className="px-5 py-3.5 text-right font-semibold text-amber-700 tabular-nums">
                    {day.generation != null ? `${day.generation} kWh` : '--'}
                  </td>
                  <td className="px-5 py-3.5 text-right text-[#64748B] tabular-nums">
                    {day.consumption != null ? `${day.consumption} kWh` : '--'}
                  </td>
                  <td className="px-5 py-3.5 text-right font-semibold text-[#10B981] tabular-nums">
                    {day.surplus > 0 ? `+${day.surplus} kWh` : '0'}
                  </td>
                  <td className="px-5 py-3.5 text-right font-semibold text-rose-600 tabular-nums">
                    {day.deficit > 0 ? `-${day.deficit} kWh` : '0'}
                  </td>
                  <td className="px-5 py-3.5 text-right font-bold text-[#172033] tabular-nums">
                    {day.batteryLevel != null ? `${day.batteryLevel} kWh` : '--'}
                  </td>
                  <td className="px-5 py-3.5 text-right font-medium tabular-nums">
                    {day.batterySoc != null ? `${day.batterySoc}%` : '--'}
                  </td>
                  <td className="whitespace-nowrap px-5 py-3.5 text-center">
                    <span
                      className={`inline-flex items-center rounded-full border px-2.5 py-1 text-xs font-semibold ${getStatusBadge(
                        day.status
                      )}`}
                    >
                      {day.status}
                    </span>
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

export default BatteryPlannerSection;

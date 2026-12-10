import React, { useMemo, useState, useEffect } from 'react';
import {
  Zap,
  Banknote,
  TrendingUp,
  Clock,
  TreePine,
  Layers,
  FileText,
  FileDown,
  Mail,
  MapPin,
} from 'lucide-react';
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  LineChart,
  Line,
  AreaChart,
  Area,
} from 'recharts';
import StatCard from '../components/ui/StatCard';
import { Card, CardHeader, CardContent } from '../components/ui/Card';
import { ChartContainer, SolarChartTooltip } from '../components/ui/Chart';
import { downloadAnalysisReport, getLatestAnalysis } from '../services/reportService';
import { analysisApiService } from '../services/analysisApiService';
import { proposalApiService } from '../services/proposalApiService';
import { useLanguage } from '../context/LanguageContext';
import ForecastSection from '../components/forecast/ForecastSection';
import BatteryPlannerSection from '../components/battery/BatteryPlannerSection';
import SolarRooftopHero3D from '../components/dashboard/SolarRooftopHero3D';

const monthlyEnergyData = [
  { name: 'Jan', value: 400 },
  { name: 'Feb', value: 300 },
  { name: 'Mar', value: 550 },
  { name: 'Apr', value: 700 },
  { name: 'May', value: 850 },
  { name: 'Jun', value: 900 },
  { name: 'Jul', value: 950 },
  { name: 'Aug', value: 920 },
  { name: 'Sep', value: 800 },
  { name: 'Oct', value: 650 },
  { name: 'Nov', value: 450 },
  { name: 'Dec', value: 350 },
];

const roiGrowthData = [
  { year: 'Y1', return: 5, target: 8 },
  { year: 'Y2', return: 12, target: 15 },
  { year: 'Y3', return: 22, target: 24 },
  { year: 'Y4', return: 35, target: 36 },
  { year: 'Y5', return: 48, target: 50 },
  { year: 'Y6', return: 65, target: 65 },
];

const savingsData = [
  { month: 'Jan', savings: 1200 },
  { month: 'Feb', savings: 1350 },
  { month: 'Mar', savings: 1600 },
  { month: 'Apr', savings: 2100 },
  { month: 'May', savings: 2800 },
  { month: 'Jun', savings: 3200 },
];

const formatNumber = (value, maximumFractionDigits = 0) =>
  new Intl.NumberFormat('en-IN', { maximumFractionDigits }).format(value);

const Dashboard = () => {
  const { t, language } = useLanguage();
  const [latestAnalysis, setLatestAnalysis] = useState(() => getLatestAnalysis());

  useEffect(() => {
    const handleUpdate = () => {
      setLatestAnalysis(getLatestAnalysis());
    };
    window.addEventListener('storage', handleUpdate);
    window.addEventListener('solarscope:analysis-updated', handleUpdate);
    return () => {
      window.removeEventListener('storage', handleUpdate);
      window.removeEventListener('solarscope:analysis-updated', handleUpdate);
    };
  }, []);

  const [workspaceSummary, setWorkspaceSummary] = useState({
    totalAnalyses: 0,
    totalProposals: 0,
    reportsGenerated: 0,
    emailsSent: 0,
  });

  useEffect(() => {
    let isMounted = true;
    proposalApiService
      .getUserDashboardSummary()
      .then((data) => {
        if (isMounted && data) {
          setWorkspaceSummary(data);
        }
      })
      .catch(() => {});

    if (!getLatestAnalysis()) {
      analysisApiService
        .getLatestAnalysis()
        .then((backendLatest) => {
          if (!isMounted || !backendLatest) return;
          const formatted = {
            id: backendLatest.id,
            location: backendLatest.locationName || backendLatest.location || 'Rooftop Site',
            locationName: backendLatest.locationName || backendLatest.location || 'Rooftop Site',
            latitude: backendLatest.latitude,
            longitude: backendLatest.longitude,
            roofArea: backendLatest.roofArea || 0,
            usableArea:
              backendLatest.usableArea ||
              (backendLatest.estimatedPanels ? backendLatest.estimatedPanels * 2.5 : 0),
            systemSize:
              backendLatest.systemSize ||
              (backendLatest.estimatedPanels
                ? Number((backendLatest.estimatedPanels * 0.4).toFixed(1))
                : 0),
            panels: backendLatest.estimatedPanels || 0,
            estimatedPanels: backendLatest.estimatedPanels || 0,
            monthlyGeneration: backendLatest.monthlyGeneration || 0,
            yearlyGeneration:
              backendLatest.annualGeneration ||
              (backendLatest.monthlyGeneration ? backendLatest.monthlyGeneration * 12 : 0),
            annualGeneration:
              backendLatest.annualGeneration ||
              (backendLatest.monthlyGeneration ? backendLatest.monthlyGeneration * 12 : 0),
            installationCost: backendLatest.installationCost || 0,
            yearlySavings:
              backendLatest.annualSavings ||
              (backendLatest.monthlyGeneration ? backendLatest.monthlyGeneration * 12 * 8.5 : 0),
            annualSavings:
              backendLatest.annualSavings ||
              (backendLatest.monthlyGeneration ? backendLatest.monthlyGeneration * 12 * 8.5 : 0),
            roi: backendLatest.roi || 0,
            co2Reduction: backendLatest.co2Reduction || 0,
            paybackPeriod: backendLatest.paybackPeriod || 0,
            createdAt: backendLatest.createdAt,
          };
          setLatestAnalysis(formatted);
          try {
            localStorage.setItem('latestAnalysis', JSON.stringify(formatted));
          } catch {
            // ignore
          }
        })
        .catch(() => {});
    }

    return () => {
      isMounted = false;
    };
  }, []);

  const dashboardMonthlyEnergyData = useMemo(
    () =>
      latestAnalysis?.monthlySeries?.length
        ? latestAnalysis.monthlySeries.map(({ month, generation }) => ({
            name: month,
            value: generation,
          }))
        : monthlyEnergyData,
    [latestAnalysis]
  );

  const dashboardSavingsData = useMemo(
    () => (latestAnalysis?.monthlySeries?.length ? latestAnalysis.monthlySeries : savingsData),
    [latestAnalysis]
  );

  const handleGenerateReport = () => {
    const analysis = getLatestAnalysis();

    if (!analysis) {
      window.alert(t('runAnalysisFirst'));
      return;
    }

    downloadAnalysisReport(analysis, null, language);
  };

  const locationSubtitle =
    latestAnalysis?.location || latestAnalysis?.locationName || 'Acme Corp Logistics Hub • Austin, TX';

  return (
    <div className="space-y-6">
      {/* Cinematic Solar Rooftop Hero */}
      <section className="relative flex min-h-[255px] flex-col justify-between overflow-hidden rounded-3xl border border-slate-800/70 bg-[#0B1424] p-6 shadow-[0_24px_56px_-22px_rgba(11,20,36,0.52)] sm:p-9 lg:min-h-[280px]">
        <SolarRooftopHero3D />

        {/* Subtle golden top hairline */}
        <div
          className="pointer-events-none absolute inset-x-10 top-0 z-10 h-px bg-gradient-to-r from-transparent via-[#FFC857]/55 to-transparent"
          aria-hidden="true"
        />

        <div className="relative z-10 my-auto flex w-full min-w-0 max-w-xl flex-col items-start justify-between gap-5">
          <div className="w-full min-w-0">
            <div className="mb-3 inline-flex items-center gap-2 rounded-full border border-white/15 bg-[#0B1424]/75 px-3 py-1 text-[11px] font-semibold uppercase tracking-[0.16em] text-[#FFC857] backdrop-blur-md">
              <span className="h-1.5 w-1.5 rounded-full bg-[#10B981] shadow-[0_0_8px_#10B981]" />
              <span>SolarScope</span>
            </div>
            <h1 className="font-display text-3xl font-extrabold tracking-tight text-white sm:text-4xl">
              {t('projectOverview')}
            </h1>
            <p className="mt-2 text-sm leading-relaxed text-slate-300/90">
              {t('projectSubtitle')}
            </p>
            <div className="mt-3 inline-flex max-w-full items-center gap-2 rounded-full border border-white/15 bg-[#0B1424]/65 px-3.5 py-1.5 text-xs font-medium text-slate-100 backdrop-blur-md sm:text-sm">
              <MapPin className="h-3.5 w-3.5 shrink-0 text-[#FFC857]" />
              <span className="truncate">{locationSubtitle}</span>
            </div>
          </div>

          <button
            type="button"
            onClick={handleGenerateReport}
            className="group relative inline-flex cursor-pointer items-center gap-2.5 overflow-hidden rounded-xl bg-gradient-to-r from-[#F5A623] to-[#FFC857] px-5 py-3 text-sm font-bold text-[#0B1424] shadow-[0_14px_30px_-10px_rgba(245,166,35,0.65)] transition-all duration-300 hover:-translate-y-0.5 hover:shadow-[0_18px_38px_-10px_rgba(255,200,87,0.78)] active:translate-y-0 active:scale-[0.98]"
          >
            <span className="pointer-events-none absolute inset-0 -translate-x-full bg-gradient-to-r from-transparent via-white/40 to-transparent transition-transform duration-700 group-hover:translate-x-full" />
            <FileDown className="relative h-4 w-4 transition-transform duration-200 group-hover:-translate-y-0.5" />
            <span className="relative">{t('generateReport')}</span>
          </button>
        </div>
      </section>

      {/* User Workspace Management Cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          title={t('totalAnalyses')}
          value={formatNumber(workspaceSummary.totalAnalyses)}
          icon={Layers}
          trend={t('savedRooftopModels')}
          trendUp={true}
          colorClass="bg-[#0B1424]/[0.06] text-[#0B1424] ring-1 ring-slate-200/80"
          style={{ '--dash-stagger': '40ms' }}
        />
        <StatCard
          title={t('totalProposals')}
          value={formatNumber(workspaceSummary.totalProposals)}
          icon={FileText}
          trend={t('commercialProposals')}
          trendUp={true}
          colorClass="bg-amber-50 text-[#F5A623] ring-1 ring-amber-200/70"
          style={{ '--dash-stagger': '90ms' }}
        />
        <StatCard
          title={t('reportsGenerated')}
          value={formatNumber(workspaceSummary.reportsGenerated)}
          icon={FileDown}
          trend={t('pdfFeasibilityDocs')}
          trendUp={true}
          colorClass="bg-indigo-50 text-indigo-600 ring-1 ring-indigo-200/70"
          style={{ '--dash-stagger': '140ms' }}
        />
        <StatCard
          title={t('emailsSent')}
          value={formatNumber(workspaceSummary.emailsSent)}
          icon={Mail}
          trend={t('dispatchedToInbox')}
          trendUp={true}
          colorClass="bg-emerald-50 text-[#10B981] ring-1 ring-emerald-200/70"
          style={{ '--dash-stagger': '190ms' }}
        />
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5">
        <StatCard
          title={t('estMonthlyEnergy')}
          value={latestAnalysis ? formatNumber(latestAnalysis.monthlyGeneration) : '850'}
          unit="kWh"
          icon={Zap}
          trend="+5%"
          trendUp={true}
          colorClass="bg-amber-50 text-[#F5A623] ring-1 ring-amber-200/70"
          style={{ '--dash-stagger': '230ms' }}
        />
        <StatCard
          title={t('installationCost')}
          value={latestAnalysis ? formatNumber(latestAnalysis.installationCost) : '450k'}
          unit="₹"
          icon={Banknote}
          trend="-2%"
          trendUp={false}
          colorClass="bg-sky-50 text-sky-600 ring-1 ring-sky-200/70"
          style={{ '--dash-stagger': '275ms' }}
        />
        <StatCard
          title={t('projectedRoi')}
          value={latestAnalysis ? formatNumber(latestAnalysis.roi, 1) : '24.5'}
          unit="%"
          icon={TrendingUp}
          trend="+1.2%"
          trendUp={true}
          colorClass="bg-emerald-50 text-[#10B981] ring-1 ring-emerald-200/70"
          style={{ '--dash-stagger': '320ms' }}
        />
        <StatCard
          title={t('paybackPeriod')}
          value={latestAnalysis ? formatNumber(latestAnalysis.paybackPeriod, 1) : '4.2'}
          unit="Yrs"
          icon={Clock}
          trend="Fast"
          trendUp={true}
          colorClass="bg-slate-100 text-[#101E32] ring-1 ring-slate-200/80"
          style={{ '--dash-stagger': '365ms' }}
        />
        <StatCard
          title={t('co2Reduction')}
          value={latestAnalysis ? formatNumber(latestAnalysis.co2Reduction) : '1,240'}
          unit="kg/yr"
          icon={TreePine}
          trend="+12%"
          trendUp={true}
          colorClass="bg-emerald-50 text-[#10B981] ring-1 ring-emerald-200/70"
          style={{ '--dash-stagger': '410ms' }}
        />
      </div>

      {/* Charts Grid */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        {/* Main Chart — Monthly Energy Generation */}
        <Card className="col-span-1 overflow-hidden p-0 lg:col-span-2">
          <div className="pointer-events-none relative h-0.5 w-full overflow-hidden bg-slate-100">
            <div className="animate-dash-shimmer h-full w-1/3 bg-gradient-to-r from-transparent via-[#F5A623] to-transparent" />
          </div>
          <CardHeader
            title={t('monthlyEnergyGeneration')}
            subtitle={
              latestAnalysis?.monthlySeries?.length
                ? 'Active rooftop irradiance yield profile'
                : 'Baseline seasonal solar generation curve'
            }
            className="mb-0 px-6 pt-6"
            action={
              <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-200/80 bg-amber-50/80 px-2.5 py-1 text-[11px] font-semibold text-amber-800">
                <span className="h-1.5 w-1.5 rounded-full bg-[#F5A623]" />
                kWh Yield
              </span>
            }
          />
          <CardContent>
            <ChartContainer height="h-72">
              <BarChart data={dashboardMonthlyEnergyData}>
                <defs>
                  <linearGradient id="solarBarGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#FFC857" stopOpacity={1} />
                    <stop offset="55%" stopColor="#F5A623" stopOpacity={0.95} />
                    <stop offset="100%" stopColor="#D97706" stopOpacity={0.85} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#E2E8F0" />
                <XAxis
                  dataKey="name"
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
                  cursor={{ fill: 'rgba(245, 166, 35, 0.08)', radius: 8 }}
                  content={<SolarChartTooltip unit=" kWh" />}
                />
                <Bar
                  dataKey="value"
                  name="Generation"
                  fill="url(#solarBarGrad)"
                  radius={[8, 8, 2, 2]}
                  barSize={30}
                  isAnimationActive={true}
                  animationDuration={950}
                  animationEasing="ease-out"
                />
              </BarChart>
            </ChartContainer>
          </CardContent>
        </Card>

        {/* Secondary Chart 1 — Savings Over Time */}
        <Card className="overflow-hidden p-0">
          <div className="pointer-events-none relative h-0.5 w-full overflow-hidden bg-slate-100">
            <div
              className="animate-dash-shimmer h-full w-1/3 bg-gradient-to-r from-transparent via-[#10B981] to-transparent"
              style={{ animationDelay: '2.5s' }}
            />
          </div>
          <CardHeader
            title={t('savingsOverTime')}
            subtitle="Estimated tariff offset"
            className="mb-0 px-6 pt-6"
            action={
              <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200/80 bg-emerald-50/80 px-2.5 py-1 text-[11px] font-semibold text-emerald-700">
                <span className="h-1.5 w-1.5 rounded-full bg-[#10B981]" />
                INR
              </span>
            }
          />
          <CardContent>
            <ChartContainer height="h-72">
              <AreaChart data={dashboardSavingsData}>
                <defs>
                  <linearGradient id="colorSavings" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#10B981" stopOpacity={0.36} />
                    <stop offset="65%" stopColor="#10B981" stopOpacity={0.09} />
                    <stop offset="98%" stopColor="#10B981" stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#E2E8F0" />
                <XAxis
                  dataKey="month"
                  axisLine={false}
                  tickLine={false}
                  tick={{ fill: '#64748B', fontSize: 12 }}
                />
                <YAxis hide />
                <Tooltip content={<SolarChartTooltip prefix="₹" />} />
                <Area
                  type="monotone"
                  dataKey="savings"
                  name="Savings"
                  stroke="#10B981"
                  strokeWidth={3}
                  fillOpacity={1}
                  fill="url(#colorSavings)"
                  activeDot={{ r: 6, fill: '#10B981', stroke: '#FFFFFF', strokeWidth: 2 }}
                  isAnimationActive={true}
                  animationDuration={1050}
                  animationEasing="ease-out"
                />
              </AreaChart>
            </ChartContainer>
          </CardContent>
        </Card>

        {/* Secondary Chart 2 — ROI Growth Trajectory */}
        <Card className="col-span-1 overflow-hidden p-0 lg:col-span-3">
          <div className="pointer-events-none relative h-0.5 w-full overflow-hidden bg-slate-100">
            <div
              className="animate-dash-shimmer h-full w-1/4 bg-gradient-to-r from-transparent via-[#FFC857] to-transparent"
              style={{ animationDelay: '4.5s' }}
            />
          </div>
          <CardHeader
            title={t('roiGrowthTrajectory')}
            subtitle="Multi-year cumulative return trajectory vs target benchmark"
            className="mb-0 px-6 pt-6"
            action={
              <div className="flex items-center gap-3 text-xs font-semibold">
                <span className="inline-flex items-center gap-1.5 text-[#172033]">
                  <span className="h-2.5 w-2.5 rounded-full bg-[#F5A623]" />
                  Return
                </span>
                <span className="inline-flex items-center gap-1.5 text-[#64748B]">
                  <span className="h-0.5 w-3.5 border-t-2 border-dashed border-[#10B981]" />
                  Target
                </span>
              </div>
            }
          />
          <CardContent>
            <ChartContainer height="h-80">
              <LineChart data={roiGrowthData}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#E2E8F0" />
                <XAxis
                  dataKey="year"
                  axisLine={false}
                  tickLine={false}
                  tick={{ fill: '#64748B', fontSize: 12 }}
                />
                <YAxis
                  axisLine={false}
                  tickLine={false}
                  tick={{ fill: '#64748B', fontSize: 12 }}
                />
                <Tooltip content={<SolarChartTooltip unit="%" />} />
                <Line
                  type="monotone"
                  dataKey="return"
                  name="Return"
                  stroke="#F5A623"
                  strokeWidth={3.5}
                  dot={{ stroke: '#F5A623', strokeWidth: 2.5, r: 4, fill: '#FFFFFF' }}
                  activeDot={{ r: 7, fill: '#FFC857', stroke: '#0B1424', strokeWidth: 2 }}
                  isAnimationActive={true}
                  animationDuration={1150}
                  animationEasing="ease-out"
                />
                <Line
                  type="monotone"
                  dataKey="target"
                  name="Target"
                  stroke="#10B981"
                  strokeWidth={2}
                  strokeDasharray="6 4"
                  dot={false}
                  isAnimationActive={true}
                  animationDuration={1150}
                  animationEasing="ease-out"
                />
              </LineChart>
            </ChartContainer>
          </CardContent>
        </Card>
      </div>

      {/* 10-Day Energy Forecast Section */}
      <ForecastSection analysis={latestAnalysis} />

      {/* Battery Storage Planner & Deficit Prediction */}
      <BatteryPlannerSection analysis={latestAnalysis} />
    </div>
  );
};

export default Dashboard;

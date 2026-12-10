import React, { useState, useEffect, useMemo } from 'react';
import { Link, useLocation } from 'react-router-dom';
import {
  Sun,
  Layers,
  Zap,
  Banknote,
  PiggyBank,
  CloudSun,
  CheckCircle2,
  AlertCircle,
  TrendingUp,
  MapPin,
  ArrowRight,
  FileText,
} from 'lucide-react';
import {
  AreaChart,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ReferenceLine,
  ResponsiveContainer,
} from 'recharts';
import { Card, CardHeader, CardContent } from '../components/ui/Card';
import { ChartContainer, SolarChartTooltip } from '../components/ui/Chart';
import DynamicPanelLayout from '../components/map/DynamicPanelLayout';
import { reportApiService } from '../services/reportApiService';
import { analysisApiService } from '../services/analysisApiService';
import { proposalApiService } from '../services/proposalApiService';
import { getLatestAnalysis } from '../services/reportService';
import { useLanguage } from '../context/LanguageContext';

const formatNumber = (value, digits = 0) =>
  value === null || value === undefined
    ? '-'
    : new Intl.NumberFormat('en-IN', { maximumFractionDigits: digits }).format(value);

const formatCurrency = (value) =>
  value === null || value === undefined
    ? '₹0'
    : `₹${new Intl.NumberFormat('en-IN', { maximumFractionDigits: 0 }).format(value)}`;

const formatCompactInr = (value) => {
  const abs = Math.abs(value);
  const sign = value < 0 ? '-' : '';
  if (abs >= 10_000_000) return `${sign}₹${(abs / 10_000_000).toFixed(1).replace(/\.0$/, '')}Cr`;
  if (abs >= 100_000) return `${sign}₹${(abs / 100_000).toFixed(1).replace(/\.0$/, '')}L`;
  if (abs >= 1_000) return `${sign}₹${Math.round(abs / 1_000)}k`;
  return `${sign}₹${Math.round(abs)}`;
};

const Analysis = () => {
  const routerLocation = useLocation();
  const { t, language } = useLanguage();
  const routeAnalysis = routerLocation.state?.analysis || null;
  const [analysis, setAnalysis] = useState(() => routeAnalysis || getLatestAnalysis());
  const [isLoading, setIsLoading] = useState(() => !(routeAnalysis || getLatestAnalysis()));
  const [isSaving, setIsSaving] = useState(false);
  const [saveError, setSaveError] = useState('');
  const [saveSuccess, setSaveSuccess] = useState(false);

  const activeAnalysis = routeAnalysis || analysis;

  useEffect(() => {
    const handleUpdate = () => {
      const latest = getLatestAnalysis();
      if (latest) {
        setAnalysis(latest);
        setIsLoading(false);
      }
    };
    window.addEventListener('storage', handleUpdate);
    window.addEventListener('solarscope:analysis-updated', handleUpdate);
    return () => {
      window.removeEventListener('storage', handleUpdate);
      window.removeEventListener('solarscope:analysis-updated', handleUpdate);
    };
  }, []);

  // Load user's latest saved analysis from backend when not supplied via route state
  useEffect(() => {
    if (routeAnalysis) return undefined;
    let isMounted = true;

    const fetchLatest = async () => {
      try {
        const backendLatest = await analysisApiService.getLatestAnalysis();
        if (isMounted && backendLatest) {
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
            panels: backendLatest.estimatedPanels || 20,
            estimatedPanels: backendLatest.estimatedPanels || 20,
            monthlyGeneration: backendLatest.monthlyGeneration,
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
            paybackPeriod: backendLatest.paybackPeriod || 4.0,
            batteryRecommendation: backendLatest.batteryRecommendation || 30,
            weatherAdjustment: backendLatest.weatherAdjustment || 0,
            createdAt: backendLatest.createdAt,
          };
          setAnalysis(formatted);
          try {
            localStorage.setItem('latestAnalysis', JSON.stringify(formatted));
          } catch {
            // ignore
          }
        }
      } catch (err) {
        console.warn('Could not fetch latest analysis from backend, relying on local state:', err);
      } finally {
        if (isMounted) setIsLoading(false);
      }
    };

    fetchLatest();
    return () => {
      isMounted = false;
    };
  }, [routeAnalysis]);

  // Compute dynamic 20-Year Profitability curve from actual metrics
  const profitData = useMemo(() => {
    if (!activeAnalysis) return [];
    const cost = activeAnalysis.installationCost || 150000;
    const firstYearSavings =
      activeAnalysis.yearlySavings || activeAnalysis.annualSavings || cost * 0.2;
    const tariffEscalation = 0.03; // 3% annual electricity tariff hike

    let cumulativeCashflow = -cost;
    return Array.from({ length: 20 }, (_, i) => {
      const year = i + 1;
      const annualSavings = firstYearSavings * Math.pow(1 + tariffEscalation, i);
      cumulativeCashflow += annualSavings;
      return {
        year: `Year ${year}`,
        profit: Math.round(cumulativeCashflow),
        annualSavings: Math.round(annualSavings),
      };
    });
  }, [activeAnalysis]);

  // Derived dynamic metrics
  const usableArea =
    activeAnalysis?.usableArea ||
    (activeAnalysis?.panels
      ? activeAnalysis.panels * 2.5
      : activeAnalysis?.estimatedPanels
      ? activeAnalysis.estimatedPanels * 2.5
      : 0);
  const systemSize =
    activeAnalysis?.systemSize ||
    (activeAnalysis?.panels
      ? Number((activeAnalysis.panels * 0.4).toFixed(1))
      : activeAnalysis?.estimatedPanels
      ? Number((activeAnalysis.estimatedPanels * 0.4).toFixed(1))
      : 0);
  const panelCount =
    activeAnalysis?.panels || activeAnalysis?.estimatedPanels || activeAnalysis?.panelCount || 0;
  const installationCost = activeAnalysis?.installationCost || 0;
  const annualYield =
    activeAnalysis?.yearlyGeneration ||
    activeAnalysis?.annualGeneration ||
    (activeAnalysis?.monthlyGeneration ? activeAnalysis.monthlyGeneration * 12 : 0);
  const year1Savings =
    activeAnalysis?.yearlySavings || activeAnalysis?.annualSavings || annualYield * 8.5;
  const roi =
    activeAnalysis?.roi ||
    (installationCost > 0 ? Number(((year1Savings / installationCost) * 100).toFixed(1)) : 0);
  const paybackPeriod =
    activeAnalysis?.paybackPeriod ||
    (year1Savings > 0 ? Number((installationCost / year1Savings).toFixed(1)) : 0);

  // Recommended Battery Sizing (kWh)
  const batteryRecommendation =
    activeAnalysis?.batteryRecommendation ||
    activeAnalysis?.recommendedBatteryCapacity ||
    (annualYield > 0 ? Math.max(10, Math.round(((annualYield / 365) * 0.82 * 1.5) / 5) * 5) : 30);

  const weather = activeAnalysis?.weather;

  // Persist Proposal to PostgreSQL
  const handleSaveProposal = async () => {
    if (!activeAnalysis) {
      setSaveError('No analysis data available. Please complete a solar analysis first.');
      return;
    }

    setIsSaving(true);
    setSaveError('');
    setSaveSuccess(false);

    try {
      const locationName = activeAnalysis.location || activeAnalysis.locationName || 'Rooftop Site';
      const weatherAdjustment = activeAnalysis.weatherAdjustmentPercent ?? 0;

      const payload = {
        ...(activeAnalysis.id ? { id: activeAnalysis.id } : {}),
        locationName,
        latitude: activeAnalysis.latitude || 18.5204,
        longitude: activeAnalysis.longitude || 73.8567,
        roofArea: activeAnalysis.roofArea || panelCount * 3.0,
        estimatedPanels: panelCount,
        monthlyGeneration: Math.round(annualYield / 12),
        installationCost,
        roi,
        co2Reduction: activeAnalysis.co2Reduction || Math.round(annualYield * 0.82),
        usableArea,
        systemSize,
        yearlyGeneration: annualYield,
        yearlySavings: year1Savings,
        paybackPeriod,
        weatherAdjustment,
        batteryRecommendation,
      };

      const savedAnalysis = await analysisApiService.saveAnalysis(payload);
      const analysisId = savedAnalysis.id;

      const updatedAnalysis = {
        ...activeAnalysis,
        id: analysisId,
        usableArea,
        systemSize,
        panels: panelCount,
        yearlyGeneration: annualYield,
        yearlySavings: year1Savings,
        recommendedBatteryCapacity: batteryRecommendation,
      };
      setAnalysis(updatedAnalysis);
      localStorage.setItem('latestAnalysis', JSON.stringify(updatedAnalysis));

      const { downloadAnalysisReport } = await import('../services/reportService');
      const pdfArtifact = await downloadAnalysisReport(updatedAnalysis, null, language);

      const reportName = `Proposal - ${locationName} (${systemSize} kWp)`;
      const reportData = {
        reportName,
        reportType: 'PDF',
        analysisId,
        filePath: `/reports/${reportName.replace(/\s+/g, '_')}.pdf`,
        language,
        ...(pdfArtifact?.base64
          ? {
              pdfBase64: pdfArtifact.base64,
              pdfFilename: pdfArtifact.filename,
              reportId: pdfArtifact.reportId,
            }
          : {}),
      };

      const savedReportResponse = await reportApiService.saveReport(reportData);

      try {
        await proposalApiService.createProposal({
          proposalName: reportName,
          analysisId,
          systemSize,
          cost: installationCost,
          roi,
          status: 'DRAFT',
        });
      } catch (propErr) {
        console.warn('Could not save proposal record:', propErr);
      }

      let successMsg = t('proposalSavedMsg');
      if (savedReportResponse?.emailStatus === 'SENT') {
        successMsg = t('proposalSavedMsg');
      } else if (savedReportResponse?.emailStatus === 'FAILED') {
        successMsg = 'Proposal saved (Auto-email notice: SMTP not configured)';
      }
      setSaveSuccess(successMsg);
      setTimeout(() => setSaveSuccess(''), 5000);
    } catch (error) {
      setSaveError(error.message || 'Failed to save proposal. Please try again.');
    } finally {
      setIsSaving(false);
    }
  };

  // Loading State with Progress Card + Skeletons
  if (isLoading) {
    return (
      <div className="space-y-6">
        <div className="rounded-2xl border border-slate-800/70 bg-gradient-to-r from-[#0B1424] to-[#101E32] p-8 text-center text-white shadow-lg">
          <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-2xl border border-[#F5A623]/35 bg-[#F5A623]/15 text-[#FFC857]">
            <Sun size={24} className="animate-pulse" />
          </div>
          <h3 className="font-display text-lg font-bold">Loading Rooftop System Analysis...</h3>
          <p className="mt-1 text-xs text-slate-300">
            Synchronizing system sizing, financial models, and 20-year cashflow projections.
          </p>
          <div className="mx-auto mt-4 h-1.5 w-52 overflow-hidden rounded-full bg-white/10">
            <div className="animate-solar-progress h-full rounded-full bg-gradient-to-r from-[#F5A623] to-[#FFC857]" />
          </div>
        </div>

        <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
          <div className="h-72 animate-pulse rounded-2xl bg-white/80" />
          <div className="space-y-6 lg:col-span-2">
            <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
              <div className="h-32 animate-pulse rounded-2xl bg-white/80" />
              <div className="h-32 animate-pulse rounded-2xl bg-white/80" />
              <div className="h-32 animate-pulse rounded-2xl bg-white/80" />
            </div>
            <div className="h-80 animate-pulse rounded-2xl bg-white/80" />
          </div>
        </div>
      </div>
    );
  }

  // Empty State
  if (!activeAnalysis || (!usableArea && !panelCount && !installationCost)) {
    return (
      <div className="mx-auto my-12 max-w-2xl text-center">
        <Card className="border-2 border-dashed border-slate-300/90 bg-white p-10">
          <div className="mx-auto mb-4 flex h-16 w-16 items-center justify-center rounded-2xl border border-amber-200/70 bg-amber-50 text-[#F5A623]">
            <Sun size={30} />
          </div>
          <h2 className="font-display text-xl font-bold text-[#172033]">{t('emptyAnalysisPrompt')}</h2>
          <p className="mx-auto mt-2 mb-6 max-w-md text-sm leading-relaxed text-[#64748B]">
            {t('emptyAnalysisDesc')}
          </p>
          <Link
            to="/map"
            className="inline-flex cursor-pointer items-center gap-2 rounded-xl bg-gradient-to-r from-[#F5A623] to-[#FFC857] px-6 py-3 text-sm font-bold text-[#0B1424] shadow-[0_14px_28px_-12px_rgba(245,166,35,0.65)] transition-all hover:-translate-y-0.5"
          >
            <span>{t('drawRooftopBtn')}</span>
            <ArrowRight size={17} />
          </Link>
        </Card>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Page Header */}
      <div className="flex flex-col justify-between gap-4 lg:flex-row lg:items-center">
        <div>
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="font-display text-2xl font-extrabold tracking-tight text-[#172033] sm:text-3xl">
              {t('systemAnalysisTitle')}
            </h1>
            {activeAnalysis.location && (
              <span className="inline-flex items-center gap-1.5 rounded-full border border-slate-200/80 bg-white px-3 py-1 text-xs font-semibold text-[#172033] shadow-sm">
                <MapPin size={13} className="shrink-0 text-[#F5A623]" />
                <span className="max-w-[260px] truncate">{activeAnalysis.location}</span>
              </span>
            )}
          </div>
          <p className="mt-1 text-sm text-[#64748B]">{t('systemAnalysisSubtitle')}</p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          {saveSuccess && (
            <div className="flex items-center gap-1.5 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-700">
              <CheckCircle2 size={15} className="shrink-0 text-[#10B981]" />
              <span>{saveSuccess}</span>
            </div>
          )}
          {saveError && (
            <div className="flex items-center gap-1.5 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700">
              <AlertCircle size={15} className="shrink-0 text-rose-500" />
              <span>{saveError}</span>
            </div>
          )}
          <button
            type="button"
            onClick={handleSaveProposal}
            disabled={isSaving}
            className="inline-flex cursor-pointer items-center gap-2 rounded-xl bg-gradient-to-r from-[#F5A623] to-[#FFC857] px-5 py-2.5 text-sm font-bold text-[#0B1424] shadow-[0_14px_30px_-12px_rgba(245,166,35,0.6)] transition-all hover:-translate-y-0.5 hover:shadow-[0_18px_36px_-12px_rgba(245,166,35,0.75)] disabled:cursor-not-allowed disabled:opacity-60"
          >
            <FileText size={17} />
            <span>{isSaving ? t('savingProposal') : t('saveProposalBtn')}</span>
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        {/* Left Column - Dynamic System Design & Dynamic Panel Layout */}
        <div className="col-span-1 space-y-6">
          <Card className="relative overflow-hidden border-slate-800/80 bg-gradient-to-br from-[#0B1424] to-[#101E32] p-0 text-white shadow-[0_20px_48px_-20px_rgba(11,20,36,0.55)]">
            <div className="pointer-events-none absolute -right-10 -top-10 h-36 w-36 rounded-full bg-[#F5A623]/15 blur-2xl" />
            <CardContent className="relative z-10 p-6">
              <h3 className="mb-6 flex items-center gap-2.5 font-display text-lg font-bold">
                <span className="flex h-9 w-9 items-center justify-center rounded-xl border border-[#F5A623]/30 bg-[#F5A623]/15 text-[#FFC857]">
                  <Layers size={18} />
                </span>
                <span>{t('dynamicSystemDesign')}</span>
              </h3>

              <div className="space-y-4">
                <div className="flex items-end justify-between border-b border-white/10 pb-3">
                  <span className="text-sm text-slate-400">{t('usableArea')}</span>
                  <div className="text-right tabular-nums">
                    <span className="font-display text-xl font-extrabold text-white">
                      {formatNumber(usableArea, 1)}
                    </span>
                    <span className="ml-1 text-xs font-medium text-slate-400">m²</span>
                  </div>
                </div>

                <div className="flex items-end justify-between border-b border-white/10 pb-3">
                  <span className="text-sm text-slate-400">{t('systemSize')}</span>
                  <div className="text-right tabular-nums">
                    <span className="font-display text-xl font-extrabold text-[#FFC857]">
                      {formatNumber(systemSize, 1)}
                    </span>
                    <span className="ml-1 text-xs font-medium text-slate-400">kWp</span>
                  </div>
                </div>

                <div className="flex items-end justify-between border-b border-white/10 pb-3">
                  <span className="text-sm text-slate-400">{t('estPanelCount')}</span>
                  <div className="text-right tabular-nums">
                    <span className="font-display text-xl font-extrabold text-white">
                      {formatNumber(panelCount)}
                    </span>
                    <span className="ml-1 text-xs font-medium text-slate-400">modules</span>
                  </div>
                </div>

                <div className="flex items-end justify-between pb-1">
                  <span className="text-sm text-slate-400">{t('batteryRecommendation')}</span>
                  <div className="text-right tabular-nums">
                    <span className="font-display text-xl font-extrabold text-[#10B981]">
                      {formatNumber(batteryRecommendation)}
                    </span>
                    <span className="ml-1 text-xs font-medium text-slate-400">kWh LFP</span>
                  </div>
                </div>
              </div>
            </CardContent>
          </Card>

          <DynamicPanelLayout
            roofArea={activeAnalysis.roofArea || usableArea}
            panelCount={panelCount}
          />
        </div>

        {/* Right Column - Financial Estimations, Weather & 20-Year Cashflow */}
        <div className="col-span-1 space-y-6 lg:col-span-2">
          {/* 3 Financial Summary Cards */}
          <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
            <Card className="group relative overflow-hidden p-5 text-center hover:-translate-y-0.5 hover:border-[#F5A623]/45">
              <div className="pointer-events-none absolute inset-x-0 top-0 h-[2px] bg-gradient-to-r from-[#F5A623] via-[#FFC857] to-[#10B981] opacity-0 transition-opacity duration-300 group-hover:opacity-100" />
              <div className="mx-auto mb-3 flex h-11 w-11 items-center justify-center rounded-xl bg-sky-50 text-sky-600 ring-1 ring-sky-200/70">
                <Banknote size={22} />
              </div>
              <p className="mb-1 text-[11px] font-bold uppercase tracking-wider text-[#64748B]">
                {t('totalInstallation')}
              </p>
              <p className="break-all border-b border-slate-100 pb-2 font-display text-xl font-extrabold text-[#172033] tabular-nums sm:text-2xl">
                {formatCurrency(installationCost)}
              </p>
              <p className="mt-2 text-xs font-medium text-[#64748B]">{t('capitalInvestment')}</p>
            </Card>

            <Card className="group relative overflow-hidden p-5 text-center hover:-translate-y-0.5 hover:border-[#10B981]/50">
              <div className="pointer-events-none absolute inset-x-0 top-0 h-[2px] bg-gradient-to-r from-[#F5A623] via-[#FFC857] to-[#10B981] opacity-0 transition-opacity duration-300 group-hover:opacity-100" />
              <div className="mx-auto mb-3 flex h-11 w-11 items-center justify-center rounded-xl bg-amber-50 text-[#F5A623] ring-1 ring-amber-200/70">
                <Zap size={22} />
              </div>
              <p className="mb-1 text-[11px] font-bold uppercase tracking-wider text-[#64748B]">
                {t('annualYield')}
              </p>
              <p className="break-all border-b border-slate-100 pb-2 font-display text-xl font-extrabold text-[#172033] tabular-nums sm:text-2xl">
                {formatNumber(annualYield)}{' '}
                <span className="text-sm font-semibold text-[#64748B]">kWh</span>
              </p>
              <p className="mt-2 text-xs font-semibold text-[#10B981] tabular-nums">
                ~{formatNumber(annualYield / 365, 1)} kWh/day
              </p>
            </Card>

            <Card className="group relative overflow-hidden p-5 text-center hover:-translate-y-0.5 hover:border-indigo-300">
              <div className="pointer-events-none absolute inset-x-0 top-0 h-[2px] bg-gradient-to-r from-[#F5A623] via-[#FFC857] to-[#10B981] opacity-0 transition-opacity duration-300 group-hover:opacity-100" />
              <div className="mx-auto mb-3 flex h-11 w-11 items-center justify-center rounded-xl bg-emerald-50 text-[#10B981] ring-1 ring-emerald-200/70">
                <PiggyBank size={22} />
              </div>
              <p className="mb-1 text-[11px] font-bold uppercase tracking-wider text-[#64748B]">
                {t('year1Savings')}
              </p>
              <p className="break-all border-b border-slate-100 pb-2 font-display text-xl font-extrabold text-[#172033] tabular-nums sm:text-2xl">
                {formatCurrency(year1Savings)}
              </p>
              <p className="mt-2 text-xs font-semibold text-indigo-600 tabular-nums">
                {t('paybackPeriod')} ~{paybackPeriod}{' '}
                {t('paybackPeriod')?.includes('वर्ष') ? 'वर्ष' : 'Years'} ({t('roi')}: {roi}%)
              </p>
            </Card>
          </div>

          {/* Weather Integration Summary (if available) */}
          {weather && (
            <Card className="overflow-hidden p-0">
              <CardHeader
                title={t('liveWeatherAdj')}
                subtitle={t('openMeteoConditions')}
                className="mb-0 px-6 pt-6"
                action={
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-sky-200/80 bg-sky-50 px-2.5 py-1 text-[11px] font-semibold text-sky-700">
                    <CloudSun size={13} />
                    <span>{weather.weatherSummary}</span>
                  </span>
                }
              />
              <CardContent className="p-6">
                <div className="grid grid-cols-2 gap-4 text-sm md:grid-cols-4">
                  <div className="rounded-xl border border-slate-100 bg-[#F5F7FB]/80 p-3.5">
                    <p className="text-xs font-medium text-[#64748B]">{t('temperature')}</p>
                    <p className="mt-1 font-display text-lg font-bold text-[#172033] tabular-nums">
                      {formatNumber(weather.temperature, 1)} °C
                    </p>
                  </div>
                  <div className="rounded-xl border border-slate-100 bg-[#F5F7FB]/80 p-3.5">
                    <p className="text-xs font-medium text-[#64748B]">{t('cloudCover')}</p>
                    <p className="mt-1 font-display text-lg font-bold text-[#172033] tabular-nums">
                      {formatNumber(weather.cloudCover)}%
                    </p>
                  </div>
                  <div className="rounded-xl border border-slate-100 bg-[#F5F7FB]/80 p-3.5">
                    <p className="text-xs font-medium text-[#64748B]">{t('sunshineHours')}</p>
                    <p className="mt-1 font-display text-lg font-bold text-[#172033] tabular-nums">
                      {formatNumber(weather.sunshineHours, 1)} h/d
                    </p>
                  </div>
                  <div className="rounded-xl border border-emerald-200/70 bg-emerald-50/60 p-3.5">
                    <p className="text-xs font-medium text-[#64748B]">{t('weatherImpact')}</p>
                    <p className="mt-1 font-display text-lg font-bold text-[#10B981] tabular-nums">
                      {activeAnalysis.weatherAdjustmentPercent > 0 ? '+' : ''}
                      {activeAnalysis.weatherAdjustmentPercent ?? 0}%
                    </p>
                  </div>
                </div>
              </CardContent>
            </Card>
          )}

          {/* Dynamic 20-Year Profitability Projection */}
          <Card className="overflow-hidden p-0">
            <div className="pointer-events-none relative h-0.5 w-full overflow-hidden bg-slate-100">
              <div className="animate-dash-shimmer h-full w-1/3 bg-gradient-to-r from-transparent via-[#10B981] to-transparent" />
            </div>
            <CardHeader
              title={t('cashflowProjectionTitle')}
              className="mb-0 px-6 pt-6"
              action={
                <div className="inline-flex items-center gap-1.5 rounded-full border border-slate-200/80 bg-[#F5F7FB] px-3 py-1 text-xs font-semibold text-[#64748B]">
                  <TrendingUp size={14} className="text-[#F5A623]" />
                  <span>{t('tariffHikeNotice')}</span>
                </div>
              }
            />
            <CardContent className="p-6">
              <ChartContainer height="h-80">
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={profitData} margin={{ top: 10, right: 12, left: 4, bottom: 0 }}>
                    <defs>
                      <linearGradient id="cashflowAreaGrad" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor="#10B981" stopOpacity={0.34} />
                        <stop offset="70%" stopColor="#10B981" stopOpacity={0.07} />
                        <stop offset="98%" stopColor="#10B981" stopOpacity={0} />
                      </linearGradient>
                    </defs>
                    <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#E2E8F0" />
                    <XAxis
                      dataKey="year"
                      axisLine={false}
                      tickLine={false}
                      tick={{ fill: '#64748B', fontSize: 12 }}
                      interval="preserveStartEnd"
                      minTickGap={25}
                    />
                    <YAxis
                      width={78}
                      axisLine={false}
                      tickLine={false}
                      tick={{ fill: '#64748B', fontSize: 11 }}
                      tickFormatter={formatCompactInr}
                    />
                    <ReferenceLine y={0} stroke="#F5A623" strokeDasharray="4 4" strokeOpacity={0.75} />
                    <Tooltip
                      content={
                        <SolarChartTooltip
                          prefix="₹"
                          labelFormatter={(label) => label}
                        />
                      }
                    />
                    <Area
                      type="monotone"
                      dataKey="profit"
                      name="Cumulative Net Profit"
                      stroke="#10B981"
                      strokeWidth={3}
                      fill="url(#cashflowAreaGrad)"
                      activeDot={{ r: 6, fill: '#FFC857', stroke: '#0B1424', strokeWidth: 2 }}
                    />
                  </AreaChart>
                </ResponsiveContainer>
              </ChartContainer>
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
};

export default Analysis;

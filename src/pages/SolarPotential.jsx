import React, { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import { useLocation, Link } from 'react-router-dom';
import {
  Sun,
  Layers,
  Zap,
  Banknote,
  PiggyBank,
  MapPin,
  CheckCircle2,
  AlertCircle,
  FileDown,
  ArrowRight,
  RefreshCw,
  Check,
  Home,
  TreePine,
  Gauge,
  Sparkles,
  Info,
  CloudSun,
  Bot,
  History,
  Clock,
  ShieldAlert,
  X,
  ChevronRight,
  Cloud,
  Thermometer,
  TrendingUp,
  Calendar,
} from 'lucide-react';
import {
  Chart as ChartJS,
  CategoryScale,
  LinearScale,
  BarElement,
  PointElement,
  LineElement,
  Title,
  Tooltip as ChartTooltip,
  Legend,
  Filler,
} from 'chart.js';
import { Bar } from 'react-chartjs-2';
import { Card } from '../components/ui/Card';
import { solarApiService } from '../services/solarApiService';
import { aiRecommendationService } from '../services/aiRecommendationService';
import { downloadSolarPotentialReport } from '../services/reportService';
import { calculatePolygonMetrics } from '../services/solarAnalysisService';
import InteractiveMap from '../components/map/InteractiveMap';
import { useLanguage } from '../context/LanguageContext';
import { useAuth } from '../context/useAuth';

ChartJS.register(
  CategoryScale,
  LinearScale,
  BarElement,
  PointElement,
  LineElement,
  Title,
  ChartTooltip,
  Legend,
  Filler
);

const formatNumber = (value, digits = 0) =>
  value === null || value === undefined
    ? '-'
    : new Intl.NumberFormat('en-IN', { maximumFractionDigits: digits }).format(value);

const formatCurrency = (value) =>
  value === null || value === undefined
    ? '₹0'
    : `₹${new Intl.NumberFormat('en-IN', { maximumFractionDigits: 0 }).format(value)}`;

const BADGE_CONFIG = {
  EXCELLENT: {
    label: 'Excellent Solar Potential',
    bg: 'border-emerald-400/35 bg-emerald-500/15 text-emerald-300',
    dot: 'bg-[#10B981]',
    description: 'High annual irradiance and optimal solar window ideal for maximum generation.',
  },
  GOOD: {
    label: 'Good Solar Potential',
    bg: 'border-sky-400/35 bg-sky-500/15 text-sky-200',
    dot: 'bg-sky-400',
    description: 'Favorable solar exposure with strong, consistent generation capacity across all seasons.',
  },
  MODERATE: {
    label: 'Moderate Solar Potential',
    bg: 'border-[#F5A623]/40 bg-[#F5A623]/15 text-[#FFC857]',
    dot: 'bg-[#F5A623]',
    description: 'Viable solar capture with minor seasonal weather or cloud cover variances.',
  },
  LOW: {
    label: 'Low Solar Potential',
    bg: 'border-rose-400/35 bg-rose-500/15 text-rose-200',
    dot: 'bg-rose-400',
    description: 'Limited solar irradiance or high cloud cover factors.',
  },
};

const getAssessmentBadgeStyle = (assessment, type = 'standard') => {
  const clean = (assessment || '').toUpperCase();
  if (type === 'risk') {
    if (clean.includes('LOW')) return 'border-emerald-200 bg-emerald-50 text-emerald-700';
    if (clean.includes('MED')) return 'border-amber-200 bg-amber-50 text-amber-800';
    if (clean.includes('HIGH')) return 'border-rose-200 bg-rose-50 text-rose-700';
    return 'border-slate-200 bg-slate-50 text-slate-700';
  }
  if (type === 'battery') {
    if (clean.includes('RECOMMENDED') && !clean.includes('NOT')) {
      return 'border-indigo-200 bg-indigo-50 text-indigo-700';
    }
    if (clean.includes('OPTIONAL')) return 'border-sky-200 bg-sky-50 text-sky-700';
    return 'border-slate-200 bg-slate-50 text-slate-700';
  }
  if (clean.includes('EXCELLENT')) return 'border-emerald-200 bg-emerald-50 text-emerald-700';
  if (clean.includes('GOOD')) return 'border-sky-200 bg-sky-50 text-sky-700';
  if (clean.includes('MODERATE')) return 'border-amber-200 bg-amber-50 text-amber-800';
  if (clean.includes('POOR')) return 'border-rose-200 bg-rose-50 text-rose-700';
  return 'border-slate-200 bg-slate-50 text-slate-700';
};

const getStoredRooftop = () => {
  try {
    return JSON.parse(localStorage.getItem('solarscope.rooftop'));
  } catch {
    return null;
  }
};

const getStoredAnalysis = () => {
  try {
    return JSON.parse(localStorage.getItem('latestAnalysis'));
  } catch {
    return null;
  }
};

const extractRooftopState = (source) => {
  if (!source) {
    return {
      hasLocation: false,
      latitude: null,
      longitude: null,
      address: '',
      polygonCoordinates: null,
      obstacles: [],
      roofArea: 0,
      grossArea: 0,
      obstacleArea: 0,
      analysisId: null,
    };
  }

  const lat = Number(source.latitude);
  const lng = Number(source.longitude);
  const hasLocation = Number.isFinite(lat) && Number.isFinite(lng) && (lat !== 0 || lng !== 0);
  const poly = Array.isArray(source.polygonCoordinates) && source.polygonCoordinates.length >= 3
    ? source.polygonCoordinates
    : null;
  const obs = Array.isArray(source.obstacles) ? source.obstacles : [];
  const polyMetrics = poly ? calculatePolygonMetrics(poly, obs) : null;
  const areaVal = polyMetrics ? polyMetrics.netAreaM2 : Number(source.roofArea || source.area || source.roofAreaM2 || 0);

  return {
    hasLocation,
    latitude: hasLocation ? lat : null,
    longitude: hasLocation ? lng : null,
    address: source.address || source.location || source.locationName || '',
    polygonCoordinates: poly,
    obstacles: obs,
    roofArea: Number.isFinite(areaVal) ? areaVal : 0,
    grossArea: polyMetrics ? polyMetrics.grossAreaM2 : Number(source.grossArea || areaVal || 0),
    obstacleArea: polyMetrics ? polyMetrics.obstacleAreaM2 : Number(source.obstacleArea || 0),
    analysisId: source.analysisId || source.id || null,
  };
};

const SolarPotential = () => {
  const routerLocation = useLocation();
  const { t, language } = useLanguage();
  const { user } = useAuth();

  const initialSource = routerLocation.state?.rooftop || getStoredRooftop() || getStoredAnalysis();
  const initialState = useMemo(() => extractRooftopState(initialSource), [initialSource]);

  const [hasLocation, setHasLocation] = useState(initialState.hasLocation);
  const [latitude, setLatitude] = useState(initialState.latitude);
  const [longitude, setLongitude] = useState(initialState.longitude);
  const [address, setAddress] = useState(initialState.address || 'Selected Rooftop Site');
  const [polygonCoordinates, setPolygonCoordinates] = useState(initialState.polygonCoordinates);
  const [obstacles, setObstacles] = useState(initialState.obstacles);
  const [roofArea, setRoofArea] = useState(initialState.roofArea);
  const [obstacleArea, setObstacleArea] = useState(initialState.obstacleArea);
  const [activeAnalysisId, setActiveAnalysisId] = useState(initialState.analysisId);

  const [solarData, setSolarData] = useState(null);
  const [assessedTimestamp, setAssessedTimestamp] = useState(null);
  const [isLoading, setIsLoading] = useState(initialState.hasLocation);
  const [error, setError] = useState('');
  const [isSaving, setIsSaving] = useState(false);
  const [isDownloadingPdf, setIsDownloadingPdf] = useState(false);
  const [saveSuccess, setSaveSuccess] = useState('');
  const [saveError, setSaveError] = useState('');

  // AI Recommendation Engine state
  const [aiRecommendation, setAiRecommendation] = useState(null);
  const [isGeneratingAI, setIsGeneratingAI] = useState(false);
  const [aiError, setAiError] = useState('');
  const [aiSuccess, setAiSuccess] = useState('');
  const [showHistoryModal, setShowHistoryModal] = useState(false);
  const [aiHistory, setAiHistory] = useState([]);
  const [isLoadingHistory, setIsLoadingHistory] = useState(false);
  const [historyError, setHistoryError] = useState('');

  const abortControllerRef = useRef(null);
  const requestSeqRef = useRef(0);

  // Fetch technical solar potential assessment from backend (PVGIS + Open-Meteo Weather API)
  const fetchSolarPotential = useCallback(async (lat, lng, area, addr) => {
    if (lat === null || lng === null || !Number.isFinite(lat) || !Number.isFinite(lng)) {
      setIsLoading(false);
      setSolarData(null);
      return;
    }

    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
    }
    const controller = new AbortController();
    abortControllerRef.current = controller;
    const seq = ++requestSeqRef.current;

    setIsLoading(true);
    setSolarData(null);
    setError('');
    setSaveSuccess('');
    setSaveError('');

    try {
      const data = await solarApiService.getSolarPotential(lat, lng, area, addr, controller.signal);
      if (seq !== requestSeqRef.current) return;
      setSolarData(data);
      setAssessedTimestamp(data?.assessedAt || new Date().toISOString());
    } catch (err) {
      if (err?.name === 'AbortError' || seq !== requestSeqRef.current) return;
      console.warn('Solar potential assessment notice:', err.message);
      setSolarData(null);
      setError(err.message || 'Solar data unavailable for this rooftop.');
    } finally {
      if (seq === requestSeqRef.current) {
        setIsLoading(false);
      }
    }
  }, []);

  useEffect(() => {
    const handleUpdate = () => {
      const updatedRaw = getStoredRooftop() || getStoredAnalysis();
      const next = extractRooftopState(updatedRaw);
      setHasLocation(next.hasLocation);
      setLatitude(next.latitude);
      setLongitude(next.longitude);
      setAddress(next.address || 'Selected Rooftop Site');
      setPolygonCoordinates(next.polygonCoordinates);
      setObstacles(next.obstacles);
      setRoofArea(next.roofArea);
      setObstacleArea(next.obstacleArea);
      setActiveAnalysisId(next.analysisId);
    };
    window.addEventListener('storage', handleUpdate);
    window.addEventListener('solarscope:analysis-updated', handleUpdate);
    return () => {
      window.removeEventListener('storage', handleUpdate);
      window.removeEventListener('solarscope:analysis-updated', handleUpdate);
    };
  }, []);

  useEffect(() => {
    if (hasLocation && latitude !== null && longitude !== null) {
      fetchSolarPotential(latitude, longitude, roofArea, address);
    } else {
      setIsLoading(false);
      setSolarData(null);
    }
    return () => {
      if (abortControllerRef.current) {
        abortControllerRef.current.abort();
      }
    };
  }, [hasLocation, latitude, longitude, roofArea, address, fetchSolarPotential]);

  // Load latest AI recommendation on component mount
  useEffect(() => {
    const fetchLatestAI = async () => {
      try {
        const latest = await aiRecommendationService.getLatestRecommendation();
        if (latest) {
          setAiRecommendation(latest);
        }
      } catch (err) {
        console.warn('Could not load latest AI recommendation:', err);
      }
    };
    fetchLatestAI();
  }, []);

  // Handle saving solar analysis to PostgreSQL
  const handleSaveAnalysis = async () => {
    if (!solarData) return;
    setIsSaving(true);
    setSaveError('');
    setSaveSuccess('');

    try {
      const payload = {
        analysisId: activeAnalysisId || null,
        latitude: solarData.latitude,
        longitude: solarData.longitude,
        address: solarData.address,
        roofAreaM2: solarData.roofAreaM2,
        annualIrradianceKwhM2: solarData.annualIrradianceKwhM2,
        annualGenerationKwh: solarData.annualGenerationKwh,
        monthlyGenerationJson: solarData.monthlyGeneration
          ? JSON.stringify(solarData.monthlyGeneration)
          : null,
        peakSunHours: solarData.peakSunHours,
        cloudCoverPercent: solarData.cloudCoverPercent,
        temperatureAvg: solarData.temperatureAvg,
        systemSizeKWp: solarData.systemSizeKWp,
        estimatedPanelCount: solarData.estimatedPanelCount,
        weatherAdjustmentFactor: solarData.weatherAdjustmentFactor,
        roofUtilizationPercent: solarData.roofUtilizationPercent,
        annualSavings: solarData.annualSavings,
        paybackPeriod: solarData.paybackYears ?? solarData.paybackPeriod,
        paybackYears: solarData.paybackYears ?? solarData.paybackPeriod,
        carbonOffsetKg: solarData.carbonOffsetKg,
        homesPowered: solarData.homesPowered,
        solarScore: solarData.solarScore,
        recommendationLevel: solarData.recommendationLevel,
        polygonCoordinatesJson: polygonCoordinates
          ? JSON.stringify(polygonCoordinates)
          : solarData.polygonCoordinatesJson,
      };

      const saved = await solarApiService.saveSolarPotential(payload);
      if (saved?.analysisId) {
        setActiveAnalysisId(saved.analysisId);
        try {
          const existingRooftop = getStoredRooftop();
          if (existingRooftop) {
            localStorage.setItem(
              'solarscope.rooftop',
              JSON.stringify({ ...existingRooftop, analysisId: saved.analysisId })
            );
          }
          const existingAnalysis = getStoredAnalysis();
          if (existingAnalysis) {
            localStorage.setItem(
              'latestAnalysis',
              JSON.stringify({ ...existingAnalysis, id: saved.analysisId })
            );
          }
        } catch {
          // Ignore storage sync error
        }
      }
      setSolarData((prev) =>
        prev
          ? {
              ...prev,
              id: saved.id,
              analysisId: saved.analysisId ?? prev.analysisId,
              createdAt: saved.createdAt || prev.createdAt,
            }
          : prev
      );
      window.dispatchEvent(new Event('storage'));
      setSaveSuccess(
        `Assessment saved! Records created in Solar Potential (#${saved.id}), History, My Proposals, and Reports.`
      );
      setTimeout(() => setSaveSuccess(''), 6000);
    } catch (err) {
      setSaveError(err.message || 'Failed to save solar assessment.');
    } finally {
      setIsSaving(false);
    }
  };

  // Generate AI Recommendation using exact backend contract keys (no synthetic numeric fallbacks)
  const handleGenerateAIRecommendation = async () => {
    if (!solarData) return;
    setIsGeneratingAI(true);
    setAiError('');
    setAiSuccess('');

    try {
      const payload = {
        analysisId: solarData.analysisId ?? activeAnalysisId ?? null,
        solarScore: solarData.solarScore ?? null,
        annualIrradianceKwhM2: solarData.annualIrradianceKwhM2 ?? null,
        annualGeneration: solarData.annualGenerationKwh ?? solarData.annualEnergyKwh ?? null,
        annualSavings: solarData.annualSavings ?? null,
        paybackPeriod: solarData.paybackYears ?? solarData.paybackPeriod ?? null,
        roofArea: solarData.roofAreaM2 ?? (roofArea > 0 ? roofArea : null),
        usableArea:
          solarData.usableAreaM2 ??
          solarData.maxArrayArea ??
          (solarData.roofAreaM2 != null && solarData.roofUtilizationPercent != null
            ? solarData.roofAreaM2 * (solarData.roofUtilizationPercent / 100)
            : null),
        systemSize: solarData.systemSizeKWp ?? null,
        panelCount: solarData.estimatedPanelCount ?? solarData.maxArrayPanels ?? null,
        carbonOffset: solarData.carbonOffsetKg ?? null,
        homesPowered: solarData.homesPowered ?? null,
        address: solarData.address ?? address,
        peakSunHours: solarData.peakSunHours ?? null,
        cloudCoverPercent: solarData.cloudCoverPercent ?? null,
        temperatureAvg: solarData.temperatureAvg ?? null,
      };

      const result = await aiRecommendationService.generateRecommendation(payload);
      setAiRecommendation(result);
      setAiSuccess('AI Solar Advisor analysis generated from verified site telemetry!');
      setTimeout(() => setAiSuccess(''), 5000);
    } catch (err) {
      setAiError(err.message || 'Failed to generate AI recommendation.');
    } finally {
      setIsGeneratingAI(false);
    }
  };

  // Open history modal and fetch past AI recommendations
  const handleOpenHistory = async () => {
    setShowHistoryModal(true);
    setIsLoadingHistory(true);
    setHistoryError('');
    try {
      const history = await aiRecommendationService.getHistory();
      setAiHistory(Array.isArray(history) ? history : []);
    } catch (err) {
      console.warn('Failed to load recommendation history:', err);
      setAiHistory([]);
      setHistoryError(err.message || 'Unable to retrieve AI recommendation history.');
    } finally {
      setIsLoadingHistory(false);
    }
  };

  // Download PDF Report
  const handleDownloadPDF = async () => {
    if (!solarData || isDownloadingPdf) return;
    setIsDownloadingPdf(true);
    try {
      await downloadSolarPotentialReport(solarData, user, aiRecommendation, language, {
        polygonCoordinates,
        obstacles,
        grossArea: initialState.grossArea || (roofArea + obstacleArea),
        obstacleArea,
        assessedTimestamp,
        isDefaultAssumedRoof,
      });
    } finally {
      setIsDownloadingPdf(false);
    }
  };

  const hasMonthlyIrradiance = useMemo(
    () =>
      Boolean(
        solarData?.monthlyGeneration?.some(
          (m) => typeof m.irradianceKwhM2 === 'number' && m.irradianceKwhM2 > 0
        )
      ),
    [solarData]
  );

  // Chart.js Configuration for Monthly Solar Generation (& real PVGIS Irradiance if present)
  const chartData = useMemo(() => {
    if (!solarData?.monthlyGeneration || solarData.monthlyGeneration.length === 0) {
      return { labels: [], datasets: [] };
    }

    const labels = solarData.monthlyGeneration.map((m) => m.month);
    const generationPoints = solarData.monthlyGeneration.map((m) => m.generationKwh);
    const datasets = [
      {
        type: 'bar',
        label: 'Monthly Solar Generation (kWh)',
        data: generationPoints,
        backgroundColor: 'rgba(245, 166, 35, 0.88)',
        hoverBackgroundColor: '#FFC857',
        borderColor: '#D97706',
        borderWidth: 1,
        borderRadius: 8,
        yAxisID: 'y',
        order: 2,
      },
    ];

    if (hasMonthlyIrradiance) {
      datasets.push({
        type: 'line',
        label: 'Monthly In-Plane Irradiance (kWh/m²)',
        data: solarData.monthlyGeneration.map((m) => m.irradianceKwhM2),
        borderColor: '#10B981',
        backgroundColor: 'rgba(16, 185, 129, 0.12)',
        borderWidth: 2.5,
        pointBackgroundColor: '#10B981',
        pointBorderColor: '#FFFFFF',
        pointBorderWidth: 1.5,
        pointRadius: 4,
        tension: 0.35,
        fill: true,
        yAxisID: 'yIrradiance',
        order: 1,
      });
    }

    return { labels, datasets };
  }, [solarData, hasMonthlyIrradiance]);

  const chartOptions = useMemo(
    () => ({
      responsive: true,
      maintainAspectRatio: false,
      plugins: {
        legend: {
          position: 'top',
          labels: {
            boxWidth: 12,
            font: { size: 12, family: 'Inter, sans-serif', weight: '600' },
            color: '#64748B',
          },
        },
        tooltip: {
          backgroundColor: '#0B1424',
          borderColor: 'rgba(245, 166, 35, 0.35)',
          borderWidth: 1,
          padding: 12,
          cornerRadius: 10,
          titleColor: '#FFC857',
          titleFont: { size: 12, weight: 'bold', family: 'Manrope, sans-serif' },
          bodyFont: { size: 12, family: 'Inter, sans-serif' },
          callbacks: {
            label: (context) => {
              const val = context.parsed.y;
              const unit = context.dataset.yAxisID === 'yIrradiance' ? 'kWh/m²' : 'kWh';
              return ` ${context.dataset.label}: ${new Intl.NumberFormat('en-IN', { maximumFractionDigits: 1 }).format(val)} ${unit}`;
            },
          },
        },
      },
      scales: {
        x: {
          grid: { display: false },
          ticks: { color: '#64748B', font: { size: 11, weight: '500' } },
        },
        y: {
          position: 'left',
          grid: { color: 'rgba(226, 232, 240, 0.7)' },
          ticks: {
            color: '#64748B',
            callback: (value) =>
              value >= 1000 ? `${(value / 1000).toFixed(1).replace(/\.0$/, '')}k` : `${value}`,
            font: { size: 11 },
          },
        },
        ...(hasMonthlyIrradiance
          ? {
              yIrradiance: {
                position: 'right',
                grid: { drawOnChartArea: false },
                ticks: {
                  color: '#10B981',
                  callback: (value) => `${value}`,
                  font: { size: 11 },
                },
              },
            }
          : {}),
      },
    }),
    [hasMonthlyIrradiance]
  );

  const badgeInfo = solarData?.solarQualityBadge
    ? BADGE_CONFIG[solarData.solarQualityBadge] || null
    : null;

  const annualGenTotal = solarData?.annualGenerationKwh ?? solarData?.annualEnergyKwh ?? null;
  const scorePercent = Math.max(0, Math.min(100, Number(solarData?.solarScore ?? 0)));

  const prefersReducedMotion = useMemo(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return false;
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  }, []);

  const [gaugePercent, setGaugePercent] = useState(0);

  useEffect(() => {
    if (!solarData) {
      setGaugePercent(0);
      return;
    }
    if (prefersReducedMotion) {
      setGaugePercent(scorePercent);
      return;
    }
    setGaugePercent(0);
    const frameId = window.requestAnimationFrame(() => {
      setGaugePercent(scorePercent);
    });
    return () => window.cancelAnimationFrame(frameId);
  }, [solarData, scorePercent, prefersReducedMotion]);

  const monthlySumKwh = useMemo(() => {
    if (!solarData?.monthlyGeneration?.length) return null;
    return Math.round(
      solarData.monthlyGeneration.reduce((sum, m) => sum + Number(m.generationKwh || 0), 0)
    );
  }, [solarData]);

  const monthlyExtremes = useMemo(() => {
    const months = solarData?.monthlyGeneration;
    if (!Array.isArray(months) || months.length === 0) return null;
    return months.reduce(
      (acc, m) => {
        const val = Number(m.generationKwh || 0);
        if (!acc.peak || val > acc.peak.generationKwh) acc.peak = m;
        if (!acc.low || val < acc.low.generationKwh) acc.low = m;
        return acc;
      },
      { peak: null, low: null }
    );
  }, [solarData]);

  const panelCount = solarData?.estimatedPanelCount ?? solarData?.maxArrayPanels ?? null;
  const derivedPanelWatts = useMemo(() => {
    if (solarData?.panelCapacityWatts > 0) return Math.round(solarData.panelCapacityWatts);
    if (solarData?.systemSizeKWp > 0 && panelCount > 0) {
      return Math.round((solarData.systemSizeKWp * 1000) / panelCount);
    }
    return null;
  }, [solarData?.panelCapacityWatts, solarData?.systemSizeKWp, panelCount]);

  const derivedCapEx = useMemo(() => {
    if (solarData?.installationCost > 0) return solarData.installationCost;
    if (solarData?.systemSizeKWp > 0) return Math.round(solarData.systemSizeKWp * 45000);
    return null;
  }, [solarData?.installationCost, solarData?.systemSizeKWp]);

  const isDefaultAssumedRoof = Boolean(hasLocation && roofArea <= 0 && solarData?.roofAreaM2 === 120);

  const aiMatchesActiveSite = useMemo(() => {
    if (!aiRecommendation || !solarData) return true;
    if (
      activeAnalysisId &&
      aiRecommendation.analysisId &&
      Number(activeAnalysisId) !== Number(aiRecommendation.analysisId)
    ) {
      return false;
    }
    if (
      aiRecommendation.annualGeneration != null &&
      annualGenTotal != null &&
      Math.abs(aiRecommendation.annualGeneration - annualGenTotal) >
        Math.max(100, annualGenTotal * 0.05)
    ) {
      return false;
    }
    return true;
  }, [aiRecommendation, solarData, activeAnalysisId, annualGenTotal]);

  const chartOptionsWithMotion = useMemo(
    () => ({
      ...chartOptions,
      animation: {
        duration: prefersReducedMotion ? 0 : 650,
        easing: 'easeOutQuart',
      },
    }),
    [chartOptions, prefersReducedMotion]
  );

  const radialCircumference = 2 * Math.PI * 44;
  const radialStrokeOffset = radialCircumference * (1 - gaugePercent / 100);

  return (
    <div className="space-y-6 pb-12">
      {/* Page Header */}
      <div className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-[0_8px_30px_-20px_rgba(11,20,36,0.2)] sm:p-6">
        <div className="flex flex-col justify-between gap-4 lg:flex-row lg:items-center">
          <div className="min-w-0 space-y-2">
            <div className="flex flex-wrap items-center gap-2.5">
              <h1 className="font-display text-2xl font-extrabold tracking-tight text-[#172033] sm:text-3xl">
                {t('solarPotentialTitle')}
              </h1>
              <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-200/90 bg-amber-50 px-3 py-1 text-[11px] font-bold text-amber-800">
                <Sun size={12} className="text-[#F5A623]" />
                {solarData?.irradianceSource === 'GEOGRAPHICAL_FALLBACK'
                  ? 'Geographical Model + Weather'
                  : 'PVGIS + Open-Meteo Integration'}
              </span>
              {solarData && (
                <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-[11px] font-semibold text-emerald-700">
                  <span className="h-1.5 w-1.5 rounded-full bg-[#10B981]" />
                  Verified Result
                </span>
              )}
            </div>

            <p className="text-sm text-[#64748B]">{t('solarPotentialSubtitle')}</p>

            <div className="flex flex-wrap items-center gap-2 pt-0.5 text-xs text-[#64748B]">
              <span className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200/80 bg-[#F5F7FB] px-2.5 py-1 font-semibold text-[#172033]">
                <MapPin size={13} className="shrink-0 text-[#F5A623]" />
                <span className="truncate max-w-[260px] sm:max-w-md">
                  {hasLocation ? address : 'No location selected'}
                </span>
              </span>
              {hasLocation && latitude != null && longitude != null && (
                <span className="rounded-lg border border-slate-200/80 bg-[#F5F7FB] px-2.5 py-1 font-mono text-[11px] text-[#172033] tabular-nums">
                  {latitude.toFixed(4)}° N, {longitude.toFixed(4)}° E
                </span>
              )}
              {solarData?.peakSunHours != null && (
                <span className="rounded-lg border border-amber-200/70 bg-amber-50/70 px-2.5 py-1 font-semibold text-amber-800 tabular-nums">
                  {t('peakSunHours')}: {formatNumber(solarData.peakSunHours, 1)} hrs/day
                </span>
              )}
              {assessedTimestamp && (
                <span className="inline-flex items-center gap-1 rounded-lg border border-slate-200/80 bg-[#F5F7FB] px-2.5 py-1 text-[11px] text-[#64748B] tabular-nums">
                  <Clock size={12} className="text-slate-400" />
                  <span>
                    Assessed{' '}
                    {new Date(assessedTimestamp).toLocaleTimeString('en-IN', {
                      hour: '2-digit',
                      minute: '2-digit',
                    })}
                  </span>
                </span>
              )}
            </div>
          </div>

          {/* Action Buttons */}
          <div className="flex shrink-0 flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={handleDownloadPDF}
              disabled={!solarData || isLoading || isDownloadingPdf}
              className="inline-flex cursor-pointer items-center gap-2 rounded-xl border border-slate-200/90 bg-white px-4 py-2.5 text-xs font-semibold text-[#172033] shadow-sm transition-all hover:border-[#F5A623]/60 hover:bg-[#F5F7FB] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F5A623]/70 disabled:cursor-not-allowed disabled:opacity-50"
            >
              <FileDown size={15} className="text-[#F5A623]" />
              <span>{isDownloadingPdf ? 'Generating PDF...' : t('downloadPdfAssessment')}</span>
            </button>

            <button
              type="button"
              onClick={handleSaveAnalysis}
              disabled={!solarData || isSaving || isLoading}
              className="inline-flex cursor-pointer items-center gap-2 rounded-xl bg-gradient-to-r from-[#F5A623] to-[#FFC857] px-5 py-2.5 text-xs font-bold text-[#0B1424] shadow-[0_12px_28px_-12px_rgba(245,166,35,0.6)] transition-all hover:-translate-y-0.5 hover:shadow-[0_16px_32px_-12px_rgba(245,166,35,0.75)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0B1424] disabled:cursor-not-allowed disabled:opacity-60 disabled:hover:translate-y-0"
            >
              <Sparkles size={15} />
              <span>{isSaving ? t('savingSolarAnalysis') : t('saveSolarAnalysis')}</span>
            </button>
          </div>
        </div>
      </div>

      {/* Notifications */}
      {isDefaultAssumedRoof && (
        <div className="flex flex-wrap items-center justify-between gap-2.5 rounded-2xl border border-amber-200 bg-amber-50 p-3.5 text-xs font-medium text-amber-900 shadow-sm">
          <div className="flex items-center gap-2">
            <Info size={16} className="shrink-0 text-[#F5A623]" />
            <span>
              No custom rooftop boundary was drawn for this location. Assessment is using the backend <strong>120.0 m²</strong> benchmark assumption.
            </span>
          </div>
          <Link to="/map" className="font-bold text-[#0B1424] underline hover:text-[#F5A623]">
            Draw actual roof on Map →
          </Link>
        </div>
      )}
      {saveSuccess && (
        <div className="flex items-center gap-2.5 rounded-2xl border border-emerald-200 bg-emerald-50 p-3.5 text-sm font-medium text-emerald-800 shadow-sm">
          <CheckCircle2 size={18} className="shrink-0 text-[#10B981]" />
          <span>{saveSuccess}</span>
        </div>
      )}
      {saveError && (
        <div className="flex items-center gap-2.5 rounded-2xl border border-rose-200 bg-rose-50 p-3.5 text-sm font-medium text-rose-800 shadow-sm">
          <AlertCircle size={18} className="shrink-0 text-rose-600" />
          <span>{saveError}</span>
        </div>
      )}
      {aiSuccess && (
        <div className="flex items-center gap-2.5 rounded-2xl border border-indigo-200 bg-indigo-50 p-3.5 text-sm font-medium text-indigo-800 shadow-sm">
          <Sparkles size={18} className="shrink-0 text-indigo-600" />
          <span>{aiSuccess}</span>
        </div>
      )}
      {aiError && (
        <div className="flex items-center gap-2.5 rounded-2xl border border-rose-200 bg-rose-50 p-3.5 text-sm font-medium text-rose-800 shadow-sm">
          <AlertCircle size={18} className="shrink-0 text-rose-600" />
          <span>{aiError}</span>
        </div>
      )}

      {/* Loading Experience with Progress Card & Skeletons */}
      {isLoading && (
        <div className="space-y-6">
          <div className="relative overflow-hidden rounded-3xl border border-slate-800/80 bg-gradient-to-br from-[#0B1424] to-[#101E32] p-8 text-center text-white shadow-xl">
            <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-2xl border border-[#F5A623]/35 bg-[#F5A623]/15 text-[#FFC857]">
              <Sun size={28} className="animate-pulse" />
            </div>
            <div className="mx-auto max-w-lg space-y-2">
              <h3 className="font-display text-lg font-bold">{t('analyzingPvgisWeather')}</h3>
              <p className="text-xs leading-relaxed text-slate-300">
                {t('pvgisRetrievingDesc')}
              </p>
            </div>

            <div className="mt-5 flex flex-wrap items-center justify-center gap-2 text-[11px] font-semibold">
              <span className="rounded-full border border-[#F5A623]/30 bg-[#F5A623]/15 px-3 py-1 text-[#FFC857]">
                PVGIS Irradiance
              </span>
              <span className="rounded-full border border-sky-400/30 bg-sky-500/15 px-3 py-1 text-sky-200">
                Open-Meteo Microclimate
              </span>
              <span className="rounded-full border border-[#10B981]/30 bg-[#10B981]/15 px-3 py-1 text-emerald-200">
                Yield &amp; Carbon Engine
              </span>
            </div>

            <div className="mx-auto mt-5 h-1.5 w-56 overflow-hidden rounded-full bg-white/10">
              <div className="animate-solar-progress h-full rounded-full bg-gradient-to-r from-[#F5A623] to-[#FFC857]" />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-4 md:grid-cols-3 lg:grid-cols-5">
            {Array.from({ length: 10 }).map((_, i) => (
              <div key={i} className="h-28 animate-pulse rounded-2xl bg-white/80" />
            ))}
          </div>
        </div>
      )}

      {/* Empty State: No Location Selected */}
      {!isLoading && !hasLocation && !error && (
        <div className="mx-auto my-8 max-w-2xl text-center">
          <Card className="border-2 border-dashed border-slate-300 bg-white p-8">
            <div className="mx-auto mb-3 flex h-14 w-14 items-center justify-center rounded-2xl border border-amber-200 bg-amber-50 text-[#F5A623]">
              <MapPin size={26} />
            </div>
            <h2 className="font-display text-lg font-bold text-[#172033]">
              No Rooftop Location Selected
            </h2>
            <p className="mx-auto mt-1.5 mb-5 max-w-md text-xs leading-relaxed text-[#64748B]">
              Select a building on the satellite map and outline your rooftop boundary to run PVGIS solar irradiance and Open-Meteo meteorological calculations.
            </p>
            <Link
              to="/map"
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl bg-gradient-to-r from-[#F5A623] to-[#FFC857] px-4 py-2.5 text-xs font-bold text-[#0B1424] shadow-sm transition-all hover:opacity-95"
            >
              <span>Select Rooftop on Map</span>
              <ArrowRight size={14} />
            </Link>
          </Card>
        </div>
      )}

      {/* No Coverage Fallback / Error Handling */}
      {!isLoading && error && (
        <div className="mx-auto my-8 max-w-2xl text-center">
          <Card className="border-2 border-dashed border-slate-300 bg-white p-8">
            <div className="mx-auto mb-3 flex h-14 w-14 items-center justify-center rounded-2xl border border-amber-200 bg-amber-50 text-[#F5A623]">
              <Info size={26} />
            </div>
            <h2 className="font-display text-lg font-bold text-[#172033]">
              {t('solarDataUnavailable')}
            </h2>
            <p className="mx-auto mt-1.5 mb-5 max-w-md text-xs leading-relaxed text-[#64748B]">
              {error}
            </p>

            <div className="flex flex-wrap items-center justify-center gap-3">
              <button
                type="button"
                onClick={() => fetchSolarPotential(latitude, longitude, roofArea, address)}
                className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl bg-[#0B1424] px-4 py-2.5 text-xs font-semibold text-white transition-colors hover:bg-[#101E32]"
              >
                <RefreshCw size={14} />
                <span>{t('retryAssessment')}</span>
              </button>

              <Link
                to="/map"
                className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl bg-gradient-to-r from-[#F5A623] to-[#FFC857] px-4 py-2.5 text-xs font-bold text-[#0B1424] shadow-sm transition-all hover:opacity-95"
              >
                <span>Select Rooftop on Map</span>
                <ArrowRight size={14} />
              </Link>
            </div>
          </Card>
        </div>
      )}

      {/* Technical Dashboard Content */}
      {!isLoading && solarData && (
        <>
          {/* Solar Quality Index & Hero Summary */}
          <div
            style={{ '--dash-stagger': '40ms' }}
            className="animate-dash-enter relative overflow-hidden rounded-3xl border border-slate-800/80 bg-gradient-to-br from-[#0B1424] via-[#101E32] to-[#132540] p-6 text-white shadow-[0_22px_50px_-22px_rgba(11,20,36,0.58)] sm:p-7"
          >
            <div className="animate-hero-sky-glow pointer-events-none absolute -bottom-16 -right-12 h-60 w-60 rounded-full bg-[#F5A623]/15 blur-3xl" />
            <div className="animate-hero-sky-glow pointer-events-none absolute -top-16 left-1/3 h-44 w-44 rounded-full bg-emerald-500/10 blur-3xl" />

            <div className="relative z-10 flex flex-col justify-between gap-6 lg:flex-row lg:items-center">
              <div className="flex flex-col gap-5 sm:flex-row sm:items-center">
                {/* Precision SVG Radial Solar Score Gauge */}
                <div className="relative flex h-28 w-28 shrink-0 items-center justify-center">
                  <div className="animate-hero-sky-glow pointer-events-none absolute inset-2 rounded-full bg-[#F5A623]/15 blur-md" />
                  <svg className="relative h-28 w-28 -rotate-90" viewBox="0 0 100 100" aria-label="Solar Score Gauge">
                    <circle
                      cx="50"
                      cy="50"
                      r="44"
                      fill="none"
                      stroke="rgba(255,255,255,0.08)"
                      strokeWidth="8"
                    />
                    <circle
                      cx="50"
                      cy="50"
                      r="44"
                      fill="none"
                      stroke="url(#solarScoreGrad)"
                      strokeWidth="8"
                      strokeLinecap="round"
                      strokeDasharray={radialCircumference}
                      strokeDashoffset={radialStrokeOffset}
                      className="transition-[stroke-dashoffset] duration-700 ease-out"
                    />
                    <defs>
                      <linearGradient id="solarScoreGrad" x1="0%" y1="0%" x2="100%" y2="0%">
                        <stop offset="0%" stopColor="#F5A623" />
                        <stop offset="55%" stopColor="#FFC857" />
                        <stop offset="100%" stopColor="#10B981" />
                      </linearGradient>
                    </defs>
                  </svg>
                  <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
                    <span className="font-display text-2xl font-extrabold tracking-tight text-white tabular-nums">
                      {solarData.solarScore ?? '—'}
                    </span>
                    <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                      / 100
                    </span>
                  </div>
                </div>

                <div className="space-y-2.5">
                  <div className="flex flex-wrap items-center gap-2">
                    {badgeInfo ? (
                      <span
                        className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-bold ${badgeInfo.bg}`}
                      >
                        <span className={`h-2 w-2 rounded-full ${badgeInfo.dot}`} />
                        {solarData.solarQualityLabel || badgeInfo.label}
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1.5 rounded-full border border-slate-600 bg-slate-800/60 px-3 py-1 text-xs font-bold text-slate-300">
                        Rating Unavailable
                      </span>
                    )}
                    <span className="text-[11px] font-medium text-slate-400">
                      {t('technicalQualityIndex')}
                    </span>
                  </div>

                  <p className="max-w-lg text-xs leading-relaxed text-slate-300">
                    {badgeInfo?.description ||
                      'Quality score classification normalized against PVGIS annual solar irradiance and cloud attenuation.'}
                  </p>

                  <div className="flex flex-wrap items-center gap-2 pt-0.5 text-[11px] text-slate-300">
                    <span className="rounded-lg border border-white/10 bg-white/[0.05] px-2.5 py-1 font-medium tabular-nums">
                      Roof Input:{' '}
                      <strong className="text-white">
                        {formatNumber(solarData.roofAreaM2, 1)} m²
                      </strong>
                      {isDefaultAssumedRoof
                        ? ' (benchmark fallback)'
                        : obstacleArea > 0
                          ? ` (net after −${formatNumber(obstacleArea, 0)} m² obstacles)`
                          : ' (measured)'}
                    </span>
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3 lg:min-w-[440px] lg:shrink-0">
                <div className="min-w-0 rounded-2xl border border-white/10 bg-white/[0.05] p-3.5 transition-all hover:border-[#F5A623]/45 hover:bg-white/[0.08]">
                  <div className="flex items-center justify-between gap-2 text-[11px] font-medium text-slate-400">
                    <span>{t('annualGeneration')}</span>
                    <Zap size={14} className="text-[#FFC857]" />
                  </div>
                  <p className="mt-1.5 break-all font-display text-lg font-extrabold text-[#FFC857] tabular-nums xl:text-xl">
                    {formatNumber(annualGenTotal)}{' '}
                    <span className="text-xs font-normal text-slate-400">kWh</span>
                  </p>
                </div>

                <div className="min-w-0 rounded-2xl border border-white/10 bg-white/[0.05] p-3.5 transition-all hover:border-sky-400/45 hover:bg-white/[0.08]">
                  <div className="flex items-center justify-between gap-2 text-[11px] font-medium text-slate-400">
                    <span>{t('peakSunHours')}</span>
                    <Sun size={14} className="text-sky-300" />
                  </div>
                  <p className="mt-1.5 font-display text-lg font-extrabold text-sky-300 tabular-nums xl:text-xl">
                    {formatNumber(solarData.peakSunHours, 1)}{' '}
                    <span className="text-xs font-normal text-slate-400">hrs/day</span>
                  </p>
                </div>

                <div className="min-w-0 rounded-2xl border border-white/10 bg-white/[0.05] p-3.5 transition-all hover:border-[#10B981]/45 hover:bg-white/[0.08]">
                  <div className="flex items-center justify-between gap-2 text-[11px] font-medium text-slate-400">
                    <span>{t('carbonReduction')}</span>
                    <TreePine size={14} className="text-[#10B981]" />
                  </div>
                  <p className="mt-1.5 break-all font-display text-lg font-extrabold text-[#10B981] tabular-nums xl:text-xl">
                    {formatNumber(solarData.carbonOffsetKg)}{' '}
                    <span className="text-xs font-normal text-slate-400">kg CO₂</span>
                  </p>
                </div>
              </div>
            </div>

            {/* Dedicated Lightweight Energy Conversion Flow Indicator */}
            <div className="relative z-10 mt-5 border-t border-white/10 pt-3.5">
              <div className="flex flex-wrap items-center justify-between gap-3 text-[11px] text-slate-300">
                <div className="flex items-center gap-2">
                  <span className="h-2 w-2 rounded-full bg-[#F5A623]" />
                  <span>
                    Solar Input:{' '}
                    <strong className="text-white tabular-nums">
                      {formatNumber(solarData.annualIrradianceKwhM2, 0)} kWh/m²
                    </strong>
                  </span>
                </div>
                <div className="hidden flex-1 items-center px-2 sm:flex">
                  <div className="relative h-0.5 w-full overflow-hidden rounded-full bg-white/10">
                    <div className="animate-dash-pulse-line h-full w-full bg-gradient-to-r from-transparent via-[#F5A623] to-[#10B981]" />
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <span className="h-2 w-2 rounded-full bg-sky-400" />
                  <span>
                    Array Rating:{' '}
                    <strong className="text-white tabular-nums">
                      {formatNumber(solarData.systemSizeKWp, 2)} kWp
                    </strong>
                  </span>
                </div>
                <div className="hidden flex-1 items-center px-2 sm:flex">
                  <div className="relative h-0.5 w-full overflow-hidden rounded-full bg-white/10">
                    <div className="animate-dash-pulse-line h-full w-full bg-gradient-to-r from-transparent via-sky-400 to-[#10B981]" />
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <span className="h-2 w-2 rounded-full bg-[#10B981]" />
                  <span>
                    Annual Output:{' '}
                    <strong className="text-[#10B981] tabular-nums">
                      {formatNumber(annualGenTotal)} kWh/yr
                    </strong>
                  </span>
                </div>
              </div>
            </div>
          </div>

          {/* 10 Technical Summary Cards */}
          <div
            style={{ '--dash-stagger': '90ms' }}
            className="animate-dash-enter grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5"
          >
            <Card className="group border-slate-200/80 p-4 transition-all hover:-translate-y-0.5 hover:border-[#F5A623]/45 hover:shadow-md">
              <div className="mb-3 flex items-center justify-between">
                <span className="text-xs font-semibold text-[#64748B]">Solar Score</span>
                <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-amber-50 text-[#F5A623] ring-1 ring-amber-200/70">
                  <Gauge size={15} />
                </span>
              </div>
              <p className="font-display text-2xl font-extrabold tracking-tight text-[#172033] tabular-nums">
                {solarData.solarScore ?? 'Unavailable'}
              </p>
              <p className="mt-1.5 text-[11px] font-medium text-[#64748B]">
                {solarData.solarQualityLabel || 'Data unavailable'}
              </p>
            </Card>

            <Card className="group border-slate-200/80 p-4 transition-all hover:-translate-y-0.5 hover:border-[#F5A623]/45 hover:shadow-md">
              <div className="mb-3 flex items-center justify-between">
                <span className="text-xs font-semibold text-[#64748B]">{t('annualIrradiance')}</span>
                <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-amber-50 text-[#F5A623] ring-1 ring-amber-200/70">
                  <Sun size={15} />
                </span>
              </div>
              <p className="break-all font-display text-2xl font-extrabold tracking-tight text-[#172033] tabular-nums">
                {formatNumber(solarData.annualIrradianceKwhM2, 1)}{' '}
                <span className="text-xs font-semibold text-[#64748B]">kWh/m²</span>
              </p>
              <p className="mt-1.5 text-[11px] font-medium text-[#64748B]">
                {solarData.irradianceSource === 'GEOGRAPHICAL_FALLBACK'
                  ? 'Latitude fallback estimate'
                  : 'PVGIS in-plane solar irradiation'}
              </p>
            </Card>

            <Card className="group border-slate-200/80 p-4 transition-all hover:-translate-y-0.5 hover:border-[#F5A623]/45 hover:shadow-md">
              <div className="mb-3 flex items-center justify-between">
                <span className="text-xs font-semibold text-[#64748B]">{t('annualGeneration')}</span>
                <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-amber-50 text-[#F5A623] ring-1 ring-amber-200/70">
                  <Zap size={15} />
                </span>
              </div>
              <p className="break-all font-display text-2xl font-extrabold tracking-tight text-[#172033] tabular-nums">
                {formatNumber(annualGenTotal)}{' '}
                <span className="text-xs font-semibold text-[#64748B]">kWh</span>
              </p>
              <p className="mt-1.5 break-all text-[11px] font-medium text-[#64748B] tabular-nums">
                {annualGenTotal != null ? `Avg ~${formatNumber(annualGenTotal / 12)} kWh / mo` : 'Data unavailable'}
              </p>
            </Card>

            <Card className="group border-slate-200/80 p-4 transition-all hover:-translate-y-0.5 hover:border-indigo-300 hover:shadow-md">
              <div className="mb-3 flex items-center justify-between">
                <span className="text-xs font-semibold text-[#64748B]">{t('roofArea')}</span>
                <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-indigo-50 text-indigo-600 ring-1 ring-indigo-200/70">
                  <Layers size={15} />
                </span>
              </div>
              <p className="break-all font-display text-2xl font-extrabold tracking-tight text-[#172033] tabular-nums">
                {formatNumber(solarData.roofAreaM2, 1)}{' '}
                <span className="text-xs font-semibold text-[#64748B]">m²</span>
              </p>
              <p className="mt-1.5 break-all text-[11px] font-medium text-[#64748B] tabular-nums">
                {t('usableArea')}:{' '}
                {formatNumber(
                  solarData.usableAreaM2 ??
                    (solarData.roofAreaM2 != null && solarData.roofUtilizationPercent != null
                      ? solarData.roofAreaM2 * (solarData.roofUtilizationPercent / 100)
                      : null),
                  1
                )}{' '}
                m²
                {obstacleArea > 0 ? ` (−${formatNumber(obstacleArea, 0)} m² obs)` : ''}
              </p>
            </Card>

            <Card className="group border-slate-200/80 p-4 transition-all hover:-translate-y-0.5 hover:border-sky-300 hover:shadow-md">
              <div className="mb-3 flex items-center justify-between">
                <span className="text-xs font-semibold text-[#64748B]">{t('systemSize')}</span>
                <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-sky-50 text-sky-600 ring-1 ring-sky-200/70">
                  <TrendingUp size={15} />
                </span>
              </div>
              <p className="break-all font-display text-2xl font-extrabold tracking-tight text-[#172033] tabular-nums">
                {formatNumber(solarData.systemSizeKWp, 2)}{' '}
                <span className="text-xs font-semibold text-[#64748B]">kWp</span>
              </p>
              <p className="mt-1.5 text-[11px] font-medium text-[#64748B]">
                {panelCount != null && derivedPanelWatts != null
                  ? `${panelCount} × ${derivedPanelWatts}W rated array`
                  : 'DC peak array rating'}
              </p>
            </Card>

            <Card className="group border-slate-200/80 p-4 transition-all hover:-translate-y-0.5 hover:border-[#10B981]/50 hover:shadow-md">
              <div className="mb-3 flex items-center justify-between">
                <span className="text-xs font-semibold text-[#64748B]">{t('estPanelCount')}</span>
                <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-emerald-50 text-[#10B981] ring-1 ring-emerald-200/70">
                  <Sun size={15} />
                </span>
              </div>
              <p className="break-all font-display text-2xl font-extrabold tracking-tight text-[#172033] tabular-nums">
                {panelCount ?? 'Unavailable'}{' '}
                {panelCount != null && <span className="text-xs font-semibold text-[#64748B]">mods</span>}
              </p>
              <p className="mt-1.5 text-[11px] font-medium text-[#64748B]">
                {derivedPanelWatts ? `${derivedPanelWatts}W Monocrystalline (2.0 m²)` : 'Module spec unavailable'}
              </p>
            </Card>

            <Card className="group border-slate-200/80 p-4 transition-all hover:-translate-y-0.5 hover:border-[#10B981]/50 hover:shadow-md">
              <div className="mb-3 flex items-center justify-between">
                <span className="text-xs font-semibold text-[#64748B]">{t('annualSavings')}</span>
                <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-emerald-50 text-[#10B981] ring-1 ring-emerald-200/70">
                  <Banknote size={15} />
                </span>
              </div>
              <p className="break-all font-display text-2xl font-extrabold tracking-tight text-[#10B981] tabular-nums">
                {solarData.annualSavings != null ? formatCurrency(solarData.annualSavings) : 'Unavailable'}
              </p>
              <p className="mt-1.5 text-[11px] font-medium text-[#64748B]">At ₹8.0/kWh benchmark tariff</p>
            </Card>

            <Card className="group border-slate-200/80 p-4 transition-all hover:-translate-y-0.5 hover:border-sky-300 hover:shadow-md">
              <div className="mb-3 flex items-center justify-between">
                <span className="text-xs font-semibold text-[#64748B]">{t('paybackPeriod')}</span>
                <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-sky-50 text-sky-600 ring-1 ring-sky-200/70">
                  <PiggyBank size={15} />
                </span>
              </div>
              <p className="font-display text-2xl font-extrabold tracking-tight text-[#172033] tabular-nums">
                {solarData.paybackYears != null || solarData.paybackPeriod != null ? (
                  <>
                    ~{formatNumber(solarData.paybackYears ?? solarData.paybackPeriod, 1)}{' '}
                    <span className="text-xs font-semibold text-[#64748B]">years</span>
                  </>
                ) : (
                  'Unavailable'
                )}
              </p>
              <p className="mt-1.5 text-[11px] font-medium text-[#64748B] tabular-nums">
                {derivedCapEx ? `CapEx ${formatCurrency(derivedCapEx)} (@ ₹45k/kWp)` : 'ROI amortization period'}
              </p>
            </Card>

            <Card className="group border-slate-200/80 p-4 transition-all hover:-translate-y-0.5 hover:border-[#10B981]/50 hover:shadow-md">
              <div className="mb-3 flex items-center justify-between">
                <span className="text-xs font-semibold text-[#64748B]">{t('carbonReduction')}</span>
                <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200/70">
                  <TreePine size={15} />
                </span>
              </div>
              <p className="break-all font-display text-2xl font-extrabold tracking-tight text-emerald-700 tabular-nums">
                {formatNumber(solarData.carbonOffsetKg)}{' '}
                <span className="text-xs font-semibold text-[#64748B]">kg/yr</span>
              </p>
              <p className="mt-1.5 text-[11px] font-medium text-[#64748B]">
                @ {solarData.carbonOffsetFactor || 0.82} kg CO₂/kWh grid factor
              </p>
            </Card>

            <Card className="group border-slate-200/80 p-4 transition-all hover:-translate-y-0.5 hover:border-teal-300 hover:shadow-md">
              <div className="mb-3 flex items-center justify-between">
                <span className="text-xs font-semibold text-[#64748B]">{t('homesPowered')}</span>
                <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-teal-50 text-teal-600 ring-1 ring-teal-200/70">
                  <Home size={15} />
                </span>
              </div>
              <p className="break-all font-display text-2xl font-extrabold tracking-tight text-[#172033] tabular-nums">
                {formatNumber(solarData.homesPowered, 1)}{' '}
                <span className="text-xs font-semibold text-[#64748B]">homes</span>
              </p>
              <p className="mt-1.5 text-[11px] font-medium text-[#64748B]">@ 3,500 kWh/yr per home</p>
            </Card>
          </div>

          {/* Middle Section: Monthly Curve & Rooftop Satellite Map */}
          <div
            style={{ '--dash-stagger': '140ms' }}
            className="animate-dash-enter grid grid-cols-1 gap-6 lg:grid-cols-3"
          >
            <Card className="overflow-hidden border-slate-200/80 p-0 lg:col-span-2">
              <div className="h-1 w-full bg-gradient-to-r from-[#0B1424] via-[#F5A623] to-[#10B981]" />
              <div className="p-6">
                <div className="mb-4 flex flex-col justify-between gap-2 sm:flex-row sm:items-center">
                  <div>
                    <h3 className="flex items-center gap-2 font-display text-base font-bold text-[#172033]">
                      <Calendar size={17} className="text-[#F5A623]" />
                      <span>{t('monthlyGenerationCurve')}</span>
                    </h3>
                    <p className="mt-0.5 text-xs text-[#64748B]">
                      {hasMonthlyIrradiance
                        ? '12-Month PVGIS generation projection (kWh) and monthly in-plane irradiance (kWh/m²)'
                        : '12-Month PVGIS monthly generation projection (kWh)'}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <div className="rounded-full border border-amber-200/90 bg-amber-50 px-3 py-1 text-xs font-bold text-amber-900 tabular-nums">
                      Annual Total: {formatNumber(annualGenTotal)} kWh
                    </div>
                    {monthlySumKwh !== null &&
                      annualGenTotal != null &&
                      Math.abs(monthlySumKwh - annualGenTotal) > 5 && (
                        <span className="rounded-full border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-medium text-[#64748B] tabular-nums">
                          12-mo sum: {formatNumber(monthlySumKwh)} kWh (rounding delta)
                        </span>
                      )}
                  </div>
                </div>

                {chartData.labels.length > 0 ? (
                  <>
                    <div className="h-72 w-full">
                      <Bar data={chartData} options={chartOptionsWithMotion} />
                    </div>
                    {monthlyExtremes?.peak && monthlyExtremes?.low && (
                      <div className="mt-4 grid grid-cols-1 gap-2.5 border-t border-slate-100 pt-4 sm:grid-cols-3">
                        <div className="rounded-xl border border-slate-100 bg-[#F5F7FB] px-3.5 py-2.5">
                          <span className="block text-[10px] font-bold uppercase tracking-wider text-[#64748B]">
                            Peak Solar Month
                          </span>
                          <span className="mt-0.5 block font-display text-sm font-bold text-[#172033] tabular-nums">
                            {monthlyExtremes.peak.month} •{' '}
                            <span className="text-[#10B981]">
                              {formatNumber(monthlyExtremes.peak.generationKwh)} kWh
                            </span>
                          </span>
                        </div>
                        <div className="rounded-xl border border-slate-100 bg-[#F5F7FB] px-3.5 py-2.5">
                          <span className="block text-[10px] font-bold uppercase tracking-wider text-[#64748B]">
                            Lowest Yield Month
                          </span>
                          <span className="mt-0.5 block font-display text-sm font-bold text-[#172033] tabular-nums">
                            {monthlyExtremes.low.month} •{' '}
                            <span className="text-amber-700">
                              {formatNumber(monthlyExtremes.low.generationKwh)} kWh
                            </span>
                          </span>
                        </div>
                        <div className="rounded-xl border border-slate-100 bg-[#F5F7FB] px-3.5 py-2.5">
                          <span className="block text-[10px] font-bold uppercase tracking-wider text-[#64748B]">
                            Monthly Reconciled Sum
                          </span>
                          <span className="mt-0.5 block font-display text-sm font-bold text-[#172033] tabular-nums">
                            {formatNumber(monthlySumKwh)} kWh
                          </span>
                        </div>
                      </div>
                    )}
                  </>
                ) : (
                  <div className="flex h-72 items-center justify-center rounded-xl border border-dashed border-slate-200 bg-[#F5F7FB] text-xs text-[#64748B]">
                    Monthly generation breakdown unavailable for this assessment.
                  </div>
                )}
              </div>
            </Card>

            {/* Google Map / Satellite Rooftop View */}
            <Card className="flex flex-col overflow-hidden border-slate-200/80 p-0 lg:col-span-1">
              <div className="border-b border-slate-800/80 bg-[#0B1424] p-4 text-white">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="flex items-center gap-1.5 font-display text-sm font-bold">
                    <MapPin size={15} className="text-[#FFC857]" />
                    <span>{t('rooftopSatelliteView')}</span>
                  </h3>
                  <span className="rounded-md border border-[#F5A623]/30 bg-[#F5A623]/15 px-2 py-0.5 text-[10px] font-semibold text-[#FFC857]">
                    {polygonCoordinates?.length >= 3
                      ? obstacles.length > 0
                        ? `Boundary + ${obstacles.length} Obstacle${obstacles.length > 1 ? 's' : ''}`
                        : 'Measured Boundary'
                      : 'Site Marker'}
                  </span>
                </div>
                <p className="mt-1 truncate text-[11px] text-slate-300">{address}</p>
              </div>

              <div className="relative h-72 flex-1 min-h-[280px] w-full">
                {latitude != null && longitude != null ? (
                  <InteractiveMap
                    center={[latitude, longitude]}
                    markerPosition={[latitude, longitude]}
                    markerLabel={address}
                    polygonCoordinates={polygonCoordinates}
                    obstacles={obstacles}
                    isDrawingEnabled={false}
                  />
                ) : (
                  <div className="flex h-full items-center justify-center bg-[#F5F7FB] text-xs text-[#64748B]">
                    Coordinates unavailable
                  </div>
                )}
              </div>

              <div className="flex items-center justify-between border-t border-slate-100 bg-white px-4 py-3 text-[11px] text-[#64748B]">
                <span className="font-mono tabular-nums">
                  {latitude != null && longitude != null
                    ? `${latitude.toFixed(4)}, ${longitude.toFixed(4)}`
                    : 'Unavailable'}
                </span>
                <Link
                  to="/map"
                  className="inline-flex items-center gap-1 font-bold text-[#0B1424] transition-colors hover:text-[#F5A623]"
                >
                  <span>Edit on Map</span>
                  <ArrowRight size={12} />
                </Link>
              </div>
            </Card>
          </div>

          {/* Weather Impact & Meteorological Integration Section */}
          <Card
            style={{ '--dash-stagger': '180ms' }}
            className="animate-dash-enter border-slate-200/80 p-6"
          >
            <div className="mb-5 flex flex-col justify-between gap-2 sm:flex-row sm:items-center">
              <div>
                <h3 className="flex items-center gap-2 font-display text-base font-bold text-[#172033]">
                  <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-sky-50 text-sky-600 ring-1 ring-sky-200/80">
                    <CloudSun size={17} />
                  </span>
                  <span>Weather Impact &amp; Meteorological Integration</span>
                </h3>
                <p className="mt-1 text-xs text-[#64748B]">
                  {solarData.weatherSource === 'REGIONAL_FALLBACK'
                    ? 'Open-Meteo weather service was unavailable; regional standard profile (25% cloud, 28°C) was used.'
                    : 'Open-Meteo meteorological forecast (30m backend cache) paired with PVGIS solar climatology'}
                </p>
              </div>
              <span
                className={`w-fit rounded-full border px-3 py-1 text-[11px] font-semibold ${
                  solarData.weatherSource === 'REGIONAL_FALLBACK'
                    ? 'border-amber-200 bg-amber-50 text-amber-800'
                    : 'border-sky-200 bg-sky-50 text-sky-700'
                }`}
              >
                {solarData.weatherSource === 'REGIONAL_FALLBACK'
                  ? 'Regional Weather Fallback'
                  : solarData.weatherSource === 'OPEN_METEO_LIVE'
                    ? 'Open-Meteo + PVGIS'
                    : 'Open-Meteo / PVGIS Model'}
              </span>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <div className="space-y-1.5 rounded-2xl border border-slate-200/70 bg-[#F5F7FB] p-4">
                <div className="flex items-center justify-between text-[#64748B]">
                  <span className="text-[11px] font-semibold">Cloud Cover Factor</span>
                  <Cloud size={15} className="text-sky-500" />
                </div>
                <p className="font-display text-xl font-extrabold text-[#172033] tabular-nums">
                  {solarData.cloudCoverPercent != null
                    ? `${formatNumber(solarData.cloudCoverPercent, 1)}%`
                    : 'Unavailable'}
                </p>
                <p className="text-[11px] text-[#64748B]">Open-Meteo cloud cover input</p>
              </div>

              <div className="space-y-1.5 rounded-2xl border border-slate-200/70 bg-[#F5F7FB] p-4">
                <div className="flex items-center justify-between text-[#64748B]">
                  <span className="text-[11px] font-semibold">Average Temperature</span>
                  <Thermometer size={15} className="text-amber-600" />
                </div>
                <p className="font-display text-xl font-extrabold text-[#172033] tabular-nums">
                  {solarData.temperatureAvg != null
                    ? `${formatNumber(solarData.temperatureAvg, 1)} °C`
                    : 'Unavailable'}
                </p>
                <p className="text-[11px] text-[#64748B]">Ambient air temp (informational; not derated)</p>
              </div>

              <div className="space-y-1.5 rounded-2xl border border-amber-200/80 bg-amber-50/50 p-4">
                <div className="flex items-center justify-between text-[#64748B]">
                  <span className="text-[11px] font-semibold">Peak Sun Hours</span>
                  <Sun size={15} className="text-[#F5A623]" />
                </div>
                <p className="font-display text-xl font-extrabold text-amber-800 tabular-nums">
                  {solarData.peakSunHours != null
                    ? `${formatNumber(solarData.peakSunHours, 1)} hrs/day`
                    : 'Unavailable'}
                </p>
                <p className="text-[11px] text-[#64748B]">PVGIS daily avg in-plane insolation</p>
              </div>

              <div className="space-y-1.5 rounded-2xl border border-emerald-200/80 bg-emerald-50/50 p-4">
                <div className="flex items-center justify-between text-[#64748B]">
                  <span className="text-[11px] font-semibold">Weather Adjustment</span>
                  <TrendingUp size={15} className="text-[#10B981]" />
                </div>
                <p className="font-display text-xl font-extrabold text-[#10B981] tabular-nums">
                  {formatNumber(solarData.weatherAdjustmentFactor, 3)}
                </p>
                <p className="text-[11px] text-[#64748B]">Cloud factor: 1 − (cloud% × 0.25)</p>
              </div>
            </div>
          </Card>

          {/* Deterministic Solar Recommendations Engine */}
          <Card
            style={{ '--dash-stagger': '220ms' }}
            className="animate-dash-enter border-slate-200/80 p-6"
          >
            <div className="mb-5 flex flex-col justify-between gap-2 sm:flex-row sm:items-center">
              <div>
                <h3 className="flex items-center gap-2 font-display text-base font-bold text-[#172033]">
                  <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-amber-50 text-[#F5A623] ring-1 ring-amber-200/80">
                    <Sparkles size={16} />
                  </span>
                  <span>Deterministic Solar Engineering Recommendations</span>
                </h3>
                <p className="mt-1 text-xs text-[#64748B]">
                  Rule-based engineering checks evaluated strictly from irradiance, roof utilization, cloud attenuation, and financial payback.
                </p>
              </div>
              <span className="w-fit rounded-full border border-slate-200 bg-[#F5F7FB] px-3 py-1 text-[11px] font-semibold text-[#64748B]">
                {(solarData.recommendations || []).length} Rule{(solarData.recommendations || []).length === 1 ? '' : 's'} Triggered
              </span>
            </div>

            {solarData.recommendations?.length > 0 ? (
              <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
                {solarData.recommendations.map((rec, i) => (
                  <div
                    key={i}
                    className="flex flex-col justify-between space-y-3 rounded-2xl border border-slate-200/85 bg-[#F5F7FB]/70 p-4 transition-all hover:border-[#F5A623]/55 hover:bg-white hover:shadow-sm"
                  >
                    <div className="space-y-2">
                      <div className="flex items-start justify-between gap-2">
                        <div className="space-y-1">
                          {rec.category && (
                            <span className="inline-block rounded-md bg-[#0B1424] px-2 py-0.5 text-[9px] font-bold uppercase tracking-wider text-[#FFC857]">
                              {rec.category}
                            </span>
                          )}
                          <h4 className="font-display text-xs font-bold leading-snug text-[#172033]">
                            {rec.title}
                          </h4>
                        </div>
                        <span
                          className={`shrink-0 rounded-full border px-2 py-0.5 text-[10px] font-bold ${
                            rec.impactLevel === 'HIGH'
                              ? 'border-rose-200 bg-rose-50 text-rose-700'
                              : 'border-sky-200 bg-sky-50 text-sky-700'
                          }`}
                        >
                          {rec.impactLevel}
                        </span>
                      </div>

                      <p className="text-xs font-medium leading-relaxed text-[#172033]">
                        {rec.recommendation}
                      </p>
                    </div>

                    <div className="space-y-1.5 rounded-xl border border-slate-200/70 bg-white p-3 text-[11px] text-[#64748B]">
                      <p>
                        <strong className="text-[#172033]">Rule Basis:</strong> {rec.reason}
                      </p>
                      <p className="font-medium text-emerald-700">
                        <strong>Expected Benefit:</strong> {rec.expectedBenefit}
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <div className="rounded-xl border border-dashed border-slate-200 bg-[#F5F7FB] p-6 text-center text-xs text-[#64748B]">
                No threshold-based engineering rules were triggered for this rooftop&apos;s current telemetry.
              </div>
            )}
          </Card>

          {/* AI Solar Advisor & Strategic Insights Section */}
          <Card
            style={{ '--dash-stagger': '260ms' }}
            className="animate-dash-enter overflow-hidden border-slate-200/90 bg-white p-0"
          >
            <div className="flex flex-col justify-between gap-4 border-b border-slate-800/80 bg-gradient-to-r from-[#0B1424] to-[#101E32] p-6 text-white lg:flex-row lg:items-center">
              <div className="flex min-w-0 flex-1 items-center gap-3.5">
                <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-[#F5A623]/30 bg-[#F5A623]/15 text-[#FFC857]">
                  <Bot size={20} />
                </div>
                <div className="min-w-0">
                  <h3 className="flex flex-wrap items-center gap-2 font-display text-lg font-bold text-white">
                    <span>{t('aiSolarAdvisor')}</span>
                    <span className="rounded-full border border-[#F5A623]/35 bg-[#F5A623]/15 px-2.5 py-0.5 text-[10px] font-bold uppercase text-[#FFC857]">
                      {aiRecommendation?.advisorSource === 'OPENAI_LIVE'
                        ? `OpenAI ${aiRecommendation.modelUsed || 'GPT'}`
                        : aiRecommendation?.advisorSource === 'DETERMINISTIC_FALLBACK'
                          ? 'Rule-Based Advisory'
                          : aiRecommendation?.advisorSource === 'SAVED_RECORD'
                            ? 'Saved Advisory Record'
                            : 'AI Solar Advisor'}
                    </span>
                  </h3>
                  <p className="mt-0.5 text-xs text-slate-300">
                    Executive deployment advisory, risk mitigation, and 5-step execution roadmap anchored to your site telemetry.
                  </p>
                </div>
              </div>

              <div className="flex shrink-0 flex-wrap items-center gap-2.5">
                <button
                  type="button"
                  onClick={handleOpenHistory}
                  className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-slate-700 bg-white/5 px-3.5 py-2 text-xs font-semibold text-slate-200 transition-colors hover:bg-white/10 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FFC857]"
                >
                  <History size={14} className="text-slate-300" />
                  <span>{t('recHistory')}</span>
                </button>

                <button
                  type="button"
                  onClick={handleGenerateAIRecommendation}
                  disabled={isGeneratingAI || !solarData}
                  className="inline-flex cursor-pointer items-center gap-2 rounded-xl bg-gradient-to-r from-[#F5A623] to-[#FFC857] px-4 py-2 text-xs font-bold text-[#0B1424] shadow-sm transition-all hover:brightness-105 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white disabled:cursor-not-allowed disabled:opacity-60"
                >
                  {isGeneratingAI ? (
                    <>
                      <RefreshCw size={14} className="animate-spin" />
                      <span>{t('generatingAi')}</span>
                    </>
                  ) : (
                    <>
                      <Sparkles size={14} />
                      <span>{t('generateAiRec')}</span>
                    </>
                  )}
                </button>
              </div>
            </div>

            <div className="p-6">
              {isGeneratingAI ? (
                <div className="space-y-5 py-4" aria-busy="true" aria-label="Generating AI Solar Advisor analysis">
                  <div className="flex items-center gap-3">
                    <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-slate-100">
                      <div className="animate-solar-progress h-full rounded-full bg-gradient-to-r from-[#F5A623] to-[#10B981]" />
                    </div>
                    <span className="text-xs font-semibold text-[#64748B]">Analyzing telemetry...</span>
                  </div>
                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
                    {Array.from({ length: 4 }).map((_, i) => (
                      <div key={i} className="h-28 animate-pulse rounded-xl bg-slate-100" />
                    ))}
                  </div>
                  <div className="h-24 animate-pulse rounded-2xl bg-slate-100" />
                </div>
              ) : aiRecommendation ? (
              <div className="space-y-6">
                {!aiMatchesActiveSite && (
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-200 bg-amber-50 p-3.5 text-xs font-medium text-amber-900">
                    <div className="flex items-center gap-2">
                      <AlertCircle size={16} className="shrink-0 text-[#F5A623]" />
                      <span>
                        Showing a previously saved advisory whose metrics differ from the active rooftop ({formatNumber(annualGenTotal)} kWh/yr). Regenerate to sync advice with the current site.
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={handleGenerateAIRecommendation}
                      disabled={isGeneratingAI}
                      className="cursor-pointer rounded-lg bg-[#0B1424] px-3 py-1.5 text-[11px] font-bold text-[#FFC857] hover:bg-[#101E32]"
                    >
                      Refresh for Active Site
                    </button>
                  </div>
                )}

                {/* 4 Assessment Badges */}
                <div>
                  <h4 className="mb-3 font-display text-xs font-bold uppercase tracking-wider text-[#64748B]">
                    Core Technical &amp; Commercial Assessments
                  </h4>
                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
                    <div className="space-y-2 rounded-xl border border-slate-200/80 bg-white p-4 shadow-sm">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-medium text-[#64748B]">
                          Installation Feasibility
                        </span>
                        <Sun size={15} className="text-[#F5A623]" />
                      </div>
                      <div>
                        <span
                          className={`inline-block rounded-lg border px-2.5 py-1 text-xs font-bold ${getAssessmentBadgeStyle(
                            aiRecommendation.installationAssessment,
                            'standard'
                          )}`}
                        >
                          {aiRecommendation.installationAssessment || 'Unavailable'}
                        </span>
                      </div>
                      <p className="text-[11px] text-[#64748B]">
                        Physical roof viability, structural roof pitch, and panel density suitability.
                      </p>
                    </div>

                    <div className="space-y-2 rounded-xl border border-slate-200/80 bg-white p-4 shadow-sm">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-medium text-[#64748B]">
                          Financial Viability
                        </span>
                        <Banknote size={15} className="text-[#10B981]" />
                      </div>
                      <div>
                        <span
                          className={`inline-block rounded-lg border px-2.5 py-1 text-xs font-bold ${getAssessmentBadgeStyle(
                            aiRecommendation.financialAssessment,
                            'standard'
                          )}`}
                        >
                          {aiRecommendation.financialAssessment || 'Unavailable'}
                        </span>
                      </div>
                      <p className="text-[11px] text-[#64748B]">
                        Capital expenditure return trajectory, annual utility savings, and payback period.
                      </p>
                    </div>

                    <div className="space-y-2 rounded-xl border border-slate-200/80 bg-white p-4 shadow-sm">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-medium text-[#64748B]">Battery Storage</span>
                        <Zap size={15} className="text-indigo-500" />
                      </div>
                      <div>
                        <span
                          className={`inline-block rounded-lg border px-2.5 py-1 text-xs font-bold ${getAssessmentBadgeStyle(
                            aiRecommendation.batteryRecommendation,
                            'battery'
                          )}`}
                        >
                          {aiRecommendation.batteryRecommendation || 'Unavailable'}
                        </span>
                      </div>
                      <p className="text-[11px] text-[#64748B]">
                        Peak load shifting, evening self-consumption, and critical backup requirement.
                      </p>
                    </div>

                    <div className="space-y-2 rounded-xl border border-slate-200/80 bg-white p-4 shadow-sm">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-medium text-[#64748B]">Risk Assessment</span>
                        <ShieldAlert size={15} className="text-[#64748B]" />
                      </div>
                      <div>
                        <span
                          className={`inline-block rounded-lg border px-2.5 py-1 text-xs font-bold ${getAssessmentBadgeStyle(
                            aiRecommendation.riskAssessment,
                            'risk'
                          )}`}
                        >
                          {aiRecommendation.riskAssessment
                            ? `${aiRecommendation.riskAssessment} Risk`
                            : 'Unavailable'}
                        </span>
                      </div>
                      <p className="text-[11px] text-[#64748B]">
                        Environmental variance, shading sensitivity, and grid interconnection complexity.
                      </p>
                    </div>
                  </div>
                </div>

                {/* Executive Summary Card */}
                <div className="space-y-3 rounded-2xl border border-slate-200/90 border-l-4 border-l-[#F5A623] bg-[#F5F7FB]/50 p-5 shadow-sm">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <Sparkles size={16} className="text-[#F5A623]" />
                      <h4 className="font-display text-sm font-bold text-[#172033]">
                        Executive Advisory Summary
                      </h4>
                    </div>
                    {aiRecommendation.generatedAt && (
                      <span className="rounded-full border border-slate-200 bg-white px-2.5 py-0.5 text-[11px] font-medium text-[#64748B]">
                        Generated{' '}
                        {new Date(aiRecommendation.generatedAt).toLocaleDateString('en-IN', {
                          day: 'numeric',
                          month: 'short',
                          year: 'numeric',
                        })}
                      </span>
                    )}
                  </div>

                  <p className="text-xs font-medium leading-relaxed text-[#172033]">
                    {aiRecommendation.executiveSummary || 'Summary unavailable.'}
                  </p>

                  <div className="grid grid-cols-2 gap-3 border-t border-slate-200/70 pt-3 text-[11px] sm:grid-cols-4">
                    <div>
                      <span className="font-medium text-[#64748B]">Solar Score:</span>
                      <p className="font-display font-bold text-[#172033] tabular-nums">
                        {aiRecommendation.solarScore != null ? `${aiRecommendation.solarScore}/100` : 'Unavailable'}
                      </p>
                    </div>
                    <div>
                      <span className="font-medium text-[#64748B]">Annual Generation:</span>
                      <p className="font-display font-bold text-indigo-700 tabular-nums">
                        {aiRecommendation.annualGeneration != null
                          ? `${formatNumber(aiRecommendation.annualGeneration)} kWh`
                          : 'Unavailable'}
                      </p>
                    </div>
                    <div>
                      <span className="font-medium text-[#64748B]">Annual Savings:</span>
                      <p className="font-display font-bold text-[#10B981] tabular-nums">
                        {aiRecommendation.annualSavings != null
                          ? formatCurrency(aiRecommendation.annualSavings)
                          : 'Unavailable'}
                      </p>
                    </div>
                    <div>
                      <span className="font-medium text-[#64748B]">Payback Period:</span>
                      <p className="font-display font-bold text-amber-700 tabular-nums">
                        {aiRecommendation.paybackPeriod != null
                          ? `${formatNumber(aiRecommendation.paybackPeriod, 1)} yrs`
                          : 'Unavailable'}
                      </p>
                    </div>
                  </div>
                </div>

                {/* Strategic Recommendations */}
                <div className="space-y-3">
                  <h4 className="flex items-center gap-1.5 font-display text-xs font-bold uppercase tracking-wider text-[#64748B]">
                    <CheckCircle2 size={14} className="text-[#10B981]" />
                    <span>Actionable Strategic Recommendations</span>
                  </h4>
                  <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                    {aiRecommendation.recommendations?.map((rec, idx) => (
                      <div
                        key={idx}
                        className="flex items-start gap-3 rounded-xl border border-slate-200/80 bg-[#F5F7FB]/50 p-3.5 shadow-sm transition-colors hover:border-[#F5A623]/55 hover:bg-white"
                      >
                        <div className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-emerald-100 text-[#10B981]">
                          <Check size={12} strokeWidth={3} />
                        </div>
                        <p className="text-xs font-medium leading-relaxed text-[#172033]">{rec}</p>
                      </div>
                    ))}
                  </div>
                </div>

                {/* 5-Step Strategic Action Plan */}
                <div className="space-y-3">
                  <h4 className="flex items-center gap-1.5 font-display text-xs font-bold uppercase tracking-wider text-[#64748B]">
                    <Clock size={14} className="text-[#F5A623]" />
                    <span>5-Step Implementation Roadmap</span>
                  </h4>
                  <div className="grid grid-cols-1 gap-3 md:grid-cols-5">
                    {aiRecommendation.actionPlan?.map((step, sIdx) => (
                      <div
                        key={sIdx}
                        className="flex flex-col justify-between space-y-2 rounded-xl border border-slate-200/80 bg-[#F5F7FB]/50 p-4 shadow-sm transition-all hover:border-[#F5A623]/55 hover:bg-white"
                      >
                        <div className="space-y-2">
                          <div className="flex items-center justify-between gap-2">
                            <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-[#0B1424] font-display text-xs font-bold text-[#FFC857]">
                              {step.stepNumber || sIdx + 1}
                            </span>
                            {step.timeline && (
                              <span className="rounded-md border border-slate-200 bg-white px-2 py-0.5 text-[10px] font-semibold text-[#64748B]">
                                {step.timeline}
                              </span>
                            )}
                          </div>
                          <h5 className="font-display text-xs font-bold leading-tight text-[#172033]">
                            {step.title}
                          </h5>
                          <p className="text-[11px] leading-relaxed text-[#64748B]">
                            {step.description}
                          </p>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            ) : (
              /* Empty state before generating AI recommendation */
              <div className="space-y-4 rounded-2xl border border-dashed border-slate-300 bg-[#F5F7FB]/80 py-10 text-center">
                <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-[#0B1424] text-[#FFC857]">
                  <Sparkles size={22} />
                </div>
                <div className="mx-auto max-w-md space-y-1 px-4">
                  <h4 className="font-display text-sm font-bold text-[#172033]">
                    No AI Recommendation Generated Yet
                  </h4>
                  <p className="text-xs leading-relaxed text-[#64748B]">
                    Generate an intelligent, AI-powered rooftop assessment to receive executive insights, risk evaluations, and a 5-step engineering deployment roadmap.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={handleGenerateAIRecommendation}
                  disabled={isGeneratingAI || !solarData}
                  className="inline-flex cursor-pointer items-center gap-2 rounded-xl bg-[#0B1424] px-5 py-2.5 text-xs font-bold text-[#FFC857] shadow-sm transition-all hover:bg-[#101E32] disabled:cursor-not-allowed disabled:opacity-60"
                >
                  <Sparkles size={15} />
                  <span>
                    {isGeneratingAI ? 'Generating Analysis...' : 'Generate AI Recommendation Now'}
                  </span>
                </button>
              </div>
            )}
            </div>
          </Card>

          {/* AI Recommendation History Modal */}
          {showHistoryModal && (
            <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#0B1424]/60 p-4 backdrop-blur-sm">
              <div className="animate-popover-in flex max-h-[85vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl">
                <div className="flex items-center justify-between border-b border-slate-100 bg-[#0B1424] p-5 text-white">
                  <div className="flex items-center gap-2.5">
                    <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#F5A623]/20 text-[#FFC857]">
                      <History size={18} />
                    </div>
                    <div>
                      <h3 className="font-display text-sm font-bold">AI Solar Advisor History</h3>
                      <p className="text-xs text-slate-300">
                        Previous AI evaluations and strategic recommendations
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setShowHistoryModal(false)}
                    className="cursor-pointer rounded-lg p-1.5 text-slate-400 transition-colors hover:bg-white/10 hover:text-white"
                  >
                    <X size={18} />
                  </button>
                </div>

                <div className="flex-1 space-y-3 overflow-y-auto p-5">
                  {isLoadingHistory ? (
                    <div className="flex flex-col items-center gap-2 py-12 text-center text-[#64748B]">
                      <RefreshCw size={20} className="animate-spin text-[#F5A623]" />
                      <span className="text-xs">Loading recommendation history...</span>
                    </div>
                  ) : historyError ? (
                    <div className="space-y-2 py-12 text-center text-rose-700">
                      <AlertCircle size={28} className="mx-auto text-rose-500" />
                      <p className="text-xs font-medium">{historyError}</p>
                    </div>
                  ) : aiHistory.length === 0 ? (
                    <div className="space-y-2 py-12 text-center text-[#64748B]">
                      <Bot size={28} className="mx-auto text-slate-300" />
                      <p className="text-xs">
                        No previous AI recommendations found for your account.
                      </p>
                    </div>
                  ) : (
                    aiHistory.map((item) => (
                      <div
                        key={item.id}
                        className="space-y-3 rounded-xl border border-slate-200 bg-white p-4 shadow-sm transition-colors hover:border-[#F5A623]/50"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-display text-xs font-bold text-[#172033]">
                              Assessment #{item.id}
                            </span>
                            <span
                              className={`rounded-md border px-2 py-0.5 text-[10px] font-bold ${getAssessmentBadgeStyle(
                                item.riskAssessment,
                                'risk'
                              )}`}
                            >
                              {item.riskAssessment ? `${item.riskAssessment} Risk` : 'Unavailable'}
                            </span>
                            <span
                              className={`rounded-md border px-2 py-0.5 text-[10px] font-bold ${getAssessmentBadgeStyle(
                                item.financialAssessment,
                                'standard'
                              )}`}
                            >
                              {item.financialAssessment || 'Unavailable'}
                            </span>
                          </div>
                          <span className="text-[11px] font-medium text-[#64748B]">
                            {new Date(item.generatedAt || item.createdAt).toLocaleDateString(
                              'en-IN',
                              {
                                day: 'numeric',
                                month: 'short',
                                year: 'numeric',
                              }
                            )}
                          </span>
                        </div>

                        <p className="line-clamp-2 text-xs leading-relaxed text-[#64748B]">
                          {item.executiveSummary}
                        </p>

                        <div className="flex items-center justify-between border-t border-slate-100 pt-2">
                          <div className="flex flex-wrap items-center gap-4 text-[11px] text-[#64748B] tabular-nums">
                            <span>
                              Score:{' '}
                              <strong className="text-[#172033]">
                                {item.solarScore || '-'}/100
                              </strong>
                            </span>
                            <span>
                              Savings:{' '}
                              <strong className="text-[#10B981]">
                                {formatCurrency(item.annualSavings)}
                              </strong>
                            </span>
                            <span>
                              Payback:{' '}
                              <strong className="text-amber-700">
                                {formatNumber(item.paybackPeriod, 1)} yrs
                              </strong>
                            </span>
                          </div>
                          <button
                            type="button"
                            onClick={() => {
                              setAiRecommendation(item);
                              setShowHistoryModal(false);
                            }}
                            className="inline-flex cursor-pointer items-center gap-1 text-xs font-semibold text-[#0B1424] hover:text-[#F5A623]"
                          >
                            <span>View Report</span>
                            <ChevronRight size={13} />
                          </button>
                        </div>
                      </div>
                    ))
                  )}
                </div>

                <div className="flex justify-end border-t border-slate-100 bg-[#F5F7FB] p-4">
                  <button
                    type="button"
                    onClick={() => setShowHistoryModal(false)}
                    className="cursor-pointer rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-[#172033] transition-colors hover:bg-slate-100"
                  >
                    Close
                  </button>
                </div>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
};

export default SolarPotential;

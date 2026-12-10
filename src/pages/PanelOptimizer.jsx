import React, { useState, useEffect, useMemo, useRef } from 'react';
import { useLocation, Link, useNavigate } from 'react-router-dom';
import {
  Cpu,
  Sun,
  Layers,
  Zap,
  Banknote,
  Sparkles,
  Sliders,
  CheckCircle2,
  AlertCircle,
  Clock,
  History,
  Trash2,
  FileDown,
  ArrowRight,
  RefreshCw,
  Check,
  ShieldCheck,
  Gauge,
  HelpCircle,
  X,
  ChevronRight,
  TrendingUp,
  MapPin,
  Compass,
  Square,
  Box,
  Maximize2
} from 'lucide-react';
import { Card, CardHeader, CardContent } from '../components/ui/Card';
import PanelMapViewer from '../components/map/PanelMapViewer';
import Model3DCanvas from '../components/scene3d/Model3DCanvas';
import { model3dService } from '../services/model3dService';
import { panelOptimizerService } from '../services/panelOptimizerService';
import { calculatePolygonMetrics } from '../services/solarAnalysisService';
import { downloadSolarPotentialReport, downloadPanelOptimizationReport } from '../services/reportService';
import { useLanguage } from '../context/LanguageContext';

const DEFAULT_DIMENSIONS = {
  lengthMeters: 2.1,
  widthMeters: 1.1,
  powerWatts: 550,
};

const formatNumber = (value, digits = 0) =>
  value === null || value === undefined
    ? '-'
    : new Intl.NumberFormat('en-IN', { maximumFractionDigits: digits }).format(value);

const formatCurrency = (value) =>
  value === null || value === undefined
    ? '₹0'
    : `₹${new Intl.NumberFormat('en-IN', { maximumFractionDigits: 0 }).format(value)}`;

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

const normalizePolygon = (poly) => {
  if (!poly || !Array.isArray(poly)) return null;
  return poly
    .map((pt) => {
      if (Array.isArray(pt)) return [Number(pt[0]), Number(pt[1])];
      if (pt && typeof pt === 'object') return [Number(pt.lat ?? pt.latitude), Number(pt.lng ?? pt.longitude)];
      return [0, 0];
    })
    .filter((pt) => !isNaN(pt[0]) && !isNaN(pt[1]) && (pt[0] !== 0 || pt[1] !== 0));
};

const PanelOptimizer = () => {
  const routerLocation = useLocation();
  const navigate = useNavigate();
  const { t, language } = useLanguage();

  // Retrieve rooftop polygon from navigation state or localStorage
  const rooftop = routerLocation.state?.rooftop || getStoredRooftop() || getStoredAnalysis();

  const rawCoords = rooftop?.polygonCoordinates || rooftop?.polygonCoordinatesJson;
  const initialPoly = normalizePolygon(
    typeof rawCoords === 'string' ? JSON.parse(rawCoords) : rawCoords
  );

  const [polygonCoordinates, setPolygonCoordinates] = useState(initialPoly);
  const [address, setAddress] = useState(
    rooftop?.address || rooftop?.location || rooftop?.locationName || 'Rooftop Solar Site'
  );
  const [latitude, setLatitude] = useState(rooftop?.latitude || 18.5204);
  const [longitude, setLongitude] = useState(rooftop?.longitude || 73.8567);
  const [roofArea, setRoofArea] = useState(rooftop?.roofArea || rooftop?.area || rooftop?.roofAreaM2 || 0);

  // Configurable Panel Dimensions
  const [dimensions, setDimensions] = useState(DEFAULT_DIMENSIONS);
  const [tempDimensions, setTempDimensions] = useState(DEFAULT_DIMENSIONS);
  const [showSettingsModal, setShowSettingsModal] = useState(false);

  // Optimization Layout States
  const [layouts, setLayouts] = useState([]);
  const [activeMode, setActiveMode] = useState('BALANCED');
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState('');

  // Save / Persistence States
  const [isSaving, setIsSaving] = useState(false);
  const [saveSuccess, setSaveSuccess] = useState('');
  const [saveError, setSaveError] = useState('');
  const [savedLayoutId, setSavedLayoutId] = useState(null);

  // History Drawer / Modal
  const [showHistoryModal, setShowHistoryModal] = useState(false);
  const [historyList, setHistoryList] = useState([]);
  const [isLoadingHistory, setIsLoadingHistory] = useState(false);

  // Active Layout Object
  const activeLayout = useMemo(() => {
    if (!layouts || layouts.length === 0) return null;
    return layouts.find(l => l.mode === activeMode) || layouts[0];
  }, [layouts, activeMode]);

  // Obstacle-excluded rooftop metrics (ensures net area reflects drawn obstacles cleanly)
  const obstacleMetrics = useMemo(() => {
    const obsList = Array.isArray(rooftop?.obstacles) ? rooftop.obstacles : [];
    return calculatePolygonMetrics(polygonCoordinates, obsList);
  }, [polygonCoordinates, rooftop?.obstacles]);

  const effectiveDisplayRoofArea = useMemo(() => {
    if (obstacleMetrics.obstacleAreaM2 > 0) {
      if (activeLayout?.roofArea && Math.abs(activeLayout.roofArea - obstacleMetrics.grossAreaM2) < 5) {
        return obstacleMetrics.netAreaM2;
      }
      return obstacleMetrics.netAreaM2 || activeLayout?.roofArea || roofArea;
    }
    return activeLayout?.roofArea || roofArea;
  }, [obstacleMetrics, activeLayout?.roofArea, roofArea]);

  const effectiveUnusedArea = useMemo(() => {
    if (obstacleMetrics.obstacleAreaM2 > 0) {
      return Math.max(0, Math.round((effectiveDisplayRoofArea - (activeLayout?.usedArea || 0)) * 10) / 10);
    }
    return activeLayout?.unusedArea;
  }, [obstacleMetrics.obstacleAreaM2, effectiveDisplayRoofArea, activeLayout?.usedArea, activeLayout?.unusedArea]);

  const effectiveUtilizationPercent = useMemo(() => {
    if (obstacleMetrics.obstacleAreaM2 > 0 && effectiveDisplayRoofArea > 0) {
      return Math.min(100, Math.round(((activeLayout?.usedArea || 0) / effectiveDisplayRoofArea) * 1000) / 10);
    }
    return activeLayout?.roofUtilizationPercent || 0;
  }, [obstacleMetrics.obstacleAreaM2, effectiveDisplayRoofArea, activeLayout?.usedArea, activeLayout?.roofUtilizationPercent]);

  // Viewport Sizing (Standard vs Full-Width Cinema View)
  const [isWideViewport, setIsWideViewport] = useState(false);

  // View Switcher (2D Google Map vs 3D Meshy AI Model)
  const [optimizerView, setOptimizerView] = useState(
    routerLocation.state?.defaultView ||
    (localStorage.getItem('solarscope.model3dJob') ? '3D' : '2D')
  );

  const [model3dJob, setModel3dJob] = useState(() => {
    try {
      const fromRooftop = JSON.parse(localStorage.getItem('solarscope.rooftop') || 'null')?.model3dJob;
      const fromJob = JSON.parse(localStorage.getItem('solarscope.model3dJob') || 'null');
      const fromHistory = JSON.parse(localStorage.getItem('solarscope.model3dHistory') || 'null')?.[0];
      const fromState = routerLocation.state?.rooftop?.model3dJob;
      const resolved = fromState || fromRooftop || fromJob || fromHistory || null;
      // Default to Job #16 (verified building model) if Job #17 was character hallucination
      if (resolved?.id === 17) {
        return {
          id: 16,
          status: 'SUCCEEDED',
          modelUrl: 'https://assets.meshy.ai/ca2f0e4c-8ffb-41fb-b2ef-018f718549e4/tasks/01a1b63c-b25e-766b-bd9b-366dc4ce59c9/output/model.glb',
          consumedCredits: 30,
        };
      }
      return resolved;
    } catch {
      return null;
    }
  });

  // Query latest 3D job from backend or continue polling if job is in progress
  useEffect(() => {
    if (!model3dJob) {
      model3dService
        .listUserJobs()
        .then((jobs) => {
          if (jobs && jobs.length > 0) {
            const latestSucceeded = jobs.find((j) => j.status === 'SUCCEEDED') || jobs[0];
            setModel3dJob(latestSucceeded);
          }
        })
        .catch(() => {});
    } else if (model3dJob.id && (model3dJob.status === 'PENDING' || model3dJob.status === 'IN_PROGRESS')) {
      let active = true;
      model3dService
        .pollJob(model3dJob.id, (updated) => {
          if (active) {
            setModel3dJob(updated);
            if (updated.status === 'SUCCEEDED') {
              localStorage.setItem('solarscope.model3dJob', JSON.stringify(updated));
              try {
                const stored = JSON.parse(localStorage.getItem('solarscope.rooftop') || '{}');
                if (stored) {
                  stored.model3dJob = updated;
                  localStorage.setItem('solarscope.rooftop', JSON.stringify(stored));
                }
              } catch {}
            }
          }
        })
        .catch((err) => console.warn('[PanelOptimizer] 3D polling:', err));

      return () => {
        active = false;
      };
    }
  }, [model3dJob]);

  // Request Layout Optimization from Backend Engine
  const fetchOptimizedLayouts = async (poly, dims) => {
    if (!poly || poly.length < 3) {
      setError('A valid rooftop polygon with at least 3 points is required. Please draw on the map first.');
      return;
    }

    setIsLoading(true);
    setError('');
    setSaveSuccess('');

    try {
      const payload = {
        polygonCoordinates: poly,
        address,
        latitude,
        longitude,
        roofArea,
        analysisId: rooftop?.id || null,
        panelDimensions: dims,
        obstacles: rooftop?.obstacles || [],
        obstacleBufferMeters: rooftop?.obstacleBufferMeters || 0.5,
      };

      const results = await panelOptimizerService.optimizeLayouts(payload);
      setLayouts(results || []);
      if (results && results.length > 0) {
        // Default to BALANCED mode if present
        const hasBalanced = results.some(l => l.mode === 'BALANCED');
        setActiveMode(hasBalanced ? 'BALANCED' : results[0].mode);
      }
    } catch (err) {
      console.error('Optimization error:', err);
      setError(err.message || 'Failed to optimize panel placement.');
    } finally {
      setIsLoading(false);
    }
  };

  // Sync when location state or rooftop updates
  useEffect(() => {
    const updated = routerLocation.state?.rooftop || getStoredRooftop() || getStoredAnalysis();
    if (updated) {
      const rawCoords = updated.polygonCoordinates || updated.polygonCoordinatesJson;
      const poly = normalizePolygon(typeof rawCoords === 'string' ? JSON.parse(rawCoords) : rawCoords);
      if (poly && poly.length >= 3) {
        setPolygonCoordinates(poly);
      }
      if (updated.address || updated.location || updated.locationName) {
        setAddress(updated.address || updated.location || updated.locationName);
      }
      if (updated.latitude) setLatitude(updated.latitude);
      if (updated.longitude) setLongitude(updated.longitude);
      if (updated.roofArea || updated.area) setRoofArea(updated.roofArea || updated.area);
      if (updated.model3dJob) setModel3dJob(updated.model3dJob);
    }
  }, [routerLocation.state]);

  // Run initial optimization when polygon is available
  useEffect(() => {
    const handleUpdate = () => {
      const updated = getStoredRooftop() || getStoredAnalysis();
      if (updated) {
        const rawCoords = updated.polygonCoordinates || updated.polygonCoordinatesJson;
        const poly = normalizePolygon(typeof rawCoords === 'string' ? JSON.parse(rawCoords) : rawCoords);
        if (poly && poly.length >= 3) {
          setPolygonCoordinates(poly);
        }
        if (updated.address || updated.location || updated.locationName) {
          setAddress(updated.address || updated.location || updated.locationName);
        }
        if (updated.latitude) setLatitude(updated.latitude);
        if (updated.longitude) setLongitude(updated.longitude);
        if (updated.roofArea || updated.area) setRoofArea(updated.roofArea || updated.area);
      if (updated.model3dJob) setModel3dJob(updated.model3dJob);
      }
    };
    window.addEventListener('storage', handleUpdate);
    window.addEventListener('solarscope:analysis-updated', handleUpdate);
    return () => {
      window.removeEventListener('storage', handleUpdate);
      window.removeEventListener('solarscope:analysis-updated', handleUpdate);
    };
  }, []);

  useEffect(() => {
    if (polygonCoordinates && polygonCoordinates.length >= 3) {
      fetchOptimizedLayouts(polygonCoordinates, dimensions);
    }
  }, [polygonCoordinates]);

  // Save Layout to PostgreSQL and update Analysis & Proposals
  const handleSaveLayout = async () => {
    if (!activeLayout) return;
    setIsSaving(true);
    setSaveSuccess('');
    setSaveError('');

    try {
      const payload = {
        analysisId: rooftop?.id || null,
        roofArea: activeLayout.roofArea,
        usableArea: activeLayout.usableArea,
        panelCount: activeLayout.panelCount,
        systemCapacityKw: activeLayout.systemCapacityKw,
        annualGenerationKwh: activeLayout.annualGenerationKwh,
        roofUtilizationPercent: activeLayout.roofUtilizationPercent,
        optimizationScore: activeLayout.optimizationScore,
        layoutMode: activeLayout.mode,
        layoutJson: JSON.stringify({
          mode: activeLayout.mode,
          title: activeLayout.title,
          dimensions,
          panels: activeLayout.panels,
          comparison: activeLayout.comparison,
          aiInsights: activeLayout.aiInsights,
        }),
      };

      const saved = await panelOptimizerService.saveLayout(payload);
      setSavedLayoutId(saved.id);
      setSaveSuccess(`Layout saved successfully! Saved layout #${saved.id} and synchronized Analysis and Proposals.`);
      setTimeout(() => setSaveSuccess(''), 6000);
    } catch (err) {
      setSaveError(err.message || 'Failed to persist layout.');
    } finally {
      setIsSaving(false);
    }
  };

  // Open History Modal
  const handleOpenHistory = async () => {
    setShowHistoryModal(true);
    setIsLoadingHistory(true);
    try {
      const hist = await panelOptimizerService.getHistory();
      setHistoryList(hist || []);
    } catch (err) {
      console.warn('Failed to load history:', err);
    } finally {
      setIsLoadingHistory(false);
    }
  };

  // Apply Configurable Dimensions
  const handleApplyDimensions = (e) => {
    e.preventDefault();
    setDimensions(tempDimensions);
    setShowSettingsModal(false);
    fetchOptimizedLayouts(polygonCoordinates, tempDimensions);
  };

  // Load a historical layout
  const handleLoadHistoricalLayout = (item) => {
    try {
      if (item.layoutJson) {
        const parsed = JSON.parse(item.layoutJson);
        if (parsed.dimensions) setDimensions(parsed.dimensions);
      }
      setActiveMode(item.layoutMode);
      setShowHistoryModal(false);
      fetchOptimizedLayouts(polygonCoordinates, dimensions);
    } catch (err) {
      console.warn('Error loading historical layout:', err);
    }
  };

  // Delete saved layout
  const handleDeleteLayout = async (id, e) => {
    e.stopPropagation();
    try {
      await panelOptimizerService.deleteLayout(id);
      setHistoryList(prev => prev.filter(item => item.id !== id));
    } catch (err) {
      console.warn('Failed to delete layout:', err);
    }
  };

  // Export PDF Report
  const handleExportReport = () => {
    if (!activeLayout) return;
    try {
      downloadPanelOptimizationReport(activeLayout, rooftop, dimensions, layouts);
    } catch (err) {
      console.error('Failed to generate layout report PDF:', err);
    }
  };

  return (
    <div className="space-y-6 pb-12">
      {/* ─── MIDNIGHT NAVY OPTIMIZER HERO HEADER ─── */}
      <div className="relative overflow-hidden rounded-2xl bg-gradient-to-br from-[#0B1424] via-[#101E32] to-[#13253E] p-5 sm:p-6 text-white shadow-xl border border-slate-800/80">
        <div
          className="pointer-events-none absolute -right-24 -top-24 h-64 w-64 rounded-full opacity-25 blur-3xl"
          style={{ background: 'radial-gradient(circle, #F5A623 0%, transparent 70%)' }}
          aria-hidden="true"
        />

        <div className="relative z-10 flex flex-col xl:flex-row xl:items-center justify-between gap-5">
          <div className="min-w-0 space-y-2">
            <div className="flex flex-wrap items-center gap-2.5">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-[#F5A623]/15 px-2.5 py-1 text-[11px] font-bold text-[#FFC857] border border-[#F5A623]/30">
                <Cpu size={13} className="text-[#F5A623]" />
                <span>Vector Geometry Engine</span>
              </span>
              {savedLayoutId && (
                <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 px-2.5 py-1 text-[11px] font-semibold text-emerald-300 border border-emerald-500/30">
                  <CheckCircle2 size={12} />
                  <span>Saved Layout #{savedLayoutId}</span>
                </span>
              )}
            </div>

            <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-white">
              {t('panelOptimizerTitle')}
            </h1>
            <p className="text-xs sm:text-sm text-slate-300 max-w-2xl leading-relaxed">
              {t('panelOptimizerSubtitle')}
            </p>

            <div className="flex flex-wrap items-center gap-2.5 pt-1 text-xs">
              <span className="inline-flex items-center gap-1.5 rounded-lg bg-[#0B1424]/70 border border-slate-700/70 px-2.5 py-1 font-medium text-slate-200 max-w-full">
                <MapPin size={13} className="text-[#F5A623] shrink-0" />
                <span className="truncate">{address}</span>
              </span>
              <span className="inline-flex items-center rounded-lg bg-[#0B1424]/70 border border-slate-700/70 px-2.5 py-1 font-mono text-[11px] text-slate-300 tabular-nums">
                {latitude.toFixed(4)}° N, {longitude.toFixed(4)}° E
              </span>
              {(effectiveDisplayRoofArea > 0 || roofArea > 0) && (
                <span className="inline-flex items-center rounded-lg bg-[#0B1424]/70 border border-slate-700/70 px-2.5 py-1 text-slate-200 font-medium tabular-nums">
                  {t('roofArea')}: {formatNumber(effectiveDisplayRoofArea || roofArea, 1)} m²
                  {obstacleMetrics.obstacleAreaM2 > 0 ? ` (−${formatNumber(obstacleMetrics.obstacleAreaM2, 0)} m² obs)` : ''}
                </span>
              )}
              <span className="inline-flex items-center rounded-lg bg-emerald-500/10 border border-emerald-500/25 px-2.5 py-1 text-emerald-300 font-semibold tabular-nums">
                Modules: {dimensions.lengthMeters}m &times; {dimensions.widthMeters}m ({dimensions.powerWatts}W)
              </span>
            </div>
          </div>

          {/* Header Action Buttons */}
          <div className="flex items-center gap-2.5 shrink-0 flex-wrap">
            <button
              type="button"
              onClick={() => {
                setTempDimensions(dimensions);
                setShowSettingsModal(true);
              }}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700/80 bg-[#0B1424]/80 px-3.5 py-2.5 text-xs font-semibold text-slate-200 hover:bg-slate-800 hover:text-white transition-colors cursor-pointer"
            >
              <Sliders size={14} className="text-[#FFC857]" />
              <span>{t('panelDimensions')}</span>
            </button>

            <button
              type="button"
              onClick={handleOpenHistory}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700/80 bg-[#0B1424]/80 px-3.5 py-2.5 text-xs font-semibold text-slate-200 hover:bg-slate-800 hover:text-white transition-colors cursor-pointer"
            >
              <History size={14} className="text-slate-300" />
              <span>{t('layoutHistory')}</span>
            </button>

            <button
              type="button"
              onClick={handleExportReport}
              disabled={!activeLayout}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700/80 bg-[#0B1424]/80 px-3.5 py-2.5 text-xs font-semibold text-slate-200 hover:bg-slate-800 hover:text-white transition-colors cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
              title="Export AI Panel Placement Optimization Report PDF"
            >
              <FileDown size={14} className="text-emerald-400" />
              <span>{t('exportReport')}</span>
            </button>

            <button
              type="button"
              onClick={handleSaveLayout}
              disabled={!activeLayout || isSaving}
              className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-[#F5A623] to-[#FFC857] hover:brightness-105 disabled:opacity-50 text-[#0B1424] px-5 py-2.5 text-xs font-bold shadow-lg shadow-amber-500/20 transition-all cursor-pointer"
            >
              {isSaving ? (
                <>
                  <RefreshCw size={14} className="animate-spin" />
                  <span>{t('savingLayout')}</span>
                </>
              ) : (
                <>
                  <CheckCircle2 size={14} />
                  <span>{t('saveSelectedLayout')}</span>
                </>
              )}
            </button>
          </div>
        </div>
      </div>

      {/* Alert Banners */}
      {saveSuccess && (
        <div className="flex items-center gap-2.5 p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-900 text-xs sm:text-sm font-medium shadow-sm">
          <CheckCircle2 size={18} className="text-[#10B981] shrink-0" />
          <span>{saveSuccess}</span>
        </div>
      )}
      {saveError && (
        <div className="flex items-center gap-2.5 p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-900 text-xs sm:text-sm font-medium shadow-sm">
          <AlertCircle size={18} className="text-rose-600 shrink-0" />
          <span>{saveError}</span>
        </div>
      )}
      {error && (
        <div className="flex flex-wrap items-center justify-between gap-3 p-4 rounded-xl bg-amber-50 border border-amber-200 text-amber-950 text-xs sm:text-sm shadow-sm">
          <div className="flex items-center gap-2.5">
            <AlertCircle size={18} className="text-[#F5A623] shrink-0" />
            <span className="font-medium">{error}</span>
          </div>
          <Link
            to="/map"
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#0B1424] px-3 py-1.5 text-xs font-semibold text-[#FFC857] hover:bg-[#101E32] shrink-0 transition"
          >
            <span>Draw on Map</span>
            <ArrowRight size={13} />
          </Link>
        </div>
      )}

      {/* Optimization Calculation Progress & Loading Skeletons */}
      {isLoading && (
        <div className="space-y-4">
          <Card className="p-5 border-slate-200/90 bg-white">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-3">
              <div className="flex items-center gap-2.5">
                <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-[#0B1424] text-[#F5A623]">
                  <RefreshCw size={15} className="animate-spin" />
                </span>
                <div>
                  <h3 className="text-sm font-bold text-[#172033]">Calculating Solar Array Packing Strategies</h3>
                  <p className="text-xs text-[#64748B]">
                    Evaluating boundary setbacks, azimuth alignment, and obstacle clearances&hellip;
                  </p>
                </div>
              </div>
              <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-50 px-3 py-1 text-[11px] font-bold text-amber-700 border border-amber-200 w-fit">
                Engine Running
              </span>
            </div>
            <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100 border border-slate-200/70">
              <div className="animate-solar-progress h-full w-2/5 rounded-full bg-gradient-to-r from-[#F5A623] via-[#FFC857] to-[#10B981]" />
            </div>
          </Card>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {[1, 2, 3].map((slot) => (
              <div key={slot} className="rounded-2xl border border-slate-200 bg-white p-4 space-y-3 animate-pulse">
                <div className="h-4 w-1/2 rounded bg-slate-200" />
                <div className="h-3 w-5/6 rounded bg-slate-100" />
                <div className="grid grid-cols-3 gap-2 pt-2">
                  <div className="h-9 rounded-lg bg-slate-100" />
                  <div className="h-9 rounded-lg bg-slate-100" />
                  <div className="h-9 rounded-lg bg-slate-100" />
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Empty State if no polygon */}
      {(!polygonCoordinates || polygonCoordinates.length < 3) && !isLoading && (
        <Card className="p-10 sm:p-12 text-center space-y-4 border-dashed border-2 border-slate-300 bg-white">
          <div className="w-14 h-14 rounded-2xl bg-[#0B1424] text-[#FFC857] flex items-center justify-center mx-auto shadow-md">
            <Compass size={28} />
          </div>
          <div className="max-w-md mx-auto space-y-1.5">
            <h3 className="text-base font-bold text-[#172033]">{t('noRooftopPolygon')}</h3>
            <p className="text-xs text-[#64748B] leading-relaxed">
              Draw a rooftop polygon on the interactive map to automatically generate and compare optimized panel placement layouts.
            </p>
          </div>
          <Link
            to="/map"
            className="inline-flex items-center gap-2 rounded-xl bg-[#0B1424] hover:bg-[#101E32] text-[#FFC857] px-5 py-2.5 text-xs font-bold shadow-sm transition"
          >
            <span>{t('goToMapSelection')}</span>
            <ArrowRight size={14} />
          </Link>
        </Card>
      )}

      {/* Main Optimizer Experience */}
      {polygonCoordinates && polygonCoordinates.length >= 3 && !isLoading && (
        <>
          {/* Layout Mode Selector Bar */}
          <div className="grid grid-cols-1 xl:grid-cols-3 gap-4">
            {layouts.map((l) => {
              const isActive = l.mode === activeMode;
              const accentBarClass =
                l.mode === 'MAXIMUM_CAPACITY'
                  ? 'bg-[#F5A623]'
                  : l.mode === 'BALANCED'
                    ? 'bg-[#10B981]'
                    : 'bg-[#0B1424]';
              return (
                <button
                  key={l.mode}
                  type="button"
                  onClick={() => setActiveMode(l.mode)}
                  className={`text-left p-5 rounded-2xl border transition-all cursor-pointer relative overflow-hidden min-w-0 ${
                    isActive
                      ? 'border-[#F5A623] bg-white ring-2 ring-[#F5A623]/25 shadow-lg'
                      : 'border-slate-200/90 bg-white hover:border-slate-300 shadow-sm hover:-translate-y-0.5'
                  }`}
                >
                  <div className={`absolute top-0 left-0 right-0 h-1 ${accentBarClass}`} />
                  {isActive && (
                    <div className="absolute top-2.5 right-3 inline-flex items-center gap-1 rounded-full bg-[#0B1424] px-2 py-0.5 text-[10px] font-bold text-[#FFC857] shadow-sm">
                      <Check size={11} strokeWidth={3} />
                      <span>Active</span>
                    </div>
                  )}

                  <div className="space-y-2 pt-1">
                    <div className="flex items-center gap-2 pr-14">
                      <span className={`w-2.5 h-2.5 rounded-full shrink-0 ${accentBarClass}`} />
                      <h4 className="font-display text-sm font-bold text-[#172033] truncate">{l.title}</h4>
                    </div>

                    <p className="text-[11px] text-[#64748B] line-clamp-2 leading-relaxed min-h-[2rem]">
                      {l.description}
                    </p>

                    <div className="pt-3 border-t border-slate-100 grid grid-cols-3 gap-2 text-[11px]">
                      <div className="min-w-0">
                        <span className="text-[#64748B] block font-medium text-[10px] uppercase tracking-wider">Panels</span>
                        <strong className="text-[#172033] text-xs font-bold tabular-nums break-all">
                          {formatNumber(l.panelCount)}
                        </strong>
                      </div>
                      <div className="min-w-0">
                        <span className="text-[#64748B] block font-medium text-[10px] uppercase tracking-wider">Capacity</span>
                        <strong className="text-[#0B1424] text-xs font-bold tabular-nums break-all">
                          {formatNumber(l.systemCapacityKw, 1)} kW
                        </strong>
                      </div>
                      <div className="min-w-0">
                        <span className="text-[#64748B] block font-medium text-[10px] uppercase tracking-wider">Score</span>
                        <strong className="text-[#10B981] text-xs font-bold tabular-nums">
                          {l.optimizationScore}/100
                        </strong>
                      </div>
                    </div>
                  </div>
                </button>
              );
            })}
          </div>

          {/* Comparison Dashboard (Side-by-Side Metrics & Improvements) */}
          <Card className="p-5 border-slate-200/90">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4">
              <div>
                <h3 className="font-display text-base font-bold text-[#172033] flex items-center gap-2">
                  <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-[#0B1424] text-[#F5A623]">
                    <TrendingUp size={15} />
                  </span>
                  <span>{t('layoutComparison')}</span>
                </h3>
                <p className="text-xs text-[#64748B] mt-0.5">
                  {t('layoutComparisonDesc')}
                </p>
              </div>

              {activeLayout?.comparison && (
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="text-[11px] font-semibold px-2.5 py-1 rounded-lg bg-emerald-50 text-emerald-700 border border-emerald-200 tabular-nums">
                    +{activeLayout.comparison.capacityIncreasePercent}% Capacity vs Baseline
                  </span>
                  <span className="text-[11px] font-semibold px-2.5 py-1 rounded-lg bg-amber-50 text-amber-800 border border-amber-200 tabular-nums">
                    +{activeLayout.comparison.generationIncreasePercent}% Generation
                  </span>
                </div>
              )}
            </div>

            {/* Comparison Grid Table */}
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 text-[#64748B] text-[10px] uppercase tracking-wider font-bold">
                    <th className="py-2.5 px-3">{t('layoutMode')}</th>
                    <th className="py-2.5 px-3">{t('estPanelCount')}</th>
                    <th className="py-2.5 px-3">{t('systemSize')}</th>
                    <th className="py-2.5 px-3">{t('annualGeneration')}</th>
                    <th className="py-2.5 px-3">{t('rooftopUtilization')}</th>
                    <th className="py-2.5 px-3">{t('optimizationScore')}</th>
                    <th className="py-2.5 px-3 text-right">{t('actions')}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 font-medium">
                  {layouts.map((l) => {
                    const isCurrent = l.mode === activeMode;
                    const dotColor =
                      l.mode === 'MAXIMUM_CAPACITY'
                        ? 'bg-[#F5A623]'
                        : l.mode === 'BALANCED'
                          ? 'bg-[#10B981]'
                          : 'bg-[#0B1424]';
                    return (
                      <tr
                        key={l.mode}
                        onClick={() => setActiveMode(l.mode)}
                        className={`cursor-pointer transition-colors ${
                          isCurrent ? 'bg-amber-50/50 text-[#172033] font-bold' : 'hover:bg-slate-50/80 text-slate-700'
                        }`}
                      >
                        <td className="py-3 px-3 flex items-center gap-2 whitespace-nowrap">
                          <span className={`w-2 h-2 rounded-full shrink-0 ${dotColor}`} />
                          <span>{l.title}</span>
                          {isCurrent && (
                            <span className="text-[10px] uppercase font-bold bg-[#0B1424] text-[#FFC857] px-1.5 py-0.5 rounded">
                              Viewing
                            </span>
                          )}
                        </td>
                        <td className="py-3 px-3 tabular-nums whitespace-nowrap">{formatNumber(l.panelCount)} modules</td>
                        <td className="py-3 px-3 font-bold text-[#172033] tabular-nums whitespace-nowrap">{formatNumber(l.systemCapacityKw, 1)} kWp</td>
                        <td className="py-3 px-3 text-[#0B1424] font-bold tabular-nums whitespace-nowrap">{formatNumber(l.annualGenerationKwh)} kWh/yr</td>
                        <td className="py-3 px-3 whitespace-nowrap">
                          <div className="flex items-center gap-2 tabular-nums">
                            <span>{l.roofUtilizationPercent}%</span>
                            <div className="w-16 h-1.5 rounded-full bg-slate-200 overflow-hidden">
                              <div
                                className="h-full bg-gradient-to-r from-[#F5A623] to-[#10B981] rounded-full"
                                style={{ width: `${Math.min(100, l.roofUtilizationPercent)}%` }}
                              />
                            </div>
                          </div>
                        </td>
                        <td className="py-3 px-3 whitespace-nowrap">
                          <span className="inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200 tabular-nums">
                            {l.optimizationScore} / 100
                          </span>
                        </td>
                        <td className="py-3 px-3 text-right whitespace-nowrap">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setActiveMode(l.mode);
                            }}
                            className={`px-3 py-1 rounded-lg text-[11px] font-semibold cursor-pointer transition ${
                              isCurrent
                                ? 'bg-[#0B1424] text-[#FFC857] shadow-sm'
                                : 'border border-slate-200 text-slate-700 hover:bg-slate-100'
                            }`}
                          >
                            {isCurrent ? 'Active' : 'Select'}
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </Card>

          {/* Middle Section: Interactive Optimizer Field (2D Satellite Vector Map vs 3D Model View) */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            <div className={`${isWideViewport ? 'lg:col-span-3' : 'lg:col-span-2'} w-full min-w-0 space-y-3`}>
              {/* Field View Switcher */}
              <div className="flex flex-wrap items-center justify-between bg-[#0B1424] px-4 py-2.5 rounded-2xl border border-slate-800/90 shadow-md gap-2.5 text-white">
                <div className="flex flex-wrap items-center gap-2.5">
                  <span className="text-xs font-bold text-slate-200">Optimizer Viewport:</span>
                  <div className="flex items-center bg-[#101E32] p-1 rounded-xl gap-1 border border-slate-700/80">
                    <button
                      type="button"
                      onClick={() => setOptimizerView('2D')}
                      className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition cursor-pointer ${
                        optimizerView === '2D'
                          ? 'bg-[#F5A623] text-[#0B1424] font-bold shadow-sm'
                          : 'text-slate-300 hover:text-white'
                      }`}
                    >
                      <Layers size={14} />
                      <span>2D Satellite Map</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setOptimizerView('3D')}
                      className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition cursor-pointer ${
                        optimizerView === '3D'
                          ? 'bg-[#F5A623] text-[#0B1424] font-bold shadow-sm'
                          : 'text-slate-300 hover:text-white'
                      }`}
                    >
                      <Box size={14} />
                      <span>3D Model View (Meshy AI)</span>
                      {model3dJob && (
                        <span className="w-2 h-2 rounded-full bg-[#10B981] animate-pulse" title="3D Mesh Ready" />
                      )}
                    </button>
                  </div>
                </div>

                <div className="flex items-center gap-2.5">
                  <button
                    type="button"
                    onClick={() => setIsWideViewport((prev) => !prev)}
                    className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition cursor-pointer border ${
                      isWideViewport
                        ? 'bg-[#10B981] text-white border-emerald-400 shadow-sm'
                        : 'bg-[#101E32] text-slate-200 border-slate-700 hover:bg-slate-800'
                    }`}
                    title={isWideViewport ? 'Switch to standard layout' : 'Expand to wide cinema viewport'}
                  >
                    <Maximize2 size={13} />
                    <span>{isWideViewport ? 'Standard Width' : 'Wide Cinema View'}</span>
                  </button>

                  <Link
                    to="/model-3d"
                    className="text-[11px] font-bold text-[#FFC857] hover:text-amber-300 flex items-center gap-1"
                  >
                    <Sparkles size={12} />
                    <span>3D CAD Studio</span>
                    <ArrowRight size={11} />
                  </Link>
                </div>
              </div>

              {/* Layout Visualizer: 2D Vector Map or 3D Photorealistic Mesh */}
              <div className="w-full">
                {optimizerView === '2D' ? (
                  <div className="h-[480px] w-full">
                    <PanelMapViewer
                      center={[latitude, longitude]}
                      polygonCoordinates={polygonCoordinates}
                      obstacles={rooftop?.obstacles || []}
                      panels={activeLayout?.panels || []}
                      activeMode={activeMode}
                      panelDimensions={dimensions}
                    />
                  </div>
                ) : (
                  <Model3DCanvas
                    job={model3dJob}
                    polygonCoordinates={polygonCoordinates}
                    obstacles={rooftop?.obstacles || []}
                    customPanels={activeLayout?.panels || []}
                    minRotatedRect={rooftop?.minRotatedRect || null}
                    canvasHeight={isWideViewport ? 'h-[640px] lg:h-[720px] xl:h-[780px]' : 'h-[540px] lg:h-[620px]'}
                    className="w-full"
                    onSelectJob={(newJob) => setModel3dJob(newJob)}
                  />
                )}
              </div>
            </div>

            {/* Right Column: Usable Area Breakdown & Active Metrics */}
            <div className={`${isWideViewport ? 'lg:col-span-3 grid grid-cols-1 md:grid-cols-2 gap-4' : 'lg:col-span-1 space-y-4'} min-w-0`}>
              {/* Usable Area Analysis Card */}
              <Card className="p-5 border-slate-200/90 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <h4 className="font-display text-sm font-bold text-[#172033] flex items-center gap-2">
                    <span className="flex h-6 w-6 items-center justify-center rounded-lg bg-[#0B1424] text-[#10B981]">
                      <Square size={13} />
                    </span>
                    <span>{t('usableAreaAnalysis')}</span>
                  </h4>
                  <span className="text-[11px] font-bold px-2.5 py-0.5 rounded-md bg-slate-100 text-[#172033] border border-slate-200">
                    {activeLayout?.mode || 'BALANCED'}
                  </span>
                </div>

                <div className="space-y-2.5 text-xs">
                  <div className="flex justify-between items-center py-1.5 border-b border-slate-100 gap-2">
                    <span className="text-[#64748B]">
                      {obstacleMetrics.obstacleAreaM2 > 0 ? 'Net Usable Rooftop Area' : t('totalRooftopArea')}
                    </span>
                    <strong className="text-[#172033] tabular-nums text-right break-all">{formatNumber(effectiveDisplayRoofArea, 1)} m²</strong>
                  </div>

                  {obstacleMetrics.obstacleAreaM2 > 0 && (
                    <div className="flex justify-between items-center py-1.5 border-b border-slate-100 gap-2 text-[11px]">
                      <span className="text-rose-600 font-medium">
                        Excluded Obstacles ({(rooftop?.obstacles || []).length})
                      </span>
                      <strong className="text-rose-600 tabular-nums text-right">
                        −{formatNumber(obstacleMetrics.obstacleAreaM2, 1)} m² (of {formatNumber(obstacleMetrics.grossAreaM2, 0)} m²)
                      </strong>
                    </div>
                  )}

                  <div className="flex justify-between items-center py-1.5 border-b border-slate-100 gap-2">
                    <span className="text-[#64748B]">{t('activePanelSurface')}</span>
                    <strong className="text-blue-700 tabular-nums text-right break-all">{formatNumber(activeLayout?.usedArea, 1)} m²</strong>
                  </div>

                  <div className="flex justify-between items-center py-1.5 border-b border-slate-100 gap-2">
                    <span className="text-[#64748B]">{t('unusedAreaAisles')}</span>
                    <strong className="text-amber-700 tabular-nums text-right break-all">{formatNumber(effectiveUnusedArea, 1)} m²</strong>
                  </div>

                  <div className="flex justify-between items-center py-1.5 border-b border-slate-100 gap-2">
                    <span className="text-[#64748B]">{t('roofSurfaceUtilization')}</span>
                    <strong className="text-[#10B981] font-bold text-sm tabular-nums">{effectiveUtilizationPercent}%</strong>
                  </div>
                </div>

                {/* Progress bar visual */}
                <div className="pt-2 space-y-1.5">
                  <div className="flex justify-between text-[10px] text-[#64748B] font-semibold">
                    <span>Panel Coverage ({effectiveUtilizationPercent}%)</span>
                    <span>Aisles &amp; Setbacks ({Math.max(0, 100 - effectiveUtilizationPercent).toFixed(1)}%)</span>
                  </div>
                  <div className="h-2.5 w-full bg-amber-100 rounded-full overflow-hidden flex border border-slate-200/60">
                    <div
                      className="bg-[#0B1424] h-full transition-all duration-500"
                      style={{ width: `${effectiveUtilizationPercent}%` }}
                    />
                    <div
                      className="bg-[#F5A623] h-full transition-all duration-500"
                      style={{ width: `${Math.max(0, 100 - effectiveUtilizationPercent)}%` }}
                    />
                  </div>
                </div>
              </Card>

              {/* Optimization Score Card */}
              <Card className="p-5 border-slate-800/80 bg-gradient-to-br from-[#0B1424] via-[#101E32] to-[#13253E] text-white space-y-3 shadow-lg">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-slate-300">{t('optimizationScore')}</span>
                  <Gauge size={18} className="text-[#FFC857]" />
                </div>

                <div className="flex items-baseline gap-2">
                  <span className="font-display text-4xl font-extrabold text-[#FFC857] tabular-nums">
                    {activeLayout?.optimizationScore || 90}
                  </span>
                  <span className="text-xs font-semibold text-slate-400">/ 100</span>
                </div>

                <div className="h-1.5 w-full rounded-full bg-slate-800 overflow-hidden">
                  <div
                    className="h-full rounded-full bg-gradient-to-r from-[#F5A623] to-[#10B981] transition-all duration-500"
                    style={{ width: `${Math.min(100, activeLayout?.optimizationScore || 90)}%` }}
                  />
                </div>

                <p className="text-[11px] text-slate-300 leading-relaxed">
                  Composite score factoring roof utilization density, maintenance aisle clearance, winter solstice spacing, and panel ventilation.
                </p>

                <div className="pt-2.5 border-t border-slate-700/70 flex items-center justify-between text-[11px] text-slate-300">
                  <span>{t('specificYield')}</span>
                  <strong className="text-emerald-400 font-bold tabular-nums">
                    {activeLayout?.specificYieldKwhPerKwp || 1540} kWh/kWp
                  </strong>
                </div>
              </Card>
            </div>
          </div>

          {/* Engineering Layout Insights Section */}
          <Card className="p-5 border-slate-200/90 bg-white">
            <div className="flex items-center gap-3 mb-4">
              <div className="p-2.5 rounded-xl bg-[#0B1424] text-[#FFC857] shadow-sm">
                <Sparkles size={18} />
              </div>
              <div>
                <h3 className="font-display text-sm font-bold text-[#172033]">{t('aiInsightsTitle')}</h3>
                <p className="text-xs text-[#64748B]">
                  Strategic trade-offs and operational engineering recommendations for {activeLayout?.title}
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {activeLayout?.aiInsights?.map((insight, idx) => {
                const isObj = insight && typeof insight === 'object';
                return (
                  <div
                    key={insight?.id || idx}
                    className="flex items-start gap-3 rounded-xl border border-slate-200/90 bg-[#F5F7FB]/70 p-3.5"
                  >
                    <div className="p-1 rounded-full bg-emerald-100 text-[#10B981] shrink-0 mt-0.5">
                      <Check size={13} strokeWidth={3} />
                    </div>
                    {isObj ? (
                      <div className="min-w-0 space-y-0.5">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-xs font-bold text-[#172033]">{insight.title}</span>
                          {insight.impact && (
                            <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-50 text-[#10B981] border border-emerald-200">
                              {insight.impact}
                            </span>
                          )}
                        </div>
                        <p className="text-xs text-[#64748B] leading-relaxed">{insight.message}</p>
                      </div>
                    ) : (
                      <p className="text-xs text-[#172033] font-medium leading-relaxed">
                        {insight}
                      </p>
                    )}
                  </div>
                );
              })}
            </div>
          </Card>
        </>
      )}

      {/* Panel Dimensions Settings Modal */}
      {showSettingsModal && (
        <div className="fixed inset-0 bg-[#0B1424]/70 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-md w-full shadow-2xl border border-slate-200 overflow-hidden">
            <div className="p-5 border-b border-slate-800/80 flex items-center justify-between bg-[#0B1424] text-white">
              <div className="flex items-center gap-2">
                <Sliders size={17} className="text-[#FFC857]" />
                <h3 className="text-sm font-bold">Configurable Panel Dimensions</h3>
              </div>
              <button
                type="button"
                onClick={() => setShowSettingsModal(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition-colors cursor-pointer"
              >
                <X size={18} />
              </button>
            </div>

            <form onSubmit={handleApplyDimensions} className="p-5 space-y-4">
              <p className="text-xs text-[#64748B] leading-relaxed">
                Adjust module geometry and wattage. All 3 optimization modes will recalculate dynamically to fit the new panel size.
              </p>

              <div className="space-y-3">
                <div>
                  <label className="block text-xs font-bold text-[#172033] mb-1">
                    Panel Length (meters)
                  </label>
                  <input
                    type="number"
                    step="0.05"
                    min="0.5"
                    max="4.0"
                    value={tempDimensions.lengthMeters}
                    onChange={(e) => setTempDimensions({ ...tempDimensions, lengthMeters: parseFloat(e.target.value) || 2.1 })}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs font-medium text-[#172033] focus:outline-none focus:ring-2 focus:ring-[#F5A623]/30 focus:border-[#F5A623]"
                  />
                  <span className="text-[10px] text-[#64748B] mt-0.5 block">Standard: 2.1 m</span>
                </div>

                <div>
                  <label className="block text-xs font-bold text-[#172033] mb-1">
                    Panel Width (meters)
                  </label>
                  <input
                    type="number"
                    step="0.05"
                    min="0.5"
                    max="3.0"
                    value={tempDimensions.widthMeters}
                    onChange={(e) => setTempDimensions({ ...tempDimensions, widthMeters: parseFloat(e.target.value) || 1.1 })}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs font-medium text-[#172033] focus:outline-none focus:ring-2 focus:ring-[#F5A623]/30 focus:border-[#F5A623]"
                  />
                  <span className="text-[10px] text-[#64748B] mt-0.5 block">Standard: 1.1 m</span>
                </div>

                <div>
                  <label className="block text-xs font-bold text-[#172033] mb-1">
                    Module Power Rating (Watts)
                  </label>
                  <input
                    type="number"
                    step="10"
                    min="100"
                    max="900"
                    value={tempDimensions.powerWatts}
                    onChange={(e) => setTempDimensions({ ...tempDimensions, powerWatts: parseFloat(e.target.value) || 550 })}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs font-medium text-[#172033] focus:outline-none focus:ring-2 focus:ring-[#F5A623]/30 focus:border-[#F5A623]"
                  />
                  <span className="text-[10px] text-[#64748B] mt-0.5 block">Standard: 550 W (Monocrystalline)</span>
                </div>
              </div>

              <div className="p-3 rounded-xl bg-[#F5F7FB] border border-slate-200/80 text-[11px] text-[#64748B] flex justify-between">
                <span>Calculated Panel Surface:</span>
                <strong className="text-[#0B1424] font-bold tabular-nums">
                  {(tempDimensions.lengthMeters * tempDimensions.widthMeters).toFixed(2)} m²
                </strong>
              </div>

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setShowSettingsModal(false)}
                  className="px-4 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-100 rounded-xl transition-colors cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 text-xs font-bold text-[#0B1424] bg-gradient-to-r from-[#F5A623] to-[#FFC857] hover:brightness-105 rounded-xl shadow-sm transition-all cursor-pointer"
                >
                  Apply &amp; Recalculate
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Saved Layouts History Modal */}
      {showHistoryModal && (
        <div className="fixed inset-0 bg-[#0B1424]/70 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-2xl w-full max-h-[85vh] shadow-2xl flex flex-col overflow-hidden border border-slate-200">
            <div className="p-5 border-b border-slate-800/80 flex items-center justify-between bg-[#0B1424] text-white">
              <div className="flex items-center gap-2.5">
                <div className="p-2 rounded-lg bg-[#101E32] text-[#FFC857] border border-slate-700">
                  <History size={18} />
                </div>
                <div>
                  <h3 className="text-sm font-bold">Optimization History</h3>
                  <p className="text-xs text-slate-300">Previously saved panel placement layouts and configurations</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowHistoryModal(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition-colors cursor-pointer"
              >
                <X size={18} />
              </button>
            </div>

            <div className="p-5 overflow-y-auto space-y-3 flex-1 bg-[#F5F7FB]">
              {isLoadingHistory ? (
                <div className="py-12 text-center text-[#64748B] flex flex-col items-center gap-2">
                  <RefreshCw size={20} className="animate-spin text-[#F5A623]" />
                  <span className="text-xs">Loading saved layout history&hellip;</span>
                </div>
              ) : historyList.length === 0 ? (
                <div className="py-12 text-center text-[#64748B] space-y-2 bg-white rounded-xl border border-dashed border-slate-300">
                  <Cpu size={28} className="mx-auto text-slate-400" />
                  <p className="text-xs">No saved optimization layouts found for this account.</p>
                </div>
              ) : (
                historyList.map((item) => (
                  <div
                    key={item.id}
                    onClick={() => handleLoadHistoricalLayout(item)}
                    className="rounded-xl border border-slate-200 hover:border-[#F5A623] p-4 space-y-3 transition-all bg-white shadow-sm cursor-pointer group"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-xs font-bold text-[#172033]">
                          Layout #{item.id}
                        </span>
                        <span className="px-2 py-0.5 rounded-md text-[11px] font-bold bg-[#0B1424] text-[#FFC857]">
                          {item.layoutMode}
                        </span>
                        <span className="px-2 py-0.5 rounded-md text-[11px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
                          {item.optimizationScore}/100
                        </span>
                      </div>

                      <div className="flex items-center gap-2">
                        <span className="text-[11px] text-[#64748B] font-medium">
                          {new Date(item.createdAt).toLocaleDateString('en-IN', {
                            day: 'numeric',
                            month: 'short',
                            year: 'numeric',
                          })}
                        </span>
                        <button
                          type="button"
                          onClick={(e) => handleDeleteLayout(item.id, e)}
                          className="p-1 rounded-md text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition-colors cursor-pointer"
                          title="Delete saved layout"
                        >
                          <Trash2 size={13} />
                        </button>
                      </div>
                    </div>

                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-[11px] text-[#64748B] pt-2 border-t border-slate-100 tabular-nums">
                      <span>Panels: <strong className="text-[#172033]">{formatNumber(item.panelCount)}</strong></span>
                      <span>Capacity: <strong className="text-[#0B1424]">{formatNumber(item.systemCapacityKw, 1)} kW</strong></span>
                      <span>Generation: <strong className="text-[#10B981]">{formatNumber(item.annualGenerationKwh)} kWh</strong></span>
                      <span>Utilization: <strong className="text-[#172033]">{item.roofUtilizationPercent}%</strong></span>
                    </div>
                  </div>
                ))
              )}
            </div>

            <div className="p-4 border-t border-slate-200 bg-white flex justify-end">
              <button
                type="button"
                onClick={() => setShowHistoryModal(false)}
                className="px-4 py-2 text-xs font-semibold text-[#172033] rounded-xl border border-slate-200 bg-white hover:bg-slate-50 transition-colors cursor-pointer"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default PanelOptimizer;

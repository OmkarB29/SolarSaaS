import React, { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { 
  Sun,
  Eye, 
  Copy, 
  Trash2, 
  FileDown, 
  MapPin, 
  Layers, 
  Zap, 
  Banknote, 
  TrendingUp, 
  X, 
  Clock, 
  BatteryCharging, 
  CloudSun, 
  CheckCircle2, 
  Plus, 
  FileText,
  Search,
  List,
  LayoutGrid,
  RefreshCw,
  AlertCircle,
  ArrowUpDown
} from 'lucide-react';
import { Card, CardHeader } from '../components/ui/Card';
import { Table } from '../components/ui/Table';
import { analysisApiService } from '../services/analysisApiService';
import { reportApiService } from '../services/reportApiService';
import { proposalApiService } from '../services/proposalApiService';
import { downloadAnalysisReport } from '../services/reportService';
import { useLanguage } from '../context/LanguageContext';

const formatNumber = (value, digits = 0) =>
  new Intl.NumberFormat('en-IN', {
    maximumFractionDigits: digits,
  }).format(value ?? 0);

const formatDate = (value) => {
  if (!value) return '-';
  return new Intl.DateTimeFormat('en-IN', {
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(new Date(value));
};

const MyAnalyses = () => {
  const { t, language } = useLanguage();
  const [analyses, setAnalyses] = useState([]);
  const [selectedAnalysis, setSelectedAnalysis] = useState(null);
  const [isLoading, setIsLoading] = useState(true);
  const [actionLoadingId, setActionLoadingId] = useState(null);
  const [error, setError] = useState('');
  const [successMsg, setSuccessMsg] = useState('');
  const [deletingAnalysis, setDeletingAnalysis] = useState(null);
  const [creatingProposalFor, setCreatingProposalFor] = useState(null);
  const [proposalNameInput, setProposalNameInput] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [roiFilter, setRoiFilter] = useState('ALL'); // 'ALL' | 'HIGH' | 'STANDARD'
  const [sortBy, setSortBy] = useState('NEWEST'); // 'NEWEST' | 'HIGHEST_ROI' | 'LARGEST_AREA'
  const [viewMode, setViewMode] = useState('timeline'); // 'timeline' | 'cards' | 'table'
  const navigate = useNavigate();

  const handleOpenInAnalysisTab = (row) => {
    const formatted = {
      ...row,
      location: row.locationName || row.location || 'Rooftop Site',
      locationName: row.locationName || row.location || 'Rooftop Site',
      panels: row.estimatedPanels || row.panels || 20,
      estimatedPanels: row.estimatedPanels || row.panels || 20,
      yearlyGeneration: row.annualGeneration || row.yearlyGeneration || (row.monthlyGeneration ? row.monthlyGeneration * 12 : 0),
      annualGeneration: row.annualGeneration || row.yearlyGeneration || (row.monthlyGeneration ? row.monthlyGeneration * 12 : 0),
      yearlySavings: row.annualSavings || row.yearlySavings || (row.monthlyGeneration ? row.monthlyGeneration * 12 * 8.5 : 0),
      annualSavings: row.annualSavings || row.yearlySavings || (row.monthlyGeneration ? row.monthlyGeneration * 12 * 8.5 : 0),
      usableArea: row.usableArea || (row.estimatedPanels ? row.estimatedPanels * 2.5 : 0),
      systemSize: row.systemSize || (row.estimatedPanels ? Number((row.estimatedPanels * 0.4).toFixed(1)) : 0),
      installationCost: row.installationCost || 0,
    };
    try {
      localStorage.setItem('latestAnalysis', JSON.stringify(formatted));
    } catch {
      // ignore
    }
    navigate('/analysis', { state: { analysis: formatted } });
  };

  const loadAnalyses = async () => {
    try {
      setIsLoading(true);
      const data = await analysisApiService.getAnalyses();
      setAnalyses(data || []);
    } catch (loadError) {
      setError(loadError.message || 'Failed to load analyses');
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    loadAnalyses();
  }, []);

  const handleDuplicate = async (id) => {
    setActionLoadingId(`dup-${id}`);
    setError('');
    setSuccessMsg('');

    try {
      const duplicated = await analysisApiService.duplicateAnalysis(id);
      setAnalyses((prev) => [duplicated, ...prev]);
      setSuccessMsg(`Duplicated analysis #${id} successfully! New copy: #${duplicated.id}`);
      setTimeout(() => setSuccessMsg(''), 5000);
    } catch (err) {
      setError(err.message || 'Failed to duplicate analysis');
    } finally {
      setActionLoadingId(null);
    }
  };

  const handleDelete = async (id) => {
    setActionLoadingId(`del-${id}`);
    setError('');
    setSuccessMsg('');

    try {
      await analysisApiService.deleteAnalysis(id);
      setAnalyses((prev) => prev.filter((a) => a.id !== id));
      if (selectedAnalysis?.id === id) {
        setSelectedAnalysis(null);
      }
      setSuccessMsg(`Analysis #${id} deleted successfully`);
      setDeletingAnalysis(null);
      setTimeout(() => setSuccessMsg(''), 5000);
    } catch (err) {
      setError(err.message || 'Failed to delete analysis');
    } finally {
      setActionLoadingId(null);
    }
  };

  const handleGenerateReport = async (analysis) => {
    setActionLoadingId(`rep-${analysis.id}`);
    setError('');
    setSuccessMsg('');

    try {
      // 1. Generate & download PDF report (reuse identical bytes for auto-email)
      const pdfArtifact = await downloadAnalysisReport(analysis, null, language);

      // 2. Persist report record in backend with matching PDF bytes
      const reportRes = await reportApiService.saveReport({
        reportName: `Solar Feasibility - ${analysis.locationName || 'Rooftop'}`,
        reportType: 'PDF',
        analysisId: analysis.id,
        filePath: `/reports/solar_feasibility_${analysis.id}.pdf`,
        language: language,
        ...(pdfArtifact?.base64
          ? {
              pdfBase64: pdfArtifact.base64,
              pdfFilename: pdfArtifact.filename,
              reportId: pdfArtifact.reportId,
            }
          : {}),
      });

      let notice = `Report generated and saved for Analysis #${analysis.id}!`;
      if (reportRes?.emailStatus === 'SENT') {
        notice = `Report generated, saved, & emailed to your inbox!`;
      } else if (reportRes?.emailStatus === 'FAILED') {
        notice = `Report generated & saved (Auto-email notice: SMTP credentials not configured).`;
      }
      setSuccessMsg(notice);
      setTimeout(() => setSuccessMsg(''), 6000);
    } catch (err) {
      setError(err.message || 'Failed to generate report');
    } finally {
      setActionLoadingId(null);
    }
  };

  const handleCreateProposal = async (e) => {
    e.preventDefault();
    if (!creatingProposalFor) return;

    setActionLoadingId('create-prop');
    setError('');
    setSuccessMsg('');

    try {
      const name = proposalNameInput.trim() || `Proposal - ${creatingProposalFor.locationName || 'Site'}`;
      await proposalApiService.createProposalFromAnalysis(creatingProposalFor.id, name);
      setSuccessMsg(`Proposal "${name}" created successfully from Analysis #${creatingProposalFor.id}!`);
      setCreatingProposalFor(null);
      setProposalNameInput('');
      setTimeout(() => setSuccessMsg(''), 5000);
    } catch (err) {
      setError(err.message || 'Failed to create proposal');
    } finally {
      setActionLoadingId(null);
    }
  };

  const normalizedQuery = searchQuery.trim().toLowerCase();
  const filteredAnalyses = [...analyses]
    .filter((a) => {
      if (roiFilter === 'HIGH' && (Number(a.roi) || 0) < 25) return false;
      if (roiFilter === 'STANDARD' && (Number(a.roi) || 0) >= 25) return false;
      if (!normalizedQuery) return true;
      const loc = (a.locationName || '').toLowerCase();
      const idStr = String(a.id || '');
      return loc.includes(normalizedQuery) || idStr.includes(normalizedQuery);
    })
    .sort((a, b) => {
      if (sortBy === 'HIGHEST_ROI') return (Number(b.roi) || 0) - (Number(a.roi) || 0);
      if (sortBy === 'LARGEST_AREA') return (Number(b.roofArea) || 0) - (Number(a.roofArea) || 0);
      return new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime();
    });

  const totalAreaM2 = analyses.reduce((sum, a) => sum + (Number(a.roofArea) || 0), 0);
  const totalPanels = analyses.reduce((sum, a) => sum + (Number(a.estimatedPanels) || 0), 0);
  const avgRoi = analyses.length
    ? analyses.reduce((sum, a) => sum + (Number(a.roi) || 0), 0) / analyses.length
    : 0;
  const highRoiCount = analyses.filter((a) => (Number(a.roi) || 0) >= 25).length;
  const standardRoiCount = analyses.length - highRoiCount;

  const columns = [
    {
      header: 'Analysis ID',
      cell: (row) => (
        <span className="font-mono font-bold text-xs text-[#0B1424] bg-amber-50 px-2.5 py-1 rounded-md border border-amber-200">
          #{row.id}
        </span>
      ),
    },
    {
      header: 'Date',
      cell: (row) => <span className="text-xs text-[#64748B] whitespace-nowrap">{formatDate(row.createdAt)}</span>,
    },
    {
      header: 'Location',
      cell: (row) => (
        <div className="flex items-center gap-1.5 max-w-[220px]">
          <MapPin size={14} className="text-[#F5A623] shrink-0" />
          <span className="font-semibold text-[#172033] truncate" title={row.locationName}>
            {row.locationName}
          </span>
        </div>
      ),
    },
    {
      header: 'Area',
      cell: (row) => (
        <span className="text-[#172033] font-medium tabular-nums whitespace-nowrap">
          {formatNumber(row.roofArea)} <span className="text-xs text-[#64748B]">m²</span>
        </span>
      ),
    },
    {
      header: 'Panel Count',
      cell: (row) => (
        <span className="text-[#172033] font-semibold tabular-nums whitespace-nowrap">
          {formatNumber(row.estimatedPanels)} <span className="text-xs text-[#64748B] font-normal">mods</span>
        </span>
      ),
    },
    {
      header: 'Generation',
      cell: (row) => (
        <span className="text-[#0B1424] font-semibold text-xs tabular-nums whitespace-nowrap">
          {formatNumber(row.monthlyGeneration)} kWh/mo
        </span>
      ),
    },
    {
      header: 'ROI',
      cell: (row) => (
        <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-bold bg-emerald-50 text-[#10B981] border border-emerald-200 tabular-nums">
          {formatNumber(row.roi, 1)}%
        </span>
      ),
    },
    {
      header: 'Actions',
      cell: (row) => (
        <div className="flex items-center justify-end gap-1.5">
          {/* View Action */}
          <button
            type="button"
            onClick={() => setSelectedAnalysis(row)}
            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2 py-1 text-xs font-medium text-[#172033] hover:bg-slate-100 transition-colors cursor-pointer"
            title="View full analysis metrics"
          >
            <Eye size={13} />
            <span>View</span>
          </button>

          {/* Open in Analysis Tab */}
          <button
            type="button"
            onClick={() => handleOpenInAnalysisTab(row)}
            className="inline-flex items-center gap-1 rounded-lg border border-amber-200 bg-amber-50 px-2 py-1 text-xs font-semibold text-amber-800 hover:bg-amber-100 transition-colors cursor-pointer"
            title="Open in Analysis Tab with full charts & layout"
          >
            <Sun size={13} />
            <span>Analysis</span>
          </button>

          {/* Duplicate Action */}
          <button
            type="button"
            onClick={() => handleDuplicate(row.id)}
            disabled={actionLoadingId === `dup-${row.id}`}
            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2 py-1 text-xs font-medium text-[#172033] hover:bg-slate-100 disabled:opacity-50 transition-colors cursor-pointer"
            title="Duplicate this analysis"
          >
            <Copy size={13} />
            <span>{actionLoadingId === `dup-${row.id}` ? '...' : 'Duplicate'}</span>
          </button>

          {/* Generate Report Action */}
          <button
            type="button"
            onClick={() => handleGenerateReport(row)}
            disabled={actionLoadingId === `rep-${row.id}`}
            className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-[#0B1424] px-2 py-1 text-xs font-semibold text-[#FFC857] hover:bg-[#101E32] disabled:opacity-50 transition-colors cursor-pointer"
            title="Download PDF & Save Report"
          >
            <FileDown size={13} />
            <span>{actionLoadingId === `rep-${row.id}` ? '...' : 'Report'}</span>
          </button>

          {/* Delete Action */}
          <button
            type="button"
            onClick={() => setDeletingAnalysis(row)}
            className="text-slate-400 hover:text-rose-600 p-1 rounded-lg hover:bg-rose-50 transition-colors cursor-pointer"
            title="Delete analysis"
          >
            <Trash2 size={15} />
          </button>
        </div>
      ),
    },
  ];

  const renderActionBar = (row) => (
    <div className="flex flex-wrap items-center gap-1.5">
      <button
        type="button"
        onClick={() => setSelectedAnalysis(row)}
        className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-[#172033] hover:bg-slate-50 transition-colors cursor-pointer"
      >
        <Eye size={13} />
        <span>View</span>
      </button>

      <button
        type="button"
        onClick={() => handleOpenInAnalysisTab(row)}
        className="inline-flex items-center gap-1 rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-1.5 text-xs font-semibold text-amber-800 hover:bg-amber-100 transition-colors cursor-pointer"
      >
        <Sun size={13} />
        <span>Analysis</span>
      </button>

      <button
        type="button"
        onClick={() => handleDuplicate(row.id)}
        disabled={actionLoadingId === `dup-${row.id}`}
        className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-[#172033] hover:bg-slate-50 disabled:opacity-50 transition-colors cursor-pointer"
      >
        <Copy size={13} />
        <span>{actionLoadingId === `dup-${row.id}` ? '...' : 'Duplicate'}</span>
      </button>

      <button
        type="button"
        onClick={() => handleGenerateReport(row)}
        disabled={actionLoadingId === `rep-${row.id}`}
        className="inline-flex items-center gap-1 rounded-lg bg-[#0B1424] px-2.5 py-1.5 text-xs font-semibold text-[#FFC857] hover:bg-[#101E32] disabled:opacity-50 transition-colors cursor-pointer"
      >
        <FileDown size={13} />
        <span>{actionLoadingId === `rep-${row.id}` ? 'Generating...' : 'Report PDF'}</span>
      </button>

      <button
        type="button"
        onClick={() => setDeletingAnalysis(row)}
        className="ml-auto text-slate-400 hover:text-rose-600 p-1.5 rounded-lg hover:bg-rose-50 transition-colors cursor-pointer"
        title="Delete analysis"
      >
        <Trash2 size={15} />
      </button>
    </div>
  );

  return (
    <div className="space-y-6 pb-10">
      {/* ─── MIDNIGHT NAVY ANALYSIS ARCHIVE HERO ─── */}
      <div className="relative overflow-hidden rounded-2xl bg-gradient-to-br from-[#0B1424] via-[#101E32] to-[#13253E] p-5 sm:p-6 text-white shadow-xl border border-slate-800/80">
        <div
          className="pointer-events-none absolute -right-24 -top-24 h-64 w-64 rounded-full opacity-25 blur-3xl"
          style={{ background: 'radial-gradient(circle, #F5A623 0%, transparent 70%)' }}
          aria-hidden="true"
        />

        <div className="relative z-10 flex flex-col lg:flex-row lg:items-center justify-between gap-5">
          <div className="space-y-1.5">
            <div className="inline-flex items-center gap-1.5 rounded-full bg-[#F5A623]/15 px-2.5 py-1 text-[11px] font-bold text-[#FFC857] border border-[#F5A623]/30">
              <Clock size={13} />
              <span>Site Intelligence Archive</span>
            </div>
            <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-white">
              {t('myAnalysesTitle')}
            </h1>
            <p className="text-xs sm:text-sm text-slate-300 max-w-2xl">
              {t('myAnalysesSubtitle')}
            </p>
          </div>

          <Link
            to="/map"
            className="inline-flex items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-[#F5A623] to-[#FFC857] hover:brightness-105 text-[#0B1424] px-5 py-2.5 text-xs sm:text-sm font-bold shadow-lg shadow-amber-500/20 transition-all w-fit shrink-0"
          >
            <Plus size={16} />
            <span>{t('newAnalysis')}</span>
          </Link>
        </div>

        {/* Archive Summary Metrics Strip */}
        <div className="relative z-10 mt-5 grid grid-cols-2 lg:grid-cols-4 gap-3 pt-4 border-t border-slate-700/60">
          <div className="rounded-xl bg-[#0B1424]/70 border border-slate-700/60 p-3 min-w-0">
            <span className="text-[11px] font-medium text-slate-400 flex items-center gap-1.5">
              <Layers size={12} className="text-[#FFC857]" />
              <span>Saved Analyses</span>
            </span>
            <p className="mt-1 text-lg font-bold text-white tabular-nums">{analyses.length}</p>
          </div>

          <div className="rounded-xl bg-[#0B1424]/70 border border-slate-700/60 p-3 min-w-0">
            <span className="text-[11px] font-medium text-slate-400 flex items-center gap-1.5">
              <MapPin size={12} className="text-[#10B981]" />
              <span>Surveyed Area</span>
            </span>
            <p className="mt-1 text-lg font-bold text-white tabular-nums break-all">
              {formatNumber(totalAreaM2)} <span className="text-xs font-normal text-slate-400">m²</span>
            </p>
          </div>

          <div className="rounded-xl bg-[#0B1424]/70 border border-slate-700/60 p-3 min-w-0">
            <span className="text-[11px] font-medium text-slate-400 flex items-center gap-1.5">
              <Zap size={12} className="text-[#FFC857]" />
              <span>Estimated Modules</span>
            </span>
            <p className="mt-1 text-lg font-bold text-[#FFC857] tabular-nums break-all">
              {formatNumber(totalPanels)}
            </p>
          </div>

          <div className="rounded-xl bg-[#0B1424]/70 border border-slate-700/60 p-3 min-w-0">
            <span className="text-[11px] font-medium text-slate-400 flex items-center gap-1.5">
              <TrendingUp size={12} className="text-[#10B981]" />
              <span>Avg. Projected ROI</span>
            </span>
            <p className="mt-1 text-lg font-bold text-[#10B981] tabular-nums">
              {formatNumber(avgRoi, 1)}%
            </p>
          </div>
        </div>
      </div>

      {error && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs sm:text-sm font-medium text-rose-800 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <AlertCircle size={17} className="text-rose-600 shrink-0" />
            <span>{error}</span>
          </div>
          <button
            type="button"
            onClick={loadAnalyses}
            className="inline-flex items-center gap-1 text-xs font-semibold text-rose-700 hover:text-rose-900 underline cursor-pointer shrink-0"
          >
            <RefreshCw size={12} />
            <span>Retry</span>
          </button>
        </div>
      )}

      {successMsg && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs sm:text-sm font-medium text-emerald-800 flex items-center gap-2">
          <CheckCircle2 size={16} className="text-[#10B981] shrink-0" />
          <span>{successMsg}</span>
        </div>
      )}

      {/* Search, ROI Filter, Sort & Timeline/Cards/Table Toolbar */}
      <div className="bg-white rounded-2xl border border-slate-200/90 p-3.5 shadow-sm space-y-3">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          {/* Search Input */}
          <div className="relative flex-1 max-w-md">
            <Search size={15} className="absolute left-3 top-2.5 text-[#64748B]" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search site address or analysis #ID..."
              className="w-full rounded-xl border border-slate-200 bg-[#F5F7FB] pl-9 pr-8 py-2 text-xs font-medium text-[#172033] placeholder-[#64748B] focus:bg-white focus:border-[#F5A623] focus:outline-none focus:ring-2 focus:ring-[#F5A623]/20 transition"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                className="absolute right-2.5 top-2 text-slate-400 hover:text-slate-600 cursor-pointer"
                aria-label="Clear search"
              >
                <X size={14} />
              </button>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {/* Sort Select */}
            <div className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-[#F5F7FB] px-2.5 py-1.5 text-xs font-semibold text-[#172033]">
              <ArrowUpDown size={13} className="text-[#64748B]" />
              <select
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value)}
                aria-label="Sort analyses"
                className="bg-transparent focus:outline-none cursor-pointer text-xs"
              >
                <option value="NEWEST">Newest First</option>
                <option value="HIGHEST_ROI">Highest ROI</option>
                <option value="LARGEST_AREA">Largest Rooftop</option>
              </select>
            </div>

            {/* View Switch: Timeline | Cards | Table */}
            <div className="flex items-center gap-1 bg-[#F5F7FB] p-1 rounded-xl border border-slate-200/80 text-xs font-semibold">
              <button
                type="button"
                onClick={() => setViewMode('timeline')}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg transition cursor-pointer ${
                  viewMode === 'timeline' ? 'bg-[#0B1424] text-[#FFC857] shadow-sm' : 'text-[#64748B] hover:text-[#172033]'
                }`}
              >
                <Clock size={13} />
                <span>Timeline</span>
              </button>
              <button
                type="button"
                onClick={() => setViewMode('cards')}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg transition cursor-pointer ${
                  viewMode === 'cards' ? 'bg-[#0B1424] text-[#FFC857] shadow-sm' : 'text-[#64748B] hover:text-[#172033]'
                }`}
              >
                <LayoutGrid size={13} />
                <span>Cards</span>
              </button>
              <button
                type="button"
                onClick={() => setViewMode('table')}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg transition cursor-pointer ${
                  viewMode === 'table' ? 'bg-[#0B1424] text-[#FFC857] shadow-sm' : 'text-[#64748B] hover:text-[#172033]'
                }`}
              >
                <List size={13} />
                <span>Table</span>
              </button>
            </div>
          </div>
        </div>

        {/* ROI Tier Filter Pills */}
        <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100">
          <div className="flex flex-wrap items-center gap-2">
            {[
              { id: 'ALL', label: 'All Records', count: analyses.length },
              { id: 'HIGH', label: 'High ROI (>=25%)', count: highRoiCount },
              { id: 'STANDARD', label: 'Standard (<25%)', count: standardRoiCount },
            ].map((pill) => {
              const isActive = roiFilter === pill.id;
              return (
                <button
                  key={pill.id}
                  type="button"
                  onClick={() => setRoiFilter(pill.id)}
                  className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-xl text-xs font-semibold transition cursor-pointer ${
                    isActive
                      ? 'bg-[#0B1424] text-white shadow-sm'
                      : 'bg-[#F5F7FB] text-[#64748B] hover:bg-slate-200/70 hover:text-[#172033]'
                  }`}
                >
                  <span>{pill.label}</span>
                  <span
                    className={`px-1.5 py-0.5 rounded-full text-[10px] font-bold tabular-nums ${
                      isActive ? 'bg-[#101E32] text-[#FFC857]' : 'bg-white text-[#64748B] border border-slate-200/70'
                    }`}
                  >
                    {pill.count}
                  </span>
                </button>
              );
            })}
          </div>

          <span className="text-xs font-semibold text-[#64748B] tabular-nums">
            Showing {filteredAnalyses.length} of {analyses.length} {t('totalRecords')}
          </span>
        </div>
      </div>

      {/* Content Area */}
      {isLoading ? (
        <div className="space-y-3">
          {[1, 2, 3].map((slot) => (
            <div key={slot} className="rounded-2xl border border-slate-200 bg-white p-5 space-y-3 animate-pulse">
              <div className="h-4 w-1/3 rounded bg-slate-200" />
              <div className="h-3 w-1/2 rounded bg-slate-100" />
              <div className="grid grid-cols-4 gap-2">
                <div className="h-10 rounded-xl bg-slate-100" />
                <div className="h-10 rounded-xl bg-slate-100" />
                <div className="h-10 rounded-xl bg-slate-100" />
                <div className="h-10 rounded-xl bg-slate-100" />
              </div>
            </div>
          ))}
        </div>
      ) : analyses.length === 0 ? (
        <Card className="p-10 sm:p-12 text-center border-dashed border-2 border-slate-300 bg-white">
          <div className="w-12 h-12 rounded-2xl bg-[#0B1424] text-[#FFC857] flex items-center justify-center mx-auto mb-4 shadow-sm">
            <Layers size={24} />
          </div>
          <h3 className="text-base font-bold text-[#172033] mb-1">{t('noAnalysesYet')}</h3>
          <p className="text-xs sm:text-sm text-[#64748B] max-w-sm mx-auto mb-6">
            {t('noAnalysesHint')}
          </p>
          <Link
            to="/map"
            className="inline-flex items-center gap-2 rounded-xl bg-[#0B1424] px-4 py-2.5 text-xs sm:text-sm font-bold text-[#FFC857] shadow-sm hover:bg-[#101E32] transition-all"
          >
            <span>{t('runAnalysisOnMap')}</span>
          </Link>
        </Card>
      ) : filteredAnalyses.length === 0 ? (
        <Card className="p-10 text-center border-dashed border-2 border-slate-200 bg-white space-y-3">
          <Search size={26} className="mx-auto text-slate-400" />
          <div>
            <h3 className="text-sm font-bold text-[#172033]">No matching analyses</h3>
            <p className="text-xs text-[#64748B] mt-1">Try clearing your search query or ROI filter.</p>
          </div>
          <button
            type="button"
            onClick={() => {
              setSearchQuery('');
              setRoiFilter('ALL');
            }}
            className="inline-flex items-center gap-1.5 rounded-xl bg-[#0B1424] px-4 py-2 text-xs font-bold text-[#FFC857] cursor-pointer"
          >
            Reset Filters
          </button>
        </Card>
      ) : viewMode === 'timeline' ? (
        /* Activity Timeline Presentation */
        <div className="relative pl-6 sm:pl-8 space-y-4 before:content-[''] before:absolute before:left-2.5 sm:before:left-3.5 before:top-2 before:bottom-2 before:w-0.5 before:bg-gradient-to-b before:from-[#F5A623] before:via-slate-300 before:to-[#10B981]">
          {filteredAnalyses.map((row, idx) => {
            const isHighRoi = (Number(row.roi) || 0) >= 25;
            return (
              <div key={row.id} className="relative">
                {/* Timeline Marker Node */}
                <span
                  className={`absolute -left-[22px] sm:-left-[26px] top-5 h-3.5 w-3.5 rounded-full border-2 border-white shadow ${
                    idx === 0 ? 'bg-[#F5A623] ring-4 ring-[#F5A623]/20' : isHighRoi ? 'bg-[#10B981]' : 'bg-[#0B1424]'
                  }`}
                />

                <Card className="p-5 border-slate-200/90 hover:border-[#F5A623]/70 hover:shadow-md transition-all space-y-4">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <div className="flex items-start sm:items-center gap-2.5 min-w-0">
                      <span className="font-mono font-bold text-xs text-[#FFC857] bg-[#0B1424] px-2.5 py-1 rounded-lg shrink-0">
                        #{row.id}
                      </span>
                      <div className="min-w-0">
                        <h3 className="font-display text-sm sm:text-base font-bold text-[#172033] truncate" title={row.locationName}>
                          {row.locationName || 'Rooftop Solar Analysis'}
                        </h3>
                        <p className="text-[11px] text-[#64748B] flex items-center gap-1.5 mt-0.5">
                          <Clock size={11} />
                          <span>{formatDate(row.createdAt)}</span>
                        </p>
                      </div>
                    </div>

                    <span className="inline-flex items-center px-3 py-1 rounded-full text-xs font-bold bg-emerald-50 text-[#10B981] border border-emerald-200 tabular-nums w-fit">
                      ROI {formatNumber(row.roi, 1)}%
                    </span>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                    <div className="rounded-xl bg-[#F5F7FB] border border-slate-200/70 p-2.5 min-w-0">
                      <span className="text-[10px] font-semibold uppercase tracking-wider text-[#64748B]">Rooftop Area</span>
                      <p className="mt-0.5 text-xs sm:text-sm font-bold text-[#172033] tabular-nums break-all">
                        {formatNumber(row.roofArea)} m²
                      </p>
                    </div>
                    <div className="rounded-xl bg-[#F5F7FB] border border-slate-200/70 p-2.5 min-w-0">
                      <span className="text-[10px] font-semibold uppercase tracking-wider text-[#64748B]">Panels</span>
                      <p className="mt-0.5 text-xs sm:text-sm font-bold text-[#172033] tabular-nums break-all">
                        {formatNumber(row.estimatedPanels)} mods
                      </p>
                    </div>
                    <div className="rounded-xl bg-[#F5F7FB] border border-slate-200/70 p-2.5 min-w-0">
                      <span className="text-[10px] font-semibold uppercase tracking-wider text-[#64748B]">Monthly Yield</span>
                      <p className="mt-0.5 text-xs sm:text-sm font-bold text-[#0B1424] tabular-nums break-all">
                        {formatNumber(row.monthlyGeneration)} kWh
                      </p>
                    </div>
                    <div className="rounded-xl bg-[#F5F7FB] border border-slate-200/70 p-2.5 min-w-0">
                      <span className="text-[10px] font-semibold uppercase tracking-wider text-[#64748B]">Install Cost</span>
                      <p className="mt-0.5 text-xs sm:text-sm font-bold text-[#172033] tabular-nums break-all">
                        ₹{formatNumber(row.installationCost)}
                      </p>
                    </div>
                  </div>

                  <div className="pt-2 border-t border-slate-100">
                    {renderActionBar(row)}
                  </div>
                </Card>
              </div>
            );
          })}
        </div>
      ) : viewMode === 'cards' ? (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          {filteredAnalyses.map((row) => (
            <Card key={row.id} className="p-5 border-slate-200/90 hover:border-[#F5A623]/70 hover:shadow-md transition-all flex flex-col justify-between gap-4 min-w-0">
              <div className="space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="font-mono font-bold text-[11px] text-[#FFC857] bg-[#0B1424] px-2 py-0.5 rounded">
                        #{row.id}
                      </span>
                      <span className="text-[11px] text-[#64748B] truncate">{formatDate(row.createdAt)}</span>
                    </div>
                    <h3 className="font-display text-base font-bold text-[#172033] mt-1.5 truncate" title={row.locationName}>
                      {row.locationName}
                    </h3>
                  </div>

                  <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-bold bg-emerald-50 text-[#10B981] border border-emerald-200 shrink-0 tabular-nums">
                    {formatNumber(row.roi, 1)}% ROI
                  </span>
                </div>

                <div className="grid grid-cols-3 gap-2">
                  <div className="rounded-xl bg-[#F5F7FB] p-2.5 border border-slate-200/70 min-w-0">
                    <span className="text-[10px] font-semibold uppercase text-[#64748B]">Area</span>
                    <p className="text-xs font-bold text-[#172033] tabular-nums break-all">{formatNumber(row.roofArea)} m²</p>
                  </div>
                  <div className="rounded-xl bg-[#F5F7FB] p-2.5 border border-slate-200/70 min-w-0">
                    <span className="text-[10px] font-semibold uppercase text-[#64748B]">Panels</span>
                    <p className="text-xs font-bold text-[#172033] tabular-nums break-all">{formatNumber(row.estimatedPanels)}</p>
                  </div>
                  <div className="rounded-xl bg-[#F5F7FB] p-2.5 border border-slate-200/70 min-w-0">
                    <span className="text-[10px] font-semibold uppercase text-[#64748B]">Yield/mo</span>
                    <p className="text-xs font-bold text-[#0B1424] tabular-nums break-all">{formatNumber(row.monthlyGeneration)} kWh</p>
                  </div>
                </div>
              </div>

              <div className="pt-3 border-t border-slate-100">
                {renderActionBar(row)}
              </div>
            </Card>
          ))}
        </div>
      ) : (
        <Card className="p-0 overflow-hidden border-slate-200/90">
          <CardHeader
            title={t('allSavedAnalyses')}
            className="mb-0 p-6"
            action={
              <div className="text-xs font-semibold text-[#172033] bg-[#F5F7FB] px-3 py-1.5 rounded-lg border border-slate-200">
                {filteredAnalyses.length} {t('totalRecords')}
              </div>
            }
          />
          <Table columns={columns} data={filteredAnalyses} />
        </Card>
      )}

      {/* View Analysis Modal */}
      {selectedAnalysis && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#0B1424]/70 p-4 backdrop-blur-sm">
          <div className="relative w-full max-w-3xl rounded-2xl bg-white shadow-2xl overflow-hidden border border-slate-200 max-h-[90vh] flex flex-col">
            <div className="flex items-start justify-between bg-[#0B1424] text-white px-6 py-5 shrink-0">
              <div className="flex items-center gap-3 min-w-0">
                <div className="rounded-xl bg-[#101E32] p-2.5 text-[#FFC857] border border-slate-700 shrink-0">
                  <MapPin size={22} />
                </div>
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="text-lg font-bold text-white truncate">{selectedAnalysis.locationName}</h3>
                    <span className="font-mono text-xs font-bold bg-[#F5A623] text-[#0B1424] px-2 py-0.5 rounded">
                      #{selectedAnalysis.id}
                    </span>
                  </div>
                  <p className="text-xs text-slate-300 mt-0.5">
                    Coordinates: {selectedAnalysis.latitude?.toFixed(4)}, {selectedAnalysis.longitude?.toFixed(4)} &bull; Created: {formatDate(selectedAnalysis.createdAt)}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSelectedAnalysis(null)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white cursor-pointer"
              >
                <X size={20} />
              </button>
            </div>

            <div className="p-6 overflow-y-auto space-y-6">
              {/* Metrics Grid */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3.5">
                <div className="rounded-xl bg-[#F5F7FB] p-4 border border-slate-200/80 min-w-0">
                  <span className="text-xs text-[#64748B] font-medium">Rooftop Area</span>
                  <p className="text-base sm:text-lg font-bold text-[#172033] mt-1 tabular-nums break-all">{formatNumber(selectedAnalysis.roofArea)} m²</p>
                  <p className="text-[11px] text-[#64748B] mt-0.5 tabular-nums">Usable: {formatNumber(selectedAnalysis.usableArea || selectedAnalysis.roofArea * 0.8, 1)} m²</p>
                </div>

                <div className="rounded-xl bg-[#F5F7FB] p-4 border border-slate-200/80 min-w-0">
                  <span className="text-xs text-[#64748B] font-medium">System Sizing</span>
                  <p className="text-base sm:text-lg font-bold text-[#0B1424] mt-1 tabular-nums break-all">{formatNumber(selectedAnalysis.systemSize, 1)} kWp</p>
                  <p className="text-[11px] text-[#64748B] mt-0.5 tabular-nums">{formatNumber(selectedAnalysis.estimatedPanels)} solar modules</p>
                </div>

                <div className="rounded-xl bg-[#F5F7FB] p-4 border border-slate-200/80 min-w-0">
                  <span className="text-xs text-[#64748B] font-medium">Annual Generation</span>
                  <p className="text-base sm:text-lg font-bold text-[#F5A623] mt-1 tabular-nums break-all">{formatNumber(selectedAnalysis.annualGeneration || selectedAnalysis.monthlyGeneration * 12)} kWh</p>
                  <p className="text-[11px] text-[#64748B] mt-0.5 tabular-nums">{formatNumber(selectedAnalysis.monthlyGeneration)} kWh/mo</p>
                </div>

                <div className="rounded-xl bg-emerald-50/70 p-4 border border-emerald-200/80 min-w-0">
                  <span className="text-xs text-emerald-700 font-medium">Projected ROI</span>
                  <p className="text-base sm:text-lg font-bold text-[#10B981] mt-1 tabular-nums">{formatNumber(selectedAnalysis.roi, 1)}%</p>
                  <p className="text-[11px] text-emerald-700/80 mt-0.5 tabular-nums">Payback: ~{selectedAnalysis.paybackPeriod || 4} yrs</p>
                </div>

                <div className="rounded-xl bg-[#F5F7FB] p-4 border border-slate-200/80 min-w-0">
                  <span className="text-xs text-[#64748B] font-medium">Total Cost</span>
                  <p className="text-base sm:text-lg font-bold text-[#172033] mt-1 tabular-nums break-all">₹{formatNumber(selectedAnalysis.installationCost)}</p>
                  <p className="text-[11px] text-[#64748B] mt-0.5 tabular-nums break-all">Annual Savings: ₹{formatNumber(selectedAnalysis.annualSavings)}</p>
                </div>

                <div className="rounded-xl bg-[#F5F7FB] p-4 border border-slate-200/80 min-w-0">
                  <span className="text-xs text-[#64748B] font-medium">Battery Sizing</span>
                  <p className="text-base sm:text-lg font-bold text-[#10B981] mt-1 tabular-nums">{formatNumber(selectedAnalysis.batteryRecommendation || 30)} kWh</p>
                  <p className="text-[11px] text-[#64748B] mt-0.5">LiFePO4 Chemistry</p>
                </div>

                <div className="rounded-xl bg-[#F5F7FB] p-4 border border-slate-200/80 min-w-0">
                  <span className="text-xs text-[#64748B] font-medium">CO₂ Reduction</span>
                  <p className="text-base sm:text-lg font-bold text-[#172033] mt-1 tabular-nums break-all">{formatNumber(selectedAnalysis.co2Reduction)} kg/yr</p>
                  <p className="text-[11px] text-[#64748B] mt-0.5">Carbon offset</p>
                </div>

                <div className="rounded-xl bg-[#F5F7FB] p-4 border border-slate-200/80 min-w-0">
                  <span className="text-xs text-[#64748B] font-medium">Weather Impact</span>
                  <p className="text-base sm:text-lg font-bold text-sky-700 mt-1 tabular-nums">
                    {selectedAnalysis.weatherAdjustment > 0 ? '+' : ''}{selectedAnalysis.weatherAdjustment || 0}%
                  </p>
                  <p className="text-[11px] text-[#64748B] mt-0.5">Microclimate irradiance</p>
                </div>
              </div>

              {/* Modal Actions */}
              <div className="flex flex-wrap items-center justify-end gap-2.5 pt-4 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => handleOpenInAnalysisTab(selectedAnalysis)}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-[#F5A623] to-[#FFC857] hover:brightness-105 px-4 py-2 text-xs font-bold text-[#0B1424] shadow-sm transition-all cursor-pointer"
                >
                  <Sun size={14} />
                  <span>Open in Analysis Tab</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setCreatingProposalFor(selectedAnalysis);
                    setSelectedAnalysis(null);
                  }}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2 text-xs font-semibold text-emerald-700 hover:bg-emerald-100 transition-colors cursor-pointer"
                >
                  <FileText size={14} />
                  <span>Create Proposal</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    handleGenerateReport(selectedAnalysis);
                  }}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-[#0B1424] px-4 py-2 text-xs font-semibold text-[#FFC857] shadow-sm hover:bg-[#101E32] transition-all cursor-pointer"
                >
                  <FileDown size={14} />
                  <span>Generate &amp; Download PDF</span>
                </button>

                <button
                  type="button"
                  onClick={() => setSelectedAnalysis(null)}
                  className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-medium text-slate-600 hover:bg-slate-50 cursor-pointer"
                >
                  Close
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Delete Confirmation Modal */}
      {deletingAnalysis && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#0B1424]/70 p-4 backdrop-blur-sm">
          <div className="w-full max-w-md rounded-2xl bg-white overflow-hidden shadow-2xl border border-slate-200">
            <div className="bg-[#0B1424] text-white px-6 py-4">
              <h3 className="text-base font-bold">Delete Analysis #{deletingAnalysis.id}?</h3>
            </div>
            <div className="p-6">
              <p className="text-sm text-[#64748B] mb-6 leading-relaxed">
                Are you sure you want to delete the analysis for <strong className="text-[#172033]">{deletingAnalysis.locationName}</strong>? This will also remove any linked reports and proposals. This action cannot be undone.
              </p>
              <div className="flex justify-end gap-3">
                <button
                  type="button"
                  onClick={() => setDeletingAnalysis(null)}
                  className="rounded-xl border border-slate-200 px-4 py-2 text-xs sm:text-sm font-medium text-slate-600 hover:bg-slate-50 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={() => handleDelete(deletingAnalysis.id)}
                  disabled={actionLoadingId === `del-${deletingAnalysis.id}`}
                  className="rounded-xl bg-rose-600 px-4 py-2 text-xs sm:text-sm font-semibold text-white hover:bg-rose-700 disabled:opacity-50 cursor-pointer"
                >
                  {actionLoadingId === `del-${deletingAnalysis.id}` ? 'Deleting...' : 'Confirm Delete'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Quick Proposal Creation Modal */}
      {creatingProposalFor && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#0B1424]/70 p-4 backdrop-blur-sm">
          <form onSubmit={handleCreateProposal} className="w-full max-w-md rounded-2xl bg-white overflow-hidden shadow-2xl border border-slate-200">
            <div className="bg-[#0B1424] text-white px-6 py-4">
              <h3 className="text-base font-bold">Create Proposal</h3>
              <p className="text-xs text-slate-300 mt-0.5">
                Linking to Analysis #{creatingProposalFor.id} ({creatingProposalFor.locationName})
              </p>
            </div>
            <div className="p-6 space-y-4">
              <div>
                <label className="block text-xs font-semibold text-[#172033] mb-1">Proposal Name</label>
                <input
                  type="text"
                  required
                  placeholder={`Proposal - ${creatingProposalFor.locationName}`}
                  value={proposalNameInput}
                  onChange={(e) => setProposalNameInput(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm text-[#172033] focus:border-[#F5A623] focus:ring-2 focus:ring-[#F5A623]/25 focus:outline-none"
                />
              </div>
              <div className="grid grid-cols-2 gap-2.5 text-xs bg-[#F5F7FB] p-3 rounded-xl border border-slate-200/80">
                <div>
                  <span className="text-[#64748B]">System Size:</span>
                  <p className="font-bold text-[#172033] tabular-nums">{creatingProposalFor.systemSize} kWp</p>
                </div>
                <div>
                  <span className="text-[#64748B]">Estimated Cost:</span>
                  <p className="font-bold text-[#172033] tabular-nums">₹{formatNumber(creatingProposalFor.installationCost)}</p>
                </div>
              </div>
              <div className="flex justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setCreatingProposalFor(null)}
                  className="rounded-xl border border-slate-200 px-4 py-2 text-xs sm:text-sm font-medium text-slate-600 hover:bg-slate-50 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={actionLoadingId === 'create-prop'}
                  className="rounded-xl bg-gradient-to-r from-[#F5A623] to-[#FFC857] hover:brightness-105 px-4 py-2 text-xs sm:text-sm font-bold text-[#0B1424] disabled:opacity-50 cursor-pointer"
                >
                  {actionLoadingId === 'create-prop' ? 'Saving...' : 'Create Proposal'}
                </button>
              </div>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};

export default MyAnalyses;

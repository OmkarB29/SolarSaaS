import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { 
  FileText, 
  Plus, 
  Trash2, 
  CheckCircle2, 
  AlertCircle, 
  Clock, 
  Filter, 
  MapPin, 
  Layers, 
  ChevronDown,
  ShieldCheck,
  Zap,
  Banknote,
  TrendingUp,
  X,
  LayoutGrid,
  List,
  RefreshCw
} from 'lucide-react';
import { Card, CardHeader } from '../components/ui/Card';
import { Table } from '../components/ui/Table';
import { proposalApiService } from '../services/proposalApiService';
import { analysisApiService } from '../services/analysisApiService';
import { useLanguage } from '../context/LanguageContext';

const STATUS_CONFIG = {
  DRAFT: {
    label: 'DRAFT',
    badgeClass: 'bg-slate-100 text-slate-700 border-slate-200',
    dotClass: 'bg-slate-400',
    barClass: 'bg-slate-400',
  },
  REVIEWED: {
    label: 'REVIEWED',
    badgeClass: 'bg-sky-50 text-sky-700 border-sky-200',
    dotClass: 'bg-sky-500',
    barClass: 'bg-sky-500',
  },
  APPROVED: {
    label: 'APPROVED',
    badgeClass: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    dotClass: 'bg-[#10B981]',
    barClass: 'bg-[#10B981]',
  },
  INSTALLED: {
    label: 'INSTALLED',
    badgeClass: 'bg-amber-50 text-amber-800 border-amber-200',
    dotClass: 'bg-[#F5A623]',
    barClass: 'bg-[#F5A623]',
  },
};

const ALL_STATUSES = ['DRAFT', 'REVIEWED', 'APPROVED', 'INSTALLED'];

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

const MyProposals = () => {
  const { t } = useLanguage();
  const [proposals, setProposals] = useState([]);
  const [userAnalyses, setUserAnalyses] = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState('');
  const [successMsg, setSuccessMsg] = useState('');
  const [filterStatus, setFilterStatus] = useState('ALL');
  const [viewMode, setViewMode] = useState('cards'); // 'cards' | 'table'
  const [updatingId, setUpdatingId] = useState(null);
  const [deletingId, setDeletingId] = useState(null);

  // New Proposal Modal state
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [formData, setFormData] = useState({
    proposalName: '',
    analysisId: '',
    systemSize: '',
    cost: '',
    roi: '',
    status: 'DRAFT',
  });
  const [isSubmitting, setIsSubmitting] = useState(false);

  const loadData = async () => {
    try {
      setIsLoading(true);
      setError('');
      const [proposalsRes, analysesRes] = await Promise.allSettled([
        proposalApiService.getProposals(),
        analysisApiService.getAnalyses(),
      ]);

      if (proposalsRes.status === 'fulfilled') {
        setProposals(proposalsRes.value || []);
      } else {
        setError(proposalsRes.reason?.message || 'Failed to load proposals');
      }

      if (analysesRes.status === 'fulfilled') {
        setUserAnalyses(analysesRes.value || []);
      } else {
        console.warn('Could not load user analyses for proposal form:', analysesRes.reason);
      }
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const handleStatusChange = async (proposalId, newStatus) => {
    setUpdatingId(proposalId);
    setError('');
    setSuccessMsg('');

    try {
      const updated = await proposalApiService.updateProposalStatus(proposalId, newStatus);
      setProposals((prev) =>
        prev.map((p) => (p.id === proposalId ? { ...p, status: updated.status, updatedAt: updated.updatedAt } : p))
      );
      setSuccessMsg(`Proposal #${proposalId} status updated to ${newStatus}`);
      setTimeout(() => setSuccessMsg(''), 4000);
    } catch (err) {
      setError(err.message || 'Failed to update proposal status');
    } finally {
      setUpdatingId(null);
    }
  };

  const handleDelete = async (proposalId) => {
    if (!window.confirm(`Are you sure you want to delete proposal #${proposalId}?`)) return;

    setDeletingId(proposalId);
    setError('');
    setSuccessMsg('');

    try {
      await proposalApiService.deleteProposal(proposalId);
      setProposals((prev) => prev.filter((p) => p.id !== proposalId));
      setSuccessMsg(`Proposal #${proposalId} deleted successfully`);
      setTimeout(() => setSuccessMsg(''), 4000);
    } catch (err) {
      setError(err.message || 'Failed to delete proposal');
    } finally {
      setDeletingId(null);
    }
  };

  const handleAnalysisSelect = (analysisIdStr) => {
    const selected = userAnalyses.find((a) => String(a.id) === String(analysisIdStr));
    if (selected) {
      setFormData((prev) => ({
        ...prev,
        analysisId: selected.id,
        proposalName: prev.proposalName || `Proposal - ${selected.locationName}`,
        systemSize: selected.systemSize || (selected.estimatedPanels ? (selected.estimatedPanels * 0.4).toFixed(1) : '10.0'),
        cost: selected.installationCost || '350000',
        roi: selected.roi || '22.5',
      }));
    } else {
      setFormData((prev) => ({
        ...prev,
        analysisId: analysisIdStr,
      }));
    }
  };

  const handleCreateProposal = async (e) => {
    e.preventDefault();
    if (!formData.analysisId) {
      setError('Please select an analysis reference');
      return;
    }

    setIsSubmitting(true);
    setError('');
    setSuccessMsg('');

    try {
      const payload = {
        proposalName: formData.proposalName,
        analysisId: Number(formData.analysisId),
        systemSize: formData.systemSize ? Number(formData.systemSize) : null,
        cost: formData.cost ? Number(formData.cost) : null,
        roi: formData.roi ? Number(formData.roi) : null,
        status: formData.status,
      };

      const created = await proposalApiService.createProposal(payload);
      setProposals((prev) => [created, ...prev]);
      setSuccessMsg(`Proposal "${created.proposalName}" created successfully!`);
      setIsModalOpen(false);
      setFormData({
        proposalName: '',
        analysisId: '',
        systemSize: '',
        cost: '',
        roi: '',
        status: 'DRAFT',
      });
      setTimeout(() => setSuccessMsg(''), 5000);
    } catch (err) {
      setError(err.message || 'Failed to create proposal');
    } finally {
      setIsSubmitting(false);
    }
  };

  const filteredProposals = proposals.filter((p) => {
    if (filterStatus === 'ALL') return true;
    return p.status === filterStatus;
  });

  const counts = {
    ALL: proposals.length,
    DRAFT: proposals.filter((p) => p.status === 'DRAFT').length,
    REVIEWED: proposals.filter((p) => p.status === 'REVIEWED').length,
    APPROVED: proposals.filter((p) => p.status === 'APPROVED').length,
    INSTALLED: proposals.filter((p) => p.status === 'INSTALLED').length,
  };

  const totalPipelineKw = proposals.reduce((sum, p) => sum + (Number(p.systemSize) || 0), 0);
  const avgRoiPercent = proposals.length
    ? proposals.reduce((sum, p) => sum + (Number(p.roi) || 0), 0) / proposals.length
    : 0;

  const columns = [
    {
      header: 'Proposal Name',
      accessorKey: 'proposalName',
      cell: (row) => (
        <div>
          <p className="font-semibold text-[#172033] text-sm">{row.proposalName}</p>
          <span className="font-mono text-[11px] text-[#64748B]">ID #{row.id}</span>
        </div>
      ),
    },
    {
      header: 'Analysis Reference',
      cell: (row) => (
        <div className="flex items-center gap-1.5 max-w-[200px]">
          <span className="font-mono text-xs text-[#0B1424] bg-amber-50 px-1.5 py-0.5 rounded shrink-0 border border-amber-200 font-semibold">
            #{row.analysisId}
          </span>
          <span className="text-xs text-[#64748B] truncate" title={row.locationName}>
            {row.locationName || 'Rooftop Site'}
          </span>
        </div>
      ),
    },
    {
      header: 'System Size',
      cell: (row) => (
        <span className="text-[#172033] font-semibold text-xs tabular-nums">
          {formatNumber(row.systemSize, 1)} <span className="text-[#64748B] font-normal">kWp</span>
        </span>
      ),
    },
    {
      header: 'Cost',
      cell: (row) => (
        <span className="text-[#172033] font-semibold text-xs tabular-nums">
          ₹{formatNumber(row.cost)}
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
      header: 'Status',
      cell: (row) => {
        const config = STATUS_CONFIG[row.status] || STATUS_CONFIG.DRAFT;
        return (
          <div className="relative inline-block text-left">
            <select
              value={row.status}
              disabled={updatingId === row.id}
              onChange={(e) => handleStatusChange(row.id, e.target.value)}
              className={`text-xs font-semibold rounded-full px-3 py-1 border cursor-pointer appearance-none pr-6 focus:outline-none focus:ring-2 focus:ring-[#F5A623]/30 transition-all ${config.badgeClass}`}
            >
              {ALL_STATUSES.map((st) => (
                <option key={st} value={st} className="bg-white text-slate-800 font-normal">
                  {st}
                </option>
              ))}
            </select>
            <ChevronDown size={12} className="absolute right-2 top-2 pointer-events-none opacity-60" />
          </div>
        );
      },
    },
    {
      header: 'Created Date',
      cell: (row) => <span className="text-xs text-[#64748B]">{formatDate(row.createdAt)}</span>,
    },
    {
      header: '',
      cell: (row) => (
        <div className="flex justify-end">
          <button
            type="button"
            onClick={() => handleDelete(row.id)}
            disabled={deletingId === row.id}
            className="text-slate-400 hover:text-rose-600 p-1.5 rounded-lg hover:bg-rose-50 transition-colors disabled:opacity-50 cursor-pointer"
            title="Delete proposal"
          >
            <Trash2 size={15} />
          </button>
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-6 pb-10">
      {/* ─── MIDNIGHT NAVY COMMERCIAL PROPOSALS HEADER ─── */}
      <div className="relative overflow-hidden rounded-2xl bg-gradient-to-br from-[#0B1424] via-[#101E32] to-[#13253E] p-5 sm:p-6 text-white shadow-xl border border-slate-800/80">
        <div
          className="pointer-events-none absolute -right-24 -top-24 h-64 w-64 rounded-full opacity-25 blur-3xl"
          style={{ background: 'radial-gradient(circle, #F5A623 0%, transparent 70%)' }}
          aria-hidden="true"
        />

        <div className="relative z-10 flex flex-col lg:flex-row lg:items-center justify-between gap-5">
          <div className="space-y-1.5">
            <div className="inline-flex items-center gap-1.5 rounded-full bg-[#F5A623]/15 px-2.5 py-1 text-[11px] font-bold text-[#FFC857] border border-[#F5A623]/30">
              <FileText size={13} />
              <span>Commercial Pipeline</span>
            </div>
            <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-white">
              {t('myProposalsTitle')}
            </h1>
            <p className="text-xs sm:text-sm text-slate-300 max-w-2xl">
              {t('myProposalsSubtitle')}
            </p>
          </div>

          <button
            type="button"
            onClick={() => setIsModalOpen(true)}
            className="inline-flex items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-[#F5A623] to-[#FFC857] hover:brightness-105 text-[#0B1424] px-5 py-2.5 text-xs sm:text-sm font-bold shadow-lg shadow-amber-500/20 transition-all cursor-pointer shrink-0 w-fit"
          >
            <Plus size={16} />
            <span>{t('newProposal')}</span>
          </button>
        </div>

        {/* Summary Metrics Strip from Real Proposals Data */}
        <div className="relative z-10 mt-5 grid grid-cols-2 lg:grid-cols-4 gap-3 pt-4 border-t border-slate-700/60">
          <div className="rounded-xl bg-[#0B1424]/70 border border-slate-700/60 p-3 min-w-0">
            <span className="text-[11px] font-medium text-slate-400 flex items-center gap-1.5">
              <Layers size={12} className="text-[#FFC857]" />
              <span>Total Proposals</span>
            </span>
            <p className="mt-1 text-lg font-bold text-white tabular-nums">{counts.ALL}</p>
          </div>

          <div className="rounded-xl bg-[#0B1424]/70 border border-slate-700/60 p-3 min-w-0">
            <span className="text-[11px] font-medium text-slate-400 flex items-center gap-1.5">
              <Zap size={12} className="text-[#10B981]" />
              <span>Pipeline Capacity</span>
            </span>
            <p className="mt-1 text-lg font-bold text-white tabular-nums break-all">
              {formatNumber(totalPipelineKw, 1)} <span className="text-xs font-normal text-slate-400">kWp</span>
            </p>
          </div>

          <div className="rounded-xl bg-[#0B1424]/70 border border-slate-700/60 p-3 min-w-0">
            <span className="text-[11px] font-medium text-slate-400 flex items-center gap-1.5">
              <ShieldCheck size={12} className="text-[#10B981]" />
              <span>Approved / Installed</span>
            </span>
            <p className="mt-1 text-lg font-bold text-[#10B981] tabular-nums">
              {counts.APPROVED + counts.INSTALLED}
            </p>
          </div>

          <div className="rounded-xl bg-[#0B1424]/70 border border-slate-700/60 p-3 min-w-0">
            <span className="text-[11px] font-medium text-slate-400 flex items-center gap-1.5">
              <TrendingUp size={12} className="text-[#FFC857]" />
              <span>Avg. Projected ROI</span>
            </span>
            <p className="mt-1 text-lg font-bold text-[#FFC857] tabular-nums">
              {formatNumber(avgRoiPercent, 1)}%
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
            onClick={loadData}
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

      {/* Filter Tabs + View Switcher */}
      <div className="flex flex-wrap items-center justify-between gap-3 bg-white p-3 rounded-2xl border border-slate-200/90 shadow-sm">
        <div className="flex flex-wrap items-center gap-2">
          <span className="hidden sm:inline-flex items-center gap-1 text-[11px] font-bold uppercase tracking-wider text-[#64748B] px-1">
            <Filter size={12} />
            <span>Stage:</span>
          </span>
          {['ALL', ...ALL_STATUSES].map((st) => {
            const isActive = filterStatus === st;
            const dotClass = STATUS_CONFIG[st]?.dotClass || 'bg-[#F5A623]';
            return (
              <button
                key={st}
                type="button"
                onClick={() => setFilterStatus(st)}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold transition-all cursor-pointer ${
                  isActive
                    ? 'bg-[#0B1424] text-white shadow-sm'
                    : 'bg-[#F5F7FB] text-[#64748B] hover:bg-slate-200/70 hover:text-[#172033]'
                }`}
              >
                {st !== 'ALL' && <span className={`w-1.5 h-1.5 rounded-full ${dotClass}`} />}
                <span>{st === 'ALL' ? t('allProposals') : st}</span>
                <span
                  className={`px-1.5 py-0.5 rounded-full text-[10px] font-bold tabular-nums ${
                    isActive ? 'bg-[#101E32] text-[#FFC857]' : 'bg-white text-[#64748B] border border-slate-200/70'
                  }`}
                >
                  {counts[st]}
                </span>
              </button>
            );
          })}
        </div>

        {/* Cards vs Table Switch */}
        <div className="flex items-center gap-1 bg-[#F5F7FB] p-1 rounded-xl border border-slate-200/80 text-xs font-semibold">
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

      {/* Proposals Content Area */}
      {isLoading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {[1, 2, 3].map((idx) => (
            <div key={idx} className="rounded-2xl border border-slate-200 bg-white p-5 space-y-4 animate-pulse">
              <div className="flex justify-between">
                <div className="h-4 w-2/3 rounded bg-slate-200" />
                <div className="h-5 w-16 rounded-full bg-slate-100" />
              </div>
              <div className="h-3 w-1/2 rounded bg-slate-100" />
              <div className="grid grid-cols-3 gap-2">
                <div className="h-12 rounded-xl bg-slate-100" />
                <div className="h-12 rounded-xl bg-slate-100" />
                <div className="h-12 rounded-xl bg-slate-100" />
              </div>
            </div>
          ))}
        </div>
      ) : filteredProposals.length === 0 ? (
        <Card className="p-10 sm:p-12 text-center border-dashed border-2 border-slate-300 bg-white">
          <div className="w-12 h-12 rounded-2xl bg-[#0B1424] text-[#FFC857] flex items-center justify-center mx-auto mb-4 shadow-sm">
            <FileText size={24} />
          </div>
          <h3 className="text-base font-bold text-[#172033] mb-1">No Proposals Found</h3>
          <p className="text-xs sm:text-sm text-[#64748B] max-w-sm mx-auto mb-6">
            {filterStatus !== 'ALL'
              ? `No proposals currently have status "${filterStatus}".`
              : 'Create your first commercial proposal linked to an existing rooftop analysis.'}
          </p>
          <button
            type="button"
            onClick={() => setIsModalOpen(true)}
            className="inline-flex items-center gap-2 rounded-xl bg-[#0B1424] px-4 py-2.5 text-xs font-bold text-[#FFC857] shadow-sm hover:bg-[#101E32] transition-all cursor-pointer"
          >
            <Plus size={15} />
            <span>Create Proposal</span>
          </button>
        </Card>
      ) : viewMode === 'cards' ? (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
          {filteredProposals.map((row) => {
            const config = STATUS_CONFIG[row.status] || STATUS_CONFIG.DRAFT;
            return (
              <Card
                key={row.id}
                className="relative p-5 border-slate-200/90 hover:border-[#F5A623]/70 hover:shadow-md transition-all flex flex-col justify-between gap-4 overflow-hidden min-w-0"
              >
                <div className={`absolute top-0 left-0 right-0 h-1 ${config.barClass}`} />

                <div className="space-y-3 pt-1">
                  {/* Top Row: Title + Inline Status Switcher */}
                  <div className="flex items-start justify-between gap-2.5">
                    <div className="min-w-0">
                      <h3 className="font-display text-base font-bold text-[#172033] leading-snug break-words">
                        {row.proposalName}
                      </h3>
                      <span className="font-mono text-[11px] text-[#64748B]">Proposal ID #{row.id}</span>
                    </div>

                    <div className="relative inline-block shrink-0">
                      <select
                        value={row.status}
                        disabled={updatingId === row.id}
                        onChange={(e) => handleStatusChange(row.id, e.target.value)}
                        aria-label={`Status for ${row.proposalName}`}
                        className={`text-[11px] font-bold rounded-full px-3 py-1 border cursor-pointer appearance-none pr-6 focus:outline-none focus:ring-2 focus:ring-[#F5A623]/30 transition-all ${config.badgeClass}`}
                      >
                        {ALL_STATUSES.map((st) => (
                          <option key={st} value={st} className="bg-white text-slate-800 font-normal">
                            {st}
                          </option>
                        ))}
                      </select>
                      <ChevronDown size={11} className="absolute right-2 top-2 pointer-events-none opacity-60" />
                    </div>
                  </div>

                  {/* Analysis Site Link */}
                  <div className="flex items-center gap-2 text-xs text-[#64748B] bg-[#F5F7FB] px-2.5 py-2 rounded-xl border border-slate-200/70">
                    <MapPin size={13} className="text-[#F5A623] shrink-0" />
                    <span className="font-mono text-[11px] font-bold text-[#0B1424] shrink-0">
                      #{row.analysisId}
                    </span>
                    <span className="truncate text-[#172033] font-medium" title={row.locationName}>
                      {row.locationName || 'Rooftop Site'}
                    </span>
                  </div>

                  {/* Financial & Technical Specs */}
                  <div className="grid grid-cols-3 gap-2.5 pt-1">
                    <div className="rounded-xl bg-[#F5F7FB] border border-slate-200/70 p-2.5 min-w-0">
                      <span className="text-[10px] font-semibold uppercase tracking-wider text-[#64748B] flex items-center gap-1">
                        <Zap size={10} className="text-[#F5A623] shrink-0" />
                        <span>Size</span>
                      </span>
                      <p className="mt-1 text-xs font-bold text-[#172033] tabular-nums break-all">
                        {formatNumber(row.systemSize, 1)} kWp
                      </p>
                    </div>

                    <div className="rounded-xl bg-[#F5F7FB] border border-slate-200/70 p-2.5 min-w-0">
                      <span className="text-[10px] font-semibold uppercase tracking-wider text-[#64748B] flex items-center gap-1">
                        <Banknote size={10} className="text-[#0B1424] shrink-0" />
                        <span>Cost</span>
                      </span>
                      <p className="mt-1 text-xs font-bold text-[#172033] tabular-nums break-all">
                        ₹{formatNumber(row.cost)}
                      </p>
                    </div>

                    <div className="rounded-xl bg-emerald-50/70 border border-emerald-200/70 p-2.5 min-w-0">
                      <span className="text-[10px] font-semibold uppercase tracking-wider text-emerald-700 flex items-center gap-1">
                        <TrendingUp size={10} className="shrink-0" />
                        <span>ROI</span>
                      </span>
                      <p className="mt-1 text-xs font-bold text-[#10B981] tabular-nums">
                        {formatNumber(row.roi, 1)}%
                      </p>
                    </div>
                  </div>
                </div>

                {/* Card Footer: Timestamp + Delete */}
                <div className="flex items-center justify-between pt-3 border-t border-slate-100 text-[11px] text-[#64748B]">
                  <span className="inline-flex items-center gap-1.5">
                    <Clock size={12} />
                    <span>{formatDate(row.createdAt)}</span>
                  </span>

                  <button
                    type="button"
                    onClick={() => handleDelete(row.id)}
                    disabled={deletingId === row.id}
                    className="inline-flex items-center gap-1 text-slate-400 hover:text-rose-600 px-2 py-1 rounded-lg hover:bg-rose-50 transition-colors disabled:opacity-50 cursor-pointer font-medium"
                    title="Delete proposal"
                  >
                    <Trash2 size={13} />
                    <span>Delete</span>
                  </button>
                </div>
              </Card>
            );
          })}
        </div>
      ) : (
        <Card className="p-0 overflow-hidden border-slate-200/90">
          <CardHeader
            title={`Proposals (${filteredProposals.length})`}
            className="mb-0 p-6"
            action={
              <div className="text-xs text-[#64748B]">
                Change status directly using the dropdown
              </div>
            }
          />
          <Table columns={columns} data={filteredProposals} />
        </Card>
      )}

      {/* Create Proposal Modal */}
      {isModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#0B1424]/70 p-4 backdrop-blur-sm">
          <div className="relative w-full max-w-lg rounded-2xl bg-white shadow-2xl border border-slate-200 overflow-hidden">
            <div className="flex items-center justify-between bg-[#0B1424] text-white px-6 py-4">
              <div>
                <h3 className="text-base font-bold">Create New Proposal</h3>
                <p className="text-xs text-slate-300">Stored separately from analysis history</p>
              </div>
              <button
                type="button"
                onClick={() => setIsModalOpen(false)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white cursor-pointer transition"
              >
                <X size={18} />
              </button>
            </div>

            <form onSubmit={handleCreateProposal} className="p-6 space-y-4">
              {/* Analysis Reference */}
              <div>
                <label className="block text-xs font-semibold text-[#172033] mb-1">
                  Analysis Reference <span className="text-rose-500">*</span>
                </label>
                <select
                  required
                  value={formData.analysisId}
                  onChange={(e) => handleAnalysisSelect(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm text-[#172033] focus:border-[#F5A623] focus:ring-2 focus:ring-[#F5A623]/25 focus:outline-none"
                >
                  <option value="">-- Select an Analysis --</option>
                  {userAnalyses.map((a) => (
                    <option key={a.id} value={a.id}>
                      #{a.id} - {a.locationName} ({a.systemSize || (a.estimatedPanels * 0.4).toFixed(1)} kWp)
                    </option>
                  ))}
                </select>
                {userAnalyses.length === 0 && (
                  <p className="text-[11px] text-amber-600 mt-1">
                    No analyses found.{' '}
                    <Link to="/map" className="underline font-semibold">
                      Run an analysis on map first.
                    </Link>
                  </p>
                )}
              </div>

              {/* Proposal Name */}
              <div>
                <label className="block text-xs font-semibold text-[#172033] mb-1">
                  Proposal Name <span className="text-rose-500">*</span>
                </label>
                <input
                  type="text"
                  required
                  placeholder="e.g. Apex Industrial Rooftop Solar Phase 1"
                  value={formData.proposalName}
                  onChange={(e) => setFormData({ ...formData, proposalName: e.target.value })}
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm text-[#172033] focus:border-[#F5A623] focus:ring-2 focus:ring-[#F5A623]/25 focus:outline-none"
                />
              </div>

              {/* System Size & Cost */}
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-[#172033] mb-1">System Size (kWp)</label>
                  <input
                    type="number"
                    step="0.1"
                    placeholder="10.0"
                    value={formData.systemSize}
                    onChange={(e) => setFormData({ ...formData, systemSize: e.target.value })}
                    className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm text-[#172033] focus:border-[#F5A623] focus:ring-2 focus:ring-[#F5A623]/25 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#172033] mb-1">Total Cost (INR)</label>
                  <input
                    type="number"
                    placeholder="350000"
                    value={formData.cost}
                    onChange={(e) => setFormData({ ...formData, cost: e.target.value })}
                    className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm text-[#172033] focus:border-[#F5A623] focus:ring-2 focus:ring-[#F5A623]/25 focus:outline-none"
                  />
                </div>
              </div>

              {/* ROI & Initial Status */}
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-[#172033] mb-1">ROI (%)</label>
                  <input
                    type="number"
                    step="0.1"
                    placeholder="25.0"
                    value={formData.roi}
                    onChange={(e) => setFormData({ ...formData, roi: e.target.value })}
                    className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm text-[#172033] focus:border-[#F5A623] focus:ring-2 focus:ring-[#F5A623]/25 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#172033] mb-1">Initial Status</label>
                  <select
                    value={formData.status}
                    onChange={(e) => setFormData({ ...formData, status: e.target.value })}
                    className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm text-[#172033] focus:border-[#F5A623] focus:ring-2 focus:ring-[#F5A623]/25 focus:outline-none"
                  >
                    {ALL_STATUSES.map((st) => (
                      <option key={st} value={st}>
                        {st}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="flex justify-end gap-3 pt-4 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setIsModalOpen(false)}
                  className="rounded-xl border border-slate-200 px-4 py-2 text-xs sm:text-sm font-medium text-slate-600 hover:bg-slate-50 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="rounded-xl bg-gradient-to-r from-[#F5A623] to-[#FFC857] hover:brightness-105 px-5 py-2 text-xs sm:text-sm font-bold text-[#0B1424] shadow-sm disabled:opacity-50 cursor-pointer"
                >
                  {isSubmitting ? 'Creating...' : 'Create Proposal'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

export default MyProposals;

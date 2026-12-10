import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  FileDown,
  Trash2,
  MapPin,
  FileText,
  ArrowRight,
  Mail,
  CheckCircle2,
  AlertTriangle,
  Clock,
  Sun,
  ExternalLink,
  Search,
  Eye,
  LayoutGrid,
  List,
  RefreshCw,
  X
} from 'lucide-react';
import { Card, CardHeader } from '../components/ui/Card';
import { Table } from '../components/ui/Table';
import { reportApiService } from '../services/reportApiService';
import { analysisApiService } from '../services/analysisApiService';
import {
  downloadSolarPotentialReport,
  generateAnalysisReportPdf,
  generateSolarPotentialReportPdf,
} from '../services/reportService';
import { solarApiService } from '../services/solarApiService';
import { userSettingsService } from '../services/userSettingsService';
import { useLanguage } from '../context/LanguageContext';
import { useAuth } from '../context/useAuth';

const formatDate = (value) => {
  if (!value) return '-';
  return new Intl.DateTimeFormat('en-IN', {
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(new Date(value));
};

const Reports = () => {
  const { t, language } = useLanguage();
  const { user } = useAuth();
  const [reports, setReports] = useState([]);
  const [solarHistory, setSolarHistory] = useState([]);
  const [emailHistory, setEmailHistory] = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState('');
  const [deletingId, setDeletingId] = useState(null);
  const [downloadingId, setDownloadingId] = useState(null);
  const [resendingId, setResendingId] = useState(null);
  const [successNotice, setSuccessNotice] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [sectionFilter, setSectionFilter] = useState('ALL'); // 'ALL' | 'PDF' | 'SOLAR' | 'EMAIL'
  const [viewMode, setViewMode] = useState('cards'); // 'cards' | 'table'
  const [previewDoc, setPreviewDoc] = useState(null); // { kind: 'report' | 'solar', item, analysis, loading, error }

  const refreshHistory = async () => {
    try {
      const historyData = await userSettingsService.getEmailHistory();
      setEmailHistory(historyData || []);
    } catch {
      // ignore
    }
  };

  useEffect(() => {
    let isMounted = true;

    const loadData = async () => {
      try {
        const [reportsData, historyData, solarData] = await Promise.all([
          reportApiService.getReports().catch(() => []),
          userSettingsService.getEmailHistory().catch(() => []),
          solarApiService.getSolarHistory().catch(() => []),
        ]);
        if (isMounted) {
          setReports(reportsData || []);
          setEmailHistory(historyData || []);
          setSolarHistory(solarData || []);
        }
      } catch (loadError) {
        if (isMounted) setError(loadError.message);
      } finally {
        if (isMounted) setIsLoading(false);
      }
    };

    loadData();

    return () => {
      isMounted = false;
    };
  }, []);

  const handleDeleteReport = async (id) => {
    setDeletingId(id);
    setError('');
    setSuccessNotice('');

    try {
      await reportApiService.deleteReport(id);
      setReports(reports.filter((report) => report.id !== id));
      setSuccessNotice('Report deleted successfully.');
      setTimeout(() => setSuccessNotice(''), 4000);
    } catch (deleteError) {
      setError(deleteError.message);
    } finally {
      setDeletingId(null);
    }
  };

  const buildPdfArtifactForReport = async (report) => {
    const analysis = await analysisApiService.getAnalysisById(report.analysisId);
    const linkedSolar =
      solarHistory.find((s) => s.analysisId != null && Number(s.analysisId) === Number(report.analysisId)) ||
      solarHistory.find(
        (s) =>
          analysis?.latitude != null &&
          s.latitude != null &&
          Math.abs(Number(s.latitude) - Number(analysis.latitude)) < 0.0002 &&
          Math.abs(Number(s.longitude) - Number(analysis.longitude)) < 0.0002
      ) ||
      null;

    if (linkedSolar) {
      return generateSolarPotentialReportPdf(linkedSolar, user, null, language, {
        projectName: report.reportName,
      });
    }
    return generateAnalysisReportPdf(analysis, null, language, {
      userInfo: user,
      projectName: report.reportName,
    });
  };

  const handleDownloadReport = async (report) => {
    setDownloadingId(report.id);
    setError('');
    setSuccessNotice('');

    try {
      const artifact = await buildPdfArtifactForReport(report);
      if (artifact?.doc && artifact?.filename) {
        artifact.doc.save(artifact.filename);
      }
      setSuccessNotice(`PDF for "${report.reportName}" downloaded successfully.`);
      setTimeout(() => setSuccessNotice(''), 4000);
    } catch (downloadError) {
      setError(downloadError.message);
    } finally {
      setDownloadingId(null);
    }
  };

  const handleDownloadSolarReport = async (solarItem) => {
    setDownloadingId(`solar-${solarItem.id}`);
    setError('');
    setSuccessNotice('');

    try {
      await downloadSolarPotentialReport(solarItem, user, null, language);
      setSuccessNotice(`Solar potential report downloaded successfully.`);
      setTimeout(() => setSuccessNotice(''), 4000);
    } catch (downloadError) {
      setError(downloadError.message || 'Failed to generate solar report PDF');
    } finally {
      setDownloadingId(null);
    }
  };

  const handleDeleteSolarReport = async (id) => {
    setDeletingId(`solar-${id}`);
    setError('');
    setSuccessNotice('');

    try {
      await solarApiService.deleteSolarPotential(id);
      setSolarHistory((prev) => prev.filter((item) => item.id !== id));
      setSuccessNotice('Solar assessment deleted successfully.');
      setTimeout(() => setSuccessNotice(''), 4000);
    } catch (deleteError) {
      setError(deleteError.message || 'Failed to delete solar assessment');
    } finally {
      setDeletingId(null);
    }
  };

  const handleResendEmail = async (report) => {
    setResendingId(report.id);
    setError('');
    setSuccessNotice('');

    try {
      const artifact = await buildPdfArtifactForReport(report);
      const emailPayload = artifact?.base64
        ? {
            pdfBase64: artifact.base64,
            pdfFilename: artifact.filename,
            reportId: artifact.reportId,
            customerName: user?.fullName || null,
          }
        : null;
      const res = await reportApiService.resendEmail(report.id, language, emailPayload);
      await refreshHistory();
      if (res?.emailStatus === 'SENT') {
        setSuccessNotice(`Report "${report.reportName}" re-sent to your email successfully!`);
        setTimeout(() => setSuccessNotice(''), 5000);
      } else if (res?.emailStatus === 'FAILED') {
        setError(res.emailMessage || 'Email delivery failed. Verify your email provider configuration.');
      } else {
        setSuccessNotice(`Report re-sent successfully.`);
        setTimeout(() => setSuccessNotice(''), 5000);
      }
    } catch (err) {
      setError(err.message || 'Failed to re-send email');
    } finally {
      setResendingId(null);
    }
  };

  const handleOpenReportPreview = async (report) => {
    setPreviewDoc({ kind: 'report', item: report, analysis: null, loading: true, error: '' });
    try {
      const analysis = await analysisApiService.getAnalysisById(report.analysisId);
      setPreviewDoc({ kind: 'report', item: report, analysis, loading: false, error: '' });
    } catch (err) {
      setPreviewDoc({
        kind: 'report',
        item: report,
        analysis: null,
        loading: false,
        error: err.message || 'Could not load linked analysis details for preview.',
      });
    }
  };

  const handleOpenSolarPreview = (solarItem) => {
    setPreviewDoc({ kind: 'solar', item: solarItem, analysis: null, loading: false, error: '' });
  };

  const normalizedQuery = searchQuery.trim().toLowerCase();
  const filteredReports = reports.filter((r) => {
    if (!normalizedQuery) return true;
    return (
      (r.reportName || '').toLowerCase().includes(normalizedQuery) ||
      String(r.analysisId || '').includes(normalizedQuery) ||
      (r.reportType || '').toLowerCase().includes(normalizedQuery)
    );
  });

  const filteredSolar = solarHistory.filter((s) => {
    if (!normalizedQuery) return true;
    return (
      (s.formattedAddress || '').toLowerCase().includes(normalizedQuery) ||
      (s.solarQuality || '').toLowerCase().includes(normalizedQuery)
    );
  });

  const filteredEmails = emailHistory.filter((e) => {
    if (!normalizedQuery) return true;
    return (
      (e.recipientEmail || '').toLowerCase().includes(normalizedQuery) ||
      (e.subject || '').toLowerCase().includes(normalizedQuery) ||
      (e.reportName || '').toLowerCase().includes(normalizedQuery) ||
      (e.status || '').toLowerCase().includes(normalizedQuery)
    );
  });

  const sentEmailCount = emailHistory.filter((e) => e.status === 'SENT').length;

  const columns = [
    {
      header: 'Report Name',
      accessorKey: 'reportName',
      cell: (row) => (
        <div>
          <span className="font-semibold text-[#172033] block">{row.reportName}</span>
          <span className="font-mono text-[11px] text-[#64748B]">Linked to Analysis #{row.analysisId}</span>
        </div>
      ),
    },
    {
      header: 'Type',
      accessorKey: 'reportType',
      cell: (row) => (
        <span className="px-2.5 py-0.5 rounded-full text-xs font-bold bg-[#0B1424] text-[#FFC857]">
          {row.reportType}
        </span>
      ),
    },
    {
      header: 'Generated',
      cell: (row) => <span className="text-xs text-[#64748B] whitespace-nowrap">{formatDate(row.generatedAt)}</span>,
    },
    {
      header: 'Created',
      cell: (row) => <span className="text-xs text-[#64748B] whitespace-nowrap">{formatDate(row.createdAt)}</span>,
    },
    {
      header: 'Actions',
      cell: (row) => (
        <div className="flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={() => handleOpenReportPreview(row)}
            className="flex items-center gap-1.5 text-xs font-semibold text-[#172033] bg-white hover:bg-slate-50 border border-slate-200 px-2.5 py-1.5 rounded-lg cursor-pointer transition-all"
            title="Preview report summary"
          >
            <Eye size={14} />
            <span>Preview</span>
          </button>

          {/* Re-download PDF */}
          <button
            type="button"
            onClick={() => handleDownloadReport(row)}
            disabled={downloadingId === row.id}
            className="flex items-center gap-1.5 text-xs font-semibold text-[#FFC857] bg-[#0B1424] hover:bg-[#101E32] px-2.5 py-1.5 rounded-lg disabled:opacity-50 cursor-pointer transition-all"
            title="Re-download PDF"
          >
            <FileDown size={14} />
            <span>{downloadingId === row.id ? 'Downloading...' : 'Re-download PDF'}</span>
          </button>

          {/* Re-send Email */}
          <button
            type="button"
            onClick={() => handleResendEmail(row)}
            disabled={resendingId === row.id}
            className="flex items-center gap-1.5 text-xs font-semibold text-amber-800 bg-amber-50 hover:bg-amber-100 border border-amber-200 px-2.5 py-1.5 rounded-lg disabled:opacity-50 cursor-pointer transition-all"
            title="Re-send report via email"
          >
            <Mail size={14} />
            <span>{resendingId === row.id ? 'Sending...' : 'Re-send Email'}</span>
          </button>

          {/* Delete */}
          <button
            type="button"
            onClick={() => handleDeleteReport(row.id)}
            disabled={deletingId === row.id}
            className="text-slate-400 hover:text-rose-600 p-1.5 rounded-lg hover:bg-rose-50 disabled:opacity-50 cursor-pointer transition-all"
            title="Delete report"
          >
            <Trash2 size={16} />
          </button>
        </div>
      ),
    },
  ];

  const solarColumns = [
    {
      header: 'Rooftop Location',
      accessorKey: 'formattedAddress',
      cell: (row) => (
        <div>
          <span className="font-semibold text-[#172033] block truncate max-w-xs" title={row.formattedAddress}>
            {row.formattedAddress || 'Rooftop Assessment'}
          </span>
          <span className="font-mono text-[11px] text-[#64748B]">
            {Number(row.latitude).toFixed(4)}, {Number(row.longitude).toFixed(4)}
          </span>
        </div>
      ),
    },
    {
      header: 'Score & Quality',
      cell: (row) => (
        <div className="flex items-center gap-2">
          <span className="font-bold text-[#172033] tabular-nums">{Math.round(row.solarScore || 0)}</span>
          <span className={`px-2 py-0.5 rounded-full text-[11px] font-bold ${
            row.solarQuality === 'EXCELLENT' ? 'bg-emerald-50 text-[#10B981] border border-emerald-200' :
            row.solarQuality === 'GOOD' ? 'bg-sky-50 text-sky-700 border border-sky-200' :
            row.solarQuality === 'MODERATE' ? 'bg-amber-50 text-amber-800 border border-amber-200' :
            'bg-slate-50 text-slate-700 border border-slate-200'
          }`}>
            {row.solarQuality || 'ASSESSED'}
          </span>
        </div>
      ),
    },
    {
      header: 'Specs (Panels / Energy)',
      cell: (row) => (
        <div className="text-xs">
          <div className="font-medium text-[#172033] tabular-nums">{row.maxArrayPanelsCount} panels &bull; {Math.round(row.maxArrayAreaMeters2 || 0)} m²</div>
          <div className="text-[#F5A623] font-semibold tabular-nums">{new Intl.NumberFormat('en-IN').format(Math.round(row.yearlyEnergyDcKwh || 0))} kWh/yr</div>
        </div>
      ),
    },
    {
      header: 'Assessed On',
      cell: (row) => <span className="text-xs text-[#64748B] whitespace-nowrap">{formatDate(row.createdAt)}</span>,
    },
    {
      header: 'Actions',
      cell: (row) => (
        <div className="flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={() => handleOpenSolarPreview(row)}
            className="flex items-center gap-1.5 text-xs font-semibold text-[#172033] bg-white hover:bg-slate-50 border border-slate-200 px-2.5 py-1.5 rounded-lg cursor-pointer transition-all"
            title="Preview technical solar assessment"
          >
            <Eye size={14} />
            <span>Preview</span>
          </button>

          {/* Download Technical Assessment PDF */}
          <button
            type="button"
            onClick={() => handleDownloadSolarReport(row)}
            disabled={downloadingId === `solar-${row.id}`}
            className="flex items-center gap-1.5 text-xs font-bold text-[#0B1424] bg-gradient-to-r from-[#F5A623] to-[#FFC857] hover:brightness-105 px-2.5 py-1.5 rounded-lg disabled:opacity-50 cursor-pointer transition-all"
            title="Download Google Solar Technical PDF"
          >
            <FileDown size={14} />
            <span>{downloadingId === `solar-${row.id}` ? 'Generating...' : 'Solar PDF'}</span>
          </button>

          {/* View in Solar Potential Module */}
          <Link
            to="/solar-potential"
            state={{
              latitude: row.latitude,
              longitude: row.longitude,
              address: row.formattedAddress,
            }}
            className="flex items-center gap-1.5 text-xs font-semibold text-[#172033] bg-[#F5F7FB] hover:bg-slate-100 border border-slate-200 px-2.5 py-1.5 rounded-lg transition-all"
            title="Open Rooftop in Solar Potential Module"
          >
            <ExternalLink size={14} />
            <span>Open</span>
          </Link>

          {/* Delete */}
          <button
            type="button"
            onClick={() => handleDeleteSolarReport(row.id)}
            disabled={deletingId === `solar-${row.id}`}
            className="text-slate-400 hover:text-rose-600 p-1.5 rounded-lg hover:bg-rose-50 disabled:opacity-50 cursor-pointer transition-all"
            title="Delete solar assessment"
          >
            <Trash2 size={16} />
          </button>
        </div>
      ),
    },
  ];

  const emailColumns = [
    {
      header: 'Recipient',
      accessorKey: 'recipientEmail',
      cell: (row) => <span className="font-semibold text-[#172033] text-xs">{row.recipientEmail}</span>,
    },
    {
      header: 'Subject / Report',
      cell: (row) => (
        <div>
          <p className="font-semibold text-[#172033] text-xs">{row.subject}</p>
          <p className="text-[11px] text-[#64748B]">{row.reportName}</p>
        </div>
      ),
    },
    {
      header: 'Delivery Status',
      cell: (row) => {
        if (row.status === 'SENT') {
          return (
            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-bold bg-emerald-50 text-[#10B981] border border-emerald-200">
              <CheckCircle2 size={12} />
              SENT
            </span>
          );
        }
        if (row.status === 'FAILED') {
          return (
            <span
              title={row.errorMessage || 'Failed'}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-bold bg-rose-50 text-rose-700 border border-rose-200 cursor-help"
            >
              <AlertTriangle size={12} />
              FAILED
            </span>
          );
        }
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-bold bg-amber-50 text-amber-800 border border-amber-200">
            <Clock size={12} />
            PENDING
          </span>
        );
      },
    },
    {
      header: 'Details',
      cell: (row) => (
        <span className="text-xs text-[#64748B] truncate max-w-[200px] block" title={row.errorMessage || 'Delivered successfully'}>
          {row.errorMessage ? row.errorMessage : 'PDF attached & delivered'}
        </span>
      ),
    },
    {
      header: 'Date',
      cell: (row) => <span className="text-xs text-[#64748B] whitespace-nowrap">{formatDate(row.sentAt)}</span>,
    },
  ];

  const showPdfSection = sectionFilter === 'ALL' || sectionFilter === 'PDF';
  const showSolarSection = sectionFilter === 'ALL' || sectionFilter === 'SOLAR';
  const showEmailSection = sectionFilter === 'ALL' || sectionFilter === 'EMAIL';

  return (
    <div className="space-y-6 pb-10">
      {/* ─── MIDNIGHT NAVY REPORT CENTER HERO ─── */}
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
              <span>Feasibility &amp; Technical Documents</span>
            </div>
            <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-white">
              {t('reportsTitle')}
            </h1>
            <p className="text-xs sm:text-sm text-slate-300 max-w-2xl">
              {t('reportsSubtitle')}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <Link
              to="/solar-potential"
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700/80 bg-[#0B1424]/80 px-3.5 py-2.5 text-xs font-semibold text-slate-200 hover:bg-slate-800 hover:text-white transition"
            >
              <Sun size={14} className="text-[#FFC857]" />
              <span>Solar Assessment</span>
            </Link>
            <Link
              to="/map"
              className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-[#F5A623] to-[#FFC857] hover:brightness-105 text-[#0B1424] px-4 py-2.5 text-xs font-bold shadow-lg shadow-amber-500/20 transition"
            >
              <span>Run Analysis on Map</span>
              <ArrowRight size={14} />
            </Link>
          </div>
        </div>

        {/* Summary Metrics Strip */}
        <div className="relative z-10 mt-5 grid grid-cols-2 lg:grid-cols-4 gap-3 pt-4 border-t border-slate-700/60">
          <div className="rounded-xl bg-[#0B1424]/70 border border-slate-700/60 p-3 min-w-0">
            <span className="text-[11px] font-medium text-slate-400 flex items-center gap-1.5">
              <FileText size={12} className="text-[#FFC857]" />
              <span>Saved PDF Reports</span>
            </span>
            <p className="mt-1 text-lg font-bold text-white tabular-nums">{reports.length}</p>
          </div>

          <div className="rounded-xl bg-[#0B1424]/70 border border-slate-700/60 p-3 min-w-0">
            <span className="text-[11px] font-medium text-slate-400 flex items-center gap-1.5">
              <Sun size={12} className="text-[#F5A623]" />
              <span>Solar Assessments</span>
            </span>
            <p className="mt-1 text-lg font-bold text-white tabular-nums">{solarHistory.length}</p>
          </div>

          <div className="rounded-xl bg-[#0B1424]/70 border border-slate-700/60 p-3 min-w-0">
            <span className="text-[11px] font-medium text-slate-400 flex items-center gap-1.5">
              <Mail size={12} className="text-sky-400" />
              <span>Email Dispatches</span>
            </span>
            <p className="mt-1 text-lg font-bold text-white tabular-nums">{emailHistory.length}</p>
          </div>

          <div className="rounded-xl bg-[#0B1424]/70 border border-slate-700/60 p-3 min-w-0">
            <span className="text-[11px] font-medium text-slate-400 flex items-center gap-1.5">
              <CheckCircle2 size={12} className="text-[#10B981]" />
              <span>Delivered Successfully</span>
            </span>
            <p className="mt-1 text-lg font-bold text-[#10B981] tabular-nums">{sentEmailCount}</p>
          </div>
        </div>
      </div>

      {error && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs sm:text-sm font-medium text-rose-800 flex items-center gap-2">
          <AlertTriangle size={16} className="text-rose-600 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {successNotice && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs sm:text-sm font-medium text-emerald-800 flex items-center gap-2">
          <CheckCircle2 size={16} className="text-[#10B981] shrink-0" />
          <span>{successNotice}</span>
        </div>
      )}

      {/* Search, Section Filter & Cards/Table Switcher */}
      <div className="bg-white rounded-2xl border border-slate-200/90 p-3.5 shadow-sm flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="relative flex-1 max-w-md">
          <Search size={15} className="absolute left-3 top-2.5 text-[#64748B]" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search reports, addresses, #analysis ID, or recipients..."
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
          <div className="flex flex-wrap items-center gap-1.5">
            {[
              { id: 'ALL', label: 'All' },
              { id: 'PDF', label: `PDF (${filteredReports.length})` },
              { id: 'SOLAR', label: `Solar (${filteredSolar.length})` },
              { id: 'EMAIL', label: `Emails (${filteredEmails.length})` },
            ].map((tab) => {
              const isActive = sectionFilter === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setSectionFilter(tab.id)}
                  className={`px-3 py-1.5 rounded-xl text-xs font-semibold transition cursor-pointer ${
                    isActive
                      ? 'bg-[#0B1424] text-[#FFC857] shadow-sm'
                      : 'bg-[#F5F7FB] text-[#64748B] hover:bg-slate-200/70 hover:text-[#172033]'
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>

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
      </div>

      {/* Saved Reports Section */}
      {showPdfSection && (
        <Card className="p-0 overflow-hidden border-slate-200/90">
          <CardHeader
            title="Saved Feasibility PDF Reports"
            className="mb-0 p-6"
            action={
              <span className="text-xs font-semibold text-[#172033] bg-[#F5F7FB] px-3 py-1.5 rounded-lg border border-slate-200 tabular-nums">
                {filteredReports.length} Documents
              </span>
            }
          />
          {isLoading ? (
            <div className="p-6 grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
              {[1, 2, 3].map((idx) => (
                <div key={idx} className="rounded-xl border border-slate-200 p-4 space-y-3 animate-pulse">
                  <div className="h-4 w-2/3 rounded bg-slate-200" />
                  <div className="h-3 w-1/3 rounded bg-slate-100" />
                  <div className="h-9 rounded-lg bg-slate-100" />
                </div>
              ))}
            </div>
          ) : filteredReports.length === 0 ? (
            <div className="flex flex-col items-center justify-center p-10 sm:p-12 text-center">
              <div className="w-12 h-12 rounded-2xl bg-[#0B1424] text-[#FFC857] flex items-center justify-center mb-4 shadow-sm">
                <FileText size={24} />
              </div>
              <h3 className="text-base font-bold text-[#172033] mb-1">
                {reports.length === 0 ? 'No Saved Reports Found' : 'No Matching PDF Reports'}
              </h3>
              <p className="text-xs sm:text-sm text-[#64748B] max-w-md mb-6">
                {reports.length === 0
                  ? 'Reports are generated automatically when you complete rooftop analyses or export from Analysis / Optimizer.'
                  : 'Try adjusting your search filter above.'}
              </p>
              <div className="flex flex-wrap justify-center gap-3">
                <Link
                  to="/map"
                  className="inline-flex items-center gap-2 rounded-xl bg-[#0B1424] px-4 py-2.5 text-xs sm:text-sm font-bold text-[#FFC857] shadow-sm hover:bg-[#101E32] transition-all"
                >
                  <span>Run Analysis on Map</span>
                  <ArrowRight size={15} />
                </Link>
                <Link
                  to="/analysis"
                  className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-xs sm:text-sm font-semibold text-[#172033] hover:bg-slate-50 transition-all"
                >
                  <span>View System Analysis</span>
                </Link>
              </div>
            </div>
          ) : viewMode === 'cards' ? (
            <div className="px-6 pb-6 grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
              {filteredReports.map((row) => (
                <div
                  key={row.id}
                  className="relative rounded-2xl border border-slate-200/90 bg-[#F5F7FB]/50 hover:bg-white hover:border-[#F5A623]/70 hover:shadow-md transition-all p-4 flex flex-col justify-between gap-4 overflow-hidden min-w-0"
                >
                  <div className="absolute top-0 left-0 right-0 h-1 bg-[#F5A623]" />
                  <div className="space-y-2.5 pt-1">
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <div className="h-9 w-9 rounded-xl bg-[#0B1424] text-[#FFC857] flex items-center justify-center shrink-0">
                          <FileText size={17} />
                        </div>
                        <div className="min-w-0">
                          <h4 className="font-display text-sm font-bold text-[#172033] truncate" title={row.reportName}>
                            {row.reportName}
                          </h4>
                          <span className="font-mono text-[11px] text-[#64748B]">Analysis #{row.analysisId}</span>
                        </div>
                      </div>
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-[#0B1424] text-[#FFC857] shrink-0">
                        {row.reportType || 'PDF'}
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center gap-3 text-[11px] text-[#64748B] pt-1">
                      <span className="inline-flex items-center gap-1">
                        <Clock size={11} />
                        <span>{formatDate(row.generatedAt || row.createdAt)}</span>
                      </span>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5 pt-3 border-t border-slate-200/70">
                    <button
                      type="button"
                      onClick={() => handleOpenReportPreview(row)}
                      className="inline-flex items-center gap-1 text-xs font-semibold text-[#172033] bg-white hover:bg-slate-50 border border-slate-200 px-2.5 py-1.5 rounded-lg cursor-pointer transition"
                    >
                      <Eye size={13} />
                      <span>Preview</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => handleDownloadReport(row)}
                      disabled={downloadingId === row.id}
                      className="inline-flex items-center gap-1 text-xs font-bold text-[#FFC857] bg-[#0B1424] hover:bg-[#101E32] px-2.5 py-1.5 rounded-lg disabled:opacity-50 cursor-pointer transition"
                    >
                      <FileDown size={13} />
                      <span>{downloadingId === row.id ? 'Downloading...' : 'PDF'}</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => handleResendEmail(row)}
                      disabled={resendingId === row.id}
                      className="inline-flex items-center gap-1 text-xs font-semibold text-amber-800 bg-amber-50 hover:bg-amber-100 border border-amber-200 px-2.5 py-1.5 rounded-lg disabled:opacity-50 cursor-pointer transition"
                    >
                      <Mail size={13} />
                      <span>{resendingId === row.id ? '...' : 'Email'}</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => handleDeleteReport(row.id)}
                      disabled={deletingId === row.id}
                      className="ml-auto text-slate-400 hover:text-rose-600 p-1.5 rounded-lg hover:bg-rose-50 disabled:opacity-50 cursor-pointer transition"
                      title="Delete report"
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <Table columns={columns} data={filteredReports} />
          )}
        </Card>
      )}

      {/* Google Solar API Technical Assessments Section */}
      {showSolarSection && (
        <Card className="p-0 overflow-hidden border-slate-200/90">
          <CardHeader
            title="Google Solar Technical Assessment Reports"
            className="mb-0 p-6"
            action={
              <div className="flex items-center gap-1.5 text-xs font-semibold text-amber-800 bg-amber-50 px-3 py-1.5 rounded-lg border border-amber-200 tabular-nums">
                <Sun size={14} className="text-[#F5A623]" />
                <span>{filteredSolar.length} Assessed Rooftops</span>
              </div>
            }
          />
          {isLoading ? (
            <div className="px-6 pb-6 text-sm text-[#64748B]">Loading solar assessments&hellip;</div>
          ) : filteredSolar.length === 0 ? (
            <div className="flex flex-col items-center justify-center p-10 sm:p-12 text-center">
              <div className="w-12 h-12 rounded-2xl bg-[#0B1424] text-[#FFC857] flex items-center justify-center mb-4 shadow-sm">
                <Sun size={24} />
              </div>
              <h3 className="text-base font-bold text-[#172033] mb-1">
                {solarHistory.length === 0 ? 'No Solar Potential Assessments Saved' : 'No Matching Solar Assessments'}
              </h3>
              <p className="text-xs sm:text-sm text-[#64748B] max-w-md mb-6">
                Assess any building rooftop with the Google Solar API module to inspect solar potential, seasonal generation, and download technical assessment PDFs.
              </p>
              <Link
                to="/solar-potential"
                className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-[#F5A623] to-[#FFC857] hover:brightness-105 px-4 py-2.5 text-xs sm:text-sm font-bold text-[#0B1424] shadow-sm transition-all"
              >
                <span>Assess Solar Potential</span>
                <ArrowRight size={15} />
              </Link>
            </div>
          ) : viewMode === 'cards' ? (
            <div className="px-6 pb-6 grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
              {filteredSolar.map((row) => {
                const qualityBadge =
                  row.solarQuality === 'EXCELLENT'
                    ? 'bg-emerald-50 text-[#10B981] border-emerald-200'
                    : row.solarQuality === 'GOOD'
                      ? 'bg-sky-50 text-sky-700 border-sky-200'
                      : 'bg-amber-50 text-amber-800 border-amber-200';
                return (
                  <div
                    key={row.id}
                    className="relative rounded-2xl border border-slate-200/90 bg-[#F5F7FB]/50 hover:bg-white hover:border-[#F5A623]/70 hover:shadow-md transition-all p-4 flex flex-col justify-between gap-4 overflow-hidden min-w-0"
                  >
                    <div className="absolute top-0 left-0 right-0 h-1 bg-[#10B981]" />
                    <div className="space-y-3 pt-1">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <h4 className="font-display text-sm font-bold text-[#172033] truncate" title={row.formattedAddress}>
                            {row.formattedAddress || 'Rooftop Assessment'}
                          </h4>
                          <span className="font-mono text-[11px] text-[#64748B]">
                            {Number(row.latitude).toFixed(4)}, {Number(row.longitude).toFixed(4)}
                          </span>
                        </div>
                        <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold border shrink-0 ${qualityBadge}`}>
                          {row.solarQuality || 'ASSESSED'}
                        </span>
                      </div>

                      <div className="grid grid-cols-3 gap-2 text-xs">
                        <div className="rounded-lg bg-white p-2 border border-slate-200/70 min-w-0">
                          <span className="text-[10px] text-[#64748B] block">Score</span>
                          <strong className="text-[#172033] tabular-nums">{Math.round(row.solarScore || 0)}</strong>
                        </div>
                        <div className="rounded-lg bg-white p-2 border border-slate-200/70 min-w-0">
                          <span className="text-[10px] text-[#64748B] block">Panels</span>
                          <strong className="text-[#172033] tabular-nums">{row.maxArrayPanelsCount}</strong>
                        </div>
                        <div className="rounded-lg bg-white p-2 border border-slate-200/70 min-w-0">
                          <span className="text-[10px] text-[#64748B] block">Annual DC</span>
                          <strong className="text-[#F5A623] tabular-nums break-all">
                            {new Intl.NumberFormat('en-IN').format(Math.round(row.yearlyEnergyDcKwh || 0))} kWh
                          </strong>
                        </div>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5 pt-3 border-t border-slate-200/70">
                      <button
                        type="button"
                        onClick={() => handleOpenSolarPreview(row)}
                        className="inline-flex items-center gap-1 text-xs font-semibold text-[#172033] bg-white hover:bg-slate-50 border border-slate-200 px-2.5 py-1.5 rounded-lg cursor-pointer"
                      >
                        <Eye size={13} />
                        <span>Preview</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => handleDownloadSolarReport(row)}
                        disabled={downloadingId === `solar-${row.id}`}
                        className="inline-flex items-center gap-1 text-xs font-bold text-[#0B1424] bg-gradient-to-r from-[#F5A623] to-[#FFC857] hover:brightness-105 px-2.5 py-1.5 rounded-lg disabled:opacity-50 cursor-pointer"
                      >
                        <FileDown size={13} />
                        <span>{downloadingId === `solar-${row.id}` ? '...' : 'Solar PDF'}</span>
                      </button>

                      <Link
                        to="/solar-potential"
                        state={{
                          latitude: row.latitude,
                          longitude: row.longitude,
                          address: row.formattedAddress,
                        }}
                        className="inline-flex items-center gap-1 text-xs font-semibold text-[#172033] bg-white hover:bg-slate-50 border border-slate-200 px-2.5 py-1.5 rounded-lg"
                      >
                        <ExternalLink size={13} />
                        <span>Open</span>
                      </Link>

                      <button
                        type="button"
                        onClick={() => handleDeleteSolarReport(row.id)}
                        disabled={deletingId === `solar-${row.id}`}
                        className="ml-auto text-slate-400 hover:text-rose-600 p-1.5 rounded-lg hover:bg-rose-50 disabled:opacity-50 cursor-pointer"
                        title="Delete solar assessment"
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <Table columns={solarColumns} data={filteredSolar} />
          )}
        </Card>
      )}

      {/* Auto Email Delivery History Section */}
      {showEmailSection && (
        <Card className="p-0 overflow-hidden border-slate-200/90">
          <CardHeader
            title="Automated Email Delivery Logs"
            className="mb-0 p-6"
            action={
              <div className="flex items-center gap-1.5 text-xs font-semibold text-[#172033] bg-[#F5F7FB] px-3 py-1.5 rounded-lg border border-slate-200 tabular-nums">
                <Mail size={14} className="text-[#F5A623]" />
                <span>{filteredEmails.length} Logged Deliveries</span>
              </div>
            }
          />
          {isLoading ? (
            <div className="px-6 pb-6 text-sm text-[#64748B]">Loading email logs&hellip;</div>
          ) : filteredEmails.length ? (
            <Table columns={emailColumns} data={filteredEmails} />
          ) : (
            <div className="p-8 text-center text-sm text-[#64748B]">
              <Mail size={24} className="mx-auto mb-2 text-slate-300" />
              <p className="font-medium text-[#172033]">No automated email dispatches recorded yet.</p>
              <p className="text-xs text-[#64748B] mt-1">
                Enable &quot;Auto-Email Reports&quot; in Settings to automatically receive PDF proposals via email.
              </p>
            </div>
          )}
        </Card>
      )}

      {/* Document Preview Modal (A4 Sheet Style using Real Report & Analysis Data) */}
      {previewDoc && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#0B1424]/75 p-4 backdrop-blur-sm">
          <div className="relative w-full max-w-2xl rounded-2xl bg-[#F5F7FB] shadow-2xl border border-slate-700/50 overflow-hidden max-h-[90vh] flex flex-col">
            <div className="flex items-center justify-between bg-[#0B1424] text-white px-5 py-4 shrink-0">
              <div className="flex items-center gap-2.5 min-w-0">
                <FileText size={18} className="text-[#FFC857] shrink-0" />
                <div className="min-w-0">
                  <h3 className="text-sm font-bold truncate">
                    {previewDoc.kind === 'report'
                      ? previewDoc.item.reportName
                      : previewDoc.item.formattedAddress || 'Google Solar Technical Assessment'}
                  </h3>
                  <p className="text-[11px] text-slate-400">
                    Document Preview &bull;{' '}
                    {previewDoc.kind === 'report'
                      ? `Analysis #${previewDoc.item.analysisId}`
                      : `Score ${Math.round(previewDoc.item.solarScore || 0)} (${previewDoc.item.solarQuality || 'ASSESSED'})`}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setPreviewDoc(null)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white cursor-pointer"
              >
                <X size={18} />
              </button>
            </div>

            {/* Simulated Printable A4 Paper Sheet */}
            <div className="p-4 sm:p-6 overflow-y-auto flex-1">
              <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-5 sm:p-7 space-y-5 text-[#172033]">
                <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-200 pb-4">
                  <div>
                    <span className="text-[10px] font-bold uppercase tracking-widest text-[#F5A623]">
                      SolarScope Engineering Document
                    </span>
                    <h4 className="font-display text-lg font-bold text-[#0B1424] mt-0.5">
                      {previewDoc.kind === 'report'
                        ? previewDoc.item.reportName
                        : 'Google Solar Technical Potential Report'}
                    </h4>
                  </div>
                  <span className="px-2.5 py-1 rounded-md text-[11px] font-bold bg-[#0B1424] text-[#FFC857]">
                    {previewDoc.kind === 'report' ? previewDoc.item.reportType || 'PDF' : 'SOLAR PDF'}
                  </span>
                </div>

                {previewDoc.loading ? (
                  <div className="py-12 flex flex-col items-center gap-2 text-[#64748B]">
                    <RefreshCw size={22} className="animate-spin text-[#F5A623]" />
                    <span className="text-xs">Loading linked engineering figures&hellip;</span>
                  </div>
                ) : previewDoc.error ? (
                  <div className="rounded-xl bg-amber-50 border border-amber-200 p-4 text-xs text-amber-900">
                    <p className="font-semibold">{previewDoc.error}</p>
                    <p className="text-[11px] mt-1">
                      Report metadata is preserved; click Download PDF below to generate from backend analysis records.
                    </p>
                  </div>
                ) : previewDoc.kind === 'report' && previewDoc.analysis ? (
                  <div className="space-y-4">
                    <div className="flex items-center gap-2 text-xs text-[#64748B]">
                      <MapPin size={14} className="text-[#F5A623]" />
                      <span className="font-semibold text-[#172033]">{previewDoc.analysis.locationName || 'Rooftop Site'}</span>
                      {previewDoc.analysis.latitude != null && (
                        <span className="font-mono text-[11px]">
                          ({Number(previewDoc.analysis.latitude).toFixed(4)}, {Number(previewDoc.analysis.longitude).toFixed(4)})
                        </span>
                      )}
                    </div>

                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 text-xs">
                      <div className="rounded-lg bg-[#F5F7FB] p-3 border border-slate-200/70">
                        <span className="text-[10px] uppercase font-semibold text-[#64748B]">Roof Area</span>
                        <p className="font-bold text-sm mt-0.5 tabular-nums">
                          {new Intl.NumberFormat('en-IN').format(previewDoc.analysis.roofArea || 0)} m²
                        </p>
                      </div>
                      <div className="rounded-lg bg-[#F5F7FB] p-3 border border-slate-200/70">
                        <span className="text-[10px] uppercase font-semibold text-[#64748B]">System Size</span>
                        <p className="font-bold text-sm mt-0.5 tabular-nums">
                          {previewDoc.analysis.systemSize || 0} kWp ({previewDoc.analysis.estimatedPanels || 0} mods)
                        </p>
                      </div>
                      <div className="rounded-lg bg-emerald-50/70 p-3 border border-emerald-200/70">
                        <span className="text-[10px] uppercase font-semibold text-emerald-700">Projected ROI</span>
                        <p className="font-bold text-sm text-[#10B981] mt-0.5 tabular-nums">
                          {previewDoc.analysis.roi || 0}%
                        </p>
                      </div>
                      <div className="rounded-lg bg-[#F5F7FB] p-3 border border-slate-200/70">
                        <span className="text-[10px] uppercase font-semibold text-[#64748B]">Monthly Yield</span>
                        <p className="font-bold text-sm mt-0.5 tabular-nums">
                          {new Intl.NumberFormat('en-IN').format(previewDoc.analysis.monthlyGeneration || 0)} kWh/mo
                        </p>
                      </div>
                      <div className="rounded-lg bg-[#F5F7FB] p-3 border border-slate-200/70">
                        <span className="text-[10px] uppercase font-semibold text-[#64748B]">Install Cost</span>
                        <p className="font-bold text-sm mt-0.5 tabular-nums">
                          ₹{new Intl.NumberFormat('en-IN').format(previewDoc.analysis.installationCost || 0)}
                        </p>
                      </div>
                      <div className="rounded-lg bg-[#F5F7FB] p-3 border border-slate-200/70">
                        <span className="text-[10px] uppercase font-semibold text-[#64748B]">CO₂ Offset</span>
                        <p className="font-bold text-sm mt-0.5 tabular-nums">
                          {new Intl.NumberFormat('en-IN').format(previewDoc.analysis.co2Reduction || 0)} kg/yr
                        </p>
                      </div>
                    </div>
                  </div>
                ) : (
                  <div className="space-y-4">
                    <div className="flex items-center gap-2 text-xs text-[#64748B]">
                      <MapPin size={14} className="text-[#F5A623]" />
                      <span className="font-semibold text-[#172033]">{previewDoc.item.formattedAddress || 'Rooftop Site'}</span>
                    </div>
                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 text-xs">
                      <div className="rounded-lg bg-[#F5F7FB] p-3 border border-slate-200/70">
                        <span className="text-[10px] uppercase font-semibold text-[#64748B]">Solar Score</span>
                        <p className="font-bold text-sm mt-0.5 tabular-nums">{Math.round(previewDoc.item.solarScore || 0)} / 100</p>
                      </div>
                      <div className="rounded-lg bg-[#F5F7FB] p-3 border border-slate-200/70">
                        <span className="text-[10px] uppercase font-semibold text-[#64748B]">Max Panels</span>
                        <p className="font-bold text-sm mt-0.5 tabular-nums">{previewDoc.item.maxArrayPanelsCount || 0} mods</p>
                      </div>
                      <div className="rounded-lg bg-[#F5F7FB] p-3 border border-slate-200/70">
                        <span className="text-[10px] uppercase font-semibold text-[#64748B]">Yearly Energy DC</span>
                        <p className="font-bold text-sm text-[#F5A623] mt-0.5 tabular-nums">
                          {new Intl.NumberFormat('en-IN').format(Math.round(previewDoc.item.yearlyEnergyDcKwh || 0))} kWh/yr
                        </p>
                      </div>
                    </div>
                  </div>
                )}

                <div className="pt-3 border-t border-slate-100 flex items-center justify-between text-[11px] text-[#64748B]">
                  <span>Generated: {formatDate(previewDoc.item.generatedAt || previewDoc.item.createdAt)}</span>
                  <span className="font-mono">SolarScope Automated PDF Engine</span>
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-end gap-2.5 px-5 py-4 bg-white border-t border-slate-200 shrink-0">
              {previewDoc.kind === 'report' ? (
                <>
                  <button
                    type="button"
                    onClick={() => handleResendEmail(previewDoc.item)}
                    disabled={resendingId === previewDoc.item.id}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-amber-200 bg-amber-50 px-4 py-2 text-xs font-semibold text-amber-800 hover:bg-amber-100 cursor-pointer disabled:opacity-50"
                  >
                    <Mail size={14} />
                    <span>{resendingId === previewDoc.item.id ? 'Sending...' : 'Re-send Email'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDownloadReport(previewDoc.item)}
                    disabled={downloadingId === previewDoc.item.id}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-[#F5A623] to-[#FFC857] hover:brightness-105 px-4 py-2 text-xs font-bold text-[#0B1424] shadow-sm cursor-pointer disabled:opacity-50"
                  >
                    <FileDown size={14} />
                    <span>{downloadingId === previewDoc.item.id ? 'Downloading...' : 'Download PDF'}</span>
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  onClick={() => handleDownloadSolarReport(previewDoc.item)}
                  disabled={downloadingId === `solar-${previewDoc.item.id}`}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-[#F5A623] to-[#FFC857] hover:brightness-105 px-4 py-2 text-xs font-bold text-[#0B1424] shadow-sm cursor-pointer disabled:opacity-50"
                >
                  <FileDown size={14} />
                  <span>Download Solar PDF</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => setPreviewDoc(null)}
                className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold text-[#64748B] hover:bg-slate-50 cursor-pointer"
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

export default Reports;
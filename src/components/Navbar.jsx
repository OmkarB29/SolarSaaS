import React, { useState, useRef, useEffect, useMemo } from 'react';
import {
  Bell,
  Globe,
  LogOut,
  Search,
  Check,
  Menu,
  ChevronDown,
  LayoutDashboard,
  Map as MapIcon,
  BarChart3,
  Sun,
  Cpu,
  Box,
  Layers,
  FileCheck,
  FileText,
  Settings,
  ShieldCheck,
  Mail,
  ArrowUpRight,
  X,
  CheckCircle2,
  AlertTriangle,
  Clock,
} from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../context/useAuth';
import { useLanguage } from '../context/LanguageContext';
import { getLatestAnalysis } from '../services/reportService';
import { analysisApiService } from '../services/analysisApiService';
import { reportApiService } from '../services/reportApiService';
import { userSettingsService } from '../services/userSettingsService';

const SEEN_NOTIFICATIONS_KEY = 'solarscope.notifications.seenAt';

const getInitials = (name) => {
  if (!name) return 'SS';
  const parts = String(name).trim().split(/\s+/);
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
};

const formatRelativeTime = (value) => {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  });
};

const Navbar = ({ onOpenMobileMenu }) => {
  const { user, logout } = useAuth();
  const { language, changeLanguage, supportedLanguages, currentLanguage, t } = useLanguage();
  const navigate = useNavigate();
  const isAdmin = user?.role === 'ROLE_ADMIN';

  const [langMenuOpen, setLangMenuOpen] = useState(false);
  const [notifMenuOpen, setNotifMenuOpen] = useState(false);
  const [profileMenuOpen, setProfileMenuOpen] = useState(false);

  // Search state
  const [searchQuery, setSearchQuery] = useState('');
  const [searchOpen, setSearchOpen] = useState(false);
  const [selectedIndex, setSelectedIndex] = useState(0);
  const [workspaceRecords, setWorkspaceRecords] = useState({ analyses: [], reports: [] });
  const [recordsLoaded, setRecordsLoaded] = useState(false);

  // Real notifications state (from latestAnalysis + email delivery history)
  const [emailActivity, setEmailActivity] = useState([]);
  const [notifLoading, setNotifLoading] = useState(false);
  const [notifLoadedOnce, setNotifLoadedOnce] = useState(false);
  const [seenAt, setSeenAt] = useState(() => {
    try {
      return Number(localStorage.getItem(SEEN_NOTIFICATIONS_KEY) || 0);
    } catch {
      return 0;
    }
  });

  const searchRef = useRef(null);
  const searchInputRef = useRef(null);
  const langMenuRef = useRef(null);
  const notifMenuRef = useRef(null);
  const profileMenuRef = useRef(null);

  const handleLogout = () => {
    setProfileMenuOpen(false);
    logout();
    navigate('/login', { replace: true });
  };

  // Close menus on outside click or Escape
  useEffect(() => {
    const handleClickOutside = (event) => {
      if (langMenuRef.current && !langMenuRef.current.contains(event.target)) {
        setLangMenuOpen(false);
      }
      if (notifMenuRef.current && !notifMenuRef.current.contains(event.target)) {
        setNotifMenuOpen(false);
      }
      if (profileMenuRef.current && !profileMenuRef.current.contains(event.target)) {
        setProfileMenuOpen(false);
      }
      if (searchRef.current && !searchRef.current.contains(event.target)) {
        setSearchOpen(false);
      }
    };

    const handleKeyDown = (event) => {
      if (event.key === 'Escape') {
        setLangMenuOpen(false);
        setNotifMenuOpen(false);
        setProfileMenuOpen(false);
        setSearchOpen(false);
        searchInputRef.current?.blur();
      }
      if (
        (event.key === '/' || ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k')) &&
        document.activeElement?.tagName !== 'INPUT' &&
        document.activeElement?.tagName !== 'TEXTAREA'
      ) {
        event.preventDefault();
        searchInputRef.current?.focus();
        setSearchOpen(true);
      }
    };

    document.addEventListener('mousedown', handleClickOutside);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, []);

  // Load real workspace items lazily when user activates search
  const ensureWorkspaceSearchData = () => {
    if (recordsLoaded) return;
    setRecordsLoaded(true);
    Promise.all([
      analysisApiService.getAnalyses().catch(() => []),
      reportApiService.getReports().catch(() => []),
    ]).then(([analyses, reports]) => {
      setWorkspaceRecords({
        analyses: Array.isArray(analyses) ? analyses.slice(0, 8) : [],
        reports: Array.isArray(reports) ? reports.slice(0, 8) : [],
      });
    });
  };

  // Load real email delivery activity when notifications open (or background check on mount)
  const loadNotificationActivity = () => {
    setNotifLoading(true);
    userSettingsService
      .getEmailHistory()
      .then((data) => {
        if (Array.isArray(data)) {
          setEmailActivity(data.slice(0, 6));
        }
      })
      .catch(() => {})
      .finally(() => {
        setNotifLoading(false);
        setNotifLoadedOnce(true);
      });
  };

  useEffect(() => {
    let active = true;
    userSettingsService
      .getEmailHistory()
      .then((data) => {
        if (active && Array.isArray(data)) {
          setEmailActivity(data.slice(0, 6));
          setNotifLoadedOnce(true);
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  const routeItems = useMemo(() => {
    const base = [
      { id: 'route-dashboard', title: t('dashboard'), subtitle: 'Overview, KPIs & 10-day forecast', to: '/dashboard', icon: LayoutDashboard, category: 'Page' },
      { id: 'route-map', title: t('mapSelection'), subtitle: 'Satellite rooftop selection & drawing', to: '/map', icon: MapIcon, category: 'Page' },
      { id: 'route-analysis', title: t('analysis'), subtitle: 'Financial ROI & 20-year cashflow', to: '/analysis', icon: BarChart3, category: 'Page' },
      { id: 'route-potential', title: t('solarPotential'), subtitle: 'PVGIS irradiation & weather assessment', to: '/solar-potential', icon: Sun, category: 'Page' },
      { id: 'route-optimizer', title: t('panelOptimizer'), subtitle: 'Layout generation & density metrics', to: '/panel-optimizer', icon: Cpu, category: 'Page' },
      { id: 'route-3d', title: t('model3D'), subtitle: 'Interactive 3D rooftop digital twin', to: '/model-3d', icon: Box, category: 'Page' },
      { id: 'route-history', title: t('history'), subtitle: 'Saved rooftop analyses', to: '/my-analyses', icon: Layers, category: 'Page' },
      { id: 'route-proposals', title: t('myProposals'), subtitle: 'Commercial proposals & lifecycle', to: '/my-proposals', icon: FileCheck, category: 'Page' },
      { id: 'route-reports', title: t('reports'), subtitle: 'Feasibility PDFs & email history', to: '/reports', icon: FileText, category: 'Page' },
      { id: 'route-settings', title: t('settings'), subtitle: 'Profile, language & preferences', to: '/settings', icon: Settings, category: 'Page' },
    ];

    if (isAdmin) {
      base.push(
        { id: 'route-admin', title: t('adminDashboard'), subtitle: 'Platform metrics & oversight', to: '/admin', icon: ShieldCheck, category: 'Admin' },
        { id: 'route-admin-users', title: t('adminUsers'), subtitle: 'User directory & roles', to: '/admin/users', icon: ShieldCheck, category: 'Admin' },
        { id: 'route-admin-analyses', title: t('adminAnalyses'), subtitle: 'All saved analyses', to: '/admin/analyses', icon: BarChart3, category: 'Admin' },
        { id: 'route-admin-reports', title: t('adminReports'), subtitle: 'All generated reports', to: '/admin/reports', icon: FileText, category: 'Admin' },
        { id: 'route-admin-analytics', title: t('adminAnalytics'), subtitle: 'Email & ROI analytics', to: '/admin/analytics', icon: BarChart3, category: 'Admin' }
      );
    }

    return base;
  }, [isAdmin, t]);

  const searchResults = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const latest = getLatestAnalysis();
    const recordItems = [];

    if (latest?.location || latest?.locationName) {
      const loc = latest.location || latest.locationName;
      recordItems.push({
        id: 'local-latest-analysis',
        title: loc,
        subtitle: `Latest Rooftop Snapshot • ${latest.monthlyGeneration || '--'} kWh/mo`,
        to: '/analysis',
        icon: Sun,
        category: 'Active Site',
      });
    }

    workspaceRecords.analyses.forEach((a) => {
      const loc = a.locationName || a.location || a.address || `Analysis #${a.id}`;
      recordItems.push({
        id: `analysis-${a.id}`,
        title: loc,
        subtitle: `Saved Analysis${a.roofArea ? ` • ${Math.round(a.roofArea)} m²` : ''}`,
        to: '/my-analyses',
        icon: Layers,
        category: 'Analysis',
      });
    });

    workspaceRecords.reports.forEach((r) => {
      const name = r.reportName || r.title || r.locationName || `Report #${r.id}`;
      recordItems.push({
        id: `report-${r.id}`,
        title: name,
        subtitle: `Feasibility Report${r.createdAt ? ` • ${formatRelativeTime(r.createdAt)}` : ''}`,
        to: '/reports',
        icon: FileText,
        category: 'Report',
      });
    });

    const allItems = [...recordItems, ...routeItems];
    if (!q) {
      return allItems.slice(0, 7);
    }

    return allItems
      .filter(
        (item) =>
          item.title.toLowerCase().includes(q) ||
          item.subtitle.toLowerCase().includes(q) ||
          item.category.toLowerCase().includes(q)
      )
      .slice(0, 8);
  }, [routeItems, searchQuery, workspaceRecords]);

  const handleSelectSearchItem = (item) => {
    if (!item) return;
    setSearchOpen(false);
    setSearchQuery('');
    navigate(item.to);
  };

  const handleSearchKeyDown = (event) => {
    if (!searchOpen && (event.key === 'ArrowDown' || event.key === 'Enter')) {
      setSearchOpen(true);
      return;
    }
    if (!searchResults.length) return;
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      setSelectedIndex((prev) => (prev + 1) % searchResults.length);
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      setSelectedIndex((prev) => (prev - 1 + searchResults.length) % searchResults.length);
    } else if (event.key === 'Enter') {
      event.preventDefault();
      handleSelectSearchItem(searchResults[selectedIndex] || searchResults[0]);
    }
  };

  // Real notifications derived from email history + latest analysis
  const notifications = useMemo(() => {
    const list = [];
    const latest = getLatestAnalysis();
    if (latest) {
      const ts = latest.timestamp || latest.updatedAt || latest.createdAt || 0;
      list.push({
        id: 'latest-analysis',
        title: latest.location || latest.locationName || 'Active Rooftop Analysis Ready',
        detail: `${latest.monthlyGeneration ? `${latest.monthlyGeneration} kWh/mo` : 'Rooftop data'} • Ready for PDF report`,
        time: ts ? formatRelativeTime(ts) : 'Active workspace',
        ts: ts ? new Date(ts).getTime() : 0,
        status: 'READY',
        to: '/analysis',
      });
    }

    emailActivity.forEach((item, idx) => {
      const sentMs = item.sentAt ? new Date(item.sentAt).getTime() : 0;
      list.push({
        id: `email-${item.id || idx}`,
        title: item.subject || 'SolarScope Feasibility Report',
        detail: `${item.recipientEmail || user?.email || 'Inbox'} • ${item.status || 'SENT'}`,
        time: formatRelativeTime(item.sentAt) || 'Recent',
        ts: sentMs,
        status: item.status || 'SENT',
        to: '/reports',
      });
    });

    return list;
  }, [emailActivity, user?.email]);

  const hasUnreadNotifications = useMemo(
    () => notifications.some((n) => n.ts > seenAt || (n.status === 'FAILED' && seenAt === 0)),
    [notifications, seenAt]
  );

  const handleToggleNotifications = () => {
    const nextOpen = !notifMenuOpen;
    setNotifMenuOpen(nextOpen);
    setLangMenuOpen(false);
    setProfileMenuOpen(false);
    setSearchOpen(false);
    if (nextOpen && !notifLoadedOnce) {
      loadNotificationActivity();
    }
  };

  const handleMarkNotificationsSeen = () => {
    const now = Date.now();
    setSeenAt(now);
    try {
      localStorage.setItem(SEEN_NOTIFICATIONS_KEY, String(now));
    } catch {
      // Ignore storage errors
    }
  };

  const displayName = user?.fullName || (user?.email ? user.email.split('@')[0] : 'SolarScope User');
  const displayEmail = user?.email || '';
  const displayRole = isAdmin ? t('roleAdmin') : t('roleUser');
  const initials = getInitials(displayName);
  const avatarGradient = user?.avatarColor || 'from-[#F5A623] to-[#FFC857]';
  const isGoldAvatar = !user?.avatarColor || user.avatarColor.includes('amber');

  return (
    <header className="sticky top-0 z-20 flex h-[76px] w-full items-center justify-between gap-2 border-b border-slate-200/80 bg-white/85 px-3 shadow-[0_4px_24px_-14px_rgba(11,20,36,0.08)] backdrop-blur-xl sm:gap-3 sm:px-6 md:px-8">
      {/* Left: Mobile Sidebar Trigger + Search */}
      <div className="flex min-w-0 flex-1 items-center gap-2 sm:gap-3">
        {onOpenMobileMenu && (
          <button
            type="button"
            onClick={onOpenMobileMenu}
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-slate-200/80 bg-[#F5F7FB] text-[#172033] transition-colors hover:border-[#F5A623]/60 hover:bg-white sm:h-10 sm:w-10 md:hidden"
            aria-label="Open navigation menu"
          >
            <Menu className="h-5 w-5" />
          </button>
        )}

        <div className="relative min-w-0 max-w-xl flex-1" ref={searchRef}>
          <div className="group relative flex items-center">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#64748B] transition-colors group-focus-within:text-[#F5A623] sm:left-3.5 sm:h-[17px] sm:w-[17px]" />
            <input
              ref={searchInputRef}
              type="text"
              value={searchQuery}
              onFocus={() => {
                setSearchOpen(true);
                ensureWorkspaceSearchData();
              }}
              onChange={(e) => {
                setSearchQuery(e.target.value);
                setSelectedIndex(0);
                setSearchOpen(true);
              }}
              onKeyDown={handleSearchKeyDown}
              placeholder={t('searchPlaceholder')}
              aria-label={t('searchPlaceholder')}
              aria-expanded={searchOpen}
              className="w-full min-w-0 rounded-full border border-slate-200/80 bg-[#F5F7FB] py-2 pl-9 pr-8 text-xs text-[#172033] transition-all placeholder:text-[#64748B] focus:border-[#F5A623] focus:bg-white focus:outline-none focus:ring-4 focus:ring-[#F5A623]/15 sm:py-2.5 sm:pl-10 sm:pr-14 sm:text-sm"
            />
            {searchQuery ? (
              <button
                type="button"
                onClick={() => {
                  setSearchQuery('');
                  setSelectedIndex(0);
                  searchInputRef.current?.focus();
                }}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-full p-1 text-slate-400 transition-colors hover:bg-slate-200/60 hover:text-slate-700"
                aria-label={t('clear')}
              >
                <X className="h-3.5 w-3.5" />
              </button>
            ) : (
              <kbd className="pointer-events-none absolute right-3 top-1/2 hidden -translate-y-1/2 rounded-md border border-slate-200 bg-white px-1.5 py-0.5 font-mono text-[10px] font-semibold text-slate-400 sm:inline-block">
                /
              </kbd>
            )}
          </div>

          {searchOpen && (
            <div className="animate-popover-in fixed left-3 right-3 top-[78px] z-50 overflow-hidden rounded-2xl border border-slate-200/90 bg-white shadow-[0_20px_50px_-15px_rgba(11,20,36,0.22)] sm:absolute sm:inset-x-auto sm:left-0 sm:top-full sm:mt-2 sm:w-[max(100%,360px)] sm:max-w-[calc(100vw-3rem)]">
              <div className="flex items-center justify-between border-b border-slate-100 bg-[#F5F7FB]/80 px-4 py-2 text-[11px] font-bold uppercase tracking-wider text-[#64748B]">
                <span>Quick Navigation & Workspace</span>
                <span>{searchResults.length} matches</span>
              </div>
              {searchResults.length > 0 ? (
                <ul className="max-h-80 divide-y divide-slate-100/80 overflow-y-auto py-1">
                  {searchResults.map((item, idx) => {
                    const ItemIcon = item.icon;
                    const isActive = idx === selectedIndex;
                    return (
                      <li key={item.id}>
                        <button
                          type="button"
                          onMouseEnter={() => setSelectedIndex(idx)}
                          onClick={() => handleSelectSearchItem(item)}
                          className={`flex w-full items-center justify-between gap-3 px-4 py-2.5 text-left transition-colors ${
                            isActive ? 'bg-amber-50/75' : 'hover:bg-slate-50'
                          }`}
                        >
                          <div className="flex min-w-0 items-center gap-3">
                            <span
                              className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${
                                isActive
                                  ? 'bg-[#F5A623]/15 text-[#F5A623]'
                                  : 'bg-slate-100 text-[#64748B]'
                              }`}
                            >
                              <ItemIcon className="h-4 w-4" />
                            </span>
                            <div className="min-w-0">
                              <div className="truncate text-sm font-semibold text-[#172033]">
                                {item.title}
                              </div>
                              <div className="truncate text-xs text-[#64748B]">{item.subtitle}</div>
                            </div>
                          </div>
                          <div className="flex shrink-0 items-center gap-1.5">
                            <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-[#64748B]">
                              {item.category}
                            </span>
                            <ArrowUpRight className="h-3.5 w-3.5 text-slate-400" />
                          </div>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              ) : (
                <div className="px-4 py-6 text-center text-sm text-[#64748B]">
                  No pages or workspace records match &ldquo;{searchQuery}&rdquo;.
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Right: Language, Notifications, Profile & Role, Logout */}
      <div className="flex shrink-0 items-center gap-1.5 sm:gap-2.5">
        {/* Multilingual Selector */}
        <div className="relative" ref={langMenuRef}>
          <button
            type="button"
            onClick={() => {
              setLangMenuOpen((prev) => !prev);
              setNotifMenuOpen(false);
              setProfileMenuOpen(false);
            }}
            aria-expanded={langMenuOpen}
            aria-haspopup="menu"
            className="flex items-center gap-1.5 rounded-full border border-slate-200/80 bg-[#F5F7FB] px-2.5 py-1.5 text-xs font-semibold text-[#172033] shadow-sm transition-all hover:border-[#F5A623]/60 hover:bg-white sm:px-3"
            title={t('language')}
          >
            <Globe className="h-4 w-4 shrink-0 text-[#F5A623]" />
            <span className="hidden sm:inline">{currentLanguage.native}</span>
            <span className="text-[10px] font-bold uppercase text-[#64748B]">
              {currentLanguage.code}
            </span>
            <ChevronDown
              className={`hidden h-3.5 w-3.5 text-slate-400 transition-transform duration-200 sm:block ${
                langMenuOpen ? 'rotate-180' : ''
              }`}
            />
          </button>

          {langMenuOpen && (
            <div
              role="menu"
              className="animate-popover-in absolute right-0 z-50 mt-2 w-52 overflow-hidden rounded-2xl border border-slate-200/90 bg-white py-1.5 shadow-[0_20px_50px_-15px_rgba(11,20,36,0.22)]"
            >
              <div className="border-b border-slate-100 px-3.5 py-2 text-[11px] font-bold uppercase tracking-wider text-[#64748B]">
                {t('preferredLanguage')}
              </div>
              {supportedLanguages.map((lang) => {
                const isSelected = lang.code === language;
                return (
                  <button
                    key={lang.code}
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      changeLanguage(lang.code);
                      setLangMenuOpen(false);
                    }}
                    className={`flex w-full items-center justify-between px-3.5 py-2.5 text-left text-xs transition-colors ${
                      isSelected
                        ? 'bg-amber-50/90 font-bold text-amber-800'
                        : 'font-medium text-[#172033] hover:bg-[#F5F7FB]'
                    }`}
                  >
                    <div className="flex items-center gap-2.5">
                      <span className="text-sm">{lang.flag}</span>
                      <span>{lang.native}</span>
                      <span className="text-[11px] text-[#64748B]">({lang.name})</span>
                    </div>
                    {isSelected && <Check className="h-3.5 w-3.5 text-[#F5A623]" />}
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Notifications Popover */}
        <div className="relative" ref={notifMenuRef}>
          <button
            type="button"
            onClick={handleToggleNotifications}
            aria-expanded={notifMenuOpen}
            aria-haspopup="menu"
            className={`relative flex h-9 w-9 items-center justify-center rounded-full border transition-all ${
              notifMenuOpen
                ? 'border-[#F5A623]/60 bg-amber-50/70 text-[#F5A623]'
                : 'border-transparent text-[#64748B] hover:border-slate-200 hover:bg-[#F5F7FB] hover:text-[#172033]'
            }`}
            aria-label="Notifications"
            title="Notifications"
          >
            <Bell className="h-[18px] w-[18px]" />
            {hasUnreadNotifications && (
              <span className="absolute right-1.5 top-1.5 h-2 w-2 rounded-full border border-white bg-[#10B981] shadow-[0_0_6px_#10B981]" />
            )}
          </button>

          {notifMenuOpen && (
            <div
              role="menu"
              className="animate-popover-in fixed left-3 right-3 top-[78px] z-50 overflow-hidden rounded-2xl border border-slate-200/90 bg-white shadow-[0_20px_50px_-15px_rgba(11,20,36,0.22)] sm:absolute sm:left-auto sm:right-0 sm:top-full sm:mt-2 sm:w-96 sm:max-w-[calc(100vw-2rem)]"
            >
              <div className="flex items-center justify-between border-b border-slate-100 bg-[#0B1424] px-4 py-3 text-white">
                <div className="flex items-center gap-2">
                  <Bell className="h-4 w-4 text-[#FFC857]" />
                  <span className="font-display text-xs font-bold uppercase tracking-wider">
                    Workspace Activity
                  </span>
                </div>
                {notifications.length > 0 && (
                  <button
                    type="button"
                    onClick={handleMarkNotificationsSeen}
                    className="text-[11px] font-semibold text-[#FFC857] transition-colors hover:text-white"
                  >
                    Mark viewed
                  </button>
                )}
              </div>

              {notifLoading ? (
                <div className="flex items-center justify-center gap-2 px-4 py-8 text-xs text-[#64748B]">
                  <span className="h-4 w-4 animate-spin rounded-full border-2 border-[#F5A623] border-t-transparent" />
                  <span>Loading recent activity...</span>
                </div>
              ) : notifications.length > 0 ? (
                <ul className="max-h-80 divide-y divide-slate-100 overflow-y-auto">
                  {notifications.map((item) => (
                    <li key={item.id}>
                      <button
                        type="button"
                        onClick={() => {
                          setNotifMenuOpen(false);
                          handleMarkNotificationsSeen();
                          navigate(item.to);
                        }}
                        className="flex w-full items-start gap-3 px-4 py-3 text-left transition-colors hover:bg-[#F5F7FB]"
                      >
                        <span
                          className={`mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-xl ${
                            item.status === 'FAILED'
                              ? 'bg-rose-50 text-rose-500'
                              : item.status === 'PENDING'
                              ? 'bg-amber-50 text-[#F5A623]'
                              : 'bg-emerald-50 text-[#10B981]'
                          }`}
                        >
                          {item.status === 'FAILED' ? (
                            <AlertTriangle className="h-4 w-4" />
                          ) : item.status === 'PENDING' ? (
                            <Clock className="h-4 w-4" />
                          ) : item.status === 'READY' ? (
                            <Sun className="h-4 w-4" />
                          ) : (
                            <CheckCircle2 className="h-4 w-4" />
                          )}
                        </span>
                        <div className="min-w-0 flex-1">
                          <div className="truncate text-xs font-semibold text-[#172033]">
                            {item.title}
                          </div>
                          <div className="mt-0.5 truncate text-[11px] text-[#64748B]">
                            {item.detail}
                          </div>
                          <div className="mt-1 text-[10px] font-medium text-slate-400">
                            {item.time}
                          </div>
                        </div>
                      </button>
                    </li>
                  ))}
                </ul>
              ) : (
                <div className="px-5 py-8 text-center">
                  <Mail className="mx-auto mb-2 h-6 w-6 text-slate-300" />
                  <p className="text-xs font-semibold text-[#172033]">No recent dispatch alerts</p>
                  <p className="mt-1 text-[11px] text-[#64748B]">
                    Run an analysis or generate a report to see live activity here.
                  </p>
                </div>
              )}

              <div className="border-t border-slate-100 bg-[#F5F7FB] px-4 py-2 text-right">
                <button
                  type="button"
                  onClick={() => {
                    setNotifMenuOpen(false);
                    navigate('/reports');
                  }}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-[#0B1424] transition-colors hover:text-[#F5A623]"
                >
                  <span>View Reports & Email Log</span>
                  <ArrowUpRight className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          )}
        </div>

        {/* User Profile & Role Dropdown + Direct Logout */}
        <div className="flex items-center gap-1.5 border-l border-slate-200/80 pl-2 sm:gap-2.5 sm:pl-3.5">
          <div className="relative" ref={profileMenuRef}>
            <button
              type="button"
              onClick={() => {
                setProfileMenuOpen((prev) => !prev);
                setLangMenuOpen(false);
                setNotifMenuOpen(false);
              }}
              aria-expanded={profileMenuOpen}
              aria-haspopup="menu"
              className="group flex items-center gap-2 rounded-full py-1 pl-0.5 pr-1 transition-colors hover:bg-[#F5F7FB] sm:gap-2.5 sm:pl-1 sm:pr-2"
            >
              <div className="hidden text-right lg:block">
                <div className="max-w-[140px] truncate text-sm font-semibold text-[#172033] transition-colors group-hover:text-[#0B1424]">
                  {displayName}
                </div>
                <div className="flex items-center justify-end gap-1 text-[11px] font-medium text-[#64748B]">
                  <span
                    className={`h-1.5 w-1.5 rounded-full ${
                      isAdmin ? 'bg-purple-500' : 'bg-[#10B981]'
                    }`}
                  />
                  <span>{displayRole}</span>
                </div>
              </div>
              <div
                className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-gradient-to-tr ${avatarGradient} font-display text-xs font-extrabold ${
                  isGoldAvatar ? 'text-[#0B1424]' : 'text-white'
                } shadow-sm ring-2 ring-white transition-transform duration-200 group-hover:scale-105`}
              >
                {initials}
              </div>
              <ChevronDown
                className={`hidden h-3.5 w-3.5 text-slate-400 transition-transform duration-200 sm:block ${
                  profileMenuOpen ? 'rotate-180' : ''
                }`}
              />
            </button>

            {profileMenuOpen && (
              <div
                role="menu"
                className="animate-popover-in absolute right-0 z-50 mt-2 w-64 overflow-hidden rounded-2xl border border-slate-200/90 bg-white shadow-[0_20px_50px_-15px_rgba(11,20,36,0.22)]"
              >
                <div className="border-b border-slate-100 bg-[#0B1424] px-4 py-3.5 text-white">
                  <div className="truncate font-display text-sm font-bold">{displayName}</div>
                  {displayEmail && (
                    <div className="mt-0.5 truncate text-xs text-slate-300">{displayEmail}</div>
                  )}
                  <div className="mt-2 inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-white/10 px-2.5 py-0.5 text-[11px] font-semibold text-[#FFC857]">
                    <span className="h-1.5 w-1.5 rounded-full bg-[#10B981]" />
                    {displayRole}
                  </div>
                </div>
                <div className="p-1.5">
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setProfileMenuOpen(false);
                      navigate('/settings');
                    }}
                    className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-xs font-semibold text-[#172033] transition-colors hover:bg-[#F5F7FB]"
                  >
                    <Settings className="h-4 w-4 text-[#64748B]" />
                    <span>{t('settings')}</span>
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={handleLogout}
                    className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-xs font-semibold text-rose-600 transition-colors hover:bg-rose-50"
                  >
                    <LogOut className="h-4 w-4" />
                    <span>{t('logout')}</span>
                  </button>
                </div>
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={handleLogout}
            className="flex h-9 w-9 items-center justify-center rounded-full border border-transparent text-slate-400 transition-all hover:border-rose-200 hover:bg-rose-50 hover:text-rose-600"
            aria-label={t('logout')}
            title={t('logout')}
          >
            <LogOut className="h-[18px] w-[18px]" />
          </button>
        </div>
      </div>
    </header>
  );
};

export default Navbar;

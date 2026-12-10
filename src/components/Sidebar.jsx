import React, { useEffect } from 'react';
import { NavLink } from 'react-router-dom';
import {
  LayoutDashboard,
  Map as MapIcon,
  BarChart3,
  FileText,
  Settings,
  Sun,
  ShieldCheck,
  Layers,
  FileCheck,
  Cpu,
  Box,
  PanelLeftClose,
  PanelLeftOpen,
  X,
} from 'lucide-react';
import { useAuth } from '../context/useAuth';
import { useLanguage } from '../context/LanguageContext';

const getInitials = (name) => {
  if (!name) return 'SS';
  const parts = String(name).trim().split(/\s+/);
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
};

const SidebarContent = ({ collapsed = false, onToggleCollapse, onNavigate, isMobile = false, onCloseMobile }) => {
  const { user } = useAuth();
  const { t } = useLanguage();
  const isAdmin = user?.role === 'ROLE_ADMIN';
  const displayName = user?.fullName || (user?.email ? user.email.split('@')[0] : 'SolarScope User');
  const displayEmail = user?.email || '';
  const initials = getInitials(displayName);
  const avatarGradient = user?.avatarColor || 'from-[#F5A623] to-[#FFC857]';
  const isGoldAvatar = !user?.avatarColor || user.avatarColor.includes('amber');
  const isCompact = collapsed && !isMobile;

  const navItems = [
    { to: '/dashboard', icon: LayoutDashboard, label: t('dashboard'), group: 'intelligence' },
    { to: '/map', icon: MapIcon, label: t('mapSelection'), group: 'intelligence' },
    { to: '/analysis', icon: BarChart3, label: t('analysis'), group: 'intelligence' },
    { to: '/solar-potential', icon: Sun, label: t('solarPotential'), group: 'intelligence' },
    { to: '/panel-optimizer', icon: Cpu, label: t('panelOptimizer'), group: 'intelligence' },
    { to: '/model-3d', icon: Box, label: t('model3D'), badge: 'NEW', group: 'intelligence' },

    { to: '/my-analyses', icon: Layers, label: t('history'), group: 'workspace' },
    { to: '/my-proposals', icon: FileCheck, label: t('myProposals'), group: 'workspace' },
    { to: '/reports', icon: FileText, label: t('reports'), group: 'workspace' },
    { to: '/settings', icon: Settings, label: t('settings'), group: 'workspace' },
  ];

  const adminItems = [
    { to: '/admin', icon: ShieldCheck, label: t('adminDashboard') },
    { to: '/admin/users', icon: ShieldCheck, label: t('adminUsers') },
    { to: '/admin/analyses', icon: BarChart3, label: t('adminAnalyses') },
    { to: '/admin/reports', icon: FileText, label: t('adminReports') },
    { to: '/admin/analytics', icon: BarChart3, label: t('adminAnalytics') },
  ];

  const primaryItems = navItems.filter((item) => item.group === 'intelligence');
  const workspaceItems = navItems.filter((item) => item.group === 'workspace');

  const renderNavLink = (item, variant = 'default') => {
    const IconComponent = item.icon;
    const isAdminLink = variant === 'admin';

    return (
      <li key={item.to}>
        <NavLink
          to={item.to}
          onClick={onNavigate}
          title={isCompact ? item.label : undefined}
          aria-label={item.label}
          className={({ isActive }) =>
            `group relative flex items-center rounded-xl py-2 text-[13.5px] transition-all duration-200 ${
              isCompact ? 'justify-center px-2.5' : 'justify-between px-3'
            } ${
              isActive
                ? isAdminLink
                  ? 'border border-purple-400/25 bg-gradient-to-r from-purple-500/20 via-purple-500/10 to-transparent font-semibold text-purple-200 shadow-[inset_0_1px_0_rgba(255,255,255,0.06)]'
                  : 'border border-[#F5A623]/25 bg-gradient-to-r from-[#F5A623]/18 via-[#FFC857]/8 to-transparent font-semibold text-[#FFC857] shadow-[inset_0_1px_0_rgba(255,255,255,0.07)]'
                : 'border border-transparent text-slate-300/90 hover:bg-white/[0.06] hover:text-white'
            }`
          }
        >
          {({ isActive }) => (
            <>
              {isActive && (
                <span
                  className={`absolute bottom-1.5 left-0 top-1.5 w-[3px] rounded-r-full ${
                    isAdminLink
                      ? 'bg-purple-400 shadow-[0_0_10px_rgba(192,132,252,0.8)]'
                      : 'bg-[#F5A623] shadow-[0_0_12px_#F5A623]'
                  }`}
                />
              )}

              <span className={`flex min-w-0 items-center ${isCompact ? 'justify-center' : 'gap-2.5'}`}>
                <span
                  className={`shrink-0 transition-transform duration-200 group-hover:scale-105 ${
                    isActive
                      ? isAdminLink
                        ? 'text-purple-300'
                        : 'text-[#FFC857]'
                      : 'text-slate-400 group-hover:text-white'
                  }`}
                >
                  <IconComponent size={18} strokeWidth={1.9} />
                </span>
                {!isCompact && (
                  <span className="truncate transition-transform duration-200 group-hover:translate-x-0.5">
                    {item.label}
                  </span>
                )}
              </span>

              {!isCompact && item.badge && (
                <span className="ml-2 shrink-0 rounded-full bg-[#10B981]/20 px-1.5 py-0.5 text-[10px] font-bold tracking-wide text-[#10B981] ring-1 ring-[#10B981]/35">
                  {item.badge}
                </span>
              )}
              {isCompact && item.badge && (
                <span
                  className="absolute right-1.5 top-1.5 h-2 w-2 rounded-full bg-[#10B981] ring-2 ring-[#0B1424]"
                  aria-hidden="true"
                />
              )}
            </>
          )}
        </NavLink>
      </li>
    );
  };

  return (
    <div className="relative flex h-full w-full flex-col overflow-hidden bg-gradient-to-b from-[#0B1424] via-[#0E1A2E] to-[#101E32] text-slate-300">
      {/* Subtle ambient solar glow behind brand mark */}
      <div
        className="pointer-events-none absolute -left-10 -top-10 h-44 w-44 rounded-full bg-[#F5A623]/15 blur-3xl"
        aria-hidden="true"
      />

      {/* Brand Header & Collapse / Close Control */}
      <div
        className={`relative z-10 flex items-center border-b border-white/[0.06] pb-3 pt-4 text-white ${
          isCompact ? 'flex-col gap-2.5 px-3' : 'justify-between px-4'
        }`}
      >
        <div className="flex min-w-0 items-center gap-2.5">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-[#F5A623]/35 bg-gradient-to-br from-[#F5A623]/25 to-[#101E32] shadow-[0_0_24px_rgba(245,166,35,0.28)]">
            <Sun className="h-[18px] w-[18px] text-[#FFC857]" strokeWidth={2.1} />
          </div>
          {!isCompact && (
            <div className="min-w-0">
              <span className="block truncate font-display text-[19px] font-bold leading-tight tracking-tight text-white">
                SolarScope
              </span>
              <span className="block whitespace-nowrap text-[9.5px] font-semibold uppercase tracking-[0.08em] text-[#FFC857]/80">
                Solar Intelligence
              </span>
            </div>
          )}
        </div>

        {isMobile ? (
          <button
            type="button"
            onClick={onCloseMobile}
            className="flex h-8 w-8 items-center justify-center rounded-lg border border-white/10 bg-white/[0.05] text-slate-300 transition-colors hover:bg-white/10 hover:text-white"
            aria-label="Close navigation"
          >
            <X size={17} />
          </button>
        ) : (
          onToggleCollapse && (
            <button
              type="button"
              onClick={onToggleCollapse}
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-white/10 bg-white/[0.04] text-slate-400 transition-all hover:border-[#F5A623]/35 hover:bg-white/[0.09] hover:text-[#FFC857]"
              aria-label={isCompact ? 'Expand sidebar' : 'Collapse sidebar'}
              title={isCompact ? 'Expand sidebar' : 'Collapse sidebar'}
            >
              {isCompact ? <PanelLeftOpen size={16} /> : <PanelLeftClose size={16} />}
            </button>
          )
        )}
      </div>

      {/* Professional User & Role Card */}
      <div className={`relative z-10 border-b border-white/[0.06] py-2.5 ${isCompact ? 'px-3' : 'px-3.5'}`}>
        {isCompact ? (
          <div
            className="flex flex-col items-center gap-1.5"
            title={`${displayName} • Role: ${isAdmin ? t('roleAdmin') : t('roleUser')}`}
          >
            <div
              className={`relative flex h-9 w-9 items-center justify-center rounded-full bg-gradient-to-tr ${avatarGradient} font-display text-xs font-extrabold ${
                isGoldAvatar ? 'text-[#0B1424]' : 'text-white'
              } shadow-sm`}
            >
              {initials}
              <span
                className={`absolute -bottom-0.5 -right-0.5 h-3 w-3 rounded-full border-2 border-[#0B1424] ${
                  isAdmin ? 'bg-purple-400' : 'bg-[#10B981]'
                }`}
              />
            </div>
          </div>
        ) : (
          <div className="rounded-xl border border-white/[0.08] bg-white/[0.03] px-2.5 py-2 backdrop-blur-sm">
            <div className="flex items-center gap-2.5">
              <div
                className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-gradient-to-tr ${avatarGradient} font-display text-[11px] font-extrabold ${
                  isGoldAvatar ? 'text-[#0B1424]' : 'text-white'
                } shadow-sm`}
              >
                {initials}
              </div>
              <div className="min-w-0 flex-1">
                <div className="truncate text-xs font-semibold text-white">{displayName}</div>
                {displayEmail && (
                  <div className="truncate text-[10.5px] text-slate-400">{displayEmail}</div>
                )}
              </div>
            </div>
            <div className="mt-2 flex items-center">
              <div
                className={`inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-[10.5px] font-semibold ${
                  isAdmin
                    ? 'border-purple-400/30 bg-purple-500/15 text-purple-200'
                    : 'border-[#10B981]/30 bg-[#10B981]/12 text-emerald-200'
                }`}
              >
                <span className="h-1.5 w-1.5 rounded-full bg-current" />
                Role: {isAdmin ? t('roleAdmin') : t('roleUser')}
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Navigation Links */}
      <nav
        className={`solar-sidebar-scroll relative z-10 flex-1 overflow-y-auto py-2.5 ${
          isCompact ? 'px-2.5' : 'px-3'
        }`}
        aria-label="Primary Navigation"
      >
        {!isCompact && (
          <div className="mb-1 px-3 text-[10px] font-bold uppercase tracking-[0.12em] text-slate-400/80">
            Intelligence
          </div>
        )}
        <ul className="space-y-0.5">{primaryItems.map((item) => renderNavLink(item))}</ul>

        <div className={`${isCompact ? 'my-2.5 border-t border-white/[0.08]' : 'pb-1 pt-3'}`}>
          {!isCompact && (
            <div className="px-3 text-[10px] font-bold uppercase tracking-[0.12em] text-slate-400/80">
              Workspace
            </div>
          )}
        </div>
        <ul className="space-y-0.5">{workspaceItems.map((item) => renderNavLink(item))}</ul>

        <div className={`${isCompact ? 'my-2.5 border-t border-white/[0.08]' : 'pb-1 pt-3'}`}>
          {!isCompact && (
            <div className="px-3 text-[10px] font-bold uppercase tracking-[0.12em] text-slate-400/80">
              {t('adminPortal')}
            </div>
          )}
        </div>

        {isAdmin ? (
          <ul className="space-y-0.5">
            {adminItems.map((item) => renderNavLink(item, 'admin'))}
          </ul>
        ) : (
          !isCompact && (
            <div className="mx-1 rounded-xl border border-white/[0.08] bg-[#101E32]/75 p-2.5 text-xs text-slate-400 backdrop-blur-sm">
              <div className="mb-0.5 flex items-center gap-1.5 font-semibold text-slate-200">
                <ShieldCheck size={13} className="text-purple-400" />
                {t('adminPortal')}
              </div>
              <p className="text-[10.5px] leading-relaxed text-slate-400">
                Sign in as <span className="font-mono text-purple-300">admin@solarsaas.com</span> to
                manage users, analyses, and platform analytics.
              </p>
            </div>
          )
        )}
      </nav>

      {/* Platform Status Footer */}
      <div className={`relative z-10 ${isCompact ? 'p-2.5' : 'm-3 mt-1.5'}`}>
        {isCompact ? (
          <div
            className="flex h-10 w-full items-center justify-center rounded-xl border border-white/[0.08] bg-[#101E32]/85"
            title="Platform Status: All systems operational"
          >
            <span className="h-2.5 w-2.5 animate-pulse rounded-full bg-[#10B981] shadow-[0_0_10px_#10B981]" />
          </div>
        ) : (
          <div className="relative overflow-hidden rounded-xl border border-white/[0.08] bg-[#101E32]/85 px-3.5 py-2.5 shadow-[inset_0_1px_0_rgba(255,255,255,0.06)]">
            <div
              className="animate-dash-pulse-line pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-[#10B981]/60 to-transparent"
              aria-hidden="true"
            />
            <div className="mb-0.5 text-[10px] font-semibold uppercase tracking-[0.12em] text-slate-400">
              Platform Status
            </div>
            <div className="flex items-center space-x-2 text-xs font-semibold text-[#10B981]">
              <div className="h-2 w-2 animate-pulse rounded-full bg-[#10B981] shadow-[0_0_10px_#10B981]" />
              <span>All systems operational</span>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

const Sidebar = ({
  collapsed = false,
  onToggleCollapse,
  mobileOpen = false,
  onCloseMobile,
}) => {
  useEffect(() => {
    if (!mobileOpen) return undefined;
    const handleKeyDown = (event) => {
      if (event.key === 'Escape' && onCloseMobile) {
        onCloseMobile();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [mobileOpen, onCloseMobile]);

  return (
    <>
      {/* Desktop Sidebar */}
      <aside
        className={`hidden h-full shrink-0 border-r border-white/[0.08] transition-[width] duration-300 ease-out md:flex ${
          collapsed ? 'w-[82px]' : 'w-64'
        }`}
      >
        <SidebarContent collapsed={collapsed} onToggleCollapse={onToggleCollapse} />
      </aside>

      {/* Mobile Slide-Over Sidebar Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 flex md:hidden" role="dialog" aria-modal="true" aria-label="Navigation menu">
          <div
            className="fixed inset-0 bg-[#0B1424]/70 backdrop-blur-sm transition-opacity"
            onClick={onCloseMobile}
            aria-hidden="true"
          />
          <aside className="relative z-10 h-full w-72 max-w-[85vw] border-r border-white/[0.1] shadow-2xl">
            <SidebarContent
              collapsed={false}
              isMobile={true}
              onCloseMobile={onCloseMobile}
              onNavigate={onCloseMobile}
            />
          </aside>
        </div>
      )}
    </>
  );
};

export default Sidebar;

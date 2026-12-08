import React, { useCallback, useEffect, useRef } from 'react';
import { BarChart3, ShieldCheck, Sparkles, Sun, Zap } from 'lucide-react';
import SolarLandscape from './SolarLandscape';

const AuthShell = ({ eyebrow, title, subtitle, children }) => {
  const shellRef = useRef(null);
  const rafRef = useRef(null);

  const handlePointerMove = useCallback((event) => {
    const node = shellRef.current;
    if (!node) return;
    const rect = node.getBoundingClientRect();
    const nx = ((event.clientX - rect.left) / rect.width) * 2 - 1;
    const ny = ((event.clientY - rect.top) / rect.height) * 2 - 1;

    if (rafRef.current) cancelAnimationFrame(rafRef.current);
    rafRef.current = requestAnimationFrame(() => {
      node.style.setProperty('--px', nx.toFixed(3));
      node.style.setProperty('--py', ny.toFixed(3));
    });
  }, []);

  const handlePointerLeave = useCallback(() => {
    const node = shellRef.current;
    if (!node) return;
    if (rafRef.current) cancelAnimationFrame(rafRef.current);
    node.style.setProperty('--px', '0');
    node.style.setProperty('--py', '0');
  }, []);

  useEffect(() => {
    return () => {
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
    };
  }, []);

  return (
    <main
      ref={shellRef}
      onPointerMove={handlePointerMove}
      onPointerLeave={handlePointerLeave}
      className="min-h-screen bg-[#07111F] text-[#F8FAFC] lg:grid lg:grid-cols-[1.08fr_0.92fr]"
    >
      {/* Left Side — Cinematic Solar Experience */}
      <section className="relative hidden overflow-hidden bg-[#07111F] px-10 py-9 text-[#F8FAFC] lg:flex lg:flex-col lg:justify-between xl:px-14 xl:py-10">
        <SolarLandscape />

        {/* Subtle luminous horizon rule under brand bar */}
        <div className="pointer-events-none absolute left-10 right-10 top-24 z-10 h-px bg-gradient-to-r from-[#FFB020]/35 via-white/10 to-transparent xl:left-14 xl:right-14" />

        {/* Brand Header */}
        <div
          className="animate-auth-fade-up relative z-10 flex items-center justify-between"
          style={{ '--stagger': '40ms' }}
        >
          <div className="flex items-center gap-3.5">
            <div className="relative flex h-11 w-11 items-center justify-center rounded-2xl border border-[#FFB020]/40 bg-gradient-to-br from-[#FFB020]/25 via-[#FF8A00]/15 to-[#0B1929]/80 shadow-[0_0_28px_rgba(255,176,32,0.42)] backdrop-blur-md">
              <Sun className="h-6 w-6 text-[#FFB020] drop-shadow-[0_0_10px_rgba(255,176,32,0.85)]" />
              <span className="pointer-events-none absolute inset-0 rounded-2xl ring-1 ring-inset ring-white/15" />
            </div>
            <div className="flex flex-col">
              <span className="font-display text-2xl font-bold tracking-tight text-[#F8FAFC]">
                SolarScope
              </span>
            </div>
          </div>
        </div>

        {/* Hero Headline, Description & Glass Metric Cards */}
        <div className="relative z-10 my-auto max-w-lg py-6">
          <div
            className="animate-auth-fade-up mb-5 inline-flex items-center gap-2.5 rounded-full border border-[#FFB020]/25 bg-[#07111F]/55 px-4 py-1.5 text-xs font-medium tracking-wide text-amber-100/95 shadow-[0_8px_24px_-8px_rgba(0,0,0,0.6)] backdrop-blur-xl"
            style={{ '--stagger': '50ms' }}
          >
            <span className="flex h-2 w-2 rounded-full bg-[#19C784] shadow-[0_0_10px_#19C784]" />
            <Zap className="h-3.5 w-3.5 text-[#FFB020]" />
            <span>Smart Solar Rooftop Analysis Platform</span>
          </div>

          <h1
            className="animate-auth-fade-up font-display text-4xl font-bold leading-[1.1] tracking-tight text-[#F8FAFC] xl:text-[3.15rem]"
            style={{ '--stagger': '100ms' }}
          >
            Powering Smarter{' '}
            <span className="bg-gradient-to-r from-[#FFF7E2] via-[#FFD166] to-[#FFB020] bg-clip-text text-transparent drop-shadow-[0_4px_24px_rgba(255,176,32,0.22)]">
              Solar Decisions.
            </span>
          </h1>

          <p
            className="animate-auth-fade-up mt-4 max-w-md text-base leading-7 text-slate-200/90 xl:text-[17px]"
            style={{ '--stagger': '150ms' }}
          >
            Transform rooftop potential into intelligent energy insights, financial projections, and
            sustainable decisions.
          </p>

          {/* Two Existing Promotional Statistic Cards */}
          <div
            className="animate-auth-fade-up mt-7 grid grid-cols-2 gap-4"
            style={{ '--stagger': '200ms' }}
          >
            <div className="group relative overflow-hidden rounded-2xl border border-white/15 bg-[#07111F]/50 p-4 shadow-[0_18px_36px_-18px_rgba(0,0,0,0.75)] backdrop-blur-xl transition-all duration-300 hover:-translate-y-1 hover:border-[#FFB020]/45 hover:bg-[#0B1929]/68 hover:shadow-[0_22px_44px_-16px_rgba(255,176,32,0.3)] xl:p-5">
              <div className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-[#FFB020]/60 to-transparent" />
              <div className="mb-4 flex items-center justify-between">
                <div className="flex h-9 w-9 items-center justify-center rounded-xl border border-[#FFB020]/30 bg-[#FFB020]/15 text-[#FFB020] shadow-[0_0_18px_rgba(255,176,32,0.22)] transition-transform duration-300 group-hover:scale-105">
                  <BarChart3 className="h-5 w-5" />
                </div>
                <span className="h-1.5 w-1.5 rounded-full bg-[#FFB020]/80 shadow-[0_0_8px_#FFB020]" />
              </div>
              <div className="font-display text-3xl font-bold tracking-tight text-[#F8FAFC]">
                24.5%
              </div>
              <div className="mt-1 text-sm font-medium text-slate-300/90">
                Projected Portfolio ROI
              </div>
            </div>

            <div className="group relative overflow-hidden rounded-2xl border border-white/15 bg-[#07111F]/50 p-4 shadow-[0_18px_36px_-18px_rgba(0,0,0,0.75)] backdrop-blur-xl transition-all duration-300 hover:-translate-y-1 hover:border-[#FFB020]/45 hover:bg-[#0B1929]/68 hover:shadow-[0_22px_44px_-16px_rgba(25,199,132,0.24)] xl:p-5">
              <div className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-[#19C784]/55 to-transparent" />
              <div className="mb-4 flex items-center justify-between">
                <div className="flex h-9 w-9 items-center justify-center rounded-xl border border-[#19C784]/30 bg-[#19C784]/15 text-[#19C784] shadow-[0_0_18px_rgba(25,199,132,0.22)] transition-transform duration-300 group-hover:scale-105">
                  <ShieldCheck className="h-5 w-5" />
                </div>
                <span className="relative flex h-2 w-2">
                  <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-[#19C784] opacity-60" />
                  <span className="relative inline-flex h-2 w-2 rounded-full bg-[#19C784]" />
                </span>
              </div>
              <div className="font-display text-3xl font-bold tracking-tight text-[#F8FAFC]">
                99.9%
              </div>
              <div className="mt-1 text-sm font-medium text-slate-300/90">
                Analysis Workflow Uptime
              </div>
            </div>
          </div>
        </div>

        {/* Bottom Planning Tools Glass Bar */}
        <div
          className="animate-auth-fade-up relative z-10 flex items-center gap-3.5 rounded-2xl border border-white/15 bg-[#07111F]/55 px-5 py-3.5 shadow-[0_14px_34px_-18px_rgba(0,0,0,0.7)] backdrop-blur-xl"
          style={{ '--stagger': '250ms' }}
        >
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-[#FFB020]/25 bg-[#FFB020]/10 text-[#FFB020]">
            <Sparkles className="h-4 w-4" />
          </div>
          <p className="text-sm leading-relaxed text-slate-300/90">
            Premium planning tools for installers, commercial property teams, and energy analysts.
          </p>
        </div>
      </section>

      {/* Subtle glowing vertical divider on desktop */}
      <section className="relative flex min-h-screen items-center justify-center overflow-hidden bg-gradient-to-br from-[#07111F] via-[#0B1929] to-[#0F172A] px-5 py-8 sm:px-8 lg:border-l lg:border-white/[0.08]">
        {/* Soft radial lighting & subtle golden ambient glow behind the login card */}
        <div
          className="pointer-events-none absolute inset-0"
          style={{
            background:
              'radial-gradient(circle at 50% 42%, rgba(255, 176, 32, 0.14) 0%, rgba(255, 138, 0, 0.06) 28%, transparent 62%), radial-gradient(circle at 15% 15%, rgba(25, 199, 132, 0.07) 0%, transparent 40%), radial-gradient(circle at 85% 88%, rgba(56, 189, 248, 0.07) 0%, transparent 42%)',
          }}
        />
        <div className="pointer-events-none absolute left-1/2 top-1/2 h-[440px] w-[440px] -translate-x-1/2 -translate-y-1/2 rounded-full bg-[#FFB020]/10 blur-[110px]" />

        <div className="relative z-10 w-full max-w-[445px]">
          {/* Mobile / Tablet Brand Header */}
          <div className="mb-7 flex items-center justify-center gap-3 lg:hidden">
            <div className="flex h-10 w-10 items-center justify-center rounded-2xl border border-[#FFB020]/40 bg-gradient-to-br from-[#FFB020]/25 to-[#0B1929] shadow-[0_0_24px_rgba(255,176,32,0.4)]">
              <Sun className="h-5 w-5 text-[#FFB020]" />
            </div>
            <span className="font-display text-2xl font-bold tracking-tight text-[#F8FAFC]">
              SolarScope
            </span>
          </div>

          {/* Premium Frosted-Glass Login Card */}
          <div className="animate-auth-card relative overflow-hidden rounded-[1.75rem] border border-white/[0.12] bg-[#0B1929]/72 p-6 shadow-[0_30px_70px_-18px_rgba(0,0,0,0.75),0_0_50px_-24px_rgba(255,176,32,0.22),inset_0_1px_0_rgba(255,255,255,0.14)] backdrop-blur-2xl sm:p-8">
            <div className="pointer-events-none absolute inset-x-8 top-0 h-px bg-gradient-to-r from-transparent via-[#FFB020]/45 to-transparent" />

            <div className="mb-6">
              <div className="mb-2.5 flex items-center gap-2">
                <span className="h-1.5 w-4 rounded-full bg-gradient-to-r from-[#FFB020] to-[#FF8A00]" />
                <p className="text-xs font-bold uppercase tracking-[0.22em] text-[#FFB020]">
                  {eyebrow}
                </p>
              </div>
              <h2 className="font-display text-2xl font-bold tracking-tight text-[#F8FAFC] sm:text-[1.75rem]">
                {title}
              </h2>
              <p className="mt-2 text-sm leading-6 text-slate-300/80">{subtitle}</p>
            </div>

            {children}
          </div>
        </div>
      </section>
    </main>
  );
};

export default AuthShell;

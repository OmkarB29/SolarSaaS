import React, { useEffect, useState } from 'react';
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom';
import { AlertCircle, ArrowRight, Check, Crown, Loader2, Lock, Mail, User } from 'lucide-react';
import AuthInput from '../components/auth/AuthInput';
import AuthShell from '../components/auth/AuthShell';
import { useAuth } from '../context/useAuth';
import { authService } from '../services/authService';

const validateEmail = (email) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);

const GoogleLogo = () => (
  <svg className="h-[18px] w-[18px] shrink-0" viewBox="0 0 24 24" aria-hidden="true">
    <path
      fill="#4285F4"
      d="M23.49 12.27c0-.79-.07-1.54-.2-2.27H12v4.51h6.47c-.29 1.51-1.14 2.79-2.42 3.65v3.02h3.9c2.28-2.1 3.54-5.2 3.54-8.91z"
    />
    <path
      fill="#34A853"
      d="M12 24c3.24 0 5.95-1.07 7.94-2.91l-3.9-3.02c-1.08.72-2.46 1.15-4.04 1.15-3.11 0-5.74-2.1-6.68-4.92H1.3v3.1A12 12 0 0 0 12 24z"
    />
    <path
      fill="#FBBC05"
      d="M5.32 14.3a7.2 7.2 0 0 1 0-4.6V6.6H1.3a12 12 0 0 0 0 10.8l4.02-3.1z"
    />
    <path
      fill="#EA4335"
      d="M12 4.78c1.76 0 3.34.61 4.58 1.8l3.44-3.44C17.95 1.19 15.24 0 12 0A12 12 0 0 0 1.3 6.6l4.02 3.1C6.26 6.88 8.89 4.78 12 4.78z"
    />
  </svg>
);

const Login = () => {
  const { isAuthenticated, login, initiateGoogleLogin } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [form, setForm] = useState({ email: '', password: '', remember: true });
  const [errors, setErrors] = useState({});
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isGoogleLoading, setIsGoogleLoading] = useState(false);

  const redirectTo = location.state?.from?.pathname || '/dashboard';

  useEffect(() => {
    const queryParams = new URLSearchParams(location.search);
    const queryOAuthError = queryParams.get('oauth_error');
    const stateOAuthError = location.state?.oauthError;
    const expiredNotice = authService.consumeSessionExpired();

    const incomingMessage = stateOAuthError
      || (queryOAuthError ? authService.getOAuthErrorMessage(queryOAuthError) : '')
      || expiredNotice;

    if (incomingMessage) {
      setErrors((current) => ({ ...current, form: incomingMessage }));
      if (queryOAuthError || stateOAuthError) {
        navigate(location.pathname, { replace: true, state: {} });
      }
    }
  }, [location.pathname, location.search, location.state, navigate]);

  useEffect(() => {
    const handlePageShow = (event) => {
      if (event.persisted) {
        setIsGoogleLoading(false);
      }
    };
    window.addEventListener('pageshow', handlePageShow);
    return () => window.removeEventListener('pageshow', handlePageShow);
  }, []);

  if (isAuthenticated) {
    return <Navigate to="/dashboard" replace />;
  }

  const updateField = (field, value) => {
    setForm((current) => ({ ...current, [field]: value }));
    setErrors((current) => ({ ...current, [field]: '', form: '' }));
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    if (isSubmitting || isGoogleLoading) return;

    const nextErrors = {};

    if (!form.email.trim()) nextErrors.email = 'Email is required.';
    else if (!validateEmail(form.email)) nextErrors.email = 'Enter a valid email address.';
    if (!form.password) nextErrors.password = 'Password is required.';
    else if (form.password.length < 8) nextErrors.password = 'Password must be at least 8 characters.';

    setErrors(nextErrors);
    if (Object.keys(nextErrors).length) return;

    setIsSubmitting(true);
    try {
      await login({ email: form.email.trim(), password: form.password, remember: form.remember });
      navigate(redirectTo, { replace: true });
    } catch (error) {
      setErrors({ form: error.message });
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleGoogleLogin = async () => {
    if (isSubmitting || isGoogleLoading) return;
    setErrors({});
    setIsGoogleLoading(true);
    try {
      // Avoid storing OAuth session tokens in localStorage unnecessarily; use sessionStorage by default
      await initiateGoogleLogin({ remember: false });
    } catch (error) {
      setErrors({
        form: error?.message || 'Unable to start Google Sign-In. Please try again.',
      });
      setIsGoogleLoading(false);
    }
  };

  const isBusy = isSubmitting || isGoogleLoading;
  const isAdminSelected = form.email === 'admin@solarsaas.com';
  const isUserSelected = form.email === 'user@solarsaas.com';

  return (
    <AuthShell
      eyebrow="Welcome back"
      title="Log in to your workspace"
      subtitle="Continue monitoring rooftop feasibility, ROI projections, and report pipelines."
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        <AuthInput
          icon={Mail}
          label="Email"
          type="email"
          placeholder="you@company.com"
          value={form.email}
          onChange={(event) => updateField('email', event.target.value)}
          error={errors.email}
        />
        <AuthInput
          icon={Lock}
          label="Password"
          type="password"
          placeholder="Enter your password"
          value={form.password}
          onChange={(event) => updateField('password', event.target.value)}
          error={errors.password}
        />

        <div className="flex items-center justify-between gap-4 pt-0.5 text-sm">
          <label className="group flex cursor-pointer items-center gap-2.5 select-none text-slate-300 transition-colors hover:text-[#F8FAFC]">
            <span className="relative flex h-4 w-4 items-center justify-center">
              <input
                type="checkbox"
                checked={form.remember}
                onChange={(event) => updateField('remember', event.target.checked)}
                className="peer sr-only"
              />
              <span className="flex h-4 w-4 items-center justify-center rounded-[5px] border border-white/25 bg-[#07111F]/80 transition-all duration-200 peer-checked:border-[#FFB020] peer-checked:bg-gradient-to-br peer-checked:from-[#FFB020] peer-checked:to-[#FF8A00] peer-checked:shadow-[0_0_12px_rgba(255,176,32,0.45)] peer-focus-visible:ring-2 peer-focus-visible:ring-[#FFB020]/50">
                <Check
                  className={`h-3 w-3 stroke-[3] text-[#07111F] transition-all duration-200 ${
                    form.remember ? 'scale-100 opacity-100' : 'scale-50 opacity-0'
                  }`}
                />
              </span>
            </span>
            <span className="text-xs font-medium sm:text-sm">Remember me</span>
          </label>

          <button
            type="button"
            className="text-xs font-semibold text-[#FFB020] transition-colors duration-200 hover:text-amber-300 sm:text-sm"
          >
            Forgot password?
          </button>
        </div>

        <button
          type="submit"
          disabled={isBusy}
          className="group relative flex h-12 w-full items-center justify-center gap-2 overflow-hidden rounded-xl bg-gradient-to-r from-[#FFB020] via-[#FF9E0D] to-[#FF8A00] px-5 text-sm font-bold text-[#07111F] shadow-[0_12px_28px_-10px_rgba(255,176,32,0.55)] transition-all duration-300 hover:-translate-y-0.5 hover:shadow-[0_18px_36px_-10px_rgba(255,176,32,0.75)] active:translate-y-0 active:scale-[0.985] disabled:cursor-not-allowed disabled:opacity-70"
        >
          <span className="pointer-events-none absolute inset-0 -translate-x-full bg-gradient-to-r from-transparent via-white/35 to-transparent transition-transform duration-700 ease-out group-hover:translate-x-full" />
          <span className="relative flex items-center gap-2">
            {isSubmitting ? 'Signing in...' : 'Login'}
            {!isSubmitting && (
              <ArrowRight className="h-4 w-4 transition-transform duration-200 group-hover:translate-x-1" />
            )}
          </span>
        </button>

        {errors.form && (
          <div
            role="alert"
            className="flex items-start gap-2 rounded-xl border border-red-400/30 bg-red-950/40 px-3.5 py-2.5 text-xs font-medium leading-relaxed text-red-200"
          >
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-400" />
            <span>{errors.form}</span>
          </div>
        )}
      </form>

      {/* OAuth Divider + Continue with Google */}
      <div className="my-4 flex items-center gap-3" aria-hidden="true">
        <div className="h-px flex-1 bg-gradient-to-r from-transparent via-white/15 to-white/15" />
        <span className="text-[10px] font-semibold uppercase tracking-[0.2em] text-slate-400">
          OR CONTINUE WITH
        </span>
        <div className="h-px flex-1 bg-gradient-to-l from-transparent via-white/15 to-white/15" />
      </div>

      <button
        type="button"
        onClick={handleGoogleLogin}
        disabled={isBusy}
        aria-busy={isGoogleLoading}
        className="group flex h-11 w-full items-center justify-center gap-3 rounded-xl border border-white/[0.14] bg-white/[0.06] px-4 text-sm font-semibold text-[#F8FAFC] shadow-[0_8px_22px_-12px_rgba(0,0,0,0.6),inset_0_1px_0_rgba(255,255,255,0.08)] backdrop-blur-md transition-all duration-300 hover:-translate-y-0.5 hover:border-[#FFB020]/45 hover:bg-white/[0.11] hover:shadow-[0_14px_30px_-12px_rgba(255,176,32,0.28)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FFB020]/60 focus-visible:ring-offset-2 focus-visible:ring-offset-[#0B1929] active:translate-y-0 active:scale-[0.985] disabled:cursor-not-allowed disabled:opacity-65"
      >
        {isGoogleLoading ? (
          <>
            <Loader2 className="h-4 w-4 animate-spin text-[#FFB020]" />
            <span>Connecting to Google...</span>
          </>
        ) : (
          <>
            <GoogleLogo />
            <span>Continue with Google</span>
          </>
        )}
      </button>

      {/* Quick Demo Accounts — Compact Interactive Glass Cards */}
      <div className="mt-5 rounded-2xl border border-white/[0.1] bg-[#07111F]/50 p-3.5 backdrop-blur-md">
        <div className="mb-2.5 flex items-center justify-between">
          <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-slate-400">
            Quick Demo Accounts (1-Click Fill)
          </p>
          <span className="h-1.5 w-1.5 rounded-full bg-[#19C784] shadow-[0_0_8px_#19C784]" />
        </div>

        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
          <button
            type="button"
            disabled={isBusy}
            onClick={() => {
              setForm({ email: 'admin@solarsaas.com', password: 'Admin@12345', remember: true });
              setErrors({});
            }}
            className={`group relative flex flex-col items-start overflow-hidden rounded-xl border p-3 text-left backdrop-blur-md transition-all duration-300 hover:-translate-y-0.5 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-60 ${
              isAdminSelected
                ? 'border-purple-400/60 bg-purple-500/[0.16] shadow-[0_10px_26px_-10px_rgba(168,85,247,0.48)]'
                : 'border-purple-400/25 bg-purple-500/[0.08] hover:border-purple-400/50 hover:bg-purple-500/[0.14] hover:shadow-[0_12px_26px_-12px_rgba(168,85,247,0.4)]'
            }`}
          >
            <div className="mb-1.5 flex w-full items-center justify-between gap-2">
              <span className="flex items-center gap-1.5 text-xs font-bold text-purple-100">
                <span className="flex h-6 w-6 items-center justify-center rounded-lg border border-purple-400/35 bg-purple-500/20 text-purple-300 transition-transform duration-300 group-hover:scale-105">
                  <Crown className="h-3.5 w-3.5" />
                </span>
                Admin Account
              </span>
              <ArrowRight className="h-3 w-3 text-purple-300/60 opacity-0 transition-all duration-200 group-hover:translate-x-0.5 group-hover:opacity-100" />
            </div>
            <span className="w-full truncate text-[11px] font-medium text-purple-200/90">
              admin@solarsaas.com
            </span>
            <span className="mt-0.5 text-[10px] text-purple-300/70">
              Full admin dashboard access
            </span>
          </button>

          <button
            type="button"
            disabled={isBusy}
            onClick={() => {
              setForm({ email: 'user@solarsaas.com', password: 'User@12345', remember: true });
              setErrors({});
            }}
            className={`group relative flex flex-col items-start overflow-hidden rounded-xl border p-3 text-left backdrop-blur-md transition-all duration-300 hover:-translate-y-0.5 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-60 ${
              isUserSelected
                ? 'border-blue-400/60 bg-blue-500/[0.16] shadow-[0_10px_26px_-10px_rgba(59,130,246,0.48)]'
                : 'border-blue-400/25 bg-blue-500/[0.08] hover:border-blue-400/50 hover:bg-blue-500/[0.14] hover:shadow-[0_12px_26px_-12px_rgba(59,130,246,0.4)]'
            }`}
          >
            <div className="mb-1.5 flex w-full items-center justify-between gap-2">
              <span className="flex items-center gap-1.5 text-xs font-bold text-blue-100">
                <span className="flex h-6 w-6 items-center justify-center rounded-lg border border-blue-400/35 bg-blue-500/20 text-blue-300 transition-transform duration-300 group-hover:scale-105">
                  <User className="h-3.5 w-3.5" />
                </span>
                User Account
              </span>
              <ArrowRight className="h-3 w-3 text-blue-300/60 opacity-0 transition-all duration-200 group-hover:translate-x-0.5 group-hover:opacity-100" />
            </div>
            <span className="w-full truncate text-[11px] font-medium text-blue-200/90">
              user@solarsaas.com
            </span>
            <span className="mt-0.5 text-[10px] text-blue-300/70">
              Standard rooftop workflow
            </span>
          </button>
        </div>
      </div>

      <p className="mt-5 text-center text-sm text-slate-400">
        Don&apos;t have an account?{' '}
        <Link
          to="/signup"
          className="font-semibold text-[#FFB020] transition-colors duration-200 hover:text-amber-300 hover:underline hover:underline-offset-4"
        >
          Sign Up
        </Link>
      </p>
    </AuthShell>
  );
};

export default Login;

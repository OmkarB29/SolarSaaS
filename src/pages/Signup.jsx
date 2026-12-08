import React, { useState } from 'react';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import { ArrowRight, Lock, Mail, User } from 'lucide-react';
import AuthInput from '../components/auth/AuthInput';
import AuthShell from '../components/auth/AuthShell';
import PasswordStrength from '../components/auth/PasswordStrength';
import { useAuth } from '../context/useAuth';
import { getPasswordStrength } from '../services/passwordStrength';

const validateEmail = (email) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);

const Signup = () => {
  const { isAuthenticated, signup } = useAuth();
  const navigate = useNavigate();
  const [form, setForm] = useState({
    fullName: '',
    email: '',
    password: '',
    confirmPassword: '',
    terms: false,
  });
  const [errors, setErrors] = useState({});
  const [isSubmitting, setIsSubmitting] = useState(false);

  if (isAuthenticated) {
    return <Navigate to="/dashboard" replace />;
  }

  const updateField = (field, value) => {
    setForm((current) => ({ ...current, [field]: value }));
    setErrors((current) => ({ ...current, [field]: '' }));
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    const nextErrors = {};

    if (!form.fullName.trim()) nextErrors.fullName = 'Full name is required.';
    if (!form.email.trim()) nextErrors.email = 'Email is required.';
    else if (!validateEmail(form.email)) nextErrors.email = 'Enter a valid email address.';
    if (!form.password) nextErrors.password = 'Password is required.';
    else if (form.password.length < 8) nextErrors.password = 'Password must be at least 8 characters.';
    else if (getPasswordStrength(form.password) < 2) nextErrors.password = 'Use a stronger password.';
    if (!form.confirmPassword) nextErrors.confirmPassword = 'Confirm your password.';
    else if (form.password !== form.confirmPassword) nextErrors.confirmPassword = 'Passwords do not match.';
    if (!form.terms) nextErrors.terms = 'Accept the terms to continue.';

    setErrors(nextErrors);
    if (Object.keys(nextErrors).length) return;

    setIsSubmitting(true);
    try {
      await signup({ fullName: form.fullName.trim(), email: form.email.trim(), password: form.password });
      navigate('/dashboard', { replace: true });
    } catch (error) {
      setErrors({ form: error.message });
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <AuthShell
      eyebrow="Create workspace"
      title="Start your solar analysis"
      subtitle="Set up a local demo account and jump straight into the SolarScope dashboard."
    >
      <form onSubmit={handleSubmit} className="space-y-5">
        <AuthInput
          icon={User}
          label="Full Name"
          placeholder="Alex Morgan"
          value={form.fullName}
          onChange={(event) => updateField('fullName', event.target.value)}
          error={errors.fullName}
        />
        <AuthInput
          icon={Mail}
          label="Email"
          type="email"
          placeholder="you@company.com"
          value={form.email}
          onChange={(event) => updateField('email', event.target.value)}
          error={errors.email}
        />
        <div>
          <AuthInput
            icon={Lock}
            label="Password"
            type="password"
            placeholder="Create a password"
            value={form.password}
            onChange={(event) => updateField('password', event.target.value)}
            error={errors.password}
          />
          <PasswordStrength password={form.password} />
        </div>
        <AuthInput
          icon={Lock}
          label="Confirm Password"
          type="password"
          placeholder="Repeat your password"
          value={form.confirmPassword}
          onChange={(event) => updateField('confirmPassword', event.target.value)}
          error={errors.confirmPassword}
        />

        <label className="flex cursor-pointer items-start gap-3 text-sm text-slate-300">
          <input
            type="checkbox"
            checked={form.terms}
            onChange={(event) => updateField('terms', event.target.checked)}
            className="mt-0.5 h-4 w-4 rounded border-white/25 bg-[#07111F] accent-[#FFB020] focus:ring-[#FFB020]"
          />
          <span>
            I accept the terms and agree to use SolarScope for rooftop feasibility planning.
            {errors.terms && <span className="mt-1 block text-xs text-red-400">{errors.terms}</span>}
          </span>
        </label>

        <button
          type="submit"
          disabled={isSubmitting}
          className="group flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-[#FFB020] via-[#FF9E0D] to-[#FF8A00] px-5 text-sm font-bold text-[#07111F] shadow-[0_12px_28px_-10px_rgba(255,176,32,0.55)] transition-all duration-300 hover:-translate-y-0.5 hover:shadow-[0_18px_36px_-10px_rgba(255,176,32,0.75)] active:translate-y-0 active:scale-[0.985] disabled:cursor-not-allowed disabled:opacity-70"
        >
          {isSubmitting ? 'Creating account...' : 'Create Account'}
          {!isSubmitting && <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-1" />}
        </button>
        {errors.form && (
          <p className="rounded-xl border border-red-400/30 bg-red-950/35 px-3.5 py-2.5 text-xs font-medium text-red-300">
            {errors.form}
          </p>
        )}
      </form>

      <p className="mt-6 text-center text-sm text-slate-400">
        Already have an account?{' '}
        <Link to="/login" className="font-semibold text-[#FFB020] transition-colors hover:text-amber-300 hover:underline hover:underline-offset-4">
          Login
        </Link>
      </p>
    </AuthShell>
  );
};

export default Signup;

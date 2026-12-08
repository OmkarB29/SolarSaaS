import React, { useState } from 'react';
import { Eye, EyeOff } from 'lucide-react';

const AuthInput = ({ icon: Icon, label, error, type = 'text', className = '', ...props }) => {
  const [showPassword, setShowPassword] = useState(false);
  const isPassword = type === 'password';
  const inputType = isPassword && showPassword ? 'text' : type;

  return (
    <label className={`block ${className}`}>
      <span className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-slate-300/90">
        {label}
      </span>
      <div
        className={`group flex items-center rounded-xl border px-3.5 transition-all duration-300 ${
          error
            ? 'border-red-400/75 bg-red-950/20 ring-4 ring-red-500/15'
            : 'border-white/[0.12] bg-[#07111F]/65 hover:border-white/25 focus-within:border-[#FFB020]/70 focus-within:bg-[#07111F]/90 focus-within:ring-4 focus-within:ring-[#FFB020]/15 focus-within:shadow-[0_0_24px_-8px_rgba(255,176,32,0.45)]'
        }`}
      >
        {Icon && (
          <Icon className="mr-3 h-[18px] w-[18px] shrink-0 text-slate-400 transition-all duration-300 group-focus-within:scale-105 group-focus-within:text-[#FFB020]" />
        )}
        <input
          type={inputType}
          className="solar-auth-input h-11 min-w-0 flex-1 bg-transparent text-sm text-[#F8FAFC] outline-none placeholder:text-slate-500"
          {...props}
        />
        {isPassword && (
          <button
            type="button"
            onClick={() => setShowPassword((value) => !value)}
            className="relative ml-2 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-slate-400 transition-all duration-200 hover:bg-white/[0.08] hover:text-[#FFB020] active:scale-90"
            aria-label={showPassword ? 'Hide password' : 'Show password'}
          >
            <Eye
              className={`absolute h-[18px] w-[18px] transition-all duration-200 ${
                showPassword ? 'scale-75 rotate-12 opacity-0' : 'scale-100 rotate-0 opacity-100'
              }`}
            />
            <EyeOff
              className={`absolute h-[18px] w-[18px] transition-all duration-200 ${
                showPassword ? 'scale-100 rotate-0 opacity-100 text-[#FFB020]' : 'scale-75 -rotate-12 opacity-0'
              }`}
            />
          </button>
        )}
      </div>
      {error && <span className="mt-1.5 block text-xs font-medium text-red-400">{error}</span>}
    </label>
  );
};

export default AuthInput;

import React, { useEffect } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { Loader2, ShieldCheck } from 'lucide-react';
import AuthShell from '../components/auth/AuthShell';
import { useAuth } from '../context/useAuth';
import { authService } from '../services/authService';

const OAuthCallback = () => {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const { completeOAuthLogin } = useAuth();

  useEffect(() => {
    let active = true;
    const errorCode = searchParams.get('error');
    const code = searchParams.get('code');

    if (errorCode) {
      navigate('/login', {
        replace: true,
        state: { oauthError: authService.getOAuthErrorMessage(errorCode) },
      });
      return;
    }

    if (!code) {
      navigate('/login', {
        replace: true,
        state: { oauthError: authService.getOAuthErrorMessage('oauth_failed') },
      });
      return;
    }

    completeOAuthLogin(code)
      .then(() => {
        if (active) {
          navigate('/dashboard', { replace: true });
        }
      })
      .catch((error) => {
        if (active) {
          navigate('/login', {
            replace: true,
            state: {
              oauthError: error?.message || authService.getOAuthErrorMessage('oauth_session_expired'),
            },
          });
        }
      });

    return () => {
      active = false;
    };
  }, [completeOAuthLogin, navigate, searchParams]);

  return (
    <AuthShell
      eyebrow="Google Sign-In"
      title="Signing you in"
      subtitle="Verifying your verified Google identity and establishing your SolarScope session."
    >
      <div className="flex flex-col items-center justify-center rounded-2xl border border-white/[0.1] bg-[#07111F]/55 px-6 py-10 text-center backdrop-blur-md">
        <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-2xl border border-[#FFB020]/30 bg-[#FFB020]/15 text-[#FFB020] shadow-[0_0_24px_rgba(255,176,32,0.25)]">
          <Loader2 className="h-6 w-6 animate-spin" />
        </div>
        <p className="text-sm font-semibold text-[#F8FAFC]">Completing Google authentication...</p>
        <p className="mt-1.5 flex items-center gap-1.5 text-xs text-slate-400">
          <ShieldCheck className="h-3.5 w-3.5 text-[#19C784]" />
          Validating OpenID Connect session securely
        </p>
      </div>
    </AuthShell>
  );
};

export default OAuthCallback;

import React, { useState, useEffect } from 'react';
import {
  Building2,
  UserCircle,
  Bell,
  ShieldCheck,
  Wallet,
  Globe,
  CheckCircle2,
  Save,
  KeyRound,
  Smartphone,
  Laptop,
  Check,
  AlertCircle,
  Sparkles,
  RefreshCw
} from 'lucide-react';
import { Card } from '../components/ui/Card';
import { useAuth } from '../context/useAuth';
import { useLanguage } from '../context/LanguageContext';
import { userSettingsService } from '../services/userSettingsService';

const DEFAULT_SETTINGS = {
  // Profile
  fullName: '',
  email: '',
  avatarColor: 'from-[#F5A623] to-[#FFC857]',
  // Preferences
  useMetric: true,
  emailReports: true,
  darkMapOverlay: false,
  electricityRate: 8.0,
  // Organization
  orgName: 'SolarScope CleanEnergy Ltd',
  orgSize: '11-50 employees',
  industry: 'Solar EPC & Rooftop Installer',
  orgLocation: 'Pune, Maharashtra, India',
  taxId: '27AABCS1429B1Z8',
  phone: '+91 20 6712 8900',
  website: 'https://solarsaas.com',
  // Notifications
  notifyAnalysisComplete: true,
  notifyMonthlySummary: true,
  notifyMaintenance: false,
  notifyHighIrradiance: true,
  notifySecurity: true,
  // Regional
  defaultLocation: 'Pune, Maharashtra (18.5204, 73.8567)',
  defaultLat: 18.5204,
  defaultLng: 73.8567,
  currency: 'INR (₹)',
  irradianceModel: 'NASA POWER & Global Solar Atlas (GSA)',
  emissionFactor: 0.82,
  defaultPanelWattage: 400,
  // Security
  twoFactorEnabled: false,
};

const AVATAR_COLORS = [
  { name: 'Solar Gold', gradient: 'from-[#F5A623] to-[#FFC857]' },
  { name: 'Amber', gradient: 'from-amber-500 to-orange-600' },
  { name: 'Blue', gradient: 'from-blue-500 to-indigo-600' },
  { name: 'Emerald', gradient: 'from-emerald-500 to-teal-600' },
  { name: 'Violet', gradient: 'from-purple-500 to-pink-600' },
];

const getInitials = (name) => {
  if (!name) return 'SS';
  const parts = String(name).trim().split(/\s+/);
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
};

const getSettingsStorageKey = (email) =>
  email ? `solarscope.settings.${String(email).trim().toLowerCase()}` : 'solarscope.settings';

const loadInitialSettings = (user) => {
  const userEmail = user?.email || '';
  const userFullName =
    user?.fullName || (userEmail ? userEmail.split('@')[0] : 'Solar User');

  let parsed = null;
  try {
    const perUserRaw = localStorage.getItem(getSettingsStorageKey(userEmail));
    if (perUserRaw) {
      parsed = JSON.parse(perUserRaw);
    } else {
      const legacyRaw = localStorage.getItem('solarscope.settings');
      if (legacyRaw) {
        const legacy = JSON.parse(legacyRaw);
        // Only inherit legacy flat settings if the email matches the current user
        if (
          legacy?.email &&
          userEmail &&
          legacy.email.trim().toLowerCase() === userEmail.trim().toLowerCase()
        ) {
          parsed = legacy;
        }
      }
    }
  } catch {
    parsed = null;
  }

  return {
    ...DEFAULT_SETTINGS,
    ...(parsed || {}),
    fullName: parsed?.fullName || userFullName,
    email: parsed?.email || userEmail || 'user@solarsaas.com',
    avatarColor: user?.avatarColor || parsed?.avatarColor || DEFAULT_SETTINGS.avatarColor,
  };
};

const SettingsPanel = ({ user, updateUser }) => {
  const { language, changeLanguage, supportedLanguages, t } = useLanguage();
  const [activeTab, setActiveTab] = useState('profile');
  const [settings, setSettings] = useState(() => loadInitialSettings(user));
  const [isLoadingRemote, setIsLoadingRemote] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [validationErrors, setValidationErrors] = useState({});
  const [savedFeedback, setSavedFeedback] = useState('');
  const [syncWarning, setSyncWarning] = useState('');
  const [passwordState, setPasswordState] = useState({
    current: '',
    newPass: '',
    confirmPass: '',
  });
  const [passwordFeedback, setPasswordFeedback] = useState({ type: '', message: '' });

  // Load persisted notification/email preferences from PostgreSQL
  useEffect(() => {
    let active = true;
    userSettingsService
      .getSettings()
      .then((res) => {
        if (active && res && res.autoEmailReports !== undefined) {
          setSettings((prev) => ({ ...prev, emailReports: res.autoEmailReports }));
        }
      })
      .catch((err) => {
        console.warn('Could not load backend user settings:', err);
      })
      .finally(() => {
        if (active) setIsLoadingRemote(false);
      });

    return () => {
      active = false;
    };
  }, []);

  const handleToggle = (key) => {
    const nextVal = !settings[key];
    setSettings((prev) => ({ ...prev, [key]: nextVal }));

    if (key === 'emailReports') {
      userSettingsService.updateSettings({ autoEmailReports: nextVal }).catch((err) => {
        console.warn('Could not persist autoEmailReports toggle in backend:', err);
      });
    }
  };

  const handleChange = (key, value) => {
    setSettings((prev) => ({ ...prev, [key]: value }));
    if (validationErrors[key]) {
      setValidationErrors((prev) => ({ ...prev, [key]: '' }));
    }
  };

  const validateSettings = () => {
    const nextErrors = {};
    const trimmedName = (settings.fullName || '').trim();
    const trimmedEmail = (settings.email || '').trim();

    if (!trimmedName || trimmedName.length < 2) {
      nextErrors.fullName = 'Full name must be at least 2 characters.';
    }
    if (!trimmedEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
      nextErrors.email = 'Please enter a valid email address.';
    }
    if (Number(settings.electricityRate) < 1 || Number(settings.electricityRate) > 50 || Number.isNaN(Number(settings.electricityRate))) {
      nextErrors.electricityRate = 'Tariff must be between ₹1 and ₹50 / kWh.';
    }
    if (Number(settings.defaultPanelWattage) < 50 || Number(settings.defaultPanelWattage) > 1200) {
      nextErrors.defaultPanelWattage = 'Panel wattage must be between 50W and 1200W.';
    }

    setValidationErrors(nextErrors);
    return Object.keys(nextErrors).length === 0;
  };

  const handleSave = async (e) => {
    if (e) e.preventDefault();
    setSavedFeedback('');
    setSyncWarning('');

    if (!validateSettings()) {
      setActiveTab('profile');
      return;
    }

    const trimmedName = settings.fullName.trim();
    const trimmedEmail = settings.email.trim();
    const nextSettings = {
      ...settings,
      fullName: trimmedName,
      email: trimmedEmail,
    };

    setIsSaving(true);
    setSettings(nextSettings);

    try {
      localStorage.setItem(getSettingsStorageKey(trimmedEmail), JSON.stringify(nextSettings));
      localStorage.setItem('solarscope.settings', JSON.stringify(nextSettings));
    } catch {
      // Non-blocking
    }

    // Immediately sync AuthContext + Sidebar + Navbar profile presentation
    updateUser({
      fullName: trimmedName,
      email: trimmedEmail,
      avatarColor: settings.avatarColor,
    });

    try {
      await userSettingsService.updateSettings({
        autoEmailReports: settings.emailReports,
        preferredLanguage: language,
      });
      setSavedFeedback('Profile and workspace settings saved and synced!');
    } catch (err) {
      console.warn('Could not persist settings in backend:', err);
      setSavedFeedback('Profile name and local preferences saved across workspace!');
      setSyncWarning('Cloud preferences sync encountered an issue; local settings are active.');
    } finally {
      setIsSaving(false);
    }

    setTimeout(() => {
      setSavedFeedback('');
      setSyncWarning('');
    }, 4500);
  };

  const handlePasswordUpdate = (e) => {
    e.preventDefault();
    if (!passwordState.current) {
      setPasswordFeedback({ type: 'error', message: 'Please enter your current password.' });
      return;
    }
    if (!passwordState.newPass || passwordState.newPass.length < 6) {
      setPasswordFeedback({ type: 'error', message: 'New password must be at least 6 characters long.' });
      return;
    }
    if (passwordState.newPass !== passwordState.confirmPass) {
      setPasswordFeedback({ type: 'error', message: 'New passwords do not match.' });
      return;
    }

    setPasswordFeedback({ type: 'success', message: 'Password validation passed and security preferences updated.' });
    setPasswordState({ current: '', newPass: '', confirmPass: '' });
    setTimeout(() => setPasswordFeedback({ type: '', message: '' }), 4000);
  };

  const displayName = settings.fullName || user?.fullName || (user?.email ? user.email.split('@')[0] : 'Solar User');
  const initials = getInitials(displayName);
  const isGoldAvatar = !settings.avatarColor || settings.avatarColor.includes('#F5A623') || settings.avatarColor.includes('amber');
  const userRole = user?.role === 'ROLE_ADMIN' ? 'Administrator' : 'Standard User';

  const tabs = [
    { id: 'profile', label: 'My Profile', icon: UserCircle },
    { id: 'organization', label: 'Organization', icon: Building2 },
    { id: 'notifications', label: 'Notifications', icon: Bell },
    { id: 'billing', label: 'Billing & Plans', icon: Wallet },
    { id: 'regional', label: 'Regional Data', icon: Globe },
    { id: 'security', label: 'Security & Access', icon: ShieldCheck },
  ];

  const renderSwitch = (enabled, onClick, label) => (
    <button
      type="button"
      role="switch"
      aria-checked={enabled}
      aria-label={label}
      onClick={onClick}
      className={`w-12 h-6 rounded-full relative transition-colors cursor-pointer shrink-0 focus:outline-none focus:ring-2 focus:ring-[#F5A623]/40 ${
        enabled ? 'bg-[#10B981]' : 'bg-slate-300'
      }`}
    >
      <div
        className={`absolute top-1 w-4 h-4 bg-white rounded-full shadow-sm transition-all ${
          enabled ? 'left-7' : 'left-1'
        }`}
      />
    </button>
  );

  return (
    <div className="space-y-6 max-w-5xl mx-auto pb-10">
      {/* ─── MIDNIGHT NAVY SETTINGS HERO HEADER ─── */}
      <div className="relative overflow-hidden rounded-2xl bg-gradient-to-br from-[#0B1424] via-[#101E32] to-[#13253E] p-5 sm:p-6 text-white shadow-xl border border-slate-800/80">
        <div
          className="pointer-events-none absolute -right-24 -top-24 h-64 w-64 rounded-full opacity-25 blur-3xl"
          style={{ background: 'radial-gradient(circle, #F5A623 0%, transparent 70%)' }}
          aria-hidden="true"
        />

        <div className="relative z-10 flex flex-col sm:flex-row sm:items-center justify-between gap-5">
          <div className="flex items-center gap-4 min-w-0">
            <div
              className={`w-14 h-14 sm:w-16 sm:h-16 rounded-2xl bg-gradient-to-tr ${settings.avatarColor} flex items-center justify-center font-display text-lg sm:text-xl font-extrabold ${
                isGoldAvatar ? 'text-[#0B1424]' : 'text-white'
              } shadow-lg ring-2 ring-white/20 shrink-0`}
            >
              {initials}
            </div>
            <div className="min-w-0 space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="font-display text-xl sm:text-2xl font-bold tracking-tight text-white truncate">
                  {t('settingsTitle')}
                </h1>
                <span className="inline-flex items-center gap-1 rounded-full bg-[#10B981]/15 border border-[#10B981]/30 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-300">
                  <span className="h-1.5 w-1.5 rounded-full bg-[#10B981]" />
                  {userRole}
                </span>
              </div>
              <p className="text-xs sm:text-sm text-slate-300 truncate">
                {displayName} &bull; {settings.email}
              </p>
              <p className="text-[11px] text-slate-400 hidden sm:block">{t('settingsSubtitle')}</p>
            </div>
          </div>

          <button
            type="button"
            onClick={handleSave}
            disabled={isSaving}
            className="inline-flex items-center justify-center gap-2 bg-gradient-to-r from-[#F5A623] to-[#FFC857] hover:brightness-105 text-[#0B1424] px-5 py-2.5 rounded-xl text-xs sm:text-sm font-bold transition-all shadow-lg shadow-amber-500/20 active:scale-95 cursor-pointer disabled:opacity-60 shrink-0 w-fit"
          >
            {isSaving ? <RefreshCw size={16} className="animate-spin" /> : <Save size={16} />}
            <span>{isSaving ? 'Saving...' : t('saveSettings')}</span>
          </button>
        </div>
      </div>

      {/* Feedback Banners */}
      {savedFeedback && (
        <div className="flex items-center gap-3 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs sm:text-sm font-medium text-emerald-800 shadow-sm">
          <CheckCircle2 className="text-[#10B981] shrink-0" size={18} />
          <span>{savedFeedback}</span>
        </div>
      )}

      {syncWarning && (
        <div className="flex items-center gap-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-2.5 text-xs font-medium text-amber-800">
          <AlertCircle className="text-[#F5A623] shrink-0" size={16} />
          <span>{syncWarning}</span>
        </div>
      )}

      {Object.keys(validationErrors).length > 0 && (
        <div className="flex items-center gap-3 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs sm:text-sm font-medium text-rose-800">
          <AlertCircle className="text-rose-600 shrink-0" size={18} />
          <span>Please fix the highlighted validation fields before saving.</span>
        </div>
      )}

      {/* Main Settings Card */}
      <Card className="p-0 overflow-hidden flex flex-col md:flex-row min-h-[580px] border-slate-200/90 shadow-sm">
        {/* Navigation Sidebar */}
        <div className="w-full md:w-64 bg-[#F5F7FB] border-b md:border-b-0 md:border-r border-slate-200 p-4 space-y-2 shrink-0">
          <div className="flex items-center justify-between px-2 mb-1">
            <p className="text-[11px] font-bold text-[#64748B] uppercase tracking-wider">Sections</p>
            {isLoadingRemote && (
              <span className="inline-flex items-center gap-1 text-[10px] font-medium text-[#64748B]">
                <RefreshCw size={10} className="animate-spin text-[#F5A623]" />
                <span>Syncing</span>
              </span>
            )}
          </div>

          <div className="flex md:flex-col gap-1.5 overflow-x-auto md:overflow-visible pb-1 md:pb-0">
            {tabs.map((tab) => {
              const Icon = tab.icon;
              const isActive = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  onClick={() => setActiveTab(tab.id)}
                  type="button"
                  className={`flex items-center gap-2.5 px-3.5 py-2.5 rounded-xl font-semibold text-xs sm:text-sm transition-all cursor-pointer shrink-0 md:w-full text-left ${
                    isActive
                      ? 'bg-[#0B1424] text-[#FFC857] shadow-sm'
                      : 'text-[#64748B] hover:bg-white hover:text-[#172033]'
                  }`}
                >
                  <Icon size={17} className={isActive ? 'text-[#F5A623]' : 'text-slate-400'} />
                  <span>{tab.label}</span>
                </button>
              );
            })}
          </div>

          <div className="hidden md:block pt-5 px-1">
            <div className="rounded-xl border border-slate-200/90 bg-white p-3.5 text-xs text-[#64748B] shadow-sm space-y-1">
              <p className="font-bold text-[#172033]">Synced Account Identity</p>
              <p className="text-[#10B981] font-semibold">{userRole}</p>
              <p className="text-[11px] text-[#64748B] truncate" title={settings.email}>
                {settings.email}
              </p>
            </div>
          </div>
        </div>

        {/* Content Area */}
        <div className="flex-1 p-5 sm:p-7 space-y-8 overflow-y-auto bg-white">
          {/* TAB 1: MY PROFILE */}
          {activeTab === 'profile' && (
            <div className="space-y-8">
              <div>
                <h3 className="font-display text-lg font-bold text-[#172033] border-b border-slate-200 pb-3 mb-6">
                  Profile Settings
                </h3>

                <div className="space-y-6">
                  {/* Avatar Picker */}
                  <div className="flex flex-col sm:flex-row sm:items-center gap-5 p-4 rounded-2xl bg-[#F5F7FB] border border-slate-200/80">
                    <div
                      className={`w-20 h-20 rounded-2xl bg-gradient-to-tr ${settings.avatarColor} flex items-center justify-center font-display text-2xl font-extrabold ${
                        isGoldAvatar ? 'text-[#0B1424]' : 'text-white'
                      } shadow-md shrink-0`}
                    >
                      {initials}
                    </div>
                    <div>
                      <p className="text-sm font-bold text-[#172033]">Avatar Style</p>
                      <div className="flex items-center gap-2.5 mt-2">
                        {AVATAR_COLORS.map((col) => (
                          <button
                            key={col.name}
                            type="button"
                            onClick={() => handleChange('avatarColor', col.gradient)}
                            className={`w-7 h-7 rounded-full bg-gradient-to-tr ${col.gradient} flex items-center justify-center transition-transform cursor-pointer ${
                              settings.avatarColor === col.gradient
                                ? 'ring-2 ring-offset-2 ring-[#0B1424] scale-110'
                                : 'opacity-80 hover:opacity-100'
                            }`}
                            title={col.name}
                          >
                            {settings.avatarColor === col.gradient && (
                              <Check size={12} className={col.gradient.includes('#F5A623') ? 'text-[#0B1424]' : 'text-white'} />
                            )}
                          </button>
                        ))}
                      </div>
                      <p className="text-xs text-[#64748B] mt-2">
                        Syncs live across Sidebar, Top Navbar, and Profile
                      </p>
                    </div>
                  </div>

                  {/* Form fields */}
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                    <div>
                      <label className="block text-xs font-bold text-[#172033] mb-1.5">Full Name</label>
                      <input
                        type="text"
                        value={settings.fullName}
                        onChange={(e) => handleChange('fullName', e.target.value)}
                        className={`w-full px-4 py-2.5 bg-[#F5F7FB] border rounded-xl text-sm text-[#172033] focus:bg-white focus:outline-none focus:ring-2 transition-colors ${
                          validationErrors.fullName
                            ? 'border-rose-400 focus:ring-rose-500/20 focus:border-rose-500'
                            : 'border-slate-200 focus:ring-[#F5A623]/25 focus:border-[#F5A623]'
                        }`}
                        placeholder="e.g. Solar User"
                      />
                      {validationErrors.fullName && (
                        <p className="mt-1 text-xs font-medium text-rose-600">{validationErrors.fullName}</p>
                      )}
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-[#172033] mb-1.5">Platform Role</label>
                      <input
                        type="text"
                        disabled
                        value={userRole}
                        className="w-full px-4 py-2.5 bg-slate-100 border border-slate-200 rounded-xl text-sm text-[#64748B] font-semibold cursor-not-allowed"
                      />
                    </div>
                    <div className="md:col-span-2">
                      <label className="block text-xs font-bold text-[#172033] mb-1.5">Email Address</label>
                      <input
                        type="email"
                        value={settings.email}
                        onChange={(e) => handleChange('email', e.target.value)}
                        className={`w-full px-4 py-2.5 bg-[#F5F7FB] border rounded-xl text-sm text-[#172033] focus:bg-white focus:outline-none focus:ring-2 transition-colors ${
                          validationErrors.email
                            ? 'border-rose-400 focus:ring-rose-500/20 focus:border-rose-500'
                            : 'border-slate-200 focus:ring-[#F5A623]/25 focus:border-[#F5A623]'
                        }`}
                        placeholder="e.g. user@solarsaas.com"
                      />
                      {validationErrors.email && (
                        <p className="mt-1 text-xs font-medium text-rose-600">{validationErrors.email}</p>
                      )}
                    </div>
                  </div>
                </div>
              </div>

              {/* Preferences Section */}
              <div>
                <h3 className="font-display text-lg font-bold text-[#172033] border-b border-slate-200 pb-3 mb-6">
                  User Preferences
                </h3>

                <div className="space-y-4">
                  {/* Language Preference Card */}
                  <div className="p-4 rounded-2xl border border-slate-200/90 bg-[#F5F7FB]">
                    <div className="flex items-center justify-between mb-3">
                      <div>
                        <div className="flex items-center gap-2">
                          <Globe className="w-4 h-4 text-[#F5A623]" />
                          <p className="font-bold text-sm text-[#172033]">{t('languageSelectLabel')}</p>
                          <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-[#0B1424] text-[#FFC857]">
                            Multilingual
                          </span>
                        </div>
                        <p className="text-xs text-[#64748B] mt-1">{t('languageSelectDesc')}</p>
                      </div>
                    </div>

                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 mt-2">
                      {supportedLanguages.map((lang) => {
                        const isSelected = lang.code === language;
                        return (
                          <button
                            key={lang.code}
                            type="button"
                            onClick={() => {
                              changeLanguage(lang.code);
                              setSettings((prev) => ({ ...prev, preferredLanguage: lang.code }));
                            }}
                            className={`flex flex-col items-center justify-center p-3 rounded-xl border text-center transition-all cursor-pointer ${
                              isSelected
                                ? 'border-[#F5A623] bg-[#0B1424] text-white font-bold shadow-md'
                                : 'border-slate-200 bg-white hover:border-slate-300 text-[#172033] font-medium'
                            }`}
                          >
                            <span className="text-xl mb-1">{lang.flag}</span>
                            <span className="text-sm font-semibold">{lang.native}</span>
                            <span className={`text-[11px] ${isSelected ? 'text-[#FFC857]' : 'text-[#64748B]'}`}>
                              ({lang.name})
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div className="flex items-center justify-between gap-4 p-4 rounded-xl border border-slate-200/80 bg-[#F5F7FB]/60">
                    <div>
                      <p className="font-semibold text-sm text-[#172033]">Use Metric System (m²)</p>
                      <p className="text-xs text-[#64748B]">Display rooftop area in square meters instead of square feet</p>
                    </div>
                    {renderSwitch(settings.useMetric, () => handleToggle('useMetric'), 'Use Metric System')}
                  </div>

                  <div className="flex items-center justify-between gap-4 p-4 rounded-xl border border-slate-200/80 bg-[#F5F7FB]/60">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="font-semibold text-sm text-[#172033]">Auto-Email Reports</p>
                        <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-emerald-50 text-[#10B981] border border-emerald-200">
                          PostgreSQL Synced
                        </span>
                      </div>
                      <p className="text-xs text-[#64748B] mt-0.5">
                        Automatically dispatch a PDF copy when generating solar feasibility proposals
                      </p>
                    </div>
                    {renderSwitch(settings.emailReports, () => handleToggle('emailReports'), 'Auto-Email Reports')}
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-4 p-4 rounded-xl border border-slate-200/80 bg-[#F5F7FB]/60">
                    <div>
                      <p className="font-semibold text-sm text-[#172033]">Default Electricity Tariff (₹/kWh)</p>
                      <p className="text-xs text-[#64748B]">Benchmark rate used to compute annual cost savings &amp; payback</p>
                      {validationErrors.electricityRate && (
                        <p className="mt-1 text-xs font-medium text-rose-600">{validationErrors.electricityRate}</p>
                      )}
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-bold text-[#172033]">₹</span>
                      <input
                        type="number"
                        step="0.5"
                        min="1"
                        max="50"
                        value={settings.electricityRate}
                        onChange={(e) => handleChange('electricityRate', parseFloat(e.target.value) || 0)}
                        className="w-24 px-3 py-1.5 bg-white border border-slate-200 rounded-xl text-sm text-right font-semibold text-[#172033] tabular-nums focus:outline-none focus:border-[#F5A623] focus:ring-2 focus:ring-[#F5A623]/20"
                      />
                    </div>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* TAB 2: ORGANIZATION */}
          {activeTab === 'organization' && (
            <div className="space-y-6">
              <h3 className="font-display text-lg font-bold text-[#172033] border-b border-slate-200 pb-3 mb-6">
                Organization Profile
              </h3>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                <div>
                  <label className="block text-xs font-bold text-[#172033] mb-1.5">Company / Enterprise Name</label>
                  <input
                    type="text"
                    value={settings.orgName}
                    onChange={(e) => handleChange('orgName', e.target.value)}
                    className="w-full px-4 py-2.5 bg-[#F5F7FB] border border-slate-200 rounded-xl text-sm text-[#172033] focus:bg-white focus:outline-none focus:border-[#F5A623] focus:ring-2 focus:ring-[#F5A623]/20"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-[#172033] mb-1.5">Industry / Sector</label>
                  <select
                    value={settings.industry}
                    onChange={(e) => handleChange('industry', e.target.value)}
                    className="w-full px-4 py-2.5 bg-[#F5F7FB] border border-slate-200 rounded-xl text-sm text-[#172033] focus:bg-white focus:outline-none focus:border-[#F5A623] focus:ring-2 focus:ring-[#F5A623]/20"
                  >
                    <option>Solar EPC &amp; Rooftop Installer</option>
                    <option>Commercial &amp; Industrial Real Estate</option>
                    <option>Energy Efficiency Consultancy</option>
                    <option>Residential Solar Integrator</option>
                    <option>Academic &amp; Research Institution</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-bold text-[#172033] mb-1.5">Team Size</label>
                  <select
                    value={settings.orgSize}
                    onChange={(e) => handleChange('orgSize', e.target.value)}
                    className="w-full px-4 py-2.5 bg-[#F5F7FB] border border-slate-200 rounded-xl text-sm text-[#172033] focus:bg-white focus:outline-none focus:border-[#F5A623] focus:ring-2 focus:ring-[#F5A623]/20"
                  >
                    <option>1-10 employees</option>
                    <option>11-50 employees</option>
                    <option>51-200 employees</option>
                    <option>200+ enterprise</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-bold text-[#172033] mb-1.5">Headquarters City / State</label>
                  <input
                    type="text"
                    value={settings.orgLocation}
                    onChange={(e) => handleChange('orgLocation', e.target.value)}
                    className="w-full px-4 py-2.5 bg-[#F5F7FB] border border-slate-200 rounded-xl text-sm text-[#172033] focus:bg-white focus:outline-none focus:border-[#F5A623] focus:ring-2 focus:ring-[#F5A623]/20"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-[#172033] mb-1.5">GSTIN / Tax ID</label>
                  <input
                    type="text"
                    value={settings.taxId}
                    onChange={(e) => handleChange('taxId', e.target.value)}
                    className="w-full px-4 py-2.5 bg-[#F5F7FB] border border-slate-200 rounded-xl text-sm text-[#172033] font-mono focus:bg-white focus:outline-none focus:border-[#F5A623] focus:ring-2 focus:ring-[#F5A623]/20"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-[#172033] mb-1.5">Website</label>
                  <input
                    type="text"
                    value={settings.website}
                    onChange={(e) => handleChange('website', e.target.value)}
                    className="w-full px-4 py-2.5 bg-[#F5F7FB] border border-slate-200 rounded-xl text-sm text-[#172033] focus:bg-white focus:outline-none focus:border-[#F5A623] focus:ring-2 focus:ring-[#F5A623]/20"
                  />
                </div>
              </div>
            </div>
          )}

          {/* TAB 3: NOTIFICATIONS */}
          {activeTab === 'notifications' && (
            <div className="space-y-6">
              <h3 className="font-display text-lg font-bold text-[#172033] border-b border-slate-200 pb-3 mb-6">
                Notification Preferences
              </h3>

              <div className="space-y-4">
                <div className="flex items-center justify-between gap-4 p-4 rounded-xl border border-slate-200/80 bg-[#F5F7FB]/60">
                  <div>
                    <p className="font-semibold text-sm text-[#172033]">Solar Analysis Alerts</p>
                    <p className="text-xs text-[#64748B]">Receive instant email confirmations when a rooftop simulation finishes</p>
                  </div>
                  {renderSwitch(
                    settings.notifyAnalysisComplete,
                    () => handleToggle('notifyAnalysisComplete'),
                    'Solar Analysis Alerts'
                  )}
                </div>

                <div className="flex items-center justify-between gap-4 p-4 rounded-xl border border-slate-200/80 bg-[#F5F7FB]/60">
                  <div>
                    <p className="font-semibold text-sm text-[#172033]">Monthly Executive Summary</p>
                    <p className="text-xs text-[#64748B]">Detailed periodic breakdown of energy generated, CO₂ reduced, and payback</p>
                  </div>
                  {renderSwitch(
                    settings.notifyMonthlySummary,
                    () => handleToggle('notifyMonthlySummary'),
                    'Monthly Executive Summary'
                  )}
                </div>

                <div className="flex items-center justify-between gap-4 p-4 rounded-xl border border-slate-200/80 bg-[#F5F7FB]/60">
                  <div>
                    <p className="font-semibold text-sm text-[#172033]">Solar Irradiance Weather Spikes</p>
                    <p className="text-xs text-[#64748B]">Alerts for peak solar irradiance windows based on NASA POWER forecasting</p>
                  </div>
                  {renderSwitch(
                    settings.notifyHighIrradiance,
                    () => handleToggle('notifyHighIrradiance'),
                    'Solar Irradiance Weather Spikes'
                  )}
                </div>

                <div className="flex items-center justify-between gap-4 p-4 rounded-xl border border-slate-200/80 bg-[#F5F7FB]/60">
                  <div>
                    <p className="font-semibold text-sm text-[#172033]">Security &amp; Sign-in Activity</p>
                    <p className="text-xs text-[#64748B]">Receive security alerts when logins occur from unrecognized browsers</p>
                  </div>
                  {renderSwitch(
                    settings.notifySecurity,
                    () => handleToggle('notifySecurity'),
                    'Security & Sign-in Activity'
                  )}
                </div>
              </div>
            </div>
          )}

          {/* TAB 4: BILLING & PLANS */}
          {activeTab === 'billing' && (
            <div className="space-y-6">
              <h3 className="font-display text-lg font-bold text-[#172033] border-b border-slate-200 pb-3 mb-6">
                Subscription &amp; Usage
              </h3>

              {/* Midnight Navy Plan Card */}
              <div className="rounded-2xl border border-slate-800 bg-gradient-to-br from-[#0B1424] via-[#101E32] to-[#13253E] p-6 text-white shadow-lg">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div>
                    <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[11px] font-bold uppercase tracking-wider bg-[#F5A623] text-[#0B1424]">
                      <Sparkles size={12} />
                      {user?.role === 'ROLE_ADMIN' ? 'Enterprise License' : 'Pro Tier Active'}
                    </span>
                    <h4 className="font-display text-xl font-bold text-white mt-2.5">
                      SolarScope Professional Platform
                    </h4>
                    <p className="text-xs sm:text-sm text-slate-300 mt-0.5">
                      Full satellite rooftop mapping, shading simulation, and PDF reports
                    </p>
                  </div>
                  <div className="sm:text-right">
                    <p className="text-2xl font-black text-[#FFC857] tabular-nums">
                      ₹0 <span className="text-xs font-normal text-slate-300">/ workspace</span>
                    </p>
                    <p className="text-xs text-[#10B981] font-semibold mt-0.5">All features unlocked</p>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 mt-6 pt-5 border-t border-slate-700/70">
                  <div>
                    <p className="text-[11px] text-slate-400">Analyses Quota</p>
                    <p className="text-base font-bold text-white mt-0.5">Unlimited</p>
                  </div>
                  <div>
                    <p className="text-[11px] text-slate-400">Weather API Queries</p>
                    <p className="text-base font-bold text-white mt-0.5">Active (Open-Meteo &amp; PVGIS)</p>
                  </div>
                  <div>
                    <p className="text-[11px] text-slate-400">Report Exports</p>
                    <p className="text-base font-bold text-[#10B981] mt-0.5">Full Resolution PDF</p>
                  </div>
                </div>
              </div>

              {/* Billing Records */}
              <div>
                <h4 className="font-display font-bold text-[#172033] mb-3">Account Billing Statements</h4>
                <div className="overflow-x-auto rounded-xl border border-slate-200">
                  <table className="w-full text-left text-sm">
                    <thead className="bg-[#F5F7FB] text-[11px] uppercase text-[#64748B] font-bold border-b border-slate-200">
                      <tr>
                        <th className="px-4 py-3">Invoice ID</th>
                        <th className="px-4 py-3">Billing Date</th>
                        <th className="px-4 py-3">Amount</th>
                        <th className="px-4 py-3 text-right">Status</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 text-[#172033]">
                      <tr>
                        <td className="px-4 py-3 font-mono text-xs font-bold">INV-2026-003</td>
                        <td className="px-4 py-3 text-xs text-[#64748B]">Sept 1, 2026</td>
                        <td className="px-4 py-3 font-semibold tabular-nums">₹4,999.00</td>
                        <td className="px-4 py-3 text-right">
                          <span className="px-2.5 py-0.5 rounded-full text-xs font-bold bg-emerald-50 text-[#10B981] border border-emerald-200">
                            Paid
                          </span>
                        </td>
                      </tr>
                      <tr>
                        <td className="px-4 py-3 font-mono text-xs font-bold">INV-2026-002</td>
                        <td className="px-4 py-3 text-xs text-[#64748B]">Aug 1, 2026</td>
                        <td className="px-4 py-3 font-semibold tabular-nums">₹4,999.00</td>
                        <td className="px-4 py-3 text-right">
                          <span className="px-2.5 py-0.5 rounded-full text-xs font-bold bg-emerald-50 text-[#10B981] border border-emerald-200">
                            Paid
                          </span>
                        </td>
                      </tr>
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}

          {/* TAB 5: REGIONAL & SOLAR DATA */}
          {activeTab === 'regional' && (
            <div className="space-y-6">
              <h3 className="font-display text-lg font-bold text-[#172033] border-b border-slate-200 pb-3 mb-6">
                Regional &amp; Solar Constants
              </h3>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                <div>
                  <label className="block text-xs font-bold text-[#172033] mb-1.5">Default Location Preset</label>
                  <input
                    type="text"
                    value={settings.defaultLocation}
                    onChange={(e) => handleChange('defaultLocation', e.target.value)}
                    className="w-full px-4 py-2.5 bg-[#F5F7FB] border border-slate-200 rounded-xl text-sm text-[#172033] focus:bg-white focus:outline-none focus:border-[#F5A623] focus:ring-2 focus:ring-[#F5A623]/20"
                  />
                  <p className="text-xs text-[#64748B] mt-1">Starting center for Map Selection screen</p>
                </div>

                <div>
                  <label className="block text-xs font-bold text-[#172033] mb-1.5">Default Currency</label>
                  <select
                    value={settings.currency}
                    onChange={(e) => handleChange('currency', e.target.value)}
                    className="w-full px-4 py-2.5 bg-[#F5F7FB] border border-slate-200 rounded-xl text-sm text-[#172033] focus:bg-white focus:outline-none focus:border-[#F5A623] focus:ring-2 focus:ring-[#F5A623]/20"
                  >
                    <option>INR (₹)</option>
                    <option>USD ($)</option>
                    <option>EUR (€)</option>
                    <option>GBP (£)</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-bold text-[#172033] mb-1.5">Solar Irradiance Database Model</label>
                  <select
                    value={settings.irradianceModel}
                    onChange={(e) => handleChange('irradianceModel', e.target.value)}
                    className="w-full px-4 py-2.5 bg-[#F5F7FB] border border-slate-200 rounded-xl text-sm text-[#172033] focus:bg-white focus:outline-none focus:border-[#F5A623] focus:ring-2 focus:ring-[#F5A623]/20"
                  >
                    <option>NASA POWER &amp; Global Solar Atlas (GSA)</option>
                    <option>NREL PVWatts v8</option>
                    <option>PVGIS European &amp; Mediterranean</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-bold text-[#172033] mb-1.5">Grid Emission Factor (kg CO₂ / kWh)</label>
                  <input
                    type="number"
                    step="0.01"
                    value={settings.emissionFactor}
                    onChange={(e) => handleChange('emissionFactor', parseFloat(e.target.value) || 0)}
                    className="w-full px-4 py-2.5 bg-[#F5F7FB] border border-slate-200 rounded-xl text-sm text-[#172033] tabular-nums focus:bg-white focus:outline-none focus:border-[#F5A623] focus:ring-2 focus:ring-[#F5A623]/20"
                  />
                  <p className="text-xs text-[#64748B] mt-1">India Central Electricity Authority (CEA) benchmark: 0.82</p>
                </div>

                <div>
                  <label className="block text-xs font-bold text-[#172033] mb-1.5">Standard Panel Capacity (Watts)</label>
                  <input
                    type="number"
                    step="20"
                    value={settings.defaultPanelWattage}
                    onChange={(e) => handleChange('defaultPanelWattage', parseInt(e.target.value, 10) || 400)}
                    className="w-full px-4 py-2.5 bg-[#F5F7FB] border border-slate-200 rounded-xl text-sm text-[#172033] tabular-nums focus:bg-white focus:outline-none focus:border-[#F5A623] focus:ring-2 focus:ring-[#F5A623]/20"
                  />
                  {validationErrors.defaultPanelWattage && (
                    <p className="mt-1 text-xs font-medium text-rose-600">{validationErrors.defaultPanelWattage}</p>
                  )}
                  <p className="text-xs text-[#64748B] mt-1">Default monocrystalline panel size used in layout calculation</p>
                </div>
              </div>
            </div>
          )}

          {/* TAB 6: SECURITY & SESSIONS */}
          {activeTab === 'security' && (
            <div className="space-y-8">
              <div>
                <h3 className="font-display text-lg font-bold text-[#172033] border-b border-slate-200 pb-3 mb-6">
                  Security &amp; Authentication
                </h3>

                {passwordFeedback.message && (
                  <div
                    className={`mb-6 rounded-xl border px-4 py-3 text-xs sm:text-sm font-medium flex items-center gap-2 ${
                      passwordFeedback.type === 'success'
                        ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                        : 'border-rose-200 bg-rose-50 text-rose-800'
                    }`}
                  >
                    {passwordFeedback.type === 'success' ? (
                      <CheckCircle2 size={16} className="text-[#10B981] shrink-0" />
                    ) : (
                      <AlertCircle size={16} className="text-rose-600 shrink-0" />
                    )}
                    <span>{passwordFeedback.message}</span>
                  </div>
                )}

                <form onSubmit={handlePasswordUpdate} className="space-y-4 max-w-lg">
                  <div>
                    <label className="block text-xs font-bold text-[#172033] mb-1">Current Password</label>
                    <input
                      type="password"
                      value={passwordState.current}
                      onChange={(e) => setPasswordState({ ...passwordState, current: e.target.value })}
                      className="w-full px-4 py-2.5 bg-[#F5F7FB] border border-slate-200 rounded-xl text-sm focus:bg-white focus:outline-none focus:border-[#F5A623] focus:ring-2 focus:ring-[#F5A623]/20"
                      placeholder="••••••••"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-[#172033] mb-1">New Password</label>
                    <input
                      type="password"
                      value={passwordState.newPass}
                      onChange={(e) => setPasswordState({ ...passwordState, newPass: e.target.value })}
                      className="w-full px-4 py-2.5 bg-[#F5F7FB] border border-slate-200 rounded-xl text-sm focus:bg-white focus:outline-none focus:border-[#F5A623] focus:ring-2 focus:ring-[#F5A623]/20"
                      placeholder="At least 6 characters"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-[#172033] mb-1">Confirm New Password</label>
                    <input
                      type="password"
                      value={passwordState.confirmPass}
                      onChange={(e) => setPasswordState({ ...passwordState, confirmPass: e.target.value })}
                      className="w-full px-4 py-2.5 bg-[#F5F7FB] border border-slate-200 rounded-xl text-sm focus:bg-white focus:outline-none focus:border-[#F5A623] focus:ring-2 focus:ring-[#F5A623]/20"
                      placeholder="Repeat new password"
                    />
                  </div>

                  <button
                    type="submit"
                    className="inline-flex items-center gap-2 bg-[#0B1424] hover:bg-[#101E32] text-[#FFC857] px-4 py-2.5 rounded-xl text-xs sm:text-sm font-bold transition-colors mt-2 cursor-pointer"
                  >
                    <KeyRound size={15} />
                    <span>Update Password</span>
                  </button>
                </form>
              </div>

              {/* 2FA Section */}
              <div className="pt-4 border-t border-slate-200">
                <div className="flex items-center justify-between gap-4 p-4 rounded-xl border border-slate-200/80 bg-[#F5F7FB]/60">
                  <div className="flex items-start gap-3">
                    <div className="p-2 rounded-xl bg-[#0B1424] text-[#FFC857] mt-0.5 shrink-0">
                      <Smartphone size={18} />
                    </div>
                    <div>
                      <p className="font-semibold text-sm text-[#172033]">Two-Factor Authentication (2FA)</p>
                      <p className="text-xs text-[#64748B]">Require an authenticator app code on login for heightened security</p>
                    </div>
                  </div>
                  {renderSwitch(
                    settings.twoFactorEnabled,
                    () => handleToggle('twoFactorEnabled'),
                    'Two-Factor Authentication'
                  )}
                </div>
              </div>

              {/* Active Sessions */}
              <div className="pt-4 border-t border-slate-200">
                <h4 className="font-display font-bold text-[#172033] mb-3">Active Browser Session</h4>
                <div className="rounded-xl border border-slate-200 divide-y divide-slate-100">
                  <div className="p-4 flex items-center justify-between gap-3">
                    <div className="flex items-center gap-3">
                      <div className="p-2 rounded-xl bg-emerald-50 text-[#10B981]">
                        <Laptop size={18} />
                      </div>
                      <div>
                        <p className="text-sm font-semibold text-[#172033]">Current Authenticated Browser Session</p>
                        <p className="text-xs text-[#64748B]">JWT Bearer Session &bull; Active Now</p>
                      </div>
                    </div>
                    <span className="px-2.5 py-0.5 rounded-full text-xs font-bold bg-emerald-50 text-[#10B981] border border-emerald-200 shrink-0">
                      This Device
                    </span>
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>
      </Card>
    </div>
  );
};

const Settings = () => {
  const { user, updateUser } = useAuth();
  return <SettingsPanel key={user?.email || 'guest'} user={user} updateUser={updateUser} />;
};

export default Settings;

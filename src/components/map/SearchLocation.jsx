import React from 'react';
import { AlertCircle, Navigation, Search } from 'lucide-react';
import { useLanguage } from '../../context/LanguageContext';

const SearchLocation = ({
  query,
  onQueryChange,
  onSearch,
  onUseMyLocation,
  isSearching,
  isLocating,
  error,
}) => {
  const { t } = useLanguage();

  return (
    <div className="space-y-3.5">
      <div className="flex items-center justify-between">
        <h3 className="font-display text-xs font-bold uppercase tracking-[0.12em] text-[#172033]">
          {t('locationSearch')}
        </h3>
        <span className="rounded-full bg-amber-50 px-2 py-0.5 text-[10px] font-semibold text-amber-800 ring-1 ring-amber-200/70">
          Geocoding
        </span>
      </div>

      <form onSubmit={onSearch} className="space-y-2.5">
        <div className="group relative">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#64748B] transition-colors group-focus-within:text-[#F5A623]" />
          <input
            type="text"
            placeholder={t('searchLocationPlaceholder')}
            className="w-full rounded-xl border border-slate-200/90 bg-[#F5F7FB] py-2.5 pl-10 pr-4 text-sm text-[#172033] transition-all placeholder:text-[#64748B] focus:border-[#F5A623] focus:bg-white focus:outline-none focus:ring-4 focus:ring-[#F5A623]/15"
            value={query}
            onChange={(event) => onQueryChange(event.target.value)}
          />
        </div>

        <div className="grid grid-cols-2 gap-2">
          <button
            type="submit"
            disabled={isSearching}
            className="flex cursor-pointer items-center justify-center rounded-xl bg-[#0B1424] px-3 py-2.5 text-xs font-bold text-white shadow-sm transition-all hover:bg-[#101E32] disabled:cursor-not-allowed disabled:opacity-65"
          >
            {isSearching ? t('searchingLocation') : t('searchLocationBtn')}
          </button>

          <button
            type="button"
            onClick={onUseMyLocation}
            disabled={isLocating}
            className="flex cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-slate-200/90 bg-[#F5F7FB] px-3 py-2.5 text-xs font-semibold text-[#172033] transition-all hover:border-[#F5A623]/50 hover:bg-white disabled:cursor-not-allowed disabled:opacity-65"
          >
            <Navigation size={14} className="text-[#F5A623]" />
            <span className="truncate">{isLocating ? t('detectingLocation') : t('myLocationBtn')}</span>
          </button>
        </div>
      </form>

      {error && (
        <div className="flex items-start gap-2 rounded-xl border border-rose-200/80 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-700">
          <AlertCircle size={15} className="mt-0.5 shrink-0 text-rose-500" />
          <span>{error}</span>
        </div>
      )}
    </div>
  );
};

export default SearchLocation;

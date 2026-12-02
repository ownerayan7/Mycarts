import React, { useEffect, useRef } from 'react';
import { ChevronLeft, ChevronRight, Globe } from 'lucide-react';
import type { Language } from '../types';
import { t, tr } from '../i18n';
import { INDIAN_LANGUAGES } from '../locales/indianLanguages';

interface LanguageBarProps {
  language: Language;
  onChange: (lang: Language) => void;
  variant?: 'header' | 'compact';
  className?: string;
}

export const LanguageBar: React.FC<LanguageBarProps> = ({
  language,
  onChange,
  variant = 'header',
  className = '',
}) => {
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const activeBtnRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    const container = scrollRef.current;
    const btn = activeBtnRef.current;
    if (!container || !btn) return;
    const targetLeft = Math.max(
      0,
      btn.offsetLeft - container.clientWidth / 2 + btn.clientWidth / 2
    );
    container.scrollTo({
      left: targetLeft,
      behavior: 'smooth',
    });
  }, [language]);

  const scrollByAmount = (dir: -1 | 1) => {
    const container = scrollRef.current;
    if (!container) return;
    const step = Math.max(140, container.clientWidth);
    container.scrollBy({ left: dir * step, behavior: 'smooth' });
  };

  const isCompact = variant === 'compact';

  return (
    <div
      role="group"
      aria-label={t(language, 'languageSetting')}
      className={`inline-flex items-center rounded-xl bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 max-w-full min-w-0 p-1 gap-1 ${className}`}
    >
      <Globe
        className={`text-blue-700 dark:text-blue-400 shrink-0 ${
          isCompact ? 'w-3.5 h-3.5 ml-1' : 'w-3.5 h-3.5 ml-1'
        }`}
      />

      {/* Scroll Left Button */}
      <button
        type="button"
        onClick={() => scrollByAmount(-1)}
        aria-label={tr(language, 'বামে ভাষা দেখুন', 'Scroll languages left', 'बाईं ओर भाषाएं देखें')}
        className="p-1.5 rounded-lg text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white hover:bg-slate-200/70 dark:hover:bg-slate-700 shrink-0 cursor-pointer"
      >
        <ChevronLeft className="w-3.5 h-3.5" />
      </button>

      {/* Unified Horizontal Scroll Track: ALL 24 Languages, 2 Visible at a Time */}
      <div
        ref={scrollRef}
        className={`grid grid-flow-col auto-cols-[calc(50%-3px)] gap-1.5 overflow-x-auto overflow-y-hidden min-w-0 scroll-smooth snap-x snap-mandatory pt-0.5 pb-2.5 [scrollbar-width:thin] [scrollbar-color:#94a3b8_transparent] [&::-webkit-scrollbar]:h-1.5 [&::-webkit-scrollbar-track]:bg-slate-200/50 dark:[&::-webkit-scrollbar-track]:bg-slate-700/40 [&::-webkit-scrollbar-track]:rounded-full [&::-webkit-scrollbar-thumb]:rounded-full [&::-webkit-scrollbar-thumb]:bg-slate-400 dark:[&::-webkit-scrollbar-thumb]:bg-slate-500 ${
          isCompact
            ? 'w-[192px] sm:w-[236px]'
            : 'w-[176px] sm:w-[228px]'
        }`}
      >
        {INDIAN_LANGUAGES.map((opt) => {
          const isActive = language === opt.code;
          return (
            <button
              key={opt.code}
              ref={isActive ? activeBtnRef : undefined}
              type="button"
              onClick={() => onChange(opt.code)}
              title={`${opt.englishName} — ${opt.states}`}
              className={`snap-start min-h-[32px] px-2 py-1 rounded-lg text-[11px] transition-colors cursor-pointer whitespace-nowrap truncate text-center flex items-center justify-center ${
                isActive
                  ? 'bg-blue-700 text-white shadow-xs font-bold'
                  : 'bg-white/90 dark:bg-slate-900/80 text-slate-700 dark:text-slate-200 font-semibold border border-slate-200/90 dark:border-slate-700 hover:border-blue-400 dark:hover:border-blue-500 hover:text-blue-700 dark:hover:text-blue-300'
              }`}
            >
              <span className="truncate">{opt.shortLabel || opt.label}</span>
            </button>
          );
        })}
      </div>

      {/* Scroll Right Button */}
      <button
        type="button"
        onClick={() => scrollByAmount(1)}
        aria-label={tr(language, 'ডানে ভাষা দেখুন', 'Scroll languages right', 'दाईं ओर भाषाएं देखें')}
        className="p-1.5 rounded-lg text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white hover:bg-slate-200/70 dark:hover:bg-slate-700 shrink-0 cursor-pointer"
      >
        <ChevronRight className="w-3.5 h-3.5" />
      </button>
    </div>
  );
};


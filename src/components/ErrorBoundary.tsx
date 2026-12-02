import React from 'react';
import { tr } from '../i18n';
import { isValidLanguage } from '../locales/indianLanguages';
import type { Language } from '../types';

function getStoredLanguage(): Language {
  try {
    const saved = localStorage.getItem('velo_language');
    if (isValidLanguage(saved)) return saved;
  } catch {
    // ignore
  }
  return 'bn';
}

interface ErrorBoundaryState {
  hasError: boolean;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false };
  }

  static getDerivedStateFromError(): ErrorBoundaryState {
    return { hasError: true };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo) {
    console.error('Application boundary caught error:', error, info.componentStack);
  }

  render() {
    if (this.state.hasError) {
      const lang = getStoredLanguage();
      return (
        <div className="min-h-screen flex items-center justify-center bg-slate-50 dark:bg-slate-950 px-4">
          <div className="max-w-md w-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 text-center space-y-4 shadow-sm">
            <h1 className="text-lg font-bold text-slate-900 dark:text-slate-100">
              {tr(lang, 'কিছু একটা সমস্যা হয়েছে', 'Something went wrong', 'कुछ गलत हो गया है')}
            </h1>
            <p className="text-xs text-slate-600 dark:text-slate-400">
              {tr(
                lang,
                'একটি সাময়িক সমস্যা হয়েছে। অনুগ্রহ করে পেজটি রিলোড করুন।',
                'A temporary issue occurred. Please reload the page.',
                'एक अस्थायी समस्या हुई है। कृपया पेज रीलोड करें।'
              )}
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="px-4 py-2 bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold rounded-xl cursor-pointer"
            >
              {tr(lang, 'অ্যাপ রিলোড করুন', 'Reload App', 'ऐप रीलोड करें')}
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

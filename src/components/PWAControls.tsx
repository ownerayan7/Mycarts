import React, { useEffect, useState } from 'react';
import type { Language } from '../types';
import { tr } from '../i18n';
import { Download, WifiOff, X, Share } from 'lucide-react';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

export function useOnlineStatus(): boolean {
  const [isOnline, setIsOnline] = useState(() =>
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );

  useEffect(() => {
    const goOnline = () => setIsOnline(true);
    const goOffline = () => setIsOnline(false);
    window.addEventListener('online', goOnline);
    window.addEventListener('offline', goOffline);
    return () => {
      window.removeEventListener('online', goOnline);
      window.removeEventListener('offline', goOffline);
    };
  }, []);

  return isOnline;
}

export const OfflineIndicator: React.FC<{ language: Language }> = ({ language }) => {
  const isOnline = useOnlineStatus();
  if (isOnline) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="bg-amber-50 dark:bg-amber-950/60 border-b border-amber-200 dark:border-amber-800 text-amber-950 dark:text-amber-200 px-4 py-2 text-xs font-semibold text-center flex items-center justify-center gap-2"
    >
      <WifiOff className="w-3.5 h-3.5 text-amber-700 dark:text-amber-400 shrink-0" />
      <span>
        {tr(
          language,
          'অফলাইন মোড চালু · সেভ করা দোকান, প্রোডাক্ট ও হিস্ট্রি দেখানো হচ্ছে',
          'Offline mode · Showing saved shops, products & history',
          'ऑफ़लाइन मोड · सेव की गई दुकानें और प्रोडक्ट दिखाए जा रहे हैं'
        )}
      </span>
    </div>
  );
};

export const PWAInstallButton: React.FC<{
  language: Language;
  variant?: 'header' | 'menu' | 'footer';
}> = ({ language, variant = 'header' }) => {
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [isInstalled, setIsInstalled] = useState(false);
  const [isIOS, setIsIOS] = useState(false);
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  useEffect(() => {
    if (
      window.matchMedia('(display-mode: standalone)').matches ||
      (window.navigator as any).standalone === true
    ) {
      setIsInstalled(true);
      return;
    }

    const ua = navigator.userAgent;
    setIsIOS(/iPad|iPhone|iPod/.test(ua) && !(window as any).MSStream);

    const onBeforeInstall = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e as BeforeInstallPromptEvent);
    };
    const onAppInstalled = () => {
      setIsInstalled(true);
      setDeferredPrompt(null);
    };

    window.addEventListener('beforeinstallprompt', onBeforeInstall);
    window.addEventListener('appinstalled', onAppInstalled);
    return () => {
      window.removeEventListener('beforeinstallprompt', onBeforeInstall);
      window.removeEventListener('appinstalled', onAppInstalled);
    };
  }, []);

  if (isInstalled || (!deferredPrompt && !isIOS)) {
    return null;
  }

  const handleInstall = async () => {
    if (isIOS && !deferredPrompt) {
      setShowIOSGuide(true);
      return;
    }
    if (!deferredPrompt) return;
    await deferredPrompt.prompt();
    const { outcome } = await deferredPrompt.userChoice;
    if (outcome === 'accepted') {
      setIsInstalled(true);
    }
    setDeferredPrompt(null);
  };

  const label = tr(language, 'অ্যাপ ইনস্টল', 'Install App', 'ऐप इंस्टॉल');

  return (
    <>
      {variant === 'header' && (
        <button
          type="button"
          onClick={handleInstall}
          className="hidden sm:inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-blue-700 dark:text-blue-300 bg-blue-50 dark:bg-blue-950/60 hover:bg-blue-100 dark:hover:bg-blue-900/60 border border-blue-200 dark:border-blue-800 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Download className="w-3.5 h-3.5" />
          <span>{label}</span>
        </button>
      )}
      {variant === 'menu' && (
        <button
          type="button"
          onClick={handleInstall}
          className="flex items-center gap-2 w-full text-left px-3 py-2.5 text-sm font-semibold text-blue-700 dark:text-blue-300 bg-blue-50 dark:bg-blue-950/60 rounded-lg hover:bg-blue-100 dark:hover:bg-blue-900/60"
        >
          <Download className="w-4 h-4 shrink-0" />
          <span>
            {label} ({tr(language, 'অফলাইন অ্যাপ', 'Offline App', 'ऑफ़लाइन ऐप')})
          </span>
        </button>
      )}
      {variant === 'footer' && (
        <button
          type="button"
          onClick={handleInstall}
          className="inline-flex items-center gap-1.5 font-semibold text-blue-700 dark:text-blue-400 hover:underline whitespace-nowrap cursor-pointer"
        >
          <Download className="w-3.5 h-3.5" />
          <span>{label}</span>
        </button>
      )}

      {showIOSGuide && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 bg-slate-900/60 dark:bg-black/70 flex items-end sm:items-center justify-center p-4"
        >
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl max-w-sm w-full p-5 space-y-4 shadow-xl">
            <div className="flex items-center justify-between gap-3">
              <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                {tr(
                  language,
                  'হোম স্ক্রিনে Mycarts ইনস্টল করুন',
                  'Install Mycarts on Home Screen',
                  'होम स्क्रीन पर Mycarts इंस्टॉल करें'
                )}
              </h3>
              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
                aria-label={tr(language, 'বন্ধ করুন', 'Close', 'बंद करें')}
                className="p-1.5 text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white rounded-lg"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <ol className="space-y-2 text-xs text-slate-700 dark:text-slate-300 list-decimal pl-4">
              <li>
                {language === 'bn' ? (
                  <>
                    নিচের Share আইকন (<Share className="w-3.5 h-3.5 inline text-blue-700 dark:text-blue-400" />) ট্যাপ করুন
                  </>
                ) : language === 'hi' ? (
                  <>
                    Safari में Share बटन (<Share className="w-3.5 h-3.5 inline text-blue-700 dark:text-blue-400" />) पर टैप करें
                  </>
                ) : (
                  <>
                    Tap the Share button (<Share className="w-3.5 h-3.5 inline text-blue-700 dark:text-blue-400" />) in Safari
                  </>
                )}
              </li>
              <li>
                {tr(
                  language,
                  '"Add to Home Screen" সিলেক্ট করে Add চাপুন',
                  'Select "Add to Home Screen" and tap Add',
                  '"Add to Home Screen" चुनें और Add पर टैप करें'
                )}
              </li>
            </ol>
            <button
              type="button"
              onClick={() => setShowIOSGuide(false)}
              className="w-full py-2.5 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-xl"
            >
              {tr(language, 'বুঝেছি', 'Got it', 'समझ गया')}
            </button>
          </div>
        </div>
      )}
    </>
  );
};

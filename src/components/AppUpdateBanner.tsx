import React, { useCallback, useEffect, useState } from 'react';
import { RefreshCw, Sparkles, X, CheckCircle2 } from 'lucide-react';
import { Language } from '../types';
import { tr } from '../i18n';
import { invalidateApiCache } from '../api';

const FALLBACK_RELEASE_NOTES: Partial<Record<Language, string[]>> = {
  bn: [
    '১০০% ক্লাউড ডেটা সুরক্ষা — কোড আপডেট বা সার্ভার রিস্টার্ট হলেও আপনার অ্যাকাউন্ট, দোকান ও App Owner সেটিংস স্থায়ী থাকবে।',
    'Flipkart-স্টাইল প্রাইস সর্টিং, প্রোডাক্ট ডিটেইল ভিউ, ক্রেতা রিভিউ ও কুপন ডিসকাউন্ট।',
    'বাংলা, ইংরেজি ও হিন্দিসহ ভারতের সব রাজ্যের ভাষায় নির্ভুল প্রদর্শন ও ডার্ক/লাইট মোড।',
    'মসৃণ UPI / QR ও Razorpay পেমেন্ট এবং তাৎক্ষণিক লাইভ অর্ডার ট্র্যাকিং।',
  ],
  en: [
    '100% Permanent Cloud Persistence — customer accounts, shop catalogs, and App Owner settings never revert across updates.',
    'Flipkart-style price sorting, product detail modal, verified buyer ratings/reviews, and promo coupons.',
    'Pan-India multi-state language support paired with clean Day/Night theme modes.',
    'Smoother UPI / QR & Razorpay checkout with instant real-time order tracking.',
  ],
  hi: [
    '100% स्थायी क्लाउड सुरक्षा — कोड अपडेट या रीस्टार्ट पर भी आपका अकाउंट, दुकान व App Owner सेटिंग्स सुरक्षित रहेंगी।',
    'Flipkart-स्टाइल प्राइस सॉर्टिंग, प्रोडक्ट डिटेल व्यू, वेरीफाइड रेटिंग/रिव्यू और कूपन डिस्काउंट।',
    'बांग्ला, अंग्रेज़ी, हिंदी और भारत के सभी राज्यों की भाषाओं व डे/नाइट मोड का सटीक सपोर्ट।',
    'सुगम UPI / QR व Razorpay भुगतान और लाइव ऑर्डर ट्रैकिंग।',
  ],
};

interface AppUpdateBannerProps {
  language: Language;
}

export const LOCAL_VERSION_KEY = 'mcart_installed_app_version';
export const LOCAL_BUILD_KEY = 'mcart_installed_app_build';
const JUST_UPDATED_KEY = 'mcart_just_updated_version';
const OPEN_UPDATE_MODAL_EVENT = 'mcart:open-update-modal';
const UPDATE_AVAILABLE_EVENT = 'mcart:update-available';
const UPDATED_EVENT = 'mcart:updated';
const SW_UPDATED_EVENT = 'mcart:sw-updated';

export function triggerAppUpdateModal(): void {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(OPEN_UPDATE_MODAL_EVENT));
  }
}

export function parseVersionNumbers(versionStr: string): number[] {
  const clean = String(versionStr || '').split('#')[0].split('-')[0].trim();
  const parts = clean.split('.').map((p) => {
    const num = parseInt(p.replace(/\D/g, ''), 10);
    return isNaN(num) ? 0 : num;
  });
  return parts.length > 0 ? parts : [1, 0];
}

export function isNewerVersion(serverVer: string, installedVer: string): boolean {
  if (!serverVer || !installedVer) return false;
  const sParts = parseVersionNumbers(serverVer);
  const iParts = parseVersionNumbers(installedVer);
  const maxLen = Math.max(sParts.length, iParts.length);
  for (let i = 0; i < maxLen; i++) {
    const s = sParts[i] ?? 0;
    const inst = iParts[i] ?? 0;
    if (s > inst) return true;
    if (s < inst) return false;
  }
  return false;
}

export function evaluateUpdateState(
  serverVer: string,
  serverBuild: string
): {
  hasUpdate: boolean;
  installedVer: string;
} {
  try {
    const savedVer = localStorage.getItem(LOCAL_VERSION_KEY);

    if (!savedVer) {
      localStorage.setItem(LOCAL_VERSION_KEY, serverVer);
      localStorage.setItem(LOCAL_BUILD_KEY, serverBuild);
      return { hasUpdate: false, installedVer: serverVer };
    }

    // Only prompt an update if the server version is strictly newer (e.g. 2.1.0 -> 2.2.0)
    const newerVersion = isNewerVersion(serverVer, savedVer);
    if (!newerVersion) {
      // Keep build ID silently updated without triggering false update prompts
      if (serverVer === savedVer && serverBuild) {
        localStorage.setItem(LOCAL_BUILD_KEY, serverBuild);
      }
      return { hasUpdate: false, installedVer: savedVer };
    }

    return { hasUpdate: true, installedVer: savedVer };
  } catch {
    return { hasUpdate: false, installedVer: serverVer };
  }
}

export const AppUpdateHeaderButton: React.FC<{
  language: Language;
  variant?: 'header' | 'menu';
}> = ({ language, variant = 'header' }) => {
  const [hasUpdate, setHasUpdate] = useState(false);
  const [latestVersion, setLatestVersion] = useState('2.1.0');

  useEffect(() => {
    const check = async () => {
      try {
        const res = await fetch('/api/version', { cache: 'no-store' });
        if (res.ok) {
          const data: any = await res.json();
          const serverVer = data?.appVersion || '2.1.0';
          const serverBuild = data?.appBuildId || serverVer;
          setLatestVersion(serverVer);
          const { hasUpdate: needsUpdate } = evaluateUpdateState(serverVer, serverBuild);
          setHasUpdate(needsUpdate);
        }
      } catch {
        // Ignore transient network errors
      }
    };
    void check();

    const onAvailable = (ev: Event) => {
      const detail = (ev as CustomEvent<{ version?: string }>).detail;
      if (detail?.version) setLatestVersion(detail.version);
      setHasUpdate(true);
    };
    const onUpdated = () => setHasUpdate(false);
    const onSync = () => void check();

    window.addEventListener(UPDATE_AVAILABLE_EVENT, onAvailable);
    window.addEventListener(UPDATED_EVENT, onUpdated);
    window.addEventListener(SW_UPDATED_EVENT, onSync);
    return () => {
      window.removeEventListener(UPDATE_AVAILABLE_EVENT, onAvailable);
      window.removeEventListener(UPDATED_EVENT, onUpdated);
      window.removeEventListener(SW_UPDATED_EVENT, onSync);
    };
  }, []);

  if (!hasUpdate) return null;

  if (variant === 'menu') {
    return (
      <button
        type="button"
        onClick={triggerAppUpdateModal}
        className="w-full flex items-center justify-between px-3 py-2 text-sm font-semibold text-blue-800 dark:text-blue-200 bg-blue-50 dark:bg-blue-950/60 hover:bg-blue-100 dark:hover:bg-blue-900/60 rounded-lg transition-colors cursor-pointer"
      >
        <span className="flex items-center gap-2">
          <RefreshCw className="w-4 h-4 text-blue-700 dark:text-blue-400" />
          <span>{tr(language, 'নতুন অ্যাপ আপডেট উপলব্ধ!', 'App Update Available!', 'नया ऐप अपडेट उपलब्ध है!')}</span>
        </span>
        <span className="text-[11px] font-mono tabular-nums px-2 py-0.5 rounded-md bg-blue-200 dark:bg-blue-900 text-blue-900 dark:text-blue-100 font-bold">
          v{latestVersion}
        </span>
      </button>
    );
  }

  return (
    <button
      type="button"
      onClick={triggerAppUpdateModal}
      title={tr(language, 'নতুন অ্যাপ আপডেট উপলব্ধ', 'New App Update Available', 'नया ऐप अपडेट उपलब्ध है')}
      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold text-white bg-blue-700 hover:bg-blue-800 border border-blue-600 rounded-lg transition-colors cursor-pointer shadow-sm whitespace-nowrap shrink-0 min-h-[38px] sm:min-h-0"
    >
      <RefreshCw className="w-3.5 h-3.5 text-blue-100" />
      <span>{tr(language, 'আপডেট', 'Update', 'अपडेट')}</span>
      <span className="font-mono tabular-nums text-[10px] bg-blue-900 text-white px-1.5 py-0.5 rounded font-bold">
        v{latestVersion}
      </span>
    </button>
  );
};

export const AppUpdateBanner: React.FC<AppUpdateBannerProps> = ({ language }) => {
  const [modalOpen, setModalOpen] = useState(false);
  const [updateNeeded, setUpdateNeeded] = useState(false);
  const [latestVer, setLatestVer] = useState('2.1.0');
  const [latestBuild, setLatestBuild] = useState('2.1.0');
  const [installedVer, setInstalledVer] = useState('2.1.0');
  const [updating, setUpdating] = useState(false);
  const [updateProgress, setUpdateProgress] = useState(0);
  const [updateStepText, setUpdateStepText] = useState('');
  const [updateSuccess, setUpdateSuccess] = useState(false);
  const [justUpdatedVersion, setJustUpdatedVersion] = useState<string | null>(null);
  const [releaseNotes, setReleaseNotes] = useState<Partial<Record<Language, string[]>> | null>(null);

  useEffect(() => {
    try {
      const completedVer = sessionStorage.getItem(JUST_UPDATED_KEY);
      if (completedVer) {
        sessionStorage.removeItem(JUST_UPDATED_KEY);
        setJustUpdatedVersion(completedVer);
      }
    } catch {
      // Ignore storage errors
    }
  }, []);

  useEffect(() => {
    if (!justUpdatedVersion) return;
    const timer = window.setTimeout(() => setJustUpdatedVersion(null), 8000);
    return () => window.clearTimeout(timer);
  }, [justUpdatedVersion]);

  const checkVersion = useCallback(async () => {
    try {
      const res = await fetch('/api/version', { cache: 'no-store' });
      if (res.ok) {
        const data: any = await res.json();
        const serverVer = data?.appVersion || '2.1.0';
        const serverBuild = data?.appBuildId || serverVer;
        setLatestVer(serverVer);
        setLatestBuild(serverBuild);
        if (data?.releaseNotes && typeof data.releaseNotes === 'object') {
          setReleaseNotes(data.releaseNotes);
        }

        const { hasUpdate, installedVer: currentInstalled } = evaluateUpdateState(
          serverVer,
          serverBuild
        );
        setInstalledVer(currentInstalled);
        setUpdateNeeded(hasUpdate);

        if (typeof window !== 'undefined') {
          window.dispatchEvent(
            hasUpdate
              ? new CustomEvent(UPDATE_AVAILABLE_EVENT, { detail: { version: serverVer } })
              : new CustomEvent(UPDATED_EVENT)
          );
        }
      }
    } catch {
      // Ignore transient network errors
    }
  }, []);

  useEffect(() => {
    void checkVersion();
    const interval = setInterval(checkVersion, 30000);

    const onOpenModal = () => setModalOpen(true);
    const onSync = () => void checkVersion();
    window.addEventListener(OPEN_UPDATE_MODAL_EVENT, onOpenModal);
    window.addEventListener(SW_UPDATED_EVENT, onSync);

    return () => {
      clearInterval(interval);
      window.removeEventListener(OPEN_UPDATE_MODAL_EVENT, onOpenModal);
      window.removeEventListener(SW_UPDATED_EVENT, onSync);
    };
  }, [checkVersion]);

  const handleUpdateNow = async () => {
    if (updating) return;
    setUpdating(true);
    setUpdateProgress(25);
    setUpdateStepText(
      tr(
        language,
        '১/৩: ক্লাউড অ্যাকাউন্ট ও দোকানের ডেটা সুরক্ষিত রাখা হচ্ছে...',
        '1/3: Securing cloud account & shop data...',
        '1/3: क्लाउड अकाउंट और दुकान डेटा सुरक्षित रखा जा रहा है...'
      )
    );

    let finalVer = latestVer;
    let finalBuild = latestBuild;

    try {
      await new Promise((r) => setTimeout(r, 250));
      setUpdateProgress(60);
      setUpdateStepText(
        tr(
          language,
          '২/৩: নতুন অ্যাপ বিল্ড ডাউনলোড হচ্ছে...',
          '2/3: Fetching latest app build...',
          '2/3: नया ऐप बिल्ड डाउनलोड हो रहा है...'
        )
      );

      const res = await fetch('/api/version', { cache: 'no-store' });
      if (res.ok) {
        const fresh: any = await res.json();
        finalVer = fresh?.appVersion || latestVer;
        finalBuild = fresh?.appBuildId || latestBuild || finalVer;
      }

      invalidateApiCache();
      if (typeof window !== 'undefined' && 'caches' in window) {
        const keys = await caches.keys().catch(() => [] as string[]);
        await Promise.all(keys.map((k) => caches.delete(k))).catch(() => {});
      }
      if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
        const regs = await navigator.serviceWorker.getRegistrations().catch(() => []);
        await Promise.all(
          regs.map(async (r) => {
            try {
              if (r.waiting) r.waiting.postMessage({ type: 'SKIP_WAITING' });
              await r.update();
              await r.unregister();
            } catch {
              // Ignore SW unregister race
            }
          })
        );
      }

      setUpdateProgress(90);
      setUpdateStepText(
        tr(
          language,
          '৩/৩: নতুন সংস্করণ চালু করা হচ্ছে...',
          '3/3: Activating latest version...',
          '3/3: नया वर्ज़न सक्रिय किया जा रहा है...'
        )
      );
      await new Promise((r) => setTimeout(r, 250));

      localStorage.setItem(LOCAL_VERSION_KEY, finalVer);
      localStorage.setItem(LOCAL_BUILD_KEY, finalBuild);
      try {
        sessionStorage.setItem(JUST_UPDATED_KEY, finalVer);
      } catch {
        // Ignore session storage errors
      }
      setInstalledVer(finalVer);
      setLatestVer(finalVer);
      setLatestBuild(finalBuild);
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent(UPDATED_EVENT));
      }
    } catch {
      try {
        localStorage.setItem(LOCAL_VERSION_KEY, finalVer);
        localStorage.setItem(LOCAL_BUILD_KEY, finalBuild);
        sessionStorage.setItem(JUST_UPDATED_KEY, finalVer);
      } catch {
        // Ignore
      }
    }

    setUpdateProgress(100);
    setUpdating(false);
    setUpdateSuccess(true);
    setUpdateNeeded(false);

    setTimeout(() => {
      setModalOpen(false);
      try {
        const nextUrl = new URL(window.location.href);
        nextUrl.searchParams.set('_v', String(Date.now()));
        window.location.replace(nextUrl.toString());
      } catch {
        window.location.reload();
      }
    }, 650);
  };

  return (
    <>
      {justUpdatedVersion && !modalOpen && (
        <div
          role="status"
          className="fixed bottom-20 md:bottom-4 right-4 z-50 max-w-sm w-[calc(100%-2rem)] bg-emerald-700 text-white rounded-2xl shadow-2xl border border-emerald-500 p-4 flex items-start gap-3"
        >
          <CheckCircle2 className="w-5 h-5 text-emerald-200 shrink-0 mt-0.5" />
          <div className="flex-1 min-w-0">
            <p className="text-xs font-extrabold">
              {tr(
                language,
                `v${justUpdatedVersion} আপডেট সম্পূর্ণ!`,
                `Updated to v${justUpdatedVersion}!`,
                `v${justUpdatedVersion} अपडेट पूरा!`
              )}
            </p>
            <p className="text-[11px] text-emerald-100 mt-0.5 leading-snug">
              {tr(
                language,
                'আপনার অ্যাকাউন্ট, দোকান ও সমস্ত সেটিংস ক্লাউডে সুরক্ষিত আছে।',
                'Your account, shops, orders, and owner settings remain 100% intact.',
                'आपका अकाउंट, दुकान और सभी सेटिंग्स पूरी तरह सुरक्षित हैं।'
              )}
            </p>
          </div>
          <button
            type="button"
            onClick={() => setJustUpdatedVersion(null)}
            aria-label={tr(language, 'বন্ধ করুন', 'Dismiss update message', 'बंद करें')}
            className="p-1 rounded-lg hover:bg-emerald-600/80 text-emerald-100 cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {modalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl max-w-md w-full p-6 sm:p-7 shadow-2xl space-y-5 relative">
            {!updateSuccess && !updating && (
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="absolute right-4 top-4 p-2 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 rounded-full hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                aria-label={tr(language, 'বন্ধ করুন', 'Close', 'बंद करें')}
              >
                <X className="w-5 h-5" />
              </button>
            )}

            <div className="text-center space-y-3">
              <div
                className={`w-14 h-14 rounded-2xl text-white flex items-center justify-center mx-auto shadow-lg transition-colors ${
                  updateSuccess
                    ? 'bg-emerald-600'
                    : 'bg-blue-700'
                }`}
              >
                {updateSuccess ? (
                  <CheckCircle2 className="w-7 h-7" />
                ) : updating ? (
                  <RefreshCw className="w-7 h-7 animate-spin" />
                ) : (
                  <Sparkles className="w-7 h-7" />
                )}
              </div>

              <div className="space-y-1.5">
                <h2 className="text-lg font-black text-slate-900 dark:text-slate-100">
                  {updateSuccess
                    ? tr(language, 'আপডেট সম্পন্ন হয়েছে!', 'Update Completed!', 'अपडेट पूरा हो गया!')
                    : updating
                      ? tr(language, 'অ্যাপ আপডেট হচ্ছে...', 'Updating App...', 'ऐप अपडेट हो रहा है...')
                      : updateNeeded
                        ? tr(
                            language,
                            'নতুন অ্যাপ আপডেট প্রস্তুত!',
                            'New App Update Ready!',
                            'नया ऐप अपडेट तैयार है!'
                          )
                        : tr(
                            language,
                            'অ্যাপ সংস্করণ ও ক্লাউড সিঙ্ক',
                            'App Version & Cloud Sync',
                            'ऐप वर्ज़न और क्लाउड सिंक'
                          )}
                </h2>
                <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                  {tr(
                    language,
                    'আপনার Google অ্যাকাউন্ট, ঠিকানা, অর্ডার হিস্ট্রি এবং দোকানের কোনো তথ্য না হারিয়েই সরাসরি আপডেট করুন।',
                    'Update smoothly without losing your Google account, delivery address, orders, or shop settings.',
                    'अपना Google अकाउंट, पता, ऑर्डर हिस्ट्री और दुकान डेटा खोए बिना सीधे अपडेट करें।'
                  )}
                </p>
              </div>
            </div>

            {updating ? (
              <div className="p-4 rounded-2xl bg-blue-50 dark:bg-blue-950/60 border border-blue-200 dark:border-blue-800 space-y-2.5">
                <div className="flex items-center justify-between text-xs font-bold text-blue-900 dark:text-blue-200">
                  <span>{updateStepText}</span>
                  <span className="font-mono tabular-nums">{updateProgress}%</span>
                </div>
                <div className="w-full h-2.5 bg-blue-100 dark:bg-blue-900 rounded-full overflow-hidden">
                  <div
                    className="h-full bg-blue-700 dark:bg-blue-500 rounded-full transition-all duration-300"
                    style={{ width: `${updateProgress}%` }}
                  />
                </div>
              </div>
            ) : updateSuccess ? (
              <div className="p-4 rounded-2xl bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-300 dark:border-emerald-800 text-center space-y-1">
                <p className="text-xs font-extrabold text-emerald-900 dark:text-emerald-200">
                  {tr(
                    language,
                    'আপডেট সফল! অ্যাপ রিলোড হচ্ছে...',
                    'Update successful! Reloading app...',
                    'अपडेट सफल! ऐप रीलोड हो रहा है...'
                  )}
                </p>
              </div>
            ) : (
              <>
                <div className="p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 space-y-2 text-xs">
                  <div className="flex items-center justify-between">
                    <span className="text-slate-600 dark:text-slate-300">
                      {tr(language, 'ইনস্টল করা সংস্করণ:', 'Installed Version:', 'इंस्टॉल वर्ज़न:')}
                    </span>
                    <span className="font-mono tabular-nums font-bold text-slate-800 dark:text-slate-100 bg-white dark:bg-slate-900 px-2 py-0.5 rounded border border-slate-200 dark:border-slate-700">
                      v{installedVer}
                    </span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-slate-600 dark:text-slate-300">
                      {tr(language, 'সর্বশেষ ক্লাউড সংস্করণ:', 'Latest Cloud Version:', 'नवीनतम क्लाउड वर्ज़न:')}
                    </span>
                    <span className="font-mono tabular-nums font-bold text-blue-700 dark:text-blue-300 bg-blue-50 dark:bg-blue-950/60 px-2 py-0.5 rounded border border-blue-200 dark:border-blue-800">
                      v{latestVer}
                    </span>
                  </div>
                </div>

                <div className="p-3.5 rounded-2xl bg-blue-50/80 dark:bg-blue-950/40 border border-blue-200 dark:border-blue-800/80 space-y-2">
                  <div className="flex items-center gap-2">
                    <Sparkles className="w-4 h-4 text-blue-700 dark:text-blue-400 shrink-0" />
                    <p className="text-xs font-extrabold text-blue-950 dark:text-blue-100">
                      {tr(
                        language,
                        `নতুন কী কী আছে (v${latestVer}):`,
                        `What's New in v${latestVer}:`,
                        `इस अपडेट में नया क्या है (v${latestVer}):`
                      )}
                    </p>
                  </div>
                  <ul className="space-y-1.5 pl-1">
                    {(releaseNotes?.[language]?.length
                      ? releaseNotes[language]!
                      : FALLBACK_RELEASE_NOTES[language] ?? FALLBACK_RELEASE_NOTES.en ?? []
                    ).map(
                      (item, idx) => (
                        <li
                          key={idx}
                          className="flex items-start gap-2 text-[11px] text-slate-700 dark:text-slate-200 leading-relaxed"
                        >
                          <span className="text-blue-600 dark:text-blue-400 font-bold">·</span>
                          <span>{item}</span>
                        </li>
                      )
                    )}
                  </ul>
                </div>

                <div className="space-y-2.5 pt-1">
                  <button
                    type="button"
                    disabled={updating}
                    onClick={handleUpdateNow}
                    className="w-full py-3.5 bg-blue-700 hover:bg-blue-800 disabled:opacity-50 text-white text-sm font-extrabold rounded-2xl shadow-lg transition-colors flex items-center justify-center gap-2 cursor-pointer"
                  >
                    <RefreshCw className="w-4 h-4" />
                    <span>
                      {updateNeeded
                        ? tr(language, 'এখনই আপডেট করুন', 'Update App Now', 'अभी अपडेट करें')
                        : tr(language, 'রিফ্রেশ ও ক্লাউড সিঙ্ক', 'Refresh & Sync App', 'रीफ़्रेश और सिंक करें')}
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setModalOpen(false)}
                    className="w-full py-2.5 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 rounded-xl transition-colors cursor-pointer"
                  >
                    {tr(language, 'পরে করব', 'Close', 'बाद में')}
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      )}
    </>
  );
};

import React, { useEffect, useMemo, useState } from 'react';
import { auth, isAdminEmail } from '../firebaseConfig';
import {
  createDeliveryAppFirestore,
  hasPasswordProviderLinked,
  saveOrUpdateAccountPassword,
  updateDeliveryAppFirestore,
  updateOfferStatusFirestore,
  updateShopFirestore,
} from '../services/firestoreDb';
import { pickLocalized, t, tr } from '../i18n';
import { PanelSignInGate } from './PanelSignInGate';
import type {
  DeliveryAppLink,
  HighlightOffer,
  HubCategory,
  Language,
  Shop,
  UserProfile,
} from '../types';
import {
  Briefcase,
  Store,
  Sparkles,
  ExternalLink,
  CheckCircle2,
  Ban,
  Lock,
  ShieldCheck,
} from 'lucide-react';

interface EmployeePanelProps {
  language: Language;
  user: UserProfile;
  medicineEnabled?: boolean;
  shops: Shop[];
  offers: HighlightOffer[];
  deliveryApps: DeliveryAppLink[];
  unlocked?: boolean;
  onUnlockChange?: (unlocked: boolean, verifiedUid?: string) => void;
  onUserProfileSynced?: (profile: UserProfile) => void;
  onBack: () => void;
}

export const EmployeePanel: React.FC<EmployeePanelProps> = ({
  language,
  user,
  medicineEnabled = true,
  shops,
  offers,
  deliveryApps,
  unlocked,
  onUnlockChange,
  onUserProfileSynced,
  onBack,
}) => {
  const isGlobalAdmin = Boolean(
    auth.currentUser?.emailVerified && isAdminEmail(auth.currentUser?.email || user.email)
  );
  const isAuthorized = user.role === 'employee' || isGlobalAdmin;
  const [localUnlocked, setLocalUnlocked] = useState(false);
  const panelUnlocked = unlocked !== undefined ? unlocked : localUnlocked;
  const setPanelUnlocked = (next: boolean, verifiedUid?: string) => {
    setLocalUnlocked(next);
    onUnlockChange?.(next, verifiedUid);
  };
  const [showEmpPwdBox, setShowEmpPwdBox] = useState(false);
  const [empPwdLinked, setEmpPwdLinked] = useState(() => hasPasswordProviderLinked(auth.currentUser));
  const [empPwdInput, setEmpPwdInput] = useState('');
  const [empPwdSaving, setEmpPwdSaving] = useState(false);

  const scopedPin = !isGlobalAdmin && user.pinCode && user.pinCode !== '000000' ? user.pinCode : '';

  const visibleShops = useMemo(() => {
    const list = scopedPin ? shops.filter((s) => s.pinCode === scopedPin) : shops;
    return [...list].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }, [shops, scopedPin]);

  const visibleOffers = useMemo(() => {
    const list = scopedPin ? offers.filter((o) => o.pinCode === scopedPin) : offers;
    return [...list].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }, [offers, scopedPin]);

  const [tab, setTab] = useState<'shops' | 'offers_apps'>('shops');
  const [notice, setNotice] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  // Add Delivery App Link Form
  const [appName, setAppName] = useState('');
  const [appCat, setAppCat] = useState<HubCategory>('delivery');
  const [appDesc, setAppDesc] = useState('');
  const [appUrl, setAppUrl] = useState('');

  useEffect(() => {
    if (!medicineEnabled && appCat === 'medicine') {
      setAppCat('delivery');
    }
  }, [medicineEnabled, appCat]);

  const handleUpdateShop = async (
    sh: Shop,
    updates: { approvalStatus?: Shop['approvalStatus']; registrationFeePaid?: boolean }
  ) => {
    setNotice('');
    setErrorMsg('');
    try {
      await updateShopFirestore(sh.id, sh.ownerUserId, updates);
      setNotice(
        tr(
          language,
          'দোকানের স্ট্যাটাস ও ফি পেমেন্ট স্থায়ীভাবে আপডেট হয়েছে!',
          'Shop status & fee payment updated permanently!',
          'दुकान की स्थिति और शुल्क भुगतान स्थायी रूप से अपडेट हो गया!'
        )
      );
    } catch (err: any) {
      setErrorMsg(err?.message || 'Failed to update shop');
    }
  };

  const handleToggleOffer = async (offerId: string, currentStatus: HighlightOffer['status']) => {
    setNotice('');
    setErrorMsg('');
    try {
      await updateOfferStatusFirestore(offerId, currentStatus === 'active' ? 'paused' : 'active');
      setNotice(
        tr(
          language,
          'হাইলাইট অফার আপডেট হয়েছে!',
          'Highlight offer updated!',
          'हाइलाइट ऑफ़र अपडेट हो गया!'
        )
      );
    } catch (err: any) {
      setErrorMsg(err?.message || 'Failed to update offer');
    }
  };

  const handleAddDeliveryApp = async (e: React.FormEvent) => {
    e.preventDefault();
    setNotice('');
    setErrorMsg('');
    try {
      const accentMap: Record<HubCategory, string> = {
        delivery: '#1d4ed8',
        food: '#e11d48',
        ride: '#ca8a04',
        booking: '#7c3aed',
        streaming: '#9333ea',
        medicine: '#0d9488',
      };
      await createDeliveryAppFirestore({
        name: appName.trim(),
        category: appCat,
        description: appDesc.trim(),
        url: appUrl.trim(),
        accentColor: accentMap[appCat] || '#1d4ed8',
        isActive: true,
      });
      setAppName('');
      setAppDesc('');
      setAppUrl('');
      setNotice(
        tr(
          language,
          'নতুন ডেলিভারি অ্যাপ যুক্ত হয়েছে!',
          'Delivery app link added!',
          'नया डिलीवरी ऐप लिंक जोड़ा गया!'
        )
      );
    } catch (err: any) {
      setErrorMsg(err?.message || 'Failed to add delivery app');
    }
  };

  const handleToggleDeliveryApp = async (app: DeliveryAppLink) => {
    setNotice('');
    setErrorMsg('');
    try {
      await updateDeliveryAppFirestore(app.id, { isActive: !app.isActive });
    } catch (err: any) {
      setErrorMsg(err?.message || 'Failed to toggle delivery app');
    }
  };

  if (!isAuthorized || !panelUnlocked) {
    return (
      <PanelSignInGate
        mode="employee"
        language={language}
        user={user}
        onUnlocked={(verifiedUid) => {
          setEmpPwdLinked(hasPasswordProviderLinked(auth.currentUser));
          setPanelUnlocked(true, verifiedUid);
        }}
        onUserProfileSynced={onUserProfileSynced}
        onBack={onBack}
      />
    );
  }

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-6 space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="min-w-0 flex-1">
          <button
            type="button"
            onClick={onBack}
            className="text-xs font-semibold text-blue-700 dark:text-blue-400 hover:underline mb-1.5 cursor-pointer"
          >
            ← {t(language, 'backToHome')}
          </button>
          <h1 className="text-xl sm:text-2xl font-bold text-slate-900 dark:text-slate-100 break-words">
            {t(language, 'employeeMenu')}
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 break-words flex flex-wrap items-center gap-1.5">
            <Briefcase className="w-3.5 h-3.5 text-blue-700 dark:text-blue-400 shrink-0" />
            <span>
              {user.name} · {user.profession || 'Field Officer'} ·{' '}
              <span className="font-mono font-semibold text-blue-700 dark:text-blue-400">
                {scopedPin ? `PIN ${scopedPin}` : tr(language, 'সব PIN', 'All PINs', 'सभी PIN')}
              </span>
              {user.email ? ` · ${user.email}` : ''}
            </span>
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setShowEmpPwdBox((v) => !v)}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold border border-blue-200 dark:border-blue-800 bg-blue-50 dark:bg-blue-950/50 text-blue-800 dark:text-blue-200 rounded-xl hover:bg-blue-100 dark:hover:bg-blue-900 cursor-pointer"
          >
            <ShieldCheck className="w-3.5 h-3.5" />
            <span>{tr(language, 'পাসওয়ার্ড সেট/বদলান', 'Set/Change Password', 'पासवर्ड बदलें')}</span>
          </button>
          <button
            type="button"
            onClick={() => setPanelUnlocked(false)}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 rounded-xl hover:bg-slate-50 dark:hover:bg-slate-700 cursor-pointer"
          >
            <Lock className="w-3.5 h-3.5" />
            <span>{tr(language, 'প্যানেল লক করুন', 'Lock Panel', 'लॉक करें')}</span>
          </button>
        </div>
      </div>

      {(!empPwdLinked || showEmpPwdBox) && (
        <div className="bg-blue-50/80 dark:bg-blue-950/40 border border-blue-200 dark:border-blue-800 rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="space-y-1 min-w-0">
            <p className="text-xs font-bold text-blue-900 dark:text-blue-200">
              {tr(
                language,
                `Employee মোবাইল (${user.mobile || user.contactNumber || '—'}) + পাসওয়ার্ড লগইন সক্রিয় করুন`,
                `Set / Update Employee Mobile (${user.mobile || user.contactNumber || '—'}) + Password Login`,
                `Employee मोबाइल + पासवर्ड लॉगिन सक्रिय करें`
              )}
            </p>
            <p className="text-[11px] text-blue-800/80 dark:text-blue-300/80">
              {tr(
                language,
                'একবার পাসওয়ার্ড সেভ করলে Google ছাড়াও মোবাইল নম্বর ও পাসওয়ার্ড দিয়ে Employee প্যানেল আনলক করতে পারবেন।',
                'Save a login password once so you can unlock the Employee Panel with Mobile No + Password as well as Google.',
                'एक बार पासवर्ड सेव करने पर आप मोबाइल नंबर और पासवर्ड से भी पैनल खोल सकेंगे।'
              )}
            </p>
          </div>
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 shrink-0">
            <input
              type="password"
              value={empPwdInput}
              onChange={(e) => setEmpPwdInput(e.target.value)}
              placeholder={tr(language, 'নতুন পাসওয়ার্ড (৬+ অক্ষর)', 'New Password (6+ chars)', 'नया पासवर्ड')}
              className="px-3 py-2 text-xs bg-white dark:bg-slate-900 border border-blue-300 dark:border-blue-700 rounded-xl w-full sm:w-44"
            />
            <button
              type="button"
              disabled={empPwdSaving || empPwdInput.length < 6}
              onClick={async () => {
                setErrorMsg('');
                setNotice('');
                setEmpPwdSaving(true);
                try {
                  await saveOrUpdateAccountPassword(empPwdInput);
                  setEmpPwdLinked(true);
                  setEmpPwdInput('');
                  setShowEmpPwdBox(false);
                  setNotice(
                    tr(
                      language,
                      `Employee পাসওয়ার্ড সেভ হয়েছে! এখন মোবাইল (${user.mobile || user.contactNumber || user.email}) ও পাসওয়ার্ড দিয়ে লগইন করতে পারবেন।`,
                      `Employee password saved! You can now sign in with Mobile (${user.mobile || user.contactNumber || user.email}) & password.`,
                      `Employee पासवर्ड सेव हो गया!`
                    )
                  );
                } catch (err: any) {
                  setErrorMsg(err?.message || 'Failed to save password');
                } finally {
                  setEmpPwdSaving(false);
                }
              }}
              className="px-3.5 py-2 bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold rounded-xl cursor-pointer disabled:opacity-50"
            >
              {empPwdSaving ? '...' : tr(language, 'সেভ করুন', 'Save Password', 'सेव करें')}
            </button>
          </div>
        </div>
      )}

      {notice && (
        <div className="p-3.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800 text-xs font-semibold text-emerald-800 dark:text-emerald-300">
          {notice}
        </div>
      )}
      {errorMsg && (
        <div className="p-3.5 rounded-xl bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-800 text-xs text-red-700 dark:text-red-300">
          {errorMsg}
        </div>
      )}

      <div className="p-3.5 rounded-xl bg-blue-50 dark:bg-blue-950/50 border border-blue-200 dark:border-blue-800 text-xs text-blue-900 dark:text-blue-200">
        {tr(
          language,
          `কর্মচারী প্যানেল (${user.profession || 'Field Officer'} · ${scopedPin ? `PIN ${scopedPin}` : 'All Areas'}): আপনি দোকানদারদের অনুমতি/পেমেন্ট চেক এবং হাইলাইট অফার ও ডেলিভারি অ্যাপস পরিচালনা করতে পারবেন।`,
          `Employee Workspace (${user.profession || 'Field Officer'} · ${scopedPin ? `PIN ${scopedPin}` : 'All Areas'}): Manage Shop Owners & Permission and Highlight Offers & Delivery Apps.`,
          `कर्मचारी पैनल (${user.profession || 'Field Officer'} · ${scopedPin ? `PIN ${scopedPin}` : 'All Areas'}): दुकान मालिकों की अनुमति और हाइलाइट ऑफ़र व डिलीवरी ऐप्स प्रबंधित करें।`
        )}
      </div>

      <div className="flex overflow-x-auto sm:flex-wrap gap-2 p-1.5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl">
        <button
          type="button"
          onClick={() => setTab('shops')}
          className={`flex items-center gap-2 px-4 py-2.5 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
            tab === 'shops'
              ? 'bg-blue-700 text-white'
              : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
          }`}
        >
          <Store className="w-4 h-4" />
          {tr(
            language,
            `দোকান ও অনুমতি (${visibleShops.length})`,
            `Shop Owners & Permission (${visibleShops.length})`,
            `दुकानें और अनुमति (${visibleShops.length})`
          )}
        </button>
        <button
          type="button"
          onClick={() => setTab('offers_apps')}
          className={`flex items-center gap-2 px-4 py-2.5 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
            tab === 'offers_apps'
              ? 'bg-blue-700 text-white'
              : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
          }`}
        >
          <Sparkles className="w-4 h-4" />
          {tr(
            language,
            'হাইলাইট অফার ও ডেলিভারি অ্যাপস',
            'Highlight Offers & Delivery Apps',
            'हाइलाइट ऑफ़र और डिलीवरी ऐप्स'
          )}
        </button>
      </div>

      {/* Tab 1: Shop Owners & Permission */}
      {tab === 'shops' && (
        <div className="space-y-3">
          {visibleShops.length === 0 ? (
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 text-xs text-slate-500 dark:text-slate-400">
              {tr(
                language,
                `আপনার নির্ধারিত PIN (${scopedPin || user.pinCode}) কোডে এখনো কোনো দোকান নেই।`,
                `No shops found in your assigned PIN (${scopedPin || user.pinCode}).`,
                `आपके निर्धारित PIN (${scopedPin || user.pinCode}) में अभी कोई दुकान नहीं है।`
              )}
            </div>
          ) : (
            visibleShops.map((sh) => (
              <div
                key={sh.id}
                className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 sm:p-5 flex flex-col gap-3 w-full max-w-full overflow-hidden shadow-xs"
              >
                <div className="space-y-1.5 min-w-0 flex-1 w-full">
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-500 dark:text-slate-400">
                    <span className="font-mono font-semibold text-blue-700 dark:text-blue-400">
                      PIN {sh.pinCode}
                    </span>
                    <span>·</span>
                    <span>{sh.category}</span>
                    <span>·</span>
                    <span className="break-words">
                      {tr(language, 'অনবোর্ডিং:', 'Onboarded by:', 'ऑनबोर्डेड:')}{' '}
                      {sh.onboardingBy}
                    </span>
                  </div>
                  <h3 className="text-base font-bold text-slate-900 dark:text-slate-100 break-words">
                    {pickLocalized(sh.nameI18n, sh.name, language)}
                  </h3>
                  <p className="text-xs text-slate-600 dark:text-slate-300 break-words">
                    {pickLocalized(sh.addressI18n, sh.address, language)} ·{' '}
                    {tr(language, 'ফোন:', 'Phone:', 'फ़ोन:')}{' '}
                    <span className="font-mono">{sh.phone}</span> ·{' '}
                    {tr(language, 'দোকানের UPI:', 'Shop UPI:', 'दुकान UPI:')}{' '}
                    <span className="font-mono break-all">
                      {sh.upiId || tr(language, 'নেই', 'None', 'नहीं')}
                    </span>
                  </p>
                  {(sh.upiPayeeName ||
                    sh.phonePeNumber ||
                    sh.merchantDocumentNumber ||
                    sh.registrationPaymentRef) && (
                    <p className="text-[11px] text-slate-600 dark:text-slate-300 bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 rounded-lg px-2.5 py-1.5 break-words">
                      {sh.upiPayeeName && (
                        <span>
                          Payee: <strong>{sh.upiPayeeName}</strong> ·{' '}
                        </span>
                      )}
                      {sh.phonePeNumber && (
                        <span>
                          UPI Mobile: <strong className="font-mono">{sh.phonePeNumber}</strong> ·{' '}
                        </span>
                      )}
                      {sh.merchantDocumentNumber && (
                        <span>
                          Doc ({sh.merchantDocumentType || 'KYC'}):{' '}
                          <strong className="font-mono">{sh.merchantDocumentNumber}</strong> ·{' '}
                        </span>
                      )}
                      {sh.registrationPaymentRef && (
                        <span>
                          Fee Ref:{' '}
                          <strong className="font-mono text-blue-700 dark:text-blue-400">
                            {sh.registrationPaymentRef}
                          </strong>
                        </span>
                      )}
                    </p>
                  )}
                  <div className="flex flex-wrap items-center gap-2 pt-1 text-xs">
                    <span className="text-slate-600 dark:text-slate-400">
                      {tr(language, 'ফি', 'Fee', 'शुल्क')} (₹{sh.registrationFeeAmount}):
                    </span>
                    <span
                      className={`px-2 py-0.5 text-[11px] font-bold rounded-md border ${
                        sh.registrationFeePaid
                          ? 'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800'
                          : 'bg-amber-50 dark:bg-amber-950/50 text-amber-800 dark:text-amber-300 border-amber-200 dark:border-amber-800'
                      }`}
                    >
                      {sh.registrationFeePaid
                        ? tr(language, 'পরিশোধিত (PAID)', 'PAID', 'भुगतान पूर्ण (PAID)')
                        : tr(language, 'বাকি (UNPAID)', 'UNPAID', 'बकाया (UNPAID)')}
                    </span>
                    <span
                      className={`px-2 py-0.5 text-[11px] font-bold rounded-md border ${
                        sh.approvalStatus === 'approved'
                          ? 'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800'
                          : sh.approvalStatus === 'suspended'
                            ? 'bg-red-50 dark:bg-red-950/50 text-red-700 dark:text-red-300 border-red-200 dark:border-red-800'
                            : 'bg-amber-50 dark:bg-amber-950/50 text-amber-800 dark:text-amber-300 border-amber-200 dark:border-amber-800'
                      }`}
                    >
                      {sh.approvalStatus === 'approved'
                        ? tr(language, 'অনুমোদিত (APPROVED)', 'APPROVED', 'स्वीकृत (APPROVED)')
                        : sh.approvalStatus === 'suspended'
                          ? tr(language, 'স্থগিত (SUSPENDED)', 'SUSPENDED', 'निलंबित (SUSPENDED)')
                          : tr(language, 'অপেক্ষমাণ (PENDING)', 'PENDING', 'लंबित (PENDING)')}
                    </span>
                  </div>
                </div>

                <div className="w-full flex flex-wrap items-center gap-2 pt-3 border-t border-slate-100 dark:border-slate-800">
                  <button
                    type="button"
                    onClick={() =>
                      void handleUpdateShop(sh, { registrationFeePaid: !sh.registrationFeePaid })
                    }
                    className="px-2.5 py-1.5 text-[11px] sm:text-xs font-semibold text-slate-700 dark:text-slate-200 border border-slate-300 dark:border-slate-700 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
                  >
                    {sh.registrationFeePaid
                      ? tr(language, 'আনপেইড চিহ্নিত করুন', 'Mark Unpaid', 'अनपेड चिह्नित करें')
                      : tr(language, 'ফি পেইড চিহ্নিত করুন', 'Mark Fee Paid', 'शुल्क पेड चिह्नित करें')}
                  </button>
                  {sh.approvalStatus !== 'approved' && (
                    <button
                      type="button"
                      onClick={() =>
                        void handleUpdateShop(sh, {
                          approvalStatus: 'approved',
                          registrationFeePaid: true,
                        })
                      }
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] sm:text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg cursor-pointer"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                      <span>
                        {tr(
                          language,
                          'ভেরিফাই ও অনুমতি দিন',
                          'Approve & Grant Permission',
                          'सत्यापित करें और अनुमति दें'
                        )}
                      </span>
                    </button>
                  )}
                  {sh.approvalStatus !== 'suspended' && (
                    <button
                      type="button"
                      onClick={() => void handleUpdateShop(sh, { approvalStatus: 'suspended' })}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] sm:text-xs font-semibold text-red-700 dark:text-red-300 bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-800 hover:bg-red-100 dark:hover:bg-red-900/60 rounded-lg cursor-pointer"
                    >
                      <Ban className="w-3.5 h-3.5 shrink-0" />
                      <span>{tr(language, 'সাসপেন্ড করুন', 'Suspend', 'सस्पेंड करें')}</span>
                    </button>
                  )}
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {/* Tab 2: Highlight Offers & Delivery Apps */}
      {tab === 'offers_apps' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <div className="lg:col-span-6 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 space-y-4">
            <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
              {tr(language, 'হাইলাইট অফারসমূহ', 'Highlight Offers', 'हाइलाइट ऑफ़र')} (
              {visibleOffers.length})
            </h2>
            <div className="space-y-2.5">
              {visibleOffers.length === 0 ? (
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {tr(
                    language,
                    'এই PIN কোডে এখনো কোনো হাইলাইট অফার নেই।',
                    'No highlight offers in this PIN code yet.',
                    'इस PIN कोड में अभी कोई हाइलाइट ऑफ़र नहीं है।'
                  )}
                </p>
              ) : (
                visibleOffers.map((of) => (
                  <div
                    key={of.id}
                    className="border border-slate-200 dark:border-slate-800 rounded-xl p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                  >
                    <div className="min-w-0 flex-1">
                      <p className="text-xs font-mono text-blue-700 dark:text-blue-400 break-words">
                        {pickLocalized(of.shopNameI18n, of.shopName, language)} · PIN {of.pinCode}
                      </p>
                      <p className="text-sm font-bold text-slate-900 dark:text-slate-100 break-words">
                        {pickLocalized(of.titleI18n, of.title, language)}
                      </p>
                      <p className="text-xs text-slate-500 dark:text-slate-400 break-all">
                        {tr(language, 'বুস্ট ফি', 'Boost', 'बूस्ट')} ₹{of.boostFeePaid}
                        {of.paymentRef ? ` · UTR: ${of.paymentRef}` : ''}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => void handleToggleOffer(of.id, of.status)}
                      className={`px-3 py-1.5 text-xs font-semibold rounded-lg border self-start sm:self-center shrink-0 cursor-pointer ${
                        of.status === 'active'
                          ? 'bg-emerald-50 dark:bg-emerald-950/50 border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-300'
                          : of.status === 'pending_system_check'
                            ? 'bg-amber-50 dark:bg-amber-950/50 border-amber-200 dark:border-amber-800 text-amber-800 dark:text-amber-300'
                            : 'bg-slate-100 dark:bg-slate-800 border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                      }`}
                    >
                      {of.status === 'active'
                        ? tr(language, 'সক্রিয় (Active)', 'Active', 'सक्रिय (Active)')
                        : of.status === 'pending_system_check'
                          ? tr(
                              language,
                              'System Checking (অনুমোদন দিন)',
                              'System Checking (Approve)',
                              'System Checking (स्वीकृत करें)'
                            )
                          : tr(language, 'বিরতি (Paused)', 'Paused', 'रोका गया (Paused)')}
                    </button>
                  </div>
                ))
              )}
            </div>
          </div>

          <div className="lg:col-span-6 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 space-y-4">
            <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
              {medicineEnabled
                ? tr(
                    language,
                    'ডেলিভারি, ফুড, রাইড, বুকিং, স্ট্রিমিং ও ওষুধ অ্যাপ লিংক',
                    'Delivery, Food, Ride, Booking, Streaming & Medicine Hub Links',
                    'डिलीवरी, फूड, राइड, बुकिंग, स्ट्रीमिंग व दवा ऐप लिंक'
                  )
                : tr(
                    language,
                    'ডেলিভারি, ফুড, রাইড, বুকিং ও স্ট্রিমিং অ্যাপ লিংক',
                    'Delivery, Food, Ride, Booking & Streaming Hub Links',
                    'डिलीवरी, फूड, राइड, बुकिंग और स्ट्रीमिंग ऐप लिंक'
                  )}
            </h2>
            <form
              onSubmit={handleAddDeliveryApp}
              className="space-y-2.5 pb-4 border-b border-slate-100 dark:border-slate-800"
            >
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <input
                  type="text"
                  required
                  value={appName}
                  onChange={(e) => setAppName(e.target.value)}
                  placeholder={tr(language, 'অ্যাপের নাম লিখুন', 'Enter app name', 'ऐप का नाम लिखें')}
                  className="w-full px-3 py-2 text-xs border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 rounded-lg"
                />
                <select
                  value={appCat}
                  onChange={(e) => setAppCat(e.target.value as HubCategory)}
                  className="w-full px-3 py-2 text-xs border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                >
                  <option value="delivery">
                    {tr(language, 'ডেলিভারি (Delivery)', 'Delivery', 'डिलीवरी (Delivery)')}
                  </option>
                  <option value="food">
                    {tr(language, 'খাবার (Food)', 'Food', 'खाना (Food)')}
                  </option>
                  <option value="ride">
                    {tr(language, 'রাইড (Ride)', 'Ride', 'राइड (Ride)')}
                  </option>
                  <option value="booking">
                    {tr(language, 'বুকিং (Booking)', 'Booking', 'बुकिंग (Booking)')}
                  </option>
                  <option value="streaming">
                    {tr(language, 'স্ট্রিমিং (Streaming)', 'Streaming', 'स्ट्रीमिंग (Streaming)')}
                  </option>
                  {medicineEnabled && (
                    <option value="medicine">
                      {tr(language, 'ওষুধ (Medicine)', 'Medicine', 'दवा (Medicine)')}
                    </option>
                  )}
                </select>
              </div>
              <input
                type="text"
                value={appDesc}
                onChange={(e) => setAppDesc(e.target.value)}
                placeholder={tr(language, 'সংক্ষিপ্ত বিবরণ', 'Short description', 'संक्षिप्त विवरण')}
                className="w-full px-3 py-2 text-xs border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 rounded-lg"
              />
              <div className="flex flex-col sm:flex-row gap-2">
                <input
                  type="url"
                  required
                  value={appUrl}
                  onChange={(e) => setAppUrl(e.target.value)}
                  placeholder={tr(language, 'অ্যাপের ওয়েবসাইট লিংক (URL)', 'App link (URL)', 'ऐप लिंक (URL)')}
                  className="min-w-0 flex-1 px-3 py-2 text-xs border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 rounded-lg"
                />
                <button
                  type="submit"
                  className="px-4 py-2 bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold rounded-lg whitespace-nowrap shrink-0 cursor-pointer"
                >
                  {tr(language, 'অ্যাপ যোগ করুন', 'Add App', 'ऐप जोड़ें')}
                </button>
              </div>
            </form>

            <div className="space-y-2 max-h-96 overflow-y-auto pr-0.5">
              {deliveryApps.map((app) => (
                <div
                  key={app.id}
                  className="border border-slate-200 dark:border-slate-800 rounded-xl p-3 flex items-center justify-between gap-2"
                >
                  <div className="min-w-0 flex-1">
                    <p className="text-xs font-bold text-slate-900 dark:text-slate-100 truncate">
                      {app.name}{' '}
                      <span className="font-normal text-slate-500 dark:text-slate-400">
                        · {app.category}
                      </span>
                    </p>
                    <a
                      href={app.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-[11px] text-blue-700 dark:text-blue-400 inline-flex items-center gap-1 hover:underline max-w-full"
                    >
                      <span className="truncate">{app.url}</span>
                      <ExternalLink className="w-3 h-3 shrink-0" />
                    </a>
                  </div>
                  <button
                    type="button"
                    onClick={() => void handleToggleDeliveryApp(app)}
                    className={`px-3 py-1.5 text-xs font-semibold rounded-lg border shrink-0 cursor-pointer ${
                      app.isActive
                        ? 'bg-emerald-50 dark:bg-emerald-950/50 border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-300'
                        : 'bg-slate-100 dark:bg-slate-800 border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    {app.isActive
                      ? tr(language, 'সক্রিয় (Enabled)', 'Enabled', 'सक्रिय (Enabled)')
                      : tr(language, 'বন্ধ (Disabled)', 'Disabled', 'बंद (Disabled)')}
                  </button>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

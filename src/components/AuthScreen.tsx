import React, { useEffect, useState } from 'react';
import type { User as FirebaseUser } from 'firebase/auth';
import { isAdminEmail, PRIMARY_OWNER_MOBILE } from '../firebaseConfig';
import {
  detectLocationAndAddress,
  GpsDetectError,
  type DetectedLocationResult,
} from '../utils/gpsLocation';
import { DEFAULT_HERO_COPY, pickLocalized, t, tr } from '../i18n';
import type { AppConfig, Language, RoleInvite, ThemeMode, UserProfile } from '../types';
import {
  completeUserProfile,
  confirmGmailResetWithCode,
  loginWithMobileOrEmailPassword,
  registerWithEmailPassword,
  saveOrUpdateAccountPassword,
  sendGmailPasswordReset,
  signInWithGoogleAccount,
  signOutAccount,
} from '../services/firestoreDb';
import { MapLocationWidget } from './MapLocationWidget';
import { AppFooter } from './AppFooter';
import { LanguageBar } from './LanguageBar';
import {
  Store,
  ShieldCheck,
  ArrowRight,
  Crosshair,
  AlertCircle,
  CheckCircle2,
  Sun,
  Moon,
  LogOut,
  Eye,
  EyeOff,
  KeyRound,
  Mail,
  Smartphone,
} from 'lucide-react';

interface AuthScreenProps {
  language: Language;
  config: AppConfig;
  theme: ThemeMode;
  firebaseUser: FirebaseUser | null;
  pendingInvite: RoleInvite | null;
  onLanguageChange: (lang: Language) => void;
  onThemeChange: (theme: ThemeMode) => void;
  onAuthenticated: (user: UserProfile) => void;
}

type AuthPanelMode = 'login' | 'register' | 'forgot';

function formatAuthErrorMessage(err: any, language: Language): string {
  const code = String(err?.code || '');
  const rawMsg = String(err?.message || '');

  if (code === 'auth/operation-not-allowed') {
    return tr(
      language,
      'Firebase Console-এ Email/Password চালু করা নেই। অনুগ্রহ করে ওপরের "Continue with Google" ব্যবহার করুন, অথবা App Owner Firebase Console -> Authentication -> Sign-in method থেকে Email/Password অন করুন।',
      'Email/Password sign-in is not enabled in Firebase Console yet. Use "Continue with Google" below, or enable Email/Password under Firebase Console -> Authentication -> Sign-in method.',
      'Firebase Console में Email/Password अभी चालू नहीं है। कृपया "Continue with Google" उपयोग करें या Firebase Console -> Authentication -> Sign-in method से इसे चालू करें।'
    );
  }
  if (
    code === 'auth/invalid-credential' ||
    code === 'auth/wrong-password' ||
    code === 'auth/user-not-found'
  ) {
    return tr(
      language,
      'মোবাইল নম্বর/ইমেইল বা পাসওয়ার্ড সঠিক নয়। পাসওয়ার্ড ভুলে গেলে "Forgot Password?" থেকে Gmail-এ রিসেট মেসেজ পাঠান।',
      'Invalid Mobile/Email or Password. Use "Forgot Password?" below to reset via your Gmail.',
      'मोबाइल नंबर/ईमेल या पासवर्ड गलत है। नीचे "Forgot Password?" से Gmail द्वारा रीसेट करें।'
    );
  }
  if (code === 'auth/email-already-in-use') {
    return tr(
      language,
      'এই Gmail দিয়ে আগেই অ্যাকাউন্ট তৈরি আছে। Sign In ট্যাব থেকে পাসওয়ার্ড বা Google দিয়ে লগইন করুন।',
      'An account with this Gmail already exists. Please use Sign In or Continue with Google.',
      'इस Gmail से पहले से अकाउंट बना है। कृपया Sign In या Google से लॉगिन करें।'
    );
  }
  if (code === 'auth/weak-password') {
    return tr(
      language,
      'পাসওয়ার্ড কমপক্ষে ৬ অক্ষরের হতে হবে।',
      'Password must be at least 6 characters long.',
      'पासवर्ड कम से कम 6 अक्षरों का होना चाहिए।'
    );
  }
  if (
    code === 'auth/popup-blocked' ||
    code === 'auth/popup-closed-by-user' ||
    code === 'auth/cancelled-popup-request'
  ) {
    return tr(
      language,
      'ব্রাউজার পপ-আপ ব্লক করেছে অথবা উইন্ডো বন্ধ করা হয়েছে। দয়া করে পপ-আপ এলাউ করুন বা আবার চেষ্টা করুন।',
      'Popup was blocked or closed. Please allow popups or try again.',
      'पॉप-अप ब्लॉक किया गया या बंद कर दिया गया। कृपया पॉप-अप की अनुमति दें।'
    );
  }
  if (code === 'auth/unauthorized-domain') {
    return tr(
      language,
      'এই ডোমেইনটি Firebase Console-এ Authorize করা নেই।',
      'This domain is not authorized in Firebase Console -> Authentication -> Settings.',
      'यह डोमेन Firebase Console में अधिकृत नहीं है।'
    );
  }
  return rawMsg || tr(language, 'লগইন সম্পন্ন হয়নি।', 'Authentication failed.', 'लॉगिन विफल रहा।');
}

export const AuthScreen: React.FC<AuthScreenProps> = ({
  language,
  config,
  theme,
  firebaseUser,
  pendingInvite,
  onLanguageChange,
  onThemeChange,
  onAuthenticated,
}) => {
  const [authMode, setAuthMode] = useState<AuthPanelMode>('login');

  // Mobile/Email + Password Login State
  const [loginIdentifier, setLoginIdentifier] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [showLoginPwd, setShowLoginPwd] = useState(false);

  // Forgot Password via Gmail Verification State
  const [resetIdentifier, setResetIdentifier] = useState('');
  const [resetSentEmail, setResetSentEmail] = useState('');
  const [resetCodeInput, setResetCodeInput] = useState('');
  const [resetNewPwd, setResetNewPwd] = useState('');
  const [showResetCodeStep, setShowResetCodeStep] = useState(false);

  // Registration & Google Profile Completion State
  const [regEmail, setRegEmail] = useState('');
  const [regPassword, setRegPassword] = useState('');
  const [showRegPwd, setShowRegPwd] = useState(false);
  const [optionalGooglePwd, setOptionalGooglePwd] = useState('');
  const [name, setName] = useState(pendingInvite?.name || firebaseUser?.displayName || '');
  const [mobile, setMobile] = useState((pendingInvite?.contactNumber || '').replace(/\D/g, '').slice(-10));
  const [pinCode, setPinCode] = useState(pendingInvite?.pinCode || '');
  const [areaName, setAreaName] = useState(pendingInvite?.areaName || '');
  const [address, setAddress] = useState('');
  const [coords, setCoords] = useState({ lat: 22.5726, lng: 88.3526 });

  const [loading, setLoading] = useState(false);
  const [gpsLoading, setGpsLoading] = useState(false);
  const [gpsMsg, setGpsMsg] = useState('');
  const [error, setError] = useState('');
  const [infoMsg, setInfoMsg] = useState('');

  useEffect(() => {
    if (pendingInvite?.name && !name) {
      setName(pendingInvite.name);
    } else if (firebaseUser?.displayName && !name) {
      setName(firebaseUser.displayName);
    }
    if (pendingInvite?.contactNumber && !mobile) {
      const cleaned = pendingInvite.contactNumber.replace(/\D/g, '').slice(-10);
      if (cleaned) setMobile(cleaned);
    }
    if (pendingInvite?.pinCode && !pinCode) {
      setPinCode(pendingInvite.pinCode);
    }
    if (pendingInvite?.areaName && !areaName) {
      setAreaName(pendingInvite.areaName);
    }
  }, [firebaseUser?.displayName, pendingInvite, name, mobile, pinCode, areaName]);

  useEffect(() => {
    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      const mode = params.get('mode');
      const code = params.get('oobCode');
      const paramEmail = params.get('email');
      if (mode === 'resetPassword' || code || paramEmail) {
        setAuthMode('forgot');
        setShowResetCodeStep(true);
        if (code) {
          setResetCodeInput(code);
        }
        if (paramEmail) {
          setResetIdentifier(paramEmail);
        }
        setInfoMsg(
          tr(
            language,
            'পাসওয়ার্ড রিসেট লিংক থেকে এসেছেন। নিচের বক্সে আপনার নতুন পাসওয়ার্ড দিয়ে রিসেট সম্পন্ন করুন।',
            'Password reset link active. Enter your new password below to complete reset.',
            'पासवर्ड रीसेट लिंक सक्रिय है। नीचे अपना नया पासवर्ड दर्ज करें।'
          )
        );
      }
    }
  }, [language]);

  const LEGACY_TAGLINE = 'আপনার এলাকার বিশ্বস্ত দোকান ও ডেলিভারি হাব';
  const LEGACY_DESC =
    'একবার আপনার ঠিকানা, PIN কোড ও ম্যাপ লোকেশন সেভ করুন—অ্যাপ খুললেই স্বয়ংক্রিয়ভাবে আপনার এলাকার সেরা অফার, দোকান, ওষুধ, খাবার ও ডেলিভারি হাব সামনে চলে আসবে।';
  const LEGACY_HIGHLIGHT_1 = 'এলাকার আসল দোকান · COD ও দোকানদারের সরাসরি UPI/QR';
  const LEGACY_HIGHLIGHT_2 = 'দোকানদার ও App Owner প্যানেল ভেতরের মেনুতে';

  const brandName =
    config.appName && config.appName !== 'Mcart' ? config.appName : t(language, 'brandName');
  const rawHeroTagline = (config.heroTagline || '').trim();
  const isDefaultTagline =
    !rawHeroTagline ||
    rawHeroTagline === LEGACY_TAGLINE ||
    rawHeroTagline === DEFAULT_HERO_COPY.heroTagline.bn ||
    rawHeroTagline === DEFAULT_HERO_COPY.heroTagline.en ||
    rawHeroTagline === DEFAULT_HERO_COPY.heroTagline.hi;
  const heroTagline = isDefaultTagline
    ? DEFAULT_HERO_COPY.heroTagline[language] || DEFAULT_HERO_COPY.heroTagline.en || ''
    : pickLocalized(config.heroTaglineI18n, config.heroTagline, language);

  const rawHeroDesc = (config.heroDescription || '').trim();
  const isDefaultDesc =
    !rawHeroDesc ||
    rawHeroDesc === LEGACY_DESC ||
    rawHeroDesc === DEFAULT_HERO_COPY.heroDescription.bn ||
    rawHeroDesc === DEFAULT_HERO_COPY.heroDescription.en ||
    rawHeroDesc === DEFAULT_HERO_COPY.heroDescription.hi;
  const heroDescription = isDefaultDesc
    ? DEFAULT_HERO_COPY.heroDescription[language] || DEFAULT_HERO_COPY.heroDescription.en || ''
    : pickLocalized(config.heroDescriptionI18n, config.heroDescription, language);
  const heroImageUrl =
    config.heroImageUrl || '/src/assets/images/hero_velo_market_1795271862191.jpg';

  const rawH1 = (config.heroHighlight1 ?? '').trim();
  const isDefaultH1 =
    config.heroHighlight1 === undefined ||
    rawH1 === LEGACY_HIGHLIGHT_1 ||
    rawH1 === DEFAULT_HERO_COPY.heroHighlight1.bn ||
    rawH1 === DEFAULT_HERO_COPY.heroHighlight1.en ||
    rawH1 === DEFAULT_HERO_COPY.heroHighlight1.hi;
  const heroHighlight1 = isDefaultH1
    ? DEFAULT_HERO_COPY.heroHighlight1[language] || DEFAULT_HERO_COPY.heroHighlight1.en || ''
    : rawH1 === ''
      ? ''
      : pickLocalized(config.heroHighlight1I18n, config.heroHighlight1, language);

  const rawH2 = (config.heroHighlight2 ?? '').trim();
  const isDefaultH2 =
    config.heroHighlight2 === undefined ||
    rawH2 === LEGACY_HIGHLIGHT_2 ||
    rawH2 === DEFAULT_HERO_COPY.heroHighlight2.bn ||
    rawH2 === DEFAULT_HERO_COPY.heroHighlight2.en ||
    rawH2 === DEFAULT_HERO_COPY.heroHighlight2.hi;
  const heroHighlight2 = isDefaultH2
    ? DEFAULT_HERO_COPY.heroHighlight2[language] || DEFAULT_HERO_COPY.heroHighlight2.en || ''
    : rawH2 === ''
      ? ''
      : pickLocalized(config.heroHighlight2I18n, config.heroHighlight2, language);

  const handleGoogleSignIn = async () => {
    setError('');
    setInfoMsg('');
    setLoading(true);
    try {
      await signInWithGoogleAccount();
    } catch (err: any) {
      setError(formatAuthErrorMessage(err, language));
    } finally {
      setLoading(false);
    }
  };

  const handleMobileOrEmailLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setInfoMsg('');
    if (!loginIdentifier.trim() || !loginPassword) {
      setError(
        tr(
          language,
          'মোবাইল নম্বর / Gmail এবং পাসওয়ার্ড দিন।',
          'Please enter Mobile Number / Gmail and Password.',
          'कृपया मोबाइल नंबर / Gmail और पासवर्ड दर्ज करें।'
        )
      );
      return;
    }
    setLoading(true);
    try {
      await loginWithMobileOrEmailPassword(loginIdentifier, loginPassword);
    } catch (err: any) {
      const cleanDigits = loginIdentifier.replace(/\D/g, '').slice(-10);
      const isOwnerLogin = isAdminEmail(loginIdentifier) || cleanDigits === PRIMARY_OWNER_MOBILE;
      const code = String(err?.code || '');
      if (
        isOwnerLogin &&
        (code === 'auth/invalid-credential' ||
          code === 'auth/wrong-password' ||
          code === 'auth/user-not-found')
      ) {
        setError(
          tr(
            language,
            'App Owner মোবাইল (8001507648) + পাসওয়ার্ড দিয়ে লগইন করতে প্রথমে নিচের "Continue with Google" বাটনে ownerayan7@gmail.com দিয়ে লগইন করে App Owner Panel থেকে আপনার পাসওয়ার্ডটি সেভ করে নিন, অথবা "Forgot Password?" থেকে Gmail-এ রিসেট মেসেজ পাঠান।',
            'If you have not linked a password to ownerayan7@gmail.com yet, click "Continue with Google" below first and activate your password inside the App Owner Panel (or use "Forgot Password?").',
            'यदि आपने अभी तक ownerayan7@gmail.com पर पासवर्ड सेट नहीं किया है, तो पहले "Continue with Google" से लॉगिन करके App Owner Panel में पासवर्ड सेव करें।'
          )
        );
      } else {
        setError(formatAuthErrorMessage(err, language));
      }
    } finally {
      setLoading(false);
    }
  };

  const handleSendResetEmail = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setInfoMsg('');
    setLoading(true);
    try {
      const { maskedEmail } = await sendGmailPasswordReset(resetIdentifier);
      setResetSentEmail(maskedEmail);
      setShowResetCodeStep(true);
      setInfoMsg(
        tr(
          language,
          `আপনার ${maskedEmail} Gmail-এ পাসওয়ার্ড রিসেট মেসেজ পাঠানো হয়েছে! Gmail-এর লিংকে ক্লিক করে অথবা সেই লিংক/কোড নিচে পেস্ট করে নতুন পাসওয়ার্ড সেভ করুন।`,
          `Reset email sent to ${maskedEmail}! Click the link in your Gmail inbox or paste the code/link below to set a new password.`,
          `आपके ${maskedEmail} Gmail पर रीसेट संदेश भेज दिया गया है! Gmail लिंक पर क्लिक करें या नीचे कोड पेस्ट करके नया पासवर्ड सेट करें।`
        )
      );
    } catch (err: any) {
      setError(formatAuthErrorMessage(err, language));
    } finally {
      setLoading(false);
    }
  };

  const handleConfirmResetWithCode = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setInfoMsg('');
    if (resetNewPwd.length < 6) {
      setError(
        tr(language, 'নতুন পাসওয়ার্ড কমপক্ষে ৬ অক্ষরের হতে হবে।', 'New password must be at least 6 characters.', 'नया पासवर्ड कम से कम 6 अक्षरों का होना चाहिए।')
      );
      return;
    }
    setLoading(true);
    try {
      const updatedEmail = await confirmGmailResetWithCode(resetCodeInput, resetNewPwd);
      setLoginIdentifier(updatedEmail);
      setLoginPassword('');
      setAuthMode('login');
      setShowResetCodeStep(false);
      setResetCodeInput('');
      setResetNewPwd('');
      setInfoMsg(
        tr(
          language,
          'পাসওয়ার্ড সফলভাবে পরিবর্তন হয়েছে! এখন নতুন পাসওয়ার্ড দিয়ে লগইন করুন।',
          'Password updated successfully! You can now sign in with your new password.',
          'पासवर्ड सफलतापूर्वक बदल गया है! अब नए पासवर्ड से साइन इन करें।'
        )
      );
    } catch (err: any) {
      setError(formatAuthErrorMessage(err, language));
    } finally {
      setLoading(false);
    }
  };

  const handleRegisterAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setInfoMsg('');
    const cleanEmail = regEmail.trim().toLowerCase();
    const cleanMobile = mobile.replace(/\D/g, '').slice(-10);
    const cleanPin = pinCode.replace(/\D/g, '').slice(0, 6);

    if (!cleanEmail.includes('@')) {
      setError(tr(language, 'সঠিক Gmail ঠিকানা দিন।', 'Enter a valid Gmail address.', 'सही Gmail पता दर्ज करें।'));
      return;
    }
    if (isAdminEmail(cleanEmail) || cleanMobile === PRIMARY_OWNER_MOBILE) {
      setError(
        tr(
          language,
          'এই Gmail/নম্বরটি শুধুমাত্র নির্ধারিত App Owner-এর জন্য সংরক্ষিত। অনুগ্রহ করে "Continue with Google" দিয়ে লগইন করুন।',
          'This Gmail/mobile is reserved exclusively for the authorized App Owner. Please use "Continue with Google" to sign in.',
          'यह Gmail/नंबर केवल अधिकृत App Owner के लिए आरक्षित है। कृपया "Continue with Google" से साइन इन करें।'
        )
      );
      return;
    }
    if (cleanMobile.length !== 10) {
      setError(tr(language, 'সঠিক ১০ সংখ্যার মোবাইল নম্বর দিন।', 'Enter a valid 10-digit mobile number.', 'सही 10 अंकों का मोबाइल नंबर दर्ज करें।'));
      return;
    }
    if (regPassword.length < 6) {
      setError(tr(language, 'পাসওয়ার্ড কমপক্ষে ৬ অক্ষরের দিন।', 'Password must be at least 6 characters.', 'पासवर्ड कम से कम 6 अक्षरों का रखें।'));
      return;
    }
    if (cleanPin.length !== 6) {
      setError(tr(language, 'সঠিক ৬ সংখ্যার PIN কোড দিন।', 'Enter a valid 6-digit PIN code.', 'सही 6 अंकों का PIN कोड दर्ज करें।'));
      return;
    }

    setLoading(true);
    try {
      const profile = await registerWithEmailPassword({
        email: cleanEmail,
        password: regPassword,
        name: name.trim(),
        mobile: cleanMobile,
        pinCode: cleanPin,
        areaName: areaName.trim() || `PIN ${cleanPin}`,
        address: address.trim(),
        lat: coords.lat,
        lng: coords.lng,
        language,
      });
      onAuthenticated(profile);
    } catch (err: any) {
      setError(formatAuthErrorMessage(err, language));
    } finally {
      setLoading(false);
    }
  };

  const handleCompleteProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser) return;
    setError('');

    const cleanMobile = mobile.replace(/\D/g, '').slice(-10);
    const cleanPin = pinCode.replace(/\D/g, '').slice(0, 6);
    if (cleanMobile.length !== 10) {
      setError(
        tr(
          language,
          'সঠিক ১০ সংখ্যার মোবাইল নম্বর দিন।',
          'Please enter a valid 10-digit mobile number.',
          'कृपया सही 10 अंकों का मोबाइल नंबर दर्ज करें।'
        )
      );
      return;
    }
    if (cleanPin.length !== 6) {
      setError(
        tr(
          language,
          'সঠিক ৬ সংখ্যার PIN কোড দিন।',
          'Please enter a valid 6-digit PIN code.',
          'कृपया सही 6 अंकों का PIN कोड दर्ज करें।'
        )
      );
      return;
    }

    setLoading(true);
    try {
      if (optionalGooglePwd.trim().length >= 6) {
        await saveOrUpdateAccountPassword(optionalGooglePwd.trim()).catch(() => {});
      }
      const profile = await completeUserProfile(firebaseUser, {
        name: name.trim() || firebaseUser.displayName || 'Customer',
        mobile: cleanMobile,
        pinCode: cleanPin,
        areaName: areaName.trim() || `PIN ${cleanPin}`,
        address: address.trim(),
        lat: coords.lat,
        lng: coords.lng,
        language,
        pendingInvite,
      });
      onAuthenticated(profile);
    } catch (err: any) {
      setError(formatAuthErrorMessage(err, language));
    } finally {
      setLoading(false);
    }
  };

  const applyDetectedOnboardingLocation = (res: DetectedLocationResult) => {
    setCoords({ lat: res.lat, lng: res.lng });
    if (res.pinCode && res.pinCode.length === 6) setPinCode(res.pinCode);
    if (res.areaName) setAreaName(res.areaName);
    if (res.fullAddress) setAddress(res.fullAddress);
    if (res.pinCode || res.areaName || res.fullAddress) {
      setGpsMsg(t(language, 'gpsSuccess'));
      setTimeout(() => setGpsMsg(''), 4000);
    }
  };

  const handleGpsAutoDetect = async () => {
    if (gpsLoading) return;
    setError('');
    setGpsLoading(true);
    setGpsMsg(t(language, 'gpsDetecting'));
    try {
      const res = await detectLocationAndAddress();
      applyDetectedOnboardingLocation(res);
    } catch (err: any) {
      setGpsMsg('');
      if (err instanceof GpsDetectError && err.code === 'UNSUPPORTED') {
        setError(
          tr(
            language,
            'আপনার ডিভাইসে GPS কাজ করছে না।',
            'GPS is not supported on this device.',
            'आपके डिवाइस पर GPS समर्थित नहीं है।'
          )
        );
      } else {
        setError(t(language, 'gpsFailed'));
      }
    } finally {
      setGpsLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 flex flex-col justify-between transition-colors selection:bg-blue-600 selection:text-white">
      <header className="bg-white/95 dark:bg-slate-900/95 backdrop-blur-md border-b border-slate-200 dark:border-slate-800 sticky top-0 z-40 px-4 sm:px-6 py-3">
        <div className="max-w-7xl mx-auto flex flex-wrap items-center justify-between gap-2.5 sm:gap-3">
          <div className="flex items-center gap-2.5 min-w-0 shrink-0">
            <span className="w-9 h-9 rounded-xl overflow-hidden border border-slate-200 dark:border-slate-700 shrink-0 bg-white">
              <img
                src="/assets/aistudio/1795871860516_43a050f6.png"
                alt={brandName}
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover"
              />
            </span>
            <h1 className="font-bold text-lg tracking-tight text-blue-700 dark:text-blue-400 truncate whitespace-nowrap">
              {brandName}
            </h1>
          </div>

          <div className="flex flex-wrap items-center gap-2 max-w-full min-w-0">
            <LanguageBar language={language} onChange={onLanguageChange} variant="header" />

            <div
              role="group"
              aria-label={tr(language, 'দিন ও রাত মোড', 'Day and Night Mode', 'डे और नाइट मोड')}
              className="flex items-center p-1 rounded-xl bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 gap-0.5"
            >
              <button
                type="button"
                onClick={() => onThemeChange('light')}
                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-bold transition-colors cursor-pointer whitespace-nowrap ${
                  theme === 'light'
                    ? 'bg-white text-amber-600 border border-slate-200 shadow-xs'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                <Sun className="w-3.5 h-3.5 shrink-0" />
                <span>{tr(language, 'দিন', 'Day', 'डे')}</span>
              </button>
              <button
                type="button"
                onClick={() => onThemeChange('dark')}
                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-bold transition-colors cursor-pointer whitespace-nowrap ${
                  theme === 'dark'
                    ? 'bg-slate-900 text-indigo-300 border border-slate-700 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <Moon className="w-3.5 h-3.5 shrink-0" />
                <span>{tr(language, 'রাত', 'Night', 'नाइट')}</span>
              </button>
            </div>
          </div>
        </div>
      </header>

      <main className="flex-1 flex flex-col lg:flex-row items-center justify-center p-4 sm:p-6 lg:p-12 max-w-7xl mx-auto w-full gap-8 lg:gap-12">
        {/* Left Hero Showcase (100% live from App Owner Cloud Config) */}
        <div className="flex-1 space-y-5 text-center lg:text-left max-w-xl w-full">
          <p className="text-xs font-semibold text-blue-700 dark:text-blue-400 tracking-wide">
            {brandName} · {tr(language, 'স্মার্ট লোকাল মার্কেটপ্লেস', 'Smart Hyperlocal Marketplace', 'स्मार्ट लोकल मार्केटप्लेस')}
          </p>

          <h2 className="text-2xl sm:text-3xl lg:text-4xl font-extrabold tracking-tight leading-tight text-slate-900 dark:text-white [text-wrap:balance]">
            {heroTagline}
          </h2>

          <p className="text-slate-600 dark:text-slate-300 text-sm lg:text-base leading-relaxed">
            {heroDescription}
          </p>

          <div className="rounded-2xl overflow-hidden border border-slate-200 dark:border-slate-800 shadow-md bg-slate-100 dark:bg-slate-900">
            <img
              src={heroImageUrl}
              alt={heroTagline}
              referrerPolicy="no-referrer"
              className="w-full h-48 sm:h-56 object-cover"
            />
          </div>

          {(heroHighlight1 || heroHighlight2) && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
              {heroHighlight1 && (
                <div className="p-3.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-xs flex items-start space-x-3 text-left">
                  <ShieldCheck className="w-5 h-5 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                  <h4 className="font-semibold text-xs text-slate-800 dark:text-slate-200">
                    {heroHighlight1}
                  </h4>
                </div>
              )}
              {heroHighlight2 && (
                <div className="p-3.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-xs flex items-start space-x-3 text-left">
                  <Store className="w-5 h-5 text-teal-600 dark:text-teal-400 shrink-0 mt-0.5" />
                  <h4 className="font-semibold text-xs text-slate-800 dark:text-slate-200">
                    {heroHighlight2}
                  </h4>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Right Card: Google Sign-In + Mobile/Gmail Password + Gmail Reset OR Profile Completion */}
        <div className="w-full max-w-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-xl overflow-hidden p-6 lg:p-7 space-y-4">
          {!firebaseUser ? (
            <>
              {/* Mode Switcher */}
              <div className="grid grid-cols-2 gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-xl">
                <button
                  type="button"
                  onClick={() => {
                    setAuthMode('login');
                    setError('');
                    setInfoMsg('');
                  }}
                  className={`py-2 text-xs font-bold rounded-lg transition-colors cursor-pointer ${
                    authMode === 'login' || authMode === 'forgot'
                      ? 'bg-white dark:bg-slate-900 text-blue-700 dark:text-blue-400 shadow-xs'
                      : 'text-slate-600 dark:text-slate-300'
                  }`}
                >
                  {tr(language, 'লগইন করুন (Sign In)', 'Sign In', 'साइन इन')}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setAuthMode('register');
                    setError('');
                    setInfoMsg('');
                  }}
                  className={`py-2 text-xs font-bold rounded-lg transition-colors cursor-pointer ${
                    authMode === 'register'
                      ? 'bg-white dark:bg-slate-900 text-blue-700 dark:text-blue-400 shadow-xs'
                      : 'text-slate-600 dark:text-slate-300'
                  }`}
                >
                  {tr(language, 'নতুন অ্যাকাউন্ট (Register)', 'Create Account', 'नया अकाउंट')}
                </button>
              </div>

              {error && (
                <div className="p-3 rounded-xl bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-800/60 text-red-700 dark:text-red-200 text-xs flex items-start space-x-2">
                  <AlertCircle className="w-4 h-4 text-red-600 dark:text-red-400 shrink-0 mt-0.5" />
                  <span>{error}</span>
                </div>
              )}

              {infoMsg && (
                <div className="p-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800/60 text-emerald-800 dark:text-emerald-200 text-xs flex items-start space-x-2">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                  <span>{infoMsg}</span>
                </div>
              )}

              {authMode === 'login' && (
                <div className="space-y-4">
                  <form onSubmit={handleMobileOrEmailLogin} className="space-y-3">
                    <div className="space-y-1">
                      <label className="text-xs font-semibold text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
                        <Smartphone className="w-3.5 h-3.5 text-blue-700 dark:text-blue-400" />
                        <span>
                          {tr(
                            language,
                            'মোবাইল নম্বর অথবা Gmail',
                            'Mobile Number or Gmail',
                            'मोबाइल नंबर या Gmail'
                          )}
                        </span>
                      </label>
                      <input
                        type="text"
                        required
                        value={loginIdentifier}
                        onChange={(e) => setLoginIdentifier(e.target.value)}
                        placeholder={tr(
                          language,
                          '১০ সংখ্যার মোবাইল নম্বর বা Gmail লিখুন',
                          '10-digit mobile number or Gmail',
                          '10 अंकों का मोबाइल नंबर या Gmail दर्ज करें'
                        )}
                        className="w-full px-3.5 py-2.5 rounded-xl bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 text-sm focus:outline-none focus:border-blue-600 text-slate-900 dark:text-slate-100"
                      />
                    </div>

                    <div className="space-y-1">
                      <div className="flex items-center justify-between">
                        <label className="text-xs font-semibold text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
                          <KeyRound className="w-3.5 h-3.5 text-blue-700 dark:text-blue-400" />
                          <span>{t(language, 'passwordLabel')}</span>
                        </label>
                        <button
                          type="button"
                          onClick={() => {
                            setResetIdentifier(loginIdentifier);
                            setAuthMode('forgot');
                            setError('');
                            setInfoMsg('');
                          }}
                          className="text-[11px] font-bold text-blue-700 dark:text-blue-400 hover:underline cursor-pointer"
                        >
                          {tr(
                            language,
                            'পাসওয়ার্ড ভুলে গেছেন? (Gmail রিসেট)',
                            'Forgot Password?',
                            'पासवर्ड भूल गए?'
                          )}
                        </button>
                      </div>
                      <div className="relative">
                        <input
                          type={showLoginPwd ? 'text' : 'password'}
                          required
                          value={loginPassword}
                          onChange={(e) => setLoginPassword(e.target.value)}
                          placeholder={tr(language, 'পাসওয়ার্ড লিখুন', 'Enter password', 'पासवर्ड दर्ज करें')}
                          className="w-full pl-3.5 pr-10 py-2.5 rounded-xl bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 text-sm focus:outline-none focus:border-blue-600 text-slate-900 dark:text-slate-100"
                        />
                        <button
                          type="button"
                          onClick={() => setShowLoginPwd((v) => !v)}
                          aria-label={tr(language, 'পাসওয়ার্ড দেখান/লুকান', 'Toggle password visibility', 'पासवर्ड दिखाएं/छुपाएं')}
                          className="absolute right-2.5 top-2.5 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
                        >
                          {showLoginPwd ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                        </button>
                      </div>
                    </div>

                    <button
                      type="submit"
                      disabled={loading}
                      className="w-full py-2.5 px-4 rounded-xl bg-slate-900 dark:bg-slate-800 hover:bg-slate-800 dark:hover:bg-slate-700 disabled:opacity-50 text-white font-bold text-sm transition-colors flex items-center justify-center gap-2 cursor-pointer"
                    >
                      <span>
                        {loading
                          ? '...'
                          : tr(
                              language,
                              'মোবাইল / পাসওয়ার্ড দিয়ে লগইন',
                              'Sign In with Mobile / Password',
                              'मोबाइल / पासवर्ड से साइन इन करें'
                            )}
                      </span>
                      <ArrowRight className="w-4 h-4" />
                    </button>
                  </form>

                  <div className="relative flex items-center py-1">
                    <div className="flex-grow border-t border-slate-200 dark:border-slate-800" />
                    <span className="shrink mx-3 text-[11px] font-bold uppercase text-slate-400">
                      {tr(language, 'অথবা', 'OR', 'या')}
                    </span>
                    <div className="flex-grow border-t border-slate-200 dark:border-slate-800" />
                  </div>

                  <button
                    type="button"
                    disabled={loading}
                    onClick={handleGoogleSignIn}
                    className="w-full py-3 px-4 rounded-xl bg-blue-700 hover:bg-blue-800 disabled:opacity-50 text-white font-bold text-sm shadow-md transition-colors flex items-center justify-center gap-2.5 cursor-pointer"
                  >
                    <svg className="w-5 h-5 bg-white rounded-full p-0.5 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                      <path fill="#4285F4" d="M23.745 12.27c0-.79-.07-1.54-.19-2.27H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-8.97z" />
                      <path fill="#34A853" d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24z" />
                      <path fill="#FBBC05" d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14z" />
                      <path fill="#EA4335" d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96z" />
                    </svg>
                    <span>
                      {tr(
                        language,
                        'Google দিয়ে চালিয়ে যান (১-ট্যাপ)',
                        'Continue with Google (1-Tap)',
                        'Google से आगे बढ़ें (1-टैप)'
                      )}
                    </span>
                  </button>
                </div>
              )}

              {authMode === 'forgot' && (
                <div className="space-y-4">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-sm font-extrabold text-slate-900 dark:text-white flex items-center gap-1.5">
                      <Mail className="w-4 h-4 text-blue-700 dark:text-blue-400" />
                      <span>
                        {tr(
                          language,
                          'Gmail মেসেজ দিয়ে পাসওয়ার্ড পরিবর্তন',
                          'Reset Password via Gmail',
                          'Gmail संदेश से पासवर्ड रीसेट करें'
                        )}
                      </span>
                    </h3>
                    <button
                      type="button"
                      onClick={() => {
                        setAuthMode('login');
                        setError('');
                      }}
                      className="text-xs font-semibold text-blue-700 dark:text-blue-400 hover:underline cursor-pointer"
                    >
                      ← {tr(language, 'ফিরে যান', 'Back', 'वापस')}
                    </button>
                  </div>

                  <form onSubmit={handleSendResetEmail} className="space-y-3">
                    <input
                      type="text"
                      required
                      value={resetIdentifier}
                      onChange={(e) => setResetIdentifier(e.target.value)}
                      placeholder={tr(
                        language,
                        'আপনার ১০ সংখ্যার মোবাইল বা Gmail লিখুন',
                        'Enter your 10-digit Mobile or Gmail',
                        'अपना 10 अंकों का मोबाइल या Gmail दर्ज करें'
                      )}
                      className="w-full px-3.5 py-2.5 rounded-xl bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 text-sm text-slate-900 dark:text-slate-100"
                    />
                    <button
                      type="submit"
                      disabled={loading}
                      className="w-full py-2.5 px-4 rounded-xl bg-blue-700 hover:bg-blue-800 disabled:opacity-50 text-white font-bold text-xs sm:text-sm cursor-pointer"
                    >
                      {loading
                        ? '...'
                        : tr(
                            language,
                            'Gmail-এ রিসেট কোড / লিংক পাঠান',
                            'Send Verification Message to Gmail',
                            'Gmail पर रीसेट संदेश भेजें'
                          )}
                    </button>
                  </form>

                  <div className="pt-2 border-t border-slate-100 dark:border-slate-800">
                    <button
                      type="button"
                      onClick={() => setShowResetCodeStep((v) => !v)}
                      className="text-xs font-semibold text-slate-600 dark:text-slate-300 hover:underline cursor-pointer"
                    >
                      {showResetCodeStep
                        ? tr(language, 'কোড বক্স লুকান', 'Hide Gmail code entry', 'कोड बॉक्स छुपाएं')
                        : tr(
                            language,
                            'Gmail-এ আসা কোড বা লিংক পেয়েছেন? এখানে দিয়েই নতুন পাসওয়ার্ড দিন →',
                            'Already received the code/link in Gmail? Enter it here →',
                            'Gmail में कोड/लिंक मिल गया? यहाँ दर्ज करें →'
                          )}
                    </button>

                    {showResetCodeStep && (
                      <form onSubmit={handleConfirmResetWithCode} className="mt-3 space-y-2.5">
                        {resetSentEmail && (
                          <p className="text-[11px] text-emerald-700 dark:text-emerald-400">
                            {tr(
                              language,
                              `Gmail চেক করুন (${resetSentEmail}) — মেসেজের লিংকে ক্লিক করুন অথবা লিংক/কোড নিচে দিন:`,
                              `Check ${resetSentEmail} — click the link in Gmail OR paste the link/oobCode below:`,
                              `${resetSentEmail} चेक करें — लिंक पर क्लिक करें या नीचे पेस्ट करें:`
                            )}
                          </p>
                        )}
                        <input
                          type="text"
                          required
                          value={resetCodeInput}
                          onChange={(e) => setResetCodeInput(e.target.value)}
                          placeholder={tr(
                            language,
                            'Gmail-এর রিসেট কোড বা লিংক পেস্ট করুন',
                            'Paste reset code or link from Gmail',
                            'Gmail से मिला कोड या लिंक पेस्ट करें'
                          )}
                          className="w-full px-3 py-2 rounded-xl bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 text-xs font-mono text-slate-900 dark:text-slate-100"
                        />
                        <input
                          type="password"
                          required
                          minLength={6}
                          value={resetNewPwd}
                          onChange={(e) => setResetNewPwd(e.target.value)}
                          placeholder={tr(
                            language,
                            'নতুন পাসওয়ার্ড লিখুন (কমপক্ষে ৬ অক্ষর)',
                            'Enter new password (min 6 chars)',
                            'नया पासवर्ड दर्ज करें (कम से कम 6 अक्षर)'
                          )}
                          className="w-full px-3 py-2 rounded-xl bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 text-xs text-slate-900 dark:text-slate-100"
                        />
                        <button
                          type="submit"
                          disabled={loading}
                          className="w-full py-2.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 disabled:opacity-50 text-white text-xs font-bold cursor-pointer"
                        >
                          {tr(language, 'নতুন পাসওয়ার্ড সেভ করুন', 'Confirm New Password', 'नया पासवर्ड सेव करें')}
                        </button>
                      </form>
                    )}
                  </div>
                </div>
              )}

              {authMode === 'register' && (
                <div className="space-y-4">
                  <button
                    type="button"
                    disabled={loading}
                    onClick={handleGoogleSignIn}
                    className="w-full py-3 px-4 rounded-xl bg-blue-700 hover:bg-blue-800 disabled:opacity-50 text-white font-bold text-sm shadow-md transition-colors flex items-center justify-center gap-2.5 cursor-pointer"
                  >
                    <svg className="w-5 h-5 bg-white rounded-full p-0.5 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                      <path fill="#4285F4" d="M23.745 12.27c0-.79-.07-1.54-.19-2.27H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-8.97z" />
                      <path fill="#34A853" d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24z" />
                      <path fill="#FBBC05" d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14z" />
                      <path fill="#EA4335" d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96z" />
                    </svg>
                    <span>
                      {tr(
                        language,
                        'Google দিয়ে সরাসরি রেজিস্ট্রেশন করুন',
                        'Register directly with Google Account',
                        'Google अकाउंट से सीधे पंजीकरण करें'
                      )}
                    </span>
                  </button>

                  <div className="relative flex items-center py-0.5">
                    <div className="flex-grow border-t border-slate-200 dark:border-slate-800" />
                    <span className="shrink mx-3 text-[11px] font-bold uppercase text-slate-400">
                      {tr(language, 'অথবা ফর্ম পূরণ করুন', 'OR FILL FORM', 'या फॉर्म भरें')}
                    </span>
                    <div className="flex-grow border-t border-slate-200 dark:border-slate-800" />
                  </div>

                  <form onSubmit={handleRegisterAccount} className="space-y-3">
                    <div className="space-y-1">
                      <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                        {t(language, 'nameLabel')} *
                      </label>
                      <input
                        type="text"
                        required
                        value={name}
                        onChange={(e) => setName(e.target.value)}
                        placeholder={tr(language, 'আপনার পুরো নাম', 'Your full name', 'आपका पूरा नाम')}
                        className="w-full px-3 py-2.5 rounded-xl bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 text-sm text-slate-900 dark:text-slate-100"
                      />
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      <div className="space-y-1">
                        <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                          Gmail *
                        </label>
                        <input
                          type="email"
                          required
                          value={regEmail}
                          onChange={(e) => setRegEmail(e.target.value)}
                          placeholder={tr(language, 'Gmail লিখুন', 'Enter Gmail', 'Gmail दर्ज करें')}
                          className="w-full px-3 py-2.5 rounded-xl bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 text-xs sm:text-sm text-slate-900 dark:text-slate-100"
                        />
                      </div>
                      <div className="space-y-1">
                        <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                          {t(language, 'mobileLabel')} *
                        </label>
                        <input
                          type="tel"
                          required
                          maxLength={10}
                          value={mobile}
                          onChange={(e) => setMobile(e.target.value.replace(/\D/g, '').slice(0, 10))}
                          placeholder={tr(language, '১০ সংখ্যার মোবাইল নম্বর', '10-digit mobile number', '10 अंकों का मोबाइल नंबर')}
                          className="w-full px-3 py-2.5 rounded-xl bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 text-xs sm:text-sm font-mono tabular-nums text-slate-900 dark:text-slate-100"
                        />
                      </div>
                    </div>

                    <div className="space-y-1">
                      <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                        {t(language, 'passwordLabel')} *
                      </label>
                      <div className="relative">
                        <input
                          type={showRegPwd ? 'text' : 'password'}
                          required
                          minLength={6}
                          value={regPassword}
                          onChange={(e) => setRegPassword(e.target.value)}
                          placeholder={tr(language, 'কমপক্ষে ৬ অক্ষরের পাসওয়ার্ড', 'Min 6 characters', 'कम से कम 6 अक्षर')}
                          className="w-full pl-3 pr-10 py-2.5 rounded-xl bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 text-sm text-slate-900 dark:text-slate-100"
                        />
                        <button
                          type="button"
                          onClick={() => setShowRegPwd((v) => !v)}
                          className="absolute right-2.5 top-2.5 text-slate-400 hover:text-slate-700 cursor-pointer"
                        >
                          {showRegPwd ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                        </button>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 sm:items-end">
                      <div className="space-y-1">
                        <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 leading-snug">
                          {t(language, 'pinLabel')} *
                        </label>
                        <input
                          type="text"
                          required
                          maxLength={6}
                          value={pinCode}
                          onChange={(e) => setPinCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                          placeholder={tr(language, '৬ সংখ্যার PIN কোড', '6-digit PIN code', '6 अंकों का PIN कोड')}
                          className="w-full px-3 py-2.5 rounded-xl bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 text-sm font-mono tabular-nums text-slate-900 dark:text-slate-100"
                        />
                      </div>
                      <div className="space-y-1">
                        <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 leading-snug">
                          {t(language, 'areaLabel')} *
                        </label>
                        <input
                          type="text"
                          required
                          value={areaName}
                          onChange={(e) => setAreaName(e.target.value)}
                          placeholder={tr(language, 'এলাকার নাম', 'Area name', 'एरिया नाम')}
                          className="w-full px-3 py-2.5 rounded-xl bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 text-sm text-slate-900 dark:text-slate-100"
                        />
                      </div>
                    </div>

                    <div className="space-y-1">
                      <div className="flex items-center justify-between gap-2">
                        <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                          {t(language, 'addressLabel')} *
                        </label>
                        <button
                          type="button"
                          onClick={handleGpsAutoDetect}
                          disabled={gpsLoading}
                          className="text-xs font-semibold text-blue-700 dark:text-blue-400 hover:underline flex items-center space-x-1 cursor-pointer"
                        >
                          <Crosshair className="w-3.5 h-3.5" />
                          <span>{gpsLoading ? t(language, 'gpsDetecting') : t(language, 'useCurrentLocation')}</span>
                        </button>
                      </div>
                      <textarea
                        rows={2}
                        required
                        value={address}
                        onChange={(e) => setAddress(e.target.value)}
                        placeholder={tr(language, 'বাড়ি / রাস্তার সম্পূর্ণ ঠিকানা', 'Full house/street address', 'पूरा पता')}
                        className="w-full px-3 py-2 rounded-xl bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 text-xs sm:text-sm text-slate-900 dark:text-slate-100 resize-none"
                      />
                      {gpsMsg && (
                        <p className="text-xs text-emerald-700 dark:text-emerald-400 flex items-center gap-1">
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          <span>{gpsMsg}</span>
                        </p>
                      )}
                    </div>

                    <button
                      type="submit"
                      disabled={loading}
                      className="w-full py-2.5 rounded-xl bg-blue-700 hover:bg-blue-800 disabled:opacity-50 text-white text-sm font-bold shadow-md flex items-center justify-center gap-2 cursor-pointer"
                    >
                      <span>
                        {loading
                          ? '...'
                          : tr(language, 'অ্যাকাউন্ট সেভ করে ঢুকুন', 'Create Account & Enter Market', 'अकाउंट सेव करें और प्रवेश करें')}
                      </span>
                      <ArrowRight className="w-4 h-4" />
                    </button>
                  </form>
                </div>
              )}
            </>
          ) : (
            <form onSubmit={handleCompleteProfile} className="space-y-4">
              <div className="flex items-start justify-between gap-2 pb-3 border-b border-slate-100 dark:border-slate-800">
                <div className="min-w-0">
                  <h3 className="text-base font-extrabold text-slate-900 dark:text-white">
                    {tr(
                      language,
                      'আপনার ডেলিভারি প্রোফাইল সম্পূর্ণ করুন',
                      'Complete Your Delivery Profile',
                      'अपना डिलीवरी प्रोफ़ाइल पूरा करें'
                    )}
                  </h3>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate mt-0.5">
                    {firebaseUser.email}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => void signOutAccount()}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-semibold text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 shrink-0 cursor-pointer"
                >
                  <LogOut className="w-3 h-3" />
                  <span>{tr(language, 'বদলান', 'Switch', 'बदलें')}</span>
                </button>
              </div>

              {pendingInvite && (
                <div className="p-3 rounded-xl bg-blue-50 dark:bg-blue-950/50 border border-blue-200 dark:border-blue-800 text-xs text-blue-900 dark:text-blue-200">
                  {tr(
                    language,
                    `অভিনন্দন! আপনি PIN ${pendingInvite.pinCode}-এর ফিল্ড কর্মচারী হিসেবে আমন্ত্রিত হয়েছেন।`,
                    `You are invited as a Field Officer for PIN ${pendingInvite.pinCode}.`,
                    `आपको PIN ${pendingInvite.pinCode} के लिए फ़ील्ड कर्मचारी के रूप में आमंत्रित किया गया है।`
                  )}
                </div>
              )}

              {error && (
                <div className="p-3 rounded-xl bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-800/60 text-red-700 dark:text-red-200 text-xs flex items-start space-x-2">
                  <AlertCircle className="w-4 h-4 text-red-600 dark:text-red-400 shrink-0 mt-0.5" />
                  <span>{error}</span>
                </div>
              )}

              <div className="space-y-1">
                <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                  {t(language, 'nameLabel')}
                </label>
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder={tr(language, 'আপনার পুরো নাম লিখুন', 'Enter your full name', 'अपना पूरा नाम लिखें')}
                  className="w-full px-3 py-2.5 rounded-xl bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 text-sm focus:outline-none focus:border-blue-600 text-slate-900 dark:text-slate-100"
                />
              </div>

              <div className="space-y-1">
                <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                  {t(language, 'mobileLabel')}
                </label>
                <div className="relative">
                  <span className="absolute left-3 top-2.5 text-xs font-semibold text-slate-500 dark:text-slate-400">
                    +91
                  </span>
                  <input
                    type="tel"
                    maxLength={10}
                    required
                    value={mobile}
                    onChange={(e) => setMobile(e.target.value.replace(/\D/g, '').slice(0, 10))}
                    placeholder={tr(language, '১০ সংখ্যার মোবাইল নম্বর', '10-digit mobile number', '10 अंकों का मोबाइल नंबर')}
                    className="w-full pl-12 pr-3 py-2.5 rounded-xl bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 text-sm font-mono tabular-nums focus:outline-none focus:border-blue-600 text-slate-900 dark:text-slate-100"
                  />
                </div>
              </div>

              <div className="space-y-1">
                <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                  {tr(
                    language,
                    'লগইন পাসওয়ার্ড (ঐচ্ছিক)',
                    'Login Password (Optional)',
                    'लॉगिन पासवर्ड (वैकल्पिक)'
                  )}
                </label>
                <input
                  type="password"
                  minLength={6}
                  value={optionalGooglePwd}
                  onChange={(e) => setOptionalGooglePwd(e.target.value)}
                  placeholder={tr(
                    language,
                    'পাসওয়ার্ড সেট করতে চাইলে কমপক্ষে ৬ অক্ষর লিখুন',
                    'Min 6 chars if you also want password login',
                    'कम से कम 6 अक्षर (वैकल्पिक)'
                  )}
                  className="w-full px-3 py-2 rounded-xl bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 text-xs sm:text-sm focus:outline-none focus:border-blue-600 text-slate-900 dark:text-slate-100"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 sm:items-end">
                <div className="space-y-1">
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 leading-snug">
                    {t(language, 'pinLabel')} *
                  </label>
                  <input
                    type="text"
                    maxLength={6}
                    required
                    value={pinCode}
                    onChange={(e) => setPinCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                    placeholder={tr(language, '৬ সংখ্যার PIN কোড', '6-digit PIN code', '6 अंकों का PIN कोड')}
                    className="w-full px-3 py-2.5 rounded-xl bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 text-sm font-mono tabular-nums focus:outline-none focus:border-blue-600 text-slate-900 dark:text-slate-100"
                  />
                </div>
                <div className="space-y-1">
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 leading-snug">
                    {t(language, 'areaLabel')} *
                  </label>
                  <input
                    type="text"
                    required
                    value={areaName}
                    onChange={(e) => setAreaName(e.target.value)}
                    placeholder={tr(language, 'এলাকার নাম', 'Area name', 'एरिया नाम')}
                    className="w-full px-3 py-2.5 rounded-xl bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 text-sm focus:outline-none focus:border-blue-600 text-slate-900 dark:text-slate-100"
                  />
                </div>
              </div>

              <div className="space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                    {t(language, 'addressLabel')}
                  </label>
                  <button
                    type="button"
                    onClick={handleGpsAutoDetect}
                    disabled={gpsLoading}
                    className="text-xs font-semibold text-blue-700 dark:text-blue-400 hover:underline flex items-center space-x-1 cursor-pointer"
                  >
                    <Crosshair className="w-3.5 h-3.5" />
                    <span>{gpsLoading ? t(language, 'gpsDetecting') : t(language, 'useCurrentLocation')}</span>
                  </button>
                </div>
                <textarea
                  rows={2}
                  required
                  value={address}
                  onChange={(e) => setAddress(e.target.value)}
                  placeholder={tr(language, 'বাড়ি / রাস্তার সম্পূর্ণ ঠিকানা', 'Complete house/street address', 'घर / गली का पूरा पता')}
                  className="w-full px-3 py-2 rounded-xl bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 text-sm focus:outline-none focus:border-blue-600 text-slate-900 dark:text-slate-100 resize-none"
                />
                {gpsMsg && (
                  <p className="text-xs text-emerald-700 dark:text-emerald-400 flex items-center gap-1">
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    <span>{gpsMsg}</span>
                  </p>
                )}
              </div>

              <MapLocationWidget
                language={language}
                lat={coords.lat}
                lng={coords.lng}
                address={address || `${areaName}${pinCode ? `, PIN ${pinCode}` : ''}`}
                title={t(language, 'pickLocationTitle')}
                interactive={true}
                onChange={(c) => setCoords(c)}
                onLocationDetected={applyDetectedOnboardingLocation}
                directionsLabel={t(language, 'getDirections')}
                gpsButtonLabel={t(language, 'useCurrentLocation')}
              />

              <button
                type="submit"
                disabled={loading}
                className="w-full py-3 rounded-xl bg-blue-700 hover:bg-blue-800 font-bold text-sm text-white shadow-md transition disabled:opacity-50 flex items-center justify-center space-x-2 cursor-pointer"
              >
                <span>
                  {loading
                    ? '...'
                    : tr(language, 'সেভ করে শুরু করুন', 'Save Profile & Enter Market', 'प्रोफाइल सेव करें और प्रवेश करें')}
                </span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </form>
          )}
        </div>
      </main>

      <AppFooter language={language} />
    </div>
  );
};

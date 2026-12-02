import React, { useState } from 'react';
import { auth, isAdminEmail, PRIMARY_OWNER_MOBILE } from '../firebaseConfig';
import { t, tr } from '../i18n';
import type { Language, UserProfile } from '../types';
import {
  confirmGmailResetWithCode,
  loginWithMobileOrEmailPassword,
  refreshCurrentUserSession,
  registerWithEmailPassword,
  sendAccountVerificationEmail,
  sendGmailPasswordReset,
  signInWithGoogleAccount,
  verifyEmployeeGateAccess,
} from '../services/firestoreDb';
import {
  AlertCircle,
  Briefcase,
  CheckCircle2,
  Eye,
  EyeOff,
  KeyRound,
  Lock,
  Mail,
  ShieldCheck,
  Store,
  UserPlus,
} from 'lucide-react';

interface PanelSignInGateProps {
  mode: 'app_owner' | 'shop_owner' | 'employee';
  language: Language;
  user: UserProfile;
  onUnlocked: (verifiedUid?: string) => void;
  onUserProfileSynced?: (profile: UserProfile) => void;
  onPrepareShopRegister?: () => void;
  onRegisteredUser?: (profile: UserProfile) => void;
  onBack: () => void;
}

export const PanelSignInGate: React.FC<PanelSignInGateProps> = ({
  mode,
  language,
  user,
  onUnlocked,
  onUserProfileSynced,
  onPrepareShopRegister,
  onRegisteredUser,
  onBack,
}) => {
  const isOwnerMode = mode === 'app_owner';
  const isEmployeeMode = mode === 'employee';
  const isShopMode = mode === 'shop_owner';
  const [shopGateTab, setShopGateTab] = useState<'signin' | 'register'>('signin');
  const [identifier, setIdentifier] = useState(
    isOwnerMode
      ? user.email || PRIMARY_OWNER_MOBILE
      : isEmployeeMode
        ? user.role === 'employee'
          ? user.mobile || user.email || ''
          : ''
        : user.mobile || user.email || ''
  );
  const [password, setPassword] = useState('');
  const [showPwd, setShowPwd] = useState(false);

  // Shop Owner New Registration State
  const [regName, setRegName] = useState('');
  const [regMobile, setRegMobile] = useState('');
  const [regEmail, setRegEmail] = useState('');
  const [regPassword, setRegPassword] = useState('');
  const [showRegPwd, setShowRegPwd] = useState(false);
  const [regPinCode, setRegPinCode] = useState(user.pinCode || '');

  const [forgotMode, setForgotMode] = useState(false);
  const [resetIdentifier, setResetIdentifier] = useState(
    isOwnerMode ? user.email || PRIMARY_OWNER_MOBILE : user.email || user.mobile || ''
  );
  const [resetSentEmail, setResetSentEmail] = useState('');
  const [showCodeStep, setShowCodeStep] = useState(false);
  const [resetCode, setResetCode] = useState('');
  const [resetNewPwd, setResetNewPwd] = useState('');

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [infoMsg, setInfoMsg] = useState('');
  const [needsEmailVerification, setNeedsEmailVerification] = useState<boolean>(() =>
    Boolean(
      isOwnerMode &&
        auth.currentUser &&
        isAdminEmail(auth.currentUser.email) &&
        !auth.currentUser.emailVerified
    )
  );

  const handleGoogleSignIn = async () => {
    setError('');
    setInfoMsg('');
    setLoading(true);
    try {
      if (isShopMode) {
        onPrepareShopRegister?.();
      }
      const fbUser = await signInWithGoogleAccount();
      if (isOwnerMode && (!fbUser.emailVerified || !isAdminEmail(fbUser.email))) {
        setError(
          tr(
            language,
            'এই Google অ্যাকাউন্টটি অনুমোদিত App Owner নয়। শুধুমাত্র অনুমোদিত App Owner Gmail দিয়েই App Owner Panel খোলা যাবে।',
            'This Google account is not an authorized App Owner.',
            'यह Google खाता अधिकृत App Owner नहीं है।'
          )
        );
        return;
      }
      if (isEmployeeMode) {
        const res = await verifyEmployeeGateAccess(fbUser, language);
        if (!res.authorized) {
          setError(
            tr(
              language,
              'এই Google অ্যাকাউন্টটি অনুমোদিত Employee নয়। শুধুমাত্র App Owner দ্বারা Gmail-এ যুক্ত করা কর্মচারীরাই Employee প্যানেলে লগইন করতে পারবেন।',
              'This Google account is not an authorized Employee. Only employees added by the App Owner via Gmail can unlock the Employee Panel.',
              'यह Google खाता अधिकृत Employee नहीं है। केवल App Owner द्वारा Gmail से जोड़े गए कर्मचारी ही लॉगिन कर सकते हैं।'
            )
          );
          return;
        }
        if (res.user) {
          onUserProfileSynced?.(res.user);
        }
      }
      setNeedsEmailVerification(false);
      onUnlocked(fbUser.uid);
    } catch (err: any) {
      setError(err?.message || tr(language, 'Google সাইন-ইন সম্পন্ন হয়নি।', 'Google sign-in failed.', 'Google साइन-इन विफल रहा।'));
    } finally {
      setLoading(false);
    }
  };

  const handleShopAccountRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setInfoMsg('');
    const cleanEmail = regEmail.trim().toLowerCase();
    const cleanMobile = regMobile.replace(/\D/g, '').slice(-10);
    const cleanPin = regPinCode.replace(/\D/g, '').slice(0, 6);

    if (!regName.trim()) {
      setError(tr(language, 'দোকানদারের পুরো নাম দিন।', 'Enter your full name.', 'अपना पूरा नाम दर्ज करें।'));
      return;
    }
    if (!cleanEmail.includes('@')) {
      setError(tr(language, 'সঠিক Gmail ঠিকানা দিন।', 'Enter a valid Gmail address.', 'सही Gmail पता दर्ज करें।'));
      return;
    }
    if (isAdminEmail(cleanEmail) || cleanMobile === PRIMARY_OWNER_MOBILE) {
      setError(
        tr(
          language,
          'এই Gmail/মোবাইলটি শুধুমাত্র App Owner-এর জন্য সংরক্ষিত। অনুগ্রহ করে অন্য নম্বর/ইমেইল ব্যবহার করুন।',
          'This Gmail/mobile is reserved for the App Owner. Please use your own store number and Gmail.',
          'यह Gmail/मोबाइल केवल App Owner के लिए आरक्षित है।'
        )
      );
      return;
    }
    if (cleanMobile.length !== 10) {
      setError(tr(language, 'সঠিক ১০ সংখ্যার মোবাইল নম্বর দিন।', 'Enter a valid 10-digit mobile number.', 'सही 10 अंकों का मोबाइल नंबर दर्ज करें।'));
      return;
    }
    if (regPassword.length < 6) {
      setError(tr(language, 'পাসওয়ার্ড কমপক্ষে ৬ অক্ষরের হতে হবে।', 'Password must be at least 6 characters.', 'पासवर्ड कम से कम 6 अक्षरों का होना चाहिए।'));
      return;
    }
    if (cleanPin.length !== 6) {
      setError(tr(language, 'সঠিক ৬ সংখ্যার PIN কোড দিন।', 'Enter a valid 6-digit PIN code.', 'सही 6 अंकों का PIN कोड दर्ज करें।'));
      return;
    }

    setLoading(true);
    try {
      onPrepareShopRegister?.();
      const profile = await registerWithEmailPassword({
        email: cleanEmail,
        password: regPassword,
        name: regName.trim(),
        mobile: cleanMobile,
        pinCode: cleanPin,
        areaName: `PIN ${cleanPin}`,
        address: '',
        lat: 22.5726,
        lng: 88.3639,
        language,
      });
      onRegisteredUser?.(profile);
      onUnlocked(profile.id);
    } catch (err: any) {
      const code = String(err?.code || '');
      if (code === 'auth/email-already-in-use') {
        setError(
          tr(
            language,
            'এই Gmail দিয়ে আগেই অ্যাকাউন্ট আছে! ওপরে "লগইন করুন" ট্যাব থেকে আপনার পাসওয়ার্ড বা Google দিয়ে লগইন করুন।',
            'An account with this Gmail already exists. Switch to the Sign In tab above.',
            'इस Gmail से पहले से अकाउंट बना है। कृपया Sign In टैब से लॉगिन करें।'
          )
        );
      } else {
        setError(err?.message || tr(language, 'রেজিস্ট্রেশন সম্পন্ন হয়নি।', 'Registration failed.', 'पंजीकरण विफल रहा।'));
      }
    } finally {
      setLoading(false);
    }
  };

  const handleSendVerificationLink = async () => {
    setError('');
    setInfoMsg('');
    setLoading(true);
    try {
      const sentEmail = await sendAccountVerificationEmail();
      setInfoMsg(
        tr(
          language,
          `${sentEmail}-এ ভেরিফিকেশন লিংক পাঠানো হয়েছে। Gmail-এ গিয়ে লিংকে ক্লিক করে নিচের "ভেরিফাই হয়েছে — প্যানেল খুলুন" বোতামে চাপ দিন।`,
          `Verification link sent to ${sentEmail}. Open Gmail, click the verification link, then click "I Verified — Refresh & Unlock" below.`,
          `${sentEmail} पर सत्यापन लिंक भेजा गया है। Gmail में लिंक पर क्लिक करके नीचे रिफ्रेश करें।`
        )
      );
    } catch (err: any) {
      setError(err?.message || tr(language, 'ভেরিফিকেশন ইমেইল পাঠানো যায়নি।', 'Failed to send verification email.', 'सत्यापन ईमेल भेजा नहीं जा सका।'));
    } finally {
      setLoading(false);
    }
  };

  const handleRefreshVerification = async () => {
    setError('');
    setInfoMsg('');
    setLoading(true);
    try {
      const updated = await refreshCurrentUserSession();
      if (updated && updated.emailVerified && isAdminEmail(updated.email)) {
        setNeedsEmailVerification(false);
        onUnlocked(updated.uid);
        return;
      }
      setError(
        tr(
          language,
          'Gmail ভেরিফিকেশন এখনো সম্পন্ন হয়নি। দয়া করে Gmail-এ আসা লিংকে ক্লিক করুন অথবা ওপরে Google Sign-In ব্যবহার করুন।',
          'Email is not verified yet. Please click the Gmail verification link or use Google Sign-In above.',
          'ईमेल अभी सत्यापित नहीं हुआ है। कृपया Gmail लिंक पर क्लिक करें या Google Sign-In उपयोग करें।'
        )
      );
    } catch (err: any) {
      setError(err?.message || 'Verification refresh failed.');
    } finally {
      setLoading(false);
    }
  };

  const handlePasswordSignIn = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setInfoMsg('');
    if (!identifier.trim() || !password) {
      setError(
        tr(
          language,
          'মোবাইল নম্বর বা Gmail এবং পাসওয়ার্ড দিন।',
          'Please enter your Mobile Number or Gmail and Password.',
          'कृपया मोबाइल नंबर या Gmail और पासवर्ड दर्ज करें।'
        )
      );
      return;
    }
    setLoading(true);
    try {
      if (isShopMode) {
        onPrepareShopRegister?.();
      }
      const fbUser = await loginWithMobileOrEmailPassword(identifier, password);
      if (isOwnerMode && !isAdminEmail(fbUser.email)) {
        setError(
          tr(
            language,
            'শুধুমাত্র অনুমোদিত App Owner অ্যাকাউন্ট দিয়েই App Owner Panel খোলা যাবে।',
            'Only authorized App Owner accounts can unlock this panel.',
            'केवल अधिकृत App Owner खाते ही इस पैनल को खोल सकते हैं।'
          )
        );
        return;
      }
      if (isOwnerMode && !fbUser.emailVerified) {
        setNeedsEmailVerification(true);
        setInfoMsg(
          tr(
            language,
            'পাসওয়ার্ড সঠিক! ডাটাবেজ সুরক্ষার জন্য আপনার Gmail ১ বার ভেরিফাই করুন (Google Sign-In বা Gmail ভেরিফিকেশন লিংক)।',
            'Password verified! For security, verify your Gmail once via Google Sign-In or Gmail verification link.',
            'पासवर्ड सही है! सुरक्षा के लिए अपना Gmail एक बार सत्यापित करें।'
          )
        );
        return;
      }
      if (isEmployeeMode) {
        const res = await verifyEmployeeGateAccess(fbUser, language);
        if (!res.authorized) {
          setError(
            tr(
              language,
              'এই মোবাইল নম্বর বা Gmail অ্যাকাউন্টটি Employee হিসেবে অনুমোদিত নয়। শুধুমাত্র App Owner দ্বারা যুক্ত কর্মচারীরাই লগইন করতে পারবেন।',
              'This Mobile/Gmail account is not an authorized Employee. Only employees added by the App Owner can sign in here.',
              'यह मोबाइल नंबर या Gmail अधिकृत Employee नहीं है। केवल App Owner द्वारा जोड़े गए कर्मचारी ही लॉगिन कर सकते हैं।'
            )
          );
          return;
        }
        if (res.user) {
          onUserProfileSynced?.(res.user);
        }
      }
      setNeedsEmailVerification(false);
      onUnlocked(fbUser.uid);
    } catch (err: any) {
      const code = String(err?.code || '');
      if (code === 'auth/operation-not-allowed') {
        setError(
          tr(
            language,
            'Firebase Console-এ Email/Password চালু করা নেই। অনুগ্রহ করে নিচের Google Sign-In ব্যবহার করুন অথবা Firebase Console -> Authentication -> Sign-in method থেকে Email/Password অন করুন।',
            'Email/Password sign-in is not enabled in Firebase Console yet. Use Google Sign-In below or enable Email/Password in Firebase Console.',
            'Firebase Console में Email/Password चालू नहीं है। कृपया Google Sign-In उपयोग करें।'
          )
        );
      } else if (
        code === 'auth/invalid-credential' ||
        code === 'auth/wrong-password' ||
        code === 'auth/user-not-found'
      ) {
        setError(
          tr(
            language,
            'মোবাইল/ইমেইল বা পাসওয়ার্ড সঠিক নয়। প্রথমবার পাসওয়ার্ড সেট না থাকলে Google Sign-In দিয়ে ঢুকে পাসওয়ার্ড সেভ করুন অথবা "Forgot Password?" ব্যবহার করুন।',
            'Invalid Mobile/Email or Password. If you have not saved a password yet, sign in with Google once to set your password or use "Forgot Password?".',
            'मोबाइल/ईमेल या पासवर्ड गलत है। पहली बार Google से लॉगिन करके पासवर्ड सेव करें या "Forgot Password?" उपयोग करें।'
          )
        );
      } else {
        setError(err?.message || tr(language, 'লগইন সম্পন্ন হয়নি।', 'Sign-in failed.', 'लॉगिन विफल रहा।'));
      }
    } finally {
      setLoading(false);
    }
  };

  const handleSendReset = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setInfoMsg('');
    setLoading(true);
    try {
      const { maskedEmail } = await sendGmailPasswordReset(resetIdentifier);
      setResetSentEmail(maskedEmail);
      setShowCodeStep(true);
      setInfoMsg(
        tr(
          language,
          `${maskedEmail} ঠিকানায় পাসওয়ার্ড রিসেট মেসেজ পাঠানো হয়েছে। Gmail-এর লিংকে ক্লিক করে বা কোড/লিংক নিচে পেস্ট করে নতুন পাসওয়ার্ড দিন।`,
          `Reset verification email sent to ${maskedEmail}. Click the link in Gmail or paste the link/code below to set a new password.`,
          `${maskedEmail} पर पासवर्ड रीसेट ईमेल भेजा गया है।`
        )
      );
    } catch (err: any) {
      setError(err?.message || 'Failed to send reset email');
    } finally {
      setLoading(false);
    }
  };

  const handleConfirmReset = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setInfoMsg('');
    if (resetNewPwd.length < 6) {
      setError(tr(language, 'পাসওয়ার্ড কমপক্ষে ৬ অক্ষরের হতে হবে।', 'Password must be at least 6 characters.', 'पासवर्ड कम से कम 6 अक्षरों का होना चाहिए।'));
      return;
    }
    setLoading(true);
    try {
      const email = await confirmGmailResetWithCode(resetCode, resetNewPwd);
      setIdentifier(email);
      setPassword('');
      setForgotMode(false);
      setShowCodeStep(false);
      setResetCode('');
      setResetNewPwd('');
      setInfoMsg(
        tr(
          language,
          'পাসওয়ার্ড সফলভাবে পরিবর্তন হয়েছে! এখন নতুন পাসওয়ার্ড দিয়ে সাইন ইন করুন।',
          'Password updated! Now sign in with your new password.',
          'पासवर्ड सफलतापूर्वक बदल गया है! अब नए पासवर्ड से साइन इन करें।'
        )
      );
    } catch (err: any) {
      setError(err?.message || 'Reset verification failed');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="max-w-md mx-auto px-4 py-10 space-y-4">
      <button
        type="button"
        onClick={onBack}
        className="text-xs font-semibold text-blue-700 dark:text-blue-400 hover:underline cursor-pointer"
      >
        ← {t(language, 'backToHome')}
      </button>

      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 shadow-sm space-y-5">
        <div className="flex items-start gap-3">
          <div className="w-11 h-11 rounded-xl bg-blue-700 text-white flex items-center justify-center shrink-0">
            {isOwnerMode ? (
              <ShieldCheck className="w-5 h-5" />
            ) : isEmployeeMode ? (
              <Briefcase className="w-5 h-5" />
            ) : (
              <Store className="w-5 h-5" />
            )}
          </div>
          <div className="min-w-0">
            <h1 className="text-lg font-extrabold text-slate-900 dark:text-slate-100">
              {isOwnerMode
                ? tr(language, 'App Owner প্যানেল সাইন ইন', 'App Owner Panel Sign In', 'App Owner पैनल साइन इन')
                : isEmployeeMode
                  ? tr(language, 'Employee প্যানেল সাইন ইন', 'Employee Panel Sign In', 'Employee पैनल साइन इन')
                  : tr(language, 'Shop Owner প্যানেল সাইন ইন', 'Shop Owner Panel Sign In', 'Shop Owner पैनल साइन इन')}
            </h1>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 leading-relaxed">
              {isOwnerMode
                ? tr(
                    language,
                    'প্যানেল খুলতে অ্যাপের ভেতরে আপনার অনুমোদিত App Owner অ্যাকাউন্ট (Google অথবা মোবাইল নম্বর ও পাসওয়ার্ড) দিয়ে সাইন ইন নিশ্চিত করুন।',
                    'Verify sign-in inside the app using your authorized App Owner Google account or Mobile No & Password to unlock controls.',
                    'पैनल खोलने के लिए ऐप के अंदर अपने अधिकृत App Owner खाते (Google या मोबाइल व पासवर्ड) से साइन इन करें।'
                  )
                : isEmployeeMode
                  ? tr(
                      language,
                      'কর্মচারী প্যানেল খুলতে App Owner দ্বারা যুক্ত আপনার অনুমোদিত Employee Google অ্যাকাউন্ট অথবা মোবাইল নম্বর ও পাসওয়ার্ড দিয়ে সাইন ইন করুন।',
                      'Sign in with your App Owner-approved Employee Google account or Mobile No & Password to unlock the Employee Panel.',
                      'कर्मचारी पैनल खोलने के लिए App Owner द्वारा स्वीकृत Employee Google या मोबाइल नंबर व पासवर्ड से साइन इन करें।'
                    )
                  : tr(
                      language,
                      'আপনার দোকানের প্যানেল খুলতে দোকানদারের Google অ্যাকাউন্ট অথবা সেট করা মোবাইল নম্বর ও পাসওয়ার্ড দিয়ে সাইন ইন করুন।',
                      'Sign in with your Shop Owner Google account or Mobile No & Password to open your store dashboard.',
                      'अपना दुकान पैनल खोलने के लिए Shop Owner Google या मोबाइल नंबर व पासवर्ड से साइन इन करें।'
                    )}
            </p>
          </div>
        </div>

        {error && (
          <div className="p-3 rounded-xl bg-red-50 dark:bg-red-950/60 border border-red-200 dark:border-red-900 text-xs text-red-700 dark:text-red-300 flex items-start gap-2">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        )}
        {infoMsg && (
          <div className="p-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800 text-xs text-emerald-800 dark:text-emerald-300 flex items-start gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{infoMsg}</span>
          </div>
        )}

        {isOwnerMode && needsEmailVerification && (
          <div className="p-3.5 rounded-xl bg-amber-50 dark:bg-amber-950/50 border border-amber-300 dark:border-amber-800 space-y-2.5 text-xs">
            <p className="font-bold text-amber-950 dark:text-amber-200">
              {tr(
                language,
                'Gmail ভেরিফিকেশন প্রয়োজন (১ বার)',
                'One-Time Gmail Verification Needed',
                'एक बार Gmail सत्यापन आवश्यक'
              )}
            </p>
            <p className="text-amber-900 dark:text-amber-300 leading-relaxed">
              {tr(
                language,
                'পাসওয়ার্ড দিয়ে ঢোকার পর Firestore ডাটাবেজ নিরাপদ রাখতে আপনার Gmail ভেরিফাইড থাকতে হয়। নিচের Google বোতামে ১ ক্লিকে ভেরিফাই করুন অথবা Gmail-এ ভেরিফিকেশন লিংক পাঠান।',
                'To protect admin writes, Firebase requires your Gmail token to be verified. Click Google Sign-In below to verify instantly, or send a verification link to your Gmail.',
                'एडमिन सुरक्षा के लिए आपका Gmail सत्यापित होना ज़रूरी है। Google Sign-In से तुरंत सत्यापित करें या Gmail पर लिंक भेजें।'
              )}
            </p>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                disabled={loading}
                onClick={handleSendVerificationLink}
                className="px-3 py-1.5 rounded-lg bg-amber-700 hover:bg-amber-800 text-white font-bold cursor-pointer disabled:opacity-50"
              >
                {tr(language, 'Gmail-এ ভেরিফিকেশন লিংক পাঠান', 'Send Verification Link', 'सत्यापन लिंक भेजें')}
              </button>
              <button
                type="button"
                disabled={loading}
                onClick={handleRefreshVerification}
                className="px-3 py-1.5 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white font-bold cursor-pointer disabled:opacity-50"
              >
                {tr(language, 'ভেরিফাই হয়েছে — প্যানেল খুলুন', 'I Verified — Refresh & Unlock', 'सत्यापित हो गया — खोलें')}
              </button>
            </div>
          </div>
        )}

        {isShopMode && !forgotMode && (
          <div className="grid grid-cols-2 gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-xl">
            <button
              type="button"
              onClick={() => {
                setShopGateTab('signin');
                setError('');
                setInfoMsg('');
              }}
              className={`py-2 text-xs font-bold rounded-lg transition-colors cursor-pointer ${
                shopGateTab === 'signin'
                  ? 'bg-white dark:bg-slate-900 text-blue-700 dark:text-blue-400 shadow-xs'
                  : 'text-slate-600 dark:text-slate-300'
              }`}
            >
              {tr(language, 'লগইন করুন (Sign In)', 'Shop Sign In', 'दुकान साइन इन')}
            </button>
            <button
              type="button"
              onClick={() => {
                setShopGateTab('register');
                setError('');
                setInfoMsg('');
              }}
              className={`py-2 text-xs font-bold rounded-lg transition-colors cursor-pointer flex items-center justify-center gap-1 ${
                shopGateTab === 'register'
                  ? 'bg-white dark:bg-slate-900 text-blue-700 dark:text-blue-400 shadow-xs'
                  : 'text-slate-600 dark:text-slate-300'
              }`}
            >
              <UserPlus className="w-3.5 h-3.5" />
              <span>{tr(language, 'নতুন দোকান রেজিস্ট্রেশন', 'Register Shop Account', 'नई दुकान पंजीकरण')}</span>
            </button>
          </div>
        )}

        {!forgotMode && isShopMode && shopGateTab === 'register' ? (
          <div className="space-y-4">
            <button
              type="button"
              disabled={loading}
              onClick={handleGoogleSignIn}
              className="w-full py-2.5 px-4 rounded-xl bg-blue-700 hover:bg-blue-800 disabled:opacity-50 text-white font-bold text-xs sm:text-sm flex items-center justify-center gap-2 cursor-pointer transition-colors"
            >
              <Store className="w-4 h-4" />
              <span>
                {loading
                  ? '...'
                  : tr(
                      language,
                      'Google লগইন করে দোকান রেজিস্ট্রেশন করুন',
                      'Continue with Google to Register Shop',
                      'Google से दुकान पंजीकृत करें'
                    )}
              </span>
            </button>

            <div className="flex items-center gap-3 text-[11px] text-slate-400">
              <div className="flex-1 h-px bg-slate-200 dark:bg-slate-800" />
              <span>{tr(language, 'অথবা নতুন অ্যাকাউন্ট তৈরি করুন', 'OR CREATE NEW SHOP ACCOUNT', 'या नया अकाउंट बनाएं')}</span>
              <div className="flex-1 h-px bg-slate-200 dark:bg-slate-800" />
            </div>

            <form onSubmit={handleShopAccountRegister} className="space-y-2.5">
              <input
                type="text"
                required
                value={regName}
                onChange={(e) => setRegName(e.target.value)}
                placeholder={tr(language, 'আপনার পুরো নাম *', 'Owner Full Name *', 'दुकानदार का नाम *')}
                className="w-full px-3.5 py-2 text-sm border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 rounded-xl"
              />
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <input
                  type="tel"
                  required
                  maxLength={10}
                  value={regMobile}
                  onChange={(e) => setRegMobile(e.target.value.replace(/\D/g, '').slice(0, 10))}
                  placeholder={tr(language, '১০ সংখ্যার মোবাইল *', '10-digit Mobile *', '10 अंकों का मोबाइल *')}
                  className="w-full px-3 py-2 text-sm font-mono border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 rounded-xl"
                />
                <input
                  type="text"
                  required
                  maxLength={6}
                  value={regPinCode}
                  onChange={(e) => setRegPinCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                  placeholder={tr(language, 'এলাকার PIN (৬ সংখ্যা) *', 'Area PIN (6 digits) *', 'PIN कोड *')}
                  className="w-full px-3 py-2 text-sm font-mono border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 rounded-xl"
                />
              </div>
              <input
                type="email"
                required
                value={regEmail}
                onChange={(e) => setRegEmail(e.target.value)}
                placeholder={tr(language, 'Gmail ঠিকানা *', 'Gmail *', 'Gmail *')}
                className="w-full px-3.5 py-2 text-sm border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 rounded-xl"
              />
              <div className="relative">
                <input
                  type={showRegPwd ? 'text' : 'password'}
                  required
                  minLength={6}
                  value={regPassword}
                  onChange={(e) => setRegPassword(e.target.value)}
                  placeholder={tr(language, 'পাসওয়ার্ড দিন (কমপক্ষে ৬ অক্ষর) *', 'Set Password (min 6 chars) *', 'पासवर्ड (कम से कम 6 अक्षर) *')}
                  className="w-full pl-3.5 pr-10 py-2 text-sm border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 rounded-xl"
                />
                <button
                  type="button"
                  onClick={() => setShowRegPwd((v) => !v)}
                  aria-label={tr(language, 'পাসওয়ার্ড দেখান/লুকান', 'Toggle password visibility', 'पासवर्ड दिखाएं/छुपाएं')}
                  className="absolute right-3 top-2.5 text-slate-400 hover:text-slate-600 cursor-pointer"
                >
                  {showRegPwd ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
              <button
                type="submit"
                disabled={loading}
                className="w-full py-2.5 bg-emerald-700 hover:bg-emerald-800 text-white text-xs sm:text-sm font-bold rounded-xl flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
              >
                <UserPlus className="w-4 h-4" />
                <span>
                  {loading
                    ? '...'
                    : tr(
                        language,
                        'রেজিস্ট্রেশন করে দোকান ফর্ম খুলুন',
                        'Register & Open Shop Form',
                        'पंजीकरण करें और दुकान फॉर्म खोलें'
                      )}
                </span>
              </button>
            </form>
          </div>
        ) : !forgotMode ? (
          <>
            <button
              type="button"
              disabled={loading}
              onClick={handleGoogleSignIn}
              className="w-full py-2.5 px-4 rounded-xl bg-blue-700 hover:bg-blue-800 disabled:opacity-50 text-white font-bold text-xs sm:text-sm flex items-center justify-center gap-2 cursor-pointer transition-colors"
            >
              <ShieldCheck className="w-4 h-4" />
              <span>
                {loading
                  ? '...'
                  : isOwnerMode
                    ? tr(
                        language,
                        'App Owner Google দিয়ে সাইন ইন করুন',
                        'Sign in with App Owner Google',
                        'App Owner Google से साइन इन करें'
                      )
                    : isEmployeeMode
                      ? tr(
                          language,
                          'Employee Google দিয়ে সাইন ইন করুন',
                          'Sign in with Employee Google',
                          'Employee Google से साइन इन करें'
                        )
                      : tr(
                          language,
                          'Shop Owner Google দিয়ে সাইন ইন করুন',
                          'Sign in with Shop Owner Google',
                          'Shop Owner Google से साइन इन करें'
                        )}
              </span>
            </button>

            <div className="flex items-center gap-3 text-[11px] text-slate-400">
              <div className="flex-1 h-px bg-slate-200 dark:bg-slate-800" />
              <span>{tr(language, 'অথবা পাসওয়ার্ড দিয়ে', 'OR WITH PASSWORD', 'या पासवर्ड से')}</span>
              <div className="flex-1 h-px bg-slate-200 dark:bg-slate-800" />
            </div>

            <form onSubmit={handlePasswordSignIn} className="space-y-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  {tr(language, 'মোবাইল নম্বর অথবা Gmail', 'Mobile Number or Gmail', 'मोबाइल नंबर या Gmail')}
                </label>
                <input
                  type="text"
                  required
                  value={identifier}
                  onChange={(e) => setIdentifier(e.target.value)}
                  placeholder={tr(language, '১০ সংখ্যার মোবাইল নম্বর বা Gmail', '10-digit Mobile or Gmail', '10 अंकों का मोबाइल या Gmail')}
                  className="w-full px-3.5 py-2.5 text-sm border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 rounded-xl"
                />
              </div>
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="text-xs font-semibold text-slate-700 dark:text-slate-300 flex items-center gap-1">
                    <KeyRound className="w-3.5 h-3.5 text-blue-700 dark:text-blue-400" />
                    <span>{t(language, 'passwordLabel')}</span>
                  </label>
                  <button
                    type="button"
                    onClick={() => {
                      setResetIdentifier(identifier);
                      setForgotMode(true);
                      setError('');
                      setInfoMsg('');
                    }}
                    className="text-[11px] font-bold text-blue-700 dark:text-blue-400 hover:underline cursor-pointer"
                  >
                    {tr(language, 'পাসওয়ার্ড ভুলে গেছেন?', 'Forgot Password?', 'पासवर्ड भूल गए?')}
                  </button>
                </div>
                <div className="relative">
                  <input
                    type={showPwd ? 'text' : 'password'}
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder={tr(language, 'পাসওয়ার্ড লিখুন', 'Enter password', 'पासवर्ड दर्ज करें')}
                    className="w-full pl-3.5 pr-10 py-2.5 text-sm border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 rounded-xl"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPwd((v) => !v)}
                    aria-label={tr(language, 'পাসওয়ার্ড দেখান/লুকান', 'Toggle password visibility', 'पासवर्ड दिखाएं/छुपाएं')}
                    className="absolute right-3 top-2.5 text-slate-400 hover:text-slate-600 cursor-pointer"
                  >
                    {showPwd ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>
              <button
                type="submit"
                disabled={loading}
                className="w-full py-2.5 bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 text-xs sm:text-sm font-bold rounded-xl hover:opacity-90 flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
              >
                <Lock className="w-4 h-4" />
                <span>
                  {loading
                    ? '...'
                    : tr(language, 'পাসওয়ার্ড দিয়ে প্যানেল খুলুন', 'Unlock Panel with Password', 'पासवर्ड से पैनल खोलें')}
                </span>
              </button>
            </form>
          </>
        ) : (
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <p className="text-xs font-bold text-slate-800 dark:text-slate-200 flex items-center gap-1.5">
                <Mail className="w-4 h-4 text-blue-700 dark:text-blue-400" />
                <span>{tr(language, 'Gmail দিয়ে পাসওয়ার্ড রিসেট', 'Reset Password via Gmail', 'Gmail से पासवर्ड रीसेट')}</span>
              </p>
              <button
                type="button"
                onClick={() => {
                  setForgotMode(false);
                  setShowCodeStep(false);
                  setError('');
                  setInfoMsg('');
                }}
                className="text-xs font-semibold text-blue-700 dark:text-blue-400 hover:underline cursor-pointer"
              >
                ← {tr(language, 'ফিরে যান', 'Back', 'वापस')}
              </button>
            </div>
            <form onSubmit={handleSendReset} className="space-y-2.5">
              <input
                type="text"
                required
                value={resetIdentifier}
                onChange={(e) => setResetIdentifier(e.target.value)}
                placeholder={tr(language, '১০ সংখ্যার মোবাইল নম্বর বা Gmail', '10-digit Mobile or Gmail', '10 अंकों का मोबाइल या Gmail')}
                className="w-full px-3.5 py-2.5 text-sm border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 rounded-xl"
              />
              <button
                type="submit"
                disabled={loading}
                className="w-full py-2.5 bg-blue-700 hover:bg-blue-800 text-white text-xs font-bold rounded-xl cursor-pointer disabled:opacity-50"
              >
                {loading
                  ? '...'
                  : tr(language, 'Gmail-এ রিসেট মেসেজ পাঠান', 'Send Reset Link to Gmail', 'Gmail पर रीसेट भेजें')}
              </button>
            </form>
            {showCodeStep && (
              <form onSubmit={handleConfirmReset} className="pt-3 border-t border-slate-200 dark:border-slate-800 space-y-2.5">
                <p className="text-[11px] text-slate-600 dark:text-slate-400">
                  {resetSentEmail}
                </p>
                <input
                  type="text"
                  required
                  value={resetCode}
                  onChange={(e) => setResetCode(e.target.value)}
                  placeholder={tr(language, 'Gmail-এর লিংক বা কোড পেস্ট করুন', 'Paste Gmail reset link or code', 'रीसेट लिंक या कोड पेस्ट करें')}
                  className="w-full px-3 py-2 text-xs font-mono border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 rounded-xl"
                />
                <input
                  type="password"
                  required
                  minLength={6}
                  value={resetNewPwd}
                  onChange={(e) => setResetNewPwd(e.target.value)}
                  placeholder={tr(language, 'নতুন পাসওয়ার্ড (কমপক্ষে ৬ অক্ষর)', 'New password (min 6 chars)', 'नया पासवर्ड')}
                  className="w-full px-3 py-2 text-xs border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 rounded-xl"
                />
                <button
                  type="submit"
                  disabled={loading}
                  className="w-full py-2 bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-bold rounded-xl cursor-pointer disabled:opacity-50"
                >
                  {tr(language, 'নতুন পাসওয়ার্ড সেভ করুন', 'Save New Password', 'नया पासवर्ड सेव करें')}
                </button>
              </form>
            )}
          </div>
        )}
      </div>
    </div>
  );
};

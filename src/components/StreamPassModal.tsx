import React, { useEffect, useState } from 'react';
import { tr } from '../i18n';
import { auth } from '../firebaseConfig';
import type {
  AppConfig,
  Coupon,
  Language,
  PaymentNotification,
  StreamPass,
  StreamPassPlanDuration,
  StreamPassSecret,
  StreamPassSubscription,
  UserProfile,
} from '../types';
import {
  DEFAULT_LIVE_RAZORPAY_KEY_ID,
  getStreamPassSecretFirestore,
  markStreamPassUnlockedFirestore,
  purchaseStreamPassFirestore,
  redeemCouponFirestore,
  unlockSingleStreamViaVipFirestore,
} from '../services/firestoreDb';
import { evaluateCouponForStreamPass } from '../utils/couponUtils';
import { validateUpiUtr } from '../utils/utrValidator';
import { createServerRazorpayOrder, openRazorpayCheckout } from '../utils/razorpayCheckout';
import { notifyPaymentEvent } from '../utils/paymentNotifications';
import { FlipkartPaymentGateway } from './FlipkartPaymentGateway';
import { PaymentReceiptModal } from './PaymentReceiptModal';
import {
  Calendar,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  CreditCard,
  Crown,
  ExternalLink,
  KeyRound,
  Lock,
  Play,
  RotateCcw,
  ShieldCheck,
  Smartphone,
  Sparkles,
  TicketPercent,
  Tv,
  Unlock,
  X,
  Zap,
} from 'lucide-react';

interface StreamPassModalProps {
  pass: StreamPass | null;
  subscription?: StreamPassSubscription;
  allPasses?: StreamPass[];
  allSubscriptions?: StreamPassSubscription[];
  config: AppConfig;
  user: UserProfile;
  coupons: Coupon[];
  initialCouponCode?: string;
  language: Language;
  onClose: () => void;
  onOpenActivePlan?: () => void;
  onSwitchPass?: (passId: string) => void;
}

type TierKey = '7_days' | 'monthly' | 'yearly' | 'single';

function getEmbedInfo(rawUrl: string): { kind: 'video' | 'iframe' | 'external'; embedUrl: string } {
  const url = (rawUrl || '').trim();
  if (!url) return { kind: 'external', embedUrl: '' };
  if (/\.(mp4|webm|ogg)(\?.*)?$/i.test(url)) {
    return { kind: 'video', embedUrl: url };
  }
  const ytMatch = url.match(
    /(?:youtube\.com\/(?:watch\?v=|live\/|embed\/|shorts\/)|youtu\.be\/)([A-Za-z0-9_-]{6,})/i
  );
  if (ytMatch && ytMatch[1]) {
    return {
      kind: 'iframe',
      embedUrl: `https://www.youtube.com/embed/${ytMatch[1]}?autoplay=1&rel=0`,
    };
  }
  const vimeoMatch = url.match(/vimeo\.com\/(\d+)/i);
  if (vimeoMatch && vimeoMatch[1]) {
    return {
      kind: 'iframe',
      embedUrl: `https://player.vimeo.com/video/${vimeoMatch[1]}?autoplay=1`,
    };
  }
  return { kind: 'external', embedUrl: url };
}

export const StreamPassModal: React.FC<StreamPassModalProps> = ({
  pass,
  subscription,
  allPasses = [],
  allSubscriptions = [],
  config,
  user,
  coupons,
  initialCouponCode,
  language,
  onClose,
  onOpenActivePlan,
  onSwitchPass,
}) => {
  const [secret, setSecret] = useState<StreamPassSecret | null>(null);
  const [vipSecret, setVipSecret] = useState<StreamPassSecret | null>(null);
  const [loadingSecret, setLoadingSecret] = useState(false);

  // Pack Tier selection
  const hasPackTiers = Boolean(
    pass &&
      (pass.price7Days !== undefined ||
        pass.priceMonthly !== undefined ||
        pass.priceYearly !== undefined)
  );

  const [selectedTier, setSelectedTier] = useState<TierKey>('monthly');

  // Payment + Coupon state
  const [payMethod, setPayMethod] = useState<'razorpay' | 'upi_qr'>(() =>
    config.ownerPaymentGateway === 'razorpay' || config.ownerPaymentGateway === 'both'
      ? 'razorpay'
      : 'upi_qr'
  );
  const [upiRef, setUpiRef] = useState('');
  const [paying, setPaying] = useState(false);
  const [rzpLoading, setRzpLoading] = useState(false);
  const [payError, setPayError] = useState('');
  const [couponInput, setCouponInput] = useState('');
  const [appliedCoupon, setAppliedCoupon] = useState<Coupon | null>(null);
  const [couponError, setCouponError] = useState('');

  // Unlock password state
  const [codeInput, setCodeInput] = useState('');
  const [unlockError, setUnlockError] = useState('');
  const [unlocking, setUnlocking] = useState(false);
  const [justPaidBanner, setJustPaidBanner] = useState(false);
  const [localUnlocked, setLocalUnlocked] = useState(false);
  const [copiedCode, setCopiedCode] = useState(false);
  const [paymentReceipt, setPaymentReceipt] = useState<PaymentNotification | null>(null);

  // Sync default tier when pass opens
  useEffect(() => {
    if (!pass) return;
    if (pass.priceMonthly !== undefined) {
      setSelectedTier('monthly');
    } else if (pass.price7Days !== undefined) {
      setSelectedTier('7_days');
    } else if (pass.priceYearly !== undefined) {
      setSelectedTier('yearly');
    } else {
      setSelectedTier('single');
    }
  }, [pass?.id, pass?.priceMonthly, pass?.price7Days, pass?.priceYearly]);

  useEffect(() => {
    setPayMethod(
      config.ownerPaymentGateway === 'razorpay' || config.ownerPaymentGateway === 'both'
        ? 'razorpay'
        : 'upi_qr'
    );
  }, [config.ownerPaymentGateway]);

  // Detect active All-Access VIP subscription and pass
  const vipSub = allSubscriptions.find(
    (s) =>
      (s.isAllAccess || s.packType === 'all_access' || s.passId === 'all_access') &&
      s.status === 'active' &&
      s.passPaid &&
      (!s.expiresAt || Date.parse(s.expiresAt) > Date.now())
  );
  const vipPass = allPasses.find(
    (p) => (p.isAllAccess || p.packType === 'all_access' || p.id === 'all_access') && p.isActive
  );
  const singleStreamPasses = allPasses.filter(
    (p) => !p.isAllAccess && p.packType !== 'all_access' && p.id !== 'all_access' && p.isActive
  );
  const usedUtrRefs = allSubscriptions
    .filter((s) => s.paymentMethod === 'upi_qr' && Boolean(s.paymentRef))
    .map((s) => s.paymentRef);

  useEffect(() => {
    if (!pass) return;
    setUpiRef('');
    setPayError('');
    setCouponError('');
    const preCoupon = (initialCouponCode || '').trim().toUpperCase();
    if (preCoupon) {
      setCouponInput(preCoupon);
      const maxTierPrice = Math.max(
        pass.priceMonthly ?? 0,
        pass.price7Days ?? 0,
        pass.priceYearly ?? 0,
        pass.passPrice ?? 0,
        1
      );
      const evalPre = evaluateCouponForStreamPass(coupons, preCoupon, maxTierPrice, language);
      setAppliedCoupon(evalPre.ok ? evalPre.coupon : null);
    } else {
      setCouponInput('');
      setAppliedCoupon(null);
    }
    setCodeInput('');
    setUnlockError('');
    setJustPaidBanner(false);
    setLocalUnlocked(false);
    setCopiedCode(false);
    setSecret(null);
    setVipSecret(null);

    const isSubActiveAndValid =
      subscription?.status === 'active' &&
      subscription.passPaid &&
      (!subscription.expiresAt || Date.parse(subscription.expiresAt) > Date.now());

    const hasTierPrices =
      pass.price7Days !== undefined ||
      pass.priceMonthly !== undefined ||
      pass.priceYearly !== undefined;
    const isTrulyFreePass =
      pass.passPrice === 0 && !hasTierPrices && !pass.isAllAccess && pass.packType !== 'all_access';
    const canFetchSecret = isTrulyFreePass || isSubActiveAndValid || Boolean(vipSub);
    if (canFetchSecret) {
      setLoadingSecret(true);
      Promise.all([
        getStreamPassSecretFirestore(pass.id),
        vipSub && vipSub.passId !== pass.id
          ? getStreamPassSecretFirestore(vipSub.passId)
          : Promise.resolve(null),
      ])
        .then(([ownSec, sharedVipSec]) => {
          setSecret(ownSec);
          setVipSecret(sharedVipSec);
        })
        .finally(() => setLoadingSecret(false));
    }
  }, [
    pass?.id,
    pass?.passPrice,
    initialCouponCode,
    subscription?.status,
    subscription?.passPaid,
    subscription?.expiresAt,
    vipSub?.id,
    vipSub?.status,
    vipSub?.expiresAt,
  ]);

  if (!pass) return null;

  // Subscription expiry checks
  const isExpired = subscription?.expiresAt
    ? Date.parse(subscription.expiresAt) < Date.now()
    : false;

  const effectiveSub =
    !isExpired && subscription?.status === 'active' && subscription.passPaid
      ? subscription
      : vipSub;

  const daysLeft = effectiveSub?.expiresAt
    ? Math.max(0, Math.ceil((Date.parse(effectiveSub.expiresAt) - Date.now()) / (1000 * 60 * 60 * 24)))
    : null;

  const isFreePass = pass.passPrice === 0 && !hasPackTiers;
  const isPaidActive = !isExpired && subscription?.status === 'active' && Boolean(subscription.passPaid);
  const isPendingApproval = !isExpired && subscription?.status === 'pending';
  const hasVipCoverage = Boolean(!pass.isAllAccess && vipSub);
  const canEnterUnlockCode = isPaidActive || hasVipCoverage;
  const isUnlockedForever = isFreePass || (isPaidActive && (Boolean(subscription?.unlockedInApp) || localUnlocked)) || localUnlocked;

  // Determine current tier pricing and duration
  let basePrice = pass.passPrice;
  let durationDays = pass.durationDays ?? 0;
  let tierTitle = pass.validityNote || tr(language, 'ওয়ান-টাইম পাস', 'Standard Pass', 'स्टैंडर्ड पास');

  if (hasPackTiers) {
    if (selectedTier === '7_days') {
      basePrice = pass.price7Days ?? pass.passPrice;
      durationDays = 7;
      tierTitle = tr(language, '৭ দিনের প্যাক (7 Days Pack)', '7 Days Pack', '7 दिन का पैक');
    } else if (selectedTier === 'monthly') {
      basePrice = pass.priceMonthly ?? pass.passPrice;
      durationDays = 30;
      tierTitle = tr(language, 'মাসিক প্যাক (30 Days Pack)', 'Monthly Pack (30 Days)', 'मासिक पैक (30 दिन)');
    } else if (selectedTier === 'yearly') {
      basePrice = pass.priceYearly ?? pass.passPrice;
      durationDays = 365;
      tierTitle = tr(language, 'বার্ষিক প্যাক (365 Days Pack)', 'Yearly Pack (365 Days)', 'वार्षिक पैक (365 दिन)');
    } else {
      basePrice = pass.passPrice;
      durationDays = pass.durationDays ?? 0;
      tierTitle = pass.validityNote || tr(language, 'ওয়ান-টাইম পাস', 'Standard Pass', 'स्टैंडर्ड पास');
    }
  }

  const isCouponsEnabled = config.couponsEnabled !== false && config.streamCouponsEnabled !== false;

  // Dynamic coupon evaluation on chosen tier price
  const couponEval = (appliedCoupon && isCouponsEnabled)
    ? evaluateCouponForStreamPass(coupons, appliedCoupon.code, basePrice, language)
    : null;
  const activeCoupon = couponEval && couponEval.ok ? couponEval.coupon : null;
  const effectivePrice = activeCoupon && couponEval?.ok ? couponEval.finalAmount : basePrice;
  const discountAmount = activeCoupon && couponEval?.ok ? couponEval.discountAmount : 0;

  const handleApplyCoupon = () => {
    setCouponError('');
    if (!isCouponsEnabled) {
      setCouponError(
        tr(
          language,
          'বর্তমানে কুপন কোড সিস্টেম বন্ধ রয়েছে।',
          'Coupon code system is currently disabled.',
          'कूपन कोड सिस्टम वर्तमान में बंद है।'
        )
      );
      return;
    }
    const res = evaluateCouponForStreamPass(coupons, couponInput, basePrice, language);
    if (res.ok) {
      setAppliedCoupon(res.coupon);
      setCouponInput(res.coupon.code);
    } else {
      setAppliedCoupon(null);
      setCouponError(res.error);
    }
  };

  interface TierPayOverride {
    tier: TierKey;
    basePrice: number;
    effectivePrice: number;
    discountAmount: number;
    durationDays: number;
    tierTitle: string;
    coupon: Coupon | null;
  }

  const completePassPurchase = async (
    method: 'razorpay' | 'upi_qr' | 'free',
    refStr: string,
    tierOverride?: TierPayOverride
  ) => {
    const useTier = tierOverride?.tier ?? selectedTier;
    const useBase = tierOverride?.basePrice ?? basePrice;
    const useEffective = tierOverride?.effectivePrice ?? effectivePrice;
    const useDiscount = tierOverride?.discountAmount ?? discountAmount;
    const useDays = tierOverride?.durationDays ?? durationDays;
    const useTitle = tierOverride?.tierTitle ?? tierTitle;
    const useCoupon = tierOverride !== undefined ? tierOverride.coupon : activeCoupon;

    setPaying(true);
    setPayError('');
    try {
      const planDur: StreamPassPlanDuration =
        useTier === 'single'
          ? useDays === 7
            ? '7_days'
            : useDays === 30
            ? 'monthly'
            : useDays === 365
            ? 'yearly'
            : 'lifetime'
          : useTier;

      const subStatus: 'active' | 'pending' =
        method === 'upi_qr' && config.requireStreamUtrApproval ? 'pending' : 'active';

      const { secret: fetchedSecret } = await purchaseStreamPassFirestore({
        user,
        pass,
        amountPaid: useEffective,
        originalAmount: useCoupon && useDiscount > 0 ? useBase : undefined,
        discountAmount: useCoupon && useDiscount > 0 ? useDiscount : undefined,
        couponCode: useCoupon && useDiscount > 0 ? useCoupon.code : undefined,
        paymentMethod: method,
        paymentRef: refStr,
        status: subStatus,
        planDuration: planDur,
        durationDays: useDays,
        isAllAccess: pass.isAllAccess,
        packType: pass.packType,
      });

      if (useCoupon && useDiscount > 0) {
        await redeemCouponFirestore(useCoupon.id).catch(() => {});
      }

      const expiresAtIso =
        useDays > 0
          ? new Date(Date.now() + useDays * 24 * 60 * 60 * 1000).toISOString()
          : undefined;

      void notifyPaymentEvent({
        language,
        recipientUid: user.id,
        recipientEmail: user.email || auth.currentUser?.email || undefined,
        recipientName: user.name,
        category: 'stream_pass',
        itemTitle: `${pass.title} (${useTitle})`,
        originalAmount: useBase,
        discountAmount: useCoupon && useDiscount > 0 ? useDiscount : 0,
        couponCode: useCoupon && useDiscount > 0 ? useCoupon.code : undefined,
        amountPaid: useEffective,
        paymentMethod: method === 'razorpay' ? 'Razorpay Live' : method === 'free' ? 'Free / Coupon' : 'UPI / QR',
        paymentRef: refStr,
        paymentStatus: subStatus === 'active' ? 'paid' : 'checking',
        approvalPendingFrom: subStatus === 'pending' ? 'app_owner' : 'none',
        durationDays: useDays,
        planDuration: planDur,
        expiresAt: expiresAtIso,
        accessCode: subStatus === 'active' ? fetchedSecret?.accessCode : undefined,
      }).then((rec) => setPaymentReceipt(rec));

      setSecret(fetchedSecret);
      if (subStatus === 'active') {
        setJustPaidBanner(true);
        if (useEffective === 0 && useBase === 0) {
          setLocalUnlocked(true);
        }
      }
    } catch (err: any) {
      setPayError(
        err?.message ||
          tr(language, 'পাস অ্যাক্টিভ করা যায়নি', 'Failed to activate pass', 'पास सक्रिय नहीं हो सका')
      );
    } finally {
      setPaying(false);
    }
  };

  const handleRazorpayPay = async (tierOverride?: TierPayOverride) => {
    if (paying || rzpLoading) return;
    const useTier = tierOverride?.tier ?? selectedTier;
    const useEffective = tierOverride?.effectivePrice ?? effectivePrice;
    const useDays = tierOverride?.durationDays ?? durationDays;
    const useTitle = tierOverride?.tierTitle ?? tierTitle;
    const useCoupon = tierOverride !== undefined ? tierOverride.coupon : activeCoupon;

    if (useEffective <= 0) {
      const refStr = useCoupon ? `COUPON:${useCoupon.code}` : 'FREE_PASS';
      void completePassPurchase('free', refStr, tierOverride);
      return;
    }

    setPayError('');
    setRzpLoading(true);
    try {
      const serverOrder = await createServerRazorpayOrder({
        scope: 'app_owner',
        keyId: config.razorpayKeyId || DEFAULT_LIVE_RAZORPAY_KEY_ID,
        amountRupees: useEffective,
      });
      await openRazorpayCheckout({
        keyId: serverOrder.keyId || config.razorpayKeyId || DEFAULT_LIVE_RAZORPAY_KEY_ID,
        amountRupees: useEffective,
        orderId: serverOrder.orderId,
        scope: 'app_owner',
        description: `${pass.title} (${useTitle})`,
        prefillName: user.name,
        prefillEmail: user.email || auth.currentUser?.email || undefined,
        prefillContact: user.mobile,
        notes: {
          purpose: 'stream_pass',
          pass_id: pass.id,
          user_id: user.id,
          tier: useTier,
          duration_days: String(useDays),
        },
        onSuccess: (response) => {
          setRzpLoading(false);
          void completePassPurchase('razorpay', response.razorpay_payment_id, tierOverride);
        },
        onDismiss: () => setRzpLoading(false),
        onFailure: (msg) => {
          setRzpLoading(false);
          setPayError(msg);
        },
      });
    } catch (err: any) {
      setRzpLoading(false);
      setPayError(
        err?.message ||
          tr(language, 'Razorpay খোলা যায়নি।', 'Unable to open Razorpay.', 'Razorpay नहीं खुल सका।')
      );
    }
  };

  const handleDirectTierPriceClick = (
    e: React.MouseEvent,
    tier: TierKey,
    origPrice: number,
    days: number,
    title: string,
    finalPrice: number,
    discountAmt: number,
    validCoupon: Coupon | null
  ) => {
    e.stopPropagation();
    setSelectedTier(tier);
    const override: TierPayOverride = {
      tier,
      basePrice: origPrice,
      effectivePrice: finalPrice,
      discountAmount: discountAmt,
      durationDays: days,
      tierTitle: title,
      coupon: validCoupon,
    };
    if (finalPrice <= 0 || config.ownerPaymentGateway === 'razorpay' || config.ownerPaymentGateway === 'both') {
      void handleRazorpayPay(override);
    }
  };

  const handleUnlockWithCode = async (e: React.FormEvent) => {
    e.preventDefault();
    setUnlockError('');
    if (!secret && !vipSecret) {
      setUnlockError(
        tr(
          language,
          'পাসওয়ার্ড লোড হচ্ছে, অনুগ্রহ করে একটু অপেক্ষা করুন।',
          'Loading pass credentials, please wait a moment.',
          'पास कोड लोड हो रहा है, कृपया प्रतीक्षा करें।'
        )
      );
      return;
    }
    const cleanInput = codeInput.trim().toUpperCase();
    const expectedSingle = secret?.accessCode?.trim().toUpperCase() || '';
    const expectedVip = vipSub && vipSecret ? vipSecret.accessCode.trim().toUpperCase() : '';
    const matchesSingle = Boolean(expectedSingle && cleanInput === expectedSingle);
    const matchesVip = Boolean(expectedVip && cleanInput === expectedVip);

    if (!cleanInput || (!matchesSingle && !matchesVip)) {
      setUnlockError(
        tr(
          language,
          'ভুল পাসওয়ার্ড! Active Plan থেকে সঠিক একক পাস অথবা All-Access VIP পাসওয়ার্ড কোড দেখে লিখুন।',
          'Incorrect password! Enter your Stream Pass code or All-Access VIP code from Account > Active Plan.',
          'गलत पासवर्ड! कृपया Account > Active Plan से सही स्ट्रीम या VIP कोड दर्ज करें।'
        )
      );
      return;
    }
    setUnlocking(true);
    try {
      if (isPaidActive) {
        await markStreamPassUnlockedFirestore(user.id, pass.id);
      } else if (vipSub) {
        await unlockSingleStreamViaVipFirestore(user, pass, vipSub);
      }
      setLocalUnlocked(true);
    } catch (err: any) {
      setUnlockError(err?.message || 'Unlock failed');
    } finally {
      setUnlocking(false);
    }
  };

  const copyPassCode = async (val: string) => {
    try {
      await navigator.clipboard.writeText(val);
      setCopiedCode(true);
      window.setTimeout(() => setCopiedCode(false), 1800);
    } catch {
      // ignore
    }
  };

  const embed = secret?.streamUrl ? getEmbedInfo(secret.streamUrl) : null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      className="fixed inset-0 z-50 bg-slate-950/85 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="bg-slate-950 text-slate-100 border border-slate-800 rounded-t-3xl sm:rounded-2xl max-w-2xl w-full max-h-[92dvh] overflow-y-auto shadow-2xl"
      >
        {/* Top Streaming Banner Header */}
        <div
          className="sticky top-0 z-10 px-5 py-4 flex items-center justify-between gap-3 border-b border-white/10"
          style={{
            background: `linear-gradient(135deg, ${pass.accentColor || '#6d28d9'}dd 0%, #0f172a 95%)`,
          }}
        >
          <div className="min-w-0 flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-white/15 border border-white/20 flex items-center justify-center shrink-0">
              {pass.isAllAccess ? <Crown className="w-5 h-5 text-amber-300" /> : <Tv className="w-5 h-5 text-white" />}
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="px-2 py-0.5 text-[10px] font-black uppercase rounded bg-white/20 text-white tracking-wider">
                  {pass.badgeText ||
                    (isFreePass
                      ? tr(language, 'ফ্রি লাইভ স্ট্রিম', 'FREE LIVE STREAM', 'फ्री लाइव स्ट्रीम')
                      : pass.isAllAccess
                        ? tr(language, 'অল-অ্যাক্সেস ভিআইপি', 'ALL-ACCESS VIP', 'ऑल-एक्सेस वीआईपी')
                        : tr(language, 'স্ট্রিম পাস', 'STREAM PASS', 'स्ट्रीम पास'))}
                </span>
                {isUnlockedForever && (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 text-[10px] font-bold rounded bg-emerald-500 text-white">
                    <Unlock className="w-2.5 h-2.5" />
                    {tr(language, 'আনলক করা হয়েছে', 'UNLOCKED', 'अनलॉक')}
                  </span>
                )}
                {(isPaidActive || hasVipCoverage) && daysLeft !== null && (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 text-[10px] font-bold rounded bg-amber-500 text-slate-950">
                    <Clock className="w-2.5 h-2.5" />
                    <span>{daysLeft} {tr(language, 'দিন বাকি', 'days left', 'दिन बाकी')}</span>
                  </span>
                )}
              </div>
              <h2 className="text-base sm:text-lg font-extrabold text-white truncate">{pass.title}</h2>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={tr(language, 'বন্ধ করুন', 'Close', 'बंद करें')}
            className="p-2 rounded-xl bg-white/10 hover:bg-white/20 text-white cursor-pointer shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-5 sm:p-6 space-y-5">
          {pass.description && (
            <p className="text-xs sm:text-sm text-slate-300 leading-relaxed">{pass.description}</p>
          )}

          {/* All-Access VIP Banner */}
          {pass.isAllAccess && (
            <div className="p-3.5 rounded-2xl bg-gradient-to-r from-amber-500/20 via-purple-500/20 to-indigo-500/20 border border-amber-400/40 flex items-center gap-3">
              <Crown className="w-6 h-6 text-amber-400 shrink-0" />
              <div className="min-w-0 flex-1">
                <p className="text-xs font-black text-amber-300 uppercase tracking-wider">
                  {tr(language, 'অল-অ্যাক্সেস ভিআইপি সাবস্ক্রিপশন', 'ALL-ACCESS VIP SUBSCRIPTION', 'ऑल-एक्सेस वीआईपी सब्सक्रिप्शन')}
                </p>
                <p className="text-[11px] text-slate-200">
                  {tr(
                    language,
                    'এই প্যাকটি নিলে অ্যাপের সমস্ত লাইভ স্ট্রিম, খেলা, ও মুভি পাস একসাথে আনলক হবে।',
                    'Subscribing to this pack unlocks ALL live streams, sports matches, and movie passes across the app.',
                    'यह पैक लेने पर ऐप के सभी लाइव स्ट्रीम और स्पेशल पास एक साथ अनलॉक हो जाएंगे।'
                  )}
                </p>
              </div>
            </div>
          )}

          {/* Expired Plan Notification */}
          {isExpired && (
            <div className="p-4 rounded-2xl bg-amber-950/60 border border-amber-500/50 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2 min-w-0">
                <RotateCcw className="w-5 h-5 text-amber-400 shrink-0" />
                <div>
                  <p className="text-xs font-bold text-amber-200">
                    {tr(language, 'আপনার আগের প্যাকের মেয়াদ শেষ হয়ে গেছে।', 'Your previous pack has expired.', 'आपके पिछले पैक की वैधता समाप्त हो गई है।')}
                  </p>
                  <p className="text-[11px] text-amber-300/80">
                    {tr(language, 'আবার দেখতে নিচে থেকে একটি প্যাক বেছে নিন।', 'Choose a pack below to renew and continue watching.', 'आगे देखने के लिए नीचे से एक नया पैक चुनें।')}
                  </p>
                </div>
              </div>
            </div>
          )}

          {/* STATE 1: Unlocked / Free Live Stream Theatre */}
          {isUnlockedForever ? (
            <div className="space-y-4">
              {loadingSecret ? (
                <div className="p-8 rounded-2xl bg-slate-900 border border-slate-800 text-center text-xs text-slate-400">
                  {tr(language, 'স্ট্রিমিং লিংক লোড হচ্ছে...', 'Loading stream...', 'स्ट्रीम लोड हो रहा है...')}
                </div>
              ) : secret ? (
                <>
                  {embed?.kind === 'video' && (
                    <div className="rounded-2xl overflow-hidden border border-slate-800 bg-black">
                      <video
                        src={embed.embedUrl}
                        controls
                        autoPlay
                        playsInline
                        className="w-full aspect-video"
                      />
                    </div>
                  )}
                  {embed?.kind === 'iframe' && (
                    <div className="rounded-2xl overflow-hidden border border-slate-800 bg-black aspect-video">
                      <iframe
                        src={embed.embedUrl}
                        title={pass.title}
                        allow="autoplay; fullscreen; picture-in-picture"
                        allowFullScreen
                        className="w-full h-full border-0"
                      />
                    </div>
                  )}

                  <div className="rounded-2xl bg-slate-900 border border-slate-800 p-4 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div className="space-y-0.5 min-w-0 flex-1">
                        <p className="text-xs font-bold text-emerald-400 flex items-center gap-1.5">
                          <CheckCircle2 className="w-4 h-4 shrink-0" />
                          <span>
                            {isFreePass
                              ? tr(language, 'ফ্রি লাইভ স্ট্রিম চালু আছে', 'Free Live Stream Ready', 'फ्री लाइव स्ट्रीम तैयार है')
                              : tr(
                                  language,
                                  'পাস আনলক করা হয়েছে — যেকোনো সময় দেখুন',
                                  'Unlocked & Active — Watch Anytime Without Extra Payment',
                                  'अनलॉक व सक्रिय — कभी भी देखें'
                                )}
                          </span>
                        </p>
                        {secret.note && <p className="text-xs text-slate-300">{secret.note}</p>}
                        {effectiveSub?.expiresAt && daysLeft !== null && (
                          <p className="text-[11px] font-mono text-amber-300 flex items-center gap-1 mt-1">
                            <Clock className="w-3 h-3" />
                            <span>
                              {daysLeft} {tr(language, 'দিন বাকি', 'days left', 'दिन बाकी')} · {tr(language, 'মেয়াদ শেষ:', 'Expires on', 'समाप्ति:')}{' '}
                              {new Date(effectiveSub.expiresAt).toLocaleDateString()}
                            </span>
                          </p>
                        )}
                      </div>
                      {secret.streamUrl && (
                        <a
                          href={secret.streamUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-purple-600 hover:bg-purple-500 text-white text-xs font-extrabold transition-colors shrink-0"
                        >
                          <Play className="w-3.5 h-3.5 fill-current" />
                          <span>
                            {tr(language, 'স্ট্রিমিং অ্যাপ খুলুন', 'Watch Full Stream', 'फुल स्ट्रीम खोलें')}
                          </span>
                          <ExternalLink className="w-3.5 h-3.5" />
                        </a>
                      )}
                    </div>
                    {!isFreePass && secret.accessCode && (
                      <div className="pt-2 border-t border-slate-800 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-400">
                        <span>
                          {tr(language, 'আপনার পাসওয়ার্ড কোড:', 'Your Pass Code:', 'आपका पास कोड:')}{' '}
                          <strong className="font-mono text-white">{secret.accessCode}</strong>
                        </span>
                        {onOpenActivePlan && (
                          <button
                            type="button"
                            onClick={() => {
                              onClose();
                              onOpenActivePlan();
                            }}
                            className="text-purple-400 hover:underline font-semibold cursor-pointer"
                          >
                            {tr(language, 'Active Plan দেখুন →', 'View Active Plan →', 'Active Plan देखें →')}
                          </button>
                        )}
                      </div>
                    )}
                  </div>

                  {/* All-Access VIP: Show list of all single streams unlocked by this VIP code */}
                  {pass.isAllAccess && singleStreamPasses.length > 0 && (
                    <div className="rounded-2xl bg-slate-900 border border-amber-500/40 p-4 space-y-3">
                      <p className="text-xs font-extrabold text-amber-300 flex items-center gap-1.5">
                        <Crown className="w-4 h-4 shrink-0" />
                        <span>
                          {tr(
                            language,
                            'আপনার VIP কোডে নিচের সব লক থাকা স্ট্রিম অ্যাপ খোলা যাবে:',
                            'Your VIP Code Unlocks All Single Stream Apps Below:',
                            'आपके VIP कोड से नीचे दिए सभी सिंगल स्ट्रीम ऐप खुलेंगे:'
                          )}
                        </span>
                      </p>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        {singleStreamPasses.map((sp) => (
                          <div
                            key={sp.id}
                            className="flex items-center justify-between gap-2 p-2.5 rounded-xl bg-slate-950 border border-slate-800"
                          >
                            <span className="text-xs font-bold text-white truncate">{sp.title}</span>
                            {onSwitchPass && (
                              <button
                                type="button"
                                onClick={() => onSwitchPass(sp.id)}
                                className="px-2.5 py-1 rounded-lg bg-purple-600 hover:bg-purple-500 text-white text-[11px] font-bold shrink-0 cursor-pointer"
                              >
                                {tr(language, 'খুলুন →', 'Open →', 'खोलें →')}
                              </button>
                            )}
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </>
              ) : (
                <div className="p-4 rounded-xl bg-red-950/50 border border-red-800 text-xs text-red-200">
                  {tr(language, 'স্ট্রিমিং লিংক পাওয়া যায়নি।', 'Stream details unavailable.', 'स्ट्रीम विवरण उपलब्ध नहीं है।')}
                </div>
              )}
            </div>
          ) : subscription?.status === 'revoked' ? (
            <div className="p-4 rounded-2xl bg-red-950/50 border border-red-800 text-xs text-red-200 space-y-2">
              <p className="font-bold">
                {tr(
                  language,
                  'App Owner এই পাসের অ্যাক্সেস বাতিল করেছেন।',
                  'Access to this stream pass was revoked by the App Owner.',
                  'App Owner द्वारा इस पास की पहुंच रद्द कर दी गई है।'
                )}
              </p>
            </div>
          ) : isPendingApproval ? (
            <div className="p-5 rounded-2xl bg-amber-950/60 border border-amber-500/50 space-y-2.5">
              <div className="flex items-start gap-2.5">
                <Clock className="w-5 h-5 text-amber-400 shrink-0 mt-0.5" />
                <div className="space-y-1">
                  <p className="text-sm font-extrabold text-amber-200">
                    {tr(
                      language,
                      'আপনার UTR জমা হয়েছে — App Owner যাচাইয়ের পর পাসওয়ার্ড কোড পাবেন',
                      'UTR Submitted — Waiting for App Owner Verification',
                      'आपका UTR सबमिट हो गया है — App Owner की जांच के बाद कोड मिलेगा'
                    )}
                  </p>
                  <p className="text-xs text-amber-300/90 font-mono">
                    UTR: <strong>{subscription?.paymentRef}</strong> · ₹{subscription?.amountPaid}
                  </p>
                  <p className="text-[11px] text-slate-300">
                    {tr(
                      language,
                      'সঠিক UTR যাচাই হলে সাথে সাথে আপনার Account > Active Plan সেকশনে খোলার পাসওয়ার্ড কোড চলে যাবে।',
                      'Once the App Owner confirms your UTR payment, your unlock code will appear automatically in Account > Active Plan.',
                      'UTR सत्यापित होते ही आपका अनलॉक कोड Account > Active Plan में आ जाएगा।'
                    )}
                  </p>
                </div>
              </div>
            </div>
          ) : canEnterUnlockCode ? (
            /* STATE 2: Paid Active OR Active All-Access VIP -> Show Password (Single or VIP) with 1-Click Copy and Unlock */
            <div className="space-y-4">
              <div className="p-4 rounded-2xl bg-emerald-950/60 border border-emerald-700/70 space-y-3">
                <div className="flex items-start gap-2.5">
                  <CheckCircle2 className="w-5 h-5 text-emerald-400 shrink-0 mt-0.5" />
                  <div className="space-y-1 min-w-0 flex-1">
                    <p className="text-sm font-extrabold text-emerald-200">
                      {hasVipCoverage && !isPaidActive
                        ? tr(
                            language,
                            '👑 আপনার অল-অ্যাক্সেস ভিআইপি পাস সক্রিয় আছে — আপনার VIP কোড দিয়ে এই অ্যাপটি খুলুন!',
                            '👑 Your All-Access VIP Subscription is Active — Unlock This App with Your VIP Code!',
                            '👑 आपका ऑल-एक्सेस वीआईपी पैक सक्रिय है — अपने VIP कोड से यह ऐप खोलें!'
                          )
                        : justPaidBanner
                          ? tr(
                              language,
                              'পেমেন্ট সফল হয়েছে! আপনার অ্যাপ খোলার পাসওয়ার্ড কোড নিচে চলে এসেছে:',
                              'Payment Successful! Your App Unlock Password has been sent:',
                              'भुगतान सफल! आपका अनलॉक पासवर्ड नीचे आ गया है:'
                            )
                          : tr(
                              language,
                              'আপনার পাস সক্রিয় আছে — একবার পাসওয়ার্ড দিয়ে অ্যাপ খুলুন:',
                              'Your Pass is Active — Enter Password Once to Unlock Forever:',
                              'आपका पास सक्रिय है — हमेशा के लिए अनलॉक करने को पासवर्ड डालें:'
                            )}
                    </p>
                    <p className="text-[11px] text-emerald-300/90">
                      {tr(
                        language,
                        'এই পাসওয়ার্ড কোডটি আপনার Account > Active Plan সেকশনেও সেভ হয়ে গেছে।',
                        'This password code is also saved permanently in your Account > Active Plan section.',
                        'यह कोड आपके Account > Active Plan सेक्शन में भी सेव हो गया है।'
                      )}
                    </p>
                    {effectiveSub?.expiresAt && daysLeft !== null && (
                      <p className="text-xs font-mono font-bold text-amber-300 pt-1">
                        ⏳ {daysLeft} {tr(language, 'দিন বাকি', 'days left', 'दिन बाकी')} · {tr(language, 'মেয়াদ:', 'Valid until', 'वैधता:')}{' '}
                        {new Date(effectiveSub.expiresAt).toLocaleDateString()}
                      </p>
                    )}
                  </div>
                </div>

                {loadingSecret ? (
                  <p className="text-xs text-emerald-200">
                    {tr(language, 'পাসওয়ার্ড আনা হচ্ছে...', 'Fetching your password...', 'पासवर्ड लोड हो रहा है...')}
                  </p>
                ) : (isPaidActive && secret) || (hasVipCoverage && vipSecret) ? (
                  <div className="space-y-2">
                    {isPaidActive && secret && (
                      <div className="flex flex-wrap items-center justify-between gap-2 p-3 rounded-xl bg-slate-900 border border-emerald-600/50">
                        <div className="flex items-center gap-2 min-w-0">
                          <KeyRound className="w-4 h-4 text-amber-400 shrink-0" />
                          <div>
                            <p className="text-[10px] uppercase tracking-wider text-slate-400">
                              {tr(language, 'অ্যাপ খোলার পাসওয়ার্ড কোড', 'App Unlock Password', 'अनलॉक पासवर्ड')}
                            </p>
                            <p className="text-base font-black font-mono tracking-wider text-amber-300">
                              {secret.accessCode}
                            </p>
                          </div>
                        </div>
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => copyPassCode(secret.accessCode)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-bold text-white cursor-pointer"
                          >
                            {copiedCode ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                            <span>{copiedCode ? tr(language, 'কপি হয়েছে', 'Copied', 'कॉपी हुआ') : tr(language, 'কপি কোড', 'Copy Code', 'कोड कॉपी')}</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setCodeInput(secret.accessCode);
                              setUnlockError('');
                            }}
                            className="px-2.5 py-1.5 rounded-lg bg-emerald-700 hover:bg-emerald-600 text-xs font-bold text-white cursor-pointer"
                          >
                            {tr(language, 'অটো-বসান', 'Auto-Fill', 'ऑटो-फिल')}
                          </button>
                        </div>
                      </div>
                    )}

                    {hasVipCoverage && vipSecret && (
                      <div className="flex flex-wrap items-center justify-between gap-2 p-3 rounded-xl bg-slate-900 border border-amber-500/60">
                        <div className="flex items-center gap-2 min-w-0">
                          <Crown className="w-4 h-4 text-amber-400 shrink-0" />
                          <div>
                            <p className="text-[10px] uppercase tracking-wider text-amber-300">
                              {tr(language, 'অল-অ্যাক্সেস ভিআইপি পাসওয়ার্ড কোড', 'All-Access VIP Password Code', 'ऑल-एक्सेस वीआईपी पासवर्ड')}
                            </p>
                            <p className="text-base font-black font-mono tracking-wider text-amber-300">
                              {vipSecret.accessCode}
                            </p>
                          </div>
                        </div>
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => copyPassCode(vipSecret.accessCode)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-bold text-white cursor-pointer"
                          >
                            {copiedCode ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                            <span>{copiedCode ? tr(language, 'কপি হয়েছে', 'Copied', 'कॉपी हुआ') : tr(language, 'কপি কোড', 'Copy Code', 'कोड कॉपी')}</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setCodeInput(vipSecret.accessCode);
                              setUnlockError('');
                            }}
                            className="px-2.5 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-500 text-xs font-bold text-slate-950 cursor-pointer"
                          >
                            {tr(language, 'VIP কোড বসান', 'Use VIP Code', 'VIP कोड भरें')}
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                ) : null}
              </div>

              <form onSubmit={handleUnlockWithCode} className="p-4 rounded-2xl bg-slate-900 border border-slate-800 space-y-3">
                <label className="block text-xs font-bold text-slate-200">
                  {tr(
                    language,
                    'অ্যাপ খুলতে একবার একক কোড অথবা VIP কোড দিন (এরপর আর পাসওয়ার্ড বা পেমেন্ট লাগবে না)',
                    'Enter Single Pass Code or All-Access VIP Code to Open App (One-Time Only)',
                    'ऐप खोलने के लिए सिंगल या VIP कोड दर्ज करें (केवल एक बार)'
                  )}
                </label>
                {unlockError && (
                  <p className="text-xs text-red-400 font-semibold">{unlockError}</p>
                )}
                <div className="flex flex-col sm:flex-row gap-2">
                  <input
                    type="text"
                    required
                    value={codeInput}
                    onChange={(e) => {
                      setCodeInput(e.target.value.toUpperCase());
                      setUnlockError('');
                    }}
                    placeholder={tr(language, 'পাসওয়ার্ড কোড লিখুন', 'Enter password code', 'पासवर्ड कोड लिखें')}
                    className="flex-1 min-w-0 px-3.5 py-2.5 text-sm font-mono uppercase bg-slate-950 text-white border border-slate-700 rounded-xl"
                  />
                  <button
                    type="submit"
                    disabled={unlocking || (!secret && !vipSecret)}
                    className="px-5 py-2.5 rounded-xl bg-purple-600 hover:bg-purple-500 disabled:opacity-50 text-white text-xs font-extrabold inline-flex items-center justify-center gap-1.5 cursor-pointer shrink-0"
                  >
                    <Unlock className="w-4 h-4" />
                    <span>
                      {unlocking
                        ? tr(language, 'খুলছে...', 'Unlocking...', 'खुल रहा है...')
                        : tr(language, 'আনলক করে দেখুন', 'Unlock & Watch', 'अनलॉक करें')}
                    </span>
                  </button>
                </div>
                {onOpenActivePlan && (
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onOpenActivePlan();
                    }}
                    className="text-xs font-semibold text-purple-400 hover:underline cursor-pointer"
                  >
                    {tr(language, 'Account > Active Plan-এ যান →', 'Go to Account > Active Plan →', 'Account > Active Plan में जाएं →')}
                  </button>
                )}
              </form>
            </div>
          ) : (
            /* STATE 3: Locked — Pack Selection, Duration Display, Coupon Box & Payment Gateways */
            <div className="space-y-4">
              {/* Switch to All-Access VIP option when viewing a single pass */}
              {!pass.isAllAccess && vipPass && onSwitchPass && (
                <div className="p-3.5 rounded-2xl bg-gradient-to-r from-amber-500/15 via-purple-500/15 to-indigo-500/15 border border-amber-400/40 flex flex-wrap items-center justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    <p className="text-xs font-extrabold text-amber-300 flex items-center gap-1.5">
                      <Crown className="w-4 h-4 shrink-0" />
                      <span>
                        {tr(
                          language,
                          'একটি প্যাক কিনেই সব লক থাকা স্ট্রিম খুলতে চান?',
                          'Want to unlock ALL locked streams with one VIP code?',
                          'एक ही VIP पैक से सभी लॉक स्ट्रीम खोलना चाहते हैं?'
                        )}
                      </span>
                    </p>
                    <p className="text-[11px] text-slate-300 mt-0.5">
                      {tr(
                        language,
                        'এই সিঙ্গেল স্ট্রিমের বদলে অল-অ্যাক্সেস ভিআইপি সাবস্ক্রিপশন নিতে পারেন।',
                        'Switch to All-Access VIP Subscription instead of buying just this single app.',
                        'केवल इस ऐप के बजाय ऑल-एक्सेस वीआईपी पैक चुनें।'
                      )}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => onSwitchPass(vipPass.id)}
                    className="px-3 py-1.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-black shrink-0 cursor-pointer"
                  >
                    👑 {tr(language, 'VIP প্যাক দেখুন →', 'View All-Access VIP →', 'VIP पैक देखें →')}
                  </button>
                </div>
              )}
              {/* Pack Selector (7 Days, Monthly, Yearly, Flat Pass) */}
              {hasPackTiers && (
                <div className="space-y-2.5">
                  <p className="text-xs font-bold text-slate-300 flex items-center gap-1.5">
                    <Calendar className="w-4 h-4 text-purple-400 shrink-0" />
                    <span>{tr(language, 'আপনার সাবস্ক্রিপশন প্যাক বেছে নিন', 'Choose Your Subscription Pack', 'अपना सब्सक्रिप्शन पैक चुनें')}</span>
                  </p>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                    {pass.price7Days !== undefined && (() => {
                      const tEval = appliedCoupon ? evaluateCouponForStreamPass(coupons, appliedCoupon.code, pass.price7Days, language) : null;
                      const tFinal = tEval && tEval.ok ? tEval.finalAmount : pass.price7Days;
                      const tDiscount = tEval && tEval.ok ? tEval.discountAmount : 0;
                      const tCoupon = tEval && tEval.ok ? tEval.coupon : null;
                      const tTitle = tr(language, '৭ দিনের প্যাক (7 Days Pack)', '7 Days Pack', '7 दिन का पैक');
                      const canInstantPay = tFinal === 0 || config.ownerPaymentGateway === 'razorpay' || config.ownerPaymentGateway === 'both';
                      return (
                        <div
                          role="button"
                          tabIndex={0}
                          onClick={() => setSelectedTier('7_days')}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter' || e.key === ' ') {
                              e.preventDefault();
                              setSelectedTier('7_days');
                            }
                          }}
                          className={`p-3 rounded-xl border text-left cursor-pointer transition-all ${
                            selectedTier === '7_days'
                              ? 'bg-purple-950/80 border-purple-500 ring-2 ring-purple-500/50 shadow-lg'
                              : 'bg-slate-900 border-slate-800 hover:border-slate-700 text-slate-300'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-1 mb-1">
                            <span className="text-xs font-bold text-white">
                              {tr(language, '৭ দিনের প্যাক', '7 Days Pack', '7 दिन का पैक')}
                            </span>
                            <span className="text-[10px] px-1.5 py-0.5 rounded bg-purple-500/30 text-purple-300 font-mono">
                              {tr(language, '৭ দিন', '7 Days', '7 दिन')}
                            </span>
                          </div>
                          <button
                            type="button"
                            disabled={paying || rzpLoading}
                            onClick={(e) =>
                              handleDirectTierPriceClick(e, '7_days', pass.price7Days!, 7, tTitle, tFinal, tDiscount, tCoupon)
                            }
                            title={
                              canInstantPay
                                ? tr(language, 'টাকায় চাপ দিলেই সরাসরি Razorpay পেমেন্ট খুলবে', 'Tap price to pay directly via Razorpay', 'दाम पर टैप करें और सीधे भुगतान करें')
                                : undefined
                            }
                            className={`mt-0.5 inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg font-mono transition-all cursor-pointer disabled:opacity-60 ${
                              canInstantPay
                                ? 'bg-purple-600/30 hover:bg-purple-500 border border-purple-400/50 text-purple-200 hover:text-white active:scale-95'
                                : ''
                            }`}
                          >
                            {canInstantPay && <Zap className="w-3.5 h-3.5 text-amber-400 shrink-0" />}
                            {tFinal < pass.price7Days && (
                              <span className="text-xs line-through opacity-65">₹{pass.price7Days}</span>
                            )}
                            <span className="text-base font-black">₹{tFinal}</span>
                          </button>
                          <p className="text-[10px] text-slate-400 mt-1">
                            {canInstantPay
                              ? tr(language, 'দামে চাপ দিয়ে সরাসরি পে করুন', 'Tap price for instant Razorpay', 'दाम पर दबाकर तुरंत पे करें')
                              : tr(language, '৭ দিনের অ্যাক্সেস', 'Valid for 7 Days', '7 दिनों की वैधता')}
                          </p>
                        </div>
                      );
                    })()}

                    {pass.priceMonthly !== undefined && (() => {
                      const tEval = appliedCoupon ? evaluateCouponForStreamPass(coupons, appliedCoupon.code, pass.priceMonthly, language) : null;
                      const tFinal = tEval && tEval.ok ? tEval.finalAmount : pass.priceMonthly;
                      const tDiscount = tEval && tEval.ok ? tEval.discountAmount : 0;
                      const tCoupon = tEval && tEval.ok ? tEval.coupon : null;
                      const tTitle = tr(language, 'মাসিক প্যাক (30 Days Pack)', 'Monthly Pack (30 Days)', 'मासिक पैक (30 दिन)');
                      const canInstantPay = tFinal === 0 || config.ownerPaymentGateway === 'razorpay' || config.ownerPaymentGateway === 'both';
                      return (
                        <div
                          role="button"
                          tabIndex={0}
                          onClick={() => setSelectedTier('monthly')}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter' || e.key === ' ') {
                              e.preventDefault();
                              setSelectedTier('monthly');
                            }
                          }}
                          className={`relative p-3 rounded-xl border text-left cursor-pointer transition-all ${
                            selectedTier === 'monthly'
                              ? 'bg-purple-950/80 border-purple-500 ring-2 ring-purple-500/50 shadow-lg'
                              : 'bg-slate-900 border-slate-800 hover:border-slate-700 text-slate-300'
                          }`}
                        >
                          <span className="absolute -top-2 right-2 px-1.5 py-0.2 text-[9px] font-black uppercase rounded bg-gradient-to-r from-amber-500 to-orange-500 text-slate-950">
                            {tr(language, 'জনপ্রিয়', 'Popular', 'लोकप्रिय')}
                          </span>
                          <div className="flex items-center justify-between gap-1 mb-1">
                            <span className="text-xs font-bold text-white">
                              {tr(language, 'মাসিক প্যাক', 'Monthly Pack', 'मासिक पैक')}
                            </span>
                            <span className="text-[10px] px-1.5 py-0.5 rounded bg-purple-500/30 text-purple-300 font-mono">
                              {tr(language, '৩০ দিন', '30 Days', '30 दिन')}
                            </span>
                          </div>
                          <button
                            type="button"
                            disabled={paying || rzpLoading}
                            onClick={(e) =>
                              handleDirectTierPriceClick(e, 'monthly', pass.priceMonthly!, 30, tTitle, tFinal, tDiscount, tCoupon)
                            }
                            title={
                              canInstantPay
                                ? tr(language, 'টাকায় চাপ দিলেই সরাসরি Razorpay পেমেন্ট খুলবে', 'Tap price to pay directly via Razorpay', 'दाम पर टैप करें और सीधे भुगतान करें')
                                : undefined
                            }
                            className={`mt-0.5 inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg font-mono transition-all cursor-pointer disabled:opacity-60 ${
                              canInstantPay
                                ? 'bg-amber-500/20 hover:bg-amber-500 border border-amber-400/60 text-amber-200 hover:text-slate-950 active:scale-95'
                                : ''
                            }`}
                          >
                            {canInstantPay && <Zap className="w-3.5 h-3.5 text-amber-400 shrink-0" />}
                            {tFinal < pass.priceMonthly && (
                              <span className="text-xs line-through opacity-65">₹{pass.priceMonthly}</span>
                            )}
                            <span className="text-base font-black">₹{tFinal}</span>
                          </button>
                          <p className="text-[10px] text-slate-400 mt-1">
                            {canInstantPay
                              ? tr(language, 'দামে চাপ দিয়ে সরাসরি পে করুন', 'Tap price for instant Razorpay', 'दाम पर दबाकर तुरंत पे करें')
                              : tr(language, '৩০ দিনের অ্যাক্সেস', 'Valid for 30 Days', '30 दिनों की वैधता')}
                          </p>
                        </div>
                      );
                    })()}

                    {pass.priceYearly !== undefined && (() => {
                      const tEval = appliedCoupon ? evaluateCouponForStreamPass(coupons, appliedCoupon.code, pass.priceYearly, language) : null;
                      const tFinal = tEval && tEval.ok ? tEval.finalAmount : pass.priceYearly;
                      const tDiscount = tEval && tEval.ok ? tEval.discountAmount : 0;
                      const tCoupon = tEval && tEval.ok ? tEval.coupon : null;
                      const tTitle = tr(language, 'বার্ষিক প্যাক (365 Days Pack)', 'Yearly Pack (365 Days)', 'वार्षिक पैक (365 दिन)');
                      const canInstantPay = tFinal === 0 || config.ownerPaymentGateway === 'razorpay' || config.ownerPaymentGateway === 'both';
                      return (
                        <div
                          role="button"
                          tabIndex={0}
                          onClick={() => setSelectedTier('yearly')}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter' || e.key === ' ') {
                              e.preventDefault();
                              setSelectedTier('yearly');
                            }
                          }}
                          className={`relative p-3 rounded-xl border text-left cursor-pointer transition-all ${
                            selectedTier === 'yearly'
                              ? 'bg-purple-950/80 border-purple-500 ring-2 ring-purple-500/50 shadow-lg'
                              : 'bg-slate-900 border-slate-800 hover:border-slate-700 text-slate-300'
                          }`}
                        >
                          <span className="absolute -top-2 right-2 px-1.5 py-0.2 text-[9px] font-black uppercase rounded bg-emerald-500 text-white">
                            {tr(language, 'সেরা অফার', 'Best Value', 'सबसे बढ़िया')}
                          </span>
                          <div className="flex items-center justify-between gap-1 mb-1">
                            <span className="text-xs font-bold text-white">
                              {tr(language, 'বার্ষিক প্যাক', 'Yearly Pack', 'वार्षिक पैक')}
                            </span>
                            <span className="text-[10px] px-1.5 py-0.5 rounded bg-purple-500/30 text-purple-300 font-mono">
                              {tr(language, '৩৬৫ দিন', '365 Days', '365 दिन')}
                            </span>
                          </div>
                          <button
                            type="button"
                            disabled={paying || rzpLoading}
                            onClick={(e) =>
                              handleDirectTierPriceClick(e, 'yearly', pass.priceYearly!, 365, tTitle, tFinal, tDiscount, tCoupon)
                            }
                            title={
                              canInstantPay
                                ? tr(language, 'টাকায় চাপ দিলেই সরাসরি Razorpay পেমেন্ট খুলবে', 'Tap price to pay directly via Razorpay', 'दाम पर टैप करें और सीधे भुगतान करें')
                                : undefined
                            }
                            className={`mt-0.5 inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg font-mono transition-all cursor-pointer disabled:opacity-60 ${
                              canInstantPay
                                ? 'bg-emerald-500/20 hover:bg-emerald-500 border border-emerald-400/60 text-emerald-200 hover:text-slate-950 active:scale-95'
                                : ''
                            }`}
                          >
                            {canInstantPay && <Zap className="w-3.5 h-3.5 text-amber-400 shrink-0" />}
                            {tFinal < pass.priceYearly && (
                              <span className="text-xs line-through opacity-65">₹{pass.priceYearly}</span>
                            )}
                            <span className="text-base font-black">₹{tFinal}</span>
                          </button>
                          <p className="text-[10px] text-slate-400 mt-1">
                            {canInstantPay
                              ? tr(language, 'দামে চাপ দিয়ে সরাসরি পে করুন', 'Tap price for instant Razorpay', 'दाम पर दबाकर तुरंत पे करें')
                              : tr(language, '৩৬৫ দিনের অ্যাক্সেস', 'Valid for 365 Days', '365 दिनों की वैधता')}
                          </p>
                        </div>
                      );
                    })()}
                  </div>
                </div>
              )}

              {/* Price & Duration Summary Box */}
              <div className="p-4 rounded-2xl bg-slate-900 border border-slate-800 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-2">
                    <Lock className="w-4 h-4 text-amber-400 shrink-0" />
                    <div>
                      <p className="text-xs font-bold text-white">{tierTitle}</p>
                      <p className="text-[11px] text-slate-400">
                        {durationDays > 0
                          ? `${tr(language, 'মেয়াদ:', 'Valid for:', 'वैधता:')} ${durationDays} ${tr(language, 'দিন', 'Days', 'दिन')} · ${tr(
                              language,
                              'পেমেন্ট করলে কোড সাথে সাথে পেয়ে যাবেন',
                              'Instant password code delivery upon payment',
                              'भुगतान करते ही तुरंत कोड प्राप्त करें'
                            )}`
                          : pass.validityNote ||
                            tr(
                              language,
                              'পেমেন্ট করলে স্বয়ংক্রিয়ভাবে পাসওয়ার্ড কোড আপনার Active Plan-এ চলে যাবে',
                              'Pay once to receive your permanent unlock password automatically in Active Plan',
                              'भुगतान करते ही आपका पासवर्ड कोड Active Plan में आ जाएगा'
                            )}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-baseline gap-2 font-mono tabular-nums">
                    {activeCoupon && effectivePrice < basePrice && (
                      <span className="text-xs line-through text-slate-500">₹{basePrice}</span>
                    )}
                    <span className="text-xl font-black text-amber-300">₹{effectivePrice}</span>
                  </div>
                </div>

                {/* Coupon Code Box */}
                {isCouponsEnabled ? (
                  <div className="pt-2 border-t border-slate-800 space-y-2">
                    <p className="text-xs font-semibold text-slate-300 flex items-center gap-1.5">
                      <TicketPercent className="w-3.5 h-3.5 text-purple-400 shrink-0" />
                      <span>
                        {tr(
                          language,
                          'আপনার কাছে কি কোনো কুপন কোড আছে?',
                          'Have you any coupon code?',
                          'क्या आपके पास कोई कूपन कोड है?'
                        )}
                      </span>
                    </p>
                    {activeCoupon ? (
                      <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-emerald-950/60 border border-emerald-700 text-xs text-emerald-200">
                        <span className="font-mono font-bold">
                          {activeCoupon.code} · ₹{basePrice} → ₹{effectivePrice} (−₹{discountAmount})
                        </span>
                        <button
                          type="button"
                          onClick={() => {
                            setAppliedCoupon(null);
                            setCouponInput('');
                            setCouponError('');
                          }}
                          className="p-0.5 hover:text-red-400 cursor-pointer"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ) : (
                      <>
                        <div className="flex gap-2">
                          <input
                            type="text"
                            value={couponInput}
                            onChange={(e) => {
                              setCouponInput(e.target.value.toUpperCase());
                              setCouponError('');
                            }}
                            placeholder={tr(language, 'কুপন কোড লিখুন', 'Enter coupon code', 'कूपन कोड लिखें')}
                            className="min-w-0 flex-1 px-3 py-2 text-xs font-mono uppercase bg-slate-950 text-white border border-slate-700 rounded-lg"
                          />
                          <button
                            type="button"
                            onClick={handleApplyCoupon}
                            className="px-3.5 py-2 text-xs font-bold bg-purple-600 hover:bg-purple-500 text-white rounded-lg cursor-pointer shrink-0"
                          >
                            {tr(language, 'প্রয়োগ', 'Apply', 'लागू')}
                          </button>
                        </div>
                      </>
                    )}
                    {couponError && <p className="text-[11px] text-red-400">{couponError}</p>}
                  </div>
                ) : (
                  <div className="pt-2 border-t border-slate-800">
                    <p className="text-[11px] text-slate-400 italic">
                      {tr(
                        language,
                        'স্ট্রিমিং প্যাক কুপন সিস্টেম বর্তমানে বন্ধ রয়েছে।',
                        'Stream pass coupons are currently paused.',
                        'स्ट्रीमिंग कूपन सिस्टम वर्तमान में बंद है।'
                      )}
                    </p>
                  </div>
                )}
              </div>

              {payError && (
                <div className="p-3 rounded-xl bg-red-950/50 border border-red-800 text-xs text-red-200 font-semibold">
                  {payError}
                </div>
              )}

              {/* Free Unlock via ₹0 Pack or 100% Coupon */}
              {effectivePrice === 0 && (activeCoupon || basePrice === 0) ? (
                <button
                  type="button"
                  disabled={paying}
                  onClick={() =>
                    completePassPurchase(
                      'free',
                      activeCoupon ? `COUPON:${activeCoupon.code}` : 'FREE_PASS'
                    )
                  }
                  className="w-full py-3.5 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white text-sm font-extrabold flex items-center justify-center gap-2 cursor-pointer"
                >
                  <Sparkles className="w-4 h-4" />
                  <span>
                    {paying
                      ? tr(language, 'পাস চালু হচ্ছে...', 'Activating...', 'सक्रिय हो रहा है...')
                      : activeCoupon
                      ? tr(
                          language,
                          `কুপন (${activeCoupon.code}) দিয়ে ₹0-এ পাস আনলক করুন`,
                          `Unlock Pass Free via Coupon (${activeCoupon.code})`,
                          `कूपन (${activeCoupon.code}) से ₹0 में अनलॉक करें`
                        )
                      : tr(
                          language,
                          '₹0-এ ফ্রি পাস আনলক করুন',
                          'Activate ₹0 Pack Free',
                          '₹0 पैक मुफ्त सक्रिय करें'
                        )}
                  </span>
                </button>
              ) : (
                /* Payment Gateway Selector & Checkout */
                <div className="space-y-3">
                  {config.ownerPaymentGateway === 'both' && (
                    <div className="p-1 bg-slate-900 border border-slate-800 rounded-xl grid grid-cols-2 gap-1">
                      <button
                        type="button"
                        onClick={() => {
                          setPayMethod('razorpay');
                          setPayError('');
                        }}
                        className={`py-2 px-3 rounded-lg text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer ${
                          payMethod === 'razorpay' ? 'bg-blue-600 text-white' : 'text-slate-300 hover:text-white'
                        }`}
                      >
                        <CreditCard className="w-3.5 h-3.5 shrink-0" />
                        <span>Razorpay</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setPayMethod('upi_qr');
                          setPayError('');
                        }}
                        className={`py-2 px-3 rounded-lg text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer ${
                          payMethod === 'upi_qr' ? 'bg-blue-600 text-white' : 'text-slate-300 hover:text-white'
                        }`}
                      >
                        <Smartphone className="w-3.5 h-3.5 shrink-0" />
                        <span>{tr(language, 'যেকোনো UPI / QR', 'Any UPI / QR', 'कोई भी UPI / QR')}</span>
                      </button>
                    </div>
                  )}

                  {config.ownerPaymentGateway === 'razorpay' ||
                  (config.ownerPaymentGateway === 'both' && payMethod === 'razorpay') ? (
                    <div className="rounded-2xl border border-slate-800 bg-slate-900 p-4 space-y-3">
                      <div className="flex items-center justify-between">
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-bold uppercase bg-emerald-600 text-white">
                          <ShieldCheck className="w-3 h-3" />
                          Razorpay
                        </span>
                        <span className="text-lg font-black font-mono text-white">₹{effectivePrice}</span>
                      </div>
                      <button
                        type="button"
                        disabled={paying || rzpLoading}
                        onClick={() => void handleRazorpayPay()}
                        className="w-full py-3 px-4 rounded-xl bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-white text-sm font-bold flex items-center justify-center gap-2 cursor-pointer"
                      >
                        <CreditCard className="w-4 h-4 shrink-0" />
                        <span>
                          {rzpLoading || paying
                            ? tr(language, 'লোড হচ্ছে...', 'Processing...', 'प्रोसेसिंग...')
                            : tr(
                                language,
                                `Razorpay দিয়ে ₹${effectivePrice} পেমেন্ট করে পাস নিন`,
                                `Pay ₹${effectivePrice} via Razorpay & Get Code`,
                                `Razorpay से ₹${effectivePrice} भुगतान करें`
                              )}
                        </span>
                      </button>
                    </div>
                  ) : (
                    <div className="bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 rounded-2xl overflow-hidden">
                      <FlipkartPaymentGateway
                        upiId={config.ownerUpiId}
                        payeeName={config.ownerPayeeName || config.appName}
                        amount={effectivePrice}
                        note={`${pass.title} (${tierTitle})`}
                        qrImageUrl={config.ownerQrUrl}
                        phonePeNumber={config.ownerPhonePeNumber}
                        merchantCode={config.ownerMerchantCode}
                        merchantVerified
                        merchantDocumentType={config.ownerDocumentType}
                        merchantDocumentNumber={config.ownerDocumentNumber}
                        codEnabled={false}
                        showCodOption={false}
                        allowPayLater={false}
                        paymentMode="UPI"
                        upiRef={upiRef}
                        onUpiRefChange={(val) => {
                          setUpiRef(val);
                          if (payError) setPayError('');
                        }}
                        onSubmit={() => {
                          const utrCheck = validateUpiUtr(upiRef, language, usedUtrRefs);
                          if (!utrCheck.ok) {
                            setPayError(utrCheck.error || 'Invalid UTR');
                            return;
                          }
                          void completePassPurchase('upi_qr', utrCheck.normalized);
                        }}
                        submitting={paying}
                        errorMessage={payError}
                        language={language}
                        title={tr(language, 'স্ট্রিম পাস পেমেন্ট', 'Stream Pass Payment', 'स्ट्रीम पास भुगतान')}
                        subtitle={`${pass.title} · ${tierTitle}`}
                        submitLabel={tr(
                          language,
                          'পেমেন্ট সম্পূর্ণ করে পাসওয়ার্ড নিন',
                          'Submit UTR & Get Password Code',
                          'UTR सबमिट करें और कोड पाएं'
                        )}
                      />
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      <PaymentReceiptModal
        language={language}
        receipt={paymentReceipt}
        onClose={() => setPaymentReceipt(null)}
        onCopyCode={() => setCopiedCode(true)}
      />
    </div>
  );
};

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { t, tr } from '../i18n';
import { INDIAN_LANGUAGES } from '../locales/indianLanguages';
import { auth, isAdminEmail } from '../firebaseConfig';
import {
  DEFAULT_LIVE_RAZORPAY_KEY_ID,
  cancelOrderByCustomerFirestore,
  getStreamPassSecretFirestore,
  hasPasswordProviderLinked,
  purchaseStreamPassFirestore,
  redeemCouponFirestore,
  removeCartItemFirestore,
  requestReturnByCustomerFirestore,
  saveOrUpdateAccountPassword,
  sendGmailPasswordReset,
  submitOrderUpiPaymentFirestore,
  submitReviewFirestore,
  updateCartItemQtyFirestore,
  updateMyProfile,
} from '../services/firestoreDb';
import type {
  AppConfig,
  CartItem,
  Coupon,
  Language,
  Order,
  PaymentNotification,
  Review,
  SavedItem,
  Shop,
  StreamPass,
  StreamPassPlanDuration,
  StreamPassSecret,
  StreamPassSubscription,
  ThemeMode,
  UserProfile,
} from '../types';
import { MapLocationWidget } from './MapLocationWidget';
import { FlipkartOrderTracker, type SupportEmployeeSummary } from './FlipkartOrderTracker';
import { FlipkartPaymentGateway } from './FlipkartPaymentGateway';
import { StreamPassModal } from './StreamPassModal';
import { PaymentReceiptModal } from './PaymentReceiptModal';
import { createServerRazorpayOrder, openRazorpayCheckout } from '../utils/razorpayCheckout';
import { getValidityDisplayText, notifyPaymentEvent } from '../utils/paymentNotifications';
import {
  evaluateCouponForStreamPass,
  formatCouponValueLabel,
} from '../utils/couponUtils';
import { validateUpiUtr } from '../utils/utrValidator';
import { PolicyGuideContent, type PolicySectionId } from './PolicyGuideContent';
import {
  User,
  MapPin,
  ShoppingCart,
  Receipt,
  Globe,
  CheckCircle2,
  Clock,
  XCircle,
  Trash2,
  ArrowRight,
  Heart,
  ChevronDown,
  ChevronUp,
  Truck,
  Smartphone,
  ShieldCheck,
  CreditCard,
  Sun,
  Moon,
  Star,
  Lock,
  Mail,
  Eye,
  EyeOff,
  Tv,
  KeyRound,
  Copy,
  Check,
  Play,
  Unlock,
  Crown,
  TicketPercent,
  Sparkles,
  HelpCircle,
  Zap,
  Loader2,
  Crosshair,
} from 'lucide-react';
import {
  detectLocationAndAddress,
  GpsDetectError,
  type DetectedLocationResult,
} from '../utils/gpsLocation';
import { MyIssuesView } from './MyIssuesView';
import { IssueReportModal } from './IssueReportModal';

export type SettingsTab =
  | 'history'
  | 'active_plan'
  | 'profile'
  | 'issues'
  | 'policies'
  | 'address'
  | 'cart_saved'
  | 'language';

interface SettingsViewProps {
  initialTab?: SettingsTab;
  language: Language;
  onLanguageChange: (lang: Language) => void;
  theme: ThemeMode;
  onThemeChange: (theme: ThemeMode) => void;
  user: UserProfile;
  onUserUpdated: (user: UserProfile) => void;
  orders: Order[];
  cartItems: CartItem[];
  savedItems: SavedItem[];
  supportOfficers?: SupportEmployeeSummary[];
  reviews?: Review[];
  streamPasses?: StreamPass[];
  streamSubs?: StreamPassSubscription[];
  config?: AppConfig;
  coupons?: Coupon[];
  shops?: Shop[];
  paymentNotifications?: PaymentNotification[];
  onMarkNotificationRead?: (notifId: string) => void;
  onToggleSave: (itemType: 'product' | 'shop', itemId: string, shopId?: string) => void;
  onOpenShop: (shopId: string, productId?: string) => void;
}

const FALLBACK_IMG = '/src/assets/images/hero_velo_market_1795271862191.jpg';

export const SettingsView: React.FC<SettingsViewProps> = ({
  initialTab = 'history',
  language,
  onLanguageChange,
  theme,
  onThemeChange,
  user,
  onUserUpdated,
  orders,
  cartItems,
  savedItems,
  supportOfficers = [],
  reviews = [],
  streamPasses = [],
  streamSubs = [],
  config,
  coupons = [],
  shops = [],
  paymentNotifications = [],
  onMarkNotificationRead,
  onToggleSave,
  onOpenShop,
}) => {
  const [tab, setTab] = useState<SettingsTab>(initialTab);
  const [name, setName] = useState(user.name);
  const [mobile, setMobile] = useState(user.mobile);
  const [areaName, setAreaName] = useState(user.areaName);
  const [pinCode, setPinCode] = useState(user.pinCode);
  const [address, setAddress] = useState(user.address);
  const [coords, setCoords] = useState({ lat: user.lat, lng: user.lng });
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState('');
  const [utrInputs, setUtrInputs] = useState<Record<string, string>>({});
  const [submittingUtrId, setSubmittingUtrId] = useState<string>('');
  const [utrError, setUtrError] = useState<string>('');
  const [cardFeedback, setCardFeedback] = useState<
    Record<string, { error?: string; success?: string }>
  >({});
  const [expandedTracks, setExpandedTracks] = useState<Record<string, boolean>>({});
  const [expandedPayOrders, setExpandedPayOrders] = useState<Record<string, boolean>>({});
  const [pendingPayMethodByOrder, setPendingPayMethodByOrder] = useState<
    Record<string, 'razorpay' | 'upi_qr'>
  >({});
  const [rzpPayingOrderId, setRzpPayingOrderId] = useState<string>('');
  const [policySection, setPolicySection] = useState<PolicySectionId>('return');

  // Active Plan Stream Secrets, Coupons & Modal State
  const [secretsByPassId, setSecretsByPassId] = useState<Record<string, StreamPassSecret>>({});
  const [copiedPassCodeId, setCopiedPassCodeId] = useState<string>('');
  const [activeStreamModalPassId, setActiveStreamModalPassId] = useState<string | null>(null);
  const [planCouponInput, setPlanCouponInput] = useState<string>('');
  const [planAppliedCoupon, setPlanAppliedCoupon] = useState<Coupon | null>(null);
  const [planCouponError, setPlanCouponError] = useState<string>('');
  const [directPayingKey, setDirectPayingKey] = useState<string>('');
  const [directPayError, setDirectPayError] = useState<string>('');
  const [activeReceipt, setActiveReceipt] = useState<PaymentNotification | null>(null);
  const [reportModalOpen, setReportModalOpen] = useState(false);
  const [reportModalOrderId, setReportModalOrderId] = useState('');
  const [reportModalUtr, setReportModalUtr] = useState('');
  const [reportModalAmount, setReportModalAmount] = useState(0);
  const [reportModalTargetRole, setReportModalTargetRole] = useState<'app_owner' | 'shop_owner'>('app_owner');
  const [reportModalShopId, setReportModalShopId] = useState('');
  const [reportModalShopName, setReportModalShopName] = useState('');

  // Inline Rate & Review State for Delivered Orders
  const [openReviewOrderId, setOpenReviewOrderId] = useState<string>('');
  const [reviewRatings, setReviewRatings] = useState<Record<string, number>>({});
  const [reviewComments, setReviewComments] = useState<Record<string, string>>({});
  const [submittingReviewId, setSubmittingReviewId] = useState<string>('');

  // Mobile + Password Login & Gmail Reset Security State
  const [secPassword, setSecPassword] = useState('');
  const [secConfirm, setSecConfirm] = useState('');
  const [secShowPassword, setSecShowPassword] = useState(false);
  const [secSaving, setSecSaving] = useState(false);
  const [secResetSending, setSecResetSending] = useState(false);
  const [secNotice, setSecNotice] = useState('');
  const [secError, setSecError] = useState('');
  const [passwordLinked, setPasswordLinked] = useState(() => hasPasswordProviderLinked(auth.currentUser));
  const [addrGpsLoading, setAddrGpsLoading] = useState(false);
  const [addrGpsNotice, setAddrGpsNotice] = useState('');
  const [addrGpsError, setAddrGpsError] = useState('');

  const dirtyProfileRef = useRef(false);

  const applyDetectedDeliveryLocation = (loc: DetectedLocationResult) => {
    dirtyProfileRef.current = true;
    setCoords({ lat: loc.lat, lng: loc.lng });
    if (loc.pinCode && loc.pinCode.length === 6) setPinCode(loc.pinCode);
    if (loc.areaName) setAreaName(loc.areaName);
    if (loc.fullAddress) setAddress(loc.fullAddress);
    setAddrGpsError('');
    if (loc.pinCode || loc.areaName || loc.fullAddress) {
      setAddrGpsNotice(
        tr(
          language,
          `লোকেশন অটো-ডিটেক্ট হয়েছে!${loc.pinCode ? ` PIN: ${loc.pinCode}` : ''}${loc.areaName ? ` (${loc.areaName})` : ''} — সেভ করতে নিচে Save Changes দিন।`,
          `Location auto-filled!${loc.pinCode ? ` PIN: ${loc.pinCode}` : ''}${loc.areaName ? ` (${loc.areaName})` : ''} — Click Save Changes below.`,
          `लोकेशन ऑटो-फिल हो गई!${loc.pinCode ? ` PIN: ${loc.pinCode}` : ''}${loc.areaName ? ` (${loc.areaName})` : ''} — सेव करने के लिए नीचे क्लिक करें।`
        )
      );
    }
  };

  const handleAutoDetectDeliveryAddress = async () => {
    if (addrGpsLoading) return;
    setAddrGpsLoading(true);
    setAddrGpsError('');
    setAddrGpsNotice('');
    try {
      const detected = await detectLocationAndAddress();
      applyDetectedDeliveryLocation(detected);
    } catch (err: any) {
      setAddrGpsError(
        err instanceof GpsDetectError && err.code === 'PERMISSION_DENIED'
          ? tr(
              language,
              'GPS পারমিশন ব্লক করা আছে। ব্রাউজারে লোকেশন Allow করে আবার চেষ্টা করুন।',
              'Location permission denied. Allow location access in browser and try again.',
              'लोकेशन अनुमति अस्वीकृत हुई। ब्राउज़र में लोकेशन Allow करके पुनः प्रयास करें।'
            )
          : tr(
              language,
              'GPS দিয়ে লোকেশন পাওয়া যায়নি। ডিভাইসের Location অন করুন বা নিচে হাতে লিখুন।',
              'Could not auto-detect location. Turn on GPS or fill in manually.',
              'GPS से लोकेशन नहीं मिल सकी। कृपया लोकेशन ऑन करें या मैन्युअल भरें।'
            )
      );
    } finally {
      setAddrGpsLoading(false);
    }
  };

  const isAppOwner = useMemo(() => {
    return Boolean(
      user.role === 'app_owner' ||
      isAdminEmail(user.email) ||
      isAdminEmail(auth.currentUser?.email)
    );
  }, [user.role, user.email]);

  useEffect(() => {
    if (isAppOwner && initialTab === 'active_plan') {
      setTab('history');
    } else {
      setTab(initialTab);
    }
  }, [initialTab, isAppOwner]);

  useEffect(() => {
    if (dirtyProfileRef.current) return;
    setName(user.name);
    setMobile(user.mobile);
    setAreaName(user.areaName);
    setPinCode(user.pinCode);
    setAddress(user.address);
    setCoords({ lat: user.lat, lng: user.lng });
    setPasswordLinked(hasPasswordProviderLinked(auth.currentUser));
  }, [user]);

  const activePaidSubs = useMemo(
    () => streamSubs.filter((s) => (s.status === 'active' || s.status === 'pending') && s.passPaid),
    [streamSubs]
  );
  const singleStreamPasses = useMemo(
    () =>
      streamPasses.filter(
        (p) => !p.isAllAccess && p.packType !== 'all_access' && p.id !== 'all_access' && p.isActive
      ),
    [streamPasses]
  );
  const paidStreamPasses = useMemo(() => {
    return streamPasses
      .filter(
        (p) =>
          p.isActive &&
          !(
            p.passPrice === 0 &&
            p.price7Days === undefined &&
            p.priceMonthly === undefined &&
            p.priceYearly === undefined &&
            !p.isAllAccess &&
            p.packType !== 'all_access'
          )
      )
      .sort((a, b) => Number(Boolean(b.isAllAccess || b.packType === 'all_access')) - Number(Boolean(a.isAllAccess || a.packType === 'all_access')));
  }, [streamPasses]);
  const isStreamCouponsEnabled =
    config?.couponsEnabled !== false && config?.streamCouponsEnabled !== false;
  const maxStreamPassTierPrice = useMemo(() => {
    let maxPrice = 0;
    for (const p of paidStreamPasses) {
      maxPrice = Math.max(
        maxPrice,
        p.priceYearly ?? 0,
        p.priceMonthly ?? 0,
        p.price7Days ?? 0,
        p.passPrice ?? 0
      );
    }
    return Math.max(maxPrice, 100);
  }, [paidStreamPasses]);
  const freeLivePasses = useMemo(
    () =>
      streamPasses.filter(
        (p) =>
          p.isActive &&
          p.passPrice === 0 &&
          p.price7Days === undefined &&
          p.priceMonthly === undefined &&
          p.priceYearly === undefined &&
          !p.isAllAccess &&
          p.packType !== 'all_access'
      ),
    [streamPasses]
  );
  const streamPassMap = useMemo(
    () => new Map(streamPasses.map((p) => [p.id, p])),
    [streamPasses]
  );
  const streamSubByPassId = useMemo(
    () => new Map(streamSubs.map((s) => [s.passId, s])),
    [streamSubs]
  );
  const modalStreamPass = useMemo(
    () => (activeStreamModalPassId ? streamPassMap.get(activeStreamModalPassId) || null : null),
    [activeStreamModalPassId, streamPassMap]
  );

  useEffect(() => {
    const activeOnly = activePaidSubs.filter((s) => s.status === 'active');
    if (activeOnly.length === 0) return;
    let cancelled = false;
    Promise.all(
      activeOnly.map(async (sub) => {
        if (secretsByPassId[sub.passId]) return null;
        const sec = await getStreamPassSecretFirestore(sub.passId);
        return sec ? ([sub.passId, sec] as const) : null;
      })
    ).then((entries) => {
      if (cancelled) return;
      const updates: Record<string, StreamPassSecret> = {};
      for (const e of entries) {
        if (e) updates[e[0]] = e[1];
      }
      if (Object.keys(updates).length > 0) {
        setSecretsByPassId((prev) => ({ ...prev, ...updates }));
      }
    });
    return () => {
      cancelled = true;
    };
  }, [activePaidSubs, secretsByPassId]);

  const ordersMap = useMemo(() => new Map(orders.map((o) => [o.id, o])), [orders]);

  const reviewsByOrderId = useMemo(() => {
    const map = new Map<string, Review>();
    for (const r of reviews) {
      if (r.userId === user.id && r.orderId) {
        map.set(r.orderId, r);
      }
    }
    return map;
  }, [reviews, user.id]);

  // Group cart items by shop for clean multi-shop checkout
  const cartGroups = useMemo(() => {
    const map = new Map<
      string,
      { shopId: string; shopName: string; items: CartItem[]; subtotal: number }
    >();
    for (const item of cartItems) {
      const existing = map.get(item.shopId);
      if (existing) {
        existing.items.push(item);
        existing.subtotal += item.price * item.quantity;
      } else {
        map.set(item.shopId, {
          shopId: item.shopId,
          shopName: item.shopName,
          items: [item],
          subtotal: item.price * item.quantity,
        });
      }
    }
    return Array.from(map.values());
  }, [cartItems]);

  const handleCancelOrder = async (orderId: string, reason: string) => {
    const order = ordersMap.get(orderId);
    if (!order) return;
    await cancelOrderByCustomerFirestore(order, reason);
    const isUpiPaid =
      order.paymentMode === 'UPI' &&
      (order.paymentStatus === 'Paid' || order.paymentStatus === 'Checking');

    const cancelMsg = isUpiPaid
      ? tr(
          language,
          `অর্ডার ${orderId} ক্যানসেল হয়েছে। দোকানদারকে ৩ দিনের মধ্যে UPI টাকা ফেরত দিতে হবে।`,
          `Order ${orderId} cancelled. Shop Owner must refund your UPI payment within 3 days.`,
          `ऑर्डर ${orderId} कैंसल हो गया है। दुकानदार को 3 दिनों के भीतर UPI रिफंड करना होगा।`
        )
      : tr(
          language,
          `অর্ডার ${orderId} ক্যানসেল হয়েছে।`,
          `Order ${orderId} cancelled.`,
          `ऑर्डर ${orderId} कैंसल हो गया है।`
        );
    setNotice(cancelMsg);

    const custEmail = order.customerEmail || user.email || auth.currentUser?.email;
    if (custEmail) {
      void notifyPaymentEvent({
        language,
        recipientUid: user.id,
        recipientEmail: custEmail,
        recipientName: order.customerName || user.name,
        category: 'customer_order',
        itemTitle: `${order.shopName} (${order.items.length} ${tr(language, 'টি পণ্য', 'items', 'आइटम')})`,
        orderId: order.id,
        shopName: order.shopName,
        orderItems: order.items.map((i) => ({ name: i.name, quantity: i.quantity, price: i.price })),
        subtotal: order.subtotal,
        deliveryFee: order.deliveryFee,
        deliveryType: order.deliveryType,
        deliveryAddress: order.customerAddress,
        originalAmount: order.subtotal + order.deliveryFee,
        discountAmount: order.discountAmount || 0,
        couponCode: order.couponCode,
        amountPaid: order.totalAmount,
        paymentMethod:
          order.paymentMode === 'COD'
            ? 'Cash on Delivery (COD)'
            : order.paymentRef?.startsWith('pay_')
              ? 'Razorpay'
              : 'UPI / QR',
        paymentRef: order.paymentRef || order.id,
        paymentStatus: 'rejected',
        customStatusBadge: tr(language, 'অর্ডার বাতিল', 'Order Cancelled', 'ऑर्डर रद्द'),
        statusMessage: cancelMsg,
        refundAmount: isUpiPaid ? order.totalAmount : undefined,
      }).catch(() => {});
    }
  };

  const handleReturnOrder = async (orderId: string, reason: string, note: string) => {
    const order = ordersMap.get(orderId);
    if (!order) return;
    await requestReturnByCustomerFirestore(order, reason, note);
    setNotice(
      tr(
        language,
        `অর্ডার ${orderId}-এর রিটার্ন রিকোয়েস্ট পাঠানো হয়েছে।`,
        `Return request submitted for order ${orderId}.`,
        `ऑर्डर ${orderId} के लिए रिटर्न रिक्वेस्ट भेज दी गई है।`
      )
    );
  };

  const isTrackerOpen = (ord: Order, index: number) => {
    if (expandedTracks[ord.id] !== undefined) return expandedTracks[ord.id];
    return index === 0 || (ord.orderStatus !== 'Delivered' && ord.orderStatus !== 'Cancelled');
  };

  const toggleTracker = (ordId: string, currentOpen: boolean) => {
    setExpandedTracks((prev) => ({ ...prev, [ordId]: !currentOpen }));
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setNotice('');
    setUtrError('');
    try {
      const cleanMobile = mobile.replace(/\D/g, '').slice(-10);
      if (cleanMobile.length !== 10) {
        throw new Error(
          tr(
            language,
            'সঠিক ১০ সংখ্যার মোবাইল নম্বর লিখুন।',
            'Please enter a valid 10-digit mobile number.',
            'कृपया सही 10 अंकों का मोबाइल नंबर दर्ज करें।'
          )
        );
      }
      const cleanPin = pinCode.replace(/\D/g, '').slice(0, 6);
      if (cleanPin.length !== 6) {
        throw new Error(
          tr(
            language,
            'সঠিক ৬ সংখ্যার PIN কোড লিখুন।',
            'Please enter a valid 6-digit PIN code.',
            'कृपया सही 6 अंकों का PIN कोड दर्ज करें।'
          )
        );
      }
      const updated = await updateMyProfile(user.id, {
        name: name.trim(),
        mobile: cleanMobile,
        areaName: areaName.trim() || `PIN ${cleanPin}`,
        pinCode: cleanPin,
        address: address.trim(),
        lat: coords.lat,
        lng: coords.lng,
        language,
      });
      dirtyProfileRef.current = false;
      onUserUpdated(updated);
      setNotice(tr(language, 'সফলভাবে সেভ হয়েছে!', 'Saved permanently!', 'सफलतापूर्वक सेव हो गया!'));
    } catch (err: any) {
      setUtrError(err?.message || 'Failed to save profile');
    } finally {
      setSaving(false);
    }
  };

  const handleSubmitPendingUpiUtr = async (orderId: string) => {
    const ord = ordersMap.get(orderId);
    if (!ord) return;
    const utrCheck = validateUpiUtr(utrInputs[orderId] || '', language);
    if (!utrCheck.ok) {
      const err = utrCheck.error || 'Invalid UTR';
      setUtrError(err);
      setCardFeedback((prev) => ({ ...prev, [orderId]: { error: err } }));
      return;
    }
    const ref = utrCheck.normalized;
    setUtrError('');
    setCardFeedback((prev) => ({ ...prev, [orderId]: {} }));
    setSubmittingUtrId(orderId);
    try {
      await submitOrderUpiPaymentFirestore(ord, ref, 'Checking');
      setUtrInputs((prev) => ({ ...prev, [orderId]: '' }));
      const origAmt = (ord.subtotalBeforeDiscount || 0) > 0
        ? (ord.subtotalBeforeDiscount || 0) + (ord.deliveryFee || 0)
        : (ord.subtotal || 0) + (ord.deliveryFee || 0);
      void notifyPaymentEvent({
        language,
        recipientUid: user.id,
        recipientEmail: ord.customerEmail || user.email || auth.currentUser?.email || undefined,
        recipientName: ord.customerName || user.name,
        category: 'customer_order',
        itemTitle: `${ord.shopName} (${ord.items.length} ${tr(language, 'টি পণ্য', 'items', 'आइटम')})`,
        orderId: ord.id,
        shopName: ord.shopName,
        orderItems: ord.items.map((i) => ({ name: i.name, quantity: i.quantity, price: i.price })),
        subtotal: ord.subtotal,
        deliveryFee: ord.deliveryFee,
        deliveryType: ord.deliveryType,
        deliveryAddress: ord.customerAddress,
        originalAmount: origAmt,
        discountAmount: ord.discountAmount || 0,
        couponCode: ord.couponCode,
        amountPaid: ord.totalAmount,
        paymentMethod: 'UPI / QR',
        paymentRef: ref,
        paymentStatus: 'checking',
        approvalPendingFrom: 'shop_owner',
      }).then((rec) => setActiveReceipt(rec));
      const successMsg = tr(
        language,
        'UTR জমা হয়েছে! System Checking by Shop Owner — Shop Owner যাচাই করে অর্ডার কনফার্ম করবেন।',
        'UTR submitted! System Checking by Shop Owner — Pending verification.',
        'UTR सबमिट हो गया! System Checking by Shop Owner — जांच के बाद कन्फर्म होगा।'
      );
      setNotice(successMsg);
      setCardFeedback((prev) => ({ ...prev, [orderId]: { success: successMsg } }));
    } catch (err: any) {
      const errMsg =
        err.message ||
        tr(language, 'UTR জমা করা যায়নি', 'Failed to submit UTR', 'UTR सबमिट करने में विफल');
      setUtrError(errMsg);
      setCardFeedback((prev) => ({ ...prev, [orderId]: { error: errMsg } }));
    } finally {
      setSubmittingUtrId('');
    }
  };

  const handlePayPendingOrderRazorpay = async (ord: Order) => {
    const shopRzpKey = (ord.shopRazorpayKeyId || '').trim();
    if (!/^rzp_(test|live)_[A-Za-z0-9]+$/.test(shopRzpKey)) return;
    setUtrError('');
    setCardFeedback((prev) => ({ ...prev, [ord.id]: {} }));
    setRzpPayingOrderId(ord.id);
    try {
      const serverOrder = await createServerRazorpayOrder({
        scope: 'shop',
        shopId: ord.shopId,
        keyId: shopRzpKey,
        amountRupees: ord.totalAmount,
        receipt: ord.id,
      });
      await openRazorpayCheckout({
        keyId: serverOrder.keyId || shopRzpKey,
        amountRupees: ord.totalAmount,
        orderId: serverOrder.orderId,
        scope: 'shop',
        shopId: ord.shopId,
        description: `Order ${ord.id} at ${ord.shopName}`,
        prefillName: ord.customerName || user.name,
        prefillEmail: ord.customerEmail || user.email || auth.currentUser?.email || undefined,
        prefillContact: ord.customerMobile || user.mobile,
        notes: {
          purpose: 'pending_order_payment',
          order_id: ord.id,
          shop_id: ord.shopId,
        },
        onSuccess: async (response) => {
          try {
            const finalPayStatus = serverOrder.signatureMode === 'verified' ? 'Paid' : 'Checking';
            await submitOrderUpiPaymentFirestore(
              ord,
              response.razorpay_payment_id,
              finalPayStatus
            );
            const origAmt = (ord.subtotalBeforeDiscount || 0) > 0
              ? (ord.subtotalBeforeDiscount || 0) + (ord.deliveryFee || 0)
              : (ord.subtotal || 0) + (ord.deliveryFee || 0);
            void notifyPaymentEvent({
              language,
              recipientUid: user.id,
              recipientEmail: ord.customerEmail || user.email || auth.currentUser?.email || undefined,
              recipientName: ord.customerName || user.name,
              category: 'customer_order',
              itemTitle: `${ord.shopName} (${ord.items.length} ${tr(language, 'টি পণ্য', 'items', 'आइटम')})`,
              orderId: ord.id,
              shopName: ord.shopName,
              orderItems: ord.items.map((i) => ({ name: i.name, quantity: i.quantity, price: i.price })),
              subtotal: ord.subtotal,
              deliveryFee: ord.deliveryFee,
              deliveryType: ord.deliveryType,
              deliveryAddress: ord.customerAddress,
              originalAmount: origAmt,
              discountAmount: ord.discountAmount || 0,
              couponCode: ord.couponCode,
              amountPaid: ord.totalAmount,
              paymentMethod: shopRzpKey.startsWith('rzp_test_') ? 'Razorpay (Test)' : 'Razorpay',
              paymentRef: response.razorpay_payment_id,
              paymentStatus: finalPayStatus === 'Paid' ? 'paid' : 'checking',
              approvalPendingFrom: finalPayStatus === 'Paid' ? 'none' : 'shop_owner',
            }).then((rec) => setActiveReceipt(rec));
            const successMsg = tr(
              language,
              `Razorpay পেমেন্ট (${response.razorpay_payment_id}) সফল হয়েছে!`,
              `Razorpay payment (${response.razorpay_payment_id}) completed!`,
              `Razorpay भुगतान (${response.razorpay_payment_id}) सफल हुआ!`
            );
            setNotice(successMsg);
            setCardFeedback((prev) => ({ ...prev, [ord.id]: { success: successMsg } }));
          } catch (err: any) {
            const errMsg =
              err?.message ||
              tr(
                language,
                'Razorpay পেমেন্ট রেকর্ড করা যায়নি',
                'Failed to record Razorpay payment',
                'Razorpay भुगतान रिकॉर्ड नहीं हो सका'
              );
            setUtrError(errMsg);
            setCardFeedback((prev) => ({ ...prev, [ord.id]: { error: errMsg } }));
          } finally {
            setRzpPayingOrderId('');
          }
        },
        onDismiss: () => {
          setRzpPayingOrderId('');
        },
        onFailure: (msg) => {
          setRzpPayingOrderId('');
          setUtrError(msg);
          setCardFeedback((prev) => ({ ...prev, [ord.id]: { error: msg } }));
        },
      });
    } catch (err: any) {
      setRzpPayingOrderId('');
      const errMsg =
        err?.message ||
        tr(
          language,
          'Razorpay চেকআউট খোলা যায়নি।',
          'Unable to open Razorpay Checkout.',
          'Razorpay चेकआउट नहीं खुल सका।'
        );
      setUtrError(errMsg);
      setCardFeedback((prev) => ({ ...prev, [ord.id]: { error: errMsg } }));
    }
  };

  const handleSubmitOrderReview = async (ord: Order) => {
    const rating = reviewRatings[ord.id] ?? 5;
    const comment = (reviewComments[ord.id] ?? '').trim();
    if (!comment) {
      setUtrError(
        tr(
          language,
          'অনুগ্রহ করে আপনার মতামত বা রিভিউ লিখুন।',
          'Please write a short review comment before submitting.',
          'कृपया सबमिट करने से पहले अपनी समीक्षा लिखें।'
        )
      );
      return;
    }
    setUtrError('');
    setSubmittingReviewId(ord.id);
    try {
      await submitReviewFirestore({
        user,
        order: ord,
        productId: ord.items[0]?.productId,
        rating,
        comment,
      });
      setOpenReviewOrderId('');
      setNotice(
        tr(
          language,
          'ধন্যবাদ! আপনার ভেরিফায়েড রিভিউ স্থায়ীভাবে সেভ হয়েছে।',
          'Thank you! Your verified review has been saved.',
          'धन्यवाद! आपकी सत्यापित समीक्षा सेव हो गई है।'
        )
      );
    } catch (err: any) {
      setUtrError(err?.message || 'Failed to submit review');
    } finally {
      setSubmittingReviewId('');
    }
  };

  const menuItems: Array<{ id: SettingsTab; label: string; icon: React.ComponentType<any> }> = [
    { id: 'history', label: t(language, 'paymentHistory'), icon: Receipt },
    ...(!isAppOwner
      ? [
          {
            id: 'active_plan' as SettingsTab,
            label: tr(
              language,
              'অ্যাক্টিভ প্ল্যান ও স্ট্রিম কোড (Active Plan)',
              'Active Plan & Stream Codes',
              'एक्टिव प्लान व स्ट्रीम कोड'
            ),
            icon: Tv,
          },
        ]
      : []),
    { id: 'cart_saved', label: t(language, 'cartAndSaved'), icon: ShoppingCart },
    { id: 'profile', label: t(language, 'profileInfo'), icon: User },
    ...(!isAppOwner
      ? [
          {
            id: 'issues' as SettingsTab,
            label: tr(
              language,
              'অভিযোগ ও সহায়তা (Support & Issues)',
              'Support & Issues',
              'सहायता व शिकायतें'
            ),
            icon: HelpCircle,
          },
        ]
      : []),
    {
      id: 'policies',
      label: tr(
        language,
        'নীতিমালা ও যোগাযোগ (Policies)',
        'Policies & About Us',
        'नियम और संपर्क (Policies)'
      ),
      icon: ShieldCheck,
    },
    { id: 'address', label: t(language, 'addressLocation'), icon: MapPin },
    {
      id: 'language',
      label: tr(
        language,
        'ভাষা ও ডে/নাইট মোড',
        'Language & Day/Night',
        'भाषा और डे/नाइट मोड'
      ),
      icon: Globe,
    },
  ];

  const renderOrderCard = (ord: Order, index: number) => {
    const trackerOpen = isTrackerOpen(ord, index);
    const isConfirmedByShopOwner =
      ord.orderStatus === 'Confirmed' ||
      ord.orderStatus === 'Packed' ||
      ord.orderStatus === 'Shipped' ||
      ord.orderStatus === 'Out for Delivery' ||
      ord.orderStatus === 'Delivered';
    const ordRzpKey = (ord.shopRazorpayKeyId || '').trim();
    const ordGwMode = ord.shopPaymentGatewayMode || 'upi_qr';
    const canOrdRzp =
      /^rzp_(test|live)_[A-Za-z0-9]+$/.test(ordRzpKey) &&
      (ordGwMode === 'razorpay' || ordGwMode === 'both');
    const canOrdUpi = ordGwMode === 'upi_qr' || ordGwMode === 'both' || !canOrdRzp;
    const activeOrdPayMethod =
      pendingPayMethodByOrder[ord.id] || (canOrdRzp ? 'razorpay' : 'upi_qr');
    const existingReview = reviewsByOrderId.get(ord.id);
    const isReviewOpen = openReviewOrderId === ord.id;
    const currentRating = reviewRatings[ord.id] ?? existingReview?.rating ?? 5;
    const currentComment = reviewComments[ord.id] ?? existingReview?.comment ?? '';

    return (
      <div
        key={ord.id}
        className="border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-3 bg-white dark:bg-slate-900"
      >
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="min-w-0 flex-1 space-y-1">
            <p className="text-xs font-mono text-slate-500 dark:text-slate-400 break-words">
              {ord.id} · {new Date(ord.createdAt).toLocaleString()}
            </p>
            <h3 className="text-base font-bold text-slate-900 dark:text-slate-100 break-words">
              {ord.shopName}
            </h3>
            <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
              {ord.orderStatus === 'Cancelled' ? (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-bold rounded-md bg-red-50 dark:bg-red-950/50 text-red-700 dark:text-red-300 border border-red-200 dark:border-red-800">
                  <XCircle className="w-3 h-3 shrink-0" />
                  {tr(language, 'অর্ডার বাতিল (Cancelled)', 'Order Cancelled', 'ऑर्डर कैंसल')}
                </span>
              ) : isConfirmedByShopOwner ? (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-bold rounded-md bg-emerald-50 dark:bg-emerald-950/50 text-emerald-800 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800">
                  <CheckCircle2 className="w-3 h-3 shrink-0" />
                  {tr(
                    language,
                    `Shop Owner কনফার্ম করেছেন (${ord.orderStatus})`,
                    `Shop Owner Confirmed (${ord.orderStatus})`,
                    `दुकानदार ने कन्फर्म किया (${ord.orderStatus})`
                  )}
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-bold rounded-md bg-amber-50 dark:bg-amber-950/50 text-amber-800 dark:text-amber-300 border border-amber-200 dark:border-amber-800">
                  <Clock className="w-3 h-3 shrink-0" />
                  {ord.paymentMode === 'UPI' && ord.paymentStatus === 'Checking'
                    ? tr(
                        language,
                        'System Checking by Shop Owner — কনফার্মেশনের অপেক্ষায়',
                        'System Checking by Shop Owner — Pending Confirmation',
                        'System Checking by Shop Owner — कन्फर्मेशन प्रतीक्षित'
                      )
                    : tr(
                        language,
                        'অর্ডার হয়েছে — Shop Owner কনফার্মেশনের অপেক্ষায়',
                        'Placed — Pending Shop Owner Confirmation',
                        'ऑर्डर हुआ — दुकानदार की पुष्टि प्रतीक्षित'
                      )}
                </span>
              )}
              {ord.couponCode && (
                <span className="px-2 py-0.5 text-[11px] font-mono font-bold rounded-md bg-indigo-50 dark:bg-indigo-950/50 text-indigo-800 dark:text-indigo-200 border border-indigo-200 dark:border-indigo-800">
                  {tr(language, 'কুপন কোড ব্যবহৃত:', 'Coupon Applied:', 'कूपन लागू:')} {ord.couponCode}
                  {ord.discountAmount && ord.discountAmount > 0 ? ` (−₹${ord.discountAmount})` : ''}
                </span>
              )}
            </div>
          </div>

          <div className="text-left sm:text-right shrink-0">
            <p className="text-base font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100">
              ₹{ord.totalAmount}
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {ord.paymentMode} · {ord.orderStatus}
            </p>
          </div>
        </div>

        {/* Payment Status & UTR Details */}
        <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100 dark:border-slate-800 text-xs">
          <div className="flex flex-wrap items-center gap-2 min-w-0">
            {ord.paymentStatus === 'Paid' ? (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 font-bold border border-emerald-200 dark:border-emerald-800">
                <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                {t(language, 'paid')}
              </span>
            ) : ord.paymentStatus === 'Checking' ? (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-blue-50 dark:bg-blue-950/50 text-blue-800 dark:text-blue-300 font-bold border border-blue-200 dark:border-blue-800">
                <Clock className="w-3.5 h-3.5 shrink-0" />
                {t(language, 'checking')}
              </span>
            ) : ord.paymentStatus === 'Failed' ? (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-red-50 dark:bg-red-950/50 text-red-600 dark:text-red-300 font-bold border border-red-200 dark:border-red-800">
                <XCircle className="w-3.5 h-3.5 shrink-0" />
                {t(language, 'failed')}
              </span>
            ) : (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-amber-50 dark:bg-amber-950/50 text-amber-800 dark:text-amber-300 font-bold border border-amber-200 dark:border-amber-800">
                <Clock className="w-3.5 h-3.5 shrink-0" />
                {t(language, 'pending')}
              </span>
            )}
            {ord.paymentRef && (
              <span className="font-mono text-slate-700 dark:text-slate-300 bg-slate-100 dark:bg-slate-800 px-2 py-0.5 rounded break-all">
                {ord.paymentRef.startsWith('pay_')
                  ? tr(language, 'পেমেন্ট ID', 'Payment ID', 'पेमेंट ID')
                  : 'UTR'}
                : {ord.paymentRef}
              </span>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {ord.orderStatus === 'Delivered' && (
              <button
                type="button"
                onClick={() => setOpenReviewOrderId(isReviewOpen ? '' : ord.id)}
                className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold text-amber-800 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/50 hover:bg-amber-100 dark:hover:bg-amber-900/60 border border-amber-200 dark:border-amber-800 rounded-lg cursor-pointer"
              >
                <Star className="w-3.5 h-3.5 fill-current shrink-0" />
                <span>
                  {existingReview
                    ? tr(
                        language,
                        `আপনার রিভিউ (${existingReview.rating}★)`,
                        `Your Review (${existingReview.rating}★)`,
                        `आपकी समीक्षा (${existingReview.rating}★)`
                      )
                    : tr(language, 'রেটিং ও রিভিউ দিন', 'Rate & Review', 'रेटिंग और समीक्षा दें')}
                </span>
              </button>
            )}

            <button
              type="button"
              onClick={() => {
                setReportModalOrderId(ord.id);
                setReportModalUtr(ord.paymentRef || '');
                setReportModalAmount(ord.totalAmount);
                setReportModalTargetRole(ord.shopId ? 'shop_owner' : 'app_owner');
                setReportModalShopId(ord.shopId || '');
                setReportModalShopName(ord.shopName || '');
                setReportModalOpen(true);
              }}
              title={tr(language, 'পেমেন্ট বা অর্ডারে সমস্যা? অভিযোগ জানান', 'Issue with payment or order? Report to Shop / App Owner', 'ऑर्डर या पेमेंट में समस्या? शिकायत दर्ज करें')}
              className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold text-slate-700 dark:text-slate-300 bg-slate-100 hover:bg-red-50 dark:bg-slate-800 dark:hover:bg-red-950/40 hover:text-red-700 dark:hover:text-red-400 border border-slate-200 dark:border-slate-700 rounded-lg shrink-0 cursor-pointer transition-colors"
            >
              <HelpCircle className="w-3.5 h-3.5 shrink-0" />
              <span>{tr(language, 'অভিযোগ', 'Report Issue', 'शिकायत')}</span>
            </button>

            <button
              type="button"
              onClick={() => toggleTracker(ord.id, trackerOpen)}
              className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold text-blue-700 dark:text-blue-300 bg-blue-50 dark:bg-blue-950/60 hover:bg-blue-100 dark:hover:bg-blue-900/60 border border-blue-200 dark:border-blue-800 rounded-lg shrink-0 cursor-pointer"
            >
              <Truck className="w-3.5 h-3.5 shrink-0" />
              <span>{tr(language, 'ট্র্যাক অর্ডার', 'Track Order', 'ऑर्डर ट्रैक करें')}</span>
              {trackerOpen ? (
                <ChevronUp className="w-3.5 h-3.5" />
              ) : (
                <ChevronDown className="w-3.5 h-3.5" />
              )}
            </button>
          </div>
        </div>

        {/* Verified Rate & Review Composer / Display */}
        {ord.orderStatus === 'Delivered' && (existingReview || isReviewOpen) && (
          <div className="p-3 rounded-xl bg-amber-50/70 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 space-y-2.5 text-xs">
            {existingReview && !isReviewOpen ? (
              <div className="flex items-start justify-between gap-2">
                <div className="space-y-1">
                  <div className="flex items-center gap-1 text-amber-600 dark:text-amber-400 font-bold">
                    {Array.from({ length: existingReview.rating }).map((_, idx) => (
                      <Star key={idx} className="w-3.5 h-3.5 fill-current" />
                    ))}
                    <span className="ml-1 text-slate-900 dark:text-slate-100">
                      {existingReview.rating}/5 ·{' '}
                      {tr(language, 'ভেরিফায়েড ক্রেতা', 'Verified Buyer', 'सत्यापित खरीदार')}
                    </span>
                  </div>
                  <p className="text-slate-700 dark:text-slate-300">{existingReview.comment}</p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setReviewRatings((p) => ({ ...p, [ord.id]: existingReview.rating }));
                    setReviewComments((p) => ({ ...p, [ord.id]: existingReview.comment }));
                    setOpenReviewOrderId(ord.id);
                  }}
                  className="text-[11px] font-semibold text-blue-700 dark:text-blue-400 hover:underline shrink-0 cursor-pointer"
                >
                  {tr(language, 'এডিট', 'Edit', 'संपादित करें')}
                </button>
              </div>
            ) : (
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-bold text-slate-900 dark:text-slate-100">
                    {tr(language, 'স্টার রেটিং বেছে নিন:', 'Select Star Rating:', 'स्टार रेटिंग चुनें:')}
                  </span>
                  <div className="flex items-center gap-1">
                    {[1, 2, 3, 4, 5].map((starVal) => (
                      <button
                        key={starVal}
                        type="button"
                        onClick={() => setReviewRatings((p) => ({ ...p, [ord.id]: starVal }))}
                        className="p-1 cursor-pointer"
                        aria-label={`${starVal} stars`}
                      >
                        <Star
                          className={`w-4 h-4 ${
                            starVal <= currentRating
                              ? 'text-amber-500 fill-amber-500'
                              : 'text-slate-300 dark:text-slate-600'
                          }`}
                        />
                      </button>
                    ))}
                  </div>
                </div>
                <textarea
                  rows={2}
                  value={currentComment}
                  onChange={(e) => setReviewComments((p) => ({ ...p, [ord.id]: e.target.value }))}
                  placeholder={tr(
                    language,
                    'প্রোডাক্টের মান ও ডেলিভারি সম্পর্কে আপনার অভিজ্ঞতা লিখুন...',
                    'Share your experience with product quality & delivery...',
                    'उत्पाद की गुणवत्ता और डिलीवरी के बारे में अपना अनुभव लिखें...'
                  )}
                  className="w-full px-3 py-2 text-xs border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100"
                />
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={submittingReviewId === ord.id}
                    onClick={() => void handleSubmitOrderReview(ord)}
                    className="px-3.5 py-1.5 bg-blue-700 hover:bg-blue-800 disabled:opacity-50 text-white font-bold rounded-lg cursor-pointer"
                  >
                    {submittingReviewId === ord.id
                      ? '...'
                      : tr(language, 'রিভিউ জমা দিন', 'Submit Review', 'समीक्षा सबमिट करें')}
                  </button>
                  <button
                    type="button"
                    onClick={() => setOpenReviewOrderId('')}
                    className="px-3 py-1.5 text-slate-600 dark:text-slate-300 hover:underline cursor-pointer"
                  >
                    {tr(language, 'বাতিল', 'Cancel', 'रद्द करें')}
                  </button>
                </div>
              </div>
            )}
          </div>
        )}

        {/* If UPI Pending or Failed, render Flipkart-Style Payment Gateway */}
        {ord.paymentMode === 'UPI' &&
          (ord.paymentStatus === 'Pending' || ord.paymentStatus === 'Failed') && (
            <div className="space-y-2.5 pt-2 border-t border-slate-100 dark:border-slate-800">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs font-bold text-amber-900 dark:text-amber-300 flex items-center gap-1.5">
                  <Smartphone className="w-3.5 h-3.5 text-blue-700 dark:text-blue-400 shrink-0" />
                  <span>
                    {tr(
                      language,
                      'পেমেন্ট বাকি আছে — যেকোনো UPI / QR স্ক্যানার দিয়ে পেমেন্ট করুন:',
                      'Payment Pending — Complete via Any UPI / QR Scanner:',
                      'भुगतान बाकी है — किसी भी UPI / QR स्कैनर से भुगतान करें:'
                    )}
                  </span>
                </p>
                <button
                  type="button"
                  onClick={() =>
                    setExpandedPayOrders((prev) => ({
                      ...prev,
                      [ord.id]: !(prev[ord.id] ?? index === 0),
                    }))
                  }
                  className="px-3 py-1.5 text-xs font-bold text-white bg-blue-700 hover:bg-blue-800 rounded-lg cursor-pointer"
                >
                  {(expandedPayOrders[ord.id] ?? index === 0)
                    ? tr(language, 'পেমেন্ট বক্স লুকান', 'Hide Payment Box', 'पेमेंट बॉक्स छुपाएं')
                    : tr(
                        language,
                        `এখনই পেমেন্ট করুন (₹${ord.totalAmount})`,
                        `Pay Now (₹${ord.totalAmount})`,
                        `अभी भुगतान करें (₹${ord.totalAmount})`
                      )}
                </button>
              </div>

              {(expandedPayOrders[ord.id] ?? index === 0) && (
                <div className="space-y-3">
                  {canOrdRzp && canOrdUpi && (
                    <div className="p-1 bg-slate-100 dark:bg-slate-800 rounded-xl grid grid-cols-2 gap-1">
                      <button
                        type="button"
                        onClick={() =>
                          setPendingPayMethodByOrder((prev) => ({ ...prev, [ord.id]: 'razorpay' }))
                        }
                        className={`py-2 px-3 rounded-lg text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer transition-colors ${
                          activeOrdPayMethod === 'razorpay'
                            ? 'bg-white dark:bg-slate-900 text-blue-800 dark:text-blue-300 shadow-xs'
                            : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                        }`}
                      >
                        <CreditCard className="w-3.5 h-3.5 shrink-0" />
                        <span>Razorpay</span>
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setPendingPayMethodByOrder((prev) => ({ ...prev, [ord.id]: 'upi_qr' }))
                        }
                        className={`py-2 px-3 rounded-lg text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer transition-colors ${
                          activeOrdPayMethod === 'upi_qr'
                            ? 'bg-white dark:bg-slate-900 text-blue-800 dark:text-blue-300 shadow-xs'
                            : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                        }`}
                      >
                        <Smartphone className="w-3.5 h-3.5 shrink-0" />
                        <span>{tr(language, 'যেকোনো UPI / QR', 'Any UPI / QR', 'कोई भी UPI / QR')}</span>
                      </button>
                    </div>
                  )}

                  {canOrdRzp && activeOrdPayMethod === 'razorpay' ? (
                    <div className="border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden bg-white dark:bg-slate-900 shadow-xs">
                      <div className="bg-gradient-to-r from-blue-700 via-blue-800 to-indigo-900 text-white p-4 flex items-center justify-between gap-3">
                        <div className="space-y-0.5">
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-bold uppercase bg-emerald-500 text-white">
                            <ShieldCheck className="w-3 h-3" />
                            Razorpay
                          </span>
                          <h4 className="text-sm font-extrabold">
                            {tr(
                              language,
                              `অর্ডার ${ord.id} · ${ord.shopName}`,
                              `Order ${ord.id} · ${ord.shopName}`,
                              `ऑर्डर ${ord.id} · ${ord.shopName}`
                            )}
                          </h4>
                        </div>
                        <span className="text-lg font-black font-mono tabular-nums">
                          ₹{ord.totalAmount}
                        </span>
                      </div>
                      <div className="p-4 space-y-3">
                        {cardFeedback[ord.id]?.error && (
                          <div className="p-2.5 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700 font-semibold">
                            {cardFeedback[ord.id]?.error}
                          </div>
                        )}
                        <button
                          type="button"
                          disabled={rzpPayingOrderId === ord.id}
                          onClick={() => void handlePayPendingOrderRazorpay(ord)}
                          className="w-full py-3 px-4 bg-blue-700 hover:bg-blue-800 disabled:opacity-50 text-white text-xs sm:text-sm font-bold rounded-xl flex items-center justify-center gap-2 cursor-pointer"
                        >
                          <CreditCard className="w-4 h-4 shrink-0" />
                          <span>
                            {rzpPayingOrderId === ord.id
                              ? tr(
                                  language,
                                  'Razorpay লোড হচ্ছে...',
                                  'Opening Razorpay...',
                                  'Razorpay खुल रहा है...'
                                )
                              : tr(
                                  language,
                                  `Razorpay দিয়ে ₹${ord.totalAmount} পেমেন্ট করুন`,
                                  `Pay ₹${ord.totalAmount} via Razorpay`,
                                  `Razorpay से ₹${ord.totalAmount} भुगतान करें`
                                )}
                          </span>
                        </button>
                      </div>
                    </div>
                  ) : (
                    <FlipkartPaymentGateway
                      upiId={ord.shopUpiId || ''}
                      payeeName={ord.shopPayeeName || ord.shopName}
                      amount={ord.totalAmount}
                      note={`Order ${ord.id} at ${ord.shopName}`}
                      qrImageUrl={ord.shopQrImageUrl}
                      phonePeNumber={ord.shopPhonePeNumber}
                      merchantCode={ord.shopMerchantCode}
                      orderRef={ord.id}
                      merchantVerified={ord.shopMerchantVerified ?? true}
                      merchantDocumentType={ord.shopMerchantDocumentType}
                      merchantDocumentNumber={ord.shopMerchantDocumentNumber}
                      showCodOption={false}
                      allowPayLater={false}
                      upiRef={utrInputs[ord.id] || ''}
                      onUpiRefChange={(val) => {
                        setUtrInputs((prev) => ({ ...prev, [ord.id]: val }));
                        if (cardFeedback[ord.id]?.error) {
                          setCardFeedback((prev) => ({ ...prev, [ord.id]: {} }));
                        }
                      }}
                      onSubmit={() => void handleSubmitPendingUpiUtr(ord.id)}
                      submitting={submittingUtrId === ord.id}
                      errorMessage={cardFeedback[ord.id]?.error || ''}
                      language={language}
                      title={tr(
                        language,
                        `অর্ডার ${ord.id} — যেকোনো UPI / QR পেমেন্ট`,
                        `Pay for Order ${ord.id}`,
                        `ऑर्डर ${ord.id} के लिए भुगतान`
                      )}
                      subtitle={`${ord.shopName} · ${ord.items.length} ${tr(language, 'টি পণ্য', 'items', 'आइटम')}`}
                      submitLabel={tr(
                        language,
                        `পেমেন্ট সম্পন্ন করেছি · UTR জমা দিন (₹${ord.totalAmount})`,
                        `Submit UTR & Verify Payment (₹${ord.totalAmount})`,
                        `UTR सबमिट करें और भुगतान सत्यापित करें (₹${ord.totalAmount})`
                      )}
                    />
                  )}
                </div>
              )}

              {cardFeedback[ord.id]?.success && (
                <p className="text-[11px] text-emerald-800 dark:text-emerald-300 font-bold bg-emerald-50 dark:bg-emerald-950/50 p-2 rounded-lg border border-emerald-200 dark:border-emerald-800">
                  {cardFeedback[ord.id]?.success}
                </p>
              )}
            </div>
          )}

        {/* Ordered Items & Delivery Address */}
        <p className="text-xs text-slate-600 dark:text-slate-300 break-words">
          <strong className="text-slate-800 dark:text-slate-100">
            {tr(language, 'পণ্যসমূহ:', 'Items:', 'सामान:')}
          </strong>{' '}
          {ord.items.map((i) => `${i.name} × ${i.quantity} (₹${i.price * i.quantity})`).join(', ')}
        </p>
        <p className="text-xs text-slate-600 dark:text-slate-300 break-words">
          {ord.deliveryType === 'home_delivery'
            ? `${t(language, 'homeDelivery')}: ${ord.customerAddress}${
                ord.customerArea ? `, ${ord.customerArea}` : ''
              } (PIN ${ord.customerPin})`
            : t(language, 'pickup')}
        </p>

        {/* Flipkart-Style Track Order Timeline */}
        {trackerOpen && (
          <FlipkartOrderTracker
            order={ord}
            language={language}
            areaEmployees={supportOfficers}
            onCancelOrder={handleCancelOrder}
            onReturnOrder={handleReturnOrder}
          />
        )}
      </div>
    );
  };

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 py-6 grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
      {/* Flipkart-style Left Settings Navigation */}
      <aside className="lg:col-span-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden">
        <div className="p-5 border-b border-slate-100 dark:border-slate-800 flex items-start justify-between gap-2">
          <div className="min-w-0">
            <p className="text-xs text-slate-500 dark:text-slate-400">{t(language, 'settings')}</p>
            <p className="text-lg font-bold text-slate-900 dark:text-slate-100 truncate mt-0.5">
              {user.name}
            </p>
            {user.email && (
              <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                {user.email}
              </p>
            )}
            <p className="text-xs font-mono text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
              {user.mobile}
              {user.pinCode ? ` · PIN ${user.pinCode}` : ''}
            </p>
          </div>
          <button
            type="button"
            onClick={() => onThemeChange(theme === 'dark' ? 'light' : 'dark')}
            title={
              theme === 'dark'
                ? tr(language, 'ডে মোড চালু করুন', 'Switch to Day Mode', 'डे मोड चालू करें')
                : tr(language, 'নাইট মোড চালু করুন', 'Switch to Night Mode', 'नाइट मोड चालू करें')
            }
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700 transition-colors shrink-0 cursor-pointer"
          >
            {theme === 'dark' ? (
              <>
                <Sun className="w-3.5 h-3.5 text-amber-400" />
                <span>{tr(language, 'দিন', 'Day', 'डे')}</span>
              </>
            ) : (
              <>
                <Moon className="w-3.5 h-3.5 text-indigo-600" />
                <span>{tr(language, 'রাত', 'Night', 'नाइट')}</span>
              </>
            )}
          </button>
        </div>
        <nav className="p-2 space-y-1">
          {menuItems.map((item) => {
            const Icon = item.icon;
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setTab(item.id);
                  setNotice('');
                  setUtrError('');
                }}
                className={`w-full flex items-center gap-3 px-4 py-3 text-sm font-semibold rounded-xl transition-colors text-left cursor-pointer ${
                  active
                    ? 'bg-blue-50 dark:bg-blue-950/60 text-blue-800 dark:text-blue-300'
                    : 'text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800/70'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span className="truncate">{item.label}</span>
              </button>
            );
          })}
        </nav>
      </aside>

      {/* Right Content Panel */}
      <div className="lg:col-span-8 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 sm:p-6 space-y-6">
        {notice && (
          <div className="px-4 py-2.5 rounded-lg bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800 text-xs font-semibold text-emerald-800 dark:text-emerald-300">
            {notice}
          </div>
        )}
        {utrError && (
          <div className="px-4 py-2.5 rounded-lg bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-800 text-xs font-semibold text-red-700 dark:text-red-300">
            {utrError}
          </div>
        )}

        {/* Orders & Track Order + Payment Receipts */}
        {tab === 'history' && (
          <div className="space-y-5">
            <h2 className="text-lg font-bold text-slate-900 dark:text-slate-100">
              {t(language, 'paymentHistory')} ({orders.length})
            </h2>
            {orders.length === 0 ? (
              <p className="text-sm text-slate-500 dark:text-slate-400 py-8 text-center">
                {tr(
                  language,
                  'এখনো কোনো অর্ডার বা পেমেন্ট নেই। এলাকার যেকোনো দোকান থেকে অর্ডার করুন।',
                  'No orders or payments yet. Visit any neighborhood shop to place an order.',
                  'अभी तक कोई ऑर्डर या भुगतान नहीं है। ऑर्डर करने के लिए किसी भी नजदीकी दुकान पर जाएं।'
                )}
              </p>
            ) : (
              <div className="space-y-4">{orders.map((ord, idx) => renderOrderCard(ord, idx))}</div>
            )}

            {paymentNotifications.length > 0 && (
              <div className="pt-5 border-t border-slate-200 dark:border-slate-800 space-y-3">
                <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
                  <Mail className="w-4 h-4 text-indigo-600 dark:text-indigo-400 shrink-0" />
                  <span>
                    {tr(
                      language,
                      `পেমেন্ট রসিদ ও Gmail নোটিফিকেশন (${paymentNotifications.length})`,
                      `Payment Receipts & Gmail Alerts (${paymentNotifications.length})`,
                      `पेमेंट रसीद व Gmail सूचनाएं (${paymentNotifications.length})`
                    )}
                  </span>
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {paymentNotifications.slice(0, 8).map((pn) => {
                    const isPaid = pn.paymentStatus === 'paid' || pn.paymentStatus === 'approved';
                    const isRejected = pn.paymentStatus === 'rejected';
                    const validity = getValidityDisplayText(
                      language,
                      pn.durationDays,
                      pn.planDuration,
                      pn.expiresAt
                    );
                    return (
                      <button
                        key={pn.id}
                        type="button"
                        onClick={() => {
                          setActiveReceipt(pn);
                          if (!pn.read) onMarkNotificationRead?.(pn.id);
                        }}
                        className="p-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/50 hover:border-blue-400 text-left space-y-1.5 cursor-pointer transition-colors"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span
                            className={`px-2 py-0.5 text-[10px] font-bold rounded ${
                              isPaid
                                ? 'bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300'
                                : isRejected
                                  ? 'bg-rose-100 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300'
                                  : 'bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300'
                            }`}
                          >
                            {isPaid
                              ? tr(language, 'পেমেন্ট সফল', 'Paid', 'सफल')
                              : isRejected
                                ? tr(language, 'বাতিল', 'Rejected', 'अस्वीकृत')
                                : pn.approvalPendingFrom === 'shop_owner'
                                  ? tr(language, 'দোকানদার চেকিং', 'Shop Owner Check', 'दुकानदार जांच')
                                  : pn.approvalPendingFrom === 'app_owner'
                                    ? tr(language, 'App Owner চেকিং', 'App Owner Check', 'App Owner जांच')
                                    : tr(language, 'পেন্ডিং', 'Pending', 'बाकी')}
                          </span>
                          <span className="text-xs font-black font-mono text-slate-900 dark:text-white">
                            ₹{pn.amountPaid}
                          </span>
                        </div>
                        <p className="text-xs font-bold text-slate-900 dark:text-slate-100 truncate">
                          {pn.itemTitle}
                        </p>
                        <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-slate-500 dark:text-slate-400">
                          {pn.couponCode && (
                            <span className="text-emerald-700 dark:text-emerald-400 font-semibold">
                              {pn.couponCode} (−₹{pn.discountAmount})
                            </span>
                          )}
                          {validity && <span>· {validity}</span>}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        )}

        {/* Active Plan & Received Stream Pass Unlock Codes */}
        {!isAppOwner && tab === 'active_plan' && (
          <div className="space-y-5">
            <div>
              <h2 className="text-lg font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
                <Tv className="w-5 h-5 text-purple-600 shrink-0" />
                <span>
                  {tr(
                    language,
                    'অ্যাক্টিভ প্ল্যান ও স্ট্রিমিং পাসওয়ার্ড কোড (Active Plan)',
                    'Active Plan & Stream Password Codes',
                    'एक्टिव प्लान व स्ट्रीम पासवर्ड कोड'
                  )}
                </span>
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                {tr(
                  language,
                  'পেমেন্ট হয়ে যাওয়ার পর অ্যাপ খোলার পাসওয়ার্ড কোড স্বয়ংক্রিয়ভাবে এখানে চলে আসে। একবার পাসওয়ার্ড দিয়ে খুললে আর পাসওয়ার্ড বা পেমেন্ট লাগবে না।',
                  'After payment, your unlock password code arrives here automatically. Enter it once to watch anytime without re-paying.',
                  'पेमेंट के बाद आपका अनलॉक पासवर्ड कोड अपने आप यहाँ आ जाता है। एक बार कोड डालने पर फिर दोबारा पेमेंट नहीं लगेगा।'
                )}
              </p>
            </div>

            {activePaidSubs.length === 0 ? (
              <div className="p-6 rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/40 text-center space-y-2">
                <p className="text-sm font-semibold text-slate-700 dark:text-slate-200">
                  {tr(
                    language,
                    'এখনো কোনো পেইড স্ট্রিম প্ল্যান কেনা হয়নি।',
                    'No paid stream passes purchased yet.',
                    'अभी तक कोई पेड स्ट्रीम पास नहीं खरीदा गया है।'
                  )}
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {tr(
                    language,
                    'হোম পেজের Streaming অ্যাপ সেকশনে গিয়ে যেকোনো স্পেশাল পাস কিনলেই কোড এখানে দেখাবে।',
                    'Buy any Special Stream Pass in the Home Streaming section and your unlock password will appear right here.',
                    'होम पेज के Streaming सेक्शन में कोई भी स्पेशल पास खरीदें, कोड यहाँ दिखाई देगा।'
                  )}
                </p>
              </div>
            ) : (
              <div className="space-y-3">
                {activePaidSubs.some((s) => (s.isAllAccess || s.passId === 'all_access') && s.status === 'active') && (
                  <div className="p-3.5 rounded-2xl bg-gradient-to-r from-amber-500/20 via-purple-500/20 to-indigo-500/20 border border-amber-400/40 space-y-2.5">
                    <div className="flex items-center gap-3">
                      <span className="p-2 rounded-xl bg-amber-500/20 border border-amber-400/40 text-amber-300 shrink-0">
                        👑
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className="text-xs font-black text-amber-300 uppercase tracking-wider">
                          {tr(language, 'অল-অ্যাক্সেস ভিআইপি সাবস্ক্রাইবার', 'All-Access VIP Subscriber', 'ऑल-एक्सेस वीआईपी सब्सक्राइबर')}
                        </p>
                        <p className="text-[11px] text-slate-300">
                          {tr(
                            language,
                            'আপনার ভিআইপি সাবস্ক্রিপশন চালু আছে — সমস্ত লক থাকা একক স্ট্রিম আপনার ভিআইপি কোডেই খুলতে পারবেন।',
                            'Your VIP Subscription is active — unlock any locked single stream with your VIP code anytime.',
                            'आपका वीआईपी सब्सक्रिप्शन सक्रिय है — अपने VIP कोड से सभी लॉक स्ट्रीम खोल सकते हैं।'
                          )}
                        </p>
                      </div>
                    </div>
                    {singleStreamPasses.length > 0 && (
                      <div className="flex flex-wrap gap-1.5 pt-1">
                        {singleStreamPasses.map((sp) => (
                          <button
                            key={sp.id}
                            type="button"
                            onClick={() => setActiveStreamModalPassId(sp.id)}
                            className="px-2.5 py-1 rounded-lg bg-purple-600/80 hover:bg-purple-500 text-white text-[11px] font-bold cursor-pointer"
                          >
                            ▶ {sp.title}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                )}

                {activePaidSubs.map((sub) => {
                  const passObj = streamPassMap.get(sub.passId);
                  const secret = secretsByPassId[sub.passId];
                  const isCopied = copiedPassCodeId === sub.id;
                  const isPendingSub = sub.status === 'pending';
                  const isExpired = sub.expiresAt ? Date.parse(sub.expiresAt) < Date.now() : false;
                  const daysLeft = sub.expiresAt
                    ? Math.max(0, Math.ceil((Date.parse(sub.expiresAt) - Date.now()) / (1000 * 60 * 60 * 24)))
                    : null;

                  const packLabel = sub.isAllAccess
                    ? tr(language, 'অল-অ্যাক্সেস ভিআইপি', 'All-Access VIP', 'ऑल-एक्सेस वीआईपी')
                    : sub.planDuration === '7_days'
                    ? tr(language, '৭ দিনের প্যাক', '7 Days Pack', '7 दिन का पैक')
                    : sub.planDuration === 'monthly'
                    ? tr(language, 'মাসিক প্যাক (30 Days)', 'Monthly Pack (30 Days)', 'मासिक पैक (30 दिन)')
                    : sub.planDuration === 'yearly'
                    ? tr(language, 'বার্ষিক প্যাক (365 Days)', 'Yearly Pack (365 Days)', 'वार्षिक पैक (365 दिन)')
                    : tr(language, 'ওয়ান-টাইম পাস', 'Stream Pass', 'स्ट्रीम पास');

                  return (
                    <div
                      key={sub.id}
                      className="rounded-2xl border border-purple-200 dark:border-purple-800 bg-gradient-to-br from-slate-900 via-slate-900 to-purple-950 text-white p-4 space-y-3"
                    >
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div className="min-w-0 flex-1 space-y-1">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span
                              className={`px-2 py-0.5 text-[10px] font-black uppercase rounded ${
                                isPendingSub ? 'bg-orange-500 text-white' : 'bg-emerald-500 text-white'
                              }`}
                            >
                              {isPendingSub
                                ? tr(language, 'UTR যাচাই বাকি', 'PENDING UTR CHECK', 'UTR जांच बाकी')
                                : tr(language, 'অ্যাক্টিভ প্ল্যান', 'ACTIVE PLAN', 'सक्रिय प्लान')}
                            </span>
                            <span className="px-2 py-0.5 text-[10px] font-bold rounded bg-purple-600 text-white font-mono">
                              {packLabel}
                            </span>
                            {sub.expiresAt ? (
                              isExpired ? (
                                <span className="px-2 py-0.5 text-[10px] font-bold rounded bg-red-500/20 border border-red-500/40 text-red-300 font-mono">
                                  {tr(language, 'মেয়াদ শেষ', 'Expired', 'समाप्त')}
                                </span>
                              ) : (
                                <span className="px-2 py-0.5 text-[10px] font-bold rounded bg-amber-500/20 border border-amber-400/40 text-amber-300 font-mono">
                                  ⏳ {daysLeft} {tr(language, 'দিন বাকি', 'days left', 'दिन बाकी')}
                                </span>
                              )
                            ) : (
                              <span className="px-2 py-0.5 text-[10px] font-bold rounded bg-emerald-500/20 border border-emerald-400/40 text-emerald-300 font-mono">
                                🟢 {tr(language, 'আজীবন আনলক', 'Lifetime Access', 'लाइफटाइम')}
                              </span>
                            )}
                          </div>
                          <h3 className="text-base font-extrabold truncate">{sub.passTitle}</h3>
                          <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] font-mono text-slate-300">
                            <span>
                              Paid ₹{sub.amountPaid} · {sub.paymentMethod} {sub.paymentRef ? `· ${sub.paymentRef}` : ''}
                            </span>
                            {sub.expiresAt && (
                              <span className="text-slate-400">
                                · {tr(language, 'মেয়াদ শেষ:', 'Expires:', 'समाप्ति:')} {new Date(sub.expiresAt).toLocaleDateString()}
                              </span>
                            )}
                          </div>
                          {sub.couponCode && (
                            <p className="inline-block px-2 py-0.5 text-[10px] font-mono font-bold rounded bg-indigo-500/30 border border-indigo-400/40 text-indigo-200">
                              Use payment by coupon code: {sub.couponCode}
                              {sub.discountAmount ? ` (−₹${sub.discountAmount})` : ''}
                            </p>
                          )}
                        </div>
                        {passObj && !isPendingSub && (
                          <button
                            type="button"
                            onClick={() => setActiveStreamModalPassId(passObj.id)}
                            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-purple-600 hover:bg-purple-500 text-white text-xs font-extrabold cursor-pointer shrink-0"
                          >
                            <Play className="w-3.5 h-3.5 fill-current" />
                            <span>
                              {sub.unlockedInApp
                                ? tr(language, 'এখনই দেখুন', 'Watch Stream', 'अभी देखें')
                                : tr(language, 'কোড দিয়ে খুলুন', 'Enter Code & Open', 'कोड डालकर खोलें')}
                            </span>
                          </button>
                        )}
                      </div>

                      {isPendingSub ? (
                        <div className="p-3 rounded-xl bg-orange-950/60 border border-orange-500/40 text-xs text-orange-200">
                          {tr(
                            language,
                            'আপনার UTR নম্বর যাচাই করা হচ্ছে। App Owner অ্যাপ্রুভ করলেই খোলার পাসওয়ার্ড কোড এখানে চলে আসবে।',
                            'Your UTR is pending App Owner verification. Your unlock code will appear here once approved.',
                            'आपका UTR सत्यापित किया जा रहा है। अप्रूव होते ही पासवर्ड कोड यहाँ आ जाएगा।'
                          )}
                        </div>
                      ) : (
                        <div className="p-3 rounded-xl bg-black/40 border border-white/10 flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-2 min-w-0">
                            <KeyRound className="w-4 h-4 text-amber-400 shrink-0" />
                            <div className="min-w-0">
                              <p className="text-[10px] uppercase tracking-wider text-slate-400">
                                {tr(language, 'অ্যাপ খোলার পাসওয়ার্ড কোড', 'App Unlock Password Code', 'ऐप अनलॉक पासवर्ड कोड')}
                              </p>
                              <p className="text-sm font-black font-mono tracking-wider text-amber-300 truncate">
                                {secret
                                  ? secret.accessCode
                                  : tr(language, 'কোড লোড হচ্ছে...', 'Loading code...', 'लोड हो रहा है...')}
                              </p>
                            </div>
                          </div>
                          {secret?.accessCode && (
                            <button
                              type="button"
                              onClick={async () => {
                                try {
                                  await navigator.clipboard.writeText(secret.accessCode);
                                  setCopiedPassCodeId(sub.id);
                                  window.setTimeout(() => setCopiedPassCodeId(''), 1800);
                                } catch {
                                  // ignore
                                }
                              }}
                              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-white/15 hover:bg-white/25 text-xs font-bold text-white cursor-pointer shrink-0"
                            >
                              {isCopied ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                              <span>{isCopied ? tr(language, 'কপি হয়েছে', 'Copied', 'कॉपी हुआ') : tr(language, 'কপি কোড', 'Copy Code', 'कोड कॉपी')}</span>
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}

            {freeLivePasses.length > 0 && (
              <div className="pt-4 border-t border-slate-200 dark:border-slate-800 space-y-2.5">
                <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                  {tr(language, 'ফ্রি লাইভ স্ট্রিম (App Owner Gift)', 'Free Live Streams Available', 'फ्री लाइव स्ट्रीम')}
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {freeLivePasses.map((fp) => (
                    <button
                      key={fp.id}
                      type="button"
                      onClick={() => setActiveStreamModalPassId(fp.id)}
                      className="p-3 rounded-xl border border-emerald-200 dark:border-emerald-800 bg-emerald-50/70 dark:bg-emerald-950/40 text-left flex items-center justify-between gap-2 cursor-pointer"
                    >
                      <div className="min-w-0">
                        <p className="text-xs font-extrabold text-emerald-900 dark:text-emerald-200 truncate">{fp.title}</p>
                        <p className="text-[11px] text-emerald-700 dark:text-emerald-400 truncate">
                          {tr(language, 'সম্পূর্ণ ফ্রি — ট্যাপ করে দেখুন', 'Free Live — Tap to Watch', 'बिल्कुल फ्री — देखने को टैप करें')}
                        </p>
                      </div>
                      <Play className="w-4 h-4 text-emerald-700 dark:text-emerald-400 fill-current shrink-0" />
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* Direct Stream Subscriptions & Offer Coupon Checkout (Streaming Only) */}
            {paidStreamPasses.length > 0 && (
              <div className="pt-5 border-t border-slate-200 dark:border-slate-800 space-y-4">
                <div>
                  <h3 className="text-base font-extrabold text-slate-900 dark:text-slate-100 flex items-center gap-2">
                    <Crown className="w-4 h-4 text-amber-500 shrink-0" />
                    <span>
                      {tr(
                        language,
                        'স্ট্রিম সাবস্ক্রিপশন ও কুপন অফার (সরাসরি পেমেন্ট করুন)',
                        'Stream Subscriptions & Offer Coupons (Subscribe Here)',
                        'स्ट्रीम सब्सक्रिप्शन व कूपन ऑफर (यहाँ से सब्सक्राइब करें)'
                      )}
                    </span>
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    {tr(
                      language,
                      'এখান থেকেই ৭ দিন / মাসিক / বার্ষিক স্ট্রিম প্যাক বা অল-অ্যাক্সেস VIP সাবস্ক্রিপশন নিন ও কুপন কোড ব্যবহার করে ডিসকাউন্ট পান।',
                      'Subscribe to 7 Days, Monthly, Yearly or All-Access VIP streaming packs right here and apply Coupon Codes for discounts.',
                      'यहीं से 7 दिन / मासिक / वार्षिक स्ट्रीम पैक या ऑल-एक्सेस VIP चुनें और कूपन कोड से छूट पाएं।'
                    )}
                  </p>
                </div>

                {/* Private Coupon Code Input */}
                <div className="p-3.5 rounded-2xl border border-indigo-200 dark:border-indigo-800/80 bg-indigo-50/70 dark:bg-indigo-950/30 space-y-2.5">
                  <div className="flex items-center gap-1.5 text-xs font-bold text-indigo-900 dark:text-indigo-200">
                    <TicketPercent className="w-4 h-4 text-indigo-600 dark:text-indigo-400 shrink-0" />
                    <span>
                      {tr(
                        language,
                        'স্ট্রিম সাবস্ক্রিপশন কুপন কোড যোগ করুন:',
                        'Apply Stream Offer Coupon Code:',
                        'स्ट्रीम सब्सक्रिप्शन कूपन कोड लागू करें:'
                      )}
                    </span>
                  </div>
                  {!isStreamCouponsEnabled ? (
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 italic">
                      {tr(
                        language,
                        'স্ট্রিমিং প্যাক কুপন সিস্টেম বর্তমানে বন্ধ রয়েছে।',
                        'Stream pass coupons are currently paused.',
                        'स्ट्रीमिंग कूपन सिस्टम वर्तमान में बंद है।'
                      )}
                    </p>
                  ) : planAppliedCoupon ? (
                    <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-xl bg-emerald-100 dark:bg-emerald-950/70 border border-emerald-300 dark:border-emerald-700 text-xs font-bold text-emerald-900 dark:text-emerald-200">
                      <span>
                        ✓ {planAppliedCoupon.code} ({formatCouponValueLabel(planAppliedCoupon, language)})
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          setPlanAppliedCoupon(null);
                          setPlanCouponInput('');
                          setPlanCouponError('');
                        }}
                        className="text-rose-700 dark:text-rose-300 hover:underline cursor-pointer"
                      >
                        {tr(language, 'সরান', 'Remove', 'हटाएं')}
                      </button>
                    </div>
                  ) : (
                    <div className="flex flex-col sm:flex-row gap-2">
                      <input
                        type="text"
                        value={planCouponInput}
                        onChange={(e) => {
                          setPlanCouponInput(e.target.value.toUpperCase());
                          setPlanCouponError('');
                        }}
                        placeholder={tr(language, 'কুপন কোড লিখুন', 'Enter coupon code', 'कूपन कोड लिखें')}
                        className="flex-1 min-w-0 px-3 py-2 text-xs font-mono uppercase rounded-xl border border-indigo-200 dark:border-indigo-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white"
                      />
                      <button
                        type="button"
                        onClick={() => {
                          const ev = evaluateCouponForStreamPass(coupons, planCouponInput, maxStreamPassTierPrice, language);
                          if (ev.ok) {
                            setPlanAppliedCoupon(ev.coupon);
                            setPlanCouponInput(ev.coupon.code);
                            setPlanCouponError('');
                          } else {
                            setPlanAppliedCoupon(null);
                            setPlanCouponError(ev.error);
                          }
                        }}
                        className="px-4 py-2 rounded-xl bg-indigo-700 hover:bg-indigo-800 text-white text-xs font-bold cursor-pointer shrink-0"
                      >
                        {tr(language, 'কুপন যাচাই ও যোগ করুন', 'Apply Coupon', 'कूपन लागू करें')}
                      </button>
                    </div>
                  )}
                  {isStreamCouponsEnabled && planCouponError && (
                    <p className="text-[11px] font-semibold text-rose-600 dark:text-rose-400">{planCouponError}</p>
                  )}
                </div>

                {directPayError && (
                  <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/60 border border-rose-200 dark:border-rose-800 text-xs font-semibold text-rose-700 dark:text-rose-300">
                    {directPayError}
                  </div>
                )}

                {/* Paid Stream Subscription Cards */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {paidStreamPasses.map((sp) => {
                    const isVip = Boolean(sp.isAllAccess || sp.packType === 'all_access' || sp.id === 'all_access');
                    const sub = streamSubByPassId.get(sp.id);
                    const subValid = Boolean(
                      sub && sub.status === 'active' && sub.passPaid && (!sub.expiresAt || Date.parse(sub.expiresAt) > Date.now())
                    );
                    const subPending = Boolean(sub && sub.status === 'pending');

                    const calcPreview = (base?: number) => {
                      if (base === undefined) return null;
                      if (!isStreamCouponsEnabled || !planAppliedCoupon) return { base, final: base, discount: 0 };
                      const res = evaluateCouponForStreamPass([planAppliedCoupon], planAppliedCoupon.code, base, language);
                      return res.ok
                        ? { base, final: res.finalAmount, discount: res.discountAmount }
                        : { base, final: base, discount: 0 };
                    };

                    const tier7 = calcPreview(sp.price7Days);
                    const tier30 = calcPreview(sp.priceMonthly);
                    const tier365 = calcPreview(sp.priceYearly);
                    const tierFlat =
                      tier7 === null && tier30 === null && tier365 === null
                        ? calcPreview(sp.passPrice)
                        : null;

                    const handleDirectSubscribePackTier = async (
                      tierKey: string,
                      baseAmount: number,
                      finalAmount: number,
                      discountAmount: number,
                      durationDays: number,
                      planDuration: StreamPassPlanDuration,
                      tierLabel: string
                    ) => {
                      if (directPayingKey) return;
                      const key = `${sp.id}_${tierKey}`;
                      setDirectPayingKey(key);
                      setDirectPayError('');

                      const finalizeActivation = async (
                        method: 'razorpay' | 'free',
                        paymentRef: string
                      ) => {
                        const { secret: fetchedSecret } = await purchaseStreamPassFirestore({
                          user,
                          pass: sp,
                          amountPaid: finalAmount,
                          originalAmount: planAppliedCoupon && discountAmount > 0 ? baseAmount : undefined,
                          discountAmount: planAppliedCoupon && discountAmount > 0 ? discountAmount : undefined,
                          couponCode: planAppliedCoupon && discountAmount > 0 ? planAppliedCoupon.code : undefined,
                          paymentMethod: method,
                          paymentRef,
                          status: 'active',
                          planDuration,
                          durationDays,
                          isAllAccess: sp.isAllAccess,
                          packType: sp.packType,
                        });
                        if (planAppliedCoupon && discountAmount > 0) {
                          await redeemCouponFirestore(planAppliedCoupon.id).catch(() => {});
                        }
                        if (fetchedSecret) {
                          setSecretsByPassId((prev) => ({ ...prev, [sp.id]: fetchedSecret }));
                        }
                        const expiresAtIso =
                          durationDays > 0
                            ? new Date(Date.now() + durationDays * 24 * 60 * 60 * 1000).toISOString()
                            : undefined;
                        void notifyPaymentEvent({
                          language,
                          recipientUid: user.id,
                          recipientEmail: user.email || auth.currentUser?.email || undefined,
                          recipientName: user.name,
                          category: 'stream_pass',
                          itemTitle: `${sp.title} (${tierLabel})`,
                          originalAmount: baseAmount,
                          discountAmount: planAppliedCoupon && discountAmount > 0 ? discountAmount : 0,
                          couponCode: planAppliedCoupon && discountAmount > 0 ? planAppliedCoupon.code : undefined,
                          amountPaid: finalAmount,
                          paymentMethod: method === 'razorpay' ? 'Razorpay Live' : 'Free / Coupon',
                          paymentRef,
                          paymentStatus: 'paid',
                          approvalPendingFrom: 'none',
                          durationDays,
                          planDuration,
                          expiresAt: expiresAtIso,
                          accessCode: fetchedSecret?.accessCode,
                        }).then((rec) => setActiveReceipt(rec));
                      };

                      try {
                        if (finalAmount <= 0) {
                          const refStr = planAppliedCoupon ? `COUPON:${planAppliedCoupon.code}` : 'FREE_PASS';
                          await finalizeActivation('free', refStr);
                          setDirectPayingKey('');
                          return;
                        }

                        const serverOrder = await createServerRazorpayOrder({
                          scope: 'app_owner',
                          keyId: config?.razorpayKeyId || DEFAULT_LIVE_RAZORPAY_KEY_ID,
                          amountRupees: finalAmount,
                          receipt: `sp_${sp.id}_${tierKey}_${Date.now()}`,
                        });

                        await openRazorpayCheckout({
                          keyId: serverOrder.keyId || config?.razorpayKeyId || DEFAULT_LIVE_RAZORPAY_KEY_ID,
                          amountRupees: finalAmount,
                          orderId: serverOrder.orderId,
                          scope: 'app_owner',
                          description: `${sp.title} (${tierLabel})`,
                          prefillName: user.name,
                          prefillEmail: user.email || auth.currentUser?.email || undefined,
                          prefillContact: user.mobile,
                          notes: {
                            purpose: 'stream_pass',
                            pass_id: sp.id,
                            user_id: user.id,
                            tier: planDuration,
                            duration_days: String(durationDays),
                          },
                          onSuccess: async (resp) => {
                            try {
                              await finalizeActivation('razorpay', resp.razorpay_payment_id);
                            } catch (err: any) {
                              setDirectPayError(err?.message || 'Activation failed after payment');
                            } finally {
                              setDirectPayingKey('');
                            }
                          },
                          onDismiss: () => setDirectPayingKey(''),
                          onFailure: (msg) => {
                            setDirectPayError(msg);
                            setDirectPayingKey('');
                          },
                        });
                      } catch (err: any) {
                        setDirectPayError(
                          err?.message ||
                            tr(language, 'Razorpay চালু করা যায়নি', 'Failed to start Razorpay checkout', 'Razorpay शुरू नहीं हो सका')
                        );
                        setDirectPayingKey('');
                      }
                    };

                    const renderTierPayButton = (
                      tierKey: string,
                      label: string,
                      tier: { base: number; final: number; discount: number } | null,
                      durationDays: number,
                      planDuration: StreamPassPlanDuration
                    ) => {
                      if (!tier) return null;
                      const isBusy = directPayingKey === `${sp.id}_${tierKey}`;
                      const hasDiscount = tier.final < tier.base;
                      return (
                        <button
                          key={tierKey}
                          type="button"
                          disabled={Boolean(directPayingKey)}
                          onClick={() =>
                            void handleDirectSubscribePackTier(
                              tierKey,
                              tier.base,
                              tier.final,
                              tier.discount,
                              durationDays,
                              planDuration,
                              label
                            )
                          }
                          title={tr(
                            language,
                            'চাপ দিলেই এই প্ল্যানের সরাসরি Razorpay পেমেন্ট খুলবে',
                            'Tap to pay directly via Razorpay for this plan',
                            'इस प्लान के लिए सीधे Razorpay से भुगतान करने के लिए टैप करें'
                          )}
                          className={`group flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-xl text-[11px] font-mono font-bold border transition-all cursor-pointer active:scale-[0.98] disabled:opacity-60 ${
                            isVip
                              ? 'bg-white/15 hover:bg-amber-400 hover:text-slate-950 border-amber-300/50 text-amber-100'
                              : hasDiscount
                              ? 'bg-emerald-50 hover:bg-emerald-600 hover:text-white dark:bg-emerald-950/60 dark:hover:bg-emerald-600 border-emerald-400 dark:border-emerald-600 text-emerald-900 dark:text-emerald-200'
                              : 'bg-indigo-50 hover:bg-indigo-700 hover:text-white dark:bg-slate-800 dark:hover:bg-indigo-600 border-indigo-200 dark:border-slate-700 text-indigo-950 dark:text-slate-100'
                          }`}
                        >
                          <span className="flex items-center gap-1 font-sans">
                            {isBusy ? (
                              <Loader2 className="w-3 h-3 animate-spin shrink-0" />
                            ) : (
                              <Zap className="w-3 h-3 shrink-0 text-amber-500 group-hover:text-current" />
                            )}
                            <span>{label}</span>
                          </span>
                          <span className="flex items-center gap-1">
                            {hasDiscount && (
                              <span className="line-through opacity-60 text-[10px]">₹{tier.base}</span>
                            )}
                            <span className="font-black">
                              {tier.final === 0 ? tr(language, 'ফ্রি', 'FREE', 'फ्री') : `₹${tier.final}`}
                            </span>
                          </span>
                        </button>
                      );
                    };

                    return (
                      <div
                        key={sp.id}
                        className={`rounded-2xl border p-4 flex flex-col justify-between gap-3 ${
                          isVip
                            ? 'border-amber-400/70 bg-gradient-to-br from-slate-900 via-indigo-950 to-purple-950 text-white'
                            : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900'
                        }`}
                      >
                        <div className="space-y-2">
                          <div className="flex items-center justify-between gap-2">
                            <span
                              className={`px-2 py-0.5 text-[10px] font-black uppercase rounded ${
                                isVip
                                  ? 'bg-amber-500 text-slate-950'
                                  : 'bg-purple-100 dark:bg-purple-950/70 text-purple-800 dark:text-purple-200'
                              }`}
                            >
                              {isVip
                                ? tr(language, 'অল-অ্যাক্সেস ভিআইপি', 'ALL-ACCESS VIP', 'ऑल-एक्सेस वीआईपी')
                                : sp.badgeText || tr(language, 'স্ট্রিম পাস', 'STREAM PASS', 'स्ट्रीम पास')}
                            </span>
                            {subValid ? (
                              <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-emerald-500 text-white">
                                {tr(language, 'সক্রিয়', 'Active', 'सक्रिय')}
                              </span>
                            ) : subPending ? (
                              <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-orange-500 text-white">
                                {tr(language, 'যাচাই বাকি', 'Pending Check', 'जांच बाकी')}
                              </span>
                            ) : null}
                          </div>

                          <h4 className={`text-sm font-extrabold ${isVip ? 'text-white' : 'text-slate-900 dark:text-slate-100'}`}>
                            {sp.title}
                          </h4>
                          {sp.description && (
                            <p className={`text-xs line-clamp-2 ${isVip ? 'text-slate-300' : 'text-slate-500 dark:text-slate-400'}`}>
                              {sp.description}
                            </p>
                          )}

                          {/* 1-Tap Direct Razorpay Pack Tiers */}
                          <div className="space-y-1.5 pt-1">
                            <p className={`text-[10px] font-semibold ${isVip ? 'text-amber-200/90' : 'text-slate-500 dark:text-slate-400'}`}>
                              {tr(
                                language,
                                'যেকোনো প্যাকের টাকায় চাপ দিলেই সরাসরি Razorpay খুলবে:',
                                'Tap any plan price to pay directly via Razorpay:',
                                'किसी भी प्लान के दाम पर टैप करते ही सीधे Razorpay खुलेगा:'
                              )}
                            </p>
                            <div className="flex flex-wrap gap-1.5">
                              {renderTierPayButton(
                                '7d',
                                tr(language, '৭ দিন', '7D', '7 दिन'),
                                tier7,
                                7,
                                '7_days'
                              )}
                              {renderTierPayButton(
                                '30d',
                                tr(language, '৩০ দিন', '30D', '30 दिन'),
                                tier30,
                                30,
                                'monthly'
                              )}
                              {renderTierPayButton(
                                '365d',
                                tr(language, '৩৬৫ দিন', '365D', '365 दिन'),
                                tier365,
                                365,
                                'yearly'
                              )}
                              {renderTierPayButton(
                                'flat',
                                sp.validityNote || tr(language, 'প্যাক নিন', 'Buy Pack', 'पैक लें'),
                                tierFlat,
                                sp.durationDays ?? 0,
                                sp.planDuration || 'lifetime'
                              )}
                            </div>
                          </div>
                        </div>

                        <button
                          type="button"
                          onClick={() => setActiveStreamModalPassId(sp.id)}
                          className={`w-full py-2.5 px-3 rounded-xl text-xs font-extrabold flex items-center justify-center gap-1.5 cursor-pointer transition-colors ${
                            isVip
                              ? 'bg-amber-500 hover:bg-amber-400 text-slate-950'
                              : 'bg-purple-700 hover:bg-purple-800 text-white'
                          }`}
                        >
                          <Sparkles className="w-3.5 h-3.5 shrink-0" />
                          <span>
                            {subValid
                              ? tr(language, 'অন্য পেমেন্ট / দেখুন →', 'Watch / UPI QR →', 'देखें / अन्य पेमेंट →')
                              : tr(language, 'UPI QR বা বিস্তারিত দেখুন →', 'More Options / UPI QR →', 'अन्य विकल्प / UPI QR →')}
                          </span>
                        </button>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Payment Receipts & Gmail Alerts for Subscriptions & Payments */}
            {paymentNotifications.length > 0 && (
              <div className="pt-5 border-t border-slate-200 dark:border-slate-800 space-y-3">
                <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
                  <Receipt className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" />
                  <span>
                    {tr(
                      language,
                      `পেমেন্ট ডিটেইলস ও রসিদ ইনবক্স (${paymentNotifications.length})`,
                      `Payment Details & Gmail Receipt Inbox (${paymentNotifications.length})`,
                      `पेमेंट विवरण व Gmail रसीद (${paymentNotifications.length})`
                    )}
                  </span>
                </h3>
                <div className="space-y-2">
                  {paymentNotifications.slice(0, 10).map((pn) => {
                    const isPaid = pn.paymentStatus === 'paid' || pn.paymentStatus === 'approved';
                    const isRejected = pn.paymentStatus === 'rejected';
                    const validity = getValidityDisplayText(
                      language,
                      pn.durationDays,
                      pn.planDuration,
                      pn.expiresAt
                    );
                    return (
                      <button
                        key={pn.id}
                        type="button"
                        onClick={() => {
                          setActiveReceipt(pn);
                          if (!pn.read) onMarkNotificationRead?.(pn.id);
                        }}
                        className="w-full p-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/80 dark:bg-slate-800/50 hover:border-purple-400 text-left flex flex-wrap items-center justify-between gap-2 cursor-pointer transition-colors"
                      >
                        <div className="min-w-0 flex-1 space-y-0.5">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span
                              className={`px-2 py-0.5 text-[10px] font-bold rounded ${
                                isPaid
                                  ? 'bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300'
                                  : isRejected
                                    ? 'bg-rose-100 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300'
                                    : 'bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300'
                              }`}
                            >
                              {isPaid
                                ? tr(language, 'পেমেন্ট সফল', 'Paid', 'सफल')
                                : isRejected
                                  ? tr(language, 'বাতিল', 'Rejected', 'अस्वीकृत')
                                  : pn.approvalPendingFrom === 'shop_owner'
                                    ? tr(language, 'দোকানদার চেকিং বাকি', 'Pending Shop Owner Check', 'दुकानदार जांच बाकी')
                                    : pn.approvalPendingFrom === 'app_owner'
                                      ? tr(language, 'App Owner চেকিং বাকি', 'Pending App Owner Check', 'App Owner जांच बाकी')
                                      : tr(language, 'পেন্ডিং', 'Pending', 'बाकी')}
                            </span>
                            {pn.emailSent && (
                              <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-indigo-700 dark:text-indigo-300">
                                <Mail className="w-3 h-3" /> {tr(language, 'Gmail-এ পাঠানো হয়েছে ✓', 'Gmail Sent ✓', 'Gmail पर भेजा गया ✓')}
                              </span>
                            )}
                          </div>
                          <p className="text-xs font-bold text-slate-900 dark:text-slate-100 truncate">
                            {pn.itemTitle}
                          </p>
                          <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                            {pn.paymentMethod} · {pn.paymentRef}
                            {pn.couponCode ? ` · ${pn.couponCode} (−₹${pn.discountAmount})` : ''}
                            {validity ? ` · ${validity}` : ''}
                          </p>
                        </div>
                        <div className="text-right shrink-0">
                          <p className="text-sm font-black font-mono text-slate-900 dark:text-white">
                            ₹{pn.amountPaid}
                          </p>
                          <p className="text-[10px] font-semibold text-purple-700 dark:text-purple-400">
                            {tr(language, 'বিস্তারিত দেখুন →', 'View Receipt →', 'रसीद देखें →')}
                          </p>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        )}

        {/* Cart Grouped by Shop + Saved Items */}
        {tab === 'cart_saved' && (
          <div className="space-y-6">
            <div className="space-y-3">
              <h2 className="text-lg font-bold text-slate-900 dark:text-slate-100">
                {t(language, 'cart')} ({cartItems.length})
              </h2>
              {cartGroups.length === 0 ? (
                <p className="text-sm text-slate-500 dark:text-slate-400">
                  {tr(language, 'আপনার কার্ট খালি রয়েছে।', 'Your cart is empty.', 'आपका कार्ट खाली है।')}
                </p>
              ) : (
                <div className="space-y-4">
                  {cartGroups.map((group) => (
                    <div
                      key={group.shopId}
                      className="border border-slate-200 dark:border-slate-800 rounded-2xl p-4 space-y-3 bg-slate-50/40 dark:bg-slate-950/40"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-200 dark:border-slate-800">
                        <div>
                          <p className="text-sm font-bold text-slate-900 dark:text-slate-100">
                            {group.shopName}
                          </p>
                          <p className="text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                            {group.items.length}{' '}
                            {tr(language, 'টি পণ্য', 'items', 'आइटम')} ·{' '}
                            {tr(language, 'মোট', 'Subtotal', 'कुल')}: ₹{group.subtotal}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => onOpenShop(group.shopId)}
                          className="px-3.5 py-2 text-xs font-bold text-white bg-blue-700 hover:bg-blue-800 rounded-lg inline-flex items-center gap-1.5 cursor-pointer"
                        >
                          <span>
                            {tr(
                              language,
                              `দোকান চেকআউট (₹${group.subtotal})`,
                              `Checkout Shop (₹${group.subtotal})`,
                              `दुकान चेकआउट (₹${group.subtotal})`
                            )}
                          </span>
                          <ArrowRight className="w-3.5 h-3.5" />
                        </button>
                      </div>

                      <div className="space-y-2">
                        {group.items.map((item) => (
                          <div
                            key={item.id}
                            className="border border-slate-200 dark:border-slate-800 rounded-xl p-3 flex flex-wrap items-center justify-between gap-3 bg-white dark:bg-slate-900"
                          >
                            <div className="flex items-center gap-3 min-w-0 flex-1">
                              <img
                                src={item.imageUrl || FALLBACK_IMG}
                                alt={item.productName}
                                loading="lazy"
                                decoding="async"
                                referrerPolicy="no-referrer"
                                onError={(e) => {
                                  (e.currentTarget as HTMLImageElement).src = FALLBACK_IMG;
                                }}
                                className="w-14 h-14 object-cover rounded-lg bg-slate-100 dark:bg-slate-800 shrink-0"
                              />
                              <div className="min-w-0">
                                <p className="text-sm font-bold text-slate-900 dark:text-slate-100 truncate">
                                  {item.productName}
                                </p>
                                <p className="text-xs font-mono font-semibold tabular-nums text-slate-800 dark:text-slate-200">
                                  ₹{item.price} × {item.quantity} = ₹{item.price * item.quantity}
                                </p>
                              </div>
                            </div>

                            <div className="flex items-center justify-end gap-2 shrink-0">
                              <div className="flex items-center border border-slate-200 dark:border-slate-700 rounded-lg text-slate-800 dark:text-slate-200">
                                <button
                                  type="button"
                                  onClick={() =>
                                    void updateCartItemQtyFirestore(item.id, item.quantity - 1)
                                  }
                                  className="px-2.5 py-1 text-xs font-bold cursor-pointer"
                                >
                                  −
                                </button>
                                <span className="px-2 text-xs font-mono tabular-nums">
                                  {item.quantity}
                                </span>
                                <button
                                  type="button"
                                  onClick={() =>
                                    void updateCartItemQtyFirestore(item.id, item.quantity + 1)
                                  }
                                  className="px-2.5 py-1 text-xs font-bold cursor-pointer"
                                >
                                  +
                                </button>
                              </div>
                              <button
                                type="button"
                                onClick={() => void removeCartItemFirestore(item.id)}
                                className="p-1.5 text-slate-400 hover:text-red-600 dark:hover:text-red-400 cursor-pointer"
                                aria-label={tr(language, 'আইটেম সরান', 'Remove item', 'आइटम हटाएं')}
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="pt-4 border-t border-slate-200 dark:border-slate-800 space-y-3">
              <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">
                {t(language, 'savedItem')} ({savedItems.length})
              </h3>
              {savedItems.length === 0 ? (
                <p className="text-sm text-slate-500 dark:text-slate-400">
                  {tr(
                    language,
                    'এখনো কোনো প্রোডাক্ট বা দোকান সেভ করা হয়নি।',
                    'No saved products or shops yet.',
                    'अभी तक कोई प्रोडक्ट या दुकान सेव नहीं की गई है।'
                  )}
                </p>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {savedItems.map((sv) => (
                    <div
                      key={sv.id}
                      className="border border-slate-200 dark:border-slate-800 rounded-xl p-3 flex items-center justify-between gap-2 bg-white dark:bg-slate-950/40"
                    >
                      <div
                        onClick={() =>
                          onOpenShop(sv.shopId, sv.itemType === 'product' ? sv.itemId : undefined)
                        }
                        className="cursor-pointer min-w-0 flex-1"
                      >
                        <p className="text-xs font-bold text-slate-900 dark:text-slate-100 truncate">
                          {sv.title}
                        </p>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                          {sv.subtitle}
                          {sv.price ? ` · ₹${sv.price}` : ''}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => onToggleSave(sv.itemType, sv.itemId, sv.shopId)}
                        className="p-1.5 text-red-600 dark:text-red-400 cursor-pointer"
                      >
                        <Heart className="w-4 h-4 fill-current" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

        {/* Profile Info + Orders Overview */}
        {tab === 'profile' && (
          <div className="space-y-6">
            <form onSubmit={handleSaveProfile} className="space-y-4">
              <h2 className="text-lg font-bold text-slate-900 dark:text-slate-100">
                {t(language, 'profileInfo')}
              </h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    {t(language, 'nameLabel')}
                  </label>
                  <input
                    type="text"
                    required
                    value={name}
                    onChange={(e) => {
                      dirtyProfileRef.current = true;
                      setName(e.target.value);
                    }}
                    className="w-full px-3.5 py-2.5 text-sm border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    {t(language, 'mobileLabel')}
                  </label>
                  <input
                    type="tel"
                    required
                    maxLength={10}
                    value={mobile}
                    onChange={(e) => {
                      dirtyProfileRef.current = true;
                      setMobile(e.target.value.replace(/\D/g, '').slice(0, 10));
                    }}
                    className="w-full px-3.5 py-2.5 text-sm font-mono border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 rounded-lg"
                  />
                </div>
              </div>
              {user.email && (
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    {tr(language, 'সংযুক্ত Google ইমেইল (স্থায়ী লগইন)', 'Linked Google Email (Permanent Login)', 'लिंक किया गया Google ईमेल')}
                  </label>
                  <input
                    type="text"
                    disabled
                    value={user.email}
                    className="w-full px-3.5 py-2.5 text-sm font-mono bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-500 dark:text-slate-400"
                  />
                </div>
              )}
              <button
                type="submit"
                disabled={saving}
                className="px-5 py-2.5 bg-blue-700 hover:bg-blue-800 text-white text-sm font-semibold rounded-xl cursor-pointer"
              >
                {saving ? '...' : t(language, 'saveChanges')}
              </button>
            </form>

            {/* Mobile No + Password Login Security & Gmail Reset */}
            <div className="pt-6 border-t border-slate-200 dark:border-slate-800 space-y-4">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <h3 className="text-base font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
                    <Lock className="w-4 h-4 text-blue-700 dark:text-blue-400" />
                    {tr(
                      language,
                      'মোবাইল নম্বর ও পাসওয়ার্ড লগইন সুরক্ষা',
                      'Mobile No & Password Login Security',
                      'मोबाइल नंबर और पासवर्ड लॉगिन सुरक्षा'
                    )}
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    {passwordLinked
                      ? tr(
                          language,
                          'আপনার অ্যাকাউন্টে পাসওয়ার্ড সেভ করা আছে। আপনি মোবাইল নম্বর বা Gmail + পাসওয়ার্ড দিয়ে লগইন করতে পারবেন এবং চাইলে পাসওয়ার্ড পরিবর্তন করতে পারবেন।',
                          'Password login is active on your account. You can sign in using your 10-digit Mobile No or Gmail + Password, or update your password below.',
                          'आपके खाते पर पासवर्ड लॉगिन सक्रिय है। आप 10-अंकों के मोबाइल नंबर या Gmail + पासवर्ड से लॉगिन कर सकते हैं।'
                        )
                      : tr(
                          language,
                          'Google সাইন ইন ছাড়াও ১০-সংখ্যার মোবাইল নম্বর ও পাসওয়ার্ড দিয়ে সরাসরি লগইন করতে এখানে পাসওয়ার্ড সেভ করুন।',
                          'Set a password here so you can also sign in anytime with your 10-digit Mobile Number & Password alongside Google Sign-In.',
                          'Google साइन-इन के साथ-साथ अपने 10-अंकों के मोबाइल नंबर और पासवर्ड से लॉगिन करने के लिए यहाँ पासवर्ड सेव करें।'
                        )}
                  </p>
                </div>
                {passwordLinked && (
                  <span className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800 rounded-md">
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    {tr(language, 'পাসওয়ার্ড সক্রিয়', 'Password Active', 'पासवर्ड सक्रिय')}
                  </span>
                )}
              </div>

              {mobile.replace(/\D/g, '').length !== 10 && (
                <div className="p-3 bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 rounded-xl text-xs text-amber-800 dark:text-amber-300">
                  {tr(
                    language,
                    'মোবাইল নম্বর দিয়ে লগইন চালু করতে উপরের প্রোফাইল ফর্মে আপনার ১০-সংখ্যার মোবাইল নম্বর লিখে "Save Changes" দিন।',
                    'Save a 10-digit mobile number in the profile form above so Mobile Number login maps to your account.',
                    'मोबाइल नंबर लॉगिन के लिए ऊपर प्रोफ़ाइल फॉर्म में अपना 10-अंकों का मोबाइल नंबर सेव करें।'
                  )}
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 max-w-xl">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    {tr(language, 'নতুন পাসওয়ার্ড (কমপক্ষে ৬ অক্ষর)', 'New Password (min 6 chars)', 'नया पासवर्ड (कम से कम 6 अक्षर)')}
                  </label>
                  <div className="relative">
                    <input
                      type={secShowPassword ? 'text' : 'password'}
                      value={secPassword}
                      onChange={(e) => {
                        setSecPassword(e.target.value);
                        setSecError('');
                        setSecNotice('');
                      }}
                      placeholder={tr(language, 'নতুন পাসওয়ার্ড লিখুন', 'Enter new password', 'नया पासवर्ड लिखें')}
                      className="w-full px-3.5 py-2 pr-9 text-sm border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 rounded-lg"
                    />
                    <button
                      type="button"
                      onClick={() => setSecShowPassword((v) => !v)}
                      aria-label={tr(language, 'পাসওয়ার্ড দেখান/লুকান', 'Toggle password visibility', 'पासवर्ड दिखाएं/छुपाएं')}
                      className="absolute right-2.5 top-2.5 text-slate-400 hover:text-slate-600 cursor-pointer"
                    >
                      {secShowPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    {tr(language, 'পাসওয়ার্ড নিশ্চিত করুন', 'Confirm Password', 'पासवर्ड की पुष्टि करें')}
                  </label>
                  <input
                    type={secShowPassword ? 'text' : 'password'}
                    value={secConfirm}
                    onChange={(e) => {
                      setSecConfirm(e.target.value);
                      setSecError('');
                      setSecNotice('');
                    }}
                    placeholder={tr(language, 'পুনরায় পাসওয়ার্ড লিখুন', 'Re-enter password', 'पासवर्ड दोबारा लिखें')}
                    className="w-full px-3.5 py-2 text-sm border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 rounded-lg"
                  />
                </div>
              </div>

              {secError && (
                <p className="text-xs font-medium text-red-700 dark:text-red-300 bg-red-50 dark:bg-red-950/60 border border-red-200 dark:border-red-800 rounded-lg px-3 py-2 max-w-xl">
                  {secError}
                </p>
              )}
              {secNotice && (
                <p className="text-xs font-medium text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800 rounded-lg px-3 py-2 max-w-xl">
                  {secNotice}
                </p>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 max-w-xl">
                <button
                  type="button"
                  disabled={secSaving || secResetSending}
                  onClick={async () => {
                    setSecError('');
                    setSecNotice('');
                    if (secPassword.length < 6) {
                      setSecError(
                        tr(
                          language,
                          'পাসওয়ার্ড কমপক্ষে ৬ অক্ষরের হতে হবে।',
                          'Password must be at least 6 characters.',
                          'पासवर्ड कम से कम 6 अक्षरों का होना चाहिए।'
                        )
                      );
                      return;
                    }
                    if (secPassword !== secConfirm) {
                      setSecError(
                        tr(
                          language,
                          'দুটি পাসওয়ার্ড মেলেনি।',
                          'Passwords do not match.',
                          'दोनों पासवर्ड मेल नहीं खाते।'
                        )
                      );
                      return;
                    }
                    setSecSaving(true);
                    try {
                      await saveOrUpdateAccountPassword(secPassword);
                      setPasswordLinked(true);
                      setSecPassword('');
                      setSecConfirm('');
                      setSecNotice(
                        tr(
                          language,
                          'পাসওয়ার্ড স্থায়ীভাবে সেভ হয়েছে! এখন থেকে মোবাইল নম্বর + পাসওয়ার্ড দিয়েও লগইন করতে পারবেন।',
                          'Password saved permanently! You can now sign in with your Mobile No + Password.',
                          'पासवर्ड स्थायी रूप से सेव हो गया! अब आप मोबाइल नंबर + पासवर्ड से भी लॉगिन कर सकते हैं।'
                        )
                      );
                    } catch (err: any) {
                      const code = String(err?.code || '');
                      if (code.includes('requires-recent-login')) {
                        setSecError(
                          tr(
                            language,
                            'নিরাপত্তার জন্য পাসওয়ার্ড পরিবর্তনের আগে আপনার Gmail-এ রিসেট লিংক পাঠিয়ে পরিবর্তন করুন অথবা একবার পুনরায় লগইন করুন।',
                            'For security, please use "Send Gmail Password Reset Link" below or re-sign in once to update your password.',
                            'सुरक्षा के लिए नीचे "Gmail पासवर्ड रीसेट लिंक भेजें" का उपयोग करें या एक बार पुनः लॉगिन करें।'
                          )
                        );
                      } else if (code.includes('operation-not-allowed')) {
                        setSecError(
                          tr(
                            language,
                            'Firebase Authentication-এ Email/Password চালু করা হয়নি।',
                            'Enable Email/Password sign-in in Firebase Console to activate password login.',
                            'Firebase Console में Email/Password साइन-इन चालू करें।'
                          )
                        );
                      } else {
                        setSecError(err?.message || 'Failed to save password');
                      }
                    } finally {
                      setSecSaving(false);
                    }
                  }}
                  className="w-full inline-flex items-center justify-center gap-1.5 px-4 py-2.5 bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 text-xs font-semibold rounded-xl hover:opacity-90 cursor-pointer disabled:opacity-60"
                >
                  <Lock className="w-3.5 h-3.5 shrink-0" />
                  <span>
                    {secSaving
                      ? '...'
                      : passwordLinked
                        ? tr(language, 'পাসওয়ার্ড আপডেট করুন', 'Update Password', 'पासवर्ड अपडेट करें')
                        : tr(language, 'পাসওয়ার্ড সেভ করুন', 'Save Password', 'पासवर्ड सेव करें')}
                  </span>
                </button>

                {(auth.currentUser?.email || user.email) && (
                  <button
                    type="button"
                    disabled={secResetSending || secSaving}
                    onClick={async () => {
                      const targetEmail = auth.currentUser?.email || user.email || '';
                      if (!targetEmail) return;
                      setSecError('');
                      setSecNotice('');
                      setSecResetSending(true);
                      try {
                        await sendGmailPasswordReset(targetEmail);
                        setSecNotice(
                          tr(
                            language,
                            `আপনার Gmail-এ (${targetEmail}) পাসওয়ার্ড রিসেট ভেরিফিকেশন মেসেজ পাঠানো হয়েছে। ইনবক্স/স্প্যাম চেক করুন।`,
                            `Password reset verification email sent to ${targetEmail}. Check your Gmail inbox or spam folder.`,
                            `आपके Gmail (${targetEmail}) पर पासवर्ड रीसेट सत्यापन संदेश भेजा गया है।`
                          )
                        );
                      } catch (err: any) {
                        setSecError(err?.message || 'Failed to send Gmail password reset email');
                      } finally {
                        setSecResetSending(false);
                      }
                    }}
                    className="w-full inline-flex items-center justify-center gap-1.5 px-4 py-2.5 border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-100 text-xs font-semibold rounded-xl hover:bg-slate-50 dark:hover:bg-slate-700 cursor-pointer disabled:opacity-60"
                  >
                    <Mail className="w-3.5 h-3.5 text-blue-700 dark:text-blue-400 shrink-0" />
                    <span>
                      {secResetSending
                        ? '...'
                        : tr(
                            language,
                            'Gmail-এ পাসওয়ার্ড রিসেট লিংক পাঠান',
                            'Send Gmail Reset Link',
                            'Gmail पर रीसेट लिंक भेजें'
                          )}
                    </span>
                  </button>
                )}
              </div>
            </div>

            {/* Active Plan Shortcut right in Account */}
            {!isAppOwner && (
              <div className="pt-6 border-t border-slate-200 dark:border-slate-800">
                <div className="rounded-2xl border border-purple-200 dark:border-purple-800/80 bg-gradient-to-r from-purple-50 via-white to-indigo-50 dark:from-purple-950/40 dark:via-slate-900 dark:to-indigo-950/40 p-4 flex flex-wrap items-center justify-between gap-3">
                  <div className="min-w-0 flex-1 space-y-0.5">
                    <p className="text-sm font-extrabold text-slate-900 dark:text-slate-100 flex items-center gap-2">
                      <Tv className="w-4 h-4 text-purple-700 dark:text-purple-400 shrink-0" />
                      <span>
                        {tr(
                          language,
                          `অ্যাক্টিভ প্ল্যান ও স্ট্রিম কোড (${activePaidSubs.length})`,
                          `Active Plan & Stream Codes (${activePaidSubs.length})`,
                          `एक्टिव प्लान व स्ट्रीम कोड (${activePaidSubs.length})`
                        )}
                      </span>
                    </p>
                    <p className="text-xs text-slate-600 dark:text-slate-300">
                      {tr(
                        language,
                        'পেমেন্টের পর পাওয়া আপনার স্ট্রিমিং অ্যাপ খোলার পাসওয়ার্ড কোড ও ফ্রি লাইভ স্ট্রিম এখানে দেখুন।',
                        'View your paid stream unlock password codes and free live streams here.',
                        'भुगतान के बाद मिले स्ट्रीमिंग पासवर्ड कोड और फ्री लाइव स्ट्रीम यहाँ देखें।'
                      )}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setTab('active_plan')}
                    className="px-4 py-2 rounded-xl bg-purple-700 hover:bg-purple-800 text-white text-xs font-bold cursor-pointer shrink-0"
                  >
                    {tr(language, 'Active Plan দেখুন →', 'View Active Plan →', 'Active Plan देखें →')}
                  </button>
                </div>
              </div>
            )}

            {/* Orders Overview directly in Profile */}
            <div className="pt-6 border-t border-slate-200 dark:border-slate-800 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">
                    {tr(
                      language,
                      `আমার অর্ডার, পেমেন্ট ও ট্র্যাক অর্ডার (${orders.length})`,
                      `My Orders, Payments & Track Order (${orders.length})`,
                      `मेरे ऑर्डर, पेमेंट और ऑर्डर ट्रैक (${orders.length})`
                    )}
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    {tr(
                      language,
                      'Shop Owner অর্ডার কনফার্ম করেছেন কিনা, পেমেন্ট স্ট্যাটাস এবং লাইভ ডেলিভারি ট্র্যাক দেখুন',
                      'Check Shop Owner confirmation, payment verification & live order tracking',
                      'दुकानदार की पुष्टि, पेमेंट सत्यापन और लाइव डिलीवरी ट्रैकिंग देखें'
                    )}
                  </p>
                </div>
                {orders.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setTab('history')}
                    className="text-xs font-semibold text-blue-700 dark:text-blue-400 hover:underline shrink-0 cursor-pointer"
                  >
                    {tr(language, 'সব অর্ডার দেখুন →', 'View All Orders →', 'सभी ऑर्डर देखें →')}
                  </button>
                )}
              </div>

              {orders.length === 0 ? (
                <p className="text-xs text-slate-500 dark:text-slate-400 bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-800 rounded-xl p-4 text-center">
                  {tr(
                    language,
                    'আপনি এখনো কোনো অর্ডার করেননি।',
                    'No orders placed yet.',
                    'आपने अभी तक कोई ऑर्डर नहीं किया है।'
                  )}
                </p>
              ) : (
                <div className="space-y-3">{orders.map((ord, idx) => renderOrderCard(ord, idx))}</div>
              )}
            </div>

            <div className="pt-6 border-t border-slate-200 dark:border-slate-800 space-y-4">
              <div>
                <h3 className="text-base font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
                  <ShieldCheck className="w-4 h-4 text-teal-600 dark:text-teal-400 shrink-0" />
                  <span>
                    {tr(
                      language,
                      'Mycarts নীতিমালা ও যোগাযোগ (৬টি আলাদা পলিসি)',
                      'Mycarts Policies & Contact Us (6 Separate Policies)',
                      'Mycarts नीतियाँ और संपर्क (6 अलग नीतियाँ)'
                    )}
                  </span>
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  {tr(
                    language,
                    '১. Return Policy · ২. Refund Policy · ৩. Privacy Policy · ৪. Disclaimer · ৫. About Us & Contact · ৬. Issue Policy',
                    '1. Return Policy · 2. Refund Policy · 3. Privacy Policy · 4. Disclaimer · 5. About Us & Contact · 6. Issue Policy',
                    '1. रिटर्न पॉलिसी · 2. रिफंड पॉलिसी · 3. प्राइवेसी पॉलिसी · 4. डिस्क्लेमर · 5. हमारे बारे में · 6. शिकायत नीति'
                  )}
                </p>
              </div>
              <PolicyGuideContent
                lang={language}
                activeSection={policySection}
                onSelectSection={setPolicySection}
                audience="both"
              />
            </div>
          </div>
        )}

        {/* Dedicated Support & Issues Tab */}
        {tab === 'issues' && (
          <MyIssuesView
            currentUser={user}
            language={language}
            shops={shops}
          />
        )}

        {/* Dedicated Policies Tab */}
        {tab === 'policies' && (
          <div className="space-y-4">
            <div>
              <h2 className="text-lg font-bold text-slate-900 dark:text-slate-100">
                {tr(
                  language,
                  'Mycarts — সম্পূর্ণ নীতিমালা ও যোগাযোগ',
                  'Mycarts — Policies, Disclaimer & Contact Us',
                  'Mycarts — संपूर्ण नीतियाँ और संपर्क'
                )}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                {tr(
                  language,
                  'কাস্টমার এবং দোকানদার উভয়ের জন্য সহজ পয়েন্ট আকারে সমস্ত নিয়মাবলী',
                  'Detailed point-by-point guide for both Customers and Shop Owners',
                  'ग्राहकों और दुकानदारों दोनों के लिए बिंदुवार स्पष्ट नियम'
                )}
              </p>
            </div>
            <PolicyGuideContent
              lang={language}
              activeSection={policySection}
              onSelectSection={setPolicySection}
              audience="both"
            />
          </div>
        )}

        {/* Delivery Address & Map Location */}
        {tab === 'address' && (
          <form onSubmit={handleSaveProfile} className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2.5">
              <h2 className="text-lg font-bold text-slate-900 dark:text-slate-100">
                {t(language, 'addressLocation')}
              </h2>
              <button
                type="button"
                disabled={addrGpsLoading}
                onClick={() => void handleAutoDetectDeliveryAddress()}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-blue-700 hover:bg-blue-800 dark:bg-blue-600 dark:hover:bg-blue-500 text-white text-xs font-bold shadow-sm cursor-pointer disabled:opacity-60"
              >
                {addrGpsLoading ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
                ) : (
                  <Crosshair className="w-3.5 h-3.5 shrink-0" />
                )}
                <span>
                  {addrGpsLoading
                    ? t(language, 'gpsDetecting')
                    : tr(
                        language,
                        'GPS দিয়ে ঠিকানা ও PIN অটো-ডিটেক্ট করুন',
                        'Auto-Detect Address & PIN via GPS',
                        'GPS से पता व PIN ऑटो-डिटेक्ट करें'
                      )}
                </span>
              </button>
            </div>
            {addrGpsError && (
              <p className="text-xs font-semibold text-rose-600 dark:text-rose-400 bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 rounded-xl px-3 py-2">
                {addrGpsError}
              </p>
            )}
            {addrGpsNotice && (
              <p className="text-xs font-semibold text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800 rounded-xl px-3 py-2 flex items-center gap-1.5">
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                <span>{addrGpsNotice}</span>
              </p>
            )}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  {t(language, 'pinLabel')}
                </label>
                <input
                  type="text"
                  required
                  maxLength={6}
                  value={pinCode}
                  onChange={(e) => {
                    dirtyProfileRef.current = true;
                    setPinCode(e.target.value.replace(/\D/g, '').slice(0, 6));
                  }}
                  className="w-full px-3.5 py-2.5 text-sm font-mono border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  {t(language, 'areaLabel')}
                </label>
                <input
                  type="text"
                  required
                  value={areaName}
                  onChange={(e) => {
                    dirtyProfileRef.current = true;
                    setAreaName(e.target.value);
                  }}
                  className="w-full px-3.5 py-2.5 text-sm border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 rounded-lg"
                />
              </div>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                {t(language, 'addressLabel')}
              </label>
              <input
                type="text"
                required
                value={address}
                onChange={(e) => {
                  dirtyProfileRef.current = true;
                  setAddress(e.target.value);
                }}
                className="w-full px-3.5 py-2.5 text-sm border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 rounded-lg"
              />
            </div>
            <MapLocationWidget
              language={language}
              lat={coords.lat}
              lng={coords.lng}
              address={address || `${areaName}${pinCode ? `, PIN ${pinCode}` : ''}`}
              interactive={true}
              onChange={(nextCoords) => {
                dirtyProfileRef.current = true;
                setCoords(nextCoords);
              }}
              onLocationDetected={applyDetectedDeliveryLocation}
              heightClass="h-56"
              gpsButtonLabel={t(language, 'useCurrentLocation')}
              directionsLabel={t(language, 'getDirections')}
            />
            <button
              type="submit"
              disabled={saving}
              className="px-5 py-2.5 bg-blue-700 hover:bg-blue-800 text-white text-sm font-semibold rounded-xl cursor-pointer"
            >
              {saving ? '...' : t(language, 'saveChanges')}
            </button>
          </form>
        )}

        {/* Language & Day/Night Theme */}
        {tab === 'language' && (
          <div className="space-y-6">
            <div className="space-y-3">
              <div>
                <h2 className="text-lg font-bold text-slate-900 dark:text-slate-100">
                  {tr(
                    language,
                    'অ্যাপ থিম: ডে মোড / নাইট মোড',
                    'App Appearance: Day / Night Mode',
                    'ऐप थीम: डे मोड / नाइट मोड'
                  )}
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  {tr(
                    language,
                    'পুরো অ্যাপ এবং লগইন পেজ আপনার পছন্দমতো দিনের সাদা বা রাতের ডার্ক মোডে চালান।',
                    'Switch the entire app between bright Day Mode and eye-friendly Night Mode.',
                    'पूरे ऐप और लॉगिन पेज को अपनी पसंद के डे या नाइट मोड में चलाएं।'
                  )}
                </p>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <button
                  type="button"
                  onClick={() => {
                    onThemeChange('light');
                    setNotice(
                      tr(
                        language,
                        'ডে মোড (Day Mode) চালু হয়েছে',
                        'Switched to Day Mode',
                        'डे मोड चालू हो गया'
                      )
                    );
                  }}
                  className={`p-4 rounded-xl border text-left transition-colors flex items-center gap-3 cursor-pointer ${
                    theme === 'light'
                      ? 'bg-amber-50 dark:bg-amber-950/40 border-amber-500 text-slate-900 dark:text-amber-100 ring-2 ring-amber-400/20'
                      : 'bg-white dark:bg-slate-950/60 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                  }`}
                >
                  <div className="w-10 h-10 rounded-xl bg-amber-100 dark:bg-amber-900/50 text-amber-600 dark:text-amber-300 flex items-center justify-center shrink-0">
                    <Sun className="w-5 h-5" />
                  </div>
                  <div className="min-w-0">
                    <p className="text-sm font-bold">
                      {tr(language, 'ডে মোড (Day Mode)', 'Day Mode (Light)', 'डे मोड (Day Mode)')}
                    </p>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                      {tr(
                        language,
                        'উজ্জ্বল সাদা ব্যাকগ্রাউন্ড',
                        'Bright & crisp daylight theme',
                        'उज्ज्वल सफेद बैकग्राउंड (दिन के लिए)'
                      )}
                    </p>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    onThemeChange('dark');
                    setNotice(
                      tr(
                        language,
                        'নাইট মোড (Night Mode) চালু হয়েছে',
                        'Switched to Night Mode',
                        'नाइट मोड चालू हो गया'
                      )
                    );
                  }}
                  className={`p-4 rounded-xl border text-left transition-colors flex items-center gap-3 cursor-pointer ${
                    theme === 'dark'
                      ? 'bg-indigo-950/70 border-indigo-500 text-white ring-2 ring-indigo-500/30'
                      : 'bg-white dark:bg-slate-950/60 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                  }`}
                >
                  <div className="w-10 h-10 rounded-xl bg-indigo-100 dark:bg-indigo-900/60 text-indigo-700 dark:text-indigo-300 flex items-center justify-center shrink-0">
                    <Moon className="w-5 h-5" />
                  </div>
                  <div className="min-w-0">
                    <p className="text-sm font-bold">
                      {tr(language, 'নাইট মোড (Night Mode)', 'Night Mode (Dark)', 'नाइट मोड (Night Mode)')}
                    </p>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                      {tr(
                        language,
                        'রাতের জন্য চোখের আরামদায়ক ডার্ক মোড',
                        'Low-glare dark mode for night',
                        'रात के लिए आंखों को आरामदायक डार्क मोड'
                      )}
                    </p>
                  </div>
                </button>
              </div>
            </div>

            <div className="pt-5 border-t border-slate-200 dark:border-slate-800 space-y-3">
              <div>
                <h2 className="text-lg font-bold text-slate-900 dark:text-slate-100">
                  {t(language, 'languageSetting')}
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  {tr(
                    language,
                    'বাংলা, ইংরেজি ও হিন্দিসহ ভারতের সব রাজ্যের ভাষা বেছে নিন',
                    'Select Bengali, English, Hindi or any Indian state language',
                    'बांग्ला, अंग्रेज़ी, हिंदी सहित भारत के सभी राज्यों की भाषा चुनें'
                  )}
                </p>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5 max-h-[420px] overflow-y-auto pr-1">
                {INDIAN_LANGUAGES.map((opt) => (
                  <button
                    key={opt.code}
                    type="button"
                    onClick={async () => {
                      onLanguageChange(opt.code);
                      try {
                        const updated = await updateMyProfile(user.id, { language: opt.code });
                        onUserUpdated(updated);
                        setNotice(
                          tr(
                            opt.code,
                            'ভাষা সফলভাবে পরিবর্তন হয়েছে',
                            'Language updated',
                            'भाषा सफलतापूर्वक बदल दी गई है'
                          )
                        );
                      } catch {
                        // Local language state still persists
                      }
                    }}
                    className={`p-3.5 rounded-xl border text-left transition-colors cursor-pointer ${
                      language === opt.code
                        ? 'bg-blue-50 dark:bg-blue-950/60 border-blue-700 dark:border-blue-500 text-blue-900 dark:text-blue-200 ring-1 ring-blue-600/20'
                        : 'bg-white dark:bg-slate-950/60 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-sm font-bold">{opt.label}</p>
                      <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                        {opt.englishName}
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 truncate">
                      {opt.states}
                    </p>
                  </button>
                ))}
              </div>
            </div>
          </div>
        )}
      </div>

      {config && (
        <StreamPassModal
          pass={modalStreamPass}
          subscription={modalStreamPass ? streamSubByPassId.get(modalStreamPass.id) : undefined}
          allPasses={streamPasses}
          allSubscriptions={streamSubs}
          config={config}
          user={user}
          coupons={coupons}
          initialCouponCode={planAppliedCoupon?.code || undefined}
          language={language}
          onClose={() => setActiveStreamModalPassId(null)}
          onOpenActivePlan={!isAppOwner ? () => setTab('active_plan') : undefined}
          onSwitchPass={(id) => setActiveStreamModalPassId(id)}
        />
      )}

      <PaymentReceiptModal
        language={language}
        receipt={activeReceipt}
        onClose={() => setActiveReceipt(null)}
      />

      <IssueReportModal
        isOpen={reportModalOpen}
        onClose={() => setReportModalOpen(false)}
        currentUser={user}
        language={language}
        shops={shops}
        defaultCategory={reportModalShopId ? 'shop_order' : 'payment'}
        defaultOrderId={reportModalOrderId}
        defaultUtr={reportModalUtr}
        defaultAmount={reportModalAmount}
        defaultTargetRole={reportModalTargetRole}
        defaultShopId={reportModalShopId}
        defaultShopName={reportModalShopName}
      />
    </div>
  );
};

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { pickLocalized, t, tr } from '../i18n';
import { decodeUpiQrFromFile } from '../utils/qrScannerLink';
import { compressMediaForCloud } from '../utils/imageCompress';
import {
  createCouponFirestore,
  createOfferFirestore,
  createProductFirestore,
  createShopFirestore,
  DEFAULT_LIVE_RAZORPAY_KEY_ID,
  deleteCouponFirestore,
  deleteOfferFirestore,
  deleteProductFirestore,
  getShopSecret,
  hasPasswordProviderLinked,
  redeemCouponFirestore,
  saveOrUpdateAccountPassword,
  toggleCouponFirestore,
  updateOrderByShopFirestore,
  updateProductFirestore,
  updateShopFirestore,
} from '../services/firestoreDb';
import { auth } from '../firebaseConfig';
import {
  computeCouponExpirationIso,
  evaluateCouponForShopFee,
  formatCouponUsageLabel,
  formatCouponValidityLabel,
  formatCouponValueLabel,
} from '../utils/couponUtils';
import { validateUpiUtr } from '../utils/utrValidator';
import type {
  AppConfig,
  Coupon,
  CouponDiscountType,
  HighlightOffer,
  Language,
  Order,
  OrderStatus,
  PaymentGatewayMode,
  PaymentNotification,
  Product,
  Shop,
  ShopCategory,
  SupportOfficer,
  UserProfile,
} from '../types';
import { MapLocationWidget } from './MapLocationWidget';
import { FlipkartOrderTracker } from './FlipkartOrderTracker';
import { FlipkartPaymentGateway } from './FlipkartPaymentGateway';
import { PanelSignInGate } from './PanelSignInGate';
import { PaymentReceiptModal } from './PaymentReceiptModal';
import { notifyPaymentEvent } from '../utils/paymentNotifications';
import {
  configureServerRazorpay,
  createServerRazorpayOrder,
  fetchRazorpayKeyStatus,
  openRazorpayCheckout,
  testRazorpayCredentials,
  type RazorpayKeyMethodsStatus,
} from '../utils/razorpayCheckout';
import {
  PolicyGuideContent,
  formatDurationCompact,
  formatWhatsAppUrl,
  formatWindowLabel,
} from './PolicyGuideContent';
import {
  Store,
  Plus,
  Sparkles,
  Package,
  MapPin,
  Upload,
  CheckCircle2,
  Trash2,
  Navigation,
  Eye,
  EyeOff,
  Phone,
  Headphones,
  Briefcase,
  Copy,
  Check,
  Ban,
  CalendarClock,
  QrCode,
  FileText,
  Smartphone,
  RotateCcw,
  IndianRupee,
  MessageCircle,
  ShieldCheck,
  AlertTriangle,
  Edit3,
  CreditCard,
  TicketPercent,
  Power,
  Lock,
  X,
} from 'lucide-react';

interface ShopOwnerPanelProps {
  language: Language;
  user: UserProfile;
  config: AppConfig;
  shops: Shop[];
  products: Product[];
  offers: HighlightOffer[];
  orders: Order[];
  coupons: Coupon[];
  supportOfficers: SupportOfficer[];
  unlocked?: boolean;
  onUnlockChange?: (unlocked: boolean, verifiedUid?: string) => void;
  onPrepareShopRegister?: () => void;
  onRegisteredUser?: (profile: UserProfile) => void;
  onBack: () => void;
}

const FALLBACK_PROD_IMG = '/src/assets/images/hero_velo_market_1795271862191.jpg';
const FALLBACK_OFFER_IMG = '/src/assets/images/offer_electronics_deals_1795267060542.jpg';

export const ShopOwnerPanel: React.FC<ShopOwnerPanelProps> = ({
  language,
  user,
  config,
  shops,
  products: allProducts,
  offers: allOffers,
  orders: allOrders,
  coupons: allCoupons,
  supportOfficers,
  unlocked,
  onUnlockChange,
  onPrepareShopRegister,
  onRegisteredUser,
  onBack,
}) => {
  const [localUnlocked, setLocalUnlocked] = useState(false);
  const panelUnlocked = unlocked !== undefined ? unlocked : localUnlocked;
  const setPanelUnlocked = (next: boolean, verifiedUid?: string) => {
    setLocalUnlocked(next);
    onUnlockChange?.(next, verifiedUid);
  };
  const [showShopPwdBox, setShowShopPwdBox] = useState(false);
  const [shopPwdLinked, setShopPwdLinked] = useState(() => hasPasswordProviderLinked(auth.currentUser));
  const [shopPwdInput, setShopPwdInput] = useState('');
  const [shopPwdSaving, setShopPwdSaving] = useState(false);

  const myShops = useMemo(
    () => shops.filter((s) => s.ownerUserId === user.id),
    [shops, user.id]
  );
  const shop = myShops[0] || null;

  const products = useMemo(
    () => (shop ? allProducts.filter((p) => p.shopId === shop.id) : []),
    [allProducts, shop]
  );
  const offers = useMemo(
    () => (shop ? allOffers.filter((o) => o.shopId === shop.id) : []),
    [allOffers, shop]
  );
  const orders = useMemo(
    () =>
      (shop ? allOrders.filter((o) => o.shopId === shop.id) : []).sort((a, b) =>
        b.createdAt.localeCompare(a.createdAt)
      ),
    [allOrders, shop]
  );
  const shopCoupons = useMemo(
    () => (shop ? allCoupons.filter((c) => c.shopId === shop.id) : []),
    [allCoupons, shop]
  );

  const dirtyShopRef = useRef(false);
  const [activeTab, setActiveTab] = useState<
    'orders' | 'products' | 'offers' | 'coupons' | 'settings' | 'support' | 'policies'
  >('orders');
  const [error, setError] = useState('');
  const [successMsg, setSuccessMsg] = useState('');

  // Card saving states
  const [regSaving, setRegSaving] = useState(false);
  const [basicSaving, setBasicSaving] = useState(false);
  const [basicSuccess, setBasicSuccess] = useState('');
  const [basicError, setBasicError] = useState('');
  const [deliverySaving, setDeliverySaving] = useState(false);
  const [deliverySuccess, setDeliverySuccess] = useState('');
  const [deliveryError, setDeliveryError] = useState('');
  const [gatewaySaving, setGatewaySaving] = useState(false);
  const [gatewaySuccess, setGatewaySuccess] = useState('');
  const [gatewayError, setGatewayError] = useState('');
  const [shopRzpTesting, setShopRzpTesting] = useState(false);
  const [shopRzpTestResult, setShopRzpTestResult] = useState<{ ok: boolean; msg: string } | null>(null);
  const [upiSaving, setUpiSaving] = useState(false);
  const [upiSuccess, setUpiSuccess] = useState('');
  const [upiError, setUpiError] = useState('');

  // Registration & Setup Form State
  const [termsAccepted, setTermsAccepted] = useState(false);
  const [onboardingMode, setOnboardingMode] = useState<'self' | 'employee'>('self');
  const [employeeName, setEmployeeName] = useState('');
  const [feePaidNow, setFeePaidNow] = useState(true);

  const medicineEnabled = config?.medicineEnabled !== false;
  const [shopName, setShopName] = useState('');
  const [category, setCategory] = useState<ShopCategory>('grocery');

  useEffect(() => {
    if (!medicineEnabled && !shop && (category === 'pharmacy' || category === 'clinic')) {
      setCategory('grocery');
    }
  }, [medicineEnabled, shop, category]);

  const [pinCode, setPinCode] = useState(user.pinCode || '');
  const [areaName, setAreaName] = useState(user.areaName || '');
  const [address, setAddress] = useState(user.address || '');
  const [phone, setPhone] = useState(user.mobile || '');
  const [whatsappNumber, setWhatsappNumber] = useState(user.mobile || '');
  const [refundPolicyNote, setRefundPolicyNote] = useState('');
  const [hours, setHours] = useState('');
  const [isOpen, setIsOpen] = useState(true);
  const [hasHomeDelivery, setHasHomeDelivery] = useState(true);
  const [deliveryCharge, setDeliveryCharge] = useState(20);
  const [deliveryTerms, setDeliveryTerms] = useState('');
  const [codEnabled, setCodEnabled] = useState(true);
  const [onlineUpiEnabled, setOnlineUpiEnabled] = useState(true);
  const [paymentGatewayMode, setPaymentGatewayMode] = useState<PaymentGatewayMode>('upi_qr');
  const [shopRazorpayKeyId, setShopRazorpayKeyId] = useState('');
  const [shopRazorpayKeySecret, setShopRazorpayKeySecret] = useState('');
  const [showShopRzpSecret, setShowShopRzpSecret] = useState(false);
  const [shopRzpStatus, setShopRzpStatus] = useState<RazorpayKeyMethodsStatus>({
    checked: false,
    upiEnabled: false,
    gpayEnabled: false,
    cardEnabled: false,
  });
  const [upiId, setUpiId] = useState('');
  const [upiPayeeName, setUpiPayeeName] = useState('');
  const [phonePeNumber, setPhonePeNumber] = useState('');
  const [merchantCode, setMerchantCode] = useState('');
  const [merchantDocumentType, setMerchantDocumentType] = useState('PhonePe Business MID');
  const [merchantDocumentNumber, setMerchantDocumentNumber] = useState('');
  const [registrationPaymentRef, setRegistrationPaymentRef] = useState('');
  const [regPayError, setRegPayError] = useState('');
  const [regRazorpayLoading, setRegRazorpayLoading] = useState(false);
  const [regFeePayMethod, setRegFeePayMethod] = useState<'razorpay' | 'upi_qr'>(
    config.ownerPaymentGateway === 'upi_qr' ? 'upi_qr' : 'razorpay'
  );
  const [qrLinkStatus, setQrLinkStatus] = useState('');
  const [qrImageUrl, setQrImageUrl] = useState('');
  const [coords, setCoords] = useState({ lat: user.lat || 22.5726, lng: user.lng || 88.3526 });

  // New Product State
  const [prodName, setProdName] = useState('');
  const [prodDesc, setProdDesc] = useState('');
  const [prodPrice, setProdPrice] = useState('');
  const [prodMrp, setProdMrp] = useState('');
  const [prodDiscount, setProdDiscount] = useState('');
  const [prodReturnable, setProdReturnable] = useState(true);
  const [prodReturnWindowHours, setProdReturnWindowHours] = useState(72);
  const [prodCancelable, setProdCancelable] = useState(true);
  const [prodReturnNote, setProdReturnNote] = useState('');
  const [prodImage, setProdImage] = useState(FALLBACK_PROD_IMG);
  const [prodAdding, setProdAdding] = useState(false);

  // Inline Edit Product Policy State
  const [editingProdId, setEditingProdId] = useState<string>('');
  const [editProdDraft, setEditProdDraft] = useState<{
    name: string;
    description: string;
    price: string;
    mrp: string;
    discountLabel: string;
    returnable: boolean;
    returnWindowHours: number;
    cancelable: boolean;
    returnPolicyNote: string;
  }>({
    name: '',
    description: '',
    price: '',
    mrp: '',
    discountLabel: '',
    returnable: true,
    returnWindowHours: 72,
    cancelable: true,
    returnPolicyNote: '',
  });
  const [refundRefDrafts, setRefundRefDrafts] = useState<Record<string, string>>({});

  // New Boost Offer State
  const [offerTitle, setOfferTitle] = useState('');
  const [offerText, setOfferText] = useState('');
  const [offerPaymentRef, setOfferPaymentRef] = useState('');
  const [offerPayError, setOfferPayError] = useState('');
  const [offerSubmitting, setOfferSubmitting] = useState(false);
  const [offerRazorpayLoading, setOfferRazorpayLoading] = useState(false);
  const [paymentReceipt, setPaymentReceipt] = useState<PaymentNotification | null>(null);
  const [offerPayMethod, setOfferPayMethod] = useState<'razorpay' | 'upi_qr'>(
    config.ownerPaymentGateway === 'upi_qr' ? 'upi_qr' : 'razorpay'
  );
  const [offerMediaType, setOfferMediaType] = useState<'image' | 'video'>('image');
  const [offerMediaUrl, setOfferMediaUrl] = useState(FALLBACK_PROD_IMG);

  // App Owner Coupon States (for Shop Registration Fee & Offer Boost Fee)
  const [regCouponInput, setRegCouponInput] = useState('');
  const [regAppliedCoupon, setRegAppliedCoupon] = useState<Coupon | null>(null);
  const [regCouponError, setRegCouponError] = useState('');
  const [offerCouponInput, setOfferCouponInput] = useState('');
  const [offerAppliedCoupon, setOfferAppliedCoupon] = useState<Coupon | null>(null);
  const [offerCouponError, setOfferCouponError] = useState('');

  // New Shop Coupon State
  const [couponCode, setCouponCode] = useState('');
  const [couponTitle, setCouponTitle] = useState('');
  const [couponProductId, setCouponProductId] = useState('');
  const [couponType, setCouponType] = useState<CouponDiscountType>('fixed_price');
  const [couponValue, setCouponValue] = useState('199');
  const [couponMinOrder, setCouponMinOrder] = useState('0');
  const [couponMaxDiscount, setCouponMaxDiscount] = useState('100');
  const [couponValidDays, setCouponValidDays] = useState('7');
  const [couponMaxUses, setCouponMaxUses] = useState('25');
  const [couponSaving, setCouponSaving] = useState(false);

  const [mediaUploading, setMediaUploading] = useState<false | 'qr' | 'product' | 'offer'>(false);
  const [copiedOrderUtr, setCopiedOrderUtr] = useState<string>('');
  const [trackingDrafts, setTrackingDrafts] = useState<
    Record<
      string,
      {
        orderStatus?: OrderStatus;
        deliveryEta?: string;
        deliveryDate?: string;
        trackingNote?: string;
      }
    >
  >({});

  const effectivePin = (shop?.pinCode || pinCode || user.pinCode || '').replace(/\D/g, '').slice(0, 6);
  const allEmployees = useMemo(
    () => supportOfficers.filter((s) => s.isActive !== false),
    [supportOfficers]
  );
  const areaEmployees = useMemo(
    () => (effectivePin.length === 6 ? allEmployees.filter((e) => e.pinCode === effectivePin) : []),
    [allEmployees, effectivePin]
  );

  const regFeeEval = useMemo(() => {
    if (!regAppliedCoupon) return null;
    return evaluateCouponForShopFee(
      allCoupons,
      regAppliedCoupon.code,
      config.shopRegistrationFee,
      language,
      'shop_registration'
    );
  }, [regAppliedCoupon, allCoupons, config.shopRegistrationFee, language]);

  const activeRegCoupon = regFeeEval && regFeeEval.ok ? regFeeEval.coupon : null;
  const effectiveRegFee = regFeeEval && regFeeEval.ok ? regFeeEval.finalAmount : config.shopRegistrationFee;
  const regDiscountAmount = regFeeEval && regFeeEval.ok ? regFeeEval.discountAmount : 0;

  const offerFeeEval = useMemo(() => {
    if (!offerAppliedCoupon) return null;
    return evaluateCouponForShopFee(
      allCoupons,
      offerAppliedCoupon.code,
      config.offerBoostFee,
      language,
      'offer_boost'
    );
  }, [offerAppliedCoupon, allCoupons, config.offerBoostFee, language]);

  const activeOfferCoupon = offerFeeEval && offerFeeEval.ok ? offerFeeEval.coupon : null;
  const effectiveOfferFee = offerFeeEval && offerFeeEval.ok ? offerFeeEval.finalAmount : config.offerBoostFee;
  const offerDiscountAmount = offerFeeEval && offerFeeEval.ok ? offerFeeEval.discountAmount : 0;

  const syncShopToForm = (s: Shop) => {
    setShopName(pickLocalized(s.nameI18n, s.name, language));
    setCategory(s.category);
    setPinCode(s.pinCode);
    setAreaName(pickLocalized(s.areaNameI18n, s.areaName, language));
    setAddress(pickLocalized(s.addressI18n, s.address, language));
    setPhone(s.phone);
    setWhatsappNumber(s.whatsappNumber || s.phone || '');
    setRefundPolicyNote(pickLocalized(s.refundPolicyNoteI18n, s.refundPolicyNote, language));
    setHours(s.hours);
    setIsOpen(s.isOpen);
    setHasHomeDelivery(s.hasHomeDelivery);
    setDeliveryCharge(s.deliveryCharge);
    setDeliveryTerms(pickLocalized(s.deliveryTermsI18n, s.deliveryTerms, language));
    setCodEnabled(s.codEnabled);
    setOnlineUpiEnabled(s.onlineUpiEnabled);
    setPaymentGatewayMode(s.paymentGatewayMode || 'upi_qr');
    setShopRazorpayKeyId(s.razorpayKeyId || '');
    setUpiId(s.upiId);
    setUpiPayeeName(s.upiPayeeName || s.name || '');
    setPhonePeNumber(s.phonePeNumber || '');
    setMerchantCode(s.merchantCode || '');
    setMerchantDocumentType(s.merchantDocumentType || 'PhonePe Business MID');
    setMerchantDocumentNumber(s.merchantDocumentNumber || '');
    setQrImageUrl(s.qrImageUrl);
    setCoords({ lat: s.lat, lng: s.lng });
  };

  useEffect(() => {
    if (shop && !dirtyShopRef.current) {
      syncShopToForm(shop);
    }
  }, [shop, language]);

  useEffect(() => {
    if (config.ownerPaymentGateway === 'upi_qr') {
      setRegFeePayMethod('upi_qr');
      setOfferPayMethod('upi_qr');
    } else if (config.ownerPaymentGateway === 'razorpay') {
      setRegFeePayMethod('razorpay');
      setOfferPayMethod('razorpay');
    }
  }, [config.ownerPaymentGateway]);

  useEffect(() => {
    let active = true;
    const key = shopRazorpayKeyId.trim();
    if (!/^rzp_(test|live)_[A-Za-z0-9]+$/.test(key)) {
      setShopRzpStatus({ checked: false, upiEnabled: false, gpayEnabled: false, cardEnabled: false });
      return;
    }
    fetchRazorpayKeyStatus(key).then((st) => {
      if (active) setShopRzpStatus(st);
    });
    return () => {
      active = false;
    };
  }, [shopRazorpayKeyId]);

  const handleMediaFileCompress = async (
    file: File,
    target: 'qr' | 'product' | 'offer',
    onLoad: (dataUrl: string, kind: 'image' | 'video') => void
  ) => {
    setError('');
    setMediaUploading(target);
    try {
      const compressed = await compressMediaForCloud(file, {
        preserveCrisp: target === 'qr',
        maxDim: target === 'qr' ? 960 : 1200,
        maxChars: 360000,
      });
      onLoad(compressed.dataUrl, compressed.mediaType);
    } catch (err: any) {
      setError(
        err?.message ||
          tr(
            language,
            'ফাইল প্রসেস করা যায়নি। ছোট ছবি বা HTTPS লিংক দিন।',
            'Could not process media file. Try a smaller image or HTTPS URL.',
            'मीडिया फ़ाइल प्रोसेस नहीं हो सकी।'
          )
      );
    } finally {
      setMediaUploading(false);
    }
  };

  const handleShopQrUpload = async (file: File) => {
    dirtyShopRef.current = true;
    setQrLinkStatus('');
    const decoded = await decodeUpiQrFromFile(file);
    if (decoded && decoded.upiId) {
      setUpiId(decoded.upiId);
      if (decoded.payeeName) setUpiPayeeName(decoded.payeeName);
      if (decoded.merchantCode) setMerchantCode(decoded.merchantCode);
      setQrLinkStatus(
        tr(
          language,
          `স্ক্যানার অটো-লিঙ্ক হয়েছে: ${decoded.upiId}${decoded.payeeName ? ` (${decoded.payeeName})` : ''}`,
          `Scanner auto-linked: ${decoded.upiId}${decoded.payeeName ? ` (${decoded.payeeName})` : ''}`,
          `स्कैनर ऑटो-लिंक हुआ: ${decoded.upiId}${decoded.payeeName ? ` (${decoded.payeeName})` : ''}`
        )
      );
    } else {
      setQrLinkStatus(
        tr(
          language,
          'QR ছবি আপলোড হয়েছে। নিচের ঘরে দোকানের UPI ID ও Payee Name মিলিয়ে নিন।',
          'QR uploaded. Please verify Shop UPI ID & Payee Name below.',
          'QR इमेज अपलोड हो गई। नीचे दुकान की UPI ID और Payee Name जांच लें।'
        )
      );
    }
    await handleMediaFileCompress(file, 'qr', (url) => setQrImageUrl(url));
  };

  const handleRegisterShop = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSuccessMsg('');
    if (!termsAccepted) {
      setError(
        tr(
          language,
          'অনুগ্রহ করে শর্তাবলি মেনে টিক চিহ্ন দিন।',
          'Please accept the Merchant Terms & Privacy Policy.',
          'कृपया नियम और शर्तों को स्वीकार करें।'
        )
      );
      return;
    }
    const cleanPin = pinCode.replace(/\D/g, '').slice(0, 6);
    if (cleanPin.length !== 6) {
      setError(tr(language, 'সঠিক ৬ সংখ্যার PIN কোড দিন।', 'Enter a valid 6-digit PIN code.', 'सही 6 अंकों का PIN कोड दर्ज करें।'));
      return;
    }
    setRegSaving(true);
    try {
      const created = await createShopFirestore(user, {
        name: shopName.trim(),
        nameI18n: { [language]: shopName.trim() },
        category,
        pinCode: cleanPin,
        areaName: areaName.trim() || `PIN ${cleanPin}`,
        areaNameI18n: { [language]: areaName.trim() || `PIN ${cleanPin}` },
        address: address.trim(),
        addressI18n: { [language]: address.trim() },
        phone: phone.trim(),
        whatsappNumber: whatsappNumber.trim() || phone.trim(),
        refundPolicyNote: refundPolicyNote.trim() || undefined,
        refundPolicyNoteI18n: refundPolicyNote.trim() ? { [language]: refundPolicyNote.trim() } : undefined,
        hours: hours.trim() || '09:00 AM - 09:30 PM',
        isOpen: true,
        hasHomeDelivery,
        deliveryCharge: Number(deliveryCharge || 0),
        deliveryTerms: deliveryTerms.trim(),
        deliveryTermsI18n: deliveryTerms.trim() ? { [language]: deliveryTerms.trim() } : undefined,
        codEnabled,
        onlineUpiEnabled,
        paymentGatewayMode,
        razorpayKeyId: shopRazorpayKeyId.trim() || undefined,
        ...(shopRazorpayKeySecret.trim() ? { razorpayKeySecret: shopRazorpayKeySecret.trim() } : {}),
        upiId: upiId.trim(),
        upiPayeeName: upiPayeeName.trim() || shopName.trim(),
        phonePeNumber: phonePeNumber.trim() || undefined,
        merchantCode: merchantCode.trim() || undefined,
        merchantDocumentType: merchantDocumentType.trim() || undefined,
        merchantDocumentNumber: merchantDocumentNumber.trim() || undefined,
        merchantVerified: false,
        qrImageUrl,
        lat: coords.lat,
        lng: coords.lng,
        registrationFeePaid: feePaidNow || Boolean(registrationPaymentRef.trim()),
        registrationFeeAmount: effectiveRegFee,
        registrationPaymentRef: registrationPaymentRef.trim(),
        couponCode: activeRegCoupon?.code,
        originalFeeAmount: activeRegCoupon ? config.shopRegistrationFee : undefined,
        discountAmount: activeRegCoupon ? regDiscountAmount : undefined,
        termsAcceptedAt: new Date().toISOString(),
        onboardingBy:
          onboardingMode === 'employee'
            ? `Employee: ${employeeName.trim() || 'Field Officer'}`
            : 'Self',
        ownerEmail: user.email || auth.currentUser?.email || undefined,
        approvalStatus: 'pending',
      });
      if (shopRazorpayKeyId.trim() && shopRazorpayKeySecret.trim()) {
        void configureServerRazorpay({
          scope: 'shop',
          shopId: created.id,
          keyId: shopRazorpayKeyId.trim(),
          keySecret: shopRazorpayKeySecret.trim(),
          verifyNow: false,
        }).catch(() => {});
      }
      if (activeRegCoupon) {
        await redeemCouponFirestore(activeRegCoupon.id).catch(() => {});
        setRegAppliedCoupon(null);
        setRegCouponInput('');
      }
      const isRzpPaid = registrationPaymentRef.trim().startsWith('pay_') || effectiveRegFee <= 0;
      void notifyPaymentEvent({
        language,
        recipientUid: user.id,
        recipientEmail: user.email || auth.currentUser?.email || undefined,
        recipientName: shopName.trim() || user.name,
        category: 'shop_registration',
        itemTitle: shopName.trim(),
        originalAmount: config.shopRegistrationFee,
        discountAmount: regDiscountAmount,
        couponCode: activeRegCoupon?.code,
        amountPaid: effectiveRegFee,
        paymentMethod: isRzpPaid ? (effectiveRegFee <= 0 ? 'Free Coupon' : 'Razorpay Live') : 'UPI / QR',
        paymentRef: registrationPaymentRef.trim() || created.id,
        paymentStatus: isRzpPaid ? 'paid' : 'checking',
        approvalPendingFrom: isRzpPaid ? 'none' : 'app_owner',
      }).then((rec) => setPaymentReceipt(rec));
      dirtyShopRef.current = false;
      syncShopToForm(created);
      setShopRazorpayKeySecret('');
      setSuccessMsg(
        tr(
          language,
          '🎉 দোকান সফলভাবে ক্লাউড ডাটাবেসে স্থায়ীভাবে রেজিস্ট্রেশন হয়েছে! App Owner বা এলাকার কর্মচারীর অনুমোদনের অপেক্ষায়।',
          '🎉 Shop registered permanently in Cloud Firestore! Pending App Owner / Area Officer approval.',
          '🎉 दुकान स्थायी रूप से पंजीकृत हो गई! App Owner / कर्मचारी की अनुमति की प्रतीक्षा है।'
        )
      );
    } catch (err: any) {
      setError(err?.message || 'Registration failed.');
    } finally {
      setRegSaving(false);
    }
  };

  const handleSaveShopBasicInfo = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!shop) return;
    setBasicSaving(true);
    setBasicSuccess('');
    setBasicError('');
    try {
      await updateShopFirestore(shop.id, user.id, {
        name: shopName.trim(),
        nameI18n: { [language]: shopName.trim() },
        category,
        pinCode: pinCode.replace(/\D/g, '').slice(0, 6),
        areaName: areaName.trim(),
        areaNameI18n: { [language]: areaName.trim() },
        address: address.trim(),
        addressI18n: { [language]: address.trim() },
        phone: phone.trim(),
        whatsappNumber: whatsappNumber.trim() || phone.trim(),
        refundPolicyNote: refundPolicyNote.trim(),
        refundPolicyNoteI18n: { [language]: refundPolicyNote.trim() },
        hours: hours.trim(),
      });
      dirtyShopRef.current = false;
      setBasicSuccess(
        tr(
          language,
          'দোকানের নাম, ঠিকানা, PIN ও যোগাযোগের তথ্য ক্লাউডে স্থায়ীভাবে সেভ হয়েছে!',
          'Shop details, PIN & contact info saved permanently!',
          'दुकान का नाम, पता, PIN और संपर्क जानकारी स्थायी रूप से सेव हो गई!'
        )
      );
    } catch (err: any) {
      setBasicError(err?.message || 'Failed to save basic info');
    } finally {
      setBasicSaving(false);
    }
  };

  const handleSaveShopDeliveryAndMap = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!shop) return;
    setDeliverySaving(true);
    setDeliverySuccess('');
    setDeliveryError('');
    try {
      await updateShopFirestore(shop.id, user.id, {
        isOpen,
        hasHomeDelivery,
        deliveryCharge: Number(deliveryCharge || 0),
        deliveryTerms: deliveryTerms.trim(),
        deliveryTermsI18n: { [language]: deliveryTerms.trim() },
        codEnabled,
        onlineUpiEnabled,
        lat: coords.lat,
        lng: coords.lng,
      });
      dirtyShopRef.current = false;
      setDeliverySuccess(
        tr(
          language,
          'ডেলিভারি, দোকানের স্ট্যাটাস ও ম্যাপ লোকেশন স্থায়ীভাবে সেভ হয়েছে!',
          'Delivery settings, status & map location saved permanently!',
          'डिलीवरी, दुकान स्थिति और मैप लोकेशन स्थायी रूप से सेव हो गई!'
        )
      );
    } catch (err: any) {
      setDeliveryError(err?.message || 'Failed to save delivery settings');
    } finally {
      setDeliverySaving(false);
    }
  };

  const handleTestShopRazorpayKey = async () => {
    setShopRzpTesting(true);
    setShopRzpTestResult(null);
    setGatewayError('');
    try {
      let secretToUse = shopRazorpayKeySecret.trim();
      if (!secretToUse && shop?.id && shop?.razorpaySecretConfigured) {
        secretToUse = await getShopSecret(shop.id);
      }
      const res = await testRazorpayCredentials({
        scope: 'shop',
        ...(shop?.id ? { shopId: shop.id } : {}),
        keyId: shopRazorpayKeyId.trim(),
        keySecret: secretToUse || undefined,
      });
      const activeMethods = [
        res.methods.card ? 'Card' : '',
        res.methods.netbanking ? 'NetBanking' : '',
        res.methods.upi ? 'UPI' : '',
      ]
        .filter(Boolean)
        .join(', ');
      setShopRzpTestResult({
        ok: true,
        msg: tr(
          language,
          `🎉 অভিনন্দন! দোকানের Razorpay ${res.mode === 'live' ? 'LIVE' : 'TEST'} Key সফলভাবে ভেরিফাই ও সক্রিয় হয়েছে! চালু মাধ্যম: ${activeMethods || 'Card, NetBanking, UPI'}`,
          `🎉 Congratulations! Shop Razorpay ${res.mode.toUpperCase()} Key verified & active! Active methods: ${activeMethods || 'Card, NetBanking, UPI'}`,
          `🎉 बधाई हो! दुकान की Razorpay ${res.mode.toUpperCase()} Key वेरीफाई और सक्रिय हो गई! सक्रिय माध्यम: ${activeMethods || 'Card, NetBanking, UPI'}`
        ),
      });
    } catch (err: any) {
      setShopRzpTestResult({
        ok: false,
        msg:
          err?.message ||
          tr(
            language,
            'Razorpay যাচাই ব্যর্থ হয়েছে।',
            'Razorpay credential test failed.',
            'Razorpay क्रेडेंशियल जांच विफल रही।'
          ),
      });
    } finally {
      setShopRzpTesting(false);
    }
  };

  const handleSaveShopGatewaySettings = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!shop) return;
    setGatewaySaving(true);
    setGatewaySuccess('');
    setGatewayError('');
    try {
      let secretToSync = shopRazorpayKeySecret.trim();
      if (!secretToSync && shop.razorpaySecretConfigured) {
        secretToSync = await getShopSecret(shop.id);
      }
      if (shopRazorpayKeyId.trim() && secretToSync) {
        await configureServerRazorpay({
          scope: 'shop',
          shopId: shop.id,
          keyId: shopRazorpayKeyId.trim(),
          keySecret: secretToSync,
          verifyNow: true,
        });
      }
      await updateShopFirestore(shop.id, user.id, {
        paymentGatewayMode,
        razorpayKeyId: shopRazorpayKeyId.trim(),
        ...(shopRazorpayKeySecret.trim() ? { razorpayKeySecret: shopRazorpayKeySecret.trim() } : {}),
      });
      dirtyShopRef.current = false;
      setShopRazorpayKeySecret('');
      setGatewaySuccess(
        tr(
          language,
          'পেমেন্ট গেটওয়ে ও Razorpay সেটিংস স্থায়ীভাবে সেভ ও ভেরিফাই হয়েছে!',
          'Payment method & Razorpay settings saved permanently!',
          'पेमेंट गेटवे और Razorpay सेटिंग्स स्थायी रूप से सेव हो गई हैं!'
        )
      );
    } catch (err: any) {
      setGatewayError(err?.message || 'Failed to save gateway settings');
    } finally {
      setGatewaySaving(false);
    }
  };

  const handleSaveShopUpiQrSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!shop) return;
    setUpiSaving(true);
    setUpiSuccess('');
    setUpiError('');
    try {
      await updateShopFirestore(shop.id, user.id, {
        upiId: upiId.trim(),
        upiPayeeName: upiPayeeName.trim(),
        phonePeNumber: phonePeNumber.trim(),
        merchantCode: merchantCode.trim(),
        merchantDocumentType: merchantDocumentType.trim(),
        merchantDocumentNumber: merchantDocumentNumber.trim(),
        qrImageUrl,
      });
      dirtyShopRef.current = false;
      setUpiSuccess(
        tr(
          language,
          'দোকানের UPI ID ও QR স্ক্যানার স্থায়ীভাবে সেভ হয়েছে!',
          'Shop UPI ID & QR scanner settings saved permanently!',
          'दुकान की UPI ID और QR स्कैनर सेटिंग्स स्थायी रूप से सेव हो गई हैं!'
        )
      );
    } catch (err: any) {
      setUpiError(err?.message || 'Failed to save UPI/QR settings');
    } finally {
      setUpiSaving(false);
    }
  };

  const handleAddProduct = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!shop) return;
    setError('');
    setSuccessMsg('');
    setProdAdding(true);
    try {
      await createProductFirestore({
        shopId: shop.id,
        name: prodName.trim(),
        nameI18n: { [language]: prodName.trim() },
        description: prodDesc.trim(),
        descriptionI18n: prodDesc.trim() ? { [language]: prodDesc.trim() } : undefined,
        category: shop.category,
        price: Number(prodPrice),
        mrp: Number(prodMrp || prodPrice),
        discountLabel: prodDiscount.trim(),
        inStock: true,
        returnable: prodReturnable,
        returnWindowHours: prodReturnable ? Math.max(1, Number(prodReturnWindowHours || 72)) : 0,
        cancelable: prodCancelable,
        returnPolicyNote: prodReturnNote.trim() || undefined,
        returnPolicyNoteI18n: prodReturnNote.trim() ? { [language]: prodReturnNote.trim() } : undefined,
        imageUrl: prodImage || FALLBACK_PROD_IMG,
      });
      setProdName('');
      setProdDesc('');
      setProdPrice('');
      setProdMrp('');
      setProdDiscount('');
      setProdReturnable(true);
      setProdReturnWindowHours(72);
      setProdCancelable(true);
      setProdReturnNote('');
      setSuccessMsg(
        tr(
          language,
          'নতুন প্রোডাক্ট ও রিটার্ন পলিসি দোকানে যুক্ত হয়েছে!',
          'Product & return policy added permanently to your shop!',
          'नया उत्पाद और रिटर्न नीति आपकी दुकान में स्थायी रूप से जुड़ गई!'
        )
      );
    } catch (err: any) {
      setError(err?.message || 'Failed to add product');
    } finally {
      setProdAdding(false);
    }
  };

  const handleToggleStock = async (prod: Product) => {
    setError('');
    try {
      await updateProductFirestore(prod.id, { inStock: !prod.inStock });
    } catch (err: any) {
      setError(err?.message || 'Stock update failed');
    }
  };

  const handleSaveProductEdit = async (prodId: string) => {
    setError('');
    setSuccessMsg('');
    try {
      await updateProductFirestore(prodId, {
        name: editProdDraft.name.trim(),
        nameI18n: { [language]: editProdDraft.name.trim() },
        description: editProdDraft.description.trim(),
        descriptionI18n: editProdDraft.description.trim()
          ? { [language]: editProdDraft.description.trim() }
          : {},
        price: Number(editProdDraft.price),
        mrp: Number(editProdDraft.mrp || editProdDraft.price),
        discountLabel: editProdDraft.discountLabel.trim(),
        returnable: editProdDraft.returnable,
        returnWindowHours: editProdDraft.returnable
          ? Math.max(1, Number(editProdDraft.returnWindowHours || 72))
          : 0,
        cancelable: editProdDraft.cancelable,
        returnPolicyNote: editProdDraft.returnPolicyNote.trim(),
        returnPolicyNoteI18n: editProdDraft.returnPolicyNote.trim()
          ? { [language]: editProdDraft.returnPolicyNote.trim() }
          : {},
      });
      setEditingProdId('');
      setSuccessMsg(
        tr(
          language,
          'প্রোডাক্টের নাম, দাম ও পলিসি স্থায়ীভাবে আপডেট হয়েছে!',
          'Product details, price & policy updated permanently!',
          'उत्पाद का नाम, मूल्य और नीति स्थायी रूप से अपडेट हो गई!'
        )
      );
    } catch (err: any) {
      setError(
        err?.message ||
          tr(language, 'প্রোডাক্ট আপডেট ব্যর্থ হয়েছে', 'Failed to update product', 'उत्पाद अपडेट करने में विफल')
      );
    }
  };

  const handleDeleteProduct = async (id: string) => {
    setError('');
    try {
      await deleteProductFirestore(id);
    } catch (err: any) {
      setError(err?.message || 'Failed to delete product');
    }
  };

  const handlePayRegistrationRazorpay = async () => {
    setRegPayError('');
    setError('');
    setSuccessMsg('');
    if (effectiveRegFee <= 0 && activeRegCoupon) {
      setRegistrationPaymentRef(`COUPON:${activeRegCoupon.code}`);
      setFeePaidNow(true);
      setSuccessMsg(
        tr(
          language,
          `কুপন (${activeRegCoupon.code}) সফলভাবে প্রয়োগ হয়েছে (₹0)! এবার ডানদিকের ফর্ম জমা দিন।`,
          `Coupon (${activeRegCoupon.code}) applied (₹0)! Now submit the shop registration form.`,
          `कूपन (${activeRegCoupon.code}) लागू हो गया (₹0)! अब फॉर्म जमा करें।`
        )
      );
      return;
    }
    setRegRazorpayLoading(true);
    try {
      const serverOrder = await createServerRazorpayOrder({
        scope: 'app_owner',
        keyId: config.razorpayKeyId,
        amountRupees: effectiveRegFee,
        receipt: `reg_${user.id.slice(-10)}`,
      });
      await openRazorpayCheckout({
        keyId: serverOrder.keyId || config.razorpayKeyId || DEFAULT_LIVE_RAZORPAY_KEY_ID,
        amountRupees: effectiveRegFee,
        orderId: serverOrder.orderId,
        scope: 'app_owner',
        description:
          config.ownerPaymentNote || `Mycarts Shop Registration Fee (₹${effectiveRegFee})`,
        prefillName: shopName.trim() || user.name,
        prefillEmail: user.email || auth.currentUser?.email || undefined,
        prefillContact: phone || user.mobile,
        notes: {
          purpose: 'shop_registration',
          shop_name: shopName.trim() || 'New Shop',
          pin_code: pinCode || user.pinCode || '',
          ...(activeRegCoupon ? { coupon_code: activeRegCoupon.code } : {}),
        },
        onSuccess: (response) => {
          setRegRazorpayLoading(false);
          setRegistrationPaymentRef(response.razorpay_payment_id);
          setFeePaidNow(true);
          setRegPayError('');
          void notifyPaymentEvent({
            language,
            recipientUid: user.id,
            recipientEmail: user.email || auth.currentUser?.email || undefined,
            recipientName: shopName.trim() || user.name,
            category: 'shop_registration',
            itemTitle: shopName.trim() || tr(language, 'দোকান রেজিস্ট্রেশন ফি', 'Shop Registration Fee', 'शॉप रजिस्ट्रेशन शुल्क'),
            originalAmount: config.shopRegistrationFee,
            discountAmount: regDiscountAmount,
            couponCode: activeRegCoupon?.code,
            amountPaid: effectiveRegFee,
            paymentMethod: 'Razorpay Live',
            paymentRef: response.razorpay_payment_id,
            paymentStatus: 'paid',
            approvalPendingFrom: 'none',
          }).then((rec) => setPaymentReceipt(rec));
          setSuccessMsg(
            tr(
              language,
              `Razorpay পেমেন্ট সফল হয়েছে! Payment ID: ${response.razorpay_payment_id} — এবার ডানদিকের "শর্ত মেনে দোকানের রেজিস্ট্রেশন সম্পূর্ণ করুন" বাটনে চাপ দিন।`,
              `Razorpay payment successful! Payment ID: ${response.razorpay_payment_id} — Now submit the shop registration form.`,
              `Razorpay भुगतान सफल हुआ! Payment ID: ${response.razorpay_payment_id} — अब दुकान पंजीकरण फॉर्म जमा करें।`
            )
          );
        },
        onDismiss: () => {
          setRegRazorpayLoading(false);
        },
        onFailure: (msg) => {
          setRegRazorpayLoading(false);
          setRegPayError(msg);
        },
      });
    } catch (err: any) {
      setRegRazorpayLoading(false);
      setRegPayError(
        err?.message ||
          tr(language, 'Razorpay চেকআউট খোলা যায়নি।', 'Unable to open Razorpay Checkout.', 'Razorpay चेकआउट नहीं खुल सका।')
      );
    }
  };

  const isApproved = shop?.approvalStatus === 'approved';

  const publishOffer = async (paymentIdOverride?: string) => {
    if (!shop) return;
    setError('');
    setOfferPayError('');
    setSuccessMsg('');
    const effectivePaymentRef = (paymentIdOverride ?? offerPaymentRef).trim();
    if (!offerTitle.trim() || !offerText.trim()) {
      const msg = tr(
        language,
        'অনুগ্রহ করে অফারের শিরোনাম ও সম্পূর্ণ বিবরণ লিখুন।',
        'Please enter offer headline and offer details.',
        'कृपया ऑफर का शीर्षक और पूरा विवरण दर्ज करें।'
      );
      setError(msg);
      setOfferPayError(msg);
      return;
    }
    if (!offerMediaUrl.trim()) {
      const msg = tr(
        language,
        'অনুগ্রহ করে গ্যালারি থেকে একটি ছবি বা শর্ট ভিডিও আপলোড করুন।',
        'Please upload a gallery photo or short video first.',
        'कृपया पहले गैलरी से फोटो या छोटा वीडियो अपलोड करें।'
      );
      setError(msg);
      setOfferPayError(msg);
      return;
    }
    if (!effectivePaymentRef) {
      const msg =
        offerPayMethod === 'upi_qr'
          ? tr(
              language,
              'অনুগ্রহ করে App Owner-কে পেমেন্ট করে সঠিক ১২-সংখ্যার UTR লিখুন।',
              'Please complete the UPI payment and enter a valid 12-digit UTR.',
              'कृपया UPI भुगतान करके सही 12-अंकों का UTR दर्ज करें।'
            )
          : tr(
              language,
              'অনুগ্রহ করে Razorpay দিয়ে বুস্ট ফি পেমেন্ট সম্পন্ন করুন।',
              'Please complete the Razorpay boost fee payment first.',
              'कृपया पहले Razorpay से बूस्ट शुल्क भुगतान पूरा करें।'
            );
      setError(msg);
      setOfferPayError(msg);
      return;
    }
    if (
      !paymentIdOverride &&
      offerPayMethod === 'upi_qr' &&
      !effectivePaymentRef.startsWith('COUPON:') &&
      !effectivePaymentRef.startsWith('pay_')
    ) {
      const utrCheck = validateUpiUtr(effectivePaymentRef, language);
      if (!utrCheck.ok) {
        const msg = utrCheck.error || 'Invalid UTR';
        setError(msg);
        setOfferPayError(msg);
        return;
      }
    }
    setOfferSubmitting(true);
    try {
      await createOfferFirestore({
        shopId: shop.id,
        shopName: shop.name,
        shopNameI18n: shop.nameI18n,
        shopCategory: shop.category,
        pinCode: shop.pinCode,
        title: offerTitle.trim(),
        titleI18n: { [language]: offerTitle.trim() },
        offerText: offerText.trim(),
        offerTextI18n: { [language]: offerText.trim() },
        mediaType: offerMediaType,
        mediaUrl: offerMediaUrl.trim(),
        boostFeePaid: effectiveOfferFee,
        paymentRef: effectivePaymentRef,
        couponCode: activeOfferCoupon?.code,
        originalFeeAmount: activeOfferCoupon ? config.offerBoostFee : undefined,
        discountAmount: activeOfferCoupon ? offerDiscountAmount : undefined,
        ownerEmail: user.email || auth.currentUser?.email || undefined,
        status: 'pending_system_check',
      });
      if (activeOfferCoupon) {
        await redeemCouponFirestore(activeOfferCoupon.id).catch(() => {});
        setOfferAppliedCoupon(null);
        setOfferCouponInput('');
      }
      const offerPaidRzp = effectivePaymentRef.startsWith('pay_') || effectiveOfferFee <= 0;
      void notifyPaymentEvent({
        language,
        recipientUid: user.id,
        recipientEmail: user.email || auth.currentUser?.email || undefined,
        recipientName: shop.name,
        category: 'offer_boost',
        itemTitle: offerTitle.trim(),
        originalAmount: config.offerBoostFee,
        discountAmount: offerDiscountAmount,
        couponCode: activeOfferCoupon?.code,
        amountPaid: effectiveOfferFee,
        paymentMethod: offerPaidRzp ? (effectiveOfferFee <= 0 ? 'Free Coupon' : 'Razorpay Live') : 'UPI / QR',
        paymentRef: effectivePaymentRef,
        paymentStatus: offerPaidRzp ? 'paid' : 'checking',
        approvalPendingFrom: offerPaidRzp ? 'none' : 'app_owner',
      }).then((rec) => setPaymentReceipt(rec));
      setOfferTitle('');
      setOfferText('');
      setOfferPaymentRef('');
      setOfferMediaUrl(FALLBACK_OFFER_IMG);
      setOfferMediaType('image');
      setSuccessMsg(
        tr(
          language,
          `পেমেন্ট (${effectivePaymentRef}) ও অফার জমা হয়েছে! App Owner বা কর্মচারী অনুমতি দিলে হোম স্ক্রিনে লাইভ হবে।`,
          `Payment (${effectivePaymentRef}) & offer submitted! Pending App Owner / Employee permission.`,
          `भुगतान (${effectivePaymentRef}) और ऑफर जमा हो गया! App Owner या कर्मचारी की अनुमति के बाद होम स्क्रीन पर लाइव होगा।`
        )
      );
    } catch (err: any) {
      const msg =
        err?.message ||
        tr(language, 'অফার প্রকাশ করা যায়নি', 'Failed to publish offer', 'ऑफर प्रकाशित करने में विफल');
      setError(msg);
      setOfferPayError(msg);
    } finally {
      setOfferSubmitting(false);
    }
  };

  const handlePayOfferBoostRazorpay = async () => {
    if (!isApproved) return;
    setError('');
    setOfferPayError('');
    setSuccessMsg('');
    if (!offerTitle.trim() || !offerText.trim()) {
      const msg = tr(
        language,
        'পেমেন্টের আগে অফারের শিরোনাম ও সম্পূর্ণ বিবরণ লিখুন।',
        'Please enter offer headline and details before paying.',
        'भुगतान से पहले ऑफर का शीर्षक और विवरण दर्ज करें।'
      );
      setError(msg);
      setOfferPayError(msg);
      return;
    }
    if (!offerMediaUrl.trim()) {
      const msg = tr(
        language,
        'পেমেন্টের আগে গ্যালারি থেকে একটি ছবি বা শর্ট ভিডিও আপলোড করুন।',
        'Please upload a photo or short video before paying.',
        'भुगतान से पहले फोटो या छोटा वीडियो अपलोड करें।'
      );
      setError(msg);
      setOfferPayError(msg);
      return;
    }
    if (effectiveOfferFee <= 0 && activeOfferCoupon) {
      await publishOffer(`COUPON:${activeOfferCoupon.code}`);
      return;
    }
    setOfferRazorpayLoading(true);
    try {
      const serverOrder = await createServerRazorpayOrder({
        scope: 'app_owner',
        keyId: config.razorpayKeyId,
        amountRupees: effectiveOfferFee,
        receipt: `offer_${(shop?.id || user.id).slice(-10)}`,
      });
      await openRazorpayCheckout({
        keyId: serverOrder.keyId || config.razorpayKeyId || DEFAULT_LIVE_RAZORPAY_KEY_ID,
        amountRupees: effectiveOfferFee,
        orderId: serverOrder.orderId,
        scope: 'app_owner',
        description: `Mycarts Offer Boost Fee - ${offerTitle.trim() || shop?.name || 'Highlight Offer'}`,
        prefillName: shop?.name || user.name,
        prefillEmail: user.email || auth.currentUser?.email || undefined,
        prefillContact: shop?.phone || user.mobile,
        notes: {
          purpose: 'highlight_offer_boost',
          shop_id: shop?.id || '',
          pin_code: shop?.pinCode || '',
          ...(activeOfferCoupon ? { coupon_code: activeOfferCoupon.code } : {}),
        },
        onSuccess: (response) => {
          setOfferRazorpayLoading(false);
          setOfferPaymentRef(response.razorpay_payment_id);
          setOfferPayError('');
          void publishOffer(response.razorpay_payment_id);
        },
        onDismiss: () => {
          setOfferRazorpayLoading(false);
        },
        onFailure: (msg) => {
          setOfferRazorpayLoading(false);
          setOfferPayError(msg);
        },
      });
    } catch (err: any) {
      setOfferRazorpayLoading(false);
      setOfferPayError(
        err?.message ||
          tr(language, 'Razorpay চেকআউট খোলা যায়নি।', 'Unable to open Razorpay Checkout.', 'Razorpay चेकआउट नहीं खुल सका।')
      );
    }
  };

  const handlePublishOffer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (offerPayMethod === 'upi_qr' || offerPaymentRef.trim()) {
      await publishOffer();
    } else {
      await handlePayOfferBoostRazorpay();
    }
  };

  const handleDeleteOffer = async (offerId: string) => {
    setError('');
    setSuccessMsg('');
    try {
      await deleteOfferFirestore(offerId);
    } catch (err: any) {
      setError(err?.message || 'Failed to delete offer');
    }
  };

  const handleAddCoupon = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!shop) return;
    setError('');
    setSuccessMsg('');
    const cleanCode = couponCode.trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '');
    if (cleanCode.length < 3) {
      setError(tr(language, 'কমপক্ষে ৩ অক্ষরের কুপন কোড লিখুন।', 'Coupon code must be at least 3 characters.', 'कम से कम 3 अक्षरों का कूपन कोड लिखें।'));
      return;
    }
    const rawVal = Number(couponValue);
    if (!Number.isFinite(rawVal) || (couponType === 'fixed_price' ? rawVal < 0 : rawVal <= 0)) {
      setError(tr(language, 'সঠিক অফার দাম বা ছাড় লিখুন।', 'Enter a valid offer price or discount.', 'सही ऑफ़र मूल्य या छूट लिखें।'));
      return;
    }
    const targetProduct = couponProductId
      ? products.find((p) => p.id === couponProductId)
      : undefined;
    const parsedDays = Math.max(0, Math.round(Number(couponValidDays) || 0));
    const parsedMaxUses = Math.max(0, Math.round(Number(couponMaxUses) || 0));

    setCouponSaving(true);
    try {
      await createCouponFirestore({
        code: cleanCode,
        shopId: shop.id,
        ownerUid: user.id,
        title: couponTitle.trim() || `${cleanCode} Offer`,
        discountType: couponType,
        discountValue: rawVal,
        minOrderAmount: Math.max(0, Number(couponMinOrder) || 0),
        maxDiscount: couponType === 'percent' ? Math.max(10, Number(couponMaxDiscount) || 100) : undefined,
        validDays: parsedDays > 0 ? parsedDays : undefined,
        expiresAt: computeCouponExpirationIso(parsedDays),
        maxUses: parsedMaxUses > 0 ? parsedMaxUses : undefined,
        usedCount: 0,
        targetScope: 'customer_orders',
        productId: targetProduct?.id,
        productName: targetProduct?.name,
        isActive: true,
      });
      setCouponCode('');
      setCouponTitle('');
      setCouponProductId('');
      setSuccessMsg(
        tr(
          language,
          `প্রোমো কুপন ${cleanCode} তৈরি হয়েছে! ক্রেতারা কোডটি দিলে নির্ধারিত অফার মূল্যে কিনতে পারবেন।`,
          `Promo coupon ${cleanCode} created! Customers who enter this code get the offer price.`,
          `प्रोमो कूपन ${cleanCode} बन गया! यह कोड डालने वाले ग्राहकों को ऑफ़र मूल्य मिलेगा।`
        )
      );
    } catch (err: any) {
      setError(err?.message || 'Failed to create coupon');
    } finally {
      setCouponSaving(false);
    }
  };

  const handleOrderStatus = async (
    ord: Order,
    payload: {
      orderStatus?: OrderStatus;
      paymentStatus?: 'Paid' | 'Checking' | 'Pending' | 'Failed';
      deliveryEta?: string;
      deliveryDate?: string;
      trackingNote?: string;
      returnStatus?: 'none' | 'requested' | 'approved' | 'returned' | 'rejected';
      refundStatus?: 'none' | 'pending' | 'refunded' | 'overdue';
      refundRef?: string;
      cancelReason?: string;
    }
  ) => {
    setError('');
    setSuccessMsg('');
    try {
      await updateOrderByShopFirestore(ord, payload);
      if (payload.paymentStatus === 'Paid' && ord.paymentStatus !== 'Paid' && ord.customerEmail) {
        void notifyPaymentEvent({
          language,
          recipientUid: ord.customerId,
          recipientEmail: ord.customerEmail,
          recipientName: ord.customerName,
          category: 'customer_order',
          itemTitle: `${ord.shopName} (#${ord.id.slice(-6)})`,
          originalAmount: ord.subtotal + ord.deliveryFee,
          discountAmount: ord.discountAmount || 0,
          couponCode: ord.couponCode,
          amountPaid: ord.totalAmount,
          paymentMethod: ord.paymentMode === 'COD' ? 'Cash on Delivery (Confirmed Paid)' : 'UPI / Shop Owner Verified',
          paymentRef: ord.paymentRef || ord.id,
          paymentStatus: 'approved',
          approvalPendingFrom: 'none',
        });
      }
      setSuccessMsg(
        tr(
          language,
          `অর্ডার ${ord.id} স্থায়ীভাবে আপডেট করা হয়েছে!`,
          `Order ${ord.id} updated permanently!`,
          `ऑर्डर ${ord.id} स्थायी रूप से अपडेट हो गया!`
        )
      );
    } catch (err: any) {
      setError(
        err?.message ||
          tr(language, 'অর্ডার আপডেট ব্যর্থ হয়েছে', 'Failed to update order', 'ऑर्डर अपडेट करने में विफल')
      );
    }
  };

  if (!panelUnlocked) {
    return (
      <PanelSignInGate
        mode="shop_owner"
        language={language}
        user={user}
        onUnlocked={(verifiedUid) => {
          setShopPwdLinked(hasPasswordProviderLinked(auth.currentUser));
          setPanelUnlocked(true, verifiedUid);
        }}
        onPrepareShopRegister={onPrepareShopRegister}
        onRegisteredUser={onRegisteredUser}
        onBack={onBack}
      />
    );
  }

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-8 space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <button
            type="button"
            onClick={onBack}
            className="text-xs font-semibold text-blue-700 dark:text-blue-400 hover:underline mb-2 cursor-pointer"
          >
            ← {t(language, 'backToHome')}
          </button>
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="text-2xl font-bold text-slate-900 dark:text-slate-100">{t(language, 'shopOwnerMenu')}</h1>
            {shop && (
              <span
                className={`px-2.5 py-1 text-xs font-bold rounded-md border ${
                  shop.approvalStatus === 'approved'
                    ? 'bg-emerald-50 dark:bg-emerald-950/50 border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-300'
                    : shop.approvalStatus === 'suspended'
                      ? 'bg-red-50 dark:bg-red-950/50 border-red-200 dark:border-red-900 text-red-700 dark:text-red-300'
                      : 'bg-amber-50 dark:bg-amber-950/50 border-amber-200 dark:border-amber-800 text-amber-800 dark:text-amber-300'
                }`}
              >
                {shop.approvalStatus === 'approved'
                  ? tr(language, 'ভেরিফায়েড ও লাইভ (APPROVED)', 'APPROVED & LIVE', 'सत्यापित और लाइव (APPROVED)')
                  : shop.approvalStatus === 'suspended'
                    ? tr(language, 'সাসপেন্ডেড', 'SUSPENDED', 'निलंबित')
                    : tr(language, 'অনুমোদনের অপেক্ষায় (PENDING)', 'PENDING PERMISSION', 'स्वीकृति की प्रतीक्षा में')}
              </span>
            )}
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            {shop
              ? tr(
                  language,
                  `${pickLocalized(shop.nameI18n, shop.name, language)} · Google: ${user.email || user.name} · PIN ${shop.pinCode}`,
                  `${pickLocalized(shop.nameI18n, shop.name, language)} · Google: ${user.email || user.name} · PIN ${shop.pinCode}`,
                  `${pickLocalized(shop.nameI18n, shop.name, language)} · Google: ${user.email || user.name} · PIN ${shop.pinCode}`
                )
              : tr(
                  language,
                  'আপনার এলাকার কাস্টমারদের কাছে বিক্রি করতে এক-কালীন ₹' + config.shopRegistrationFee + ' ফি দিয়ে দোকান রেজিস্ট্রেশন করুন।',
                  `Register your shop once (₹${config.shopRegistrationFee}) to sell permanently across ${config.appName && config.appName !== 'Mcart' && config.appName !== 'Acarts' ? config.appName : 'Mycarts'}.`,
                  `एक बार ₹${config.shopRegistrationFee} शुल्क के साथ अपनी दुकान पंजीकृत करें।`
                )}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {shop && (
            <button
              type="button"
              onClick={() => updateShopFirestore(shop.id, user.id, { isOpen: !shop.isOpen })}
              className={`inline-flex items-center gap-2 px-4 py-2 text-xs font-bold rounded-xl border cursor-pointer transition-colors ${
                shop.isOpen
                  ? 'bg-emerald-50 dark:bg-emerald-950/50 border-emerald-300 dark:border-emerald-800 text-emerald-800 dark:text-emerald-300'
                  : 'bg-red-50 dark:bg-red-950/50 border-red-300 dark:border-red-900 text-red-700 dark:text-red-300'
              }`}
            >
              <Power className="w-3.5 h-3.5" />
              <span>
                {shop.isOpen
                  ? tr(language, 'দোকান খোলা (OPEN)', 'Shop Open Now', 'दुकान खुली है')
                  : tr(language, 'দোকান বন্ধ (CLOSED)', 'Shop Closed', 'दुकान बंद है')}
              </span>
            </button>
          )}
          <button
            type="button"
            onClick={() => setShowShopPwdBox((v) => !v)}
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
            <span>{tr(language, 'লক / অ্যাকাউন্ট বদলান', 'Lock / Switch', 'लॉक / बदलें')}</span>
          </button>
        </div>
      </div>

      {(!shopPwdLinked || showShopPwdBox) && (
        <div className="bg-blue-50/80 dark:bg-blue-950/40 border border-blue-200 dark:border-blue-800 rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="space-y-0.5">
            <p className="text-xs font-bold text-blue-900 dark:text-blue-200">
              {tr(
                language,
                `দোকানদার মোবাইল (${user.mobile || '—'}) + পাসওয়ার্ড লগইন সেট/পরিবর্তন করুন`,
                `Set / Update Shop Mobile (${user.mobile || '—'}) + Password Login`,
                `दुकानदार मोबाइल + पासवर्ड सेट/बदलें`
              )}
            </p>
            <p className="text-[11px] text-blue-800/80 dark:text-blue-300/80">
              {tr(
                language,
                'পাসওয়ার্ড সেভ করলে Google ছাড়াও মোবাইল নম্বর ও পাসওয়ার্ড দিয়ে আপনার দোকানে ঢুকতে পারবেন।',
                'Save a login password so you can sign in to your shop with Mobile No + Password or Google anytime.',
                'पासवर्ड सेव करने पर आप मोबाइल नंबर + पासवर्ड से भी लॉगिन कर सकेंगे।'
              )}
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <input
              type="password"
              value={shopPwdInput}
              onChange={(e) => setShopPwdInput(e.target.value)}
              placeholder={tr(language, 'নতুন পাসওয়ার্ড (৬+ অক্ষর)', 'New Password (6+ chars)', 'नया पासवर्ड')}
              className="px-3 py-2 text-xs bg-white dark:bg-slate-900 border border-blue-300 dark:border-blue-700 rounded-xl w-44"
            />
            <button
              type="button"
              disabled={shopPwdSaving || shopPwdInput.length < 6}
              onClick={async () => {
                setError('');
                setSuccessMsg('');
                setShopPwdSaving(true);
                try {
                  await saveOrUpdateAccountPassword(shopPwdInput);
                  setShopPwdLinked(true);
                  setShowShopPwdBox(false);
                  setShopPwdInput('');
                  setSuccessMsg(
                    tr(
                      language,
                      `মোবাইল (${user.mobile || user.email}) ও পাসওয়ার্ড স্থায়ীভাবে সেভ হয়েছে!`,
                      'Shop login password saved permanently!',
                      'दुकान लॉगिन पासवर्ड स्थायी रूप से सेव हो गया!'
                    )
                  );
                } catch (err: any) {
                  setError(err?.message || 'Failed to save shop password');
                } finally {
                  setShopPwdSaving(false);
                }
              }}
              className="px-3.5 py-2 bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold rounded-xl cursor-pointer disabled:opacity-50"
            >
              {shopPwdSaving ? '...' : tr(language, 'সেভ করুন', 'Save', 'सेव करें')}
            </button>
          </div>
        </div>
      )}

      {error && (
        <div className="p-3.5 rounded-xl bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-900 text-xs font-semibold text-red-700 dark:text-red-300">
          {error}
        </div>
      )}
      {successMsg && (
        <div className="p-3.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800 text-xs font-semibold text-emerald-800 dark:text-emerald-300">
          {successMsg}
        </div>
      )}

      {!shop ? (
        /* SHOP ONBOARDING & ONE-TIME REGISTRATION FEE FLOW */
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Left: Registration Fee Payment & Area Support Staff */}
          <div className="lg:col-span-5 space-y-5">
            <div className="space-y-3">
              {config.ownerPaymentGateway === 'both' && (
                <div className="p-1 bg-slate-100 dark:bg-slate-800 rounded-xl grid grid-cols-2 gap-1">
                  <button
                    type="button"
                    onClick={() => {
                      setRegFeePayMethod('razorpay');
                      setRegPayError('');
                    }}
                    className={`py-2 px-3 rounded-lg text-xs font-bold transition-colors flex items-center justify-center gap-1.5 cursor-pointer ${
                      regFeePayMethod === 'razorpay'
                        ? 'bg-white dark:bg-slate-900 text-blue-800 dark:text-blue-400 shadow-xs'
                        : 'text-slate-600 dark:text-slate-400'
                    }`}
                  >
                    <CreditCard className="w-3.5 h-3.5 shrink-0" />
                    <span>Razorpay</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setRegFeePayMethod('upi_qr');
                      setRegPayError('');
                    }}
                    className={`py-2 px-3 rounded-lg text-xs font-bold transition-colors flex items-center justify-center gap-1.5 cursor-pointer ${
                      regFeePayMethod === 'upi_qr'
                        ? 'bg-white dark:bg-slate-900 text-blue-800 dark:text-blue-400 shadow-xs'
                        : 'text-slate-600 dark:text-slate-400'
                    }`}
                  >
                    <QrCode className="w-3.5 h-3.5 shrink-0" />
                    <span>{tr(language, 'যেকোনো UPI / QR', 'UPI / QR (All Apps)', 'कोई भी UPI / QR')}</span>
                  </button>
                </div>
              )}

              {/* Registration Fee Coupon Box ("Have you any coupon code?") */}
              <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-bold text-slate-800 dark:text-slate-200">
                    {tr(language, 'রেজিস্ট্রেশন ফি', 'Registration Fee', 'पंजीकरण शुल्क')}
                  </span>
                  <div className="flex items-baseline gap-2 font-mono tabular-nums">
                    {activeRegCoupon && effectiveRegFee < config.shopRegistrationFee && (
                      <span className="text-xs line-through text-slate-400">₹{config.shopRegistrationFee}</span>
                    )}
                    <span className="text-base font-black text-blue-700 dark:text-blue-400">
                      ₹{effectiveRegFee}
                    </span>
                  </div>
                </div>
                <p className="text-xs font-semibold text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
                  <TicketPercent className="w-3.5 h-3.5 text-blue-700 dark:text-blue-400 shrink-0" />
                  <span>{tr(language, 'আপনার কাছে কি কোনো কুপন কোড আছে?', 'Have you any coupon code?', 'क्या आपके पास कोई कूपन कोड है?')}</span>
                </p>
                {activeRegCoupon ? (
                  <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800 text-xs text-emerald-800 dark:text-emerald-200">
                    <span className="font-mono font-bold">
                      {activeRegCoupon.code} · ₹{config.shopRegistrationFee} → ₹{effectiveRegFee} (−₹{regDiscountAmount})
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setRegAppliedCoupon(null);
                        setRegCouponInput('');
                        setRegCouponError('');
                      }}
                      className="p-0.5 hover:text-red-600 cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ) : (
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={regCouponInput}
                      onChange={(e) => {
                        setRegCouponInput(e.target.value.toUpperCase());
                        setRegCouponError('');
                      }}
                      placeholder={tr(language, 'কুপন কোড লিখুন', 'Enter coupon code', 'कूपन कोड लिखें')}
                      className="min-w-0 flex-1 px-3 py-2 text-xs font-mono uppercase bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        const res = evaluateCouponForShopFee(
                          allCoupons,
                          regCouponInput,
                          config.shopRegistrationFee,
                          language,
                          'shop_registration'
                        );
                        if (res.ok) {
                          setRegAppliedCoupon(res.coupon);
                          setRegCouponInput(res.coupon.code);
                          setRegCouponError('');
                        } else {
                          setRegCouponError(res.error);
                        }
                      }}
                      className="px-3.5 py-2 text-xs font-bold bg-slate-900 dark:bg-blue-600 text-white rounded-lg cursor-pointer shrink-0"
                    >
                      {tr(language, 'প্রয়োগ', 'Apply', 'लागू')}
                    </button>
                  </div>
                )}
                {regCouponError && <p className="text-[11px] text-red-600 dark:text-red-400">{regCouponError}</p>}
                {activeRegCoupon && effectiveRegFee === 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      setRegistrationPaymentRef(`COUPON:${activeRegCoupon.code}`);
                      setFeePaidNow(true);
                      setRegPayError('');
                      setSuccessMsg(
                        tr(
                          language,
                          `কুপন (${activeRegCoupon.code}) দিয়ে বিনামূল্যে রেজিস্ট্রেশন সক্রিয় হয়েছে! এবার ডানদিকের ফর্ম জমা দিন।`,
                          `Free registration unlocked via coupon ${activeRegCoupon.code}! Submit the shop form on the right.`,
                          `कूपन ${activeRegCoupon.code} से मुफ्त पंजीकरण सक्रिय! अब दाईं ओर फॉर्म जमा करें।`
                        )
                      );
                    }}
                    className="w-full py-2.5 px-3 bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-bold rounded-xl cursor-pointer"
                  >
                    {tr(language, `কুপন (${activeRegCoupon.code}) দিয়ে ₹0-এ কনফার্ম করুন`, `Confirm Free via Coupon (${activeRegCoupon.code})`, `कूपन (${activeRegCoupon.code}) से ₹0 कन्फर्म करें`)}
                  </button>
                )}
              </div>

              {(config.ownerPaymentGateway === 'razorpay' ||
                (config.ownerPaymentGateway === 'both' && regFeePayMethod === 'razorpay')) ? (
                <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden shadow-xs">
                  <div className="bg-gradient-to-r from-blue-700 via-blue-800 to-indigo-900 text-white p-5 flex items-center justify-between gap-3">
                    <div>
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-bold uppercase bg-emerald-500 text-white mb-1.5">
                        <ShieldCheck className="w-3 h-3" />
                        Razorpay Checkout
                      </span>
                      <h3 className="text-base font-extrabold">
                        {tr(
                          language,
                          `দোকান রেজিস্ট্রেশন ফি (₹${effectiveRegFee})`,
                          `Shop Registration Fee (₹${effectiveRegFee})`,
                          `दुकान पंजीकरण शुल्क (₹${effectiveRegFee})`
                        )}
                      </h3>
                      <p className="text-xs text-blue-100 mt-0.5">{config.ownerPaymentNote}</p>
                    </div>
                    <div className="text-right shrink-0">
                      {activeRegCoupon && effectiveRegFee < config.shopRegistrationFee && (
                        <span className="block text-xs line-through text-blue-200 font-mono">₹{config.shopRegistrationFee}</span>
                      )}
                      <span className="text-2xl font-black font-mono tabular-nums">
                        ₹{effectiveRegFee}
                      </span>
                    </div>
                  </div>
                  <div className="p-5 space-y-3">
                    {registrationPaymentRef && (
                      <div className="p-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800 text-xs text-emerald-900 dark:text-emerald-200 font-semibold">
                        Payment Ref: <span className="font-mono">{registrationPaymentRef}</span> ✓
                      </div>
                    )}
                    {regPayError && (
                      <div className="p-3 rounded-xl bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-900 text-xs text-red-700 dark:text-red-300">
                        {regPayError}
                      </div>
                    )}
                    <button
                      type="button"
                      disabled={regRazorpayLoading || (effectiveRegFee <= 0 && !activeRegCoupon)}
                      onClick={handlePayRegistrationRazorpay}
                      className="w-full py-3 px-4 bg-blue-700 hover:bg-blue-800 disabled:opacity-50 text-white text-xs font-bold rounded-xl flex items-center justify-center gap-2 cursor-pointer"
                    >
                      <CreditCard className="w-4 h-4" />
                      <span>
                        {regRazorpayLoading
                          ? tr(language, 'Razorpay খুলছে...', 'Opening Razorpay...', 'Razorpay खुल रहा है...')
                          : tr(
                              language,
                              `Razorpay দিয়ে ₹${effectiveRegFee} পেমেন্ট করুন`,
                              `Pay ₹${effectiveRegFee} via Razorpay`,
                              `Razorpay से ₹${effectiveRegFee} भुगतान करें`
                            )}
                      </span>
                    </button>
                  </div>
                </div>
              ) : (
                <FlipkartPaymentGateway
                  upiId={config.ownerUpiId}
                  payeeName={config.ownerPayeeName || 'Mycarts App Owner'}
                  amount={effectiveRegFee}
                  note={config.ownerPaymentNote || `Mycarts Shop Registration Fee`}
                  qrImageUrl={config.ownerQrUrl}
                  phonePeNumber={config.ownerPhonePeNumber}
                  merchantCode={config.ownerMerchantCode}
                  merchantVerified={true}
                  merchantDocumentType={config.ownerDocumentType}
                  merchantDocumentNumber={config.ownerDocumentNumber}
                  showCodOption={false}
                  allowPayLater={true}
                  upiRef={registrationPaymentRef}
                  onUpiRefChange={(val) => {
                    setRegistrationPaymentRef(val);
                    setRegPayError('');
                  }}
                  onSubmit={(status) => {
                    if (status === 'Checking') {
                      const utrCheck = validateUpiUtr(registrationPaymentRef, language);
                      if (!utrCheck.ok) {
                        setRegPayError(utrCheck.error || 'Invalid UTR');
                        return;
                      }
                      setRegistrationPaymentRef(utrCheck.normalized);
                      setFeePaidNow(true);
                      setRegPayError('');
                      setSuccessMsg(
                        tr(
                          language,
                          `UTR (${utrCheck.normalized}) যুক্ত হয়েছে! এবার ডানদিকের ফর্ম জমা দিন।`,
                          `UTR (${utrCheck.normalized}) recorded! Now submit the shop registration form on the right.`,
                          `UTR (${utrCheck.normalized}) दर्ज हो गया! अब दाईं ओर का दुकान पंजीकरण फॉर्म जमा करें।`
                        )
                      );
                    } else {
                      setFeePaidNow(false);
                      setRegPayError('');
                    }
                  }}
                  errorMessage={regPayError}
                  language={language}
                  title={tr(
                    language,
                    `দোকান রেজিস্ট্রেশন ফি ₹${effectiveRegFee} (যেকোনো UPI / QR স্ক্যানার)`,
                    `Shop Registration Fee ₹${effectiveRegFee} (Any UPI / QR Scanner)`,
                    `दुकान पंजीकरण शुल्क ₹${effectiveRegFee} (कोई भी UPI / QR स्कैनर)`
                  )}
                  subtitle={config.ownerPaymentNote}
                  submitLabel={tr(
                    language,
                    'UTR জমা দিয়ে ফর্ম কনফার্ম করুন',
                    'Confirm UTR for Shop Registration',
                    'दुकान पंजीकरण के लिए UTR कन्फर्म करें'
                  )}
                />
              )}
            </div>

            {/* Area Customer Care & Field Employees for this PIN */}
            <div className="p-4 rounded-xl bg-blue-50/70 dark:bg-blue-950/30 border border-blue-200 dark:border-blue-900 space-y-2.5">
              <p className="text-xs font-bold text-slate-900 dark:text-slate-100 flex items-center gap-1.5">
                <Headphones className="w-4 h-4 text-blue-700 dark:text-blue-400 shrink-0" />
                <span>
                  {tr(
                    language,
                    `Customer Care — এলাকার কর্মচারী (PIN ${effectivePin || user.pinCode})`,
                    `Customer Care — Area Team (PIN ${effectivePin || user.pinCode})`,
                    `कस्टमर केयर — क्षेत्रीय टीम (PIN ${effectivePin || user.pinCode})`
                  )}
                </span>
              </p>
              {(areaEmployees.length > 0 ? areaEmployees : allEmployees).length === 0 ? (
                <p className="text-[11px] text-slate-600 dark:text-slate-400">
                  {tr(
                    language,
                    'এই PIN কোডে এখনো কোনো কর্মচারী যুক্ত করা হয়নি।',
                    'No support employees assigned to this PIN code yet.',
                    'इस PIN कोड के लिए अभी कोई सहायता कर्मचारी नियुक्त नहीं है।'
                  )}
                </p>
              ) : (
                <div className="space-y-2">
                  {(areaEmployees.length > 0 ? areaEmployees : allEmployees).map((emp) => (
                    <div
                      key={emp.id}
                      className="bg-white dark:bg-slate-900 border border-blue-200 dark:border-blue-900 rounded-lg p-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                    >
                      <div className="min-w-0 flex-1">
                        <p className="text-xs font-bold text-slate-900 dark:text-slate-100 truncate">{emp.name}</p>
                        <p className="text-[11px] text-slate-600 dark:text-slate-400">
                          {emp.profession} · PIN {emp.pinCode}
                        </p>
                      </div>
                      {emp.contactNumber && (
                        <a
                          href={`tel:${emp.contactNumber}`}
                          className="inline-flex items-center justify-center gap-1 px-2.5 py-1.5 text-[11px] font-mono font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg shrink-0 whitespace-nowrap"
                        >
                          <Phone className="w-3 h-3 shrink-0" />
                          <span>{emp.contactNumber}</span>
                        </a>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Right: Consent + Shop Registration Form */}
          <form
            onSubmit={handleRegisterShop}
            className="lg:col-span-7 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 space-y-4"
          >
            <label className="flex items-start gap-2.5 p-3.5 rounded-xl bg-blue-50 dark:bg-blue-950/40 border border-blue-200 dark:border-blue-900 cursor-pointer">
              <input
                type="checkbox"
                checked={termsAccepted}
                onChange={(e) => setTermsAccepted(e.target.checked)}
                className="mt-0.5 w-4 h-4 accent-blue-700"
              />
              <span className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                {t(language, 'acceptTermsLabel')}
              </span>
            </label>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  {tr(language, 'নিবন্ধনের ধরন', 'Onboarding Mode', 'ऑनबोर्डिंग माध्यम')}
                </label>
                <select
                  value={onboardingMode}
                  onChange={(e) => setOnboardingMode(e.target.value as 'self' | 'employee')}
                  className="w-full px-3 py-2 text-xs bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded-lg"
                >
                  <option value="self">
                    {tr(language, 'নিজেই রেজিস্ট্রেশন করুন (ওয়ান-টাইম ফি)', 'Self Registration (Pay One-Time Fee Now)', 'स्वयं पंजीकरण (वन-टाइम शुल्क)')}
                  </option>
                  <option value="employee">
                    {tr(language, 'ফিল্ড কর্মচারীর সহায়তায় নিবন্ধন', 'Field Employee Assisted Onboarding', 'फील्ड कर्मचारी द्वारा पंजीकरण')}
                  </option>
                </select>
              </div>
              {onboardingMode === 'employee' ? (
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    {tr(language, 'ফিল্ড কর্মচারীর নাম', 'Field Employee Name', 'फील्ड कर्मचारी का नाम')}
                  </label>
                  <input
                    type="text"
                    required
                    value={employeeName}
                    onChange={(e) => setEmployeeName(e.target.value)}
                    placeholder={tr(language, 'কর্মচারীর নাম লিখুন', 'Enter employee name', 'कर्मचारी का नाम लिखें')}
                    className="w-full px-3 py-2 text-xs bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded-lg"
                  />
                </div>
              ) : (
                <label className="flex items-center gap-2 pt-5 text-xs font-semibold text-slate-800 dark:text-slate-200 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={feePaidNow}
                    onChange={(e) => setFeePaidNow(e.target.checked)}
                    className="w-4 h-4 accent-blue-700"
                  />
                  <span>
                    {tr(language, 'ওয়ান-টাইম ফি', 'One-time fee', 'वन-टाइम शुल्क')} ₹{effectiveRegFee} (Razorpay / UPI)
                    {activeRegCoupon ? ` · Coupon ${activeRegCoupon.code}` : ''}
                    {registrationPaymentRef ? ` (${registrationPaymentRef})` : ''}
                  </span>
                </label>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  {tr(language, 'দোকানের নাম', 'Shop Name', 'दुकान का नाम')}
                </label>
                <input
                  type="text"
                  required
                  value={shopName}
                  onChange={(e) => setShopName(e.target.value)}
                  placeholder={tr(language, 'দোকানের নাম লিখুন', 'Enter shop name', 'दुकान का नाम लिखें')}
                  className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  {tr(language, 'দোকানের ক্যাটাগরি', 'Local Category', 'दुकान की श्रेणी')}
                </label>
                <select
                  value={category}
                  onChange={(e) => setCategory(e.target.value as ShopCategory)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100"
                >
                  <option value="grocery">{t(language, 'grocery')}</option>
                  {medicineEnabled && <option value="pharmacy">{t(language, 'pharmacy')}</option>}
                  {medicineEnabled && <option value="clinic">{t(language, 'clinic')}</option>}
                  <option value="food">{t(language, 'food')}</option>
                  <option value="coaching">{t(language, 'coaching')}</option>
                  <option value="electronics">{t(language, 'electronics')}</option>
                  <option value="sports">{t(language, 'sports')}</option>
                  <option value="general">{t(language, 'general')}</option>
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">{t(language, 'pinLabel')}</label>
                <input
                  type="text"
                  required
                  maxLength={6}
                  value={pinCode}
                  onChange={(e) => setPinCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                  className="w-full px-3 py-2 text-sm font-mono bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">{t(language, 'areaLabel')}</label>
                <input
                  type="text"
                  required
                  value={areaName}
                  onChange={(e) => setAreaName(e.target.value)}
                  className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  {tr(language, 'দোকানের ফোন নম্বর', 'Shop Phone', 'दुकान का फ़ोन')}
                </label>
                <input
                  type="tel"
                  required
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  className="w-full px-3 py-2 text-sm font-mono bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded-lg"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">{t(language, 'addressLabel')}</label>
                <input
                  type="text"
                  required
                  value={address}
                  onChange={(e) => setAddress(e.target.value)}
                  className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  {tr(language, 'দোকান খোলার সময়', 'Opening Hours', 'दुकान खुलने का समय')}
                </label>
                <input
                  type="text"
                  value={hours}
                  onChange={(e) => setHours(e.target.value)}
                  placeholder={tr(language, 'দোকান খোলার ও বন্ধের সময়', 'Opening & closing hours', 'खुलने व बंद होने का समय')}
                  className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded-lg"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="flex items-center gap-1 text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  <MessageCircle className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                  <span>{tr(language, 'WhatsApp নম্বর', 'WhatsApp Number', 'WhatsApp नंबर')}</span>
                </label>
                <input
                  type="tel"
                  required
                  value={whatsappNumber}
                  onChange={(e) => setWhatsappNumber(e.target.value)}
                  placeholder={tr(language, '১০ সংখ্যার WhatsApp নম্বর', '10-digit WhatsApp number', '10 अंकों का WhatsApp नंबर')}
                  className="w-full px-3 py-2 text-sm font-mono bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  {tr(language, 'দোকানের রিফান্ড নোট (ঐচ্ছিক)', 'Store Refund Note (Optional)', 'दुकान रिफंड नोट (वैकल्पिक)')}
                </label>
                <input
                  type="text"
                  value={refundPolicyNote}
                  onChange={(e) => setRefundPolicyNote(e.target.value)}
                  placeholder={tr(language, 'দোকানের রিফান্ড নীতি লিখুন', 'Store refund policy note', 'दुकान रिफंड नीति लिखें')}
                  className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded-lg"
                />
              </div>
            </div>

            {/* Customer Online Payment Gateway Selector */}
            <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 space-y-3">
              <p className="text-xs font-bold text-slate-900 dark:text-slate-100">
                {tr(language, 'কাস্টমারদের অনলাইন পেমেন্ট পদ্ধতি', 'Customer Online Payment Method', 'ग्राहक ऑनलाइन भुगतान माध्यम')}
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                {(
                  [
                    {
                      id: 'upi_qr' as const,
                      title: tr(language, 'যেকোনো UPI / QR স্ক্যানার', 'Direct UPI / QR (All Apps)', 'डायरेक्ट UPI / QR (सभी ऐप्स)'),
                      desc: tr(language, 'সরাসরি অ্যাকাউন্টে', 'No Razorpay needed', 'बिना Razorpay के'),
                    },
                    {
                      id: 'razorpay' as const,
                      title: 'Razorpay Checkout',
                      desc: tr(language, 'নিজের Razorpay Key দিয়ে', 'Your Razorpay Key', 'आपकी Razorpay Key'),
                    },
                    {
                      id: 'both' as const,
                      title: tr(language, 'দুটোই (UPI QR + Razorpay)', 'Both Options', 'दोनों विकल्प'),
                      desc: tr(language, 'ক্রেতা যেকোনোটা বেছে নেবে', 'Customer chooses', 'ग्राहक चुनेंगे'),
                    },
                  ] as const
                ).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setPaymentGatewayMode(opt.id)}
                    className={`p-2.5 rounded-xl border text-left transition-colors cursor-pointer ${
                      paymentGatewayMode === opt.id
                        ? 'bg-blue-700 border-blue-700 text-white'
                        : 'bg-white dark:bg-slate-900 border-slate-300 dark:border-slate-700 text-slate-800 dark:text-slate-200'
                    }`}
                  >
                    <p className="text-xs font-bold">{opt.title}</p>
                    <p className={`text-[10px] mt-0.5 ${paymentGatewayMode === opt.id ? 'text-blue-100' : 'text-slate-500 dark:text-slate-400'}`}>
                      {opt.desc}
                    </p>
                  </button>
                ))}
              </div>
            </div>

            {(paymentGatewayMode === 'razorpay' || paymentGatewayMode === 'both') && (
              <div className="p-4 rounded-xl bg-indigo-50/50 dark:bg-indigo-950/30 border border-indigo-200 dark:border-indigo-900 space-y-3">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <input
                    type="text"
                    value={shopRazorpayKeyId}
                    onChange={(e) => setShopRazorpayKeyId(e.target.value)}
                    placeholder={tr(language, 'দোকানের Razorpay Key ID', 'Shop Razorpay Key ID', 'दुकान की Razorpay Key ID')}
                    className="w-full px-3 py-2 text-xs font-mono bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded-lg"
                  />
                  <div className="relative">
                    <input
                      type={showShopRzpSecret ? 'text' : 'password'}
                      value={shopRazorpayKeySecret}
                      onChange={(e) => setShopRazorpayKeySecret(e.target.value)}
                      placeholder="Key Secret (Optional)"
                      className="w-full pl-3 pr-9 py-2 text-xs font-mono bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded-lg"
                    />
                    <button
                      type="button"
                      onClick={() => setShowShopRzpSecret((v) => !v)}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-500 cursor-pointer"
                    >
                      {showShopRzpSecret ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                    </button>
                  </div>
                </div>
                <button
                  type="button"
                  disabled={shopRzpTesting || !shopRazorpayKeyId.trim()}
                  onClick={handleTestShopRazorpayKey}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold text-indigo-800 dark:text-indigo-300 bg-white dark:bg-slate-800 border border-indigo-300 dark:border-indigo-700 rounded-lg cursor-pointer"
                >
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  <span>{shopRzpTesting ? '...' : tr(language, 'দোকানের Razorpay যাচাই করুন', 'Verify Shop Razorpay Key', 'Razorpay वेरीफाई करें')}</span>
                </button>
                {shopRzpTestResult && (
                  <p className={`text-xs font-semibold ${shopRzpTestResult.ok ? 'text-emerald-700 dark:text-emerald-300' : 'text-red-600 dark:text-red-300'}`}>
                    {shopRzpTestResult.msg}
                  </p>
                )}
              </div>
            )}

            {(paymentGatewayMode === 'upi_qr' || paymentGatewayMode === 'both') && (
              <div className="p-4 rounded-xl bg-blue-50/50 dark:bg-blue-950/30 border border-blue-200 dark:border-blue-900 space-y-3">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                      {tr(language, 'দোকানের UPI ID', 'Shop UPI ID', 'दुकान की UPI ID')}
                    </label>
                    <input
                      type="text"
                      value={upiId}
                      onChange={(e) => setUpiId(e.target.value)}
                      placeholder={tr(language, 'দোকানের UPI আইডি', 'Shop UPI ID', 'दुकान की UPI ID')}
                      className="w-full px-3 py-2 text-xs font-mono bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded-lg"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                      {tr(language, 'QR স্ক্যানার আপলোড (Auto-Link)', 'Upload Payment QR (Auto-Links)', 'QR स्कैनर अपलोड करें')}
                    </label>
                    <input
                      type="file"
                      accept="image/*"
                      onChange={(e) => {
                        const file = e.target.files?.[0];
                        if (file) void handleShopQrUpload(file);
                      }}
                      className="block w-full text-xs text-slate-600 dark:text-slate-300 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg p-1.5"
                    />
                    {qrLinkStatus && (
                      <p className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-300 mt-1">{qrLinkStatus}</p>
                    )}
                  </div>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                  <input
                    type="text"
                    value={upiPayeeName}
                    onChange={(e) => setUpiPayeeName(e.target.value)}
                    placeholder={tr(language, 'প্রাপকের নাম', 'Payee Name', 'प्राप्तकर्ता का नाम')}
                    className="w-full px-3 py-2 text-xs bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded-lg"
                  />
                  <input
                    type="tel"
                    maxLength={10}
                    value={phonePeNumber}
                    onChange={(e) => setPhonePeNumber(e.target.value.replace(/\D/g, '').slice(0, 10))}
                    placeholder={tr(language, 'UPI মোবাইল নম্বর', 'UPI Mobile No.', 'UPI मोबाइल नंबर')}
                    className="w-full px-3 py-2 text-xs font-mono bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded-lg"
                  />
                  <input
                    type="text"
                    value={merchantDocumentNumber}
                    onChange={(e) => setMerchantDocumentNumber(e.target.value)}
                    placeholder="MID / PAN / GST (Optional)"
                    className="w-full px-3 py-2 text-xs font-mono bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded-lg"
                  />
                </div>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs font-semibold text-slate-800 dark:text-slate-200">
              <label className="flex flex-wrap items-center gap-2">
                <input
                  type="checkbox"
                  checked={hasHomeDelivery}
                  onChange={(e) => setHasHomeDelivery(e.target.checked)}
                />
                <span>{tr(language, 'ডেলিভারি ₹', 'Delivery ₹', 'डिलीवरी ₹')}</span>
                <input
                  type="number"
                  value={deliveryCharge}
                  onChange={(e) => setDeliveryCharge(Number(e.target.value))}
                  className="w-14 px-1.5 py-0.5 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded font-mono"
                />
              </label>
              <label className="flex items-center gap-2">
                <input type="checkbox" checked={codEnabled} onChange={(e) => setCodEnabled(e.target.checked)} />
                <span>{tr(language, 'COD চালু', 'COD Enabled', 'COD चालू')}</span>
              </label>
              <label className="flex items-center gap-2">
                <input type="checkbox" checked={onlineUpiEnabled} onChange={(e) => setOnlineUpiEnabled(e.target.checked)} />
                <span>{tr(language, 'UPI চালু', 'Online / UPI', 'ऑनलाइन / UPI')}</span>
              </label>
            </div>

            <MapLocationWidget
              lat={coords.lat}
              lng={coords.lng}
              interactive={true}
              onChange={setCoords}
              heightClass="h-48"
              language={language}
            />

            <button
              type="submit"
              disabled={!termsAccepted || regSaving || mediaUploading === 'qr'}
              className="w-full py-3 px-4 bg-blue-700 hover:bg-blue-800 disabled:opacity-40 text-white text-sm font-bold rounded-xl cursor-pointer"
            >
              {regSaving || mediaUploading === 'qr'
                ? '...'
                : tr(
                    language,
                    'শর্ত মেনে দোকানের রেজিস্ট্রেশন সম্পূর্ণ করুন',
                    'Agree & Complete Shop Registration',
                    'सहमति दें और दुकान पंजीकरण पूरा करें'
                  )}
            </button>
          </form>
        </div>
      ) : (
        /* SHOP DASHBOARD */
        <div className="space-y-6">
          <div className="flex overflow-x-auto sm:flex-wrap gap-2 p-1.5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl">
            {(
              [
                {
                  id: 'orders',
                  label: tr(language, `অর্ডার (${orders.length})`, `Orders (${orders.length})`, `ऑर्डर (${orders.length})`),
                  icon: Package,
                },
                {
                  id: 'products',
                  label: tr(language, `প্রোডাক্ট (${products.length})`, `Products (${products.length})`, `उत्पाद (${products.length})`),
                  icon: Store,
                },
                {
                  id: 'offers',
                  label: tr(language, `অফার বুস্ট (${offers.length})`, `Offer Boost (${offers.length})`, `ऑफर बूस्ट (${offers.length})`),
                  icon: Sparkles,
                },
                {
                  id: 'coupons',
                  label: tr(language, `প্রোমো কুপন (${shopCoupons.length})`, `Coupons (${shopCoupons.length})`, `कूपन (${shopCoupons.length})`),
                  icon: TicketPercent,
                },
                {
                  id: 'settings',
                  label: tr(language, 'দোকান, QR ও ম্যাপ পিন', 'Shop, QR & Map Pin', 'दुकान, QR और मैप'),
                  icon: MapPin,
                },
                {
                  id: 'support',
                  label: tr(language, `কাস্টমার কেয়ার (${areaEmployees.length})`, `Support (${areaEmployees.length})`, `सपोर्ट (${areaEmployees.length})`),
                  icon: Headphones,
                },
                {
                  id: 'policies',
                  label: tr(language, 'নীতিমালা', 'Policies', 'नीतियां'),
                  icon: ShieldCheck,
                },
              ] as const
            ).map((tabItem) => {
              const Icon = tabItem.icon;
              return (
                <button
                  key={tabItem.id}
                  type="button"
                  onClick={() => setActiveTab(tabItem.id)}
                  className={`flex items-center gap-2 px-4 py-2.5 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
                    activeTab === tabItem.id
                      ? 'bg-blue-700 text-white'
                      : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                  }`}
                >
                  <Icon className="w-4 h-4" />
                  {tabItem.label}
                </button>
              );
            })}
          </div>

          {/* Tab 1: Orders */}
          {activeTab === 'orders' && (
            <div className="space-y-4">
              {orders.length === 0 ? (
                <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-8 text-center text-sm text-slate-500 dark:text-slate-400">
                  {tr(language, 'এখনো কোনো কাস্টমার অর্ডার আসেনি।', 'No customer orders received yet.', 'अभी तक कोई ग्राहक ऑर्डर प्राप्त नहीं हुआ है।')}
                </div>
              ) : (
                orders.map((ord) => {
                  const draft = trackingDrafts[ord.id] || {};
                  const currentStage = draft.orderStatus ?? ord.orderStatus;
                  const currentEta = draft.deliveryEta ?? (ord.deliveryEta || '');
                  const currentDate = draft.deliveryDate ?? (ord.deliveryDate || '');
                  const currentNote = draft.trackingNote ?? (ord.trackingNote || '');

                  const etaPresets =
                    language === 'bn'
                      ? ['১৫ মিনিটের মধ্যে', '৩০ মিনিটের মধ্যে', '১ ঘণ্টার মধ্যে', 'আজ সন্ধ্যার মধ্যে', 'আগামীকাল ডেলিভারি']
                      : language === 'hi'
                        ? ['15 मिनट के अंदर', '30 मिनट के अंदर', '1 घंटे के अंदर', 'आज शाम तक', 'कल डिलीवरी']
                        : ['Within 15 mins', 'Within 30 mins', 'Within 1 hour', 'Today Evening', 'Tomorrow'];

                  return (
                    <div
                      key={ord.id}
                      className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 sm:p-5 space-y-4"
                    >
                      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                        <div className="min-w-0 flex-1 space-y-1">
                          <div className="flex flex-wrap items-center gap-x-2 text-xs font-mono text-slate-500 dark:text-slate-400">
                            <span className="font-bold text-slate-700 dark:text-slate-300">{ord.id}</span>
                            <span>·</span>
                            <span>{new Date(ord.createdAt).toLocaleString()}</span>
                          </div>
                          <h3 className="text-base font-bold text-slate-900 dark:text-slate-100 flex flex-wrap items-center gap-x-2 gap-y-1">
                            <span>{ord.customerName}</span>
                            <a
                              href={`tel:${ord.customerMobile}`}
                              className="font-mono text-sm text-blue-700 dark:text-blue-400 hover:underline inline-flex items-center gap-1"
                            >
                              <Phone className="w-3.5 h-3.5 shrink-0" />
                              {ord.customerMobile}
                            </a>
                            <a
                              href={formatWhatsAppUrl(
                                ord.customerMobile,
                                `Hello ${ord.customerName}, update on your Mycarts order ${ord.id} from ${shop.name}.`
                              )}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="text-xs font-bold text-emerald-700 dark:text-emerald-400 hover:underline inline-flex items-center gap-1"
                            >
                              <MessageCircle className="w-3.5 h-3.5 shrink-0" />
                              WhatsApp
                            </a>
                          </h3>
                          <p className="text-xs text-slate-700 dark:text-slate-300 break-words">
                            {ord.deliveryType === 'home_delivery' ? (
                              <>
                                <strong>{tr(language, 'হোম ডেলিভারি:', 'Home Delivery:', 'होम डिलीवरी:')}</strong>{' '}
                                {ord.customerAddress}
                                {ord.customerArea ? `, ${ord.customerArea}` : ''} ·{' '}
                                <span className="font-mono font-bold text-blue-700 dark:text-blue-400">PIN {ord.customerPin}</span>
                              </>
                            ) : (
                              <strong>{tr(language, 'দোকান থেকে সংগ্রহ (Store Pickup)', 'Store Pickup', 'स्टोर पिकअप')}</strong>
                            )}
                          </p>
                        </div>

                        <div className="flex sm:flex-col items-start sm:items-end gap-2">
                          <p className="text-lg font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100">
                            ₹{ord.totalAmount}
                          </p>
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span
                              className={`px-2 py-0.5 text-[11px] font-bold rounded-md border ${
                                ord.paymentStatus === 'Paid'
                                  ? 'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800'
                                  : ord.paymentStatus === 'Checking'
                                    ? 'bg-blue-50 dark:bg-blue-950/50 text-blue-800 dark:text-blue-300 border-blue-200 dark:border-blue-800'
                                    : ord.paymentStatus === 'Failed'
                                      ? 'bg-red-50 dark:bg-red-950/50 text-red-700 dark:text-red-300 border-red-200 dark:border-red-800'
                                      : 'bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300 border-amber-200 dark:border-amber-800'
                              }`}
                            >
                              {ord.paymentMode}: {ord.paymentStatus.toUpperCase()}
                            </span>
                            <span
                              className={`px-2 py-0.5 text-[11px] font-bold rounded-md border ${
                                ord.orderStatus === 'Delivered' || ord.orderStatus === 'Confirmed'
                                  ? 'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-800 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800'
                                  : ord.orderStatus === 'Cancelled'
                                    ? 'bg-red-50 dark:bg-red-950/50 text-red-700 dark:text-red-300 border-red-200 dark:border-red-800'
                                    : 'bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-200 border-slate-300 dark:border-slate-700'
                              }`}
                            >
                              {ord.orderStatus.toUpperCase()}
                            </span>
                          </div>
                        </div>
                      </div>

                      <div className="text-xs text-slate-700 dark:text-slate-300 bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 p-3 rounded-xl break-words space-y-1.5">
                        <p>
                          <strong>{tr(language, 'অর্ডারকৃত পণ্য:', 'Items:', 'आइटम:')}</strong>{' '}
                          {ord.items.map((i) => `${i.name} × ${i.quantity} (₹${i.price * i.quantity})`).join(', ')}
                        </p>
                        {ord.couponCode && (
                          <div className="flex flex-wrap items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-indigo-50 dark:bg-indigo-950/60 border border-indigo-200 dark:border-indigo-800 text-indigo-900 dark:text-indigo-200 font-semibold">
                            <TicketPercent className="w-3.5 h-3.5 shrink-0" />
                            <span className="font-mono">
                              Use payment by coupon code: {ord.couponCode} (−₹{ord.discountAmount || 0})
                            </span>
                            <span className="text-[11px] font-normal">
                              · {tr(language, 'কুপন কোড দিয়ে পেমেন্ট করা হয়েছে', 'Paid using coupon code', 'कूपन कोड से भुगतान किया गया')}
                            </span>
                          </div>
                        )}
                      </div>

                      {ord.orderStatus === 'Cancelled' && (
                        <div className="p-3 rounded-xl bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-900 text-xs text-red-900 dark:text-red-200">
                          <p className="font-bold flex items-center gap-1.5">
                            <Ban className="w-4 h-4 shrink-0" />
                            <span>
                              {ord.cancelledBy === 'customer'
                                ? tr(language, 'কাস্টমার অর্ডার ক্যানসেল করেছেন', 'Cancelled by Customer', 'ग्राहक द्वारा रद्द')
                                : tr(language, 'অর্ডার ক্যানসেল হয়েছে', 'Order Cancelled', 'ऑर्डर रद्द')}
                              {ord.cancelReason ? `: ${ord.cancelReason}` : ''}
                            </span>
                          </p>
                        </div>
                      )}

                      {ord.returnStatus && ord.returnStatus !== 'none' && (
                        <div className="p-3.5 rounded-xl bg-teal-50/70 dark:bg-teal-950/30 border border-teal-200 dark:border-teal-900 space-y-2 text-xs">
                          <p className="font-bold text-teal-950 dark:text-teal-200 flex items-center gap-1.5">
                            <RotateCcw className="w-4 h-4 shrink-0" />
                            <span>
                              {tr(language, `রিটার্ন রিকোয়েস্ট (${ord.returnStatus.toUpperCase()})`, `Return Request (${ord.returnStatus.toUpperCase()})`, `रिटर्न अनुरोध (${ord.returnStatus.toUpperCase()})`)}
                            </span>
                          </p>
                          {ord.returnReason && (
                            <p className="text-slate-800 dark:text-slate-200">
                              {ord.returnReason} {ord.returnNote ? `— ${ord.returnNote}` : ''}
                            </p>
                          )}
                          <div className="flex flex-wrap gap-2">
                            {ord.returnStatus === 'requested' && (
                              <button
                                type="button"
                                onClick={() => handleOrderStatus(ord, { returnStatus: 'approved' })}
                                className="px-3 py-1.5 text-xs font-bold text-white bg-teal-600 hover:bg-teal-700 rounded-lg cursor-pointer"
                              >
                                {tr(language, 'রিটার্ন অনুমোদন', 'Approve Return', 'रिटर्न स्वीकृत करें')}
                              </button>
                            )}
                            {(ord.returnStatus === 'requested' || ord.returnStatus === 'approved') && (
                              <>
                                <button
                                  type="button"
                                  onClick={() => handleOrderStatus(ord, { returnStatus: 'returned' })}
                                  className="px-3 py-1.5 text-xs font-bold text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg cursor-pointer"
                                >
                                  {tr(language, 'ফেরত পেয়েছি (Mark Returned)', 'Mark Returned', 'वापस प्राप्त')}
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleOrderStatus(ord, { returnStatus: 'rejected' })}
                                  className="px-3 py-1.5 text-xs font-bold text-red-700 dark:text-red-300 bg-white dark:bg-slate-800 border border-red-200 dark:border-red-800 rounded-lg cursor-pointer"
                                >
                                  {tr(language, 'রিজেক্ট', 'Reject Return', 'अस्वीकार करें')}
                                </button>
                              </>
                            )}
                          </div>
                        </div>
                      )}

                      {ord.refundStatus && ord.refundStatus !== 'none' && (
                        <div className="p-3.5 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 text-xs space-y-2">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <p className="font-bold text-amber-950 dark:text-amber-200 flex items-center gap-1.5">
                              <AlertTriangle className="w-4 h-4 shrink-0" />
                              <span>
                                {ord.refundStatus === 'refunded'
                                  ? tr(language, `রিফান্ড সম্পন্ন: ₹${ord.refundAmount || ord.totalAmount}`, `Refund Completed: ₹${ord.refundAmount || ord.totalAmount}`, `रिफंड पूर्ण: ₹${ord.refundAmount || ord.totalAmount}`)
                                  : tr(language, `৩ দিনের মধ্যে ₹${ord.refundAmount || ord.totalAmount} UPI রিফান্ড দিন`, `3-Day UPI Refund Due: ₹${ord.refundAmount || ord.totalAmount}`, `3 दिनों के भीतर ₹${ord.refundAmount || ord.totalAmount} UPI रिफंड दें`)}
                              </span>
                            </p>
                            {ord.refundStatus !== 'refunded' && ord.refundDeadlineAt && (
                              <span className="font-mono text-[11px] font-bold px-2 py-0.5 rounded bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700">
                                {formatDurationCompact(new Date(ord.refundDeadlineAt).getTime() - Date.now(), language)}
                              </span>
                            )}
                          </div>
                          {ord.refundStatus === 'refunded' ? (
                            <p className="font-mono text-[11px]">
                              UTR: {ord.refundRef || 'Confirmed'}
                            </p>
                          ) : (
                            <div className="flex flex-col sm:flex-row gap-2">
                              <input
                                type="text"
                                value={refundRefDrafts[ord.id] || ''}
                                onChange={(e) =>
                                  setRefundRefDrafts((prev) => ({ ...prev, [ord.id]: e.target.value }))
                                }
                                placeholder={tr(language, 'রিফান্ড UPI UTR নম্বর লিখুন', 'Enter Refund UPI UTR', 'रिफंड UPI UTR दर्ज करें')}
                                className="flex-1 px-3 py-1.5 text-xs font-mono bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg"
                              />
                              <button
                                type="button"
                                onClick={() =>
                                  handleOrderStatus(ord, {
                                    refundStatus: 'refunded',
                                    refundRef: (refundRefDrafts[ord.id] || '').trim(),
                                  })
                                }
                                className="px-3.5 py-1.5 text-xs font-bold text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg cursor-pointer inline-flex items-center gap-1"
                              >
                                <IndianRupee className="w-3.5 h-3.5" />
                                <span>{tr(language, 'টাকা ফেরত দিয়েছি', 'Mark Refunded', 'रिफंड पूर्ण करें')}</span>
                              </button>
                            </div>
                          )}
                        </div>
                      )}

                      {ord.paymentMode === 'UPI' && (
                        <div className="p-3 rounded-xl bg-blue-50/70 dark:bg-blue-950/30 border border-blue-200 dark:border-blue-900 flex flex-wrap items-center justify-between gap-2">
                          <div className="min-w-0 flex-1">
                            <p className="text-[11px] font-bold text-blue-900 dark:text-blue-300 uppercase">
                              {ord.paymentRef?.startsWith('pay_')
                                ? 'Razorpay Payment ID'
                                : tr(language, 'কাস্টমার ট্রানজেকশন আইডি বা UTR', 'Customer Transaction ID / UTR', 'ग्राहक UTR')}
                            </p>
                            <p className="text-xs sm:text-sm font-mono font-bold text-slate-900 dark:text-slate-100 break-all">
                              {ord.paymentRef || tr(language, 'এখনো UTR জমা হয়নি', 'UTR NOT SUBMITTED YET', 'अभी तक UTR नहीं')}
                            </p>
                          </div>
                          {ord.paymentRef && (
                            <button
                              type="button"
                              onClick={() => {
                                navigator.clipboard?.writeText(ord.paymentRef);
                                setCopiedOrderUtr(ord.id);
                                setTimeout(() => setCopiedOrderUtr(''), 2000);
                              }}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-blue-800 dark:text-blue-300 bg-white dark:bg-slate-800 border border-blue-200 dark:border-blue-800 rounded-lg cursor-pointer"
                            >
                              {copiedOrderUtr === ord.id ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                              <span>{copiedOrderUtr === ord.id ? t(language, 'copied') : tr(language, 'UTR কপি', 'Copy UTR', 'UTR कॉपी')}</span>
                            </button>
                          )}
                        </div>
                      )}

                      <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
                        <div className="flex flex-wrap items-center gap-2">
                          <a
                            href={`https://www.google.com/maps/dir/?api=1&destination=${ord.customerLat},${ord.customerLng}`}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg"
                          >
                            <Navigation className="w-3.5 h-3.5" />
                            <span>{tr(language, 'ডেলিভারি ডিরেকশন', 'Delivery Directions', 'डिलीवरी लोकेशन')}</span>
                          </a>
                        </div>

                        <div className="flex flex-wrap items-center gap-2">
                          {ord.orderStatus === 'Placed' ? (
                            <button
                              type="button"
                              onClick={() =>
                                handleOrderStatus(ord, {
                                  paymentStatus: ord.paymentMode === 'UPI' ? 'Paid' : 'Pending',
                                  orderStatus: 'Confirmed',
                                })
                              }
                              className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg cursor-pointer"
                            >
                              <CheckCircle2 className="w-3.5 h-3.5" />
                              <span>
                                {ord.paymentMode === 'UPI'
                                  ? tr(language, 'পেমেন্ট যাচাই ও কনফার্ম', 'Verify & Confirm', 'सत्यापित व कन्फर्म')
                                  : tr(language, 'COD কনফার্ম করুন', 'Confirm COD', 'COD कन्फर्म करें')}
                              </span>
                            </button>
                          ) : ord.paymentStatus !== 'Paid' ? (
                            <button
                              type="button"
                              onClick={() => handleOrderStatus(ord, { paymentStatus: 'Paid' })}
                              className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg cursor-pointer"
                            >
                              <CheckCircle2 className="w-3.5 h-3.5" />
                              <span>{tr(language, 'টাকা পেয়েছি (Paid)', 'Mark Paid', 'भुगतान प्राप्त')}</span>
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={() =>
                                handleOrderStatus(ord, {
                                  paymentStatus: 'Pending',
                                  orderStatus: ord.paymentMode === 'UPI' ? 'Placed' : ord.orderStatus,
                                })
                              }
                              className="px-3 py-1.5 text-xs font-semibold border border-slate-300 dark:border-slate-700 rounded-lg cursor-pointer"
                            >
                              {tr(language, 'অবৈতনিক চিহ্নিত করুন', 'Mark Unpaid', 'अवैतनिक')}
                            </button>
                          )}

                          {ord.orderStatus !== 'Cancelled' && ord.orderStatus !== 'Delivered' && (
                            <button
                              type="button"
                              onClick={() =>
                                handleOrderStatus(ord, {
                                  paymentStatus:
                                    ord.paymentStatus === 'Paid' || ord.paymentStatus === 'Checking'
                                      ? ord.paymentStatus
                                      : ord.paymentMode === 'UPI'
                                        ? 'Failed'
                                        : ord.paymentStatus,
                                  orderStatus: 'Cancelled',
                                })
                              }
                              className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold text-red-700 dark:text-red-300 bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-900 rounded-lg cursor-pointer"
                            >
                              <Ban className="w-3.5 h-3.5" />
                              <span>{tr(language, 'বাতিল / Reject', 'Reject / Cancel', 'रद्द करें')}</span>
                            </button>
                          )}
                        </div>
                      </div>

                      {/* Flipkart-Style Tracking Editor */}
                      <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 space-y-3">
                        <p className="text-xs font-bold text-slate-900 dark:text-slate-100 flex items-center gap-1.5">
                          <CalendarClock className="w-4 h-4 text-blue-700 dark:text-blue-400" />
                          <span>{tr(language, 'Flipkart-স্টাইল ট্র্যাক অর্ডার ও ডেলিভারি সময়', 'Flipkart-Style Order Tracking & Delivery ETA', 'ट्रैक ऑर्डर और डिलीवरी समय')}</span>
                        </p>
                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                          <select
                            value={currentStage}
                            onChange={(e) =>
                              setTrackingDrafts((prev) => ({
                                ...prev,
                                [ord.id]: { ...prev[ord.id], orderStatus: e.target.value as OrderStatus },
                              }))
                            }
                            className="w-full px-3 py-2 text-xs font-semibold border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800"
                          >
                            <option value="Placed">{tr(language, 'অর্ডার হয়েছে', 'Placed', 'ऑर्डर हुआ')}</option>
                            <option value="Confirmed">{tr(language, 'কনফার্মড', 'Confirmed', 'कन्फर्म')}</option>
                            <option value="Packed">{tr(language, 'প্যাকড', 'Packed', 'पैक किया')}</option>
                            <option value="Shipped">{tr(language, 'পাঠানো হয়েছে', 'Shipped', 'भेजा गया')}</option>
                            <option value="Out for Delivery">{tr(language, 'ডেলিভারির পথে', 'Out for Delivery', 'डिलीवरी के लिए निकला')}</option>
                            <option value="Delivered">{tr(language, 'ডেলিভারি সম্পন্ন', 'Delivered', 'डिलीवर हुआ')}</option>
                            <option value="Cancelled">{tr(language, 'বাতিল হয়েছে', 'Cancelled', 'कैंसल हुआ')}</option>
                          </select>
                          <input
                            type="text"
                            value={currentEta}
                            onChange={(e) =>
                              setTrackingDrafts((prev) => ({
                                ...prev,
                                [ord.id]: { ...prev[ord.id], deliveryEta: e.target.value },
                              }))
                            }
                            placeholder={tr(language, 'ডেলিভারি সময় / ETA', 'Delivery ETA', 'डिलीवरी समय')}
                            className="w-full px-3 py-2 text-xs border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800"
                          />
                          <input
                            type="date"
                            value={currentDate}
                            onChange={(e) =>
                              setTrackingDrafts((prev) => ({
                                ...prev,
                                [ord.id]: { ...prev[ord.id], deliveryDate: e.target.value },
                              }))
                            }
                            className="w-full px-3 py-2 text-xs font-mono border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800"
                          />
                        </div>
                        <div className="flex flex-wrap gap-1.5">
                          {etaPresets.map((preset) => (
                            <button
                              key={preset}
                              type="button"
                              onClick={() =>
                                setTrackingDrafts((prev) => ({
                                  ...prev,
                                  [ord.id]: { ...prev[ord.id], deliveryEta: preset },
                                }))
                              }
                              className={`px-2.5 py-1 text-[11px] font-semibold rounded-md border cursor-pointer ${
                                currentEta === preset
                                  ? 'bg-blue-700 border-blue-700 text-white'
                                  : 'bg-white dark:bg-slate-800 border-slate-300 dark:border-slate-700'
                              }`}
                            >
                              {preset}
                            </button>
                          ))}
                        </div>
                        <div className="flex flex-col sm:flex-row gap-2">
                          <input
                            type="text"
                            value={currentNote}
                            onChange={(e) =>
                              setTrackingDrafts((prev) => ({
                                ...prev,
                                [ord.id]: { ...prev[ord.id], trackingNote: e.target.value },
                              }))
                            }
                            placeholder={tr(language, 'কাস্টমারের জন্য নোট', 'Tracking note for customer', 'ग्राहक के लिए नोट')}
                            className="flex-1 px-3 py-2 text-xs border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800"
                          />
                          <button
                            type="button"
                            onClick={() =>
                              handleOrderStatus(ord, {
                                orderStatus: currentStage,
                                deliveryEta: currentEta,
                                deliveryDate: currentDate,
                                trackingNote: currentNote,
                              })
                            }
                            className="px-4 py-2 text-xs font-semibold text-white bg-slate-900 dark:bg-blue-600 hover:bg-slate-800 rounded-lg shrink-0 cursor-pointer"
                          >
                            {tr(language, 'ট্র্যাকিং সেভ করুন', 'Save Tracking Update', 'ट्रैकिंग सेव करें')}
                          </button>
                        </div>
                        <FlipkartOrderTracker order={ord} language={language} compact />
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          )}

          {/* Tab 2: Products & Stock */}
          {activeTab === 'products' && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
              <form
                onSubmit={handleAddProduct}
                className="lg:col-span-5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 space-y-3"
              >
                <h2 className="text-base font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
                  <Plus className="w-4 h-4 text-blue-700 dark:text-blue-400" />
                  {tr(language, 'নতুন প্রোডাক্ট যোগ করুন', 'Add New Product', 'नया प्रोडक्ट जोड़ें')}
                </h2>
                {!isApproved && (
                  <p className="p-3 rounded-lg bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 text-xs text-amber-800 dark:text-amber-300">
                    {tr(language, 'App Owner বা কর্মচারীর অনুমোদন পেলে প্রোডাক্ট যোগ করতে পারবেন।', 'Requires App Owner / Employee permission to add products.', 'प्रोडक्ट जोड़ने के लिए अनुमोदन आवश्यक है।')}
                  </p>
                )}
                <input
                  type="text"
                  required
                  disabled={!isApproved}
                  value={prodName}
                  onChange={(e) => setProdName(e.target.value)}
                  placeholder={tr(language, 'প্রোডাক্টের নাম', 'Product name', 'प्रोडक्ट का नाम')}
                  className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg"
                />
                <input
                  type="text"
                  disabled={!isApproved}
                  value={prodDesc}
                  onChange={(e) => setProdDesc(e.target.value)}
                  placeholder={tr(language, 'সংক্ষিপ্ত বিবরণ', 'Product details', 'विवरण')}
                  className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg"
                />
                <div className="grid grid-cols-3 gap-2">
                  <input
                    type="number"
                    required
                    disabled={!isApproved}
                    value={prodPrice}
                    onChange={(e) => setProdPrice(e.target.value)}
                    placeholder="Price ₹"
                    className="w-full px-3 py-2 text-sm font-mono bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg"
                  />
                  <input
                    type="number"
                    disabled={!isApproved}
                    value={prodMrp}
                    onChange={(e) => setProdMrp(e.target.value)}
                    placeholder="MRP ₹"
                    className="w-full px-3 py-2 text-sm font-mono bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg"
                  />
                  <input
                    type="text"
                    disabled={!isApproved}
                    value={prodDiscount}
                    onChange={(e) => setProdDiscount(e.target.value)}
                    placeholder={tr(language, 'ছাড়ের ট্যাগ (ঐচ্ছিক)', 'Discount tag (optional)', 'छूट टैग (वैकल्पिक)')}
                    className="w-full px-3 py-2 text-xs bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg"
                  />
                </div>

                <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 space-y-2.5">
                  <p className="text-xs font-bold flex items-center gap-1.5">
                    <RotateCcw className="w-3.5 h-3.5 text-teal-600" />
                    <span>{tr(language, 'রিটার্ন ও ক্যানসেল পলিসি', 'Return & Cancel Policy', 'रिटर्न और कैंसिल पॉलिसी')}</span>
                  </p>
                  <div className="flex flex-wrap gap-4 text-xs font-semibold">
                    <label className="flex items-center gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        disabled={!isApproved}
                        checked={prodReturnable}
                        onChange={(e) => setProdReturnable(e.target.checked)}
                        className="accent-teal-600 w-4 h-4"
                      />
                      <span>{tr(language, 'রিটার্ন প্রযোজ্য', 'Returnable', 'रिटर्न योग्य')}</span>
                    </label>
                    <label className="flex items-center gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        disabled={!isApproved}
                        checked={prodCancelable}
                        onChange={(e) => setProdCancelable(e.target.checked)}
                        className="accent-teal-600 w-4 h-4"
                      />
                      <span>{tr(language, 'ক্যানসেল করা যাবে', 'Cancel Allowed', 'कैंसिल संभव')}</span>
                    </label>
                  </div>
                  {prodReturnable && (
                    <div className="flex flex-wrap gap-1.5">
                      {[12, 24, 48, 72, 168].map((h) => (
                        <button
                          key={h}
                          type="button"
                          disabled={!isApproved}
                          onClick={() => setProdReturnWindowHours(h)}
                          className={`px-2 py-1 text-[11px] font-bold rounded border cursor-pointer ${
                            prodReturnWindowHours === h
                              ? 'bg-teal-600 border-teal-600 text-white'
                              : 'bg-white dark:bg-slate-800 border-slate-300 dark:border-slate-700'
                          }`}
                        >
                          {h >= 24 && h % 24 === 0 ? `${h / 24}d` : `${h}h`}
                        </button>
                      ))}
                    </div>
                  )}
                  <input
                    type="text"
                    disabled={!isApproved}
                    value={prodReturnNote}
                    onChange={(e) => setProdReturnNote(e.target.value)}
                    placeholder={tr(language, 'রিটার্ন শর্ত নোট (ঐচ্ছিক)', 'Return condition note (optional)', 'रिटर्न नोट')}
                    className="w-full px-3 py-1.5 text-xs bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    {tr(language, 'প্রোডাক্টের ছবি', 'Product Photo', 'प्रोडक्ट फोटो')}
                  </label>
                  <input
                    type="file"
                    accept="image/*"
                    disabled={!isApproved}
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      if (file) void handleMediaFileCompress(file, 'product', (url) => setProdImage(url));
                    }}
                    className="block w-full text-xs text-slate-600 dark:text-slate-400"
                  />
                </div>
                <button
                  type="submit"
                  disabled={!isApproved || prodAdding || mediaUploading === 'product'}
                  className="w-full py-2.5 bg-blue-700 hover:bg-blue-800 disabled:opacity-40 text-white text-xs font-semibold rounded-xl cursor-pointer"
                >
                  {prodAdding || mediaUploading === 'product'
                    ? '...'
                    : tr(language, 'প্রোডাক্ট যোগ করুন', 'Add Product', 'प्रोडक्ट जोड़ें')}
                </button>
              </form>

              <div className="lg:col-span-7 space-y-3">
                {products.map((prod) => {
                  const isEditingThis = editingProdId === prod.id;
                  return (
                    <div
                      key={prod.id}
                      className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-3"
                    >
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                        <div className="flex items-center gap-3 min-w-0 flex-1">
                          <img
                            src={prod.imageUrl || FALLBACK_PROD_IMG}
                            alt={pickLocalized(prod.nameI18n, prod.name, language)}
                            referrerPolicy="no-referrer"
                            onError={(e) => {
                              (e.currentTarget as HTMLImageElement).src = FALLBACK_PROD_IMG;
                            }}
                            className="w-12 h-12 object-cover rounded-lg bg-slate-100 dark:bg-slate-800 shrink-0"
                          />
                          <div className="min-w-0 flex-1">
                            <p className="text-sm font-bold text-slate-900 dark:text-slate-100 truncate">
                              {pickLocalized(prod.nameI18n, prod.name, language)}
                            </p>
                            <p className="text-xs font-mono text-slate-600 dark:text-slate-400">
                              ₹{prod.price} {prod.discountLabel ? `· ${prod.discountLabel}` : ''}
                            </p>
                            <p className="text-[11px] text-slate-500 dark:text-slate-400">
                              {prod.returnable !== false && prod.returnWindowHours > 0
                                ? formatWindowLabel(prod.returnWindowHours, language)
                                : tr(language, 'রিটার্নযোগ্য নয়', 'Non-Returnable', 'रिटर्न योग्य नहीं')}
                            </p>
                          </div>
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          <button
                            type="button"
                            onClick={() => {
                              if (isEditingThis) {
                                setEditingProdId('');
                              } else {
                                setEditingProdId(prod.id);
                                setEditProdDraft({
                                  name: pickLocalized(prod.nameI18n, prod.name, language),
                                  description: pickLocalized(prod.descriptionI18n, prod.description, language),
                                  price: String(prod.price),
                                  mrp: String(prod.mrp || prod.price),
                                  discountLabel: prod.discountLabel || '',
                                  returnable: prod.returnable !== false,
                                  returnWindowHours: prod.returnWindowHours > 0 ? prod.returnWindowHours : 72,
                                  cancelable: prod.cancelable !== false,
                                  returnPolicyNote: pickLocalized(prod.returnPolicyNoteI18n, prod.returnPolicyNote, language),
                                });
                              }
                            }}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-blue-700 dark:text-blue-300 bg-blue-50 dark:bg-blue-950/40 border border-blue-200 dark:border-blue-800 rounded-lg cursor-pointer"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                            <span>{tr(language, 'এডিট', 'Edit', 'एडिट')}</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => handleToggleStock(prod)}
                            className={`px-3 py-1.5 text-xs font-semibold rounded-lg border cursor-pointer ${
                              prod.inStock
                                ? 'bg-emerald-50 dark:bg-emerald-950/50 border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-300'
                                : 'bg-red-50 dark:bg-red-950/50 border-red-200 dark:border-red-900 text-red-700 dark:text-red-300'
                            }`}
                          >
                            {prod.inStock
                              ? tr(language, 'স্টকে আছে', 'In Stock', 'स्टॉक में')
                              : tr(language, 'স্টক শেষ', 'Out of Stock', 'स्टॉक खत्म')}
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteProduct(prod.id)}
                            className="p-1.5 text-slate-400 hover:text-red-600 cursor-pointer"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </div>

                      {isEditingThis && (
                        <div className="pt-3 border-t border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/70 rounded-xl p-3 space-y-2.5 text-xs">
                          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                            <div className="sm:col-span-2 space-y-1">
                              <label className="text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                                {tr(language, 'প্রোডাক্টের নাম', 'Product Name', 'प्रोडक्ट नाम')}
                              </label>
                              <input
                                type="text"
                                required
                                value={editProdDraft.name}
                                onChange={(e) => setEditProdDraft((d) => ({ ...d, name: e.target.value }))}
                                placeholder={tr(language, 'প্রোডাক্টের নাম', 'Product name', 'प्रोडक्ट का नाम')}
                                className="w-full px-2.5 py-1.5 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg text-xs"
                              />
                            </div>
                            <div className="space-y-1">
                              <label className="text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                                {tr(language, 'ছাড়ের ট্যাগ', 'Discount Tag', 'छूट टैग')}
                              </label>
                              <input
                                type="text"
                                value={editProdDraft.discountLabel}
                                onChange={(e) => setEditProdDraft((d) => ({ ...d, discountLabel: e.target.value }))}
                                placeholder={tr(language, 'ছাড়ের ট্যাগ (ঐচ্ছিক)', 'Discount tag (optional)', 'छूट टैग')}
                                className="w-full px-2.5 py-1.5 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg text-xs"
                              />
                            </div>
                          </div>

                          <div className="space-y-1">
                            <label className="text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                              {tr(language, 'সংক্ষিপ্ত বিবরণ', 'Description', 'विवरण')}
                            </label>
                            <textarea
                              rows={2}
                              value={editProdDraft.description}
                              onChange={(e) => setEditProdDraft((d) => ({ ...d, description: e.target.value }))}
                              placeholder={tr(language, 'সংক্ষিপ্ত বিবরণ', 'Product details', 'विवरण')}
                              className="w-full px-2.5 py-1.5 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg text-xs resize-none"
                            />
                          </div>

                          <div className="flex flex-wrap items-center gap-4 font-semibold">
                            <label className="flex items-center gap-1.5">
                              <span>Price ₹</span>
                              <input
                                type="number"
                                value={editProdDraft.price}
                                onChange={(e) => setEditProdDraft((d) => ({ ...d, price: e.target.value }))}
                                className="w-20 px-2 py-1 font-mono bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded"
                              />
                            </label>
                            <label className="flex items-center gap-1.5">
                              <span>MRP ₹</span>
                              <input
                                type="number"
                                value={editProdDraft.mrp}
                                onChange={(e) => setEditProdDraft((d) => ({ ...d, mrp: e.target.value }))}
                                className="w-20 px-2 py-1 font-mono bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded"
                              />
                            </label>
                            <label className="flex items-center gap-1.5 cursor-pointer">
                              <input
                                type="checkbox"
                                checked={editProdDraft.returnable}
                                onChange={(e) => setEditProdDraft((d) => ({ ...d, returnable: e.target.checked }))}
                              />
                              <span>{tr(language, 'রিটার্নযোগ্য', 'Returnable', 'रिटर्न योग्य')}</span>
                            </label>
                            <label className="flex items-center gap-1.5 cursor-pointer">
                              <input
                                type="checkbox"
                                checked={editProdDraft.cancelable}
                                onChange={(e) => setEditProdDraft((d) => ({ ...d, cancelable: e.target.checked }))}
                              />
                              <span>{tr(language, 'ক্যানসেলযোগ্য', 'Cancelable', 'रद्द करने योग्य')}</span>
                            </label>
                          </div>
                          <div className="flex gap-2">
                            <input
                              type="text"
                              value={editProdDraft.returnPolicyNote}
                              onChange={(e) => setEditProdDraft((d) => ({ ...d, returnPolicyNote: e.target.value }))}
                              placeholder={tr(language, 'রিটার্ন শর্ত নোট (ঐচ্ছিক)', 'Return condition note (optional)', 'रिटर्न नोट')}
                              className="flex-1 px-2.5 py-1.5 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg text-xs"
                            />
                            <button
                              type="button"
                              onClick={() => handleSaveProductEdit(prod.id)}
                              className="px-3.5 py-1.5 bg-blue-700 hover:bg-blue-800 text-white font-bold rounded-lg cursor-pointer"
                            >
                              {tr(language, 'সেভ করুন', 'Save', 'सेव करें')}
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Tab 3: Gallery Offer Boost */}
          {activeTab === 'offers' && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
              <form
                onSubmit={handlePublishOffer}
                className="lg:col-span-6 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 space-y-4"
              >
                <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
                  {tr(language, `হাইলাইট অফার বুস্ট (PIN ${shop.pinCode})`, `Boost Highlight Offer (PIN ${shop.pinCode})`, `हाइलाइट ऑफर बूस्ट (PIN ${shop.pinCode})`)}
                </h2>
                {!isApproved && (
                  <p className="p-3 rounded-lg bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 text-xs text-amber-800 dark:text-amber-300">
                    {tr(language, 'দোকান অনুমোদিত হলে অফার বুস্ট করতে পারবেন।', 'Requires shop approval before boosting offers.', 'ऑफर बूस्ट के लिए दुकान की स्वीकृति आवश्यक है।')}
                  </p>
                )}
                <input
                  type="text"
                  required
                  disabled={!isApproved}
                  value={offerTitle}
                  onChange={(e) => setOfferTitle(e.target.value)}
                  placeholder={tr(language, 'অফারের শিরোনাম', 'Offer headline', 'ऑफर का शीर्षक')}
                  className="w-full px-3.5 py-2.5 text-sm bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg"
                />
                <textarea
                  required
                  disabled={!isApproved}
                  rows={3}
                  value={offerText}
                  onChange={(e) => setOfferText(e.target.value)}
                  placeholder={tr(language, 'অফারের বিবরণ', 'Offer details', 'ऑफर का विवरण')}
                  className="w-full px-3.5 py-2.5 text-sm bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg"
                />
                <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 space-y-3">
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      disabled={!isApproved}
                      onClick={() => setOfferMediaType('image')}
                      className={`py-2 px-3 text-xs font-semibold rounded-lg border cursor-pointer ${
                        offerMediaType === 'image' ? 'bg-blue-700 border-blue-700 text-white' : 'bg-white dark:bg-slate-800 border-slate-300 dark:border-slate-700'
                      }`}
                    >
                      {tr(language, 'গ্যালারি ছবি', 'Gallery Photo', 'गैलरी फोटो')}
                    </button>
                    <button
                      type="button"
                      disabled={!isApproved}
                      onClick={() => setOfferMediaType('video')}
                      className={`py-2 px-3 text-xs font-semibold rounded-lg border cursor-pointer ${
                        offerMediaType === 'video' ? 'bg-blue-700 border-blue-700 text-white' : 'bg-white dark:bg-slate-800 border-slate-300 dark:border-slate-700'
                      }`}
                    >
                      {tr(language, 'শর্ট ভিডিও', 'Short Video', 'शॉर्ट वीडियो')}
                    </button>
                  </div>
                  <input
                    type="file"
                    accept={offerMediaType === 'video' ? 'video/*' : 'image/*,video/*'}
                    disabled={!isApproved}
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      if (file) {
                        void handleMediaFileCompress(file, 'offer', (url, kind) => {
                          setOfferMediaUrl(url);
                          setOfferMediaType(kind);
                        });
                      }
                    }}
                    className="block w-full text-xs text-slate-600 dark:text-slate-400"
                  />
                  <input
                    type="url"
                    disabled={!isApproved}
                    value={offerMediaUrl.startsWith('data:') ? '' : offerMediaUrl}
                    onChange={(e) => setOfferMediaUrl(e.target.value)}
                    placeholder={tr(language, 'ছবি বা ভিডিও লিংক (URL)', 'Image or video link (URL)', 'फ़ोटो या वीडियो लिंक (URL)')}
                    className="w-full px-3 py-2 text-xs bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg"
                  />
                </div>

                {/* Offer Boost Coupon Box ("Have you any coupon code?") */}
                <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 space-y-2">
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="font-bold text-slate-800 dark:text-slate-200">
                      {tr(language, 'অফার বুস্ট ফি', 'Offer Boost Fee', 'ऑफर बूस्ट शुल्क')}
                    </span>
                    <div className="flex items-baseline gap-2 font-mono tabular-nums">
                      {activeOfferCoupon && effectiveOfferFee < config.offerBoostFee && (
                        <span className="line-through text-slate-400">₹{config.offerBoostFee}</span>
                      )}
                      <span className="text-sm font-black text-blue-700 dark:text-blue-400">₹{effectiveOfferFee}</span>
                    </div>
                  </div>
                  <p className="text-xs font-semibold text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
                    <TicketPercent className="w-3.5 h-3.5 text-blue-700 dark:text-blue-400 shrink-0" />
                    <span>{tr(language, 'আপনার কাছে কি কোনো কুপন কোড আছে?', 'Have you any coupon code?', 'क्या आपके पास कोई कूपन कोड है?')}</span>
                  </p>
                  {activeOfferCoupon ? (
                    <div className="flex items-center justify-between gap-2 px-3 py-1.5 rounded-lg bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800 text-xs text-emerald-800 dark:text-emerald-200">
                      <span className="font-mono font-bold">
                        {activeOfferCoupon.code} · ₹{config.offerBoostFee} → ₹{effectiveOfferFee} (−₹{offerDiscountAmount})
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          setOfferAppliedCoupon(null);
                          setOfferCouponInput('');
                          setOfferCouponError('');
                        }}
                        className="p-0.5 hover:text-red-600 cursor-pointer"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ) : (
                    <div className="flex gap-2">
                      <input
                        type="text"
                        disabled={!isApproved}
                        value={offerCouponInput}
                        onChange={(e) => {
                          setOfferCouponInput(e.target.value.toUpperCase());
                          setOfferCouponError('');
                        }}
                        placeholder={tr(language, 'কুপন কোড লিখুন', 'Enter coupon code', 'कूपन कोड लिखें')}
                        className="min-w-0 flex-1 px-3 py-1.5 text-xs font-mono uppercase bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg"
                      />
                      <button
                        type="button"
                        disabled={!isApproved}
                        onClick={() => {
                          const res = evaluateCouponForShopFee(
                            allCoupons,
                            offerCouponInput,
                            config.offerBoostFee,
                            language,
                            'offer_boost'
                          );
                          if (res.ok) {
                            setOfferAppliedCoupon(res.coupon);
                            setOfferCouponInput(res.coupon.code);
                            setOfferCouponError('');
                          } else {
                            setOfferCouponError(res.error);
                          }
                        }}
                        className="px-3 py-1.5 text-xs font-bold bg-slate-900 dark:bg-blue-600 text-white rounded-lg cursor-pointer shrink-0"
                      >
                        {tr(language, 'প্রয়োগ', 'Apply', 'लागू')}
                      </button>
                    </div>
                  )}
                  {offerCouponError && <p className="text-[11px] text-red-600 dark:text-red-400">{offerCouponError}</p>}
                </div>

                {activeOfferCoupon && effectiveOfferFee === 0 ? (
                  <button
                    type="button"
                    disabled={!isApproved || offerSubmitting || mediaUploading === 'offer'}
                    onClick={() => void publishOffer(`COUPON:${activeOfferCoupon.code}`)}
                    className="w-full py-3 bg-emerald-700 hover:bg-emerald-800 disabled:opacity-45 text-white text-xs font-bold rounded-xl cursor-pointer"
                  >
                    {offerSubmitting
                      ? '...'
                      : tr(language, `কুপন (${activeOfferCoupon.code}) দিয়ে বিনামূল্যে (₹0) পাবলিশ করুন`, `Publish Free via Coupon (${activeOfferCoupon.code})`, `कूपन (${activeOfferCoupon.code}) से मुफ्त प्रकाशित करें`)}
                  </button>
                ) : (
                  <>
                    {config.ownerPaymentGateway === 'both' && (
                      <div className="p-1 bg-slate-100 dark:bg-slate-800 rounded-xl grid grid-cols-2 gap-1">
                        <button
                          type="button"
                          onClick={() => setOfferPayMethod('razorpay')}
                          className={`py-2 text-xs font-bold rounded-lg cursor-pointer ${
                            offerPayMethod === 'razorpay' ? 'bg-white dark:bg-slate-900 text-blue-700' : 'text-slate-500'
                          }`}
                        >
                          Razorpay
                        </button>
                        <button
                          type="button"
                          onClick={() => setOfferPayMethod('upi_qr')}
                          className={`py-2 text-xs font-bold rounded-lg cursor-pointer ${
                            offerPayMethod === 'upi_qr' ? 'bg-white dark:bg-slate-900 text-blue-700' : 'text-slate-500'
                          }`}
                        >
                          UPI / QR
                        </button>
                      </div>
                    )}

                    {(config.ownerPaymentGateway === 'razorpay' ||
                      (config.ownerPaymentGateway === 'both' && offerPayMethod === 'razorpay')) ? (
                      <div className="space-y-3">
                        {offerPayError && (
                          <p className="text-xs text-red-600 font-semibold">{offerPayError}</p>
                        )}
                        <button
                          type="button"
                          disabled={!isApproved || offerSubmitting || offerRazorpayLoading || mediaUploading === 'offer'}
                          onClick={() => (offerPaymentRef.trim() ? void publishOffer() : void handlePayOfferBoostRazorpay())}
                          className="w-full py-3 bg-blue-700 hover:bg-blue-800 disabled:opacity-45 text-white text-xs font-bold rounded-xl cursor-pointer"
                        >
                          {offerRazorpayLoading || offerSubmitting
                            ? '...'
                            : tr(language, `Razorpay দিয়ে ₹${effectiveOfferFee} পেমেন্ট করে বুস্ট করুন`, `Pay ₹${effectiveOfferFee} Boost Fee (Razorpay)`, `Razorpay से ₹${effectiveOfferFee} भुगतान करें`)}
                        </button>
                      </div>
                    ) : (
                      <FlipkartPaymentGateway
                        upiId={config.ownerUpiId}
                        payeeName={config.ownerPayeeName || 'Mycarts App Owner'}
                        amount={effectiveOfferFee}
                        note={`Offer Boost: ${offerTitle.trim() || shop.name}`}
                        qrImageUrl={config.ownerQrUrl}
                        phonePeNumber={config.ownerPhonePeNumber}
                        merchantCode={config.ownerMerchantCode}
                        showCodOption={false}
                        allowPayLater={false}
                        upiRef={offerPaymentRef}
                        onUpiRefChange={(val) => {
                          setOfferPaymentRef(val);
                          setOfferPayError('');
                        }}
                        onSubmit={() => void publishOffer()}
                        submitting={offerSubmitting}
                        errorMessage={offerPayError}
                        language={language}
                        title={tr(language, `অফার বুস্ট ফি (₹${effectiveOfferFee})`, `Offer Boost Fee (₹${effectiveOfferFee})`, `ऑफर बूस्ट शुल्क (₹${effectiveOfferFee})`)}
                        submitLabel={tr(language, 'UTR দিয়ে অফার পাবলিশ করুন', 'Submit UTR & Publish', 'UTR से प्रकाशित करें')}
                      />
                    )}
                  </>
                )}
              </form>

              <div className="lg:col-span-6 space-y-3">
                <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">
                  {tr(language, 'আপনার হাইলাইট অফারসমূহ', 'Your Highlight Offers', 'आपके हाइलाइट ऑफर्स')}
                </h3>
                {offers.map((of) => (
                  <div
                    key={of.id}
                    className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-3 flex items-center gap-3"
                  >
                    {of.mediaType === 'video' ? (
                      <video src={of.mediaUrl} className="w-20 h-16 object-cover rounded-lg bg-slate-900 shrink-0" />
                    ) : (
                      <img
                        src={of.mediaUrl || FALLBACK_OFFER_IMG}
                        alt={of.title}
                        referrerPolicy="no-referrer"
                        onError={(e) => {
                          (e.currentTarget as HTMLImageElement).src = FALLBACK_OFFER_IMG;
                        }}
                        className="w-20 h-16 object-cover rounded-lg shrink-0"
                      />
                    )}
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-bold text-slate-900 dark:text-slate-100 truncate">
                        {pickLocalized(of.titleI18n, of.title, language)}
                      </p>
                      <p className="text-xs text-slate-500 dark:text-slate-400 line-clamp-1">
                        {pickLocalized(of.offerTextI18n, of.offerText, language)}
                      </p>
                      <p className="text-[11px] font-mono text-emerald-700 dark:text-emerald-400">
                        {of.status} · ₹{of.boostFeePaid}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleDeleteOffer(of.id)}
                      className="p-2 text-slate-400 hover:text-red-600 cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Tab 4: Shop Promo Coupons */}
          {activeTab === 'coupons' && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
              <form
                onSubmit={handleAddCoupon}
                className="lg:col-span-5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 space-y-3"
              >
                <div className="space-y-1">
                  <h2 className="text-base font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
                    <TicketPercent className="w-4 h-4 text-blue-700 dark:text-blue-400" />
                    {tr(language, 'নতুন প্রোমো কুপন তৈরি করুন', 'Create Shop Promo Coupon', 'नया प्रोमो कूपन बनाएं')}
                  </h2>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    {tr(
                      language,
                      'নির্দিষ্ট পণ্য বা পুরো দোকানের জন্য অফার দাম, মেয়াদ (দিন) এবং সর্বোচ্চ ব্যবহারকারী সেট করুন।',
                      'Set offer price or discount for a specific product or all items, offer days, and max customers.',
                      'किसी उत्पाद या पूरी दुकान के लिए ऑफ़र मूल्य, दिन और अधिकतम उपयोगकर्ता सेट करें।'
                    )}
                  </p>
                </div>
                <input
                  type="text"
                  required
                  value={couponCode}
                  onChange={(e) => setCouponCode(e.target.value.toUpperCase())}
                  placeholder={tr(language, 'কুপন কোড লিখুন (যেমন SAVE99)', 'Enter coupon code (e.g. SAVE99)', 'कूपन कोड लिखें')}
                  className="w-full px-3 py-2 text-sm font-mono uppercase bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg"
                />
                <input
                  type="text"
                  value={couponTitle}
                  onChange={(e) => setCouponTitle(e.target.value)}
                  placeholder={tr(language, 'কুপনের শিরোনাম (ঐচ্ছিক)', 'Coupon title (optional)', 'कूपन शीर्षक (वैकल्पिक)')}
                  className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg"
                />
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1">
                    {tr(language, 'কোন পণ্যে প্রযোজ্য হবে', 'Applies To Product', 'किस उत्पाद पर लागू होगा')}
                  </label>
                  <select
                    value={couponProductId}
                    onChange={(e) => setCouponProductId(e.target.value)}
                    className="w-full px-3 py-2 text-xs bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg"
                  >
                    <option value="">
                      {tr(language, 'দোকানের সকল পণ্যে (All Products)', 'All Shop Products', 'दुकान के सभी उत्पाद')}
                    </option>
                    {products.map((p) => (
                      <option key={p.id} value={p.id}>
                        {pickLocalized(p.nameI18n, p.name, language)} (₹{p.price})
                      </option>
                    ))}
                  </select>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1">
                      {tr(language, 'অফারের ধরন', 'Offer Type', 'ऑफ़र प्रकार')}
                    </label>
                    <select
                      value={couponType}
                      onChange={(e) => setCouponType(e.target.value as CouponDiscountType)}
                      className="w-full px-3 py-2 text-xs bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg"
                    >
                      <option value="fixed_price">{tr(language, 'অফার দাম (₹)', 'Offer Price (₹)', 'ऑफ़र मूल्य (₹)')}</option>
                      <option value="percent">{tr(language, 'শতাংশ ছাড় (%)', 'Percent Off (%)', 'प्रतिशत छूट (%)')}</option>
                      <option value="flat">{tr(language, 'ফ্ল্যাট ছাড় (₹)', 'Flat Off (₹)', 'फ्लैट छूट (₹)')}</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1">
                      {couponType === 'fixed_price'
                        ? tr(language, 'অফার দাম (₹)', 'Offer Price (₹)', 'ऑफ़र मूल्य (₹)')
                        : couponType === 'percent'
                          ? tr(language, 'ছাড় (%)', 'Discount (%)', 'छूट (%)')
                          : tr(language, 'ছাড় (₹)', 'Flat Off (₹)', 'छूट (₹)')}
                    </label>
                    <input
                      type="number"
                      required
                      min={couponType === 'fixed_price' ? 0 : 1}
                      value={couponValue}
                      onChange={(e) => setCouponValue(e.target.value)}
                      placeholder={couponType === 'percent' ? '%' : '₹'}
                      className="w-full px-3 py-2 text-sm font-mono bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg"
                    />
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1">
                      {tr(language, 'কত দিন চলবে (দিন)', 'Valid Days (0=No limit)', 'कितने दिन चलेगा')}
                    </label>
                    <input
                      type="number"
                      min={0}
                      value={couponValidDays}
                      onChange={(e) => setCouponValidDays(e.target.value)}
                      className="w-full px-3 py-2 text-xs font-mono bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1">
                      {tr(language, 'সর্বোচ্চ কতজন পাবে', 'Max Users (0=Unlimited)', 'अधिकतम उपयोगकर्ता')}
                    </label>
                    <input
                      type="number"
                      min={0}
                      value={couponMaxUses}
                      onChange={(e) => setCouponMaxUses(e.target.value)}
                      className="w-full px-3 py-2 text-xs font-mono bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg"
                    />
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1">
                      {tr(language, 'সর্বনিম্ন অর্ডার (₹)', 'Min Order ₹', 'न्यूनतम ऑर्डर ₹')}
                    </label>
                    <input
                      type="number"
                      min={0}
                      value={couponMinOrder}
                      onChange={(e) => setCouponMinOrder(e.target.value)}
                      className="w-full px-3 py-2 text-xs font-mono bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg"
                    />
                  </div>
                  {couponType === 'percent' && (
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1">
                        {tr(language, 'সর্বোচ্চ ছাড় (₹)', 'Max Discount ₹', 'अधिकतम छूट ₹')}
                      </label>
                      <input
                        type="number"
                        min={1}
                        value={couponMaxDiscount}
                        onChange={(e) => setCouponMaxDiscount(e.target.value)}
                        className="w-full px-3 py-2 text-xs font-mono bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg"
                      />
                    </div>
                  )}
                </div>
                <button
                  type="submit"
                  disabled={couponSaving}
                  className="w-full py-2.5 bg-blue-700 hover:bg-blue-800 text-white text-xs font-bold rounded-xl cursor-pointer"
                >
                  {couponSaving ? '...' : tr(language, 'কুপন তৈরি করুন', 'Create Coupon', 'कूपन बनाएं')}
                </button>
              </form>

              <div className="lg:col-span-7 space-y-3">
                {shopCoupons.length === 0 ? (
                  <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 text-xs text-slate-500 dark:text-slate-400">
                    {tr(language, 'এখনো কোনো প্রোমো কুপন তৈরি হয়নি।', 'No promo coupons created yet.', 'अभी तक कोई कूपन नहीं बना है।')}
                  </div>
                ) : (
                  shopCoupons.map((cpn) => (
                    <div
                      key={cpn.id}
                      className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3"
                    >
                      <div className="space-y-0.5 min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <p className="text-sm font-black font-mono text-blue-700 dark:text-blue-400">{cpn.code}</p>
                          <span
                            className={`px-2 py-0.5 text-[10px] font-bold rounded ${
                              cpn.isActive
                                ? 'bg-emerald-100 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300'
                                : 'bg-red-100 dark:bg-red-950/60 text-red-700 dark:text-red-300'
                            }`}
                          >
                            {cpn.isActive
                              ? tr(language, 'অফার চালু', 'Active', 'सक्रिय')
                              : tr(language, 'অফার বন্ধ', 'Closed', 'बंद')}
                          </span>
                          {cpn.productName && (
                            <span className="px-2 py-0.5 text-[10px] font-bold rounded bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300">
                              {cpn.productName}
                            </span>
                          )}
                        </div>
                        <p className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                          {formatCouponValueLabel(cpn, language)}
                          {cpn.minOrderAmount > 0 ? ` · Min ₹${cpn.minOrderAmount}` : ''}
                          {cpn.maxDiscount ? ` · Max ₹${cpn.maxDiscount}` : ''}
                        </p>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400">
                          {formatCouponUsageLabel(cpn, language)} · {formatCouponValidityLabel(cpn, language)}
                        </p>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() => toggleCouponFirestore(cpn.id, !cpn.isActive)}
                          className={`px-3 py-1.5 text-xs font-semibold rounded-lg border cursor-pointer ${
                            cpn.isActive
                              ? 'bg-amber-50 dark:bg-amber-950/50 border-amber-200 dark:border-amber-800 text-amber-800 dark:text-amber-300 hover:bg-amber-100'
                              : 'bg-emerald-50 dark:bg-emerald-950/50 border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-300 hover:bg-emerald-100'
                          }`}
                        >
                          {cpn.isActive
                            ? tr(language, 'অফার বন্ধ করুন', 'Close Offer', 'ऑफ़र बंद करें')
                            : tr(language, 'আবার চালু করুন', 'Reopen Offer', 'फिर से चालू करें')}
                        </button>
                        <button
                          type="button"
                          title={tr(language, 'অফার মুছুন', 'Delete Offer', 'ऑफ़र हटाएं')}
                          onClick={() => deleteCouponFirestore(cpn.id)}
                          className="p-1.5 text-slate-400 hover:text-red-600 cursor-pointer"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          )}

          {/* Tab 5: Independent Settings Cards */}
          {activeTab === 'settings' && (
            <div className="space-y-6">
              {/* Card 1: Basic Info */}
              <form
                onSubmit={handleSaveShopBasicInfo}
                className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 space-y-4"
              >
                <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
                  {tr(language, '১. দোকানের নাম, ঠিকানা ও যোগাযোগের তথ্য', '1. Shop Basic Details & Contact Info', '1. दुकान का नाम, पता और संपर्क जानकारी')}
                </h2>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                  <input
                    type="text"
                    required
                    value={shopName}
                    onChange={(e) => {
                      dirtyShopRef.current = true;
                      setShopName(e.target.value);
                    }}
                    placeholder={tr(language, 'দোকানের নাম', 'Shop Name', 'दुकान का नाम')}
                    className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg"
                  />
                  <select
                    value={category}
                    onChange={(e) => {
                      dirtyShopRef.current = true;
                      setCategory(e.target.value as ShopCategory);
                    }}
                    className="w-full px-3 py-2 text-sm border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800"
                  >
                    <option value="grocery">{t(language, 'grocery')}</option>
                    {(medicineEnabled || category === 'pharmacy') && <option value="pharmacy">{t(language, 'pharmacy')}</option>}
                    {(medicineEnabled || category === 'clinic') && <option value="clinic">{t(language, 'clinic')}</option>}
                    <option value="food">{t(language, 'food')}</option>
                    <option value="coaching">{t(language, 'coaching')}</option>
                    <option value="electronics">{t(language, 'electronics')}</option>
                    <option value="sports">{t(language, 'sports')}</option>
                    <option value="general">{t(language, 'general')}</option>
                  </select>
                  <input
                    type="text"
                    required
                    maxLength={6}
                    value={pinCode}
                    onChange={(e) => {
                      dirtyShopRef.current = true;
                      setPinCode(e.target.value.replace(/\D/g, '').slice(0, 6));
                    }}
                    className="w-full px-3 py-2 text-sm font-mono bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg"
                  />
                  <input
                    type="text"
                    value={hours}
                    onChange={(e) => {
                      dirtyShopRef.current = true;
                      setHours(e.target.value);
                    }}
                    className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg"
                  />
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <input
                    type="text"
                    value={areaName}
                    onChange={(e) => {
                      dirtyShopRef.current = true;
                      setAreaName(e.target.value);
                    }}
                    placeholder={t(language, 'areaLabel')}
                    className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg"
                  />
                  <input
                    type="text"
                    value={address}
                    onChange={(e) => {
                      dirtyShopRef.current = true;
                      setAddress(e.target.value);
                    }}
                    placeholder={t(language, 'addressLabel')}
                    className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg"
                  />
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <input
                    type="tel"
                    value={phone}
                    onChange={(e) => {
                      dirtyShopRef.current = true;
                      setPhone(e.target.value);
                    }}
                    placeholder="Phone"
                    className="w-full px-3 py-2 text-sm font-mono bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg"
                  />
                  <input
                    type="tel"
                    value={whatsappNumber}
                    onChange={(e) => {
                      dirtyShopRef.current = true;
                      setWhatsappNumber(e.target.value);
                    }}
                    placeholder="WhatsApp"
                    className="w-full px-3 py-2 text-sm font-mono bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg"
                  />
                  <input
                    type="text"
                    value={refundPolicyNote}
                    onChange={(e) => {
                      dirtyShopRef.current = true;
                      setRefundPolicyNote(e.target.value);
                    }}
                    placeholder={tr(language, 'রিফান্ড নোট', 'Refund policy note', 'रिफंड नोट')}
                    className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg"
                  />
                </div>
                {basicSuccess && <p className="text-xs font-semibold text-emerald-700 dark:text-emerald-300">{basicSuccess}</p>}
                {basicError && <p className="text-xs font-semibold text-red-600 dark:text-red-300">{basicError}</p>}
                <button
                  type="submit"
                  disabled={basicSaving}
                  className="px-5 py-2.5 bg-blue-700 hover:bg-blue-800 disabled:opacity-40 text-white text-xs font-bold rounded-xl cursor-pointer"
                >
                  {basicSaving ? '...' : tr(language, 'মূল তথ্য সেভ করুন', 'Save Basic Info', 'बुनियादी जानकारी सेव करें')}
                </button>
              </form>

              {/* Card 2: Delivery & Map Location */}
              <form
                onSubmit={handleSaveShopDeliveryAndMap}
                className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 space-y-4"
              >
                <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
                  {tr(language, '২. ডেলিভারি ও ম্যাপ লোকেশন', '2. Delivery Settings & Map Location', '2. डिलीवरी और मैप लोकेशन')}
                </h2>
                <input
                  type="text"
                  value={deliveryTerms}
                  onChange={(e) => {
                    dirtyShopRef.current = true;
                    setDeliveryTerms(e.target.value);
                  }}
                  placeholder={tr(language, 'ডেলিভারির শর্তাবলি লিখুন', 'Delivery terms', 'डिलीवरी शर्तें')}
                  className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg"
                />
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs font-semibold">
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={isOpen}
                      onChange={(e) => {
                        dirtyShopRef.current = true;
                        setIsOpen(e.target.checked);
                      }}
                    />
                    <span>{tr(language, 'দোকান এখন খোলা আছে', 'Shop Open Now', 'दुकान अभी खुली है')}</span>
                  </label>
                  <label className="flex flex-wrap items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={hasHomeDelivery}
                      onChange={(e) => {
                        dirtyShopRef.current = true;
                        setHasHomeDelivery(e.target.checked);
                      }}
                    />
                    <span>{tr(language, 'হোম ডেলিভারি ₹', 'Home Delivery ₹', 'होम डिलीवरी ₹')}</span>
                    <input
                      type="number"
                      value={deliveryCharge}
                      onChange={(e) => {
                        dirtyShopRef.current = true;
                        setDeliveryCharge(Number(e.target.value));
                      }}
                      className="w-16 px-2 py-0.5 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded font-mono"
                    />
                  </label>
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={codEnabled}
                      onChange={(e) => {
                        dirtyShopRef.current = true;
                        setCodEnabled(e.target.checked);
                      }}
                    />
                    <span>{tr(language, 'COD চালু', 'COD Enabled', 'COD चालू')}</span>
                  </label>
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={onlineUpiEnabled}
                      onChange={(e) => {
                        dirtyShopRef.current = true;
                        setOnlineUpiEnabled(e.target.checked);
                      }}
                    />
                    <span>{tr(language, 'অনলাইন / UPI চালু', 'Online / UPI Enabled', 'ऑनलाइन / UPI चालू')}</span>
                  </label>
                </div>
                <MapLocationWidget
                  lat={coords.lat}
                  lng={coords.lng}
                  interactive={true}
                  onChange={(c) => {
                    dirtyShopRef.current = true;
                    setCoords(c);
                  }}
                  heightClass="h-56"
                  language={language}
                />
                {deliverySuccess && <p className="text-xs font-semibold text-emerald-700 dark:text-emerald-300">{deliverySuccess}</p>}
                {deliveryError && <p className="text-xs font-semibold text-red-600 dark:text-red-300">{deliveryError}</p>}
                <button
                  type="submit"
                  disabled={deliverySaving}
                  className="px-5 py-2.5 bg-slate-900 dark:bg-blue-600 text-white text-xs font-bold rounded-xl cursor-pointer"
                >
                  {deliverySaving ? '...' : tr(language, 'ডেলিভারি ও ম্যাপ সেভ করুন', 'Save Delivery & Map', 'डिलीवरी व मैप सेव करें')}
                </button>
              </form>

              {/* Card 3: Payment Gateway & Razorpay */}
              <form
                onSubmit={handleSaveShopGatewaySettings}
                className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 space-y-4"
              >
                <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
                  {tr(language, '৩. কাস্টমার অনলাইন পেমেন্ট ও Razorpay', '3. Customer Online Payment Method & Razorpay', '3. ग्राहक ऑनलाइन भुगतान और Razorpay')}
                </h2>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                  {(['upi_qr', 'razorpay', 'both'] as const).map((m) => (
                    <button
                      key={m}
                      type="button"
                      onClick={() => {
                        dirtyShopRef.current = true;
                        setPaymentGatewayMode(m);
                      }}
                      className={`p-3 rounded-xl border text-left text-xs font-bold cursor-pointer ${
                        paymentGatewayMode === m
                          ? 'bg-blue-700 border-blue-700 text-white'
                          : 'bg-white dark:bg-slate-800 border-slate-300 dark:border-slate-700'
                      }`}
                    >
                      {m === 'upi_qr' ? 'Direct UPI / QR (All Apps)' : m === 'razorpay' ? 'Razorpay Checkout' : 'Both (UPI QR + Razorpay)'}
                    </button>
                  ))}
                </div>
                {(paymentGatewayMode === 'razorpay' || paymentGatewayMode === 'both') && (
                  <div className="p-4 rounded-xl bg-indigo-50/50 dark:bg-indigo-950/30 border border-indigo-200 dark:border-indigo-900 space-y-3">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <input
                        type="text"
                        value={shopRazorpayKeyId}
                        onChange={(e) => {
                          dirtyShopRef.current = true;
                          setShopRzpTestResult(null);
                          setShopRazorpayKeyId(e.target.value);
                        }}
                        placeholder="Razorpay Key ID"
                        className="w-full px-3 py-2 text-xs font-mono bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg"
                      />
                      <div className="relative">
                        <input
                          type={showShopRzpSecret ? 'text' : 'password'}
                          value={shopRazorpayKeySecret}
                          onChange={(e) => {
                            dirtyShopRef.current = true;
                            setShopRazorpayKeySecret(e.target.value);
                          }}
                          placeholder={
                            shop.razorpaySecretConfigured
                              ? tr(language, 'সেভ করা আছে (বদলাতে চাইলে লিখুন)', 'Saved (enter to update)', 'सेव है (बदलने के लिए लिखें)')
                              : tr(language, 'Key Secret (ঐচ্ছিক)', 'Key Secret (Optional)', 'Key Secret (वैकल्पिक)')
                          }
                          className="w-full pl-3 pr-9 py-2 text-xs font-mono bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg"
                        />
                        <button
                          type="button"
                          onClick={() => setShowShopRzpSecret((v) => !v)}
                          className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-500 cursor-pointer"
                        >
                          {showShopRzpSecret ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                        </button>
                      </div>
                    </div>
                    <button
                      type="button"
                      disabled={shopRzpTesting || !shopRazorpayKeyId.trim()}
                      onClick={handleTestShopRazorpayKey}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold text-indigo-800 dark:text-indigo-200 bg-white dark:bg-slate-800 border border-indigo-300 rounded-lg cursor-pointer"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      <span>{shopRzpTesting ? '...' : tr(language, 'দোকানের Razorpay যাচাই করুন', 'Verify Shop Razorpay Key', 'Razorpay वेरीफाई करें')}</span>
                    </button>
                    {shopRzpTestResult && (
                      <p className={`text-xs font-semibold ${shopRzpTestResult.ok ? 'text-emerald-700 dark:text-emerald-300' : 'text-red-600 dark:text-red-300'}`}>
                        {shopRzpTestResult.msg}
                      </p>
                    )}
                    {shopRzpStatus.checked && !shopRzpStatus.upiEnabled && (
                      <p className="text-[11px] font-semibold text-amber-800 dark:text-amber-300">
                        {tr(language, 'এই Key ID-তে Card/NetBanking চালু; UPI-এর জন্য "Both" রাখুন।', 'Card/NetBanking active; keep "Both" enabled for Direct UPI.', 'Card/NetBanking सक्रिय है; UPI के लिए "Both" रखें।')}
                      </p>
                    )}
                  </div>
                )}
                {gatewaySuccess && <p className="text-xs font-semibold text-emerald-700 dark:text-emerald-300">{gatewaySuccess}</p>}
                {gatewayError && <p className="text-xs font-semibold text-red-600 dark:text-red-300">{gatewayError}</p>}
                <button
                  type="submit"
                  disabled={gatewaySaving}
                  className="px-5 py-2.5 bg-slate-900 dark:bg-blue-600 text-white text-xs font-bold rounded-xl cursor-pointer"
                >
                  {gatewaySaving ? '...' : tr(language, 'পেমেন্ট অপশন সেভ করুন', 'Save Payment Method', 'भुगतान माध्यम सेव करें')}
                </button>
              </form>

              {/* Card 4: Direct UPI & QR Scanner */}
              {(paymentGatewayMode === 'upi_qr' || paymentGatewayMode === 'both') && (
                <form
                  onSubmit={handleSaveShopUpiQrSettings}
                  className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 space-y-4"
                >
                  <h2 className="text-base font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
                    <QrCode className="w-4 h-4 text-blue-700" />
                    <span>{tr(language, '৪. দোকানের UPI ও QR স্ক্যানার সেটিংস', '4. Shop UPI & QR Scanner Settings', '4. दुकान UPI और QR स्कैनर सेटिंग्स')}</span>
                  </h2>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <input
                      type="text"
                      value={upiId}
                      onChange={(e) => {
                        dirtyShopRef.current = true;
                        setUpiId(e.target.value);
                      }}
                      placeholder={tr(language, 'দোকানের UPI আইডি', 'Shop UPI ID', 'दुकान की UPI ID')}
                      className="w-full px-3 py-2 text-sm font-mono bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg"
                    />
                    <input
                      type="file"
                      accept="image/*"
                      onChange={(e) => {
                        const file = e.target.files?.[0];
                        if (file) void handleShopQrUpload(file);
                      }}
                      className="block w-full text-xs bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg p-1.5"
                    />
                  </div>
                  {qrLinkStatus && <p className="text-xs font-semibold text-emerald-700 dark:text-emerald-300">{qrLinkStatus}</p>}
                  {qrImageUrl && (
                    <div className="flex items-center gap-3 p-2.5 bg-slate-50 dark:bg-slate-800 rounded-xl max-w-sm">
                      <img src={qrImageUrl} alt="Shop QR" className="w-16 h-16 object-contain bg-white rounded p-1" />
                      <div className="text-xs font-mono truncate">{upiId}</div>
                    </div>
                  )}
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <input
                      type="text"
                      value={upiPayeeName}
                      onChange={(e) => {
                        dirtyShopRef.current = true;
                        setUpiPayeeName(e.target.value);
                      }}
                      placeholder={tr(language, 'প্রাপকের নাম', 'Payee Name', 'प्राप्तकर्ता')}
                      className="w-full px-3 py-2 text-xs bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg"
                    />
                    <input
                      type="tel"
                      maxLength={10}
                      value={phonePeNumber}
                      onChange={(e) => {
                        dirtyShopRef.current = true;
                        setPhonePeNumber(e.target.value.replace(/\D/g, '').slice(0, 10));
                      }}
                      placeholder="UPI Mobile"
                      className="w-full px-3 py-2 text-xs font-mono bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg"
                    />
                    <input
                      type="text"
                      maxLength={6}
                      value={merchantCode}
                      onChange={(e) => {
                        dirtyShopRef.current = true;
                        setMerchantCode(e.target.value.replace(/\D/g, '').slice(0, 6));
                      }}
                      placeholder={tr(language, 'মার্চেন্ট ক্যাটাগরি কোড (MCC)', 'Merchant Category Code (MCC)', 'मर्चेंट कोड (MCC)')}
                      className="w-full px-3 py-2 text-xs font-mono bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg"
                    />
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <select
                      value={merchantDocumentType}
                      onChange={(e) => {
                        dirtyShopRef.current = true;
                        setMerchantDocumentType(e.target.value);
                      }}
                      className="w-full px-3 py-2 text-xs bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg"
                    >
                      <option value="PhonePe Business MID">{tr(language, 'UPI / PhonePe / GPay Business MID', 'UPI / PhonePe / GPay Business MID', 'UPI / PhonePe / GPay Business MID')}</option>
                      <option value="Trade License">{tr(language, 'ট্রেড লাইসেন্স', 'Trade License', 'ट्रेड लाइसेंस')}</option>
                      <option value="PAN Card">{tr(language, 'প্যান কার্ড', 'PAN Card', 'पैन कार्ड')}</option>
                      <option value="GSTIN">{tr(language, 'GSTIN নম্বর', 'GSTIN', 'GSTIN नंबर')}</option>
                    </select>
                    <input
                      type="text"
                      value={merchantDocumentNumber}
                      onChange={(e) => {
                        dirtyShopRef.current = true;
                        setMerchantDocumentNumber(e.target.value);
                      }}
                      placeholder="Document / MID Number"
                      className="w-full px-3 py-2 text-xs font-mono bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg"
                    />
                  </div>
                  {upiSuccess && <p className="text-xs font-semibold text-emerald-700 dark:text-emerald-300">{upiSuccess}</p>}
                  {upiError && <p className="text-xs font-semibold text-red-600 dark:text-red-300">{upiError}</p>}
                  <button
                    type="submit"
                    disabled={upiSaving || mediaUploading === 'qr'}
                    className="px-5 py-2.5 bg-emerald-700 hover:bg-emerald-800 disabled:opacity-40 text-white text-xs font-bold rounded-xl cursor-pointer"
                  >
                    {upiSaving ? '...' : tr(language, 'UPI ও QR সেভ করুন', 'Save UPI & QR Settings', 'UPI व QR सेव करें')}
                  </button>
                </form>
              )}
            </div>
          )}

          {/* Tab 6: Customer Care */}
          {activeTab === 'support' && (
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 space-y-4">
              <h2 className="text-lg font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
                <Headphones className="w-5 h-5 text-blue-700 dark:text-blue-400" />
                <span>{tr(language, `কাস্টমার কেয়ার (PIN ${shop.pinCode})`, `Area Support Team (PIN ${shop.pinCode})`, `क्षेत्रीय सहायता टीम (PIN ${shop.pinCode})`)}</span>
              </h2>
              {(areaEmployees.length > 0 ? areaEmployees : allEmployees).length === 0 ? (
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {tr(language, 'এখনো কোনো কর্মচারী যুক্ত করা হয়নি।', 'No support officers assigned yet.', 'अभी कोई कर्मचारी नियुक्त नहीं है।')}
                </p>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {(areaEmployees.length > 0 ? areaEmployees : allEmployees).map((emp) => (
                    <div
                      key={emp.id}
                      className="border border-slate-200 dark:border-slate-800 rounded-xl p-4 flex items-center justify-between gap-3"
                    >
                      <div className="min-w-0">
                        <p className="text-sm font-bold text-slate-900 dark:text-slate-100 truncate">{emp.name}</p>
                        <p className="text-xs text-slate-500 dark:text-slate-400 flex items-center gap-1">
                          <Briefcase className="w-3.5 h-3.5" />
                          <span>{emp.profession}</span>
                        </p>
                        <p className="text-xs font-mono text-blue-700 dark:text-blue-400">
                          PIN {emp.pinCode} · {emp.areaName}
                        </p>
                      </div>
                      {emp.contactNumber && (
                        <a
                          href={`tel:${emp.contactNumber}`}
                          className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-mono font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-xl shrink-0"
                        >
                          <Phone className="w-3.5 h-3.5" />
                          <span>{emp.contactNumber}</span>
                        </a>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* Tab 7: Policies */}
          {activeTab === 'policies' && (
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6">
              <PolicyGuideContent lang={language} audience="shop_owner" />
            </div>
          )}
        </div>
      )}

      <PaymentReceiptModal
        language={language}
        receipt={paymentReceipt}
        onClose={() => setPaymentReceipt(null)}
      />
    </div>
  );
};

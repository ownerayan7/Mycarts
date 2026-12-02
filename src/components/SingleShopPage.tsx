import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  detectLocationAndAddress,
  GpsDetectError,
  type DetectedLocationResult,
} from '../utils/gpsLocation';
import { auth } from '../firebaseConfig';
import { createOrderFirestore, redeemCouponFirestore } from '../services/firestoreDb';
import { pickLocalized, t, tr } from '../i18n';
import type {
  CartItem,
  Coupon,
  HighlightOffer,
  Language,
  Order,
  PaymentNotification,
  ProductWithShop,
  Review,
  Shop,
  UserProfile,
} from '../types';
import { evaluateCouponForOrder } from '../utils/couponUtils';
import { validateUpiUtr } from '../utils/utrValidator';
import { MapLocationWidget } from './MapLocationWidget';
import { FlipkartPaymentGateway } from './FlipkartPaymentGateway';
import { PaymentReceiptModal } from './PaymentReceiptModal';
import { notifyPaymentEvent } from '../utils/paymentNotifications';
import { createServerRazorpayOrder, openRazorpayCheckout } from '../utils/razorpayCheckout';
import { formatTelUrl, formatWhatsAppUrl, formatWindowLabel } from './PolicyGuideContent';
import {
  ArrowLeft,
  Phone,
  Clock,
  Truck,
  CheckCircle2,
  Heart,
  ShoppingCart,
  MapPin,
  LocateFixed,
  MessageCircle,
  RotateCcw,
  CreditCard,
  ShieldCheck,
  Smartphone,
  Banknote,
  TicketPercent,
  Star,
  X,
} from 'lucide-react';

interface SingleShopPageProps {
  shopId: string;
  shop?: Shop;
  products: ProductWithShop[];
  offers: HighlightOffer[];
  coupons?: Coupon[];
  couponsEnabled?: boolean;
  reviews?: Review[];
  cartItems?: CartItem[];
  orders?: Order[];
  highlightProductId?: string;
  initialCouponCode?: string;
  activePin?: string;
  activeArea?: string;
  language: Language;
  user: UserProfile;
  savedIds: Set<string>;
  onToggleSave: (itemType: 'product' | 'shop', itemId: string) => void;
  onAddToCart: (productId: string, qty?: number) => void;
  onOpenProduct?: (prod: ProductWithShop) => void;
  onBack: () => void;
  onOrderCreated: (order: Order) => void;
}

const FALLBACK_PRODUCT_IMG = '/src/assets/images/hero_hyperlocal_market_1795267060989.jpg';

export const SingleShopPage: React.FC<SingleShopPageProps> = ({
  shopId,
  shop,
  products,
  offers,
  coupons = [],
  couponsEnabled = true,
  reviews = [],
  cartItems = [],
  orders = [],
  highlightProductId,
  initialCouponCode,
  activePin,
  activeArea,
  language,
  user,
  savedIds,
  onToggleSave,
  onAddToCart,
  onOpenProduct,
  onBack,
  onOrderCreated,
}) => {
  const [quantities, setQuantities] = useState<Record<string, number>>({});
  const [deliveryType, setDeliveryType] = useState<'home_delivery' | 'pickup'>('home_delivery');
  const [paymentMode, setPaymentMode] = useState<'COD' | 'UPI'>('COD');
  const [onlineMethod, setOnlineMethod] = useState<'razorpay' | 'upi_qr'>('upi_qr');
  const [rzpLoading, setRzpLoading] = useState(false);
  const [upiRef, setUpiRef] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [orderNotice, setOrderNotice] = useState<Order | null>(null);
  const [paymentReceipt, setPaymentReceipt] = useState<PaymentNotification | null>(null);
  const [error, setError] = useState('');
  const [checkoutError, setCheckoutError] = useState('');

  // Promo Coupon State
  const [couponInput, setCouponInput] = useState('');
  const [appliedCoupon, setAppliedCoupon] = useState<Coupon | null>(null);
  const [couponError, setCouponError] = useState('');

  // Editable delivery booking info
  const [editingDelivery, setEditingDelivery] = useState(false);
  const [deliveryName, setDeliveryName] = useState(user.name);
  const [deliveryMobile, setDeliveryMobile] = useState(user.mobile);
  const [deliveryAddress, setDeliveryAddress] = useState(user.address);
  const [deliveryPin, setDeliveryPin] = useState(activePin || user.pinCode);
  const [deliveryArea, setDeliveryArea] = useState(activeArea || user.areaName);
  const [deliveryCoords, setDeliveryCoords] = useState({ lat: user.lat, lng: user.lng });
  const [gpsLoading, setGpsLoading] = useState(false);
  const [gpsNotice, setGpsNotice] = useState('');

  const initializedShopRef = useRef<string>('');

  useEffect(() => {
    setDeliveryPin(activePin || user.pinCode);
    setDeliveryArea(activeArea || user.areaName);
  }, [activePin, activeArea, user.pinCode, user.areaName]);

  // Initialize payment modes and cart-prefilled quantities when shop loads/changes
  useEffect(() => {
    if (!shop) return;
    const initKey = `${shop.id}:${highlightProductId || ''}:${initialCouponCode || ''}`;
    if (initializedShopRef.current !== initKey) {
      initializedShopRef.current = initKey;
      setDeliveryType(shop.hasHomeDelivery ? 'home_delivery' : 'pickup');
      setPaymentMode(shop.codEnabled ? 'COD' : 'UPI');
      const sKey = (shop.razorpayKeyId || '').trim();
      const hasRzp = /^rzp_(test|live)_[A-Za-z0-9]+$/.test(sKey);
      const gw = shop.paymentGatewayMode || 'upi_qr';
      setOnlineMethod(hasRzp && (gw === 'razorpay' || gw === 'both') ? 'razorpay' : 'upi_qr');

      const nextQty: Record<string, number> = {};
      for (const c of cartItems) {
        if (c.shopId === shop.id && c.inStock) {
          nextQty[c.productId] = Math.min(20, (nextQty[c.productId] || 0) + c.quantity);
        }
      }
      if (highlightProductId) {
        const hp = products.find((p) => p.id === highlightProductId && p.inStock);
        if (hp && !nextQty[hp.id]) {
          nextQty[hp.id] = 1;
        }
      } else if (Object.keys(nextQty).length === 0 && products[0]?.inStock) {
        nextQty[products[0].id] = 1;
      }
      setQuantities(nextQty);

      if (initialCouponCode) {
        const initItems = products
          .filter((p) => (nextQty[p.id] || 0) > 0 && p.inStock)
          .map((p) => ({ product: p, qty: nextQty[p.id] || 0 }));
        const initSub = initItems.reduce((sum, item) => sum + item.product.price * item.qty, 0);
        const evalRes = evaluateCouponForOrder(coupons, initialCouponCode, shop.id, initItems, initSub, language);
        if (evalRes.ok) {
          setAppliedCoupon(evalRes.coupon);
          setCouponInput(evalRes.coupon.code);
          setCouponError('');
        } else {
          setAppliedCoupon(null);
          setCouponInput(initialCouponCode.toUpperCase());
          setCouponError(evalRes.error);
        }
      } else {
        setAppliedCoupon(null);
        setCouponInput('');
        setCouponError('');
      }
      setOrderNotice(null);
    }
  }, [shop, highlightProductId, initialCouponCode, products, cartItems, coupons, language]);

  // Sync live status of just-placed order from Firestore snapshot
  const liveOrderNotice = useMemo(() => {
    if (!orderNotice) return null;
    return orders.find((o) => o.id === orderNotice.id) || orderNotice;
  }, [orders, orderNotice]);

  const shopReviews = useMemo(
    () =>
      reviews
        .filter((r) => r.shopId === shopId)
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
    [reviews, shopId]
  );

  const shopAvgRating = useMemo(() => {
    if (shopReviews.length === 0) return null;
    const sum = shopReviews.reduce((s, r) => s + r.rating, 0);
    return Number((sum / shopReviews.length).toFixed(1));
  }, [shopReviews]);

  if (!shop) {
    return (
      <div className="max-w-6xl mx-auto px-4 sm:px-6 py-10 space-y-4">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-2 text-sm font-semibold text-blue-700 dark:text-blue-400 cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" />
          {t(language, 'backToHome')}
        </button>
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-8 text-sm text-red-600 dark:text-red-400">
          {error || tr(language, 'দোকান পাওয়া যায়নি', 'Shop not found', 'दुकान नहीं मिली')}
        </div>
      </div>
    );
  }

  const selectedItems = products
    .filter((p) => (quantities[p.id] || 0) > 0 && p.inStock)
    .map((p) => ({ product: p, qty: quantities[p.id] || 0 }));

  const subtotal = selectedItems.reduce((sum, item) => sum + item.product.price * item.qty, 0);
  const deliveryFee = deliveryType === 'home_delivery' && shop.hasHomeDelivery ? shop.deliveryCharge : 0;

  const isShopCouponsEnabled = couponsEnabled && shop.couponsEnabled !== false;

  let discountAmount = 0;
  let activeValidCoupon: Coupon | null = null;
  let activeCouponStatusError = '';
  if (appliedCoupon && isShopCouponsEnabled) {
    const evalRes = evaluateCouponForOrder(
      coupons,
      appliedCoupon.code,
      shopId,
      selectedItems,
      subtotal,
      language
    );
    if (evalRes.ok) {
      activeValidCoupon = evalRes.coupon;
      discountAmount = evalRes.discountAmount;
    } else {
      activeCouponStatusError = evalRes.error;
    }
  }

  const totalAmount = Math.max(0, subtotal - discountAmount) + deliveryFee;

  const shopRzpKey = (shop.razorpayKeyId || '').trim();
  const hasValidRzp = /^rzp_(test|live)_[A-Za-z0-9]+$/.test(shopRzpKey);
  const gwMode = shop.paymentGatewayMode || 'upi_qr';
  const canRazorpay = shop.onlineUpiEnabled && (gwMode === 'razorpay' || gwMode === 'both') && hasValidRzp;
  const canDirectUpi = shop.onlineUpiEnabled && (gwMode === 'upi_qr' || gwMode === 'both' || !canRazorpay);

  const updateQty = (productId: string, delta: number) => {
    setQuantities((prev) => {
      const next = Math.max(0, Math.min(20, (prev[productId] || 0) + delta));
      return { ...prev, [productId]: next };
    });
  };

  const applyCouponCode = (codeStr: string) => {
    setCouponError('');
    if (!isShopCouponsEnabled) {
      setAppliedCoupon(null);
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
    const normalized = codeStr.trim().toUpperCase();
    if (!normalized) {
      setAppliedCoupon(null);
      return;
    }
    const res = evaluateCouponForOrder(
      coupons,
      normalized,
      shopId,
      selectedItems,
      subtotal,
      language
    );
    if (!res.ok) {
      setAppliedCoupon(null);
      setCouponError(res.error);
      return;
    }
    setAppliedCoupon(res.coupon);
    setCouponInput(res.coupon.code);
  };

  const applyCheckoutDetectedLocation = (loc: DetectedLocationResult) => {
    setDeliveryCoords({ lat: loc.lat, lng: loc.lng });
    if (loc.pinCode && loc.pinCode.length === 6) setDeliveryPin(loc.pinCode);
    if (loc.areaName) setDeliveryArea(loc.areaName);
    if (loc.fullAddress) setDeliveryAddress(loc.fullAddress);
    if (loc.pinCode || loc.areaName || loc.fullAddress) {
      setGpsNotice(
        tr(
          language,
          `ডেলিভারি ঠিকানা অটো-ফিল হয়েছে!${loc.pinCode ? ` PIN: ${loc.pinCode}` : ''}${loc.areaName ? ` (${loc.areaName})` : ''}`,
          `Delivery address auto-filled!${loc.pinCode ? ` PIN: ${loc.pinCode}` : ''}${loc.areaName ? ` (${loc.areaName})` : ''}`,
          `डिलीवरी पता ऑटो-फिल हो गया!${loc.pinCode ? ` PIN: ${loc.pinCode}` : ''}${loc.areaName ? ` (${loc.areaName})` : ''}`
        )
      );
    }
  };

  const handleGrabDeliveryGps = async () => {
    if (gpsLoading) return;
    setGpsLoading(true);
    setError('');
    setGpsNotice('');
    try {
      const detected = await detectLocationAndAddress();
      applyCheckoutDetectedLocation(detected);
    } catch (err: any) {
      setError(
        err instanceof GpsDetectError && err.code === 'PERMISSION_DENIED'
          ? tr(
              language,
              'GPS পারমিশন ব্লক করা আছে। ব্রাউজারে লোকেশন Allow করে আবার চেষ্টা করুন।',
              'Location permission denied. Allow location access in browser and try again.',
              'लोकेशन अनुमति अस्वीकृत हुई। ब्राउज़र में लोकेशन Allow करें।'
            )
          : t(language, 'gpsFailed')
      );
    } finally {
      setGpsLoading(false);
    }
  };

  const handlePlaceOrder = async (
    upiStatus?: 'Checking' | 'Pending' | 'Paid',
    overridePayment?: { paymentRef: string }
  ) => {
    setCheckoutError('');
    if (selectedItems.length === 0) {
      const msg = tr(
        language,
        'দয়া করে কমপক্ষে ১টি প্রোডাক্ট সিলেক্ট করুন (+ এ চাপ দিন)।',
        'Select at least 1 item to order (+ button).',
        'कृपया ऑर्डर के लिए कम से कम 1 सामान चुनें (+ दबाएं)।'
      );
      setError(msg);
      setCheckoutError(msg);
      return;
    }
    const isZeroCouponOrder = totalAmount === 0 && Boolean(activeValidCoupon);
    const effectivePaymentRef = (overridePayment?.paymentRef ?? (isZeroCouponOrder ? `COUPON:${activeValidCoupon?.code}` : upiRef)).trim();
    if (paymentMode === 'UPI' && upiStatus !== 'Pending' && !isZeroCouponOrder && !overridePayment?.paymentRef) {
      const utrCheck = validateUpiUtr(effectivePaymentRef, language);
      if (!utrCheck.ok) {
        const msg = utrCheck.error || 'Invalid UTR';
        setError(msg);
        setCheckoutError(msg);
        return;
      }
    }
    setError('');
    setCheckoutError('');
    setSubmitting(true);
    try {
      const created = await createOrderFirestore({
        customer: user,
        shop,
        items: selectedItems.map((i) => ({
          productId: i.product.id,
          name: i.product.name,
          price: i.product.price,
          quantity: i.qty,
          imageUrl: i.product.imageUrl || FALLBACK_PRODUCT_IMG,
          returnable: i.product.returnable,
          returnWindowHours: i.product.returnWindowHours,
          cancelable: i.product.cancelable,
        })),
        subtotal,
        deliveryFee,
        discountAmount,
        couponCode: activeValidCoupon?.code,
        totalAmount,
        deliveryType,
        customerName: deliveryName || user.name,
        customerMobile: deliveryMobile || user.mobile,
        customerEmail: user.email || auth.currentUser?.email || undefined,
        customerAddress: deliveryAddress || user.address,
        customerArea: deliveryArea || user.areaName,
        customerPin: deliveryPin || user.pinCode,
        customerLat: deliveryCoords.lat,
        customerLng: deliveryCoords.lng,
        paymentMode,
        paymentStatus: isZeroCouponOrder ? 'Checking' : paymentMode === 'UPI' ? upiStatus || 'Checking' : 'Pending',
        paymentRef: isZeroCouponOrder ? effectivePaymentRef : paymentMode === 'UPI' ? effectivePaymentRef : '',
      });
      if (activeValidCoupon) {
        await redeemCouponFirestore(activeValidCoupon.id).catch(() => {});
      }
      const finalPayStatus =
        created.paymentStatus === 'Paid'
          ? 'paid'
          : created.paymentStatus === 'Checking'
            ? 'checking'
            : 'pending';
      void notifyPaymentEvent({
        language,
        recipientUid: user.id,
        recipientEmail: user.email || auth.currentUser?.email || undefined,
        recipientName: deliveryName || user.name,
        category: 'customer_order',
        itemTitle: `${shop.name} (${selectedItems.reduce((sum, i) => sum + i.qty, 0)} items)`,
        orderId: created.id,
        shopName: shop.name,
        orderItems: selectedItems.map((i) => ({
          name: i.product.name,
          quantity: i.qty,
          price: i.product.price,
        })),
        subtotal,
        deliveryFee,
        deliveryType,
        deliveryAddress: deliveryAddress || user.address,
        originalAmount: subtotal + deliveryFee,
        discountAmount,
        couponCode: activeValidCoupon?.code,
        amountPaid: totalAmount,
        paymentMethod:
          isZeroCouponOrder
            ? 'Free Coupon (100% Off)'
            : created.paymentMode === 'COD'
              ? 'Cash on Delivery (COD)'
              : created.paymentRef?.startsWith('pay_')
                ? (shopRzpKey?.startsWith('rzp_test_') ? 'Razorpay (Test)' : 'Razorpay')
                : 'UPI / QR',
        paymentRef: created.paymentRef || (created.paymentMode === 'COD' ? 'Cash on Delivery' : created.id),
        paymentStatus: finalPayStatus,
        approvalPendingFrom:
          finalPayStatus === 'checking' ? 'shop_owner' : 'none',
      }).then((rec) => setPaymentReceipt(rec));
      setOrderNotice(created);
      if (upiRef.trim()) setUpiRef('');
      setQuantities({});
      setAppliedCoupon(null);
      setCouponInput('');
      onOrderCreated(created);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch (err: any) {
      const msg =
        err.message ||
        tr(language, 'অর্ডার সম্পন্ন করা যায়নি', 'Order placement failed', 'ऑर्डर पूरा नहीं हो सका');
      setError(msg);
      setCheckoutError(msg);
    } finally {
      setSubmitting(false);
    }
  };

  const handlePayOrderRazorpay = async () => {
    setCheckoutError('');
    setError('');
    if (selectedItems.length === 0) {
      const msg = tr(
        language,
        'দয়া করে কমপক্ষে ১টি প্রোডাক্ট সিলেক্ট করুন (+ এ চাপ দিন)।',
        'Select at least 1 item to order (+ button).',
        'कृपया ऑर्डर के लिए कम से कम 1 सामान चुनें (+ दबाएं)।'
      );
      setError(msg);
      setCheckoutError(msg);
      return;
    }
    setRzpLoading(true);
    try {
      const serverOrder = await createServerRazorpayOrder({
        scope: 'shop',
        shopId: shop.id,
        keyId: shopRzpKey,
        amountRupees: totalAmount,
      });
      await openRazorpayCheckout({
        keyId: serverOrder.keyId || shopRzpKey,
        amountRupees: totalAmount,
        orderId: serverOrder.orderId,
        scope: 'shop',
        shopId: shop.id,
        description: `Order at ${shop.name} (${selectedItems.reduce((sum, i) => sum + i.qty, 0)} items)`,
        prefillName: deliveryName || user.name,
        prefillEmail: user.email || auth.currentUser?.email || undefined,
        prefillContact: deliveryMobile || user.mobile,
        notes: {
          purpose: 'customer_shop_order',
          shop_id: shop.id,
          shop_name: shop.name,
        },
        onSuccess: (response) => {
          setRzpLoading(false);
          void handlePlaceOrder(serverOrder.signatureMode === 'verified' ? 'Paid' : 'Checking', {
            paymentRef: response.razorpay_payment_id,
          });
        },
        onDismiss: () => setRzpLoading(false),
        onFailure: (msg) => {
          setRzpLoading(false);
          setCheckoutError(msg);
          setError(msg);
        },
      });
    } catch (err: any) {
      setRzpLoading(false);
      const msg =
        err?.message ||
        tr(
          language,
          'Razorpay চেকআউট খোলা যায়নি।',
          'Unable to open Razorpay Checkout.',
          'Razorpay चेकआउट नहीं खुल सका।'
        );
      setCheckoutError(msg);
      setError(msg);
    }
  };

  const isCheckingOrder = liveOrderNotice && liveOrderNotice.paymentStatus === 'Checking';
  const isConfirmedOrder =
    liveOrderNotice &&
    (liveOrderNotice.orderStatus === 'Confirmed' ||
      liveOrderNotice.orderStatus === 'Packed' ||
      liveOrderNotice.orderStatus === 'Shipped' ||
      liveOrderNotice.orderStatus === 'Out for Delivery' ||
      liveOrderNotice.orderStatus === 'Delivered');

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 py-6 space-y-8">
      <button
        type="button"
        onClick={onBack}
        className="inline-flex items-center gap-2 text-sm font-semibold text-slate-700 dark:text-slate-300 hover:text-blue-700 dark:hover:text-blue-400 transition-colors cursor-pointer"
      >
        <ArrowLeft className="w-4 h-4" />
        {t(language, 'backToHome')}
      </button>

      {/* 1. Complete Shop Info Header */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-1.5 min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-500 dark:text-slate-400">
              <span className="truncate max-w-full">{pickLocalized(shop.areaNameI18n, shop.areaName, language)}</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums">PIN {shop.pinCode}</span>
              <span aria-hidden="true">·</span>
              <span className={shop.isOpen ? 'text-emerald-700 dark:text-emerald-400 font-semibold' : 'text-red-600 dark:text-red-400 font-semibold'}>
                {shop.isOpen ? t(language, 'openNow') : t(language, 'closedNow')}
              </span>
              {shopAvgRating !== null && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-emerald-700 text-white font-bold text-[11px] tabular-nums">
                    {shopAvgRating} <Star className="w-3 h-3 fill-current" /> ({shopReviews.length})
                  </span>
                </>
              )}
            </div>
            <h1 className="text-xl sm:text-3xl font-bold text-slate-900 dark:text-slate-100 break-words">
              {pickLocalized(shop.nameI18n, shop.name, language)}
            </h1>
            <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-400 break-words">
              {pickLocalized(shop.addressI18n, shop.address, language)}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 w-full sm:w-auto shrink-0">
            <button
              type="button"
              onClick={() => onToggleSave('shop', shop.id)}
              className={`flex-1 sm:flex-initial inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-xl border transition-colors whitespace-nowrap cursor-pointer ${
                savedIds.has(`shop:${shop.id}`)
                  ? 'bg-red-50 dark:bg-red-950/50 border-red-200 dark:border-red-900 text-red-700 dark:text-red-300'
                  : 'bg-white dark:bg-slate-800 border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700'
              }`}
            >
              <Heart className="w-4 h-4 fill-current shrink-0" />
              <span>{savedIds.has(`shop:${shop.id}`) ? t(language, 'savedItem') : t(language, 'saveItem')}</span>
            </button>
            <a
              href={formatTelUrl(shop.phone)}
              className="flex-1 sm:flex-initial inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-slate-900 dark:bg-blue-600 hover:bg-slate-800 dark:hover:bg-blue-500 rounded-xl transition-colors whitespace-nowrap"
            >
              <Phone className="w-3.5 h-3.5 shrink-0" />
              <span>{t(language, 'callShop')} ({shop.phone})</span>
            </a>
            {(shop.whatsappNumber || shop.phone) && (
              <a
                href={formatWhatsAppUrl(
                  shop.whatsappNumber || shop.phone,
                  `Hello ${shop.name}, I found your shop on Mycarts and have a question.`
                )}
                target="_blank"
                rel="noopener noreferrer"
                className="flex-1 sm:flex-initial inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-xl transition-colors whitespace-nowrap"
              >
                <MessageCircle className="w-3.5 h-3.5 shrink-0" />
                <span>WhatsApp</span>
              </a>
            )}
          </div>
        </div>

        <div className="pt-4 border-t border-slate-100 dark:border-slate-800 grid grid-cols-1 sm:grid-cols-3 gap-4 text-xs">
          <div className="flex items-start gap-2.5">
            <Clock className="w-4 h-4 text-blue-700 dark:text-blue-400 shrink-0 mt-0.5" />
            <div>
              <p className="font-semibold text-slate-800 dark:text-slate-200">{shop.hours}</p>
              <p className="text-slate-500 dark:text-slate-400">{t(language, 'shopDetails')}</p>
            </div>
          </div>
          <div className="flex items-start gap-2.5">
            <Truck className="w-4 h-4 text-blue-700 dark:text-blue-400 shrink-0 mt-0.5" />
            <div>
              <p className="font-semibold text-slate-800 dark:text-slate-200 tabular-nums">
                {shop.hasHomeDelivery
                  ? `${t(language, 'homeDeliveryYes')} · ₹${shop.deliveryCharge}`
                  : t(language, 'homeDeliveryNo')}
              </p>
              <p className="text-slate-500 dark:text-slate-400">
                {pickLocalized(shop.deliveryTermsI18n, shop.deliveryTerms, language) ||
                  tr(
                    language,
                    'সাধারণ এলাকার ডেলিভারি',
                    'Standard neighborhood delivery',
                    'सामान्य लोकल डिलीवरी'
                  )}
              </p>
            </div>
          </div>
          <div className="flex items-start gap-2.5">
            <MapPin className="w-4 h-4 text-blue-700 dark:text-blue-400 shrink-0 mt-0.5" />
            <div>
              <p className="font-semibold text-slate-800 dark:text-slate-200">
                {shop.codEnabled ? 'COD' : ''}
                {shop.codEnabled && shop.onlineUpiEnabled ? ' · ' : ''}
                {shop.onlineUpiEnabled
                  ? canRazorpay && canDirectUpi
                    ? 'Razorpay · UPI / QR'
                    : canRazorpay
                      ? 'Razorpay'
                      : 'UPI / QR'
                  : ''}
              </p>
              <p className="text-slate-500 dark:text-slate-400">
                {tr(language, 'গৃহীত পেমেন্ট মাধ্যম', 'Accepted Payment Modes', 'स्वीकृत भुगतान माध्यम')}
              </p>
            </div>
          </div>
        </div>

        {offers.length > 0 && (
          <div className="pt-3 border-t border-slate-100 dark:border-slate-800 grid grid-cols-1 md:grid-cols-2 gap-3">
            {offers.map((of) => (
              <div
                key={of.id}
                className="rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 overflow-hidden flex items-center gap-3 p-2.5"
              >
                {of.mediaUrl &&
                  (of.mediaType === 'video' ? (
                    <video
                      src={of.mediaUrl}
                      controls
                      muted
                      playsInline
                      className="w-24 h-16 object-cover rounded-lg bg-slate-900 shrink-0"
                    />
                  ) : (
                    <img
                      src={of.mediaUrl}
                      alt={pickLocalized(of.titleI18n, of.title, language)}
                      loading="lazy"
                      decoding="async"
                      referrerPolicy="no-referrer"
                      className="w-24 h-16 object-cover rounded-lg bg-slate-100 dark:bg-slate-800 shrink-0"
                    />
                  ))}
                <div className="text-xs min-w-0">
                  <p className="font-bold text-amber-900 dark:text-amber-200 truncate">
                    {pickLocalized(of.titleI18n, of.title, language)}
                  </p>
                  <p className="text-amber-800 dark:text-amber-300 line-clamp-2">
                    {pickLocalized(of.offerTextI18n, of.offerText, language)}
                  </p>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Instant Post-Order Confirmation / Live System Checking Receipt */}
      {liveOrderNotice && (
        <section
          className={`bg-white dark:bg-slate-900 border rounded-2xl p-5 sm:p-6 space-y-3 ${
            isCheckingOrder
              ? 'border-amber-300 dark:border-amber-800 bg-amber-50/40 dark:bg-amber-950/25'
              : isConfirmedOrder
                ? 'border-emerald-300 dark:border-emerald-800 bg-emerald-50/30 dark:bg-emerald-950/25'
                : 'border-blue-200 dark:border-blue-800'
          }`}
        >
          <div
            className={`flex items-start gap-2.5 ${
              isCheckingOrder
                ? 'text-amber-800 dark:text-amber-300'
                : isConfirmedOrder
                  ? 'text-emerald-700 dark:text-emerald-300'
                  : 'text-blue-800 dark:text-blue-300'
            }`}
          >
            {isCheckingOrder ? (
              <Clock className="w-5 h-5 shrink-0 mt-0.5" />
            ) : (
              <CheckCircle2 className="w-5 h-5 shrink-0 mt-0.5" />
            )}
            <div className="space-y-1 min-w-0">
              <h2 className="text-base font-bold break-words">
                {isCheckingOrder
                  ? tr(
                      language,
                      `System Checking by Shop Owner — পেমেন্ট ও UTR জমা হয়েছে (${liveOrderNotice.id})`,
                      `System Checking by Shop Owner — Payment & UTR Submitted (${liveOrderNotice.id})`,
                      `System Checking by Shop Owner — पेमेंट व UTR सबमिट हुआ (${liveOrderNotice.id})`
                    )
                  : isConfirmedOrder
                    ? tr(
                        language,
                        `অর্ডার কনফার্ম হয়েছে (${liveOrderNotice.id}) · ${liveOrderNotice.paymentMode} (${liveOrderNotice.paymentStatus})`,
                        `Order Done & Confirmed (${liveOrderNotice.id}) · ${liveOrderNotice.paymentMode} (${liveOrderNotice.paymentStatus})`,
                        `ऑर्डर कन्फर्म हुआ (${liveOrderNotice.id}) · ${liveOrderNotice.paymentMode} (${liveOrderNotice.paymentStatus})`
                      )
                    : `${tr(language, 'অর্ডার', 'Order', 'ऑर्डर')} ${liveOrderNotice.id} · ${liveOrderNotice.paymentMode} (${liveOrderNotice.paymentStatus})`}
              </h2>
              {isCheckingOrder && (
                <p className="text-xs font-semibold text-amber-900 dark:text-amber-200">
                  {tr(
                    language,
                    'System Checking by Shop Owner — Shop Owner আপনার দেওয়া UTR যাচাই করে অর্ডার কনফার্ম করবেন।',
                    'System Checking by Shop Owner — Waiting for Shop Owner to verify payment & UTR.',
                    'System Checking by Shop Owner — दुकानदार द्वारा UTR जांच के बाद ऑर्डर कन्फर्म होगा।'
                  )}
                </p>
              )}
              {isConfirmedOrder && (
                <p className="text-xs font-semibold text-emerald-800 dark:text-emerald-200">
                  {tr(
                    language,
                    `Shop Owner ভেরিফাই করে অর্ডার কনফার্ম করেছেন (${liveOrderNotice.orderStatus})!`,
                    `Verified by Shop Owner! Order status: ${liveOrderNotice.orderStatus}.`,
                    `दुकानदार ने सत्यापित करके ऑर्डर कन्फर्म किया (${liveOrderNotice.orderStatus})!`
                  )}
                </p>
              )}
            </div>
          </div>

          {liveOrderNotice.paymentRef && (
            <div className="px-3 py-2 rounded-lg bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-mono text-slate-800 dark:text-slate-200 break-all">
              UTR / Transaction ID: <strong>{liveOrderNotice.paymentRef}</strong>
            </div>
          )}

          {liveOrderNotice.couponCode && (
            <div className="inline-flex flex-wrap items-center gap-1.5 px-3 py-1.5 rounded-lg bg-indigo-50 dark:bg-indigo-950/50 border border-indigo-200 dark:border-indigo-800 text-xs font-semibold text-indigo-900 dark:text-indigo-200">
              <TicketPercent className="w-3.5 h-3.5 shrink-0" />
              <span className="font-mono">
                Use payment by coupon code: {liveOrderNotice.couponCode} (−₹{liveOrderNotice.discountAmount || 0})
              </span>
            </div>
          )}

          <p className="text-sm text-slate-700 dark:text-slate-300 break-words tabular-nums">
            {tr(language, 'মোট', 'Total', 'कुल')} <span className="font-mono font-bold">₹{liveOrderNotice.totalAmount}</span> ·{' '}
            {liveOrderNotice.deliveryType === 'home_delivery'
              ? `${t(language, 'homeDelivery')}: ${liveOrderNotice.customerAddress}${
                  liveOrderNotice.customerArea ? `, ${liveOrderNotice.customerArea}` : ''
                } (PIN ${liveOrderNotice.customerPin})`
              : t(language, 'pickup')}
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            {tr(
              language,
              'Settings > অর্ডার ও পেমেন্ট হিস্ট্রিতে লাইভ স্ট্যাটাস দেখতে পাবেন।',
              'Track live verification & order confirmation in Settings > Order & Payment History.',
              'Settings > ऑर्डर और पेमेंट हिस्ट्री में लाइव स्थिति देखें।'
            )}
          </p>
        </section>
      )}

      {/* 2. Products List + Contiguous Delivery, Coupons & Checkout Module */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-7 space-y-4">
          <h2 className="text-lg font-bold text-slate-900 dark:text-slate-100">
            {tr(language, 'দোকানের পণ্যসমূহ', 'Products', 'दुकान के सामान')} ({products.length})
          </h2>
          <div className="space-y-3">
            {products.map((prod) => {
              const qty = quantities[prod.id] || 0;
              const isHighlighted = prod.id === highlightProductId;
              return (
                <div
                  key={prod.id}
                  className={`bg-white dark:bg-slate-900 border rounded-2xl p-4 flex flex-col sm:flex-row gap-4 items-start sm:items-center ${
                    isHighlighted ? 'border-blue-600 ring-2 ring-blue-600/10' : 'border-slate-200 dark:border-slate-800'
                  }`}
                >
                  <img
                    src={prod.imageUrl || FALLBACK_PRODUCT_IMG}
                    alt={pickLocalized(prod.nameI18n, prod.name, language)}
                    loading="lazy"
                    decoding="async"
                    referrerPolicy="no-referrer"
                    onClick={() => onOpenProduct?.(prod)}
                    onError={(e) => {
                      (e.currentTarget as HTMLImageElement).src = FALLBACK_PRODUCT_IMG;
                    }}
                    className={`w-full sm:w-24 h-40 sm:h-24 object-cover rounded-xl bg-slate-100 dark:bg-slate-800 shrink-0 ${
                      onOpenProduct ? 'cursor-pointer' : ''
                    }`}
                  />
                  <div className="flex-1 min-w-0 w-full space-y-1">
                    <h3
                      onClick={() => onOpenProduct?.(prod)}
                      className={`text-sm font-bold text-slate-900 dark:text-slate-100 break-words ${
                        onOpenProduct ? 'cursor-pointer hover:text-blue-700 dark:hover:text-blue-400' : ''
                      }`}
                    >
                      {pickLocalized(prod.nameI18n, prod.name, language)}
                    </h3>
                    <p className="text-xs text-slate-500 dark:text-slate-400 line-clamp-2 break-words">
                      {pickLocalized(prod.descriptionI18n, prod.description, language)}
                    </p>
                    <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1 pt-1">
                      <span className="text-base font-bold text-slate-900 dark:text-slate-100 font-mono tabular-nums">
                        ₹{prod.price}
                      </span>
                      {prod.mrp > prod.price && (
                        <span className="text-xs text-slate-400 dark:text-slate-500 line-through font-mono tabular-nums">
                          ₹{prod.mrp}
                        </span>
                      )}
                      {prod.discountLabel && (
                        <span className="text-xs font-semibold text-amber-700 dark:text-amber-400">{prod.discountLabel}</span>
                      )}
                      <span className="text-xs text-slate-400 dark:text-slate-500">·</span>
                      <span
                        className={`text-xs font-semibold ${
                          prod.inStock ? 'text-emerald-700 dark:text-emerald-400' : 'text-red-600 dark:text-red-400'
                        }`}
                      >
                        {prod.inStock ? t(language, 'inStock') : t(language, 'outOfStock')}
                      </span>
                      <span className="text-xs text-slate-400 dark:text-slate-500">·</span>
                      <span
                        className={`text-xs font-medium inline-flex items-center gap-1 ${
                          prod.returnable !== false && prod.returnWindowHours > 0
                            ? 'text-teal-700 dark:text-teal-400'
                            : 'text-slate-500 dark:text-slate-400'
                        }`}
                      >
                        <RotateCcw className="w-3 h-3 shrink-0" />
                        {prod.returnable !== false && prod.returnWindowHours > 0
                          ? formatWindowLabel(prod.returnWindowHours, language)
                          : tr(language, 'রিটার্ন প্রযোজ্য নয়', 'Non-Returnable', 'रिटर्न उपलब्ध नहीं')}
                      </span>
                    </div>
                    {prod.returnPolicyNote && (
                      <p className="text-[11px] text-slate-500 dark:text-slate-400 break-words">
                        {pickLocalized(prod.returnPolicyNoteI18n, prod.returnPolicyNote, language)}
                      </p>
                    )}
                  </div>

                  <div className="flex items-center justify-between sm:justify-end gap-2 shrink-0 w-full sm:w-auto pt-2 sm:pt-0 border-t sm:border-t-0 border-slate-100 dark:border-slate-800">
                    <div className="flex items-center border border-slate-300 dark:border-slate-700 rounded-lg bg-slate-50 dark:bg-slate-800">
                      <button
                        type="button"
                        onClick={() => updateQty(prod.id, -1)}
                        className="px-3 py-1.5 text-sm font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-l-lg cursor-pointer"
                      >
                        −
                      </button>
                      <span className="px-3 py-1.5 text-xs font-mono font-bold tabular-nums text-slate-900 dark:text-slate-100">
                        {qty}
                      </span>
                      <button
                        type="button"
                        disabled={!prod.inStock}
                        onClick={() => updateQty(prod.id, 1)}
                        className="px-3 py-1.5 text-sm font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-700 disabled:opacity-40 rounded-r-lg cursor-pointer"
                      >
                        +
                      </button>
                    </div>
                    <button
                      type="button"
                      disabled={!prod.inStock}
                      onClick={() => onAddToCart(prod.id, 1)}
                      title={t(language, 'addToCart')}
                      className="p-2.5 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-40 cursor-pointer"
                    >
                      <ShoppingCart className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Right: Checkout Module with Promo Coupon + Delivery + Payment */}
        <div className="lg:col-span-5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 space-y-5 lg:sticky lg:top-20">
          <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">{t(language, 'orderNow')}</h2>

          {error && (
            <div className="p-3 rounded-lg bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-900 text-xs text-red-700 dark:text-red-300">
              {error}
            </div>
          )}

          {/* Selected items + Promo Coupon + Price Summary */}
          <div className="space-y-2 border-b border-slate-100 dark:border-slate-800 pb-4">
            {selectedItems.length === 0 ? (
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {tr(
                  language,
                  'অর্ডার করতে স্টকে থাকা পণ্যের পাশে + বাটনে চাপ দিন।',
                  'Use + next to any in-stock item to add to your order.',
                  'ऑर्डर में जोड़ने के लिए उपलब्ध सामान के पास + बटन दबाएं।'
                )}
              </p>
            ) : (
              selectedItems.map((i) => (
                <div key={i.product.id} className="flex justify-between text-xs text-slate-700 dark:text-slate-300">
                  <span className="truncate pr-2">
                    {pickLocalized(i.product.nameI18n, i.product.name, language)} × {i.qty}
                  </span>
                  <span className="font-mono tabular-nums font-semibold shrink-0">
                    ₹{i.product.price * i.qty}
                  </span>
                </div>
              ))
            )}

            {/* Promo Coupon Input ("Have you any coupon code?") — codes are private unless entered */}
            <div className="pt-2.5 space-y-2">
              <div className="flex items-center gap-1.5">
                <TicketPercent className="w-3.5 h-3.5 text-emerald-700 dark:text-emerald-400 shrink-0" />
                <span className="text-xs font-bold text-slate-800 dark:text-slate-200">
                  {tr(language, 'আপনার কাছে কি কোনো কুপন কোড আছে?', 'Have you any coupon code?', 'क्या आपके पास कोई कूपन कोड है?')}
                </span>
              </div>
              {!isShopCouponsEnabled ? (
                <p className="text-[11px] text-slate-500 dark:text-slate-400 italic">
                  {tr(
                    language,
                    'এই দোকানে বর্তমানে কুপন কোড ব্যবহার বন্ধ রয়েছে।',
                    'Coupon codes are currently paused for this shop.',
                    'इस दुकान पर कूपन कोड वर्तमान में बंद हैं।'
                  )}
                </p>
              ) : activeValidCoupon ? (
                <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800 text-xs text-emerald-800 dark:text-emerald-200">
                  <span className="font-mono font-bold">
                    {activeValidCoupon.code} · ₹{subtotal} → ₹{Math.max(0, subtotal - discountAmount)} (−₹{discountAmount})
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setAppliedCoupon(null);
                      setCouponInput('');
                      setCouponError('');
                    }}
                    className="p-0.5 hover:text-red-600 cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              ) : (
                <div className="flex gap-1.5">
                  <input
                    type="text"
                    value={couponInput}
                    onChange={(e) => {
                      setCouponInput(e.target.value.toUpperCase());
                      setCouponError('');
                    }}
                    placeholder={tr(language, 'কুপন কোড লিখুন', 'Enter coupon code', 'कूपन कोड लिखें')}
                    className="min-w-0 flex-1 px-2.5 py-1.5 text-xs font-mono uppercase bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded-lg"
                  />
                  <button
                    type="button"
                    onClick={() => applyCouponCode(couponInput)}
                    className="px-3 py-1.5 text-xs font-bold bg-slate-900 dark:bg-blue-600 text-white rounded-lg cursor-pointer shrink-0"
                  >
                    {tr(language, 'প্রয়োগ', 'Apply', 'लागू')}
                  </button>
                </div>
              )}
              {isShopCouponsEnabled && (couponError || activeCouponStatusError) && (
                <p className="text-[11px] text-red-600 dark:text-red-400">
                  {couponError || activeCouponStatusError}
                </p>
              )}
            </div>

            <div className="flex justify-between text-xs text-slate-500 dark:text-slate-400 pt-2">
              <span>{tr(language, 'ডেলিভারি চার্জ', 'Delivery Fee', 'डिलीवरी शुल्क')}</span>
              <span className="font-mono tabular-nums">₹{deliveryFee}</span>
            </div>
            {discountAmount > 0 && (
              <div className="flex justify-between text-xs text-emerald-700 dark:text-emerald-400 font-semibold">
                <span>{tr(language, 'কুপন ছাড়', 'Coupon Discount', 'कूपन छूट')}</span>
                <span className="font-mono tabular-nums">−₹{discountAmount}</span>
              </div>
            )}
            <div className="flex justify-between items-baseline text-sm font-bold text-slate-900 dark:text-slate-100 pt-1">
              <span>{tr(language, 'সর্বমোট', 'Total', 'कुल राशि')}</span>
              <div className="flex items-baseline gap-2 font-mono tabular-nums">
                {discountAmount > 0 && (
                  <span className="text-xs line-through text-slate-400">₹{subtotal + deliveryFee}</span>
                )}
                <span className={discountAmount > 0 ? 'text-emerald-700 dark:text-emerald-400 text-base font-black' : ''}>
                  ₹{totalAmount}
                </span>
              </div>
            </div>
          </div>

          {/* Delivery Mode & Booking Location */}
          <div className="space-y-2.5">
            <label className="block text-xs font-bold text-slate-800 dark:text-slate-200">
              {t(language, 'deliveryOption')}
            </label>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                disabled={!shop.hasHomeDelivery}
                onClick={() => setDeliveryType('home_delivery')}
                className={`py-2.5 px-3 text-xs font-semibold rounded-xl border transition-colors cursor-pointer ${
                  deliveryType === 'home_delivery'
                    ? 'bg-blue-50 dark:bg-blue-950/60 border-blue-700 dark:border-blue-500 text-blue-800 dark:text-blue-300'
                    : 'bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 disabled:opacity-40'
                }`}
              >
                {t(language, 'homeDelivery')}
              </button>
              <button
                type="button"
                onClick={() => setDeliveryType('pickup')}
                className={`py-2.5 px-3 text-xs font-semibold rounded-xl border transition-colors cursor-pointer ${
                  deliveryType === 'pickup'
                    ? 'bg-blue-50 dark:bg-blue-950/60 border-blue-700 dark:border-blue-500 text-blue-800 dark:text-blue-300'
                    : 'bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300'
                }`}
              >
                {t(language, 'pickup')}
              </button>
            </div>
            {deliveryType === 'home_delivery' && (
              <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 text-xs space-y-2">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0 flex-1 space-y-0.5">
                    <p className="font-semibold text-slate-800 dark:text-slate-200 break-words">
                      {deliveryName} · <span className="font-mono">{deliveryMobile}</span>
                    </p>
                    <p className="text-slate-600 dark:text-slate-400 break-words">
                      {deliveryAddress}
                      {deliveryArea ? `, ${deliveryArea}` : ''} (PIN {deliveryPin})
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setEditingDelivery((v) => !v)}
                    className="text-[11px] font-semibold text-blue-700 dark:text-blue-400 hover:underline shrink-0 cursor-pointer"
                  >
                    {editingDelivery
                      ? tr(language, 'বন্ধ করুন', 'Done', 'हो गया')
                      : tr(language, 'ঠিকানা / লোকেশন বদলান', 'Edit Address / GPS', 'पता / GPS बदलें')}
                  </button>
                </div>

                {editingDelivery && (
                  <div className="pt-2 border-t border-slate-200 dark:border-slate-700 space-y-2">
                    <button
                      type="button"
                      onClick={() => void handleGrabDeliveryGps()}
                      disabled={gpsLoading}
                      className="w-full py-2 px-3 inline-flex items-center justify-center gap-1.5 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 dark:bg-blue-600 dark:hover:bg-blue-500 rounded-lg cursor-pointer disabled:opacity-60"
                    >
                      <LocateFixed className="w-3.5 h-3.5 shrink-0" />
                      <span>
                        {gpsLoading
                          ? t(language, 'gpsDetecting')
                          : tr(
                              language,
                              'বর্তমান GPS লোকেশন, ঠিকানা ও PIN নিন',
                              'Auto-Fill Current GPS Address & PIN',
                              'वर्तमान GPS पता व PIN ऑटो-फिल करें'
                            )}
                      </span>
                    </button>
                    {gpsNotice && (
                      <p className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-300">
                        {gpsNotice}
                      </p>
                    )}
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      <input
                        type="text"
                        value={deliveryName}
                        onChange={(e) => setDeliveryName(e.target.value)}
                        placeholder={t(language, 'nameLabel')}
                        className="w-full px-2.5 py-1.5 text-xs bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded-lg"
                      />
                      <input
                        type="tel"
                        value={deliveryMobile}
                        onChange={(e) => setDeliveryMobile(e.target.value)}
                        placeholder={t(language, 'mobileLabel')}
                        className="w-full px-2.5 py-1.5 text-xs font-mono bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded-lg"
                      />
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      <input
                        type="text"
                        maxLength={6}
                        value={deliveryPin}
                        onChange={(e) => setDeliveryPin(e.target.value.replace(/\D/g, '').slice(0, 6))}
                        placeholder={tr(language, 'PIN কোড', 'PIN Code', 'PIN कोड')}
                        className="w-full px-2.5 py-1.5 text-xs font-mono bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded-lg"
                      />
                      <input
                        type="text"
                        value={deliveryArea}
                        onChange={(e) => setDeliveryArea(e.target.value)}
                        placeholder={t(language, 'areaLabel')}
                        className="w-full px-2.5 py-1.5 text-xs bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded-lg"
                      />
                    </div>
                    <input
                      type="text"
                      value={deliveryAddress}
                      onChange={(e) => setDeliveryAddress(e.target.value)}
                      placeholder={t(language, 'addressLabel')}
                      className="w-full px-2.5 py-1.5 text-xs bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded-lg"
                    />
                    <MapLocationWidget
                      language={language}
                      lat={deliveryCoords.lat}
                      lng={deliveryCoords.lng}
                      address={deliveryAddress || `${deliveryArea}${deliveryPin ? `, PIN ${deliveryPin}` : ''}`}
                      interactive={true}
                      onChange={setDeliveryCoords}
                      onLocationDetected={applyCheckoutDetectedLocation}
                      heightClass="h-40"
                      gpsButtonLabel={t(language, 'useCurrentLocation')}
                      directionsLabel={t(language, 'getDirections')}
                    />
                  </div>
                )}

                <p className="text-[11px] text-blue-700 dark:text-blue-400">{t(language, 'autoAddressNote')}</p>
              </div>
            )}
          </div>

          {/* Payment Section */}
          {totalAmount === 0 && activeValidCoupon ? (
            <div className="p-4 rounded-2xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 space-y-3">
              <p className="text-xs font-bold text-emerald-900 dark:text-emerald-200">
                {tr(
                  language,
                  `কুপন (${activeValidCoupon.code}) প্রয়োগে সর্বমোট ₹0 হয়েছে!`,
                  `Total is ₹0 after applying coupon ${activeValidCoupon.code}!`,
                  `कूपन ${activeValidCoupon.code} से कुल राशि ₹0 है!`
                )}
              </p>
              <button
                type="button"
                disabled={submitting || selectedItems.length === 0}
                onClick={() => handlePlaceOrder('Checking', { paymentRef: `COUPON:${activeValidCoupon.code}` })}
                className="w-full py-3 px-4 bg-emerald-700 hover:bg-emerald-800 disabled:opacity-50 text-white text-sm font-bold rounded-xl cursor-pointer"
              >
                {submitting
                  ? tr(language, 'অর্ডার জমা হচ্ছে...', 'Placing Order...', 'ऑर्डर सबमिट हो रहा है...')
                  : tr(
                      language,
                      `কুপন (${activeValidCoupon.code}) দিয়ে ₹0-এ অর্ডার কনফার্ম করুন`,
                      `Confirm Order Free via Coupon (${activeValidCoupon.code})`,
                      `कूपन (${activeValidCoupon.code}) से ₹0 में ऑर्डर कन्फर्म करें`
                    )}
              </button>
            </div>
          ) : canRazorpay ? (
            <div className="space-y-3">
              {shop.codEnabled && (
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setPaymentMode('COD');
                      setCheckoutError('');
                    }}
                    className={`py-2.5 px-3 rounded-xl border text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer transition-colors ${
                      paymentMode === 'COD'
                        ? 'bg-blue-700 border-blue-700 text-white'
                        : 'bg-white dark:bg-slate-800 border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700'
                    }`}
                  >
                    <Banknote className="w-3.5 h-3.5 shrink-0" />
                    <span>{tr(language, 'ক্যাশ অন ডেলিভারি (COD)', 'Cash on Delivery (COD)', 'कैश ऑन डिलीवरी (COD)')}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setPaymentMode('UPI');
                      setCheckoutError('');
                    }}
                    className={`py-2.5 px-3 rounded-xl border text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer transition-colors ${
                      paymentMode === 'UPI'
                        ? 'bg-blue-700 border-blue-700 text-white'
                        : 'bg-white dark:bg-slate-800 border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700'
                    }`}
                  >
                    <Smartphone className="w-3.5 h-3.5 shrink-0" />
                    <span>{tr(language, 'অনলাইন পেমেন্ট', 'Pay Online', 'ऑनलाइन भुगतान')}</span>
                  </button>
                </div>
              )}

              {paymentMode === 'UPI' && canDirectUpi && (
                <div className="p-1 bg-slate-100 dark:bg-slate-800 rounded-xl grid grid-cols-2 gap-1">
                  <button
                    type="button"
                    onClick={() => {
                      setOnlineMethod('razorpay');
                      setCheckoutError('');
                    }}
                    className={`py-2 px-2.5 rounded-lg text-xs font-bold transition-colors flex items-center justify-center gap-1.5 cursor-pointer ${
                      onlineMethod === 'razorpay'
                        ? 'bg-white dark:bg-slate-900 text-blue-800 dark:text-blue-300 shadow-xs'
                        : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    <CreditCard className="w-3.5 h-3.5 shrink-0" />
                    <span>Razorpay</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setOnlineMethod('upi_qr');
                      setCheckoutError('');
                    }}
                    className={`py-2 px-2.5 rounded-lg text-xs font-bold transition-colors flex items-center justify-center gap-1.5 cursor-pointer ${
                      onlineMethod === 'upi_qr'
                        ? 'bg-white dark:bg-slate-900 text-blue-800 dark:text-blue-300 shadow-xs'
                        : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    <Smartphone className="w-3.5 h-3.5 shrink-0" />
                    <span>{tr(language, 'যেকোনো UPI / QR', 'Any UPI / QR', 'कोई भी UPI / QR')}</span>
                  </button>
                </div>
              )}

              {paymentMode === 'UPI' && onlineMethod === 'razorpay' ? (
                <div className="border border-slate-200 dark:border-slate-700 rounded-2xl overflow-hidden bg-white dark:bg-slate-900 shadow-xs">
                  <div className="bg-gradient-to-r from-blue-700 via-blue-800 to-indigo-900 text-white p-4 flex items-center justify-between gap-3">
                    <div className="space-y-0.5">
                      <div className="flex items-center gap-2">
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-bold uppercase bg-emerald-500 text-white">
                          <ShieldCheck className="w-3 h-3" />
                          Razorpay
                        </span>
                        <span className="px-2 py-0.5 rounded text-[10px] font-bold uppercase bg-white/15 text-blue-100">
                          {shopRzpKey.startsWith('rzp_live_') ? 'LIVE' : 'TEST'}
                        </span>
                      </div>
                      <h3 className="text-sm font-extrabold">{pickLocalized(shop.nameI18n, shop.name, language)}</h3>
                    </div>
                    <div className="bg-white/10 border border-white/20 rounded-xl px-3 py-1.5 text-right shrink-0">
                      <span className="text-[10px] uppercase text-blue-200 block">
                        {tr(language, 'মোট', 'Total', 'कुल')}
                      </span>
                      <span className="text-lg font-black font-mono tabular-nums">₹{totalAmount}</span>
                    </div>
                  </div>
                  <div className="p-4 space-y-3">
                    <p className="text-xs text-slate-600 dark:text-slate-400">
                      {tr(
                        language,
                        'Card, NetBanking, Wallet বা UPI দিয়ে সরাসরি দোকানদারের Razorpay অ্যাকাউন্টে নিরাপদ পেমেন্ট করুন।',
                        "Pay securely via Card, NetBanking, Wallet or UPI directly to the shop's Razorpay account.",
                        'Card, NetBanking, Wallet या UPI के माध्यम से सीधे दुकानदार के Razorpay खाते में सुरक्षित भुगतान करें।'
                      )}
                    </p>
                    {checkoutError && (
                      <div className="p-2.5 rounded-lg bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-900 text-xs text-red-700 dark:text-red-300 font-semibold">
                        {checkoutError}
                      </div>
                    )}
                    <button
                      type="button"
                      disabled={submitting || rzpLoading}
                      onClick={handlePayOrderRazorpay}
                      className="w-full py-3.5 px-4 bg-blue-700 hover:bg-blue-800 dark:bg-blue-600 dark:hover:bg-blue-500 disabled:opacity-50 text-white text-sm font-bold rounded-xl transition-all flex items-center justify-center gap-2 cursor-pointer"
                    >
                      <CreditCard className="w-4 h-4 shrink-0" />
                      <span>
                        {rzpLoading
                          ? tr(language, 'Razorpay লোড হচ্ছে...', 'Opening Razorpay...', 'Razorpay खुल रहा है...')
                          : submitting
                            ? tr(language, 'অর্ডার জমা হচ্ছে...', 'Placing Order...', 'ऑर्डर सबमिट हो रहा है...')
                            : tr(
                                language,
                                `Razorpay দিয়ে ₹${totalAmount} পেমেন্ট করুন`,
                                `Pay ₹${totalAmount} via Razorpay`,
                                `Razorpay से ₹${totalAmount} भुगतान करें`
                              )}
                      </span>
                    </button>
                  </div>
                </div>
              ) : (
                <FlipkartPaymentGateway
                  upiId={shop.upiId}
                  payeeName={shop.upiPayeeName || pickLocalized(shop.nameI18n, shop.name, language)}
                  amount={totalAmount}
                  note={`Order at ${pickLocalized(shop.nameI18n, shop.name, language)}`}
                  qrImageUrl={shop.qrImageUrl}
                  phonePeNumber={shop.phonePeNumber}
                  merchantCode={shop.merchantCode}
                  merchantVerified={shop.merchantVerified ?? true}
                  merchantDocumentType={shop.merchantDocumentType}
                  merchantDocumentNumber={shop.merchantDocumentNumber}
                  codEnabled={shop.codEnabled}
                  showCodOption={false}
                  paymentMode={paymentMode}
                  onPaymentModeChange={setPaymentMode}
                  upiRef={upiRef}
                  onUpiRefChange={(val) => {
                    setUpiRef(val);
                    if (checkoutError) setCheckoutError('');
                  }}
                  onSubmit={(status) => handlePlaceOrder(status)}
                  submitting={submitting}
                  errorMessage={checkoutError}
                  language={language}
                  title={t(language, 'paymentMethod')}
                  subtitle={`${selectedItems.reduce((sum, i) => sum + i.qty, 0)} ${tr(language, 'টি পণ্য', 'items', 'आइटम')} · ${pickLocalized(shop.nameI18n, shop.name, language)}`}
                />
              )}
            </div>
          ) : (
            <FlipkartPaymentGateway
              upiId={shop.upiId}
              payeeName={shop.upiPayeeName || pickLocalized(shop.nameI18n, shop.name, language)}
              amount={totalAmount}
              note={`Order at ${pickLocalized(shop.nameI18n, shop.name, language)}`}
              qrImageUrl={shop.qrImageUrl}
              phonePeNumber={shop.phonePeNumber}
              merchantCode={shop.merchantCode}
              merchantVerified={shop.merchantVerified ?? true}
              merchantDocumentType={shop.merchantDocumentType}
              merchantDocumentNumber={shop.merchantDocumentNumber}
              codEnabled={shop.codEnabled}
              paymentMode={paymentMode}
              onPaymentModeChange={setPaymentMode}
              upiRef={upiRef}
              onUpiRefChange={(val) => {
                setUpiRef(val);
                if (checkoutError) setCheckoutError('');
              }}
              onSubmit={(status) => handlePlaceOrder(status)}
              submitting={submitting}
              errorMessage={checkoutError}
              language={language}
              title={t(language, 'paymentMethod')}
              subtitle={`${selectedItems.reduce((sum, i) => sum + i.qty, 0)} ${tr(language, 'টি পণ্য', 'items', 'आइटम')} · ${pickLocalized(shop.nameI18n, shop.name, language)}`}
            />
          )}

          <div className="rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 p-3 text-[11px] text-slate-600 dark:text-slate-300 space-y-1">
            <p className="font-semibold text-slate-800 dark:text-slate-100">
              {tr(
                language,
                '৩ দিনের UPI রিফান্ড সুরক্ষা ও রিটার্ন নিয়ম',
                '3-Day UPI Refund Protection & Return Policy',
                '3-दिन UPI रिफंड सुरक्षा और रिटर्न नियम'
              )}
            </p>
            <p>
              {tr(
                language,
                'UPI পেমেন্ট করার পর অর্ডার ক্যানসেল বা রিটার্ন করলে ৩ দিনের মধ্যে দোকানদার টাকা ফেরত দেবেন। না পেলে Track Order থেকে এলাকার Customer Care বা 8001507648-এ জানান।',
                'If a paid UPI order is cancelled or returned within the eligible window, the Shop Owner refunds within 3 days. Escalate via Track Order or 8001507648 if delayed.',
                'UPI भुगतान के बाद ऑर्डर कैंसल या रिटर्न करने पर दुकानदार 3 दिनों के अंदर पैसे वापस करेंगे। देरी होने पर Track Order से एरिया Customer Care या 8001507648 पर संपर्क करें।'
              )}
            </p>
            {shop.refundPolicyNote && (
              <p className="text-teal-800 dark:text-teal-300 font-medium">
                {tr(language, 'দোকানের নোট:', 'Shop Note:', 'दुकान का नोट:')}{' '}
                {pickLocalized(shop.refundPolicyNoteI18n, shop.refundPolicyNote, language)}
              </p>
            )}
          </div>
        </div>
      </section>

      {/* 3. Verified Buyer Reviews Section */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-base font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
            <Star className="w-4 h-4 text-amber-500 fill-current" />
            <span>
              {tr(
                language,
                `ক্রেতাদের রিভিউ ও রেটিং (${shopReviews.length})`,
                `Verified Customer Reviews (${shopReviews.length})`,
                `सत्यापित ग्राहक समीक्षाएं (${shopReviews.length})`
              )}
            </span>
          </h2>
          {shopAvgRating !== null && (
            <span className="text-xs font-bold text-emerald-700 dark:text-emerald-400 tabular-nums">
              {shopAvgRating} / 5.0
            </span>
          )}
        </div>
        {shopReviews.length === 0 ? (
          <p className="text-xs text-slate-500 dark:text-slate-400">
            {tr(
              language,
              'এই দোকানে এখনো কোনো রিভিউ দেওয়া হয়নি। ডেলিভারি সম্পূর্ণ হলে ক্রেতারা রেটিং দিতে পারবেন।',
              'No reviews yet. Customers can submit ratings after an order is delivered.',
              'अभी तक कोई समीक्षा नहीं है। डिलीवरी के बाद ग्राहक रेटिंग दे सकते हैं।'
            )}
          </p>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {shopReviews.slice(0, 6).map((r) => (
              <div
                key={r.id}
                className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 space-y-1 text-xs"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-bold text-slate-900 dark:text-slate-100">{r.userName}</span>
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-emerald-700 text-white font-bold text-[10px] tabular-nums">
                    {r.rating} <Star className="w-2.5 h-2.5 fill-current" />
                  </span>
                </div>
                {r.comment && <p className="text-slate-600 dark:text-slate-300">{r.comment}</p>}
              </div>
            ))}
          </div>
        )}
      </section>

      {/* 4. Shop Map Location at Bottom of the SAME Shop Page */}
      <section className="space-y-3 pt-2">
        <h2 className="text-lg font-bold text-slate-900 dark:text-slate-100">{t(language, 'shopMapTitle')}</h2>
        <MapLocationWidget
          language={language}
          lat={shop.lat}
          lng={shop.lng}
          title={pickLocalized(shop.nameI18n, shop.name, language)}
          address={`${pickLocalized(shop.addressI18n, shop.address, language)} · PIN ${shop.pinCode}`}
          interactive={false}
          heightClass="h-72"
          directionsLabel={t(language, 'getDirections')}
        />
      </section>

      <PaymentReceiptModal
        language={language}
        receipt={paymentReceipt}
        onClose={() => setPaymentReceipt(null)}
      />
    </div>
  );
};

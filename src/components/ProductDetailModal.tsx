import React, { useEffect, useState } from 'react';
import { pickLocalized, t, tr } from '../i18n';
import type { Coupon, Language, ProductWithShop, Review, Shop } from '../types';
import { evaluateCouponForOrder } from '../utils/couponUtils';
import { formatWindowLabel } from './PolicyGuideContent';
import {
  X,
  Star,
  ShoppingCart,
  Store,
  Truck,
  RotateCcw,
  Heart,
  ShieldCheck,
  CheckCircle2,
  TicketPercent,
} from 'lucide-react';

interface ProductDetailModalProps {
  product: ProductWithShop | null;
  shop?: Shop;
  coupons?: Coupon[];
  couponsEnabled?: boolean;
  reviews: Review[];
  language: Language;
  isSaved: boolean;
  onClose: () => void;
  onAddToCart: (productId: string, qty?: number) => void;
  onToggleSave: (itemType: 'product' | 'shop', itemId: string) => void;
  onOpenShop: (shopId: string, productId?: string, couponCode?: string) => void;
}

export const ProductDetailModal: React.FC<ProductDetailModalProps> = ({
  product,
  shop,
  coupons = [],
  couponsEnabled = true,
  reviews,
  language,
  isSaved,
  onClose,
  onAddToCart,
  onToggleSave,
  onOpenShop,
}) => {
  const [qty, setQty] = useState(1);
  const [addedToast, setAddedToast] = useState(false);
  const [couponInput, setCouponInput] = useState('');
  const [appliedCouponCode, setAppliedCouponCode] = useState('');
  const [couponError, setCouponError] = useState('');

  useEffect(() => {
    setQty(1);
    setAddedToast(false);
    setCouponInput('');
    setAppliedCouponCode('');
    setCouponError('');
  }, [product?.id]);

  if (!product) return null;

  const productReviews = reviews
    .filter((r) => r.productId === product.id || (!r.productId && r.shopId === product.shopId))
    .slice(0, 8);
  const discountPct =
    product.mrp > product.price
      ? Math.round(((product.mrp - product.price) / product.mrp) * 100)
      : 0;

  const isCouponsEnabled = couponsEnabled && shop?.couponsEnabled !== false;
  const subtotal = product.price * qty;
  const liveCouponEval = isCouponsEnabled && appliedCouponCode
    ? evaluateCouponForOrder(
        coupons,
        appliedCouponCode,
        product.shopId,
        [{ product: { id: product.id, price: product.price, name: product.name }, qty }],
        subtotal,
        language
      )
    : null;
  const activeCoupon = liveCouponEval && liveCouponEval.ok ? liveCouponEval.coupon : null;
  const activeFinalPrice = liveCouponEval && liveCouponEval.ok ? liveCouponEval.finalAmount : subtotal;
  const activeDiscount = liveCouponEval && liveCouponEval.ok ? liveCouponEval.discountAmount : 0;

  const handleApplyCoupon = () => {
    setCouponError('');
    if (!isCouponsEnabled) {
      setAppliedCouponCode('');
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
    const res = evaluateCouponForOrder(
      coupons,
      couponInput,
      product.shopId,
      [{ product: { id: product.id, price: product.price, name: product.name }, qty }],
      subtotal,
      language
    );
    if (res.ok) {
      setAppliedCouponCode(res.coupon.code);
      setCouponInput(res.coupon.code);
      setCouponError('');
    } else {
      setAppliedCouponCode('');
      setCouponError(res.error);
    }
  };

  const handleAdd = () => {
    onAddToCart(product.id, qty);
    setAddedToast(true);
    window.setTimeout(() => setAddedToast(false), 1800);
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-t-3xl sm:rounded-2xl max-w-3xl w-full max-h-[90dvh] overflow-y-auto shadow-2xl"
      >
        <div className="sticky top-0 z-10 bg-white/95 dark:bg-slate-900/95 backdrop-blur-sm border-b border-slate-100 dark:border-slate-800 px-5 py-3.5 flex items-center justify-between gap-3">
          <div className="min-w-0 flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300">
            <Store className="w-4 h-4 text-blue-700 dark:text-blue-400 shrink-0" />
            <span className="font-semibold truncate">
              {pickLocalized(product.shopNameI18n, product.shopName, language)}
            </span>
            <span aria-hidden="true">·</span>
            <span className="font-mono tabular-nums">PIN {product.shopPinCode}</span>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={tr(language, 'বন্ধ করুন', 'Close', 'बंद करें')}
            className="p-1.5 rounded-lg text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-5 sm:p-6 grid grid-cols-1 md:grid-cols-12 gap-6 items-start">
          {/* Image */}
          <div className="md:col-span-5 space-y-3">
            <div className="aspect-[4/3] rounded-2xl overflow-hidden bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700">
              <img
                src={product.imageUrl || '/src/assets/images/hero_hyperlocal_market_1795267060989.jpg'}
                alt={pickLocalized(product.nameI18n, product.name, language)}
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover"
              />
            </div>

            <div className="flex items-center justify-between gap-2 text-xs text-slate-600 dark:text-slate-300 pt-1">
              <button
                type="button"
                onClick={() => onToggleSave('product', product.id)}
                className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border font-semibold transition-colors cursor-pointer ${
                  isSaved
                    ? 'bg-red-50 dark:bg-red-950/50 border-red-200 dark:border-red-900 text-red-700 dark:text-red-300'
                    : 'bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200'
                }`}
              >
                <Heart className="w-3.5 h-3.5 fill-current" />
                <span>{isSaved ? t(language, 'savedItem') : t(language, 'saveItem')}</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenShop(product.shopId, product.id, activeCoupon?.code);
                }}
                className="text-xs font-bold text-blue-700 dark:text-blue-400 hover:underline cursor-pointer"
              >
                {tr(language, 'দোকানে যান →', 'Visit Full Shop →', 'पूरी दुकान देखें →')}
              </button>
            </div>
          </div>

          {/* Purchase Module */}
          <div className="md:col-span-7 space-y-4">
            <div className="space-y-1.5">
              <h2 className="text-xl sm:text-2xl font-extrabold text-slate-900 dark:text-white leading-snug">
                {pickLocalized(product.nameI18n, product.name, language)}
              </h2>
              {product.avgRating !== undefined && (product.reviewCount || 0) > 0 && (
                <div className="flex items-center gap-2 text-xs">
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-emerald-700 text-white font-bold tabular-nums">
                    <span>{product.avgRating}</span>
                    <Star className="w-3 h-3 fill-current" />
                  </span>
                  <span className="text-slate-500 dark:text-slate-400 tabular-nums font-medium">
                    ({product.reviewCount} {tr(language, 'টি রিভিউ', 'Ratings', 'रेटिंग')})
                  </span>
                </div>
              )}
            </div>

            <div className="flex flex-wrap items-baseline gap-3">
              {activeCoupon ? (
                <>
                  <span className="text-2xl font-black font-mono tabular-nums text-emerald-700 dark:text-emerald-400">
                    ₹{activeFinalPrice}
                  </span>
                  <span className="text-base text-slate-400 dark:text-slate-500 line-through font-mono tabular-nums">
                    ₹{subtotal}
                  </span>
                  <span className="text-xs font-bold text-emerald-700 dark:text-emerald-400 tabular-nums">
                    {tr(language, `কুপন অফার (−₹${activeDiscount})`, `Coupon Offer (−₹${activeDiscount})`, `कूपन ऑफ़र (−₹${activeDiscount})`)}
                  </span>
                </>
              ) : (
                <>
                  <span className="text-2xl font-black font-mono tabular-nums text-slate-900 dark:text-white">
                    ₹{product.price}
                  </span>
                  {product.mrp > product.price && (
                    <span className="text-sm text-slate-400 dark:text-slate-500 line-through font-mono tabular-nums">
                      ₹{product.mrp}
                    </span>
                  )}
                  {discountPct > 0 && (
                    <span className="text-xs font-bold text-emerald-700 dark:text-emerald-400 tabular-nums">
                      {discountPct}% {tr(language, 'ছাড়', 'off', 'छूट')}
                    </span>
                  )}
                  {product.discountLabel && (
                    <span className="text-xs font-semibold text-amber-700 dark:text-amber-400">
                      {product.discountLabel}
                    </span>
                  )}
                </>
              )}
            </div>

            {/* Coupon Code Box ("Have you any coupon code?") */}
            <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 space-y-2">
              <p className="text-xs font-semibold text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
                <TicketPercent className="w-3.5 h-3.5 text-blue-700 dark:text-blue-400 shrink-0" />
                <span>{tr(language, 'আপনার কাছে কি কোনো কুপন কোড আছে?', 'Have you any coupon code?', 'क्या आपके पास कोई कूपन कोड है?')}</span>
              </p>
              {!isCouponsEnabled ? (
                <p className="text-[11px] text-slate-500 dark:text-slate-400 italic">
                  {tr(
                    language,
                    'এই দোকানে বর্তমানে কুপন কোড ব্যবহার বন্ধ রয়েছে।',
                    'Coupon codes are currently paused for this shop.',
                    'इस दुकान पर कूपन कोड वर्तमान में बंद हैं।'
                  )}
                </p>
              ) : activeCoupon ? (
                <div className="flex items-center justify-between gap-2 px-3 py-1.5 rounded-lg bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800 text-xs text-emerald-800 dark:text-emerald-200">
                  <span className="font-mono font-bold">
                    {activeCoupon.code} · ₹{subtotal} → ₹{activeFinalPrice} (−₹{activeDiscount})
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setAppliedCouponCode('');
                      setCouponInput('');
                      setCouponError('');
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
                    value={couponInput}
                    onChange={(e) => {
                      setCouponInput(e.target.value.toUpperCase());
                      setCouponError('');
                    }}
                    placeholder={tr(language, 'কুপন কোড লিখুন', 'Enter coupon code', 'कूपन कोड लिखें')}
                    className="min-w-0 flex-1 px-2.5 py-1.5 text-xs font-mono uppercase bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded-lg"
                  />
                  <button
                    type="button"
                    onClick={handleApplyCoupon}
                    className="px-3 py-1.5 text-xs font-bold bg-slate-900 dark:bg-blue-600 text-white rounded-lg cursor-pointer shrink-0"
                  >
                    {tr(language, 'প্রয়োগ', 'Apply', 'लागू')}
                  </button>
                </div>
              )}
              {isCouponsEnabled && couponError && <p className="text-[11px] text-red-600 dark:text-red-400">{couponError}</p>}
              {isCouponsEnabled && liveCouponEval && !liveCouponEval.ok && appliedCouponCode && (
                <p className="text-[11px] text-amber-700 dark:text-amber-300">{liveCouponEval.error}</p>
              )}
            </div>

            {product.description && (
              <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                {pickLocalized(product.descriptionI18n, product.description, language)}
              </p>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs pt-1">
              <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 flex items-start gap-2">
                <Truck className="w-4 h-4 text-blue-700 dark:text-blue-400 shrink-0 mt-0.5" />
                <div>
                  <p className="font-semibold text-slate-800 dark:text-slate-200">
                    {product.shopHasHomeDelivery
                      ? `${t(language, 'homeDeliveryYes')} · ₹${product.shopDeliveryCharge}`
                      : t(language, 'homeDeliveryNo')}
                  </p>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    {product.shopIsOpen ? t(language, 'openNow') : t(language, 'closedNow')}
                  </p>
                </div>
              </div>
              <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 flex items-start gap-2">
                <RotateCcw className="w-4 h-4 text-teal-700 dark:text-teal-400 shrink-0 mt-0.5" />
                <div>
                  <p className="font-semibold text-slate-800 dark:text-slate-200">
                    {product.returnable !== false && product.returnWindowHours > 0
                      ? formatWindowLabel(product.returnWindowHours, language)
                      : tr(language, 'রিটার্ন প্রযোজ্য নয়', 'Non-Returnable', 'रिटर्न उपलब्ध नहीं')}
                  </p>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    {product.cancelable !== false
                      ? tr(language, 'ক্যানসেল করা যাবে', 'Cancelable before dispatch', 'डिस्पैच से पहले कैंसल')
                      : tr(language, 'ক্যানসেল প্রযোজ্য নয়', 'Non-Cancelable', 'कैंसल नहीं')}
                  </p>
                </div>
              </div>
            </div>

            {shop?.codEnabled !== undefined && (
              <div className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300">
                <ShieldCheck className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                <span>
                  {shop.codEnabled ? 'COD' : ''}
                  {shop.codEnabled && shop.onlineUpiEnabled ? ' · ' : ''}
                  {shop.onlineUpiEnabled ? 'UPI / QR / Razorpay' : ''} ·{' '}
                  {tr(language, '৩ দিনের রিফান্ড সুরক্ষা', '3-Day Refund Protection', '3-दिन रिफंड सुरक्षा')}
                </span>
              </div>
            )}

            {/* Stepper + Buy CTAs */}
            <div className="flex flex-wrap items-center gap-3 pt-2">
              <div className="flex items-center border border-slate-300 dark:border-slate-700 rounded-xl bg-slate-50 dark:bg-slate-800">
                <button
                  type="button"
                  onClick={() => setQty((q) => Math.max(1, q - 1))}
                  className="px-3.5 py-2.5 text-sm font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-l-xl cursor-pointer"
                >
                  −
                </button>
                <span className="px-3.5 py-2.5 text-xs font-mono tabular-nums font-bold text-slate-900 dark:text-white">
                  {qty}
                </span>
                <button
                  type="button"
                  disabled={!product.inStock}
                  onClick={() => setQty((q) => Math.min(20, q + 1))}
                  className="px-3.5 py-2.5 text-sm font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-700 disabled:opacity-40 rounded-r-xl cursor-pointer"
                >
                  +
                </button>
              </div>

              <button
                type="button"
                disabled={!product.inStock}
                onClick={handleAdd}
                className="flex-1 min-w-[130px] py-3 px-4 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 disabled:opacity-40 text-slate-900 dark:text-slate-100 text-xs font-extrabold flex items-center justify-center gap-1.5 cursor-pointer"
              >
                {addedToast ? (
                  <>
                    <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                    <span>{tr(language, 'কার্টে যোগ হয়েছে', 'Added to Cart', 'कार्ट में जोड़ा गया')}</span>
                  </>
                ) : (
                  <>
                    <ShoppingCart className="w-4 h-4" />
                    <span>{t(language, 'addToCart')}</span>
                  </>
                )}
              </button>

              <button
                type="button"
                disabled={!product.inStock}
                onClick={() => {
                  onClose();
                  onOpenShop(product.shopId, product.id, activeCoupon?.code);
                }}
                className="flex-1 min-w-[140px] py-3 px-4 rounded-xl bg-blue-700 hover:bg-blue-800 disabled:opacity-40 text-white text-xs font-extrabold cursor-pointer"
              >
                {product.inStock
                  ? tr(language, 'এখনই কিনুন (Buy Now)', 'Buy Now in Shop', 'अभी खरीदें (Buy Now)')
                  : t(language, 'outOfStock')}
              </button>
            </div>

            {/* Verified Reviews */}
            <div className="pt-4 border-t border-slate-100 dark:border-slate-800 space-y-2.5">
              <h3 className="text-xs font-bold text-slate-800 dark:text-slate-200">
                {tr(
                  language,
                  `ক্রেতাদের রিভিউ ও রেটিং (${productReviews.length})`,
                  `Verified Buyer Reviews (${productReviews.length})`,
                  `सत्यापित खरीदार समीक्षाएं (${productReviews.length})`
                )}
              </h3>
              {productReviews.length === 0 ? (
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {tr(
                    language,
                    'ডেলিভারি সম্পূর্ণ হওয়ার পর ক্রেতারা এখানে রিভিউ দিতে পারবেন।',
                    'Customers can rate and review this product after delivery.',
                    'डिलीवरी पूरी होने के बाद ग्राहक यहाँ रिव्यू दे सकते हैं।'
                  )}
                </p>
              ) : (
                <div className="space-y-2 max-h-48 overflow-y-auto pr-1">
                  {productReviews.map((r) => (
                    <div
                      key={r.id}
                      className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-100 dark:border-slate-800 space-y-1 text-xs"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-bold text-slate-800 dark:text-slate-200">{r.userName}</span>
                        <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-emerald-700 text-white font-bold text-[10px] tabular-nums">
                          {r.rating} <Star className="w-2.5 h-2.5 fill-current" />
                        </span>
                      </div>
                      {r.comment && <p className="text-slate-600 dark:text-slate-300">{r.comment}</p>}
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

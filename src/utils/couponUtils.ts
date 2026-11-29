import { tr } from '../i18n';
import type { Coupon, Language } from '../types';

export interface CouponEvalSuccess {
  ok: true;
  coupon: Coupon;
  originalAmount: number;
  finalAmount: number;
  discountAmount: number;
}

export interface CouponEvalFailure {
  ok: false;
  error: string;
}

export type CouponEvalResult = CouponEvalSuccess | CouponEvalFailure;

export function isCouponExpired(coupon: Coupon, nowMs = Date.now()): boolean {
  if (!coupon.expiresAt) return false;
  const ts = Date.parse(coupon.expiresAt);
  if (!Number.isFinite(ts)) return false;
  return ts <= nowMs;
}

export function isCouponLimitReached(coupon: Coupon): boolean {
  if (!coupon.maxUses || coupon.maxUses <= 0) return false;
  return Number(coupon.usedCount ?? 0) >= coupon.maxUses;
}

export function computeCouponExpirationIso(validDays?: number): string | undefined {
  const days = Number(validDays || 0);
  if (!Number.isFinite(days) || days <= 0) return undefined;
  return new Date(Date.now() + days * 24 * 60 * 60 * 1000).toISOString();
}

export function formatCouponValueLabel(coupon: Coupon, language: Language): string {
  if (coupon.discountType === 'fixed_price') {
    return tr(
      language,
      `অফার দাম ₹${coupon.discountValue}`,
      `Offer ₹${coupon.discountValue}`,
      `ऑफ़र मूल्य ₹${coupon.discountValue}`
    );
  }
  if (coupon.discountType === 'percent') {
    return `${coupon.discountValue}% OFF`;
  }
  return `₹${coupon.discountValue} OFF`;
}

export function formatCouponValidityLabel(coupon: Coupon, language: Language): string {
  if (!coupon.expiresAt) {
    return tr(language, 'মেয়াদ: সীমাহীন', 'No expiry', 'कोई समय सीमा नहीं');
  }
  const ts = Date.parse(coupon.expiresAt);
  if (!Number.isFinite(ts)) return '';
  const diffMs = ts - Date.now();
  if (diffMs <= 0) {
    return tr(language, 'মেয়াদ শেষ', 'Expired', 'समाप्त');
  }
  const daysLeft = Math.ceil(diffMs / (24 * 60 * 60 * 1000));
  return tr(
    language,
    `${daysLeft} দিন বাকি (${new Date(ts).toLocaleDateString()})`,
    `${daysLeft}d left (${new Date(ts).toLocaleDateString()})`,
    `${daysLeft} दिन शेष (${new Date(ts).toLocaleDateString()})`
  );
}

export function formatCouponUsageLabel(coupon: Coupon, language: Language): string {
  const used = Number(coupon.usedCount ?? 0);
  if (!coupon.maxUses || coupon.maxUses <= 0) {
    return tr(language, `ব্যবহার: ${used} জন (সীমাহীন)`, `Used: ${used} (Unlimited)`, `उपयोग: ${used} (असीमित)`);
  }
  return tr(
    language,
    `ব্যবহার: ${used}/${coupon.maxUses} জন`,
    `Used: ${used}/${coupon.maxUses}`,
    `उपयोग: ${used}/${coupon.maxUses}`
  );
}

function computeDiscountFromAmount(coupon: Coupon, eligibleAmount: number, unitCount = 1): number {
  if (eligibleAmount <= 0) return 0;
  if (coupon.discountType === 'fixed_price') {
    const targetPrice = coupon.productId
      ? Math.max(0, Math.round(coupon.discountValue) * Math.max(1, unitCount))
      : Math.max(0, Math.round(coupon.discountValue));
    return Math.max(0, Math.min(eligibleAmount, eligibleAmount - targetPrice));
  }
  if (coupon.discountType === 'percent') {
    const raw = Math.round((eligibleAmount * coupon.discountValue) / 100);
    const capped = coupon.maxDiscount ? Math.min(raw, coupon.maxDiscount) : raw;
    return Math.max(0, Math.min(eligibleAmount, capped));
  }
  return Math.max(0, Math.min(eligibleAmount, Math.round(coupon.discountValue)));
}

export function evaluateCouponForShopFee(
  coupons: Coupon[],
  codeInput: string,
  originalFee: number,
  language: Language,
  feeKind?: 'shop_registration' | 'offer_boost'
): CouponEvalResult {
  const normalized = codeInput.trim().toUpperCase();
  if (!normalized) {
    return {
      ok: false,
      error: tr(language, 'অনুগ্রহ করে কুপন কোড লিখুন।', 'Please enter a coupon code.', 'कृपया कूपन कोड दर्ज करें।'),
    };
  }
  const found = coupons.find(
    (c) => c.shopId === 'ALL' && c.code.trim().toUpperCase() === normalized
  );
  if (!found || !found.isActive) {
    return {
      ok: false,
      error: tr(
        language,
        `"${normalized}" কুপন কোডটি ম্যাচ করেনি বা বন্ধ আছে। নির্ধারিত ₹${originalFee} প্রযোজ্য হবে।`,
        `Coupon "${normalized}" does not match or is inactive. Standard fee ₹${originalFee} applies.`,
        `कूपन "${normalized}" मेल नहीं खाया या निष्क्रिय है। निर्धारित शुल्क ₹${originalFee} लागू होगा।`
      ),
    };
  }
  if (found.targetScope === 'customer_orders' || found.targetScope === 'stream_passes') {
    return {
      ok: false,
      error: tr(
        language,
        `কুপন "${found.code}" দোকানদার ফির জন্য প্রযোজ্য নয়।`,
        `Coupon "${found.code}" is not applicable for shop owner fees.`,
        `कूपन "${found.code}" दुकानदार शुल्क के लिए लागू नहीं है।`
      ),
    };
  }
  if (
    feeKind === 'shop_registration' &&
    found.targetScope === 'offer_boost'
  ) {
    return {
      ok: false,
      error: tr(
        language,
        `কুপন "${found.code}" শুধুমাত্র হাইলাইট ভিডিও / পোস্ট বুস্ট ফির জন্য, দোকান রেজিস্ট্রেশনের জন্য নয়।`,
        `Coupon "${found.code}" is only valid for Highlight Video / Post Boost fees, not Shop Registration.`,
        `कूपन "${found.code}" केवल हाइलाइट वीडियो / पोस्ट बूस्ट शुल्क के लिए है, शॉप रजिस्ट्रेशन के लिए नहीं।`
      ),
    };
  }
  if (
    feeKind === 'offer_boost' &&
    found.targetScope === 'shop_registration'
  ) {
    return {
      ok: false,
      error: tr(
        language,
        `কুপন "${found.code}" শুধুমাত্র দোকান রেজিস্ট্রেশন ফির জন্য, হাইলাইট ভিডিও / পোস্ট বুস্টের জন্য নয়।`,
        `Coupon "${found.code}" is only valid for Shop Registration fees, not Highlight Video / Post Boost.`,
        `कूपन "${found.code}" केवल शॉप रजिस्ट्रेशन शुल्क के लिए है, हाइलाइट वीडियो / पोस्ट बूस्ट के लिए नहीं।`
      ),
    };
  }
  if (isCouponExpired(found)) {
    return {
      ok: false,
      error: tr(
        language,
        `কুপন "${found.code}"-এর অফারের মেয়াদ শেষ হয়ে গেছে।`,
        `Offer for coupon "${found.code}" has expired.`,
        `कूपन "${found.code}" की अवधि समाप्त हो चुकी है।`
      ),
    };
  }
  if (isCouponLimitReached(found)) {
    return {
      ok: false,
      error: tr(
        language,
        `কুপন "${found.code}" সর্বোচ্চ ${found.maxUses} জন ব্যবহার করে ফেলেছেন।`,
        `Coupon "${found.code}" has reached its maximum limit of ${found.maxUses} uses.`,
        `कूपन "${found.code}" की अधिकतम ${found.maxUses} उपयोग सीमा पूरी हो चुकी है।`
      ),
    };
  }
  if (originalFee < found.minOrderAmount) {
    return {
      ok: false,
      error: tr(
        language,
        `এই কুপনের জন্য সর্বনিম্ন ₹${found.minOrderAmount} প্রয়োজন।`,
        `Minimum amount ₹${found.minOrderAmount} required for ${found.code}.`,
        `${found.code} के लिए न्यूनतम ₹${found.minOrderAmount} आवश्यक है।`
      ),
    };
  }
  const discountAmount = computeDiscountFromAmount(found, originalFee, 1);
  const finalAmount = Math.max(0, originalFee - discountAmount);
  return {
    ok: true,
    coupon: found,
    originalAmount: originalFee,
    finalAmount,
    discountAmount,
  };
}

export function evaluateCouponForStreamPass(
  coupons: Coupon[],
  codeInput: string,
  originalFee: number,
  language: Language
): CouponEvalResult {
  const normalized = codeInput.trim().toUpperCase();
  if (!normalized) {
    return {
      ok: false,
      error: tr(language, 'অনুগ্রহ করে কুপন কোড লিখুন।', 'Please enter a coupon code.', 'कृपया कूपन कोड दर्ज करें।'),
    };
  }
  const found = coupons.find(
    (c) => c.shopId === 'ALL' && c.code.trim().toUpperCase() === normalized
  );
  if (!found || !found.isActive) {
    return {
      ok: false,
      error: tr(
        language,
        `"${normalized}" কুপন কোডটি ম্যাচ করেনি বা বন্ধ আছে। নির্ধারিত ₹${originalFee} প্রযোজ্য হবে।`,
        `Coupon "${normalized}" does not match or is inactive. Regular price ₹${originalFee} applies.`,
        `कूपन "${normalized}" मेल नहीं खाया या निष्क्रिय है। निर्धारित मूल्य ₹${originalFee} लागू होगा।`
      ),
    };
  }
  if (found.targetScope && found.targetScope !== 'all' && found.targetScope !== 'stream_passes') {
    return {
      ok: false,
      error: tr(
        language,
        `কুপন "${found.code}" স্ট্রিমিং পাস অফারের জন্য নয়।`,
        `Coupon "${found.code}" is not valid for streaming pass offers.`,
        `कूपन "${found.code}" स्ट्रीमिंग पास ऑफ़र के लिए नहीं है।`
      ),
    };
  }
  if (isCouponExpired(found)) {
    return {
      ok: false,
      error: tr(
        language,
        `কুপন "${found.code}"-এর অফারের মেয়াদ শেষ হয়ে গেছে।`,
        `Offer for coupon "${found.code}" has expired.`,
        `कूपन "${found.code}" की अवधि समाप्त हो चुकी है।`
      ),
    };
  }
  if (isCouponLimitReached(found)) {
    return {
      ok: false,
      error: tr(
        language,
        `কুপন "${found.code}" সর্বোচ্চ ${found.maxUses} জন ব্যবহার করে ফেলেছেন।`,
        `Coupon "${found.code}" has reached its maximum limit of ${found.maxUses} uses.`,
        `कूपन "${found.code}" की अधिकतम ${found.maxUses} उपयोग सीमा पूरी हो चुकी है।`
      ),
    };
  }
  if (originalFee < found.minOrderAmount) {
    return {
      ok: false,
      error: tr(
        language,
        `এই কুপনের জন্য সর্বনিম্ন ₹${found.minOrderAmount} প্রয়োজন।`,
        `Minimum amount ₹${found.minOrderAmount} required for ${found.code}.`,
        `${found.code} के लिए न्यूनतम ₹${found.minOrderAmount} आवश्यक है।`
      ),
    };
  }
  const discountAmount = computeDiscountFromAmount(found, originalFee, 1);
  const finalAmount = Math.max(0, originalFee - discountAmount);
  return {
    ok: true,
    coupon: found,
    originalAmount: originalFee,
    finalAmount,
    discountAmount,
  };
}

export function evaluateCouponForOrder(
  coupons: Coupon[],
  codeInput: string,
  shopId: string,
  items: Array<{ product: { id: string; price: number; name?: string }; qty: number }>,
  subtotal: number,
  language: Language
): CouponEvalResult {
  const normalized = codeInput.trim().toUpperCase();
  if (!normalized) {
    return {
      ok: false,
      error: tr(language, 'অনুগ্রহ করে কুপন কোড লিখুন।', 'Please enter a coupon code.', 'कृपया कूपन कोड दर्ज करें।'),
    };
  }
  const found = coupons.find(
    (c) =>
      (c.shopId === shopId || c.shopId === 'ALL') &&
      c.code.trim().toUpperCase() === normalized
  );
  if (!found || !found.isActive) {
    return {
      ok: false,
      error: tr(
        language,
        `"${normalized}" কুপন কোডটি ম্যাচ করেনি বা চালু নেই। নির্ধারিত দাম প্রযোজ্য হবে।`,
        `Coupon "${normalized}" does not match or is inactive. Regular price applies.`,
        `कूपन "${normalized}" मेल नहीं खाया या सक्रिय नहीं है। निर्धारित मूल्य लागू होगा।`
      ),
    };
  }
  if (
    found.targetScope === 'shop_fees' ||
    found.targetScope === 'shop_registration' ||
    found.targetScope === 'offer_boost' ||
    found.targetScope === 'stream_passes'
  ) {
    return {
      ok: false,
      error: tr(
        language,
        `কুপন "${found.code}" প্রোডাক্ট অর্ডারের জন্য নয়।`,
        `Coupon "${found.code}" is not valid for product orders.`,
        `कूपन "${found.code}" उत्पाद ऑर्डर के लिए नहीं है।`
      ),
    };
  }
  if (isCouponExpired(found)) {
    return {
      ok: false,
      error: tr(
        language,
        `কুপন "${found.code}"-এর মেয়াদ শেষ হয়ে গেছে।`,
        `Coupon "${found.code}" has expired.`,
        `कूपन "${found.code}" की समय सीमा समाप्त हो चुकी है।`
      ),
    };
  }
  if (isCouponLimitReached(found)) {
    return {
      ok: false,
      error: tr(
        language,
        `কুপন "${found.code}" সর্বোচ্চ ${found.maxUses} জন ব্যবহার করে ফেলেছেন।`,
        `Coupon "${found.code}" has reached its maximum limit of ${found.maxUses} uses.`,
        `कूपन "${found.code}" की अधिकतम ${found.maxUses} उपयोग सीमा पूरी हो चुकी है।`
      ),
    };
  }
  if (subtotal < found.minOrderAmount) {
    return {
      ok: false,
      error: tr(
        language,
        `এই কুপন ব্যবহার করতে কমপক্ষে ₹${found.minOrderAmount}-এর অর্ডার করতে হবে।`,
        `Minimum order of ₹${found.minOrderAmount} required for ${found.code}.`,
        `${found.code} के लिए कम से कम ₹${found.minOrderAmount} का ऑर्डर आवश्यक है।`
      ),
    };
  }

  let eligibleAmount = subtotal;
  let eligibleQty = 1;
  if (found.productId) {
    const matching = items.filter((i) => i.product.id === found.productId && i.qty > 0);
    if (matching.length === 0) {
      return {
        ok: false,
        error: tr(
          language,
          `কুপন "${found.code}" শুধুমাত্র "${found.productName || 'নির্বাচিত পণ্য'}"-এর জন্য প্রযোজ্য।`,
          `Coupon "${found.code}" applies only to "${found.productName || 'the selected product'}".`,
          `कूपन "${found.code}" केवल "${found.productName || 'चुने गए उत्पाद'}" पर लागू होता है।`
        ),
      };
    }
    eligibleAmount = matching.reduce((sum, i) => sum + i.product.price * i.qty, 0);
    eligibleQty = matching.reduce((sum, i) => sum + i.qty, 0);
  }

  const discountAmount = computeDiscountFromAmount(found, eligibleAmount, eligibleQty);
  const finalAmount = Math.max(0, subtotal - discountAmount);
  return {
    ok: true,
    coupon: found,
    originalAmount: subtotal,
    finalAmount,
    discountAmount,
  };
}

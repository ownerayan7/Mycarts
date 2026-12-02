import { apiRequest } from '../api';
import { auth } from '../firebaseConfig';
import { tr } from '../i18n';
import { createPaymentNotificationFirestore } from '../services/firestoreDb';
import type { Language, PaymentEventCategory, PaymentNotification } from '../types';

export interface NotifyPaymentEventInput {
  language: Language;
  recipientUid: string;
  recipientEmail?: string;
  recipientName: string;
  category: PaymentEventCategory;
  itemTitle: string;
  originalAmount: number;
  discountAmount?: number;
  couponCode?: string;
  amountPaid: number;
  paymentMethod: string;
  paymentRef: string;
  paymentStatus: 'paid' | 'checking' | 'pending' | 'approved' | 'rejected';
  approvalPendingFrom?: 'app_owner' | 'shop_owner' | 'none';
  durationDays?: number;
  planDuration?: string;
  expiresAt?: string;
  accessCode?: string;
  statusMessage?: string;
  customStatusBadge?: string;
  orderId?: string;
  shopName?: string;
  orderItems?: Array<{ name: string; quantity: number; price: number }>;
  subtotal?: number;
  deliveryFee?: number;
  deliveryType?: string;
  deliveryAddress?: string;
  refundAmount?: number;
  refundRef?: string;
}

function getCategoryLabel(language: Language, category: PaymentEventCategory): string {
  switch (category) {
    case 'stream_pass':
      return tr(language, 'স্ট্রিম সাবস্ক্রিপশন', 'Stream Subscription', 'स्ट्रीम सब्सक्रिप्शन');
    case 'customer_order':
      return tr(language, 'কাস্টমার অর্ডার পেমেন্ট', 'Customer Order Payment', 'कस्टमर ऑर्डर पेमेंट');
    case 'shop_registration':
      return tr(language, 'দোকান রেজিস্ট্রেশন ফি', 'Shop Registration Fee', 'शॉप रजिस्ट्रेशन शुल्क');
    case 'offer_boost':
      return tr(language, 'হাইলাইট অফার বুস্ট ফি', 'Highlight Offer Boost Fee', 'हाइलाइट ऑफर बूस्ट शुल्क');
    default:
      return tr(language, 'পেমেন্ট রসিদ', 'Payment Receipt', 'पेमेंट रसीद');
  }
}

export function getValidityDisplayText(
  language: Language,
  durationDays?: number,
  planDuration?: string,
  expiresAt?: string
): string {
  if (!durationDays && !planDuration) return '';
  let label = '';
  if (planDuration === '7_days' || durationDays === 7) {
    label = tr(language, '৭ দিন প্যাক', '7 Days Pack', '7 दिन पैक');
  } else if (planDuration === 'monthly' || durationDays === 30) {
    label = tr(language, '৩০ দিন (মাসিক) প্যাক', '30 Days (Monthly) Pack', '30 दिन (मासिक) पैक');
  } else if (planDuration === 'yearly' || durationDays === 365) {
    label = tr(language, '৩৬৫ দিন (বার্ষিক) প্যাক', '365 Days (Yearly) Pack', '365 दिन (वार्षिक) पैक');
  } else if (planDuration === 'lifetime') {
    label = tr(language, 'লাইফটাইম অ্যাক্সেস', 'Lifetime Access', 'लाइफटाइम एक्सेस');
  } else if (durationDays && durationDays > 0) {
    label = `${durationDays} ${tr(language, 'দিন', 'Days', 'दिन')}`;
  }
  if (expiresAt) {
    try {
      const dateStr = new Date(expiresAt).toLocaleDateString();
      return label ? `${label} (${tr(language, 'মেয়াদ', 'Valid till', 'वैधता')}: ${dateStr})` : dateStr;
    } catch {
      return label;
    }
  }
  return label;
}

function buildStatusSummary(input: NotifyPaymentEventInput): { badge: string; message: string } {
  if (input.customStatusBadge && input.statusMessage) {
    return { badge: input.customStatusBadge, message: input.statusMessage };
  }
  const { language, paymentStatus, approvalPendingFrom, category } = input;
  if (paymentStatus === 'paid' || paymentStatus === 'approved') {
    if (category === 'stream_pass') {
      return {
        badge: input.customStatusBadge || tr(language, 'সফল ও অ্যাক্টিভ', 'Paid & Active', 'सफल एवं सक्रिय'),
        message:
          input.statusMessage ||
          tr(
            language,
            'আপনার পেমেন্ট সফল হয়েছে এবং স্ট্রিম পাস অ্যাক্টিভ হয়ে গেছে।',
            'Your payment succeeded and your stream pass is now active.',
            'आपका पेमेंट सफल रहा और स्ट्रीम पास सक्रिय हो गया है।'
          ),
      };
    }
    return {
      badge: input.customStatusBadge || tr(language, 'পেমেন্ট সফল', 'Payment Successful', 'पेमेंट सफल'),
      message:
        input.statusMessage ||
        tr(
          language,
          'আপনার পেমেন্ট সফলভাবে সম্পন্ন হয়েছে। বিস্তারিত নিচে দেখুন।',
          'Your payment has been completed successfully. See full details below.',
          'आपका पेमेंट सफलतापूर्वक पूरा हो गया है। पूरा विवरण नीचे देखें।'
        ),
    };
  }

  if (paymentStatus === 'rejected') {
    return {
      badge: input.customStatusBadge || tr(language, 'বাতিল / প্রত্যাখ্যাত', 'Rejected', 'अस्वीकृत'),
      message:
        input.statusMessage ||
        tr(
          language,
          'আপনার পেমেন্ট যাচাইয়ে অনুমোদিত হয়নি। অনুগ্রহ করে সঠিক UTR সহ পুনরায় চেষ্টা করুন।',
          'Your payment verification was rejected. Please retry with a valid UTR.',
          'आपका पेमेंट सत्यापन में अस्वीकृत हुआ। कृपया सही UTR के साथ फिर प्रयास करें।'
        ),
    };
  }

  if (approvalPendingFrom === 'shop_owner') {
    return {
      badge: input.customStatusBadge || tr(language, 'দোকানদারের চেকিং বাকি', 'Pending Shop Owner Check', 'दुकानदार की जांच बाकी'),
      message:
        input.statusMessage ||
        tr(
          language,
          'পেমেন্ট সাবমিট হয়েছে। দোকানদার পেমেন্ট স্ট্যাটাস চেক করে কনফার্ম করলে আপনার Gmail-এ আপডেট যাবে।',
          'Payment details submitted. Once the Shop Owner verifies and marks it Paid, a confirmation will be sent to your Gmail.',
          'पेमेंट विवरण सबमिट हो गया है। दुकानदार द्वारा जांच के बाद Paid करते ही आपके Gmail पर अपडेट जाएगा।'
        ),
    };
  }

  if (approvalPendingFrom === 'app_owner') {
    return {
      badge: input.customStatusBadge || tr(language, 'App Owner চেকিং বাকি', 'Pending App Owner Approval', 'App Owner की जांच बाकी'),
      message:
        input.statusMessage ||
        tr(
          language,
          'আপনার UTR জমা হয়েছে। App Owner পেমেন্ট চেক করে Approve করলেই আনলক হয়ে যাবে ও Gmail-এ মেসেজ যাবে।',
          'Your UTR has been submitted. Once the App Owner checks and approves it, access unlocks and your Gmail will be notified.',
          'आपका UTR जमा हो गया है। App Owner द्वारा जांच कर Approve करते ही एक्सेस खुलेगा और Gmail पर सूचना जाएगी।'
        ),
    };
  }

  return {
    badge: input.customStatusBadge || tr(language, 'পেমেন্ট বাকি (Pending)', 'Payment Pending', 'पेमेंट बाकी (Pending)'),
    message:
      input.statusMessage ||
      tr(
        language,
        'অর্ডার তৈরি হয়েছে। পেমেন্ট বাকি রয়েছে — আপনি অর্ডার/ক্যাশ অন ডেলিভারিতে পেমেন্ট করতে পারবেন।',
        'Your order is created with payment pending. You can pay online or on delivery.',
        'आपका ऑर्डर बन गया है और पेमेंट बाकी है। आप ऑनलाइन या डिलीवरी पर भुगतान कर सकते हैं।'
      ),
  };
}

export async function notifyPaymentEvent(input: NotifyPaymentEventInput): Promise<PaymentNotification> {
  const categoryLabel = getCategoryLabel(input.language, input.category);
  const { badge, message } = buildStatusSummary(input);
  const validityLabel = getValidityDisplayText(
    input.language,
    input.durationDays,
    input.planDuration,
    input.expiresAt
  );
  const recipientEmail = (input.recipientEmail || auth.currentUser?.email || '').trim();
  const discountAmount = Math.max(0, Number(input.discountAmount || 0));

  let emailSent = false;
  let emailProvider = '';

  if (recipientEmail && auth.currentUser) {
    try {
      const idToken = await auth.currentUser.getIdToken();
      const emailResp = await apiRequest<{
        ok?: boolean;
        emailSent?: boolean;
        provider?: string;
        reason?: string;
      }>('/api/notifications/payment-email', {
        method: 'POST',
        headers: { Authorization: `Bearer ${idToken}` },
        body: JSON.stringify({
          recipientEmail,
          recipientName: input.recipientName || 'Customer',
          subject: `${categoryLabel} — ${input.itemTitle} (${badge})`,
          categoryLabel,
          itemTitle: input.itemTitle,
          originalAmount: Number(input.originalAmount || 0),
          discountAmount,
          couponCode: input.couponCode || '',
          amountPaid: Number(input.amountPaid || 0),
          paymentMethod: input.paymentMethod,
          paymentRef: input.paymentRef,
          paymentStatus: input.paymentStatus,
          statusBadge: badge,
          statusMessage: message,
          validityLabel,
          accessCode: input.accessCode || '',
          orderId: input.orderId || '',
          shopName: input.shopName || '',
          orderItems: input.orderItems || [],
          subtotal: input.subtotal,
          deliveryFee: input.deliveryFee,
          deliveryType: input.deliveryType || '',
          deliveryAddress: input.deliveryAddress || '',
          refundAmount: input.refundAmount,
          refundRef: input.refundRef || '',
        }),
      });
      emailSent = Boolean(emailResp?.emailSent);
      emailProvider = emailResp?.provider ? String(emailResp.provider) : '';
    } catch {
      emailSent = false;
    }
  }

  const createdNotif = await createPaymentNotificationFirestore({
    recipientUid: input.recipientUid,
    recipientEmail,
    recipientName: input.recipientName || 'Customer',
    category: input.category,
    itemTitle: input.itemTitle.slice(0, 240),
    originalAmount: Number(input.originalAmount || 0),
    discountAmount,
    couponCode: input.couponCode ? input.couponCode.slice(0, 64) : undefined,
    amountPaid: Number(input.amountPaid || 0),
    paymentMethod: input.paymentMethod.slice(0, 64),
    paymentRef: (input.paymentRef || '-').slice(0, 200),
    paymentStatus: input.paymentStatus,
    approvalPendingFrom: input.approvalPendingFrom || 'none',
    durationDays: input.durationDays,
    planDuration: input.planDuration,
    expiresAt: input.expiresAt,
    accessCode: input.accessCode || undefined,
    emailSent,
    emailProvider: emailProvider || undefined,
    statusMessage: message,
  });

  return {
    ...createdNotif,
    orderId: input.orderId,
    shopName: input.shopName,
    orderItems: input.orderItems,
    subtotal: input.subtotal,
    deliveryFee: input.deliveryFee,
    deliveryType: input.deliveryType,
    deliveryAddress: input.deliveryAddress,
    refundAmount: input.refundAmount,
    refundRef: input.refundRef,
  };
}

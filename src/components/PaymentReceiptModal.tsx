import React from 'react';
import {
  CheckCircle2,
  Clock,
  Copy,
  KeyRound,
  Mail,
  Receipt,
  Sparkles,
  Tag,
  X,
  XCircle,
} from 'lucide-react';
import { tr } from '../i18n';
import type { Language, PaymentNotification } from '../types';
import { getValidityDisplayText } from '../utils/paymentNotifications';

interface PaymentReceiptModalProps {
  language: Language;
  receipt: PaymentNotification | null;
  onClose: () => void;
  onCopyCode?: (code: string) => void;
}

export const PaymentReceiptModal: React.FC<PaymentReceiptModalProps> = ({
  language,
  receipt,
  onClose,
  onCopyCode,
}) => {
  const [copied, setCopied] = React.useState(false);

  if (!receipt) return null;

  const isSuccess = receipt.paymentStatus === 'paid' || receipt.paymentStatus === 'approved';
  const isRejected = receipt.paymentStatus === 'rejected';
  const validityText = getValidityDisplayText(
    language,
    receipt.durationDays,
    receipt.planDuration,
    receipt.expiresAt
  );

  const categoryText =
    receipt.category === 'stream_pass'
      ? tr(language, 'স্ট্রিম সাবস্ক্রিপশন', 'Stream Subscription', 'स्ट्रीम सब्सक्रिप्शन')
      : receipt.category === 'customer_order'
        ? tr(language, 'কাস্টমার অর্ডার পেমেন্ট', 'Customer Order Payment', 'कस्टमर ऑर्डर पेमेंट')
        : receipt.category === 'shop_registration'
          ? tr(language, 'দোকান রেজিস্ট্রেশন ফি', 'Shop Registration Fee', 'शॉप रजिस्ट्रेशन शुल्क')
          : tr(language, 'হাইলাইট অফার বুস্ট ফি', 'Highlight Offer Boost Fee', 'हाइलाइट ऑफर बूस्ट शुल्क');

  const statusText = isSuccess
    ? tr(language, 'পেমেন্ট সফল', 'Payment Successful', 'पेमेंट सफल')
    : isRejected
      ? tr(language, 'বাতিল / প্রত্যাখ্যাত', 'Rejected', 'अस्वीकृत')
      : receipt.approvalPendingFrom === 'shop_owner'
        ? tr(language, 'দোকানদারের চেকিং বাকি', 'Pending Shop Owner Check', 'दुकानदार जांच बाकी')
        : receipt.approvalPendingFrom === 'app_owner'
          ? tr(language, 'App Owner চেকিং বাকি', 'Pending App Owner Check', 'App Owner जांच बाकी')
          : tr(language, 'পেমেন্ট বাকি (Pending)', 'Payment Pending', 'पेमेंट बाकी');

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/70 p-4 backdrop-blur-sm">
      <div className="w-full max-w-md overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-2xl dark:border-slate-700 dark:bg-slate-900">
        <div
          className={`flex items-start justify-between p-5 text-white ${
            isSuccess
              ? 'bg-gradient-to-r from-emerald-600 to-teal-600'
              : isRejected
                ? 'bg-gradient-to-r from-rose-600 to-red-600'
                : 'bg-gradient-to-r from-amber-600 to-orange-600'
          }`}
        >
          <div className="flex items-start gap-3">
            <div className="rounded-2xl bg-white/20 p-2.5">
              {isSuccess ? (
                <CheckCircle2 className="h-6 w-6 text-white" />
              ) : isRejected ? (
                <XCircle className="h-6 w-6 text-white" />
              ) : (
                <Clock className="h-6 w-6 text-white" />
              )}
            </div>
            <div>
              <p className="text-[11px] font-bold uppercase tracking-wider text-white/85">
                {categoryText}
              </p>
              <h3 className="mt-0.5 text-lg font-extrabold leading-snug">{receipt.itemTitle}</h3>
              <span className="mt-1.5 inline-flex items-center gap-1 rounded-full bg-white/20 px-2.5 py-0.5 text-[11px] font-bold">
                <Receipt className="h-3 w-3" />
                {statusText}
              </span>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-full bg-white/15 p-1.5 text-white hover:bg-white/25"
            aria-label={tr(language, 'বন্ধ করুন', 'Close', 'बंद करें')}
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="max-h-[75vh] space-y-4 overflow-y-auto p-5 text-sm">
          {receipt.statusMessage && (
            <div
              className={`rounded-2xl border px-3.5 py-2.5 text-xs font-medium ${
                isSuccess
                  ? 'border-emerald-200 bg-emerald-50 text-emerald-900 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-200'
                  : isRejected
                    ? 'border-rose-200 bg-rose-50 text-rose-900 dark:border-rose-800 dark:bg-rose-950/40 dark:text-rose-200'
                    : 'border-amber-200 bg-amber-50 text-amber-900 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200'
              }`}
            >
              {receipt.statusMessage}
            </div>
          )}

          <div className="space-y-2 rounded-2xl border border-slate-200 bg-slate-50 p-4 dark:border-slate-700 dark:bg-slate-800/60">
            {receipt.orderId && (
              <div className="flex items-center justify-between text-xs text-slate-600 dark:text-slate-300">
                <span>{tr(language, 'অর্ডার / রেফারেন্স আইডি', 'Order / Reference ID', 'ऑर्डर / संदर्भ आईडी')}</span>
                <span className="font-mono font-bold text-slate-900 dark:text-white">{receipt.orderId}</span>
              </div>
            )}

            {receipt.shopName && (
              <div className="flex items-center justify-between text-xs text-slate-600 dark:text-slate-300">
                <span>{tr(language, 'দোকান', 'Shop Name', 'दुकान का नाम')}</span>
                <span className="font-semibold text-slate-900 dark:text-white">{receipt.shopName}</span>
              </div>
            )}

            {receipt.orderItems && receipt.orderItems.length > 0 && (
              <div className="my-2 rounded-xl border border-slate-200 bg-white p-2.5 dark:border-slate-700 dark:bg-slate-900/60">
                <p className="mb-1 text-[11px] font-bold text-slate-500 uppercase">
                  {tr(language, 'অর্ডারকৃত প্রোডাক্ট', 'Ordered Items', 'ऑर्डर किए गए उत्पाद')}
                </p>
                <div className="space-y-1">
                  {receipt.orderItems.map((it, idx) => (
                    <div key={idx} className="flex items-center justify-between text-xs">
                      <span className="text-slate-800 dark:text-slate-200">
                        {it.name} <span className="text-slate-500">× {it.quantity}</span>
                      </span>
                      <span className="font-bold text-slate-900 dark:text-white">₹{it.price * it.quantity}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {receipt.subtotal !== undefined && (
              <div className="flex items-center justify-between text-xs text-slate-600 dark:text-slate-300">
                <span>{tr(language, 'আইটেম সাবটোটাল', 'Items Subtotal', 'आइटम सबटोटल')}</span>
                <span className="font-semibold text-slate-900 dark:text-white">₹{receipt.subtotal}</span>
              </div>
            )}

            {receipt.deliveryFee !== undefined && (
              <div className="flex items-center justify-between text-xs text-slate-600 dark:text-slate-300">
                <span>{tr(language, 'ডেলিভারি চার্জ', 'Delivery Fee', 'डिलीवरी शुल्क')}</span>
                <span className="font-semibold text-slate-900 dark:text-white">₹{receipt.deliveryFee}</span>
              </div>
            )}

            <div className="flex items-center justify-between text-xs text-slate-600 dark:text-slate-300">
              <span>{tr(language, 'মূল মূল্য / বিল', 'Original Price', 'मूल कीमत')}</span>
              <span className="font-bold text-slate-900 dark:text-white">₹{receipt.originalAmount}</span>
            </div>

            {receipt.discountAmount > 0 && (
              <div className="flex items-center justify-between text-xs font-bold text-emerald-600 dark:text-emerald-400">
                <span className="inline-flex items-center gap-1">
                  <Tag className="h-3.5 w-3.5" />
                  {tr(language, 'কুপন ছাড়', 'Coupon Discount', 'कूपन छूट')}
                  {receipt.couponCode ? ` (${receipt.couponCode})` : ''}
                </span>
                <span>-₹{receipt.discountAmount}</span>
              </div>
            )}

            <div className="flex items-center justify-between border-t border-slate-200 pt-2.5 dark:border-slate-700">
              <span className="text-sm font-extrabold text-slate-900 dark:text-white">
                {tr(language, 'মোট পেমেন্ট', 'Total Paid', 'कुल भुगतान')}
              </span>
              <span className="text-lg font-black text-blue-600 dark:text-blue-400">
                ₹{receipt.amountPaid}
              </span>
            </div>

            {receipt.refundAmount !== undefined && receipt.refundAmount > 0 && (
              <div className="flex items-center justify-between border-t border-slate-200 pt-2 text-xs font-bold text-emerald-600 dark:border-slate-700 dark:text-emerald-400">
                <span>{tr(language, 'রিফান্ড অ্যামাউন্ট', 'Refund Amount', 'रिफंड राशि')}</span>
                <span>₹{receipt.refundAmount} {receipt.refundRef ? `(${receipt.refundRef})` : ''}</span>
              </div>
            )}

            {validityText && (
              <div className="flex items-center justify-between border-t border-slate-200 pt-2 text-xs dark:border-slate-700">
                <span className="text-slate-600 dark:text-slate-300">
                  {tr(language, 'প্যাকের মেয়াদ', 'Pack Validity', 'पैक की वैधता')}
                </span>
                <span className="font-bold text-indigo-700 dark:text-indigo-300">{validityText}</span>
              </div>
            )}

            <div className="flex items-center justify-between border-t border-slate-200 pt-2 text-xs dark:border-slate-700">
              <span className="text-slate-600 dark:text-slate-300">
                {tr(language, 'পেমেন্ট মাধ্যম', 'Payment Method', 'भुगतान माध्यम')}
              </span>
              <span className="font-semibold text-slate-900 dark:text-white">{receipt.paymentMethod}</span>
            </div>

            <div className="flex items-center justify-between border-t border-slate-200 pt-2 text-xs dark:border-slate-700">
              <span className="text-slate-600 dark:text-slate-300">
                {tr(language, 'UTR / পেমেন্ট আইডি', 'UTR / Payment Ref', 'UTR / पेमेंट आईडी')}
              </span>
              <span className="max-w-[55%] truncate font-mono font-bold text-slate-900 dark:text-white">
                {receipt.paymentRef}
              </span>
            </div>

            {receipt.deliveryAddress && (
              <div className="border-t border-slate-200 pt-2 text-xs text-slate-600 dark:border-slate-700 dark:text-slate-300">
                <span className="font-medium text-slate-500">{tr(language, 'ডেলিভারি ঠিকানা', 'Delivery Address', 'डिलीवरी पता')}:</span>
                <p className="mt-0.5 text-slate-900 dark:text-white">{receipt.deliveryAddress}</p>
              </div>
            )}
          </div>

          {receipt.accessCode && (
            <div className="rounded-2xl border-2 border-emerald-400 bg-emerald-50 p-3.5 dark:border-emerald-700 dark:bg-emerald-950/40">
              <p className="flex items-center gap-1.5 text-xs font-extrabold text-emerald-800 dark:text-emerald-200">
                <KeyRound className="h-4 w-4" />
                {tr(language, 'স্ট্রিম আনলক পাসওয়ার্ড', 'Stream Unlock Password', 'स्ट्रीम अनलॉक पासवर्ड')}
              </p>
              <div className="mt-2 flex items-center justify-between gap-2">
                <code className="rounded-lg bg-white px-3 py-1.5 font-mono text-base font-black tracking-wider text-emerald-900 shadow-sm dark:bg-slate-900 dark:text-emerald-200">
                  {receipt.accessCode}
                </code>
                <button
                  type="button"
                  onClick={() => {
                    navigator.clipboard?.writeText(receipt.accessCode || '').catch(() => {});
                    onCopyCode?.(receipt.accessCode || '');
                    setCopied(true);
                    setTimeout(() => setCopied(false), 2000);
                  }}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3 py-2 text-xs font-bold text-white hover:bg-emerald-700"
                >
                  <Copy className="h-3.5 w-3.5" />
                  {copied ? tr(language, 'কপি হয়েছে', 'Copied', 'कॉपी हो गया') : tr(language, 'কপি করুন', 'Copy Code', 'कोड कॉपी करें')}
                </button>
              </div>
            </div>
          )}

          {receipt.recipientEmail && (
            <div className="flex items-start gap-2.5 rounded-2xl border border-indigo-200 bg-indigo-50 p-3 text-xs text-indigo-900 dark:border-indigo-800 dark:bg-indigo-950/30 dark:text-indigo-200">
              <Mail className="mt-0.5 h-4 w-4 shrink-0 text-indigo-600 dark:text-indigo-400" />
              <div>
                <p className="font-bold">
                  {receipt.emailSent
                    ? tr(
                        language,
                        'আপনার Gmail-এ পেমেন্ট রসিদ পাঠানো হয়েছে',
                        'Payment receipt sent to your Gmail',
                        'आपके Gmail पर पेमेंट रसीद भेजी गई है'
                      )
                    : tr(
                        language,
                        'পেমেন্ট বিবরণ সেভ হয়েছে (Gmail রসিদ)',
                        'Payment details saved (Gmail Alert)',
                        'पेमेंट विवरण सहेजा गया (Gmail अलर्ट)'
                      )}
                </p>
                <p className="mt-0.5 font-mono text-[11px] opacity-90">{receipt.recipientEmail}</p>
              </div>
            </div>
          )}

          <button
            type="button"
            onClick={onClose}
            className="flex w-full items-center justify-center gap-2 rounded-2xl bg-slate-900 px-4 py-3 text-sm font-bold text-white hover:bg-slate-800 dark:bg-blue-600 dark:hover:bg-blue-700"
          >
            <Sparkles className="h-4 w-4" />
            {tr(language, 'ঠিক আছে', 'Done', 'ठीक है')}
          </button>
        </div>
      </div>
    </div>
  );
};

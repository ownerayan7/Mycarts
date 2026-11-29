import React, { useState, useEffect } from 'react';
import type { Language, Order, OrderStatus } from '../types';
import { tr } from '../i18n';
import {
  MCART_SUPPORT,
  formatDurationCompact,
  formatTelUrl,
  formatWhatsAppUrl,
  formatWindowLabel,
} from './PolicyGuideContent';
import {
  Check,
  Clock,
  Package,
  Truck,
  Home,
  XCircle,
  CalendarClock,
  Phone,
  MessageCircle,
  RotateCcw,
  Ban,
  AlertTriangle,
  IndianRupee,
  Mail,
  Headphones,
  CheckCircle2,
} from 'lucide-react';

export interface SupportEmployeeSummary {
  id: string;
  name: string;
  pinCode: string;
  areaName: string;
  profession: string;
  contactNumber: string;
}

interface FlipkartOrderTrackerProps {
  order: Order;
  language: Language;
  compact?: boolean;
  areaEmployees?: SupportEmployeeSummary[];
  onCancelOrder?: (orderId: string, reason: string) => Promise<void>;
  onReturnOrder?: (orderId: string, reason: string, note: string) => Promise<void>;
}

const STEPS: Array<{
  key: OrderStatus;
  bn: string;
  en: string;
  hi: string;
  icon: React.ComponentType<any>;
}> = [
  { key: 'Placed', bn: 'অর্ডার হয়েছে', en: 'Ordered', hi: 'ऑर्डर हुआ', icon: Clock },
  { key: 'Confirmed', bn: 'কনফার্মড', en: 'Confirmed', hi: 'कन्फर्म', icon: Check },
  { key: 'Packed', bn: 'প্যাকড / প্রস্তুত', en: 'Packed', hi: 'पैक किया', icon: Package },
  { key: 'Out for Delivery', bn: 'আসছে (Out for Delivery)', en: 'Out for Delivery', hi: 'डिलीवरी के लिए निकला', icon: Truck },
  { key: 'Delivered', bn: 'ডেলিভারি সম্পন্ন', en: 'Delivered', hi: 'डिलीवर हुआ', icon: Home },
];

function getStepIndex(status: OrderStatus): number {
  switch (status) {
    case 'Placed':
      return 0;
    case 'Confirmed':
      return 1;
    case 'Packed':
    case 'Shipped':
      return 2;
    case 'Out for Delivery':
      return 3;
    case 'Delivered':
      return 4;
    default:
      return -1;
  }
}

export const FlipkartOrderTracker: React.FC<FlipkartOrderTrackerProps> = ({
  order,
  language,
  compact = false,
  areaEmployees = [],
  onCancelOrder,
  onReturnOrder,
}) => {
  const [cancelOpen, setCancelOpen] = useState(false);
  const [cancelReason, setCancelReason] = useState(() =>
    tr(language, 'ভুল করে অর্ডার দিয়েছি', 'Ordered by mistake', 'गलती से ऑर्डर कर दिया')
  );
  const [cancelBusy, setCancelBusy] = useState(false);

  const [returnOpen, setReturnOpen] = useState(false);
  const [returnReason, setReturnReason] = useState(() =>
    tr(language, 'প্রোডাক্ট নষ্ট বা খারাপ এসেছে', 'Damaged or defective item', 'खराब या टूटा हुआ सामान मिला')
  );
  const [returnNote, setReturnNote] = useState('');
  const [returnBusy, setReturnBusy] = useState(false);
  const [helpExpanded, setHelpExpanded] = useState(false);
  const [actionError, setActionError] = useState('');

  useEffect(() => {
    setCancelReason(
      tr(language, 'ভুল করে অর্ডার দিয়েছি', 'Ordered by mistake', 'गलती से ऑर्डर कर दिया')
    );
    setReturnReason(
      tr(language, 'প্রোডাক্ট নষ্ট বা খারাপ এসেছে', 'Damaged or defective item', 'खराब या टूटा हुआ सामान मिला')
    );
  }, [language]);

  const isCancelled = order.orderStatus === 'Cancelled';
  const isDelivered = order.orderStatus === 'Delivered';
  const currentIdx = getStepIndex(order.orderStatus);
  const labelFor = (s: (typeof STEPS)[number]) => tr(language, s.bn, s.en, s.hi);

  const history =
    order.trackingHistory && order.trackingHistory.length > 0
      ? order.trackingHistory
      : [{ stage: order.orderStatus, label: order.orderStatus, time: order.createdAt }];

  const getStageTime = (stepKey: OrderStatus) => {
    const match = [...history]
      .reverse()
      .find((h) => h.stage === stepKey || (stepKey === 'Packed' && h.stage === 'Shipped'));
    return match
      ? new Date(match.time).toLocaleString([], {
          day: '2-digit',
          month: 'short',
          hour: '2-digit',
          minute: '2-digit',
        })
      : '';
  };

  const isChecking = order.paymentStatus === 'Checking';

  // Shop contact links
  const shopContactPhone = order.shopPhone || order.shopWhatsapp || '';
  const shopWhatsAppPhone = order.shopWhatsapp || order.shopPhone || '';
  const waPrefill = `Hello ${order.shopName}, regarding Order ${order.id} (₹${order.totalAmount}) on Mycarts.`;
  const shopWaUrl = formatWhatsAppUrl(shopWhatsAppPhone, waPrefill);
  const shopTelUrl = formatTelUrl(shopContactPhone);

  // Cancel eligibility
  const hasNonCancelableItem = order.items.some((i) => i.cancelable === false);
  const canCustomerCancel = !compact && !isCancelled && !isDelivered && Boolean(onCancelOrder);

  // Return eligibility & countdown
  const returnableItems = order.items.filter(
    (i) => i.returnable !== false && (i.returnWindowHours ?? 72) > 0
  );
  const hasReturnableItem = returnableItems.length > 0;
  const maxReturnHours = returnableItems.reduce(
    (max, i) => Math.max(max, Number(i.returnWindowHours ?? 72)),
    0
  );
  const nowMs = Date.now();
  const returnDeadlineMs = order.returnDeadlineAt
    ? new Date(order.returnDeadlineAt).getTime()
    : order.deliveredAt && maxReturnHours > 0
      ? new Date(order.deliveredAt).getTime() + maxReturnHours * 60 * 60 * 1000
      : 0;
  const returnRemainingMs = returnDeadlineMs > 0 ? returnDeadlineMs - nowMs : 0;
  const returnWindowExpired = hasReturnableItem && returnDeadlineMs > 0 && returnRemainingMs <= 0;

  // Refund status & 3-day deadline
  const refundDeadlineMs = order.refundDeadlineAt
    ? new Date(order.refundDeadlineAt).getTime()
    : 0;
  const refundRemainingMs = refundDeadlineMs > 0 ? refundDeadlineMs - nowMs : 0;
  const refundOverdue =
    order.refundStatus === 'overdue' ||
    (order.refundStatus === 'pending' && refundDeadlineMs > 0 && refundRemainingMs <= 0);
  const showRefundTracker =
    !compact && Boolean(order.refundStatus && order.refundStatus !== 'none');

  // Matching area employees for this order's PIN
  const targetPin = order.shopPinCode || order.customerPin;
  const pinMatchedEmployees = areaEmployees.filter((e) => e.pinCode === targetPin);
  const escalationEmployees =
    pinMatchedEmployees.length > 0 ? pinMatchedEmployees : areaEmployees.slice(0, 2);

  const supportMailSubject = `Refund / Order Help: ${order.id} (${order.shopName})`;
  const supportMailBody = [
    `Order ID: ${order.id}`,
    `Shop Name: ${order.shopName}`,
    `Shop Phone: ${shopContactPhone || 'N/A'}`,
    `Amount: Rs.${order.totalAmount}`,
    `Payment Mode: ${order.paymentMode} (${order.paymentStatus})`,
    `Payment UTR: ${order.paymentRef || 'N/A'}`,
    `Customer: ${order.customerName} (${order.customerMobile}, PIN ${order.customerPin})`,
    `Issue: `,
  ].join('\n');

  const handleConfirmCancel = async () => {
    if (!onCancelOrder) return;
    setActionError('');
    setCancelBusy(true);
    try {
      await onCancelOrder(order.id, cancelReason);
      setCancelOpen(false);
    } catch (err: any) {
      setActionError(
        err?.message ||
          tr(language, 'অর্ডার ক্যানসেল করা যায়নি', 'Could not cancel order', 'ऑर्डर कैंसल नहीं हो सका')
      );
    } finally {
      setCancelBusy(false);
    }
  };

  const handleConfirmReturn = async () => {
    if (!onReturnOrder) return;
    setActionError('');
    setReturnBusy(true);
    try {
      await onReturnOrder(order.id, returnReason, returnNote.trim());
      setReturnOpen(false);
      setReturnNote('');
    } catch (err: any) {
      setActionError(
        err?.message ||
          tr(
            language,
            'রিটার্ন রিকোয়েস্ট পাঠানো যায়নি',
            'Could not submit return request',
            'रिटर्न रिक्वेस्ट सबमिट नहीं हो सकी'
          )
      );
    } finally {
      setReturnBusy(false);
    }
  };

  const returnStatusLabel = (st?: string) => {
    switch (st) {
      case 'requested':
        return tr(language, 'রিটার্ন রিকোয়েস্ট পাঠানো হয়েছে', 'Return Requested', 'रिटर्न रिक्वेस्ट भेजी गई');
      case 'approved':
        return tr(language, 'দোকানদার রিটার্ন অনুমোদন করেছেন', 'Return Approved by Shop', 'दुकानदार ने रिटर्न मंजूर किया');
      case 'returned':
        return tr(language, 'প্রোডাক্ট রিটার্ন সম্পন্ন হয়েছে', 'Item Returned', 'सामान वापस हो गया');
      case 'rejected':
        return tr(language, 'দোকানদার রিটার্ন বাতিল করেছেন', 'Return Rejected', 'रिटर्न अस्वीकृत');
      default:
        return st || '';
    }
  };

  const orderStatusLabel = (st: OrderStatus): string => {
    const step = STEPS.find((s) => s.key === st);
    if (step) return labelFor(step);
    if (st === 'Shipped') return tr(language, 'পাঠানো হয়েছে (Dispatched)', 'Dispatched', 'भेजा गया (Dispatched)');
    if (st === 'Cancelled') return tr(language, 'বাতিল হয়েছে', 'Cancelled', 'कैंसल हुआ');
    return st;
  };

  return (
    <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/40 p-3.5 sm:p-4 space-y-3.5">
      {/* Top Delivery ETA & System Checking Banner */}
      <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-slate-200 dark:border-slate-700">
        <div className="flex items-start gap-2 min-w-0">
          <CalendarClock
            className={`w-4 h-4 shrink-0 mt-0.5 ${
              isCancelled
                ? 'text-red-600 dark:text-red-400'
                : isDelivered
                  ? 'text-emerald-700 dark:text-emerald-400'
                  : 'text-blue-700 dark:text-blue-400'
            }`}
          />
          <div className="min-w-0 space-y-0.5">
            {isChecking && (
              <p className="text-xs font-bold text-amber-900 dark:text-amber-200 bg-amber-100/90 dark:bg-amber-950/60 px-2 py-0.5 rounded border border-amber-300 dark:border-amber-700 inline-block">
                {tr(
                  language,
                  'System Checking by Shop Owner — যাচাই করে কনফার্ম করা হবে',
                  'System Checking by Shop Owner — Awaiting Verification',
                  'System Checking by Shop Owner — जांच के बाद कन्फर्म होगा'
                )}
              </p>
            )}
            <p className="text-xs font-bold text-slate-900 dark:text-slate-100 break-words">
              {isCancelled
                ? tr(
                    language,
                    `অর্ডার বাতিল করা হয়েছে (${order.cancelledBy === 'customer' ? 'কাস্টমার দ্বারা' : 'দোকানদার দ্বারা'})`,
                    `Order Cancelled (${order.cancelledBy === 'customer' ? 'by Customer' : 'by Shop Owner'})`,
                    `ऑर्डर कैंसल हो गया (${order.cancelledBy === 'customer' ? 'ग्राहक द्वारा' : 'दुकानदार द्वारा'})`
                  )
                : order.deliveryEta || order.deliveryDate
                  ? `${tr(language, 'সম্ভাব্য ডেলিভারি:', 'Expected Delivery:', 'संभावित डिलीवरी:')} ${
                      [order.deliveryEta, order.deliveryDate].filter(Boolean).join(' · ')
                    }`
                  : order.orderStatus === 'Placed'
                    ? isChecking
                      ? tr(
                          language,
                          'System Checking by Shop Owner — পেমেন্ট ও UTR যাচাইয়ের পর কনফার্ম হবে',
                          'System Checking by Shop Owner — Confirmation pending verification',
                          'System Checking by Shop Owner — पेमेंट व UTR जांच के बाद कन्फर्म होगा'
                        )
                      : tr(
                          language,
                          'Shop Owner অর্ডার কনফার্ম করলে ডেলিভারি সময় দেখাবে',
                          'Waiting for Shop Owner confirmation & delivery ETA',
                          'दुकानदार के कन्फर्म करने पर डिलीवरी समय दिखेगा'
                        )
                    : `${tr(language, 'বর্তমান অবস্থা:', 'Current Stage:', 'वर्तमान स्थिति:')} ${orderStatusLabel(order.orderStatus)}`}
            </p>
            {order.trackingNote && (
              <p className="text-[11px] text-slate-600 dark:text-slate-300 mt-0.5 break-words">
                {order.trackingNote}
              </p>
            )}
          </div>
        </div>

        <span
          className={`px-2 py-0.5 text-[11px] font-bold rounded-md shrink-0 ${
            isCancelled
              ? 'bg-red-100 dark:bg-red-950/60 text-red-700 dark:text-red-300'
              : isDelivered
                ? 'bg-emerald-100 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300'
                : isChecking
                  ? 'bg-blue-100 dark:bg-blue-950/60 text-blue-900 dark:text-blue-200 border border-blue-300 dark:border-blue-800'
                  : 'bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-200'
          }`}
        >
          {isChecking
            ? tr(language, 'দোকানদার যাচাই করছেন', 'SYSTEM CHECKING BY SHOP OWNER', 'दुकानदार जांच कर रहे हैं')
            : orderStatusLabel(order.orderStatus)}
        </span>
      </div>

      {isCancelled ? (
        <div className="flex flex-col gap-1 text-xs font-semibold text-red-700 dark:text-red-300 bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-800 rounded-lg px-3 py-2.5">
          <div className="flex items-center gap-2">
            <XCircle className="w-4 h-4 shrink-0" />
            <span>
              {order.cancelReason
                ? `${tr(language, 'বাতিলের কারণ:', 'Reason:', 'कैंसल का कारण:')} ${order.cancelReason}`
                : order.trackingNote ||
                  tr(
                    language,
                    'এই অর্ডারটি বাতিল করা হয়েছে।',
                    'This order has been cancelled.',
                    'यह ऑर्डर कैंसल कर दिया गया है।'
                  )}
            </span>
          </div>
          {order.cancelledAt && (
            <span className="text-[11px] font-mono text-red-600 dark:text-red-400 pl-6">
              {new Date(order.cancelledAt).toLocaleString()}
            </span>
          )}
        </div>
      ) : (
        <>
          {/* Desktop / Tablet Horizontal Flipkart Stepper */}
          <div className="hidden sm:grid grid-cols-5 gap-1 pt-1">
            {STEPS.map((step, idx) => {
              const Icon = step.icon;
              const completed = currentIdx >= idx;
              const isCurrent = currentIdx === idx;
              const lineCompleted = currentIdx > idx;
              const stepTime = getStageTime(step.key);
              return (
                <div key={step.key} className="relative flex flex-col items-center text-center px-1">
                  {idx < STEPS.length - 1 && (
                    <div
                      className={`absolute top-3.5 left-1/2 w-full h-1 ${
                        lineCompleted ? 'bg-emerald-600' : 'bg-slate-200 dark:bg-slate-700'
                      }`}
                    />
                  )}
                  <div
                    className={`relative z-10 w-7 h-7 rounded-lg flex items-center justify-center border transition-colors ${
                      completed
                        ? 'bg-emerald-600 border-emerald-600 text-white'
                        : 'bg-white dark:bg-slate-900 border-slate-300 dark:border-slate-700 text-slate-400 dark:text-slate-500'
                    } ${isCurrent && !isDelivered ? 'ring-4 ring-emerald-600/15' : ''}`}
                  >
                    <Icon className="w-3.5 h-3.5" />
                  </div>
                  <p
                    className={`mt-1.5 text-[11px] font-bold leading-tight ${
                      completed
                        ? 'text-slate-900 dark:text-slate-100'
                        : 'text-slate-400 dark:text-slate-500'
                    }`}
                  >
                    {labelFor(step)}
                  </p>
                  {stepTime && (
                    <p className="text-[10px] font-mono text-slate-500 dark:text-slate-400 mt-0.5">
                      {stepTime}
                    </p>
                  )}
                </div>
              );
            })}
          </div>

          {/* Mobile Vertical Flipkart Stepper */}
          <div className="sm:hidden space-y-0">
            {STEPS.map((step, idx) => {
              const Icon = step.icon;
              const completed = currentIdx >= idx;
              const lineCompleted = currentIdx > idx;
              const stepTime = getStageTime(step.key);
              return (
                <div key={step.key} className="flex items-stretch gap-3">
                  <div className="flex flex-col items-center">
                    <div
                      className={`w-6 h-6 rounded-md flex items-center justify-center border shrink-0 ${
                        completed
                          ? 'bg-emerald-600 border-emerald-600 text-white'
                          : 'bg-white dark:bg-slate-900 border-slate-300 dark:border-slate-700 text-slate-400 dark:text-slate-500'
                      }`}
                    >
                      <Icon className="w-3.5 h-3.5" />
                    </div>
                    {idx < STEPS.length - 1 && (
                      <div
                        className={`w-0.5 flex-1 min-h-[16px] ${
                          lineCompleted ? 'bg-emerald-600' : 'bg-slate-200 dark:bg-slate-700'
                        }`}
                      />
                    )}
                  </div>
                  <div className="pb-2.5 min-w-0 flex-1">
                    <p
                      className={`text-xs font-bold leading-5 ${
                        completed
                          ? 'text-slate-900 dark:text-slate-100'
                          : 'text-slate-400 dark:text-slate-500'
                      }`}
                    >
                      {labelFor(step)}
                    </p>
                    {stepTime && (
                      <p className="text-[10px] font-mono text-slate-500 dark:text-slate-400">
                        {stepTime}
                      </p>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </>
      )}

      {/* Action Error Feedback */}
      {actionError && (
        <div className="px-3 py-2 rounded-lg bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-800 text-xs font-semibold text-red-700 dark:text-red-300">
          {actionError}
        </div>
      )}

      {/* Direct Shop Owner Contact (Call & Direct WhatsApp) inside Track Order */}
      {!compact && (shopTelUrl || shopWaUrl) && (
        <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
          <div className="min-w-0">
            <p className="text-xs font-bold text-slate-900 dark:text-slate-100">
              {tr(
                language,
                `দোকানদারের সাথে সরাসরি যোগাযোগ (${order.shopName})`,
                `Contact Shop Owner (${order.shopName})`,
                `दुकानदार से सीधा संपर्क (${order.shopName})`
              )}
            </p>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              {tr(
                language,
                'অর্ডার, রিটার্ন বা রিফান্ডের জন্য সরাসরি কল অথবা WhatsApp মেসেজ করুন',
                'Call or WhatsApp the Shop Owner directly for delivery, return, or refund',
                'ऑर्डर, रिटर्न या रिफंड के लिए दुकानदार को सीधे कॉल या WhatsApp करें'
              )}
            </p>
            {order.shopRefundPolicyNote && (
              <p className="text-[11px] font-medium text-teal-800 dark:text-teal-300 mt-1">
                {tr(language, 'দোকানের রিফান্ড নোট:', 'Shop Policy:', 'दुकान की पॉलिसी:')}{' '}
                {order.shopRefundPolicyNote}
              </p>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {shopTelUrl && (
              <a
                href={shopTelUrl}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold text-slate-900 dark:text-slate-100 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 border border-slate-300 dark:border-slate-600 rounded-lg whitespace-nowrap"
              >
                <Phone className="w-3.5 h-3.5 text-slate-700 dark:text-slate-300 shrink-0" />
                <span>{tr(language, 'কল করুন', 'Call Shop', 'दुकान पर कॉल')}</span>
              </a>
            )}
            {shopWaUrl && (
              <a
                href={shopWaUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg whitespace-nowrap"
              >
                <MessageCircle className="w-3.5 h-3.5 shrink-0" />
                <span>{tr(language, 'WhatsApp মেসেজ', 'WhatsApp Shop', 'WhatsApp मैसेज')}</span>
              </a>
            )}
          </div>
        </div>
      )}

      {/* Pre-Delivery Customer Cancel Section */}
      {canCustomerCancel && (
        <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 p-3 space-y-2.5">
          {hasNonCancelableItem ? (
            <div className="flex items-start gap-2 text-xs text-slate-600 dark:text-slate-300">
              <Ban className="w-4 h-4 text-slate-400 shrink-0 mt-0.5" />
              <span>
                {tr(
                  language,
                  'এই অর্ডারের কিছু পণ্যে অনলাইন ক্যানসেল অনুমোদিত নয়। প্রয়োজনে দোকানদারকে সরাসরি কল বা WhatsApp করুন।',
                  'Cancellation is restricted for one or more items in this order. Please call or WhatsApp the Shop Owner.',
                  'इस ऑर्डर के कुछ सामान पर ऑनलाइन कैंसल की अनुमति नहीं है। कृपया दुकानदार को कॉल या WhatsApp करें।'
                )}
              </span>
            </div>
          ) : !cancelOpen ? (
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs text-slate-600 dark:text-slate-300">
                {tr(
                  language,
                  'অর্ডারটি নিতে না চাইলে ডেলিভারির আগে এখান থেকেই ক্যানসেল করতে পারেন।',
                  'Need to cancel? You can cancel this order before delivery.',
                  'डिलीवरी से पहले आप यहाँ से ऑर्डर कैंसल कर सकते हैं।'
                )}
              </p>
              <button
                type="button"
                onClick={() => setCancelOpen(true)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold text-red-700 dark:text-red-300 bg-red-50 dark:bg-red-950/50 hover:bg-red-100 dark:hover:bg-red-900/60 border border-red-200 dark:border-red-800 rounded-lg whitespace-nowrap shrink-0"
              >
                <XCircle className="w-3.5 h-3.5" />
                <span>{tr(language, 'অর্ডার ক্যানসেল করুন', 'Cancel Order', 'ऑर्डर कैंसल करें')}</span>
              </button>
            </div>
          ) : (
            <div className="space-y-2.5">
              <p className="text-xs font-bold text-red-800 dark:text-red-300">
                {tr(language, 'অর্ডার ক্যানসেলের কারণ বেছে নিন:', 'Select cancellation reason:', 'ऑर्डर कैंसल करने का कारण चुनें:')}
              </p>
              <select
                value={cancelReason}
                onChange={(e) => setCancelReason(e.target.value)}
                className="w-full px-3 py-2 text-xs border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
              >
                <option value={tr(language, 'ভুল করে অর্ডার দিয়েছি', 'Ordered by mistake', 'गलती से ऑर्डर कर दिया')}>
                  {tr(language, 'ভুল করে অর্ডার দিয়েছি', 'Ordered by mistake', 'गलती से ऑर्डर कर दिया')}
                </option>
                <option value={tr(language, 'ডেলিভারিতে বেশি দেরি হচ্ছে', 'Delivery taking too long', 'डिलीवरी में बहुत देरी हो रही है')}>
                  {tr(language, 'ডেলিভারিতে বেশি দেরি হচ্ছে', 'Delivery taking too long', 'डिलीवरी में बहुत देरी हो रही है')}
                </option>
                <option value={tr(language, 'অন্য পণ্য কিনতে চাই', 'Want to order something else', 'कोई और सामान खरीदना है')}>
                  {tr(language, 'অন্য পণ্য কিনতে চাই', 'Want to order something else', 'कोई और सामान खरीदना है')}
                </option>
                <option value={tr(language, 'অন্য কারণ', 'Other reason', 'अन्य कारण')}>
                  {tr(language, 'অন্য কারণ', 'Other reason', 'अन्य कारण')}
                </option>
              </select>
              {order.paymentMode === 'UPI' &&
                (order.paymentStatus === 'Paid' || order.paymentStatus === 'Checking') && (
                  <p className="text-[11px] font-semibold text-amber-900 dark:text-amber-200 bg-amber-50 dark:bg-amber-950/50 border border-amber-200 dark:border-amber-800 rounded-lg px-2.5 py-1.5">
                    {tr(
                      language,
                      'আপনি UPI পেমেন্ট করেছেন — ক্যানসেল করার সময় থেকে ৩ দিনের (৭২ ঘণ্টা) মধ্যে দোকানদার টাকা ফেরত দেবেন।',
                      'UPI Paid — After cancelling, the Shop Owner must refund your money within 3 days (72h).',
                      'आपने UPI से भुगतान किया है — कैंसल के 3 दिनों (72 घंटे) के भीतर दुकानदार पैसे वापस करेंगे।'
                    )}
                  </p>
                )}
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={cancelBusy}
                  onClick={handleConfirmCancel}
                  className="px-3.5 py-1.5 text-xs font-bold text-white bg-red-600 hover:bg-red-700 disabled:opacity-50 rounded-lg whitespace-nowrap"
                >
                  {cancelBusy
                    ? '...'
                    : tr(language, 'হ্যাঁ, অর্ডার ক্যানসেল করুন', 'Confirm Cancel', 'हाँ, ऑर्डर कैंसल करें')}
                </button>
                <button
                  type="button"
                  onClick={() => setCancelOpen(false)}
                  className="px-3 py-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-lg"
                >
                  {tr(language, 'থাক, ক্যানসেল নয়', 'Keep Order', 'ऑर्डर बनाए रखें')}
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Post-Delivery Flipkart-Style Time-Windowed Return Section */}
      {!compact && isDelivered && (
        <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 p-3 space-y-2.5">
          {!hasReturnableItem ? (
            <div className="flex items-start gap-2 text-xs text-slate-600 dark:text-slate-300">
              <Ban className="w-4 h-4 text-slate-400 shrink-0 mt-0.5" />
              <span>
                {tr(
                  language,
                  'এই অর্ডারের পণ্যগুলো দোকানদার দ্বারা Non-Returnable হিসেবে নির্ধারিত — রিটার্ন প্রযোজ্য নয়।',
                  'Items in this order were marked Non-Returnable by the Shop Owner.',
                  'इस ऑर्डर के सामान दुकानदार द्वारा Non-Returnable तय किए गए हैं — रिटर्न लागू नहीं है।'
                )}
              </span>
            </div>
          ) : order.returnStatus && order.returnStatus !== 'none' ? (
            <div className="space-y-1.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-900 dark:text-slate-100">
                  <RotateCcw className="w-3.5 h-3.5 text-teal-700 dark:text-teal-400" />
                  {returnStatusLabel(order.returnStatus)}
                </span>
                <span
                  className={`px-2 py-0.5 rounded text-[11px] font-bold uppercase ${
                    order.returnStatus === 'returned' || order.returnStatus === 'approved'
                      ? 'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-800 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800'
                      : order.returnStatus === 'rejected'
                        ? 'bg-red-50 dark:bg-red-950/50 text-red-700 dark:text-red-300 border border-red-200 dark:border-red-800'
                        : 'bg-amber-50 dark:bg-amber-950/50 text-amber-800 dark:text-amber-300 border border-amber-200 dark:border-amber-800'
                  }`}
                >
                  {returnStatusLabel(order.returnStatus)}
                </span>
              </div>
              {order.returnReason && (
                <p className="text-xs text-slate-700 dark:text-slate-300">
                  <strong>{tr(language, 'কারণ:', 'Reason:', 'कारण:')}</strong> {order.returnReason}
                </p>
              )}
              {order.returnNote && (
                <p className="text-[11px] text-slate-600 dark:text-slate-400">
                  <strong>{tr(language, 'নোট:', 'Note:', 'नोट:')}</strong> {order.returnNote}
                </p>
              )}
            </div>
          ) : returnWindowExpired ? (
            <div className="flex items-start gap-2 text-xs text-slate-600 dark:text-slate-300">
              <Clock className="w-4 h-4 text-slate-400 shrink-0 mt-0.5" />
              <div>
                <p className="font-bold text-slate-800 dark:text-slate-100">
                  {tr(language, 'রিটার্নের সময়সীমা শেষ (Return Window Expired)', 'Return Window Expired', 'रिटर्न की समय सीमा समाप्त')}
                </p>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  {tr(
                    language,
                    `এই প্রোডাক্টের ${formatWindowLabel(maxReturnHours, language)} সময়সীমা (${new Date(returnDeadlineMs).toLocaleString()}) পেরিয়ে গেছে, তাই এখন আর রিটার্ন করা যাবে না।`,
                    `The ${formatWindowLabel(maxReturnHours, 'en')} window ended on ${new Date(returnDeadlineMs).toLocaleString()}.`,
                    `इस प्रोडक्ट की ${formatWindowLabel(maxReturnHours, 'hi')} समय सीमा (${new Date(returnDeadlineMs).toLocaleString()}) समाप्त हो गई है।`
                  )}
                </p>
              </div>
            </div>
          ) : (
            <div className="space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="min-w-0">
                  <p className="text-xs font-bold text-slate-900 dark:text-slate-100 flex items-center gap-1.5">
                    <RotateCcw className="w-3.5 h-3.5 text-teal-700 dark:text-teal-400 shrink-0" />
                    <span>
                      {formatWindowLabel(maxReturnHours, language)} ·{' '}
                      <span className="text-teal-700 dark:text-teal-400 font-mono">
                        {formatDurationCompact(returnRemainingMs, language)}
                      </span>
                    </span>
                  </p>
                  {returnDeadlineMs > 0 && (
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      {tr(language, 'রিটার্নের শেষ সময়:', 'Valid until:', 'अंतिम समय:')}{' '}
                      {new Date(returnDeadlineMs).toLocaleString()}
                    </p>
                  )}
                </div>
                {onReturnOrder && !returnOpen && (
                  <button
                    type="button"
                    onClick={() => setReturnOpen(true)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold text-teal-800 dark:text-teal-200 bg-teal-50 dark:bg-teal-950/50 hover:bg-teal-100 dark:hover:bg-teal-900/60 border border-teal-200 dark:border-teal-800 rounded-lg whitespace-nowrap shrink-0"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>{tr(language, 'অর্ডার রিটার্ন করুন', 'Return Order', 'ऑर्डर रिटर्न करें')}</span>
                  </button>
                )}
              </div>

              {returnOpen && onReturnOrder && (
                <div className="pt-2 border-t border-slate-100 dark:border-slate-800 space-y-2.5">
                  <select
                    value={returnReason}
                    onChange={(e) => setReturnReason(e.target.value)}
                    className="w-full px-3 py-2 text-xs border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                  >
                    <option value={tr(language, 'প্রোডাক্ট নষ্ট বা খারাপ এসেছে', 'Damaged or defective item', 'खराब या टूटा हुआ सामान मिला')}>
                      {tr(language, 'প্রোডাক্ট নষ্ট বা খারাপ এসেছে', 'Damaged or defective item', 'खराब या टूटा हुआ सामान मिला')}
                    </option>
                    <option value={tr(language, 'ভুল প্রোডাক্ট ডেলিভারি হয়েছে', 'Wrong item delivered', 'गलत सामान डिलीवर हुआ')}>
                      {tr(language, 'ভুল প্রোডাক্ট ডেলিভারি হয়েছে', 'Wrong item delivered', 'गलत सामान डिलीवर हुआ')}
                    </option>
                    <option value={tr(language, 'মান বা পরিমাণ ঠিক নেই', 'Quality or quantity mismatch', 'गुणवत्ता या मात्रा सही नहीं है')}>
                      {tr(language, 'মান বা পরিমাণ ঠিক নেই', 'Quality or quantity mismatch', 'गुणवत्ता या मात्रा सही नहीं है')}
                    </option>
                    <option value={tr(language, 'মেয়াদ উত্তীর্ণ পণ্য', 'Expired item', 'एक्सपायर हुआ सामान')}>
                      {tr(language, 'মেয়াদ উত্তীর্ণ পণ্য', 'Expired item', 'एक्सपायर हुआ सामान')}
                    </option>
                  </select>
                  <input
                    type="text"
                    value={returnNote}
                    onChange={(e) => setReturnNote(e.target.value)}
                    placeholder={tr(
                      language,
                      'সমস্যার সংক্ষিপ্ত বিবরণ (ঐচ্ছিক)',
                      'Optional details for the Shop Owner',
                      'दुकानदार के लिए संक्षिप्त विवरण (वैकल्पिक)'
                    )}
                    className="w-full px-3 py-2 text-xs border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                  />
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      disabled={returnBusy}
                      onClick={handleConfirmReturn}
                      className="px-3.5 py-1.5 text-xs font-bold text-white bg-teal-600 hover:bg-teal-700 disabled:opacity-50 rounded-lg whitespace-nowrap"
                    >
                      {returnBusy
                        ? '...'
                        : tr(language, 'রিটার্ন রিকোয়েস্ট পাঠান', 'Submit Return Request', 'रिटर्न रिक्वेस्ट भेजें')}
                    </button>
                    <button
                      type="button"
                      onClick={() => setReturnOpen(false)}
                      className="px-3 py-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-lg"
                    >
                      {tr(language, 'বন্ধ করুন', 'Cancel', 'बंद करें')}
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* 3-Day UPI Refund Policy Tracker & Area Customer Care Escalation */}
      {showRefundTracker && (
        <div
          className={`rounded-xl border p-3.5 space-y-2.5 ${
            order.refundStatus === 'refunded'
              ? 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-800'
              : refundOverdue
                ? 'bg-red-50 dark:bg-red-950/40 border-red-300 dark:border-red-800'
                : 'bg-amber-50 dark:bg-amber-950/40 border-amber-200 dark:border-amber-800'
          }`}
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs font-extrabold">
              {order.refundStatus === 'refunded' ? (
                <CheckCircle2 className="w-4 h-4 text-emerald-700 dark:text-emerald-400 shrink-0" />
              ) : refundOverdue ? (
                <AlertTriangle className="w-4 h-4 text-red-700 dark:text-red-400 shrink-0" />
              ) : (
                <IndianRupee className="w-4 h-4 text-amber-800 dark:text-amber-300 shrink-0" />
              )}
              <span
                className={
                  order.refundStatus === 'refunded'
                    ? 'text-emerald-900 dark:text-emerald-200'
                    : refundOverdue
                      ? 'text-red-900 dark:text-red-200'
                      : 'text-amber-950 dark:text-amber-200'
                }
              >
                {order.refundStatus === 'refunded'
                  ? tr(
                      language,
                      `রিফান্ড সম্পন্ন হয়েছে: ₹${order.refundAmount || order.totalAmount}`,
                      `UPI Refund Completed: ₹${order.refundAmount || order.totalAmount}`,
                      `UPI रिफंड पूरा हुआ: ₹${order.refundAmount || order.totalAmount}`
                    )
                  : refundOverdue
                    ? tr(
                        language,
                        '৩ দিন পার হয়ে গেছে — এখনো রিফান্ড মেলেনি! কাস্টমার কেয়ারে জানান',
                        '3 Days Refund Window Exceeded — Escalate to Customer Care',
                        '3 दिन बीत चुके हैं — अभी तक रिफंड नहीं मिला! कस्टमर केयर को बताएं'
                      )
                    : tr(
                        language,
                        `৩ দিনের মধ্যে রিফান্ড গ্যারান্টি (₹${order.refundAmount || order.totalAmount})`,
                        `3-Day UPI Refund In Progress (₹${order.refundAmount || order.totalAmount})`,
                        `3 दिन रिफंड गारंटी (₹${order.refundAmount || order.totalAmount})`
                      )}
              </span>
            </div>

            {order.refundStatus !== 'refunded' && refundDeadlineMs > 0 && (
              <span
                className={`text-[11px] font-mono font-bold px-2 py-0.5 rounded ${
                  refundOverdue
                    ? 'bg-red-100 dark:bg-red-900/60 text-red-800 dark:text-red-200'
                    : 'bg-white dark:bg-slate-900 text-amber-900 dark:text-amber-200 border border-amber-300 dark:border-amber-700'
                }`}
              >
                {refundOverdue
                  ? tr(language, 'সময় পেরিয়েছে (৩+ দিন)', 'OVERDUE', 'समय सीमा समाप्त')
                  : formatDurationCompact(refundRemainingMs, language)}
              </span>
            )}
          </div>

          {order.refundStatus === 'refunded' ? (
            <div className="text-xs text-emerald-800 dark:text-emerald-300 space-y-0.5">
              {order.refundRef && (
                <p className="font-mono">
                  <strong>{tr(language, 'রিফান্ড UTR / রেফ:', 'Refund UTR / Ref:', 'रिफंड UTR / रेफ:')}</strong> {order.refundRef}
                </p>
              )}
              {order.refundCompletedAt && (
                <p className="text-[11px] text-emerald-700 dark:text-emerald-400">
                  {new Date(order.refundCompletedAt).toLocaleString()}
                </p>
              )}
            </div>
          ) : (
            <p className="text-[11px] text-slate-700 dark:text-slate-300 leading-relaxed">
              {refundOverdue
                ? tr(
                    language,
                    'ক্যানসেল/রিটার্নের ৩ দিন (৭২ ঘণ্টা) পেরিয়ে গেছে। দোকানদার এখনো টাকা ফেরত না দিলে নিচের এলাকার Customer Care, 8001507648 বা ownerayan7@gmail.com-এ যোগাযোগ করুন।',
                    'More than 3 days (72 hours) have passed since cancellation/return. Contact your Area Customer Care, call 8001507648, or email ownerayan7@gmail.com immediately.',
                    'कैंसल/रिटर्न के 3 दिन (72 घंटे) बीत गए हैं। यदि दुकानदार ने पैसे नहीं लौटाए हैं, तो तुरंत नीचे दिए एरिया Customer Care, 8001507648 या ownerayan7@gmail.com पर संपर्क करें।'
                  )
                : tr(
                    language,
                    `দোকানদারের ৩ দিনের মধ্যে (${refundDeadlineMs ? new Date(refundDeadlineMs).toLocaleString() : '৭২ ঘণ্টা'}) UPI টাকা ফেরত দেওয়ার কথা। দ্রুত রিফান্ডের জন্য ওপরের Call / WhatsApp বাটনে দোকানদারের সাথে কথা বলুন। ৩ দিনে না পেলে নিচে কাস্টমার কেয়ারে অভিযোগ করুন।`,
                    `Shop Owner must refund within 3 days (${refundDeadlineMs ? new Date(refundDeadlineMs).toLocaleString() : '72h'}). Use Call/WhatsApp above to reach the shop, or escalate below if delayed past 3 days.`,
                    `दुकानदार को 3 दिनों (${refundDeadlineMs ? new Date(refundDeadlineMs).toLocaleString() : '72 घंटे'}) में UPI रिफंड करना है। जल्दी रिफंड के लिए ऊपर दिए Call/WhatsApp से संपर्क करें, या 3 दिन बाद नीचे कस्टमर केयर में शिकायत करें।`
                  )}
            </p>
          )}

          {/* Area Customer Care + Official Support Escalation Block */}
          {order.refundStatus !== 'refunded' && (
            <div className="pt-2 border-t border-slate-200/70 dark:border-slate-700 space-y-2">
              <p className="text-[11px] font-bold text-slate-900 dark:text-slate-100 flex items-center gap-1.5">
                <Headphones className="w-3.5 h-3.5 text-teal-700 dark:text-teal-400 shrink-0" />
                <span>
                  {tr(
                    language,
                    `এলাকার Customer Care ও অফিসিয়াল সাপোর্ট (PIN ${targetPin})`,
                    `Area Customer Care & Official Support (PIN ${targetPin})`,
                    `एरिया Customer Care और आधिकारिक सपोर्ट (PIN ${targetPin})`
                  )}
                </span>
              </p>

              {escalationEmployees.length > 0 && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {escalationEmployees.map((emp) => (
                    <div
                      key={emp.id}
                      className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg p-2 flex items-center justify-between gap-2"
                    >
                      <div className="min-w-0">
                        <p className="text-xs font-bold text-slate-900 dark:text-slate-100 truncate">
                          {emp.name}
                        </p>
                        <p className="text-[10px] text-slate-500 dark:text-slate-400 truncate">
                          {emp.profession} · PIN {emp.pinCode}
                        </p>
                      </div>
                      <a
                        href={formatTelUrl(emp.contactNumber)}
                        className="px-2.5 py-1 text-[11px] font-mono font-bold text-white bg-teal-600 hover:bg-teal-700 rounded-md shrink-0 whitespace-nowrap inline-flex items-center gap-1"
                      >
                        <Phone className="w-3 h-3" />
                        {emp.contactNumber}
                      </a>
                    </div>
                  ))}
                </div>
              )}

              <div className="flex flex-wrap items-center gap-2">
                <a
                  href={formatTelUrl(MCART_SUPPORT.phone)}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-bold text-white bg-slate-900 dark:bg-blue-600 hover:bg-slate-800 dark:hover:bg-blue-700 rounded-lg whitespace-nowrap"
                >
                  <Phone className="w-3 h-3" />
                  {tr(language, 'হেল্পলাইন কল:', 'Call Care:', 'हेल्पलाइन कॉल:')} {MCART_SUPPORT.phone}
                </a>
                <a
                  href={formatWhatsAppUrl(
                    MCART_SUPPORT.phone,
                    `Hello Mycarts Customer Care, my UPI refund for Order ${order.id} (Shop: ${order.shopName}, ₹${order.totalAmount}) is pending/overdue.`
                  )}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-bold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg whitespace-nowrap"
                >
                  <MessageCircle className="w-3 h-3" />
                  {tr(language, 'WhatsApp সাপোর্ট', 'WhatsApp Care', 'WhatsApp सपोर्ट')}
                </a>
                <a
                  href={`mailto:${MCART_SUPPORT.email}?subject=${encodeURIComponent(supportMailSubject)}&body=${encodeURIComponent(supportMailBody)}`}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-bold text-slate-900 dark:text-slate-100 bg-white dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg whitespace-nowrap"
                >
                  <Mail className="w-3 h-3" />
                  {MCART_SUPPORT.email}
                </a>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Tracking History Log */}
      {!compact && history.length > 0 && (
        <div className="pt-2.5 border-t border-slate-200 dark:border-slate-700 space-y-1.5">
          <p className="text-[11px] font-bold text-slate-700 dark:text-slate-300 uppercase tracking-wide">
            {tr(language, 'ট্র্যাকিং আপডেট', 'Tracking Updates', 'ट्रैकिंग अपडेट्स')}
          </p>
          <div className="space-y-1">
            {[...history].reverse().slice(0, 6).map((ev, i) => (
              <div
                key={`${ev.time}-${i}`}
                className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5 text-[11px]"
              >
                <span className="font-semibold text-slate-800 dark:text-slate-200 break-words">
                  {ev.label}
                  {ev.note ? (
                    <span className="font-normal text-slate-600 dark:text-slate-400">
                      {' '}
                      — {ev.note}
                    </span>
                  ) : null}
                </span>
                <span className="font-mono text-slate-400 dark:text-slate-500 shrink-0">
                  {new Date(ev.time).toLocaleString([], {
                    day: '2-digit',
                    month: 'short',
                    hour: '2-digit',
                    minute: '2-digit',
                  })}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Quiet Help Footer inside Track Order (when refund tracker isn't already visible) */}
      {!compact && !showRefundTracker && (
        <div className="pt-2 border-t border-slate-200 dark:border-slate-700 text-[11px]">
          <button
            type="button"
            onClick={() => setHelpExpanded((v) => !v)}
            className="inline-flex items-center gap-1.5 font-semibold text-slate-600 dark:text-slate-300 hover:text-teal-700 dark:hover:text-teal-400"
          >
            <Headphones className="w-3.5 h-3.5" />
            <span>
              {tr(
                language,
                'অর্ডার বা পেমেন্ট সহায়তা দরকার? এলাকার Customer Care / সাপোর্ট দেখুন',
                'Need help with this order? View Area Customer Care & Official Support',
                'ऑर्डर या पेमेंट सहायता चाहिए? एरिया Customer Care और सपोर्ट देखें'
              )}
            </span>
          </button>
          {helpExpanded && (
            <div className="mt-2 p-2.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 space-y-2">
              {escalationEmployees.length > 0 && (
                <div className="flex flex-wrap gap-2">
                  {escalationEmployees.map((emp) => (
                    <a
                      key={emp.id}
                      href={formatTelUrl(emp.contactNumber)}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-teal-50 dark:bg-teal-950/60 border border-teal-200 dark:border-teal-800 text-teal-900 dark:text-teal-200 font-semibold"
                    >
                      <Phone className="w-3 h-3" />
                      {emp.name} ({emp.pinCode}): {emp.contactNumber}
                    </a>
                  ))}
                </div>
              )}
              <div className="flex flex-wrap items-center gap-2">
                <a
                  href={formatTelUrl(MCART_SUPPORT.phone)}
                  className="inline-flex items-center gap-1 font-bold text-slate-800 dark:text-slate-200 hover:underline"
                >
                  <Phone className="w-3 h-3" /> {MCART_SUPPORT.phone}
                </a>
                <span className="text-slate-300 dark:text-slate-600">·</span>
                <a
                  href={`mailto:${MCART_SUPPORT.email}?subject=${encodeURIComponent(supportMailSubject)}&body=${encodeURIComponent(supportMailBody)}`}
                  className="inline-flex items-center gap-1 font-bold text-slate-800 dark:text-slate-200 hover:underline"
                >
                  <Mail className="w-3 h-3" /> {MCART_SUPPORT.email}
                </a>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
};

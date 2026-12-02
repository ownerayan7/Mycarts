import React, { useState, useEffect, useRef } from 'react';
import QRCode from 'qrcode';
import type { Language } from '../types';
import { tr } from '../i18n';
import { isValidUpiUtrFormat, validateUpiUtr } from '../utils/utrValidator';
import { extractPaymentDetailsFromImage } from '../services/firestoreDb';
import {
  Smartphone,
  QrCode,
  Copy,
  Check,
  ShieldCheck,
  Clock,
  ArrowRight,
  ExternalLink,
  Info,
  Banknote,
  Sparkles,
  CheckCircle2,
  AlertCircle,
  HelpCircle,
  Image as ImageIcon,
  Upload,
  Loader2,
  RefreshCw,
} from 'lucide-react';

export interface FlipkartPaymentGatewayProps {
  upiId: string;
  payeeName: string;
  amount: number;
  note?: string;
  qrImageUrl?: string;
  phonePeNumber?: string;
  merchantCode?: string;
  orderRef?: string;
  merchantVerified?: boolean;
  merchantDocumentType?: string;
  merchantDocumentNumber?: string;
  codEnabled?: boolean;
  paymentMode?: 'UPI' | 'COD';
  onPaymentModeChange?: (mode: 'UPI' | 'COD') => void;
  upiRef: string;
  onUpiRefChange: (val: string) => void;
  onSubmit: (status: 'Checking' | 'Pending') => void;
  submitting?: boolean;
  errorMessage?: string;
  language?: Language;
  title?: string;
  subtitle?: string;
  showCodOption?: boolean;
  allowPayLater?: boolean;
  submitLabel?: string;
}

export const FlipkartPaymentGateway: React.FC<FlipkartPaymentGatewayProps> = ({
  upiId,
  payeeName,
  amount,
  note = 'Payment',
  qrImageUrl,
  phonePeNumber,
  merchantCode,
  orderRef,
  merchantVerified = true,
  merchantDocumentType,
  merchantDocumentNumber,
  codEnabled = false,
  paymentMode = 'UPI',
  onPaymentModeChange,
  upiRef,
  onUpiRefChange,
  onSubmit,
  submitting = false,
  errorMessage = '',
  language = 'bn',
  title,
  subtitle,
  showCodOption = true,
  allowPayLater = true,
  submitLabel,
}) => {
  const [copiedUpi, setCopiedUpi] = useState(false);
  const [copiedAmount, setCopiedAmount] = useState(false);
  const [activeTab, setActiveTab] = useState<'phonepe' | 'gpay' | 'paytm' | 'qr'>('phonepe');
  const [qrCodeDataUrl, setQrCodeDataUrl] = useState<string>('');
  const [useUploadedQr, setUseUploadedQr] = useState(false);
  const [secondsRemaining, setSecondsRemaining] = useState(600); // 10 min countdown
  const [showUtrHelp, setShowUtrHelp] = useState(false);
  const [launchNotice, setLaunchNotice] = useState<string>('');
  const [localUtrError, setLocalUtrError] = useState<string>('');
  const [extractingUtr, setExtractingUtr] = useState(false);
  const [ocrFeedback, setOcrFeedback] = useState<{ type: 'success' | 'warning' | 'error'; msg: string } | null>(null);
  const [extractedSummary, setExtractedSummary] = useState<{
    utr: string;
    amount: number;
    paymentApp: string;
    date: string;
    time: string;
    status: string;
    payee: string;
    payer: string;
    orderId: string;
  } | null>(null);
  const [lastScannedFile, setLastScannedFile] = useState<File | null>(null);
  const screenshotInputRef = useRef<HTMLInputElement>(null);

  const runGatewayOcr = async (file: File) => {
    setExtractingUtr(true);
    setOcrFeedback(null);
    setLocalUtrError('');
    try {
      const details = await extractPaymentDetailsFromImage(file);
      setExtractedSummary({
        utr: details.utr,
        amount: details.amount,
        paymentApp: details.paymentApp,
        date: details.date,
        time: details.time,
        status: details.status,
        payee: details.payee,
        payer: details.payer,
        orderId: details.orderId,
      });

      if (details.utr) {
        onUpiRefChange(details.utr);
        const extraParts = [
          details.amount > 0 ? `₹${details.amount}` : '',
          details.paymentApp || '',
          details.payer || '',
          details.payee || '',
          details.status || '',
          details.date || '',
          details.time || '',
        ].filter(Boolean);
        setOcrFeedback({
          type: 'success',
          msg: `✓ ${tr(language, 'রসিদ থেকে Transaction ID / UTR ও পেমেন্ট তথ্য বসে গেছে:', 'Transaction ID / UTR & receipt details auto-filled:', 'रसीद से Transaction ID / UTR व विवरण ऑटो-भर गया:')} ${details.utr}${extraParts.length ? ` (${extraParts.join(' · ')})` : ''}`,
        });
      } else {
        const anyInfo = details.amount > 0 || details.payee || details.payer || details.date || details.paymentApp;
        setOcrFeedback({
          type: 'warning',
          msg: anyInfo
            ? tr(
                language,
                'পেমেন্টের কিছু তথ্য পাওয়া গেছে, তবে স্পষ্ট Transaction ID / UTR নম্বরটি নিচের ঘরে লিখে দিন।',
                'Some receipt details were detected, please verify or type the Transaction ID / UTR below.',
                'कुछ विवरण मिला है, कृपया नीचे Transaction ID / UTR दर्ज करें।'
              )
            : tr(
                language,
                'স্ক্রিনশটে স্পষ্ট Transaction ID / UTR পাওয়া যায়নি। অনুগ্রহ করে নিচের ঘরে লিখে দিন।',
                'Could not detect a clear Transaction ID / UTR in screenshot. Please enter it below.',
                'स्क्रीनशॉट में स्पष्ट Transaction ID / UTR नहीं मिला। कृपया नीचे टाइप करें।'
              ),
        });
      }
    } catch (err: any) {
      setOcrFeedback({
        type: 'error',
        msg:
          err?.message ||
          tr(
            language,
            'রসিদ স্ক্যান করতে সমস্যা হয়েছে। আবার চেষ্টা করুন বা নিচে UTR লিখুন।',
            'Could not read receipt image right now. Please retry or enter UTR manually below.',
            'स्क्रीनशॉट पढ़ने में त्रुटि। कृपया पुनः प्रयास करें या नीचे UTR दर्ज करें।'
          ),
      });
    } finally {
      setExtractingUtr(false);
    }
  };

  const handleScreenshotUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (screenshotInputRef.current) screenshotInputRef.current.value = '';
    if (!file) return;
    setLastScannedFile(file);
    await runGatewayOcr(file);
  };

  // Normalize UPI ID (if missing or empty, use phonepe number format or fallback)
  const sanitizedPhone = (phonePeNumber || '').replace(/\D/g, '').slice(-10);
  const cleanUpi = upiId.trim() || (sanitizedPhone.length === 10 ? `${sanitizedPhone}@ybl` : '');
  const cleanName = payeeName.trim() || 'Mycarts Merchant';
  const cleanNote = note.trim() || 'Mycarts Order Payment';
  const cleanMc = (merchantCode || '').replace(/\D/g, '').slice(0, 4);
  const cleanTr = (orderRef || '').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 32);
  const amountStr = amount > 0 ? Number(amount).toFixed(2) : '';

  const upiQuery = cleanUpi
    ? [
        `pa=${encodeURIComponent(cleanUpi)}`,
        `pn=${encodeURIComponent(cleanName)}`,
        ...(cleanMc.length === 4 ? [`mc=${encodeURIComponent(cleanMc)}`] : []),
        ...(cleanTr ? [`tr=${encodeURIComponent(cleanTr)}`] : []),
        ...(amountStr ? [`am=${encodeURIComponent(amountStr)}`] : []),
        `cu=INR`,
        `tn=${encodeURIComponent(cleanNote)}`,
      ].join('&')
    : '';

  // Standard NPCI UPI deep link
  const standardUpiUrl = upiQuery ? `upi://pay?${upiQuery}` : '';

  // Direct PhonePe URL scheme + Android Chrome Intent
  const phonePeDirectUrl = upiQuery ? `phonepe://pay?${upiQuery}` : '';
  const phonePeIntentUrl = upiQuery
    ? `intent://pay?${upiQuery}#Intent;scheme=upi;package=com.phonepe.app;end`
    : '';

  // Google Pay scheme + Android Chrome Intent
  const gPayDirectUrl = upiQuery ? `tez://upi/pay?${upiQuery}` : '';
  const gPayIntentUrl = upiQuery
    ? `intent://pay?${upiQuery}#Intent;scheme=upi;package=com.google.android.apps.nbu.paisa.user;end`
    : '';

  // Paytm scheme + Android Chrome Intent
  const paytmDirectUrl = upiQuery ? `paytmmp://pay?${upiQuery}` : '';
  const paytmIntentUrl = upiQuery
    ? `intent://pay?${upiQuery}#Intent;scheme=upi;package=net.one97.paytm;end`
    : '';

  // 10-Minute booking countdown timer
  useEffect(() => {
    const timer = setInterval(() => {
      setSecondsRemaining((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => clearInterval(timer);
  }, []);

  const formatTimer = (sec: number) => {
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    return `${m}:${s < 10 ? '0' : ''}${s}`;
  };

  // Generate dynamic QR Code using standard UPI URI containing exact amount & payee
  useEffect(() => {
    if (!cleanUpi) return;
    QRCode.toDataURL(standardUpiUrl, {
      width: 280,
      margin: 1,
      color: {
        dark: '#0f172a',
        light: '#ffffff',
      },
      errorCorrectionLevel: 'M',
    })
      .then((url) => setQrCodeDataUrl(url))
      .catch((err) => console.error('Failed to generate UPI QR code:', err));
  }, [standardUpiUrl, cleanUpi]);

  const handleCopyUpi = () => {
    if (!cleanUpi) return;
    navigator.clipboard.writeText(cleanUpi).then(() => {
      setCopiedUpi(true);
      setTimeout(() => setCopiedUpi(false), 2000);
    });
  };

  const handleCopyAmount = () => {
    if (amount <= 0) return;
    navigator.clipboard.writeText(String(amount)).then(() => {
      setCopiedAmount(true);
      setTimeout(() => setCopiedAmount(false), 2000);
    });
  };

  const triggerAppPayment = (appType: 'phonepe' | 'gpay' | 'paytm' | 'other') => {
    setActiveTab(appType === 'other' ? 'qr' : appType);
    if (!cleanUpi) return;

    const appLabel =
      appType === 'phonepe'
        ? 'PhonePe'
        : appType === 'gpay'
          ? 'Google Pay'
          : appType === 'paytm'
            ? 'Paytm'
            : 'UPI Scanner';

    setLaunchNotice(
      tr(
        language,
        `${appLabel}-এ ${cleanName} (${cleanUpi}) ও ₹${amount} অটো-লিঙ্ক করে খোলা হচ্ছে। ডেস্কটপে থাকলে নিচের QR স্ক্যান করুন।`,
        `Linking ${appLabel} to ${cleanName} (${cleanUpi}) for ₹${amount}. On desktop, scan the QR below.`,
        `${appLabel} को ${cleanName} (${cleanUpi}) और ₹${amount} से लिंक किया जा रहा है। डेस्कटॉप पर नीचे दिया QR स्कैन करें।`
      )
    );

    const isAndroid = typeof navigator !== 'undefined' && /android/i.test(navigator.userAgent);

    if (appType === 'phonepe') {
      window.location.href = isAndroid ? phonePeIntentUrl : phonePeDirectUrl || standardUpiUrl;
    } else if (appType === 'gpay') {
      window.location.href = isAndroid ? gPayIntentUrl : gPayDirectUrl || standardUpiUrl;
    } else if (appType === 'paytm') {
      window.location.href = isAndroid ? paytmIntentUrl : paytmDirectUrl || standardUpiUrl;
    } else {
      window.location.href = standardUpiUrl;
    }
  };

  return (
    <div className="w-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-sm overflow-hidden text-slate-800 dark:text-slate-100">
      {/* 1. Flipkart / Amazon Header with Trust Badge & Amount */}
      <div className="bg-gradient-to-r from-blue-700 via-blue-800 to-indigo-900 text-white p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-bold tracking-wide uppercase bg-emerald-500 text-white shadow-xs">
                <ShieldCheck className="w-3 h-3" />
                {tr(language, 'নিরাপদ পেমেন্ট', 'Secure Pay', 'सुरक्षित भुगतान')}
              </span>
              <span className="flex items-center gap-1 text-[11px] text-blue-200 font-mono">
                <Clock className="w-3 h-3" />
                {formatTimer(secondsRemaining)}
              </span>
            </div>
            <h3 className="text-base sm:text-lg font-extrabold text-white mt-1">
              {title || tr(language, 'পেমেন্ট মাধ্যম বেছে নিন', 'Select Payment Option', 'पेमेंट माध्यम चुनें')}
            </h3>
            <p className="text-xs text-blue-100 flex items-center gap-1 mt-0.5">
              <span>{tr(language, 'প্রাপক:', 'Payee:', 'प्राप्तकर्ता:')}</span>
              <span className="font-semibold text-white underline decoration-blue-300">{cleanName}</span>
              {merchantVerified && (
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 inline shrink-0" />
              )}
            </p>
          </div>

          <div className="bg-white/10 backdrop-blur-md border border-white/20 rounded-xl px-4 py-2.5 text-right sm:text-right shrink-0">
            <span className="text-[10px] uppercase font-semibold text-blue-200 block">
              {tr(language, 'মোট প্রদেয় টাকা', 'Total Payable', 'कुल देय राशि')}
            </span>
            <span className="text-xl sm:text-2xl font-black text-white font-mono tracking-tight">
              ₹{amount}
            </span>
          </div>
        </div>

        {subtitle && <p className="text-xs text-blue-100 mt-2">{subtitle}</p>}
      </div>

      {/* 2. Payment Modes Selector (Flipkart Radio Buttons: UPI vs COD) */}
      {showCodOption && codEnabled && onPaymentModeChange && (
        <div className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-800/50 p-3 sm:p-4">
          <div className="grid grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={() => onPaymentModeChange('UPI')}
              className={`w-full h-full min-h-[60px] flex items-center justify-between p-3 rounded-xl border text-left transition-all cursor-pointer ${
                paymentMode === 'UPI'
                  ? 'bg-blue-50 dark:bg-blue-950/60 border-blue-600 dark:border-blue-500 ring-2 ring-blue-500/30 text-blue-950 dark:text-blue-100 font-bold shadow-xs'
                  : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100/80 dark:hover:bg-slate-800'
              }`}
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <div
                  className={`w-4 h-4 rounded-full border-2 flex items-center justify-center shrink-0 ${
                    paymentMode === 'UPI'
                      ? 'border-blue-600 bg-blue-600'
                      : 'border-slate-300 dark:border-slate-600'
                  }`}
                >
                  {paymentMode === 'UPI' && <div className="w-1.5 h-1.5 rounded-full bg-white" />}
                </div>
                <div className="min-w-0">
                  <p className="text-xs sm:text-sm font-bold truncate flex items-center gap-1.5">
                    <Smartphone className="w-3.5 h-3.5 text-blue-700 dark:text-blue-400 shrink-0" />
                    <span>{tr(language, 'যেকোনো UPI / QR', 'UPI / QR (All Apps)', 'UPI / QR (सभी ऐप्स)')}</span>
                  </p>
                  <p className="text-[10px] text-slate-500 dark:text-slate-400 truncate">
                    {tr(language, 'সরাসরি অ্যাপ অথবা স্ক্যান', 'Instant App / QR Code', 'सीधे ऐप या QR स्कैन')}
                  </p>
                </div>
              </div>
              <span className="text-[10px] px-1.5 py-0.5 rounded bg-emerald-100 dark:bg-emerald-950/70 text-emerald-800 dark:text-emerald-300 font-bold shrink-0">
                {tr(language, 'দ্রুত', 'Fast', 'तेज़')}
              </span>
            </button>

            <button
              type="button"
              onClick={() => onPaymentModeChange('COD')}
              className={`w-full h-full min-h-[60px] flex items-center justify-between p-3 rounded-xl border text-left transition-all cursor-pointer ${
                paymentMode === 'COD'
                  ? 'bg-blue-50 dark:bg-blue-950/60 border-blue-600 dark:border-blue-500 ring-2 ring-blue-500/30 text-blue-950 dark:text-blue-100 font-bold shadow-xs'
                  : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100/80 dark:hover:bg-slate-800'
              }`}
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <div
                  className={`w-4 h-4 rounded-full border-2 flex items-center justify-center shrink-0 ${
                    paymentMode === 'COD'
                      ? 'border-blue-600 bg-blue-600'
                      : 'border-slate-300 dark:border-slate-600'
                  }`}
                >
                  {paymentMode === 'COD' && <div className="w-1.5 h-1.5 rounded-full bg-white" />}
                </div>
                <div className="min-w-0">
                  <p className="text-xs sm:text-sm font-bold truncate flex items-center gap-1.5">
                    <Banknote className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0" />
                    <span>{tr(language, 'ক্যাশ অন ডেলিভারি (COD)', 'Cash on Delivery', 'कैश ऑन डिलीवरी (COD)')}</span>
                  </p>
                  <p className="text-[10px] text-slate-500 dark:text-slate-400 truncate">
                    {tr(language, 'ডেলিভারিতে ক্যাশ পেমেন্ট', 'Pay at Doorstep', 'डिलीवरी पर नकद भुगतान')}
                  </p>
                </div>
              </div>
            </button>
          </div>
        </div>
      )}

      {/* 3. Main Body */}
      {paymentMode === 'COD' ? (
        /* COD Flow */
        <div className="p-4 sm:p-6 space-y-4 bg-white dark:bg-slate-900">
          <div className="p-4 rounded-xl bg-amber-50/70 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 text-amber-900 dark:text-amber-200 text-xs sm:text-sm space-y-2">
            <p className="font-bold flex items-center gap-1.5 text-amber-950 dark:text-amber-100">
              <Banknote className="w-4 h-4 text-amber-700 dark:text-amber-400 shrink-0" />
              <span>{tr(language, 'Cash on Delivery (COD) নিয়মাবলী', 'Cash on Delivery Terms', 'Cash on Delivery (COD) नियम')}</span>
            </p>
            <p className="text-xs text-amber-900 dark:text-amber-200 leading-relaxed">
              {tr(
                language,
                'ডেলিভারি ম্যান যখন আপনার ঠিকানায় পার্সেল নিয়ে আসবেন, তখন আপনি ক্যাশ টাকা দিয়ে অথবা ডেলিভারি বয়ের কাছে থাকা UPI স্ক্যানার দিয়ে পেমেন্ট সম্পূর্ণ করতে পারবেন।',
                'Pay with cash or scan the delivery person’s UPI scanner when your parcel arrives at your address.',
                'जब डिलीवरी पर्सन आपका पार्सल लेकर पते पर आए, तब आप नकद या उनके UPI स्कैनर से भुगतान कर सकते हैं।'
              )}
            </p>
          </div>

          {errorMessage && (
            <div className="p-3 rounded-xl bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-800 text-xs text-red-700 dark:text-red-300 font-semibold flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0 text-red-600 dark:text-red-400" />
              <span>{errorMessage}</span>
            </div>
          )}

          <button
            type="button"
            disabled={submitting}
            onClick={() => onSubmit('Checking')}
            className="w-full py-3.5 px-4 bg-blue-700 hover:bg-blue-800 disabled:opacity-50 text-white text-sm font-bold rounded-xl transition-all shadow-md active:scale-98 flex items-center justify-center gap-2"
          >
            <span>
              {submitting
                ? '...'
                : `${tr(language, 'COD অর্ডার কনফার্ম করুন', 'Confirm COD Order', 'COD ऑर्डर कन्फर्म करें')} · ₹${amount}`}
            </span>
            <ArrowRight className="w-4 h-4" />
          </button>
        </div>
      ) : (
        /* UPI Flow (Flipkart Style Instant Intent + Dynamic Scanner) */
        <div className="p-4 sm:p-6 space-y-5 bg-white dark:bg-slate-900">
          {/* A. 1-Click UPI Apps Section (PhonePe / GPay / Paytm / BHIM) */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between text-xs">
              <span className="font-extrabold text-slate-900 dark:text-slate-100 flex items-center gap-1.5">
                <Sparkles className="w-3.5 h-3.5 text-blue-700 dark:text-blue-400" />
                <span>
                  {tr(
                    language,
                    '1-ক্লিকে যেকোনো UPI অ্যাপে যান (PhonePe / GPay / Paytm / BHIM):',
                    '1-Tap Direct UPI App Payment (All Apps):',
                    '1-टैप सीधा UPI ऐप भुगतान (PhonePe / GPay / Paytm / BHIM):'
                  )}
                </span>
              </span>
              <span className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/60 px-2 py-0.5 rounded-full border border-emerald-200 dark:border-emerald-800">
                {tr(language, 'সরাসরি টাকা যুক্ত হবে', 'Exact Amount Linked', 'सही राशि लिंक होगी')}
              </span>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
              {/* PhonePe Card */}
              <button
                type="button"
                onClick={() => triggerAppPayment('phonepe')}
                className={`relative w-full h-full min-h-[96px] flex flex-col items-center justify-center p-3 rounded-xl border transition-all text-center group cursor-pointer active:scale-95 ${
                  activeTab === 'phonepe'
                    ? 'bg-purple-50/90 dark:bg-purple-950/50 border-purple-500 ring-2 ring-purple-400/30 shadow-xs'
                    : 'bg-white dark:bg-slate-950/60 border-slate-200 dark:border-slate-700 hover:bg-purple-50/40 dark:hover:bg-purple-950/30 hover:border-purple-300'
                }`}
              >
                <span className="absolute -top-2 right-2 text-[9px] font-extrabold uppercase px-1.5 py-0.2 rounded bg-purple-700 text-white shadow-2xs">
                  {tr(language, 'জনপ্রিয়', 'Popular', 'लोकप्रिय')}
                </span>
                <div className="w-9 h-9 rounded-full bg-[#5f259f] text-white flex items-center justify-center font-black text-sm mb-1.5 shadow-xs group-hover:scale-105 transition-transform">
                  Pe
                </div>
                <span className="text-xs font-bold text-slate-900 dark:text-slate-100 leading-tight">
                  PhonePe
                </span>
                <span className="text-[10px] text-purple-700 dark:text-purple-300 font-semibold mt-0.5 flex items-center gap-0.5">
                  {tr(language, 'সরাসরি পে', 'Direct Pay', 'डायरेक्ट पे')} <ExternalLink className="w-2.5 h-2.5" />
                </span>
              </button>

              {/* Google Pay Card */}
              <button
                type="button"
                onClick={() => triggerAppPayment('gpay')}
                className={`w-full h-full min-h-[96px] flex flex-col items-center justify-center p-3 rounded-xl border transition-all text-center group cursor-pointer active:scale-95 ${
                  activeTab === 'gpay'
                    ? 'bg-blue-50/90 dark:bg-blue-950/50 border-blue-500 ring-2 ring-blue-400/30 shadow-xs'
                    : 'bg-white dark:bg-slate-950/60 border-slate-200 dark:border-slate-700 hover:bg-blue-50/40 dark:hover:bg-blue-950/30 hover:border-blue-300'
                }`}
              >
                <div className="w-9 h-9 rounded-full bg-white border border-slate-200 flex items-center justify-center font-black text-sm mb-1.5 shadow-2xs group-hover:scale-105 transition-transform">
                  <span className="text-blue-600">G</span>
                  <span className="text-red-500">P</span>
                </div>
                <span className="text-xs font-bold text-slate-900 dark:text-slate-100 leading-tight">
                  Google Pay
                </span>
                <span className="text-[10px] text-blue-700 dark:text-blue-300 font-semibold mt-0.5 flex items-center gap-0.5">
                  {tr(language, 'সরাসরি পে', 'Direct Pay', 'डायरेक्ट पे')} <ExternalLink className="w-2.5 h-2.5" />
                </span>
              </button>

              {/* Paytm Card */}
              <button
                type="button"
                onClick={() => triggerAppPayment('paytm')}
                className={`w-full h-full min-h-[96px] flex flex-col items-center justify-center p-3 rounded-xl border transition-all text-center group cursor-pointer active:scale-95 ${
                  activeTab === 'paytm'
                    ? 'bg-sky-50/90 dark:bg-sky-950/50 border-sky-500 ring-2 ring-sky-400/30 shadow-xs'
                    : 'bg-white dark:bg-slate-950/60 border-slate-200 dark:border-slate-700 hover:bg-sky-50/40 dark:hover:bg-sky-950/30 hover:border-sky-300'
                }`}
              >
                <div className="w-9 h-9 rounded-full bg-[#00baf2] text-white flex items-center justify-center font-black text-sm mb-1.5 shadow-xs group-hover:scale-105 transition-transform">
                  Pt
                </div>
                <span className="text-xs font-bold text-slate-900 dark:text-slate-100 leading-tight">
                  Paytm
                </span>
                <span className="text-[10px] text-sky-700 dark:text-sky-300 font-semibold mt-0.5 flex items-center gap-0.5">
                  {tr(language, 'সরাসরি পে', 'Direct Pay', 'डायरेक्ट पे')} <ExternalLink className="w-2.5 h-2.5" />
                </span>
              </button>

              {/* Any Other UPI Card */}
              <button
                type="button"
                onClick={() => triggerAppPayment('other')}
                className={`w-full h-full min-h-[96px] flex flex-col items-center justify-center p-3 rounded-xl border transition-all text-center group cursor-pointer active:scale-95 ${
                  activeTab === 'qr'
                    ? 'bg-emerald-50/90 dark:bg-emerald-950/50 border-emerald-500 ring-2 ring-emerald-400/30 shadow-xs'
                    : 'bg-white dark:bg-slate-950/60 border-slate-200 dark:border-slate-700 hover:bg-emerald-50/40 dark:hover:bg-emerald-950/30 hover:border-emerald-300'
                }`}
              >
                <div className="w-9 h-9 rounded-full bg-emerald-700 text-white flex items-center justify-center font-black text-sm mb-1.5 shadow-xs group-hover:scale-105 transition-transform">
                  <QrCode className="w-4 h-4" />
                </div>
                <span className="text-xs font-bold text-slate-900 dark:text-slate-100 leading-tight">
                  {tr(language, 'স্ক্যানার / অন্যান্য', 'Scanner / UPI', 'स्कैनर / अन्य UPI')}
                </span>
                <span className="text-[10px] text-emerald-700 dark:text-emerald-300 font-semibold mt-0.5 flex items-center gap-0.5">
                  {tr(language, 'QR স্ক্যান করুন', 'Scan QR', 'QR स्कैन करें')} <ArrowRight className="w-2.5 h-2.5" />
                </span>
              </button>
            </div>

            {launchNotice && (
              <div className="p-2.5 rounded-xl bg-purple-50 dark:bg-purple-950/50 border border-purple-200 dark:border-purple-800 text-[11px] font-semibold text-purple-900 dark:text-purple-200 flex items-center gap-2">
                <Sparkles className="w-3.5 h-3.5 text-purple-700 dark:text-purple-400 shrink-0" />
                <span>{launchNotice}</span>
              </div>
            )}
          </div>

          {/* B. Dynamic UPI Scanner & Verified Payee Details Box */}
          <div className="p-4 sm:p-5 rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/90 dark:border-slate-700 space-y-4">
            <div className="space-y-3 border-b border-slate-200/70 dark:border-slate-700 pb-3.5">
              <div className="flex items-center gap-3 w-full min-w-0">
                <div className="w-9 h-9 rounded-xl bg-blue-100 dark:bg-blue-950/70 text-blue-700 dark:text-blue-400 flex items-center justify-center shrink-0">
                  <QrCode className="w-4 h-4" />
                </div>
                <div className="min-w-0 flex-1">
                  <p className="text-xs sm:text-sm font-bold text-slate-900 dark:text-slate-100 flex flex-wrap items-center gap-1.5">
                    <span className="truncate">{cleanName}</span>
                    {merchantVerified && (
                      <span className="text-[10px] text-emerald-700 dark:text-emerald-300 bg-emerald-100 dark:bg-emerald-950/60 font-bold px-2 py-0.5 rounded-md shrink-0">
                        {tr(language, 'যাচাইকৃত', 'Verified', 'सत्यापित')}
                      </span>
                    )}
                  </p>
                  <p className="text-[11px] sm:text-xs text-slate-500 dark:text-slate-400 font-mono truncate">
                    {cleanUpi}
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2.5 w-full">
                <button
                  type="button"
                  onClick={handleCopyUpi}
                  className="w-full h-11 inline-flex items-center justify-center gap-2 px-3 py-2 rounded-xl text-xs font-bold bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-800 transition-all shadow-sm cursor-pointer text-center active:scale-[0.98]"
                >
                  {copiedUpi ? (
                    <Check className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                  ) : (
                    <Copy className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" />
                  )}
                  <span className="truncate">
                    {copiedUpi
                      ? tr(language, 'UPI কপি হয়েছে', 'UPI Copied', 'UPI कॉपी हुआ')
                      : tr(language, 'UPI আইডি কপি', 'Copy UPI ID', 'UPI ID कॉपी')}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={handleCopyAmount}
                  className="w-full h-11 inline-flex items-center justify-center gap-2 px-3 py-2 rounded-xl text-xs font-bold bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-800 transition-all shadow-sm cursor-pointer text-center active:scale-[0.98]"
                >
                  {copiedAmount ? (
                    <Check className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                  ) : (
                    <Copy className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                  )}
                  <span className="truncate">
                    {copiedAmount
                      ? tr(language, `₹${amount} কপি হয়েছে`, `₹${amount} Copied`, `₹${amount} कॉपी हुआ`)
                      : tr(language, `টাকা কপি (₹${amount})`, `Copy (₹${amount})`, `राशि कॉपी (₹${amount})`)}
                  </span>
                </button>
              </div>
            </div>

            {/* QR Code Container with Toggle */}
            <div className="flex flex-col items-center justify-center p-3 sm:p-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl space-y-3">
              {/* Optional Toggle if shop/owner has physical counter QR image */}
              {qrImageUrl && (
                <div className="w-full grid grid-cols-2 gap-2 p-1.5 bg-slate-100 dark:bg-slate-800 rounded-xl border border-slate-200/80 dark:border-slate-700/80 text-xs font-semibold text-slate-700 dark:text-slate-300">
                  <button
                    type="button"
                    onClick={() => setUseUploadedQr(false)}
                    className={`w-full h-11 px-2.5 py-2 rounded-lg transition-all flex items-center justify-center gap-2 text-center text-xs font-bold cursor-pointer ${
                      !useUploadedQr
                        ? 'bg-white dark:bg-slate-900 text-blue-700 dark:text-blue-300 shadow-sm border border-slate-200/90 dark:border-slate-700'
                        : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                    }`}
                  >
                    <QrCode className="w-4 h-4 shrink-0 text-blue-600 dark:text-blue-400" />
                    <span className="truncate">
                      {tr(language, `অটো QR (₹${amount})`, `Auto QR (₹${amount})`, `ऑटो QR (₹${amount})`)}
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setUseUploadedQr(true)}
                    className={`w-full h-11 px-2.5 py-2 rounded-lg transition-all flex items-center justify-center gap-2 text-center text-xs font-bold cursor-pointer ${
                      useUploadedQr
                        ? 'bg-white dark:bg-slate-900 text-blue-700 dark:text-blue-300 shadow-sm border border-slate-200/90 dark:border-slate-700'
                        : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                    }`}
                  >
                    <ImageIcon className="w-4 h-4 shrink-0 text-indigo-600 dark:text-indigo-400" />
                    <span className="truncate">{tr(language, 'কাউন্টার QR', 'Counter QR', 'काउंटर QR')}</span>
                  </button>
                </div>
              )}

              {/* QR Image — keep light background behind QR matrix so camera scanners always read it accurately */}
              <div className="relative p-2.5 bg-white border-2 border-slate-900/10 rounded-2xl shadow-sm flex flex-col items-center">
                {useUploadedQr && qrImageUrl ? (
                  <img
                    src={qrImageUrl}
                    alt={`${cleanName} Counter QR`}
                    className="w-48 h-48 sm:w-56 sm:h-56 object-contain rounded-xl"
                  />
                ) : qrCodeDataUrl ? (
                  <img
                    src={qrCodeDataUrl}
                    alt={`${cleanName} UPI QR for ₹${amount}`}
                    className="w-48 h-48 sm:w-56 sm:h-56 object-contain rounded-xl"
                  />
                ) : (
                  <div className="w-48 h-48 sm:w-56 sm:h-56 flex items-center justify-center text-xs text-slate-400">
                    {tr(language, 'QR তৈরি হচ্ছে...', 'Generating QR...', 'QR बनाया जा रहा है...')}
                  </div>
                )}

                {/* Subtitle Badge */}
                <div className="mt-2.5 flex justify-center">
                  <span className="inline-flex items-center gap-1.5 text-[11px] font-bold text-white bg-gradient-to-r from-indigo-600 via-blue-600 to-emerald-600 px-3 py-1 rounded-lg shadow-xs">
                    <QrCode className="w-3.5 h-3.5 shrink-0" />
                    <span>
                      {tr(
                        language,
                        'যেকোনো UPI অ্যাপ দিয়ে স্ক্যান করুন',
                        'Scan with any UPI app',
                        'किसी भी UPI ऐप से स्कैन करें'
                      )}
                    </span>
                  </span>
                </div>
              </div>

              <p className="text-[11px] text-slate-600 dark:text-slate-300 text-center max-w-sm">
                {tr(
                  language,
                  'আপনার ফোনের যেকোনো পেমেন্ট অ্যাপের (PhonePe / Google Pay / Paytm / BHIM / Bank) স্ক্যানার দিয়ে এই QR কোডটি স্ক্যান করলে স্বয়ংক্রিয়ভাবে সঠিক পরিমাণ টাকা ও প্রাপক চলে আসবে।',
                  'Scan this QR code using PhonePe, Google Pay, Paytm, BHIM, or any Bank UPI scanner. The amount and payee are linked automatically.',
                  'अपने फोन के किसी भी UPI ऐप (PhonePe / Google Pay / Paytm / BHIM / Bank) से यह QR कोड स्कैन करें। राशि और नाम अपने-आप भर जाएंगे।'
                )}
              </p>
            </div>

            {/* Merchant Document / Verification info (if present) */}
            {(merchantDocumentNumber || phonePeNumber) && (
              <div className="p-2.5 rounded-lg bg-emerald-50/60 dark:bg-emerald-950/40 border border-emerald-200/60 dark:border-emerald-800/60 text-[11px] text-emerald-900 dark:text-emerald-200 flex flex-wrap items-center justify-between gap-2">
                <span className="flex items-center gap-1.5 font-medium">
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                  <span>
                    {merchantDocumentType || tr(language, 'ব্যবসায়িক নিবন্ধন', 'Business Registration', 'व्यापार पंजीकरण')}:{' '}
                    <strong className="font-mono">
                      {merchantDocumentNumber || tr(language, 'যাচাইকৃত', 'Verified', 'सत्यापित')}
                    </strong>
                  </span>
                </span>
                {phonePeNumber && (
                  <span className="text-slate-600 dark:text-slate-300 font-mono text-[10px]">
                    {tr(language, 'লিঙ্কড মোবাইল:', 'Linked Mobile:', 'लिंक्ड मोबाइल:')} {phonePeNumber.slice(0, 2)}******{phonePeNumber.slice(-2)}
                  </span>
                )}
              </div>
            )}
          </div>

          {/* C. Enter Transaction ID / UTR Section */}
          <div className="space-y-2 pt-1">
            <div className="flex items-center justify-between">
              <label className="block text-xs font-extrabold text-slate-900 dark:text-slate-100">
                {tr(
                  language,
                  'পেমেন্টের পর Transaction ID / UTR নম্বর লিখুন:',
                  'Enter Transaction ID / UTR Number:',
                  'भुगतान के बाद Transaction ID / UTR दर्ज करें:'
                )}
              </label>
              <button
                type="button"
                onClick={() => setShowUtrHelp(!showUtrHelp)}
                className="text-[11px] font-semibold text-blue-700 dark:text-blue-400 hover:text-blue-800 dark:hover:text-blue-300 flex items-center gap-1 cursor-pointer"
              >
                <HelpCircle className="w-3 h-3" />
                <span>{tr(language, 'UTR কোথায় পাবেন?', 'Where is UTR?', 'UTR कहाँ मिलेगा?')}</span>
              </button>
            </div>

            {/* Auto-fill UTR from Payment Screenshot Upload */}
            <div className="flex flex-wrap items-center justify-between gap-2 p-2.5 rounded-xl bg-indigo-50/60 dark:bg-indigo-950/30 border border-dashed border-indigo-200 dark:border-indigo-800">
              <input
                ref={screenshotInputRef}
                type="file"
                accept="image/*"
                className="hidden"
                onChange={handleScreenshotUpload}
              />
              <div className="text-[11px] text-slate-600 dark:text-slate-400">
                <span className="font-semibold text-slate-800 dark:text-slate-200">
                  {tr(language, 'টাইপ করতে না চাইলে:', 'Prefer not to type?', 'टाइप नहीं करना चाहते?')}
                </span>{' '}
                {tr(language, 'পেমেন্ট স্ক্রিনশট আপলোড করুন', 'Upload payment receipt', 'पेमेंट स्क्रीनशॉट अपलोड करें')}
              </div>
              <button
                type="button"
                disabled={extractingUtr}
                onClick={() => screenshotInputRef.current?.click()}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold rounded-lg bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white shadow-sm transition-colors cursor-pointer"
              >
                {extractingUtr ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    <span>{tr(language, 'রসিদ স্ক্যান হচ্ছে...', 'Scanning Receipt...', 'स्कैन हो रहा है...')}</span>
                  </>
                ) : (
                  <>
                    <Upload className="w-3.5 h-3.5" />
                    <span>{tr(language, 'রশিদ আপলোড (Auto UTR)', 'Upload Receipt (Auto UTR)', 'रसीद अपलोड (Auto UTR)')}</span>
                  </>
                )}
              </button>
            </div>

            {ocrFeedback && (
              <div
                className={`p-2.5 rounded-xl text-xs flex flex-wrap items-center justify-between gap-2 ${
                  ocrFeedback.type === 'success'
                    ? 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800'
                    : ocrFeedback.type === 'warning'
                    ? 'bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300 border border-amber-200 dark:border-amber-800'
                    : 'bg-red-50 dark:bg-red-950/40 text-red-800 dark:text-red-300 border border-red-200 dark:border-red-800'
                }`}
              >
                <div className="flex items-center gap-2 flex-1 min-w-0">
                  {ocrFeedback.type === 'success' ? (
                    <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
                  ) : (
                    <AlertCircle className="w-4 h-4 shrink-0" />
                  )}
                  <span className="leading-relaxed">{ocrFeedback.msg}</span>
                </div>
                {lastScannedFile && !extractingUtr && (
                  <button
                    type="button"
                    onClick={() => void runGatewayOcr(lastScannedFile)}
                    className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-white dark:bg-slate-800 border border-current text-[11px] font-bold cursor-pointer shrink-0"
                  >
                    <RefreshCw className="w-3 h-3" />
                    <span>{tr(language, 'আবার স্ক্যান', 'Retry', 'पुनः स्कैन')}</span>
                  </button>
                )}
              </div>
            )}

            {extractedSummary &&
              (extractedSummary.utr ||
                extractedSummary.amount > 0 ||
                extractedSummary.payer ||
                extractedSummary.payee ||
                extractedSummary.paymentApp ||
                extractedSummary.date ||
                extractedSummary.time ||
                extractedSummary.status) && (
                <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 grid grid-cols-2 sm:grid-cols-4 gap-2 text-[11px]">
                  {extractedSummary.amount > 0 && (
                    <div>
                      <span className="block text-slate-500 dark:text-slate-400 font-semibold">{tr(language, 'পরিমাণ:', 'Amount:', 'राशि:')}</span>
                      <span className="font-mono font-bold text-slate-900 dark:text-slate-100">₹{extractedSummary.amount}</span>
                    </div>
                  )}
                  {extractedSummary.paymentApp && (
                    <div>
                      <span className="block text-slate-500 dark:text-slate-400 font-semibold">{tr(language, 'অ্যাপ:', 'App:', 'ऐप:')}</span>
                      <span className="font-bold text-slate-900 dark:text-slate-100">{extractedSummary.paymentApp}</span>
                    </div>
                  )}
                  {extractedSummary.payer && (
                    <div>
                      <span className="block text-slate-500 dark:text-slate-400 font-semibold">{tr(language, 'প্রেরক (Payer):', 'Paid By:', 'भुगतानकर्ता:')}</span>
                      <span className="font-semibold text-slate-900 dark:text-slate-100 break-words">{extractedSummary.payer}</span>
                    </div>
                  )}
                  {extractedSummary.payee && (
                    <div>
                      <span className="block text-slate-500 dark:text-slate-400 font-semibold">{tr(language, 'প্রাপক (Payee):', 'Paid To:', 'प्राप्तकर्ता:')}</span>
                      <span className="font-semibold text-slate-900 dark:text-slate-100 break-words">{extractedSummary.payee}</span>
                    </div>
                  )}
                  {extractedSummary.date && (
                    <div>
                      <span className="block text-slate-500 dark:text-slate-400 font-semibold">{tr(language, 'তারিখ:', 'Date:', 'तिथि:')}</span>
                      <span className="font-mono font-semibold text-slate-900 dark:text-slate-100">{extractedSummary.date}</span>
                    </div>
                  )}
                  {extractedSummary.time && (
                    <div>
                      <span className="block text-slate-500 dark:text-slate-400 font-semibold">{tr(language, 'সময়:', 'Time:', 'समय:')}</span>
                      <span className="font-mono font-semibold text-slate-900 dark:text-slate-100">{extractedSummary.time}</span>
                    </div>
                  )}
                  {extractedSummary.status && (
                    <div>
                      <span className="block text-slate-500 dark:text-slate-400 font-semibold">{tr(language, 'স্ট্যাটাস:', 'Status:', 'स्थिति:')}</span>
                      <span className="font-bold text-emerald-700 dark:text-emerald-400">{extractedSummary.status}</span>
                    </div>
                  )}
                  {extractedSummary.orderId && (
                    <div>
                      <span className="block text-slate-500 dark:text-slate-400 font-semibold">{tr(language, 'রেফ/অর্ডার ID:', 'Ref / Order ID:', 'ऑर्डर ID:')}</span>
                      <span className="font-mono font-semibold text-slate-900 dark:text-slate-100 break-all">{extractedSummary.orderId}</span>
                    </div>
                  )}
                </div>
              )}

            <div className="relative">
              <input
                type="text"
                value={upiRef}
                onChange={(e) => {
                  setLocalUtrError('');
                  onUpiRefChange(e.target.value);
                }}
                placeholder={tr(
                  language,
                  'পেমেন্ট অ্যাপের Transaction ID / UTR লিখুন',
                  'Enter Transaction ID / UTR from your payment app',
                  'अपने पेमेंट ऐप से Transaction ID / UTR दर्ज करें'
                )}
                className="w-full px-3.5 py-3 text-xs sm:text-sm font-mono tracking-wider bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded-xl focus:ring-2 focus:ring-blue-500 focus:border-blue-500 transition-all placeholder:text-slate-400 placeholder:font-sans"
              />
              {isValidUpiUtrFormat(upiRef) ? (
                <span className="absolute right-3 top-1/2 -translate-y-1/2 text-emerald-600 dark:text-emerald-400 font-bold text-xs flex items-center gap-1">
                  <Check className="w-3.5 h-3.5" /> {tr(language, 'সঠিক', 'Valid', 'मान्य')}
                </span>
              ) : upiRef.trim().length > 0 ? (
                <span className="absolute right-3 top-1/2 -translate-y-1/2 text-amber-600 dark:text-amber-400 font-bold text-[11px] flex items-center gap-1">
                  <AlertCircle className="w-3.5 h-3.5" /> {tr(language, 'অসম্পূর্ণ / ভুল', 'Invalid UTR', 'अमान्य UTR')}
                </span>
              ) : null}
            </div>

            {showUtrHelp && (
              <div className="p-3 rounded-xl bg-blue-50 dark:bg-blue-950/50 border border-blue-200 dark:border-blue-800 text-xs text-blue-900 dark:text-blue-200 space-y-1.5 animate-fadeIn">
                <p className="font-bold flex items-center gap-1">
                  <Info className="w-3.5 h-3.5 text-blue-700 dark:text-blue-400" />
                  <span>
                    {tr(
                      language,
                      'Transaction ID / UTR যেভাবে পাবেন:',
                      'How to find your Transaction ID / UTR:',
                      'Transaction ID / UTR कैसे खोजें:'
                    )}
                  </span>
                </p>
                <ul className="list-disc list-inside space-y-0.5 text-[11px] text-blue-800 dark:text-blue-300">
                  <li>
                    <strong>PhonePe:</strong>{' '}
                    {tr(
                      language,
                      'History > পেমেন্টে ক্লিক করুন > "UTR / Transaction ID" দেখুন',
                      'History > Click Transaction > View "UTR / Transaction ID"',
                      'History > ट्रांजैक्शन पर क्लिक करें > "UTR / Transaction ID" देखें'
                    )}
                  </li>
                  <li>
                    <strong>Google Pay:</strong>{' '}
                    {tr(
                      language,
                      'Transaction Details > "UPI transaction ID" দেখুন',
                      'View Transaction Details > "UPI transaction ID"',
                      'Transaction Details > "UPI transaction ID" देखें'
                    )}
                  </li>
                  <li>
                    <strong>Paytm / BHIM / Bank:</strong>{' '}
                    {tr(
                      language,
                      'Passbook / Payment > "UPI Ref No." দেখুন',
                      'Passbook/Payment > "UPI Ref No."',
                      'Passbook / Payment > "UPI Ref No." देखें'
                    )}
                  </li>
                </ul>
              </div>
            )}
          </div>

          {/* D. Error Display */}
          {(localUtrError || errorMessage) && (
            <div className="p-3 rounded-xl bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-800 text-xs text-red-700 dark:text-red-300 font-semibold flex items-center gap-2 animate-pulse">
              <AlertCircle className="w-4 h-4 shrink-0 text-red-600 dark:text-red-400" />
              <span>{localUtrError || errorMessage}</span>
            </div>
          )}

          {/* E. Action Buttons (Flipkart Order Confirmation) */}
          <div className="space-y-2 pt-2">
            <button
              type="button"
              disabled={submitting}
              onClick={() => {
                const check = validateUpiUtr(upiRef, language);
                if (!check.ok) {
                  setLocalUtrError(check.error || 'Invalid UTR');
                  return;
                }
                setLocalUtrError('');
                onSubmit('Checking');
              }}
              className="w-full py-3.5 px-4 bg-blue-700 hover:bg-blue-800 disabled:opacity-50 text-white text-sm font-bold rounded-xl transition-all shadow-md active:scale-98 flex items-center justify-center gap-2 cursor-pointer"
            >
              <span>
                {submitting
                  ? tr(language, 'যাচাই ও সাবমিট হচ্ছে...', 'Verifying & Submitting...', 'सत्यापित और सबमिट हो रहा है...')
                  : submitLabel ||
                    `${tr(
                      language,
                      'পেমেন্ট সম্পন্ন করেছি · কনফার্ম করুন',
                      'I Have Paid via UPI / QR · Confirm',
                      'UPI / QR भुगतान पूरा · कन्फर्म करें'
                    )} (₹${amount})`}
              </span>
              <ArrowRight className="w-4 h-4" />
            </button>

            {allowPayLater && (
              <button
                type="button"
                disabled={submitting}
                onClick={() => onSubmit('Pending')}
                className="w-full py-2.5 px-3 bg-amber-50 dark:bg-amber-950/50 hover:bg-amber-100 dark:hover:bg-amber-900/50 border border-amber-300 dark:border-amber-800 text-amber-900 dark:text-amber-200 text-xs font-semibold rounded-xl transition-all active:scale-98 cursor-pointer flex items-center justify-center gap-1.5"
              >
                <span>
                  {tr(
                    language,
                    'পেমেন্ট পেন্ডিং রেখে অর্ডার তৈরি করুন (পরে পেমেন্ট করব)',
                    'Place Order with Pending Payment (Pay Later / On Delivery)',
                    'पेमेंट पेंडिंग रखकर ऑर्डर करें (बाद में भुगतान)'
                  )}
                </span>
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
};

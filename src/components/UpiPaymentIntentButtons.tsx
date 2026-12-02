import React, { useState, useEffect } from 'react';
import QRCode from 'qrcode';
import type { Language } from '../types';
import { tr } from '../i18n';
import { ArrowUpRight, Smartphone, QrCode, Copy, Check } from 'lucide-react';

interface UpiPaymentIntentButtonsProps {
  upiId: string;
  payeeName: string;
  amount: number;
  note?: string;
  language?: Language;
  compact?: boolean;
  showQrToggle?: boolean;
}

export const UpiPaymentIntentButtons: React.FC<UpiPaymentIntentButtonsProps> = ({
  upiId,
  payeeName,
  amount,
  note = 'Payment',
  language = 'bn',
  compact = false,
  showQrToggle = true,
}) => {
  const [showQr, setShowQr] = useState(false);
  const [qrDataUrl, setQrDataUrl] = useState('');
  const [copiedUpi, setCopiedUpi] = useState(false);

  const cleanUpi = upiId.trim();
  if (!cleanUpi) return null;

  const encodedUpi = encodeURIComponent(cleanUpi);
  const encodedName = encodeURIComponent(payeeName.trim() || 'Merchant');
  const encodedNote = encodeURIComponent(note.trim() || 'Payment');
  const amountStr = amount > 0 ? Number(amount).toFixed(2) : '';
  const amParam = amountStr ? `&am=${amountStr}` : '';

  // 1. Universal standard UPI deep link
  const standardUpiUrl = `upi://pay?pa=${encodedUpi}&pn=${encodedName}${amParam}&cu=INR&tn=${encodedNote}`;

  // 2. Android Chrome Package Intents
  const phonePeIntentUrl = `intent://pay?pa=${encodedUpi}&pn=${encodedName}${amParam}&cu=INR&tn=${encodedNote}#Intent;scheme=upi;package=com.phonepe.app;end`;
  const gPayIntentUrl = `intent://pay?pa=${encodedUpi}&pn=${encodedName}${amParam}&cu=INR&tn=${encodedNote}#Intent;scheme=upi;package=com.google.android.apps.nbu.paisa.user;end`;
  const paytmIntentUrl = `intent://pay?pa=${encodedUpi}&pn=${encodedName}${amParam}&cu=INR&tn=${encodedNote}#Intent;scheme=upi;package=net.one97.paytm;end`;

  // Generate dynamic QR code
  useEffect(() => {
    QRCode.toDataURL(standardUpiUrl, {
      width: 200,
      margin: 1,
      color: { dark: '#0f172a', light: '#ffffff' },
    })
      .then((url) => setQrDataUrl(url))
      .catch(() => {});
  }, [standardUpiUrl]);

  const handleLaunch = (e: React.MouseEvent<HTMLAnchorElement>, intentUrl: string) => {
    const isAndroid = typeof navigator !== 'undefined' && /android/i.test(navigator.userAgent);
    if (!isAndroid) {
      e.preventDefault();
      window.location.href = standardUpiUrl;
    }
  };

  const handleCopy = () => {
    navigator.clipboard.writeText(cleanUpi).then(() => {
      setCopiedUpi(true);
      setTimeout(() => setCopiedUpi(false), 2000);
    });
  };

  return (
    <div className="space-y-2.5 w-full">
      <div className="flex items-center justify-between text-xs">
        <span className="font-bold text-slate-800 dark:text-slate-200 flex items-center gap-1.5">
          <Smartphone className="w-3.5 h-3.5 text-blue-700 dark:text-blue-400 shrink-0" />
          <span>
            {tr(
              language,
              'Flipkart-স্টাইল 1-ক্লিক UPI পেমেন্ট:',
              'Direct 1-Tap UPI Payment:',
              'सीधा 1-टैप UPI पेमेंट:'
            )}
          </span>
        </span>
        <div className="flex items-center gap-2">
          {amount > 0 && (
            <span className="inline-flex items-center justify-center min-h-[32px] font-mono font-bold text-blue-900 dark:text-blue-200 bg-blue-50 dark:bg-blue-950/60 px-2.5 py-1 rounded-lg border border-blue-200 dark:border-blue-800">
              ₹{amount}
            </span>
          )}
          {showQrToggle && (
            <button
              type="button"
              onClick={() => setShowQr(!showQr)}
              className="inline-flex items-center justify-center min-h-[32px] text-[11px] font-semibold text-blue-700 dark:text-blue-300 hover:text-blue-800 dark:hover:text-blue-200 gap-1 cursor-pointer bg-blue-50 dark:bg-blue-950/60 px-2.5 py-1 rounded-lg border border-blue-200 dark:border-blue-800"
            >
              <QrCode className="w-3 h-3 shrink-0" />
              <span>
                {showQr
                  ? tr(language, 'QR লুকান', 'Hide QR', 'QR छिपाएं')
                  : tr(language, 'QR স্ক্যানার', 'Show QR', 'QR दिखाएं')}
              </span>
            </button>
          )}
        </div>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
        {/* PhonePe */}
        <a
          href={phonePeIntentUrl}
          onClick={(e) => handleLaunch(e, phonePeIntentUrl)}
          className="w-full h-full min-h-[86px] flex flex-col items-center justify-center p-2.5 rounded-xl bg-purple-50 dark:bg-purple-950/40 hover:bg-purple-100 dark:hover:bg-purple-900/50 active:scale-95 border border-purple-200 dark:border-purple-800/70 text-purple-900 dark:text-purple-200 transition-all text-center shadow-2xs group"
          title={tr(language, 'PhonePe দিয়ে পেমেন্ট করুন', 'Pay with PhonePe', 'PhonePe से भुगतान करें')}
        >
          <div className="w-7 h-7 rounded-full bg-[#5f259f] text-white flex items-center justify-center font-black text-xs mb-1 group-hover:scale-105 transition-transform">
            Pe
          </div>
          <span className="text-[11px] font-bold leading-tight flex items-center gap-0.5">
            PhonePe
            <ArrowUpRight className="w-3 h-3 text-purple-600 dark:text-purple-400 shrink-0" />
          </span>
          <span className="text-[9px] text-purple-700 dark:text-purple-300 font-medium">
            {tr(language, 'সরাসরি অ্যাপ', 'Direct App', 'डायरेक्ट ऐप')}
          </span>
        </a>

        {/* Google Pay */}
        <a
          href={gPayIntentUrl}
          onClick={(e) => handleLaunch(e, gPayIntentUrl)}
          className="w-full h-full min-h-[86px] flex flex-col items-center justify-center p-2.5 rounded-xl bg-blue-50 dark:bg-blue-950/40 hover:bg-blue-100 dark:hover:bg-blue-900/50 active:scale-95 border border-blue-200 dark:border-blue-800/70 text-blue-900 dark:text-blue-200 transition-all text-center shadow-2xs group"
          title={tr(language, 'Google Pay দিয়ে পেমেন্ট করুন', 'Pay with Google Pay', 'Google Pay से भुगतान करें')}
        >
          <div className="w-7 h-7 rounded-full bg-white border border-slate-200 text-blue-600 flex items-center justify-center font-black text-xs mb-1 group-hover:scale-105 transition-transform shadow-2xs">
            <span className="text-blue-600">G</span>
            <span className="text-red-500">P</span>
          </div>
          <span className="text-[11px] font-bold leading-tight flex items-center gap-0.5">
            Google Pay
            <ArrowUpRight className="w-3 h-3 text-blue-600 dark:text-blue-400 shrink-0" />
          </span>
          <span className="text-[9px] text-blue-700 dark:text-blue-300 font-medium">
            {tr(language, 'সরাসরি অ্যাপ', 'Direct App', 'डायरेक्ट ऐप')}
          </span>
        </a>

        {/* Paytm */}
        <a
          href={paytmIntentUrl}
          onClick={(e) => handleLaunch(e, paytmIntentUrl)}
          className="w-full h-full min-h-[86px] flex flex-col items-center justify-center p-2.5 rounded-xl bg-sky-50 dark:bg-sky-950/40 hover:bg-sky-100 dark:hover:bg-sky-900/50 active:scale-95 border border-sky-200 dark:border-sky-800/70 text-sky-900 dark:text-sky-200 transition-all text-center shadow-2xs group"
          title={tr(language, 'Paytm দিয়ে পেমেন্ট করুন', 'Pay with Paytm', 'Paytm से भुगतान करें')}
        >
          <div className="w-7 h-7 rounded-full bg-[#00baf2] text-white flex items-center justify-center font-black text-xs mb-1 group-hover:scale-105 transition-transform">
            Pt
          </div>
          <span className="text-[11px] font-bold leading-tight flex items-center gap-0.5">
            Paytm
            <ArrowUpRight className="w-3 h-3 text-sky-600 dark:text-sky-400 shrink-0" />
          </span>
          <span className="text-[9px] text-sky-700 dark:text-sky-300 font-medium">
            {tr(language, 'সরাসরি অ্যাপ', 'Direct App', 'डायरेक्ट ऐप')}
          </span>
        </a>

        {/* Any UPI App */}
        <a
          href={standardUpiUrl}
          className="w-full h-full min-h-[86px] flex flex-col items-center justify-center p-2.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 hover:bg-emerald-100 dark:hover:bg-emerald-900/50 active:scale-95 border border-emerald-200 dark:border-emerald-800/70 text-emerald-900 dark:text-emerald-200 transition-all text-center shadow-2xs group"
          title={tr(language, 'যেকোনো UPI অ্যাপ দিয়ে পেমেন্ট করুন', 'Pay via Any Installed UPI App', 'किसी भी UPI ऐप से भुगतान करें')}
        >
          <div className="w-7 h-7 rounded-full bg-emerald-700 text-white flex items-center justify-center font-black text-xs mb-1 group-hover:scale-105 transition-transform">
            UPI
          </div>
          <span className="text-[11px] font-bold leading-tight flex items-center gap-0.5">
            {tr(language, 'যেকোনো UPI', 'Any UPI App', 'कोई भी UPI')}
            <ArrowUpRight className="w-3 h-3 text-emerald-600 dark:text-emerald-400 shrink-0" />
          </span>
          <span className="text-[9px] text-emerald-700 dark:text-emerald-300 font-medium">
            {tr(language, 'অটো চুজার', 'Auto Chooser', 'ऑटो चॉइस')}
          </span>
        </a>
      </div>

      {showQr && qrDataUrl && (
        <div className="p-3 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl flex flex-col items-center space-y-2 animate-fadeIn">
          <img src={qrDataUrl} alt="Dynamic Amount UPI QR" className="w-36 h-36 object-contain rounded-lg bg-white p-1" />
          <p className="text-[10px] font-mono text-slate-600 dark:text-slate-300 text-center">
            {tr(
              language,
              'PhonePe, GPay, Paytm, BHIM বা যেকোনো UPI স্ক্যানার দিয়ে স্ক্যান করুন',
              'Scan using PhonePe, GPay, Paytm, BHIM or any UPI scanner',
              'PhonePe, GPay, Paytm, BHIM या किसी भी UPI स्कैनर से स्कैन करें'
            )}
          </p>
          <button
            type="button"
            onClick={handleCopy}
            className="inline-flex items-center gap-1 text-[11px] font-semibold text-blue-700 dark:text-blue-300 bg-blue-50 dark:bg-blue-950/60 px-2 py-1 rounded"
          >
            {copiedUpi ? <Check className="w-3 h-3 text-emerald-600 dark:text-emerald-400" /> : <Copy className="w-3 h-3" />}
            <span>{copiedUpi ? tr(language, 'কপি হয়েছে', 'Copied', 'कॉपी हो गया') : cleanUpi}</span>
          </button>
        </div>
      )}

      <p className="text-[10px] text-slate-500 dark:text-slate-400 text-center">
        {tr(
          language,
          'মোবাইলে টাচ করলে সরাসরি PhonePe, Google Pay, Paytm বা যেকোনো UPI অ্যাপ খুলবে এবং প্রাপক ও টাকা স্বয়ংক্রিয়ভাবে লিঙ্ক হয়ে যাবে।',
          'Tap to launch PhonePe, Google Pay, Paytm, or any UPI app directly with pre-linked amount and payee.',
          'मोबाइल पर टैप करते ही PhonePe, Google Pay, Paytm या कोई भी UPI ऐप खुलेगा और राशि अपने आप जुड़ जाएगी।'
        )}
      </p>
    </div>
  );
};

import React, { useState } from 'react';
import { ChevronDown, ChevronUp, ShieldCheck } from 'lucide-react';
import type { Language } from '../types';
import { tr } from '../i18n';

interface IssuePolicyCardProps {
  language: Language;
  viewerRole?: 'customer' | 'shop_owner' | 'app_owner';
  defaultOpen?: boolean;
}

export const IssuePolicyCard: React.FC<IssuePolicyCardProps> = ({
  language,
  viewerRole = 'customer',
  defaultOpen = true,
}) => {
  const [open, setOpen] = useState(defaultOpen);

  return (
    <div className="bg-amber-50 dark:bg-slate-900 border-2 border-amber-300 dark:border-amber-700/80 rounded-2xl overflow-hidden shadow-sm">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="w-full px-4 py-3.5 flex items-start sm:items-center justify-between gap-3 text-left cursor-pointer bg-amber-100/70 dark:bg-amber-950/50 hover:bg-amber-100 dark:hover:bg-amber-950/70 transition-colors"
      >
        <div className="flex items-start sm:items-center gap-2.5 min-w-0 flex-1">
          <ShieldCheck className="w-5 h-5 text-amber-700 dark:text-amber-300 shrink-0 mt-0.5 sm:mt-0" />
          <span className="text-sm sm:text-base font-extrabold text-amber-950 dark:text-amber-100 leading-snug break-words">
            {tr(
              language,
              'অভিযোগ ও পেমেন্ট যাচাই নীতিমালা (Issue Policy)',
              'Issue & Payment Verification Policy',
              'शिकायत और पेमेंट सत्यापन नीति (Issue Policy)'
            )}
          </span>
        </div>
        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white/90 dark:bg-slate-800 border border-amber-300 dark:border-amber-700 text-xs font-bold text-amber-900 dark:text-amber-200 shrink-0">
          <span>
            {open ? tr(language, 'লুকান', 'Hide', 'छिपाएं') : tr(language, 'দেখুন', 'View', 'देखें')}
          </span>
          {open ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
        </span>
      </button>

      {open && (
        <div className="p-4 grid grid-cols-1 md:grid-cols-2 gap-3 text-slate-900 dark:text-slate-100">
          <div className="p-3.5 sm:p-4 rounded-xl bg-white dark:bg-slate-800/95 border border-amber-200 dark:border-amber-700/60 shadow-xs space-y-1.5">
            <p className="text-xs sm:text-sm font-extrabold text-amber-900 dark:text-amber-300 leading-snug">
              {tr(
                language,
                '১. দোকানদার ও অ্যাপ ওনারের দায়িত্ব',
                '1. Shop Owner vs App Owner Scope',
                '1. दुकानदार व ऐप ओनर का दायरा'
              )}
            </p>
            <p className="text-xs sm:text-[13px] leading-relaxed font-medium text-slate-800 dark:text-slate-100">
              {viewerRole === 'shop_owner'
                ? tr(
                    language,
                    'কাস্টমাররা দোকানদারকে শুধুমাত্র পেমেন্ট ও অর্ডার সংক্রান্ত অভিযোগ পাঠাতে পারেন। স্ট্রিম পাস, অ্যাকাউন্ট বা অ্যাপের অন্য সমস্যা সরাসরি অ্যাপ ওনারের কাছে যায়।',
                    'Customers can only send Payment and Order issues to Shop Owners. Stream Pass, account, or platform issues go directly to the App Owner.',
                    'ग्राहक दुकानदार को केवल पेमेंट और ऑर्डर की शिकायतें भेज सकते हैं। बाकी समस्याएं सीधे ऐप ओनर के पास जाती हैं।'
                  )
                : viewerRole === 'app_owner'
                ? tr(
                    language,
                    'দোকানদার শুধুমাত্র তার দোকানের পেমেন্ট ও অর্ডার অভিযোগ দেখেন ও সমাধান করেন। অ্যাপ ওনার সবার সব অভিযোগ (স্ট্রিম পাস, পেমেন্ট, অর্ডার, লগইন, বাগ ও দোকান সংক্রান্ত) যাচাই ও সমাধান করেন।',
                    'Shop Owners handle only Payment and Order issues for their shop. The App Owner oversees and resolves all issues across Stream Pass, payments, orders, accounts, and technical tickets.',
                    'दुकानदार केवल अपनी दुकान के पेमेंट व ऑर्डर टिकट देखते हैं। ऐप ओनर सभी उपयोगकर्ताओं और दुकानदारों की हर शिकायत की जांच व समाधान करते हैं।'
                  )
                : tr(
                    language,
                    'দোকানদারের কাছে শুধুমাত্র পেমেন্ট ও অর্ডার সংক্রান্ত অভিযোগ পাঠানো যাবে। স্ট্রিম পাস, অ্যাকাউন্ট বা অ্যাপের অন্য সমস্যার জন্য অ্যাপ ওনারকে অভিযোগ পাঠান।',
                    'Only Payment and Order complaints can be sent to a Shop Owner. For Stream Pass, account, or app issues, select App Owner.',
                    'दुकानदार को केवल पेमेंट और ऑर्डर संबंधी शिकायत भेजी जा सकती है। स्ट्रीम पास या ऐप समस्या के लिए ऐप ओनर चुनें।'
                  )}
            </p>
          </div>

          <div className="p-3.5 sm:p-4 rounded-xl bg-white dark:bg-slate-800/95 border border-amber-200 dark:border-amber-700/60 shadow-xs space-y-1.5">
            <p className="text-xs sm:text-sm font-extrabold text-amber-900 dark:text-amber-300 leading-snug">
              {tr(
                language,
                '২. রসিদ ও Transaction ID / UTR যাচাই',
                '2. Receipt & UTR Verification',
                '2. रसीद व UTR सत्यापन'
              )}
            </p>
            <p className="text-xs sm:text-[13px] leading-relaxed font-medium text-slate-800 dark:text-slate-100">
              {tr(
                language,
                'পেমেন্ট অভিযোগে আসল পেমেন্ট রসিদ বা সঠিক Transaction ID / UTR দেওয়া বাধ্যতামূলক। ব্যাংক, UPI বা Razorpay লেজারে যাচাই না করে কোনো পেমেন্ট অটো-অ্যাপ্রুভ হবে না।',
                'Payment tickets require an authentic receipt or valid Transaction ID / UTR. Neither Shop Owners nor the App Owner auto-approve without bank/UPI/Razorpay ledger verification.',
                'पेमेंट शिकायत में असली रसीद या सही Transaction ID / UTR देना जरूरी है। बैंक/UPI मिलान के बिना कोई पेमेंट स्वीकृत नहीं होगा।'
              )}
            </p>
          </div>

          <div className="p-3.5 sm:p-4 rounded-xl bg-white dark:bg-slate-800/95 border border-amber-200 dark:border-amber-700/60 shadow-xs space-y-1.5">
            <p className="text-xs sm:text-sm font-extrabold text-amber-900 dark:text-amber-300 leading-snug">
              {tr(
                language,
                '৩. স্ট্যাটাস, উত্তর ও স্বয়ংক্রিয় Gmail আপডেট',
                '3. Status, Replies & Gmail Alerts',
                '3. स्टेटस, उत्तर व Gmail अलर्ट'
              )}
            </p>
            <p className="text-xs sm:text-[13px] leading-relaxed font-medium text-slate-800 dark:text-slate-100">
              {tr(
                language,
                'প্রতিটি টিকেট Pending → In Review → Resolved/Rejected ধাপে আপডেট হয়। দোকানদার বা অ্যাপ ওনার স্ট্যাটাস বদলালে বা উত্তর লিখলে স্বয়ংক্রিয়ভাবে অভিযোগকারীর Gmail-এ নোটিফিকেশন যায়।',
                'Every ticket updates through Pending → In Review → Resolved/Rejected. Whenever a Shop Owner or App Owner updates the status or replies, a Gmail alert is emailed automatically.',
                'हर टिकट Pending → In Review → Resolved/Rejected चरणों से गुजरता है। दुकानदार या ऐप ओनर द्वारा उत्तर देने पर Gmail पर सूचना स्वतः जाती है।'
              )}
            </p>
          </div>

          <div className="p-3.5 sm:p-4 rounded-xl bg-white dark:bg-slate-800/95 border border-amber-200 dark:border-amber-700/60 shadow-xs space-y-1.5">
            <p className="text-xs sm:text-sm font-extrabold text-amber-900 dark:text-amber-300 leading-snug">
              {tr(
                language,
                '৪. ৩ দিনের রিফান্ড ও ভুয়া প্রমাণ নীতি',
                '4. 3-Day Refund & Fraud Policy',
                '4. 3-दिन रिफंड व गलत प्रमाण नीति'
              )}
            </p>
            <p className="text-xs sm:text-[13px] leading-relaxed font-medium text-slate-800 dark:text-slate-100">
              {tr(
                language,
                'UPI পেমেন্ট করা অর্ডার ক্যানসেল/রিটার্ন হলে ৩ দিনের মধ্যে রিফান্ড প্রযোজ্য। ভুয়া UTR বা জাল রসিদ দিলে টিকেট সরাসরি বাতিল (Rejected) করা হবে এবং সমাধানের পর টিকেট ডিলিট করা যাবে।',
                'Cancelled or returned UPI orders are covered by the 3-day refund policy. Fake UTRs or tampered proofs are strictly rejected, and closed tickets can be deleted after resolution.',
                'कैंसल/रिटर्न किए गए UPI ऑर्डर पर 3-दिन का रिफंड नियम लागू है। फर्जी UTR या नकली रसीद तुरंत अस्वीकृत कर दी जाएगी।'
              )}
            </p>
          </div>
        </div>
      )}
    </div>
  );
};

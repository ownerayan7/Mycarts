import React, { useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  HelpCircle,
  Image as ImageIcon,
  Loader2,
  Upload,
  X,
  CreditCard,
  Send,
  FileText,
  Sparkles,
} from 'lucide-react';
import type { Language, UserProfile, IssueCategory, AppIssueTicket } from '../types';
import { tr } from '../i18n';
import { extractPaymentDetailsFromImage, submitAppIssue } from '../services/firestoreDb';

interface IssueReportModalProps {
  isOpen: boolean;
  onClose: () => void;
  currentUser: UserProfile;
  language: Language;
  onSubmitted?: (ticket: AppIssueTicket) => void;
  defaultCategory?: IssueCategory;
  defaultOrderId?: string;
  defaultUtr?: string;
  defaultAmount?: number;
}

export const IssueReportModal: React.FC<IssueReportModalProps> = ({
  isOpen,
  onClose,
  currentUser,
  language,
  onSubmitted,
  defaultCategory = 'payment',
  defaultOrderId = '',
  defaultUtr = '',
  defaultAmount = 0,
}) => {
  const [category, setCategory] = useState<IssueCategory>(defaultCategory);
  const [subject, setSubject] = useState('');
  const [description, setDescription] = useState('');
  const [userEmail, setUserEmail] = useState(currentUser.email || '');
  const [userMobile, setUserMobile] = useState(currentUser.mobile || '');
  const [userName, setUserName] = useState(currentUser.name || '');

  // Payment specific fields
  const [paymentProofUrl, setPaymentProofUrl] = useState('');
  const [extractedUtr, setExtractedUtr] = useState(defaultUtr);
  const [paymentAmount, setPaymentAmount] = useState<string>(
    defaultAmount > 0 ? String(defaultAmount) : ''
  );
  const [paymentApp, setPaymentApp] = useState('UPI');
  const [orderId, setOrderId] = useState(defaultOrderId);

  // States
  const [isExtracting, setIsExtracting] = useState(false);
  const [extractSuccessMsg, setExtractSuccessMsg] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState('');
  const [submittedTicket, setSubmittedTicket] = useState<AppIssueTicket | null>(null);

  if (!isOpen) return null;

  const handleImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setIsExtracting(true);
    setExtractSuccessMsg('');
    setSubmitError('');

    try {
      // Read data URL for preview & upload
      const reader = new FileReader();
      reader.onload = async () => {
        const dataUrl = String(reader.result || '');
        setPaymentProofUrl(dataUrl);

        try {
          const result = await extractPaymentDetailsFromImage(file);
          if (result.utr) {
            setExtractedUtr(result.utr);
          }
          if (result.amount > 0) {
            setPaymentAmount(String(result.amount));
          }
          if (result.paymentApp) {
            setPaymentApp(result.paymentApp);
          }
          setExtractSuccessMsg(
            result.utr
              ? `✓ ${tr(language, 'স্ক্রিনশট থেকে UTR পাওয়া গেছে:', 'Extracted UTR from screenshot:', 'स्क्रीनशॉट से UTR मिला:')} ${result.utr}${result.amount > 0 ? ` (₹${result.amount})` : ''}`
              : tr(language, 'ছবি আপলোড হয়েছে। অনুগ্রহ করে UTR নম্বরটি নিচে লিখুন।', 'Image uploaded. Please verify or enter 12-digit UTR below.', 'फोटो अपलोड हो गई। कृपया नीचे 12-अंकों का UTR दर्ज करें।')
          );
        } catch {
          setExtractSuccessMsg(
            tr(language, 'ছবি আপলোড হয়েছে। UTR নম্বরটি যাচাই করে নিন।', 'Image uploaded. Please verify UTR number.', 'फोटो अपलोड हो गई। UTR नंबर चेक कर लें।')
          );
        } finally {
          setIsExtracting(false);
        }
      };
      reader.readAsDataURL(file);
    } catch {
      setIsExtracting(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!subject.trim()) {
      setSubmitError(tr(language, 'বিষয় উল্লেখ করুন', 'Please enter a subject', 'कृपया विषय दर्ज करें'));
      return;
    }
    if (!description.trim()) {
      setSubmitError(tr(language, 'সমস্যার বিস্তারিত বিবরণ দিন', 'Please describe your issue', 'कृपया समस्या का विवरण दें'));
      return;
    }
    if (!userEmail.trim()) {
      setSubmitError(tr(language, 'আপনার Gmail ঠিকানা দিন', 'Please provide your email address', 'कृपया ईमेल पता दें'));
      return;
    }

    if (category === 'payment' && !paymentProofUrl && !extractedUtr.trim()) {
      setSubmitError(
        tr(
          language,
          'পেমেন্ট সংক্রান্ত সমস্যার জন্য পেমেন্ট প্রুফ (স্ক্রিনশট) অথবা ১২ সংখ্যার UTR প্রয়োজন।',
          'For payment issues, please upload a payment screenshot or provide the 12-digit UTR.',
          'पेमेंट संबंधी समस्या के लिए पेमेंट स्क्रीनशॉट या 12 अंकों का UTR आवश्यक है।'
        )
      );
      return;
    }

    setIsSubmitting(true);
    setSubmitError('');

    try {
      const ticket = await submitAppIssue({
        userId: currentUser.id,
        userName: userName.trim() || currentUser.name || 'User',
        userEmail: userEmail.trim(),
        userMobile: userMobile.trim(),
        userRole: currentUser.role,
        category,
        subject: subject.trim(),
        description: description.trim(),
        paymentProofUrl: paymentProofUrl || undefined,
        extractedUtr: extractedUtr.trim() || undefined,
        paymentAmount: Number(paymentAmount) || 0,
        paymentApp: paymentApp || undefined,
        orderId: orderId.trim() || undefined,
      });

      setSubmittedTicket(ticket);
      if (onSubmitted) onSubmitted(ticket);
    } catch (err: any) {
      setSubmitError(err?.message || tr(language, 'জমা দেওয়া যায়নি, আবার চেষ্টা করুন।', 'Failed to submit, please try again.', 'सबमिट नहीं हो सका, पुनः प्रयास करें।'));
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/60 backdrop-blur-sm overflow-y-auto">
      <div className="relative w-full max-w-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-2xl overflow-hidden my-auto animate-in fade-in zoom-in-95 duration-200">
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-4 bg-gradient-to-r from-blue-600 to-indigo-700 text-white">
          <div className="flex items-center gap-2.5">
            <div className="p-2 bg-white/15 rounded-xl backdrop-blur-sm">
              <HelpCircle className="w-5 h-5 text-white" />
            </div>
            <div>
              <h3 className="font-bold text-base sm:text-lg leading-tight">
                {tr(language, 'সমস্যা বা অভিযোগ জানান (App Owner Support)', 'Report an Issue (App Owner Helpdesk)', 'समस्या या शिकायत दर्ज करें (App Owner)')}
              </h3>
              <p className="text-xs text-blue-100">
                {tr(language, 'সরাসরি অ্যাপ মালিকের কাছে যাবে ও Gmail-এ নোটিফিকেশন আসবে', 'Sent directly to App Owner with Gmail updates', 'सीधे ऐप ओनर को भेजा जाएगा व Gmail पर अपडेट मिलेगा')}
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 text-white/80 hover:text-white hover:bg-white/10 rounded-lg transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Content */}
        <div className="p-5 max-h-[80vh] overflow-y-auto">
          {submittedTicket ? (
            <div className="py-6 text-center space-y-4">
              <div className="w-16 h-16 bg-emerald-100 dark:bg-emerald-950/60 text-emerald-600 dark:text-emerald-400 rounded-full flex items-center justify-center mx-auto">
                <CheckCircle2 className="w-10 h-10" />
              </div>
              <div>
                <h4 className="text-lg font-bold text-slate-900 dark:text-white">
                  {tr(language, 'আপনার অভিযোগ সফলভাবে জমা হয়েছে!', 'Ticket Submitted Successfully!', 'आपकी शिकायत सफलतापूर्वक दर्ज हो गई!')}
                </h4>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                  Ticket ID: <span className="font-mono font-bold text-blue-600">#{submittedTicket.id.slice(0, 8)}</span>
                </p>
              </div>

              <div className="p-4 bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 rounded-xl text-left text-xs space-y-2 text-slate-700 dark:text-slate-300">
                <p>
                  <strong>{tr(language, 'বিষয়:', 'Subject:', 'विषय:')}</strong> {submittedTicket.subject}
                </p>
                {submittedTicket.extractedUtr && (
                  <p>
                    <strong>{tr(language, 'UTR / ট্রানজ্যাকশন:', 'UTR / Ref:', 'UTR / ट्रांजैक्शन:')}</strong>{' '}
                    <span className="font-mono">{submittedTicket.extractedUtr}</span>
                  </p>
                )}
                <p>
                  <strong>{tr(language, 'স্ট্যাটাস:', 'Status:', 'स्थिति:')}</strong>{' '}
                  <span className="px-2 py-0.5 bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300 font-bold rounded">
                    PENDING REVIEW
                  </span>
                </p>
                <p className="text-[11px] text-slate-500 pt-1 border-t border-slate-200 dark:border-slate-700">
                  {tr(
                    language,
                    'অ্যাপ ওনার বিষয়টি যাচাই করে সমাধান জানালে আপনার জিমেইলে বার্তা চলে যাবে এবং আপনার প্রোফাইলের ট্র্যাকার সেকশনেও দেখা যাবে।',
                    'The App Owner will review this ticket and notify your Gmail once resolved. You can also track status in your Account.',
                    'ऐप ओनर इसकी जांच करके हल बताएंगे तो आपके Gmail पर मैसेज जाएगा और अकाउंट ट्रैकर में भी दिखेगा।'
                  )}
                </p>
              </div>

              <button
                type="button"
                onClick={onClose}
                className="w-full py-2.5 bg-blue-600 hover:bg-blue-700 text-white font-bold rounded-xl cursor-pointer text-sm shadow-md"
              >
                {tr(language, 'ঠিক আছে, বন্ধ করুন', 'Done & Close', 'ठीक है, बंद करें')}
              </button>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-4">
              {submitError && (
                <div className="p-3 bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 rounded-xl text-red-700 dark:text-red-300 text-xs flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>{submitError}</span>
                </div>
              )}

              {/* Category selector */}
              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5">
                  {tr(language, 'সমস্যার ধরন বেছে নিন:', 'Select Issue Category:', 'समस्या का प्रकार चुनें:')}
                </label>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                  {[
                    { id: 'payment', label: tr(language, '💳 পেমেন্ট সংক্রান্ত', '💳 Payment Issue', '💳 पेमेंट समस्या') },
                    { id: 'streaming', label: tr(language, '🎬 স্ট্রিম পাস', '🎬 Stream Pass', '🎬 स्ट्रीम पास') },
                    { id: 'shop_order', label: tr(language, '🛍️ অর্ডার ও দোকান', '🛍️ Shop / Order', '🛍️ ऑर्डर व दुकान') },
                    { id: 'account_login', label: tr(language, '👤 অ্যাকাউন্ট / লগইন', '👤 Account / Login', '👤 अकाउंट / लॉगिन') },
                    { id: 'bug_technical', label: tr(language, '⚙️ অ্যাপে সমস্যা', '⚙️ Technical Bug', '⚙️ तकनीकी समस्या') },
                    { id: 'general', label: tr(language, '💬 অন্যান্য প্রশ্ন', '💬 Other / Feedback', '💬 अन्य सुझाव') },
                  ].map((cat) => (
                    <button
                      key={cat.id}
                      type="button"
                      onClick={() => {
                        setCategory(cat.id as IssueCategory);
                        setSubmitError('');
                      }}
                      className={`px-2.5 py-2 text-xs font-semibold rounded-xl border text-left transition-all cursor-pointer ${
                        category === cat.id
                          ? 'bg-blue-50 dark:bg-blue-950/60 border-blue-600 text-blue-700 dark:text-blue-300 ring-2 ring-blue-500/20'
                          : 'bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:border-slate-300'
                      }`}
                    >
                      {cat.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Payment Proof Section (Required for payment issues) */}
              {category === 'payment' && (
                <div className="p-3.5 bg-blue-50/60 dark:bg-blue-950/30 border border-blue-200 dark:border-blue-900 rounded-xl space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-blue-900 dark:text-blue-200 flex items-center gap-1.5">
                      <CreditCard className="w-4 h-4 text-blue-600" />
                      {tr(language, 'পেমেন্ট প্রুফ / স্ক্রিনশট আপলোড (স্বয়ংক্রিয় UTR)', 'Payment Proof Screenshot (Auto-extract UTR)', 'पेमेंट स्क्रीनशॉट अपलोड (ऑटो UTR)')}
                    </span>
                    <span className="text-[10px] font-semibold bg-blue-100 text-blue-800 dark:bg-blue-900/60 dark:text-blue-300 px-1.5 py-0.5 rounded flex items-center gap-1">
                      <Sparkles className="w-3 h-3" /> AI OCR
                    </span>
                  </div>

                  <div className="flex flex-col sm:flex-row gap-3 items-center">
                    <label className="flex-1 w-full flex items-center justify-center gap-2 p-3 border-2 border-dashed border-blue-300 dark:border-blue-800 hover:border-blue-500 rounded-xl bg-white dark:bg-slate-800/80 cursor-pointer transition-colors group">
                      <input
                        type="file"
                        accept="image/*"
                        onChange={handleImageUpload}
                        disabled={isExtracting}
                        className="hidden"
                      />
                      {isExtracting ? (
                        <>
                          <Loader2 className="w-4 h-4 animate-spin text-blue-600" />
                          <span className="text-xs font-bold text-blue-600">
                            {tr(language, 'AI স্ক্রিনশট থেকে UTR বের করছে...', 'AI extracting UTR from screenshot...', 'AI स्क्रीनशॉट से UTR निकाल रहा है...')}
                          </span>
                        </>
                      ) : (
                        <>
                          <Upload className="w-4 h-4 text-blue-600 group-hover:scale-110 transition-transform" />
                          <span className="text-xs font-bold text-slate-700 dark:text-slate-300">
                            {paymentProofUrl
                              ? tr(language, 'নতুন ছবি বদলাতে ক্লিক করুন', 'Change Screenshot', 'स्क्रीनशॉट बदलें')
                              : tr(language, 'পেমেন্ট স্ক্রিনশট বা রসিদ আপলোড করুন', 'Upload Payment Screenshot / Receipt', 'पेमेंट स्क्रीनशॉट अपलोड करें')}
                          </span>
                        </>
                      )}
                    </label>

                    {paymentProofUrl && (
                      <div className="relative w-16 h-16 shrink-0 rounded-lg overflow-hidden border border-slate-300 dark:border-slate-700 bg-slate-100">
                        <img src={paymentProofUrl} alt="Payment Proof" className="w-full h-full object-cover" />
                        <button
                          type="button"
                          onClick={() => {
                            setPaymentProofUrl('');
                            setExtractSuccessMsg('');
                          }}
                          className="absolute top-0 right-0 p-0.5 bg-black/70 text-white rounded-bl cursor-pointer"
                        >
                          <X className="w-3 h-3" />
                        </button>
                      </div>
                    )}
                  </div>

                  {extractSuccessMsg && (
                    <p className="text-xs font-semibold text-emerald-700 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950/40 p-2 rounded-lg border border-emerald-200 dark:border-emerald-900">
                      {extractSuccessMsg}
                    </p>
                  )}

                  {/* Auto-filled details from Screenshot */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
                    <div>
                      <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-400 mb-1">
                        {tr(language, '১২ সংখ্যার UTR নম্বর:', '12-digit UTR Number:', '12 अंकों का UTR नंबर:')}
                      </label>
                      <input
                        type="text"
                        value={extractedUtr}
                        onChange={(e) => setExtractedUtr(e.target.value.replace(/[^a-zA-Z0-9]/g, ''))}
                        placeholder="123456789012"
                        className="w-full px-3 py-1.5 text-xs font-mono bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-400 mb-1">
                        {tr(language, 'টাকার পরিমাণ (₹):', 'Amount Paid (₹):', 'भुगतान राशि (₹):')}
                      </label>
                      <input
                        type="number"
                        value={paymentAmount}
                        onChange={(e) => setPaymentAmount(e.target.value)}
                        placeholder="e.g. 250"
                        className="w-full px-3 py-1.5 text-xs font-mono bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg"
                      />
                    </div>
                  </div>
                </div>
              )}

              {/* Subject */}
              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                  {tr(language, 'অভিযোগের শিরোনাম / বিষয় *', 'Issue Subject / Title *', 'समस्या का शीर्षक / विषय *')}
                </label>
                <input
                  type="text"
                  required
                  value={subject}
                  onChange={(e) => setSubject(e.target.value)}
                  placeholder={
                    category === 'payment'
                      ? tr(language, 'যেমন: কিউআর স্ক্যান করে পেমেন্ট করেছি কিন্তু কোড পাইনি', 'e.g., Paid via QR code but did not receive stream code', 'उदा: QR स्कैन कर पेमेंट किया पर कोड नहीं मिला')
                      : tr(language, 'যেমন: অ্যাপে অর্ডার আপডেট হচ্ছে না', 'e.g., Issue with order update', 'उदा: ऐप में आर्डर संबंधी समस्या')
                  }
                  className="w-full px-3.5 py-2 text-xs bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white"
                />
              </div>

              {/* Description */}
              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                  {tr(language, 'বিস্তারিত বিবরণ *', 'Detailed Description *', 'विस्तृत विवरण *')}
                </label>
                <textarea
                  required
                  rows={3}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder={tr(
                    language,
                    'কী সমস্যা হয়েছে বিস্তারিত লিখুন যাতে অ্যাপ ওনার দ্রুত সমাধান করতে পারেন...',
                    'Please describe what happened in detail so the App Owner can resolve it quickly...',
                    'विस्तार से बताएं ताकि ऐप ओनर तुरंत हल निकाल सकें...'
                  )}
                  className="w-full px-3.5 py-2 text-xs bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white resize-none"
                />
              </div>

              {/* Contact info */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-400 mb-1">
                    {tr(language, 'আপনার Gmail (সমাধান এই মেলে যাবে) *', 'Your Gmail (Updates sent here) *', 'आपका Gmail (अपडेट यहाँ जाएगा) *')}
                  </label>
                  <input
                    type="email"
                    required
                    value={userEmail}
                    onChange={(e) => setUserEmail(e.target.value)}
                    placeholder="your@gmail.com"
                    className="w-full px-3 py-1.5 text-xs bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-400 mb-1">
                    {tr(language, 'মোবাইল নম্বর', 'Mobile Number', 'मोबाइल नंबर')}
                  </label>
                  <input
                    type="tel"
                    value={userMobile}
                    onChange={(e) => setUserMobile(e.target.value)}
                    placeholder="10-digit mobile"
                    className="w-full px-3 py-1.5 text-xs bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white"
                  />
                </div>
              </div>

              {/* Submit Buttons */}
              <div className="pt-2 flex items-center justify-end gap-2.5">
                <button
                  type="button"
                  onClick={onClose}
                  className="px-4 py-2 text-xs font-bold text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-xl cursor-pointer"
                >
                  {tr(language, 'বাতিল', 'Cancel', 'रद्द करें')}
                </button>
                <button
                  type="submit"
                  disabled={isSubmitting || isExtracting}
                  className="inline-flex items-center gap-1.5 px-5 py-2 bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-700 hover:to-indigo-700 text-white font-bold text-xs rounded-xl shadow-md cursor-pointer disabled:opacity-50"
                >
                  {isSubmitting ? (
                    <>
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      <span>{tr(language, 'জমা হচ্ছে...', 'Submitting...', 'जमा हो रहा है...')}</span>
                    </>
                  ) : (
                    <>
                      <Send className="w-3.5 h-3.5" />
                      <span>{tr(language, 'অভিযোগ পাঠান', 'Submit Issue', 'शिकायत भेजें')}</span>
                    </>
                  )}
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  );
};

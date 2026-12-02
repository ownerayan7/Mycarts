import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  HelpCircle,
  Loader2,
  Upload,
  X,
  CreditCard,
  Send,
  Sparkles,
  Store,
  ShieldCheck,
  RefreshCw,
} from 'lucide-react';
import type { Language, UserProfile, IssueCategory, AppIssueTicket, Shop } from '../types';
import { tr } from '../i18n';
import { extractPaymentDetailsFromImage, submitAppIssue } from '../services/firestoreDb';
import { compressMediaForCloud } from '../utils/imageCompress';

interface IssueReportModalProps {
  isOpen: boolean;
  onClose: () => void;
  currentUser: UserProfile;
  language: Language;
  onSubmitted?: (ticket: AppIssueTicket) => void;
  shops?: Shop[];
  defaultCategory?: IssueCategory;
  defaultOrderId?: string;
  defaultUtr?: string;
  defaultAmount?: number;
  defaultTargetRole?: 'app_owner' | 'shop_owner';
  defaultShopId?: string;
  defaultShopName?: string;
}

export const IssueReportModal: React.FC<IssueReportModalProps> = ({
  isOpen,
  onClose,
  currentUser,
  language,
  onSubmitted,
  shops = [],
  defaultCategory = 'payment',
  defaultOrderId = '',
  defaultUtr = '',
  defaultAmount = 0,
  defaultTargetRole,
  defaultShopId = '',
  defaultShopName = '',
}) => {
  const [category, setCategory] = useState<IssueCategory>(defaultCategory);
  const [targetRole, setTargetRole] = useState<'app_owner' | 'shop_owner'>(
    defaultTargetRole || (defaultShopId ? 'shop_owner' : 'app_owner')
  );
  const [selectedShopId, setSelectedShopId] = useState(defaultShopId);
  const [subject, setSubject] = useState('');
  const [description, setDescription] = useState('');
  const [userEmail, setUserEmail] = useState(currentUser.email || '');
  const [userMobile, setUserMobile] = useState(currentUser.mobile || '');

  // Payment specific fields
  const [paymentProofUrl, setPaymentProofUrl] = useState('');
  const [extractedUtr, setExtractedUtr] = useState(defaultUtr);
  const [paymentAmount, setPaymentAmount] = useState<string>(
    defaultAmount > 0 ? String(defaultAmount) : ''
  );
  const [paymentDate, setPaymentDate] = useState('');
  const [paymentTime, setPaymentTime] = useState('');
  const [paymentApp, setPaymentApp] = useState('');
  const [payeeName, setPayeeName] = useState('');
  const [payerName, setPayerName] = useState('');
  const [receiptStatus, setReceiptStatus] = useState('');
  const [orderId, setOrderId] = useState(defaultOrderId);
  const [rawTextSummary, setRawTextSummary] = useState('');
  const [lastUploadedFile, setLastUploadedFile] = useState<File | null>(null);

  // States
  const [isExtracting, setIsExtracting] = useState(false);
  const [extractStatus, setExtractStatus] = useState<{
    type: 'success' | 'warning' | 'error';
    msg: string;
  } | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState('');
  const [submittedTicket, setSubmittedTicket] = useState<AppIssueTicket | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    const resolvedTarget = defaultTargetRole || (defaultShopId ? 'shop_owner' : 'app_owner');
    const safeCategory =
      resolvedTarget === 'shop_owner' && defaultCategory !== 'payment' && defaultCategory !== 'shop_order'
        ? 'shop_order'
        : defaultCategory;
    setCategory(safeCategory);
    setTargetRole(resolvedTarget);
    setSelectedShopId(defaultShopId);
    setOrderId(defaultOrderId);
    setExtractedUtr(defaultUtr);
    setPaymentAmount(defaultAmount > 0 ? String(defaultAmount) : '');
    setPaymentProofUrl('');
    setPaymentDate('');
    setPaymentTime('');
    setPaymentApp('');
    setPayeeName('');
    setPayerName('');
    setReceiptStatus('');
    setRawTextSummary('');
    setLastUploadedFile(null);
    setExtractStatus(null);
    setSubject('');
    setDescription('');
    setUserEmail(currentUser.email || '');
    setUserMobile(currentUser.mobile || '');
    setSubmitError('');
    setSubmittedTicket(null);
  }, [
    isOpen,
    defaultCategory,
    defaultTargetRole,
    defaultShopId,
    defaultOrderId,
    defaultUtr,
    defaultAmount,
    currentUser.email,
    currentUser.mobile,
  ]);

  if (!isOpen) return null;

  const showPaymentFields =
    category === 'payment' || category === 'streaming' || category === 'shop_order';

  const resolvedShopName =
    shops.find((s) => s.id === selectedShopId)?.name ||
    (selectedShopId === defaultShopId ? defaultShopName : '') ||
    '';

  const runReceiptOcr = async (source: File | string) => {
    setIsExtracting(true);
    setExtractStatus(null);
    setSubmitError('');

    try {
      const ocrResult = await extractPaymentDetailsFromImage(source);
      if (ocrResult.utr) setExtractedUtr(ocrResult.utr);
      if (ocrResult.amount > 0) setPaymentAmount(String(ocrResult.amount));
      if (ocrResult.paymentApp) setPaymentApp(ocrResult.paymentApp);
      if (ocrResult.date) setPaymentDate(ocrResult.date);
      if (ocrResult.time) setPaymentTime(ocrResult.time);
      if (ocrResult.payee) setPayeeName(ocrResult.payee);
      if (ocrResult.payer) setPayerName(ocrResult.payer);
      if (ocrResult.status) setReceiptStatus(ocrResult.status);
      if (ocrResult.orderId) setOrderId(ocrResult.orderId);
      if (ocrResult.rawTextSummary) setRawTextSummary(ocrResult.rawTextSummary);

      const parts = [
        ocrResult.utr ? `UTR: ${ocrResult.utr}` : '',
        ocrResult.amount > 0 ? `₹${ocrResult.amount}` : '',
        ocrResult.paymentApp ? ocrResult.paymentApp : '',
        ocrResult.payer ? `${tr(language, 'প্রেরক:', 'From:', 'से:')} ${ocrResult.payer}` : '',
        ocrResult.payee ? `${tr(language, 'প্রাপক:', 'To:', 'को:')} ${ocrResult.payee}` : '',
        ocrResult.status ? `${tr(language, 'স্ট্যাটাস:', 'Status:', 'स्थिति:')} ${ocrResult.status}` : '',
        ocrResult.date ? ocrResult.date : '',
        ocrResult.time ? ocrResult.time : '',
        ocrResult.orderId ? `ID: ${ocrResult.orderId}` : '',
      ].filter(Boolean);

      if (parts.length > 0) {
        setExtractStatus({
          type: 'success',
          msg: `✓ ${tr(language, 'রসিদ থেকে অটো-ডিটেক্ট হয়ে ফর্মে বসে গেছে:', 'Auto-detected & filled from receipt:', 'रसीद से ऑटो-डिटेक्ट होकर भर गया:')} ${parts.join(' • ')}`,
        });
      } else {
        setExtractStatus({
          type: 'warning',
          msg: tr(
            language,
            'ছবি আপলোড হয়েছে, তবে রসিদে স্পষ্ট পেমেন্ট টেক্সট পাওয়া যায়নি। নিচের ঘরে তথ্য যাচাই বা লিখে দিন।',
            'Image uploaded, but no clear payment details were found. Please fill or verify fields below.',
            'फ़ोटो अपलोड हो गई, लेकिन स्पष्ट पेमेंट विवरण नहीं मिला। कृपया नीचे विवरण भरें।'
          ),
        });
      }
    } catch (err: any) {
      setExtractStatus({
        type: 'error',
        msg:
          err?.message ||
          tr(
            language,
            'রসিদ অটো-স্ক্যান করতে সমস্যা হয়েছে। আবার স্ক্যান করুন বা নিচের ঘরে তথ্য লিখুন।',
            'Could not auto-scan receipt right now. Please tap Retry Scan or fill details below.',
            'रसीद ऑटो-स्कैन नहीं हो सकी। कृपया पुनः प्रयास करें या नीचे विवरण भरें।'
          ),
      });
    } finally {
      setIsExtracting(false);
    }
  };

  const handleImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setLastUploadedFile(file);
    setIsExtracting(true);
    setExtractStatus(null);
    setSubmitError('');

    const storagePromise = compressMediaForCloud(file, { maxDim: 960, maxChars: 240000 })
      .then((res) => res?.dataUrl || '')
      .catch(
        () =>
          new Promise<string>((resolve) => {
            const reader = new FileReader();
            reader.onload = () => resolve(String(reader.result || ''));
            reader.onerror = () => resolve('');
            reader.readAsDataURL(file);
          })
      );

    const [storedDataUrl] = await Promise.all([storagePromise, runReceiptOcr(file)]);
    if (storedDataUrl) {
      setPaymentProofUrl(storedDataUrl);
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
    if (targetRole === 'shop_owner' && !selectedShopId) {
      setSubmitError(
        tr(
          language,
          'অনুগ্রহ করে যে দোকানের বিরুদ্ধে অভিযোগ জানাতে চান সেই দোকানটি নির্বাচন করুন।',
          'Please select the shop for this complaint.',
          'कृपया वह दुकान चुनें जिसके लिए शिकायत भेजनी है।'
        )
      );
      return;
    }

    if (category === 'payment' && !paymentProofUrl && !extractedUtr.trim()) {
      setSubmitError(
        tr(
          language,
          'পেমেন্ট সংক্রান্ত সমস্যার জন্য পেমেন্ট রসিদ / স্ক্রিনশট অথবা Transaction ID / UTR দিন।',
          'For payment issues, please upload a payment receipt screenshot or enter the Transaction ID / UTR.',
          'पेमेंट संबंधी समस्या के लिए पेमेंट रसीद या Transaction ID / UTR दर्ज करें।'
        )
      );
      return;
    }

    setIsSubmitting(true);
    setSubmitError('');

    try {
      const normalizedUtr = extractedUtr.trim();
      const ticket = await submitAppIssue({
        userId: currentUser.id,
        userName: currentUser.name || 'User',
        userEmail: userEmail.trim(),
        userMobile: userMobile.trim(),
        userPin: currentUser.pinCode || undefined,
        userArea: currentUser.areaName || undefined,
        userAddress: currentUser.address || undefined,
        userRole: currentUser.role,
        targetRole,
        shopId: targetRole === 'shop_owner' ? selectedShopId : undefined,
        shopName: targetRole === 'shop_owner' ? resolvedShopName || undefined : undefined,
        category,
        subject: subject.trim(),
        description: description.trim(),
        paymentProofUrl: paymentProofUrl || undefined,
        extractedUtr: normalizedUtr || undefined,
        utr: normalizedUtr || undefined,
        paymentAmount: Number(paymentAmount) || 0,
        paymentDate: paymentDate.trim() || undefined,
        paymentTime: paymentTime.trim() || undefined,
        paymentApp: paymentApp.trim() || undefined,
        payeeName: payeeName.trim() || undefined,
        payerName: payerName.trim() || undefined,
        receiptStatus: receiptStatus.trim() || undefined,
        orderId: orderId.trim() || undefined,
        rawTextSummary: rawTextSummary.trim() || undefined,
      });

      setSubmittedTicket(ticket);
      if (onSubmitted) onSubmitted(ticket);
    } catch (err: any) {
      setSubmitError(
        err?.message ||
          tr(
            language,
            'জমা দেওয়া যায়নি, আবার চেষ্টা করুন।',
            'Failed to submit, please try again.',
            'सबमिट नहीं हो सका, पुनः प्रयास करें।'
          )
      );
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
                {targetRole === 'shop_owner'
                  ? tr(language, 'দোকানদার ও অ্যাপ সাপোর্ট অভিযোগ', 'Report Issue to Shop Owner', 'दुकानदार को शिकायत भेजें')
                  : tr(language, 'সমস্যা বা অভিযোগ জানান (Support)', 'Report an Issue (Helpdesk)', 'समस्या या शिकायत दर्ज करें')}
              </h3>
              <p className="text-xs text-blue-100">
                {targetRole === 'shop_owner'
                  ? tr(
                      language,
                      'আপনার অভিযোগ সংশ্লিষ্ট দোকানদার ও অ্যাপ ওনার উভয়েই দেখতে পাবেন',
                      'Visible to both the selected Shop Owner and App Owner',
                      'दुकानदार और ऐप ओनर दोनों देख सकेंगे'
                    )
                  : tr(
                      language,
                      'সরাসরি অ্যাপ মালিকের কাছে যাবে ও Gmail-এ নোটিফিকেশন আসবে',
                      'Sent directly to App Owner with Gmail updates',
                      'सीधे ऐप ओनर को भेजा जाएगा व Gmail पर अपडेट मिलेगा'
                    )}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-white/80 hover:text-white hover:bg-white/10 rounded-lg transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Content */}
        <div className="p-5 max-h-[82vh] overflow-y-auto">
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
                  <strong>{tr(language, 'প্রাপক:', 'Sent To:', 'प्राप्तकर्ता:')}</strong>{' '}
                  {submittedTicket.targetRole === 'shop_owner'
                    ? `${submittedTicket.shopName || 'Shop Owner'} + App Owner`
                    : 'App Owner'}
                </p>
                <p>
                  <strong>{tr(language, 'বিষয়:', 'Subject:', 'विषय:')}</strong> {submittedTicket.subject}
                </p>
                {(submittedTicket.extractedUtr || submittedTicket.utr) && (
                  <p>
                    <strong>Transaction ID / UTR:</strong>{' '}
                    <span className="font-mono font-bold text-blue-600 dark:text-blue-400">
                      {submittedTicket.extractedUtr || submittedTicket.utr}
                    </span>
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
                    'সঠিক পেমেন্ট রসিদ ও Transaction ID / UTR যাচাই করে সমাধান জানালে আপনার Gmail-এ আপডেট যাবে এবং আপনার অ্যাকাউন্টেও দেখা যাবে।',
                    'Once verified and resolved, an update will be sent to your Gmail and shown in your Account tracker.',
                    'सत्यापन और समाधान के बाद आपके Gmail पर अपडेट भेजा जाएगा।'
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

              {/* Recipient Selector */}
              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5">
                  {tr(language, 'কার কাছে অভিযোগ পাঠাবেন?', 'Send Complaint / Issue To:', 'शिकायत किसे भेजें?')}
                </label>
                <div className="grid grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    onClick={() => setTargetRole('app_owner')}
                    className={`w-full min-h-[42px] px-3 py-2 text-xs font-bold rounded-xl border flex items-center justify-center gap-1.5 cursor-pointer transition-all ${
                      targetRole === 'app_owner'
                        ? 'bg-blue-50 dark:bg-blue-950/60 border-blue-600 text-blue-700 dark:text-blue-300 ring-2 ring-blue-500/20'
                        : 'bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300'
                    }`}
                  >
                    <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
                    <span className="truncate">{tr(language, 'অ্যাপ ওনার', 'App Owner', 'ऐप ओनर')}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setTargetRole('shop_owner');
                      if (category !== 'payment' && category !== 'shop_order') {
                        setCategory('shop_order');
                      }
                    }}
                    className={`w-full min-h-[42px] px-3 py-2 text-xs font-bold rounded-xl border flex items-center justify-center gap-1.5 cursor-pointer transition-all ${
                      targetRole === 'shop_owner'
                        ? 'bg-indigo-50 dark:bg-indigo-950/60 border-indigo-600 text-indigo-700 dark:text-indigo-300 ring-2 ring-indigo-500/20'
                        : 'bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300'
                    }`}
                  >
                    <Store className="w-3.5 h-3.5 shrink-0" />
                    <span className="truncate">{tr(language, 'দোকানদার', 'Shop Owner', 'दुकानदार')}</span>
                  </button>
                </div>

                {targetRole === 'shop_owner' && (
                  <div className="mt-2 space-y-1.5">
                    <select
                      value={selectedShopId}
                      onChange={(e) => setSelectedShopId(e.target.value)}
                      className="w-full px-3 py-2 text-xs bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white font-semibold"
                    >
                      <option value="">
                        {tr(language, '-- দোকান নির্বাচন করুন --', '-- Select Shop --', '-- दुकान चुनें --')}
                      </option>
                      {defaultShopId && !shops.some((s) => s.id === defaultShopId) && (
                        <option value={defaultShopId}>{defaultShopName || defaultShopId}</option>
                      )}
                      {shops.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.name} ({s.areaName}, PIN {s.pinCode})
                        </option>
                      ))}
                    </select>
                  </div>
                )}
              </div>

              {/* Category selector (Shop Owner only sees Payment & Order options) */}
              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5">
                  {targetRole === 'shop_owner'
                    ? tr(
                        language,
                        'দোকানদারকে জানানোর বিষয় বেছে নিন (পেমেন্ট / অর্ডার):',
                        'Select Topic for Shop Owner (Payment / Order):',
                        'दुकानदार के लिए विषय चुनें (पेमेंट / ऑर्डर):'
                      )
                    : tr(language, 'সমস্যার ধরন বেছে নিন:', 'Select Issue Category:', 'समस्या का प्रकार चुनें:')}
                </label>
                <div
                  className={
                    targetRole === 'shop_owner'
                      ? 'grid grid-cols-2 gap-2.5'
                      : 'grid grid-cols-2 sm:grid-cols-3 gap-2'
                  }
                >
                  {(targetRole === 'shop_owner'
                    ? [
                        { id: 'payment', label: tr(language, '💳 পেমেন্ট সংক্রান্ত', '💳 Payment Related', '💳 पेमेंट संबंधी') },
                        { id: 'shop_order', label: tr(language, '🛍️ অর্ডার সংক্রান্ত', '🛍️ Order Related', '🛍️ ऑर्डर संबंधी') },
                      ]
                    : [
                        { id: 'payment', label: tr(language, '💳 পেমেন্ট সংক্রান্ত', '💳 Payment Issue', '💳 पेमेंट समस्या') },
                        { id: 'streaming', label: tr(language, '🎬 স্ট্রিম পাস', '🎬 Stream Pass', '🎬 स्ट्रीम पास') },
                        { id: 'shop_order', label: tr(language, '🛍️ অর্ডার ও দোকান', '🛍️ Shop / Order', '🛍️ ऑर्डर व दुकान') },
                        { id: 'account_login', label: tr(language, '👤 অ্যাকাউন্ট / লগইন', '👤 Account / Login', '👤 अकाउंट / लॉगिन') },
                        { id: 'bug_technical', label: tr(language, '⚙️ অ্যাপে সমস্যা', '⚙️ Technical Bug', '⚙️ तकनीकी समस्या') },
                        { id: 'general', label: tr(language, '💬 অন্যান্য প্রশ্ন', '💬 Other / Feedback', '💬 अन्य सुझाव') },
                      ]
                  ).map((cat) => (
                    <button
                      key={cat.id}
                      type="button"
                      onClick={() => {
                        setCategory(cat.id as IssueCategory);
                        setSubmitError('');
                      }}
                      className={`w-full min-h-[42px] px-3 py-2 text-xs font-semibold rounded-xl border flex items-center justify-center text-center transition-all cursor-pointer ${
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

              {/* Payment Proof Section (Available for payment, streaming, shop_order) */}
              {showPaymentFields && (
                <div className="p-3.5 bg-blue-50/60 dark:bg-blue-950/30 border border-blue-200 dark:border-blue-900 rounded-xl space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-blue-900 dark:text-blue-200 flex items-center gap-1.5">
                      <CreditCard className="w-4 h-4 text-blue-600" />
                      {tr(
                        language,
                        'পেমেন্ট রসিদ আপলোড (অটো Transaction ID / UTR ও সময়)',
                        'Upload Payment Receipt (Auto-fill UTR, Amount & Time)',
                        'पेमेंट रसीद अपलोड (ऑटो UTR, राशि और समय)'
                      )}
                    </span>
                    <span className="text-[10px] font-semibold bg-blue-100 text-blue-800 dark:bg-blue-900/60 dark:text-blue-300 px-1.5 py-0.5 rounded flex items-center gap-1 shrink-0">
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
                            {tr(
                              language,
                              'রসিদ স্ক্যান করে Transaction ID / UTR বসানো হচ্ছে...',
                              'Scanning receipt to auto-fill Transaction ID / UTR...',
                              'रसीद स्कैन करके Transaction ID / UTR भरा जा रहा है...'
                            )}
                          </span>
                        </>
                      ) : (
                        <>
                          <Upload className="w-4 h-4 text-blue-600 group-hover:scale-110 transition-transform" />
                          <span className="text-xs font-bold text-slate-700 dark:text-slate-300">
                            {paymentProofUrl
                              ? tr(language, 'অন্য পেমেন্ট রসিদ দিন', 'Change Receipt Screenshot', 'स्क्रीनशॉट बदलें')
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
                            setLastUploadedFile(null);
                            setExtractStatus(null);
                          }}
                          className="absolute top-0 right-0 p-0.5 bg-black/70 text-white rounded-bl cursor-pointer"
                        >
                          <X className="w-3 h-3" />
                        </button>
                      </div>
                    )}
                  </div>

                  {extractStatus && (
                    <div
                      className={`text-xs font-semibold p-2.5 rounded-lg border flex flex-wrap items-center justify-between gap-2 ${
                        extractStatus.type === 'success'
                          ? 'text-emerald-800 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-900'
                          : extractStatus.type === 'warning'
                          ? 'text-amber-800 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/40 border-amber-200 dark:border-amber-900'
                          : 'text-red-800 dark:text-red-300 bg-red-50 dark:bg-red-950/40 border-red-200 dark:border-red-900'
                      }`}
                    >
                      <span className="flex-1 min-w-0 leading-relaxed">{extractStatus.msg}</span>
                      {(lastUploadedFile || paymentProofUrl) && !isExtracting && (
                        <button
                          type="button"
                          onClick={() => void runReceiptOcr(lastUploadedFile || paymentProofUrl)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-white dark:bg-slate-800 border border-current text-[11px] font-bold cursor-pointer shrink-0 hover:opacity-90"
                        >
                          <RefreshCw className="w-3 h-3" />
                          <span>{tr(language, 'আবার স্ক্যান করুন', 'Retry Scan', 'पुनः स्कैन')}</span>
                        </button>
                      )}
                    </div>
                  )}

                  {/* Auto-filled details from Receipt */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
                    <div>
                      <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-400 mb-1">
                        {tr(language, 'Transaction ID / UTR নম্বর:', 'Transaction ID / UTR Number:', 'Transaction ID / UTR नंबर:')}
                      </label>
                      <input
                        type="text"
                        value={extractedUtr}
                        onChange={(e) => setExtractedUtr(e.target.value.replace(/[^a-zA-Z0-9_-]/g, ''))}
                        placeholder=""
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
                        placeholder=""
                        className="w-full px-3 py-1.5 text-xs font-mono bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-400 mb-1">
                        {tr(language, 'পেমেন্টের তারিখ (Date):', 'Payment Date:', 'भुगतान तिथि:')}
                      </label>
                      <input
                        type="text"
                        value={paymentDate}
                        onChange={(e) => setPaymentDate(e.target.value)}
                        placeholder=""
                        className="w-full px-3 py-1.5 text-xs bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-400 mb-1">
                        {tr(language, 'পেমেন্টের সময় (Time):', 'Payment Time:', 'भुगतान समय:')}
                      </label>
                      <input
                        type="text"
                        value={paymentTime}
                        onChange={(e) => setPaymentTime(e.target.value)}
                        placeholder=""
                        className="w-full px-3 py-1.5 text-xs bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-400 mb-1">
                        {tr(language, 'পেমেন্ট অ্যাপ (UPI App):', 'Payment App:', 'पेमेंट ऐप:')}
                      </label>
                      <input
                        type="text"
                        value={paymentApp}
                        onChange={(e) => setPaymentApp(e.target.value)}
                        placeholder=""
                        className="w-full px-3 py-1.5 text-xs bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-400 mb-1">
                        {tr(language, 'কে পেমেন্ট করেছে (Paid By):', 'Paid By (Payer Name / UPI):', 'भुगतानकर्ता (Payer):')}
                      </label>
                      <input
                        type="text"
                        value={payerName}
                        onChange={(e) => setPayerName(e.target.value)}
                        placeholder=""
                        className="w-full px-3 py-1.5 text-xs bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-400 mb-1">
                        {tr(language, 'কাকে পেমেন্ট করা হয়েছে (Payee):', 'Paid To (Payee / Merchant):', 'प्राप्तकर्ता (Payee):')}
                      </label>
                      <input
                        type="text"
                        value={payeeName}
                        onChange={(e) => setPayeeName(e.target.value)}
                        placeholder=""
                        className="w-full px-3 py-1.5 text-xs bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-400 mb-1">
                        {tr(language, 'পেমেন্ট স্ট্যাটাস (Status):', 'Payment Status:', 'भुगतान स्थिति:')}
                      </label>
                      <input
                        type="text"
                        value={receiptStatus}
                        onChange={(e) => setReceiptStatus(e.target.value)}
                        placeholder=""
                        className="w-full px-3 py-1.5 text-xs font-semibold bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-700 dark:text-slate-300"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-400 mb-1">
                        {tr(language, 'অর্ডার / পাস ID (যদি থাকে):', 'Order / Pass ID (optional):', 'ऑर्डर / पास ID:')}
                      </label>
                      <input
                        type="text"
                        value={orderId}
                        onChange={(e) => setOrderId(e.target.value)}
                        placeholder=""
                        className="w-full px-3 py-1.5 text-xs font-mono bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg"
                      />
                    </div>
                  </div>

                  <p className="text-[11px] text-blue-800 dark:text-blue-300 bg-blue-100/70 dark:bg-blue-900/40 px-2.5 py-1.5 rounded-lg">
                    {tr(
                      language,
                      'নীতি: সঠিক Transaction ID / UTR ও আসল পেমেন্ট রসিদ ছাড়া কোনো পেমেন্ট অটো-অ্যাপ্রুভ হবে না।',
                      'Policy: Payments cannot be approved without a verified Transaction ID / UTR and authentic receipt.',
                      'नीति: सही Transaction ID / UTR और असली रसीद के बिना पेमेंट स्वीकृत नहीं होगा।'
                    )}
                  </p>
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
                      ? tr(language, 'পেমেন্ট সমস্যার বিষয় লিখুন', 'Enter payment issue subject', 'पेमेंट समस्या का विषय लिखें')
                      : tr(language, 'সমস্যার বিষয় লিখুন', 'Enter issue subject', 'समस्या का विषय लिखें')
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
                    'কী সমস্যা হয়েছে বিস্তারিত লিখুন যাতে অ্যাপ ওনার বা দোকানদার দ্রুত সমাধান করতে পারেন...',
                    'Please describe what happened in detail for quick resolution...',
                    'विस्तार से बताएं ताकि तुरंत हल निकल सके...'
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
                    placeholder=""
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
                    placeholder=""
                    className="w-full px-3 py-1.5 text-xs bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white"
                  />
                </div>
              </div>

              {/* Issue Policy Reminder */}
              <div className="p-3.5 rounded-xl bg-amber-50 dark:bg-amber-950/50 border border-amber-300 dark:border-amber-700 text-xs text-amber-950 dark:text-amber-100 space-y-1.5">
                <p className="font-extrabold flex items-center gap-1.5 text-amber-900 dark:text-amber-300">
                  <ShieldCheck className="w-4 h-4 text-amber-700 dark:text-amber-400 shrink-0" />
                  <span>{tr(language, 'অভিযোগ নীতিমালা (Issue Policy):', 'Issue Policy:', 'शिकायत नीति (Issue Policy):')}</span>
                </p>
                <p className="leading-relaxed font-medium text-slate-800 dark:text-slate-100">
                  {targetRole === 'shop_owner'
                    ? tr(
                        language,
                        'দোকানদারের কাছে শুধুমাত্র পেমেন্ট ও অর্ডার সংক্রান্ত অভিযোগ পাঠানো যাবে। সঠিক রসিদ/UTR যাচাই না হলে পেমেন্ট অ্যাপ্রুভ হবে না এবং আপডেট আপনার Gmail-এ যাবে।',
                        'Only Payment and Order complaints can be sent to a Shop Owner. Approvals require UTR/receipt verification and replies are emailed to your Gmail.',
                        'दुकानदार को केवल पेमेंट और ऑर्डर शिकायतें भेजी जा सकती हैं। बिना UTR जांच स्वीकृति नहीं मिलेगी और उत्तर Gmail पर आएगा।'
                      )
                    : tr(
                        language,
                        'সঠিক তথ্য ও পেমেন্ট রসিদ/UTR দিলে যাচাইয়ের পর সমাধান করা হবে। ভুয়া UTR বা অসত্য প্রমাণ দিলে টিকেট Reject হবে। সব আপডেট Gmail-এ যাবে।',
                        'Provide accurate details and valid UTR/receipt for verification. False proofs are rejected; all resolution updates are emailed to your Gmail.',
                        'सही विवरण व UTR/रसीद देने पर जांच के बाद समाधान होगा। फर्जी प्रमाण अस्वीकृत कर दिए जाएंगे और अपडेट Gmail पर मिलेगा।'
                      )}
                </p>
              </div>

              {/* Submit Buttons */}
              <div className="pt-1 flex items-center justify-end gap-2.5">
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

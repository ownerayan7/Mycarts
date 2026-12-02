import React, { useEffect, useMemo, useRef, useState } from 'react';
import { auth, isAdminEmail, PRIMARY_OWNER_MOBILE } from '../firebaseConfig';
import { pickLocalized, t, tr } from '../i18n';
import { decodeUpiQrFromFile } from '../utils/qrScannerLink';
import { compressMediaForCloud } from '../utils/imageCompress';
import { PanelSignInGate } from './PanelSignInGate';
import {
  adminUpdateStreamSubStatusFirestore,
  createCouponFirestore,
  createDeliveryAppFirestore,
  createStreamPassFirestore,
  DEFAULT_LIVE_RAZORPAY_KEY_ID,
  deleteCouponFirestore,
  deleteDeliveryAppFirestore,
  deleteEmployeeOrUserAdminFirestore,
  deleteOfferFirestore,
  deleteRoleInviteAdminFirestore,
  deleteShopCascadeFirestore,
  deleteStreamPassFirestore,
  deleteStreamPassSubscriptionFirestore,
  deleteSupportOfficerFirestore,
  exportFullCloudBackupJson,
  getAppOwnerSecret,
  getStreamPassSecretFirestore,
  hasPasswordProviderLinked,
  inviteEmployeeByEmailFirestore,
  listAllUsersAdminFirestore,
  listRoleInvitesAdminFirestore,
  restoreCloudBackupJson,
  saveAppConfig,
  saveOrUpdateAccountPassword,
  signInWithGoogleAccount,
  toggleCouponFirestore,
  updateDeliveryAppFirestore,
  updateMyProfile,
  updateOfferStatusFirestore,
  updateShopFirestore,
  updateStreamPassFirestore,
  updateUserRoleOrPinAdminFirestore,
  fetchAppIssues,
  updateAppIssueStatus,
  deleteAppIssue,
} from '../services/firestoreDb';
import {
  configureServerEmail,
  configureServerRazorpay,
  fetchRazorpayKeyStatus,
  fetchServerGatewayStatus,
  getServerEmailStatus,
  sendTestServerEmail,
  testRazorpayCredentials,
  type RazorpayKeyMethodsStatus,
} from '../utils/razorpayCheckout';
import { notifyPaymentEvent } from '../utils/paymentNotifications';
import {
  computeCouponExpirationIso,
  formatCouponUsageLabel,
  formatCouponValidityLabel,
  formatCouponValueLabel,
} from '../utils/couponUtils';
import type {
  AppConfig,
  Coupon,
  CouponDiscountType,
  CouponTargetScope,
  DeliveryAppLink,
  HighlightOffer,
  HubCategory,
  Language,
  Order,
  PaymentGatewayMode,
  RoleInvite,
  Shop,
  StreamPass,
  StreamPassSecret,
  StreamPassSubscription,
  SupportOfficer,
  UserProfile,
  UserRole,
  AppIssueTicket,
  IssueCategory,
  IssueStatus,
} from '../types';
import {
  ShieldCheck,
  Store,
  Sparkles,
  ExternalLink,
  UserPlus,
  CheckCircle2,
  Ban,
  IndianRupee,
  Eye,
  EyeOff,
  Phone,
  Briefcase,
  Trash2,
  CreditCard,
  QrCode,
  FileText,
  Pill,
  Download,
  Upload,
  TicketPercent,
  Database,
  RefreshCw,
  Mail,
  Lock,
  MapPin,
  Users,
  Tv,
  KeyRound,
  Edit3,
  Play,
  Calendar,
  HelpCircle,
  AlertCircle,
  Clock,
  Search,
  Send,
  Copy,
  Check,
} from 'lucide-react';

interface AppOwnerPanelProps {
  language: Language;
  user: UserProfile;
  config: AppConfig;
  shops: Shop[];
  offers: HighlightOffer[];
  deliveryApps: DeliveryAppLink[];
  coupons: Coupon[];
  orders: Order[];
  supportOfficers: SupportOfficer[];
  streamPasses?: StreamPass[];
  streamPassSecrets?: StreamPassSecret[];
  streamPassSubs?: StreamPassSubscription[];
  unlocked?: boolean;
  onUnlockChange?: (unlocked: boolean, verifiedUid?: string) => void;
  onBack: () => void;
}

export const AppOwnerPanel: React.FC<AppOwnerPanelProps> = ({
  language,
  user,
  config,
  shops,
  offers,
  deliveryApps,
  coupons,
  orders,
  supportOfficers,
  streamPasses = [],
  streamPassSecrets = [],
  streamPassSubs = [],
  unlocked,
  onUnlockChange,
  onBack,
}) => {
  const isAuthorized = Boolean(
    auth.currentUser?.emailVerified && isAdminEmail(auth.currentUser?.email || user.email)
  );
  const [localUnlocked, setLocalUnlocked] = useState(false);
  const panelUnlocked = unlocked !== undefined ? unlocked : localUnlocked;
  const setPanelUnlocked = (next: boolean, verifiedUid?: string) => {
    setLocalUnlocked(next);
    onUnlockChange?.(next, verifiedUid);
  };
  const [showPwdEditor, setShowPwdEditor] = useState(false);

  const [tab, setTab] = useState<'shops' | 'fees' | 'offers_apps' | 'employees' | 'issues' | 'backup'>('shops');
  const [notice, setNotice] = useState('');
  const [authError, setAuthError] = useState('');
  const [confirmDeleteShopId, setConfirmDeleteShopId] = useState<string | null>(null);
  const [deletingShopId, setDeletingShopId] = useState<string | null>(null);

  // Issues & Complaints State
  const [issues, setIssues] = useState<AppIssueTicket[]>([]);
  const [issuesLoading, setIssuesLoading] = useState(false);
  const [issuesFilterStatus, setIssuesFilterStatus] = useState<'all' | IssueStatus>('all');
  const [issuesFilterCategory, setIssuesFilterCategory] = useState<'all' | IssueCategory>('all');
  const [issuesSearch, setIssuesSearch] = useState('');
  const [updatingIssueId, setUpdatingIssueId] = useState<string | null>(null);
  const [resolutionNoteInput, setResolutionNoteInput] = useState<Record<string, string>>({});
  const [resolutionStatusInput, setResolutionStatusInput] = useState<Record<string, IssueStatus>>({});
  const [issueNotice, setIssueNotice] = useState('');
  const [issueError, setIssueError] = useState('');
  const [viewingProofUrl, setViewingProofUrl] = useState<string | null>(null);
  const [confirmDeleteIssueId, setConfirmDeleteIssueId] = useState<string | null>(null);
  const [deletingIssueId, setDeletingIssueId] = useState<string | null>(null);
  const [copiedIssueUtrId, setCopiedIssueUtrId] = useState<string | null>(null);
  const [confirmDeleteSubId, setConfirmDeleteSubId] = useState<string | null>(null);
  const [deletingSubId, setDeletingSubId] = useState<string | null>(null);

  // Admin Users & Role Invites (for Employees tab)
  const [allUsers, setAllUsers] = useState<UserProfile[]>([]);
  const [roleInvites, setRoleInvites] = useState<RoleInvite[]>([]);
  const [loadingDirectory, setLoadingDirectory] = useState(false);

  // First Page & Fee Config Form
  const [heroImageUrl, setHeroImageUrl] = useState(config.heroImageUrl || '');
  const [heroTagline, setHeroTagline] = useState(
    pickLocalized(config.heroTaglineI18n, config.heroTagline, language)
  );
  const [heroDescription, setHeroDescription] = useState(
    pickLocalized(config.heroDescriptionI18n, config.heroDescription, language)
  );
  const [heroHighlight1, setHeroHighlight1] = useState(
    pickLocalized(config.heroHighlight1I18n, config.heroHighlight1, language)
  );
  const [heroHighlight2, setHeroHighlight2] = useState(
    pickLocalized(config.heroHighlight2I18n, config.heroHighlight2, language)
  );
  const [medicineEnabled, setMedicineEnabled] = useState<boolean>(config.medicineEnabled !== false);
  const [medicineToggling, setMedicineToggling] = useState(false);
  const [heroSaving, setHeroSaving] = useState(false);
  const [heroNotice, setHeroNotice] = useState('');
  const [heroError, setHeroError] = useState('');
  const [feesSaving, setFeesSaving] = useState(false);
  const [feesNotice, setFeesNotice] = useState('');
  const [feesError, setFeesError] = useState('');
  const [gatewaySaving, setGatewaySaving] = useState(false);
  const [gatewayNotice, setGatewayNotice] = useState('');
  const [gatewayError, setGatewayError] = useState('');
  const [upiSaving, setUpiSaving] = useState(false);
  const [upiNotice, setUpiNotice] = useState('');
  const [upiError, setUpiError] = useState('');

  const dirtyConfigRef = useRef(false);
  const dirtyHeroTextRef = useRef(false);

  const [regFee, setRegFee] = useState(config.shopRegistrationFee);
  const [boostFee, setBoostFee] = useState(config.offerBoostFee);
  const [ownerPaymentGateway, setOwnerPaymentGateway] = useState<PaymentGatewayMode>(
    config.ownerPaymentGateway || 'both'
  );
  const [razorpayKeyId, setRazorpayKeyId] = useState(
    !config.razorpayKeyId || config.razorpayKeyId === 'rzp_test_U3cadN4KfINFOQ'
      ? DEFAULT_LIVE_RAZORPAY_KEY_ID
      : config.razorpayKeyId
  );
  const [razorpayKeySecret, setRazorpayKeySecret] = useState('');
  const [showRzpSecret, setShowRzpSecret] = useState(false);
  const [serverSecretActive, setServerSecretActive] = useState(false);
  const [smtpUser, setSmtpUser] = useState('ownerayan7@gmail.com');
  const [resendKeyInput, setResendKeyInput] = useState('');
  const [showResendKey, setShowResendKey] = useState(false);
  const [emailStatus, setEmailStatus] = useState<{
    configured: boolean;
    provider: string;
    hasSmtp?: boolean;
    senderEmail: string | null;
    hasResendKey?: boolean;
    resendKeyMasked?: string | null;
    needsResendKey?: boolean;
  }>({
    configured: false,
    provider: 'none',
    hasSmtp: false,
    senderEmail: null,
    hasResendKey: false,
    resendKeyMasked: null,
    needsResendKey: false,
  });
  const [smtpSaving, setSmtpSaving] = useState(false);
  const [testingEmail, setTestingEmail] = useState(false);
  const [smtpNotice, setSmtpNotice] = useState('');
  const [smtpError, setSmtpError] = useState('');
  const [ownerUpiId, setOwnerUpiId] = useState(config.ownerUpiId || 'mycarts.owner@okicici');
  const [ownerQrUrl, setOwnerQrUrl] = useState(config.ownerQrUrl || '');
  const [ownerPayeeName, setOwnerPayeeName] = useState(config.ownerPayeeName || 'Mycarts Official');
  const [ownerPhonePeNumber, setOwnerPhonePeNumber] = useState(config.ownerPhonePeNumber || '');
  const [ownerMerchantCode, setOwnerMerchantCode] = useState(config.ownerMerchantCode || '');
  const [ownerDocumentType, setOwnerDocumentType] = useState(config.ownerDocumentType || 'PhonePe Business MID');
  const [ownerDocumentNumber, setOwnerDocumentNumber] = useState(config.ownerDocumentNumber || '');
  const [ownerQrLinkStatus, setOwnerQrLinkStatus] = useState('');
  const [ownerNote, setOwnerNote] = useState(config.ownerPaymentNote || '');
  const [requireStreamUtrApproval, setRequireStreamUtrApproval] = useState(
    Boolean(config.requireStreamUtrApproval)
  );
  const [rzpStatus, setRzpStatus] = useState<RazorpayKeyMethodsStatus>({
    checked: false,
    upiEnabled: false,
    gpayEnabled: false,
    cardEnabled: false,
  });
  const [rzpTesting, setRzpTesting] = useState(false);
  const [rzpTestResult, setRzpTestResult] = useState<{ ok: boolean; msg: string } | null>(null);

  // Invite Employee by Email Form
  const [empEmail, setEmpEmail] = useState('');
  const [empName, setEmpName] = useState('');
  const [empPinCode, setEmpPinCode] = useState('');
  const [empAreaName, setEmpAreaName] = useState('');
  const [empProfession, setEmpProfession] = useState('Field Officer & Customer Care');
  const [empContactNumber, setEmpContactNumber] = useState('');
  const [invitingEmp, setInvitingEmp] = useState(false);

  // Inline User Role/PIN Edit + Search + Delete
  const [userSearchQuery, setUserSearchQuery] = useState('');
  const [userRoleFilter, setUserRoleFilter] = useState<'all' | 'customer' | 'shop_owner' | 'employee'>('all');
  const [editingUserId, setEditingUserId] = useState<string | null>(null);
  const [editUserRole, setEditUserRole] = useState<UserRole>('employee');
  const [editUserPin, setEditUserPin] = useState('');
  const [editUserArea, setEditUserArea] = useState('');
  const [editUserProf, setEditUserProf] = useState('');
  const [editUserContact, setEditUserContact] = useState('');
  const [editUserMobile, setEditUserMobile] = useState('');
  const [confirmDeleteUserId, setConfirmDeleteUserId] = useState<string | null>(null);
  const [deletingUserId, setDeletingUserId] = useState<string | null>(null);
  const [confirmDeleteInviteId, setConfirmDeleteInviteId] = useState<string | null>(null);
  const [deletingInviteId, setDeletingInviteId] = useState<string | null>(null);

  // App Owner Mobile + Password Activation Card State
  const [ownerPwdInput, setOwnerPwdInput] = useState('');
  const [ownerPwdSaving, setOwnerPwdSaving] = useState(false);
  const [ownerPwdLinked, setOwnerPwdLinked] = useState(() =>
    hasPasswordProviderLinked(auth.currentUser)
  );

  // Add Delivery App Link Form
  const [appName, setAppName] = useState('');
  const [appCat, setAppCat] = useState<HubCategory>('delivery');
  const [appListFilter, setAppListFilter] = useState<'all' | HubCategory>('all');
  const [appDesc, setAppDesc] = useState('');
  const [appUrl, setAppUrl] = useState('');
  const [appHubNotice, setAppHubNotice] = useState('');
  const [appHubError, setAppHubError] = useState('');

  // Global Platform Promo Coupon Form
  const [globalCode, setGlobalCode] = useState('');
  const [globalTitle, setGlobalTitle] = useState('');
  const [globalType, setGlobalType] = useState<CouponDiscountType>('fixed_price');
  const [globalVal, setGlobalVal] = useState('199');
  const [globalMax, setGlobalMax] = useState('150');
  const [globalValidDays, setGlobalValidDays] = useState('7');
  const [globalMaxUses, setGlobalMaxUses] = useState('50');
  const [globalTargetScope, setGlobalTargetScope] = useState<CouponTargetScope>('shop_fees');
  const [globalCouponNotice, setGlobalCouponNotice] = useState('');
  const [globalCouponError, setGlobalCouponError] = useState('');

  // App Owner Special Stream Pass & Free Live Stream Manager Form
  const [editingPassId, setEditingPassId] = useState<string | null>(null);
  const [spTitle, setSpTitle] = useState('');
  const [spBadge, setSpBadge] = useState('LIVE STREAM');
  const [spDesc, setSpDesc] = useState('');
  const [spPrice, setSpPrice] = useState('0');
  const [spPackType, setSpPackType] = useState<'single' | 'all_access'>('single');
  const [spPrice7Days, setSpPrice7Days] = useState('');
  const [spPriceMonthly, setSpPriceMonthly] = useState('');
  const [spPriceYearly, setSpPriceYearly] = useState('');
  const [spAccessCode, setSpAccessCode] = useState('');
  const [spStreamUrl, setSpStreamUrl] = useState('');
  const [spNote, setSpNote] = useState('');
  const [spAccent, setSpAccent] = useState('#7c3aed');
  const [spSaving, setSpSaving] = useState(false);
  const [spNotice, setSpNotice] = useState('');
  const [spError, setSpError] = useState('');

  const [mediaUploading, setMediaUploading] = useState<false | 'hero' | 'ownerqr'>(false);
  const [backupLoading, setBackupLoading] = useState(false);
  const [restoreLoading, setRestoreLoading] = useState(false);
  const [backupNotice, setBackupNotice] = useState('');
  const [backupError, setBackupError] = useState('');

  const applyConfigToForm = (cfg: AppConfig) => {
    setHeroImageUrl(cfg.heroImageUrl || '');
    setHeroTagline(pickLocalized(cfg.heroTaglineI18n, cfg.heroTagline, language));
    setHeroDescription(pickLocalized(cfg.heroDescriptionI18n, cfg.heroDescription, language));
    setHeroHighlight1(pickLocalized(cfg.heroHighlight1I18n, cfg.heroHighlight1, language));
    setHeroHighlight2(pickLocalized(cfg.heroHighlight2I18n, cfg.heroHighlight2, language));
    setMedicineEnabled(cfg.medicineEnabled !== false);
    setRegFee(cfg.shopRegistrationFee);
    setBoostFee(cfg.offerBoostFee);
    setOwnerPaymentGateway(cfg.ownerPaymentGateway || 'both');
    setRazorpayKeyId(
      !cfg.razorpayKeyId || cfg.razorpayKeyId === 'rzp_test_U3cadN4KfINFOQ'
        ? DEFAULT_LIVE_RAZORPAY_KEY_ID
        : cfg.razorpayKeyId
    );
    setOwnerUpiId(cfg.ownerUpiId || '');
    setOwnerQrUrl(cfg.ownerQrUrl || '');
    setOwnerPayeeName(cfg.ownerPayeeName || 'Mycarts Official');
    setOwnerPhonePeNumber(cfg.ownerPhonePeNumber || '');
    setOwnerMerchantCode(cfg.ownerMerchantCode || '');
    setOwnerDocumentType(cfg.ownerDocumentType || 'PhonePe Business MID');
    setOwnerDocumentNumber(cfg.ownerDocumentNumber || '');
    setOwnerNote(cfg.ownerPaymentNote || '');
    setRequireStreamUtrApproval(Boolean(cfg.requireStreamUtrApproval));
  };

  useEffect(() => {
    if (!dirtyConfigRef.current) {
      applyConfigToForm(config);
    }
  }, [config, language]);

  useEffect(() => {
    if (!isAuthorized) return;
    fetchServerGatewayStatus()
      .then((st) => setServerSecretActive(Boolean(st.appOwnerSecretConfigured)))
      .catch(() => {});
    getServerEmailStatus()
      .then((es) => {
        const cleanSender =
          es.senderEmail && !/trinamool/i.test(es.senderEmail)
            ? es.senderEmail
            : 'ownerayan7@gmail.com';
        setEmailStatus({
          configured: Boolean(es.configured),
          provider: es.provider || 'none',
          hasSmtp: Boolean(es.hasSmtp),
          senderEmail: cleanSender,
          hasResendKey: Boolean(es.hasResendKey),
          resendKeyMasked: es.resendKeyMasked || null,
          needsResendKey: Boolean(es.needsResendKey),
        });
        setSmtpUser(cleanSender);
      })
      .catch(() => {});
  }, [isAuthorized]);

  const loadDirectory = async () => {
    if (!isAuthorized) return;
    setLoadingDirectory(true);
    try {
      const [usersRes, invitesRes] = await Promise.all([
        listAllUsersAdminFirestore(),
        listRoleInvitesAdminFirestore(),
      ]);
      setAllUsers(usersRes);
      setRoleInvites(invitesRes);
    } catch (err: any) {
      setAuthError(err?.message || 'Failed to load user directory');
    } finally {
      setLoadingDirectory(false);
    }
  };

  useEffect(() => {
    if (isAuthorized && (tab === 'employees' || tab === 'issues') && allUsers.length === 0) {
      void loadDirectory();
    }
  }, [isAuthorized, tab]);

  const loadAppIssues = async () => {
    if (!isAuthorized) return;
    setIssuesLoading(true);
    try {
      const list = await fetchAppIssues({ isAdmin: true });
      setIssues(list);
    } catch (err: any) {
      console.warn('Failed to load issues:', err);
    } finally {
      setIssuesLoading(false);
    }
  };

  useEffect(() => {
    if (isAuthorized && (tab === 'issues' || issues.length === 0)) {
      void loadAppIssues();
    }
  }, [isAuthorized, tab]);

  const pendingIssuesCount = useMemo(
    () => issues.filter((i) => i.status === 'pending').length,
    [issues]
  );

  const handleUpdateIssueStatus = async (issueId: string) => {
    setUpdatingIssueId(issueId);
    setIssueNotice('');
    setIssueError('');
    try {
      const target = issues.find((i) => i.id === issueId);
      const newStatus = resolutionStatusInput[issueId] || target?.status || 'resolved';
      const note = resolutionNoteInput[issueId] ?? target?.resolutionNote ?? '';
      const emailRes = await updateAppIssueStatus(issueId, newStatus, note, true);
      if (emailRes.emailSent) {
        setIssueNotice(
          tr(
            language,
            `✓ স্ট্যাটাস সেভ হয়েছে এবং ${target?.userEmail || 'কাস্টমারের'} Gmail-এ আসল ইমেইল পাঠানো হয়েছে!`,
            `✓ Resolution saved and email delivered to ${target?.userEmail || 'customer'}!`,
            `✓ समाधान सेव हो गया और ग्राहक के Gmail पर ईमेल भेज दिया गया!`
          )
        );
      } else {
        setIssueNotice(
          tr(
            language,
            `✓ স্ট্যাটাস সেভ হয়েছে (অ্যাকাউন্ট ট্র্যাকারে দেখা যাবে)। তবে রিয়েল Gmail পাঠাতে Payments ট্যাবে Card 5-এ Resend API Key যোগ করুন।`,
            `✓ Status saved in ticket tracker. To also deliver emails to Gmail, add your free Resend API Key in Payments → Card 5.`,
            `✓ स्थिति सेव हो गई। Gmail पर ईमेल भेजने के लिए Payments → Card 5 में Resend API Key जोड़ें।`
          )
        );
      }
      setIssues((prev) =>
        prev.map((it) =>
          it.id === issueId
            ? {
                ...it,
                status: newStatus,
                resolutionNote: note,
                resolvedAt: new Date().toISOString(),
                resolvedBy: user.email || 'App Owner',
                adminReplyEmailSent: emailRes.emailSent,
              }
            : it
        )
      );
    } catch (err: any) {
      setIssueError(err?.message || 'Failed to update issue');
    } finally {
      setUpdatingIssueId(null);
    }
  };

  const handleDeleteIssue = async (issueId: string) => {
    setDeletingIssueId(issueId);
    setIssueError('');
    setIssueNotice('');
    try {
      await deleteAppIssue(issueId);
      setIssues((prev) => prev.filter((it) => it.id !== issueId));
      setConfirmDeleteIssueId(null);
      setIssueNotice(
        tr(
          language,
          'অভিযোগ / টিকেট স্থায়ীভাবে ডিলিট করা হয়েছে।',
          'Support ticket deleted permanently.',
          'शिकायत टिकट स्थायी रूप से हटा दिया गया।'
        )
      );
    } catch (err: any) {
      setIssueError(err?.message || 'Failed to delete ticket');
    } finally {
      setDeletingIssueId(null);
    }
  };

  useEffect(() => {
    const key = razorpayKeyId.trim();
    if (!/^rzp_(test|live)_[A-Za-z0-9]+$/.test(key)) {
      setRzpStatus({ checked: false, upiEnabled: false, gpayEnabled: false, cardEnabled: false });
      return;
    }
    let active = true;
    fetchRazorpayKeyStatus(key).then((status) => {
      if (active) setRzpStatus(status);
    });
    return () => {
      active = false;
    };
  }, [razorpayKeyId]);

  const globalCoupons = useMemo(
    () => coupons.filter((c) => c.shopId === 'ALL'),
    [coupons]
  );

  const totalRevenue = useMemo(
    () =>
      orders
        .filter((o) => o.orderStatus !== 'Cancelled')
        .reduce((sum, o) => sum + Number(o.totalAmount || 0), 0),
    [orders]
  );

  if (!isAuthorized || !panelUnlocked) {
    return (
      <PanelSignInGate
        mode="app_owner"
        language={language}
        user={user}
        onUnlocked={(verifiedUid) => {
          setOwnerPwdLinked(hasPasswordProviderLinked(auth.currentUser));
          setPanelUnlocked(true, verifiedUid);
        }}
        onBack={onBack}
      />
    );
  }

  const handleHeroImageUpload = async (file: File) => {
    const includeEditedText = dirtyHeroTextRef.current;
    dirtyConfigRef.current = true;
    setMediaUploading('hero');
    setHeroError('');
    setHeroNotice('');
    try {
      const compressed = await compressMediaForCloud(file, {
        maxDim: 1200,
        maxChars: 360000,
      });
      setHeroImageUrl(compressed.dataUrl);
      await saveAppConfig(
        user.id,
        {
          heroImageUrl: compressed.dataUrl,
          ...(includeEditedText
            ? {
                heroTagline,
                heroDescription,
                heroHighlight1,
                heroHighlight2,
                heroTaglineI18n: { [language]: heroTagline },
                heroDescriptionI18n: { [language]: heroDescription },
                heroHighlight1I18n: { [language]: heroHighlight1 },
                heroHighlight2I18n: { [language]: heroHighlight2 },
              }
            : {}),
        },
        config.configRevision || 1
      );
      dirtyConfigRef.current = false;
      dirtyHeroTextRef.current = false;
      setHeroNotice(
        tr(
          language,
          'প্রথম পেজের নতুন ছবি স্থায়ীভাবে সেভ হয়েছে!',
          'New hero banner image uploaded & saved permanently!',
          'पहले पेज की नई फोटो स्थायी रूप से सेव हो गई!'
        )
      );
    } catch (err: any) {
      setHeroError(err?.message || 'Failed to upload hero banner');
    } finally {
      setMediaUploading(false);
    }
  };

  const handleOwnerQrUpload = async (file: File) => {
    dirtyConfigRef.current = true;
    setOwnerQrLinkStatus('');
    setMediaUploading('ownerqr');
    try {
      const decoded = await decodeUpiQrFromFile(file);
      if (decoded?.upiId) {
        setOwnerUpiId(decoded.upiId);
        if (decoded.payeeName) setOwnerPayeeName(decoded.payeeName);
        if (decoded.merchantCode) setOwnerMerchantCode(decoded.merchantCode);
        setOwnerQrLinkStatus(
          tr(
            language,
            `স্ক্যানার অটো-লিঙ্ক হয়েছে: ${decoded.upiId}${decoded.payeeName ? ` (${decoded.payeeName})` : ''}`,
            `Scanner auto-linked: ${decoded.upiId}${decoded.payeeName ? ` (${decoded.payeeName})` : ''}`,
            `स्कैनर ऑटो-लिंक हुआ: ${decoded.upiId}`
          )
        );
      } else {
        setOwnerQrLinkStatus(
          tr(language, 'QR ছবি যুক্ত হয়েছে। নিচের তথ্য যাচাই করে সেভ করুন।', 'QR image attached. Verify fields & click Save.', 'QR अपलोड हुआ।')
        );
      }
      const compressed = await compressMediaForCloud(file, {
        preserveCrisp: true,
        maxDim: 960,
        maxChars: 360000,
      });
      setOwnerQrUrl(compressed.dataUrl);
    } catch (err: any) {
      setUpiError(err?.message || 'Failed to process QR');
    } finally {
      setMediaUploading(false);
    }
  };

  const handleToggleMedicine = async () => {
    const nextValue = !medicineEnabled;
    setMedicineToggling(true);
    setNotice('');
    setAuthError('');
    try {
      await saveAppConfig(user.id, { medicineEnabled: nextValue }, config.configRevision || 1);
      setMedicineEnabled(nextValue);
      setNotice(
        nextValue
          ? tr(language, 'ওষুধ, ফার্মেসি ও ক্লিনিক চালু করা হয়েছে!', 'Medicine, Pharmacy & Clinic ENABLED globally!', 'दवा और क्लिनिक चालू!')
          : tr(language, 'ওষুধ, ফার্মেসি ও ক্লিনিক হাইড করা হয়েছে!', 'Medicine, Pharmacy & Clinic HIDDEN globally!', 'दवा और क्लिनिक छिपाए गए!')
      );
    } catch (err: any) {
      setAuthError(err?.message || 'Toggle failed');
    } finally {
      setMedicineToggling(false);
    }
  };

  const handleSaveHeroOnly = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    setHeroSaving(true);
    setHeroNotice('');
    setHeroError('');
    try {
      await saveAppConfig(
        user.id,
        {
          heroImageUrl,
          heroTagline,
          heroDescription,
          heroHighlight1,
          heroHighlight2,
          heroTaglineI18n: { [language]: heroTagline },
          heroDescriptionI18n: { [language]: heroDescription },
          heroHighlight1I18n: { [language]: heroHighlight1 },
          heroHighlight2I18n: { [language]: heroHighlight2 },
        },
        config.configRevision || 1
      );
      dirtyConfigRef.current = false;
      dirtyHeroTextRef.current = false;
      setHeroNotice(
        tr(
          language,
          'প্রথম পেজের ছবি ও লেখা Cloud Firestore-এ স্থায়ীভাবে সেভ হয়েছে!',
          'First-page image & copy saved permanently to Cloud Firestore!',
          'पहले पेज की फोटो और टेक्स्ट स्थायी रूप से सेव हो गए!'
        )
      );
    } catch (err: any) {
      setHeroError(err?.message || 'Failed to save hero copy');
    } finally {
      setHeroSaving(false);
    }
  };

  const handleSaveFeesOnly = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeesSaving(true);
    setFeesNotice('');
    setFeesError('');
    try {
      await saveAppConfig(
        user.id,
        {
          shopRegistrationFee: Number(regFee),
          offerBoostFee: Number(boostFee),
        },
        config.configRevision || 1
      );
      dirtyConfigRef.current = false;
      setFeesNotice(tr(language, 'প্ল্যাটফর্ম ফি স্থায়ীভাবে সেভ হয়েছে!', 'Platform fees saved permanently!', 'प्लेटफॉर्म शुल्क स्थायी रूप से सेव हो गया!'));
    } catch (err: any) {
      setFeesError(err?.message || 'Failed to save fees');
    } finally {
      setFeesSaving(false);
    }
  };

  const handleTestRazorpayKey = async () => {
    setRzpTesting(true);
    setRzpTestResult(null);
    setGatewayError('');
    try {
      let secretToUse = razorpayKeySecret.trim();
      if (!secretToUse && config.razorpaySecretConfigured) {
        secretToUse = await getAppOwnerSecret();
      }
      const res = await testRazorpayCredentials({
        scope: 'app_owner',
        keyId: razorpayKeyId.trim(),
        keySecret: secretToUse || undefined,
      });
      if (secretToUse) {
        await configureServerRazorpay({
          scope: 'app_owner',
          keyId: razorpayKeyId.trim(),
          keySecret: secretToUse,
          verifyNow: false,
        }).catch(() => {});
        setServerSecretActive(true);
      }
      const activeMethods = [
        res.methods.card ? 'Card' : '',
        res.methods.netbanking ? 'NetBanking' : '',
        res.methods.upi ? 'UPI' : '',
      ]
        .filter(Boolean)
        .join(', ');
      setRzpTestResult({
        ok: true,
        msg: tr(
          language,
          `যাচাই সফল (${res.mode.toUpperCase()})! সক্রিয় মাধ্যম: ${activeMethods || 'Card, NetBanking, UPI'}`,
          `Verified ${res.mode.toUpperCase()} Key! Active methods: ${activeMethods || 'Card, NetBanking, UPI'}`,
          `सत्यापन सफल (${res.mode.toUpperCase()})! सक्रिय माध्यम: ${activeMethods || 'Card, NetBanking, UPI'}`
        ),
      });
    } catch (err: any) {
      setRzpTestResult({ ok: false, msg: err?.message || 'Razorpay test failed.' });
    } finally {
      setRzpTesting(false);
    }
  };

  const handleSavePaymentGatewayOnly = async (e: React.FormEvent) => {
    e.preventDefault();
    setGatewaySaving(true);
    setGatewayNotice('');
    setGatewayError('');
    try {
      const cleanKeyId = razorpayKeyId.trim() || DEFAULT_LIVE_RAZORPAY_KEY_ID;
      let secretToSync = razorpayKeySecret.trim();
      if (!secretToSync && config.razorpaySecretConfigured) {
        secretToSync = await getAppOwnerSecret();
      }
      if (secretToSync) {
        await configureServerRazorpay({
          scope: 'app_owner',
          keyId: cleanKeyId,
          keySecret: secretToSync,
          verifyNow: true,
        });
        setServerSecretActive(true);
      }
      await saveAppConfig(
        user.id,
        {
          ownerPaymentGateway,
          razorpayKeyId: cleanKeyId,
          ...(razorpayKeySecret.trim() ? { razorpayKeySecret: razorpayKeySecret.trim() } : {}),
          ownerPaymentNote: ownerNote,
          requireStreamUtrApproval,
        },
        config.configRevision || 1
      );
      dirtyConfigRef.current = false;
      setRazorpayKeySecret('');
      setGatewayNotice(
        tr(
          language,
          'পেমেন্ট গেটওয়ে ও Live Razorpay সেটিংস স্থায়ীভাবে সেভ ও সার্ভারের সাথে সংযুক্ত হয়েছে!',
          'Payment gateway & Live Razorpay settings saved and connected to server!',
          'पेमेंट गेटवे और Live Razorpay सेटिंग्स स्थायी रूप से सेव और सर्वर से कनेक्ट हो गईं!'
        )
      );
    } catch (err: any) {
      setGatewayError(err?.message || 'Failed to save payment gateway settings');
    } finally {
      setGatewaySaving(false);
    }
  };

  const handleSaveGmailSmtp = async (e: React.FormEvent) => {
    e.preventDefault();
    setSmtpSaving(true);
    setSmtpNotice('');
    setSmtpError('');
    try {
      const res = await configureServerEmail({
        smtpUser: smtpUser.trim(),
        ...(resendKeyInput.trim() ? { resendKey: resendKeyInput.trim() } : {}),
      });
      setEmailStatus({
        configured: Boolean(res.configured),
        provider: res.provider,
        hasSmtp: Boolean(res.hasSmtp),
        senderEmail: res.senderEmail,
        hasResendKey: Boolean(res.hasResendKey),
        resendKeyMasked: res.resendKeyMasked || null,
        needsResendKey: Boolean(res.needsResendKey),
      });
      setResendKeyInput('');
      if (res.configured) {
        setSmtpNotice(
          tr(
            language,
            `✓ প্রেরক Gmail (${res.senderEmail}) ও রিয়েল ইমেইল সার্ভিস (${res.provider.toUpperCase()}) চালু হয়েছে! এখন থেকে রসিদ ও সমাধান বার্তা সরাসরি Gmail-এ যাবে।`,
            `✓ Sender Gmail (${res.senderEmail}) & live email delivery (${res.provider.toUpperCase()}) active! Receipts and replies will now email directly.`,
            `✓ प्रेषक Gmail (${res.senderEmail}) व ईमेल सेवा (${res.provider.toUpperCase()}) सक्रिय है!`
          )
        );
      } else {
        setSmtpNotice(
          tr(
            language,
            `প্রেরক Gmail (${res.senderEmail}) সেভ হয়েছে। রিয়েল ইমেইল ডেলিভারির জন্য নিচে আপনার ফ্রি Resend API Key (re_...) বসিয়ে সেভ করুন।`,
            `Sender Gmail (${res.senderEmail}) saved. To send live emails, paste your free Resend API Key (re_...) below and save.`,
            `प्रेषक Gmail (${res.senderEmail}) सेव हुआ। लाइव ईमेल के लिए नीचे Resend API Key (re_...) सेव करें।`
          )
        );
      }
    } catch (err: any) {
      setSmtpError(err?.message || 'Failed to save sender Gmail settings.');
    } finally {
      setSmtpSaving(false);
    }
  };

  const handleSendTestEmail = async () => {
    setTestingEmail(true);
    setSmtpNotice('');
    setSmtpError('');
    try {
      const res = await sendTestServerEmail(smtpUser.trim() || user.email || undefined);
      if (res.emailSent) {
        setSmtpNotice(
          tr(
            language,
            `✓ টেস্ট ইমেইল পাঠানো হয়েছে (${res.recipient})! আপনার Gmail ইনবক্স বা স্প্যাম ফোল্ডার দেখুন।`,
            `✓ Test email sent to ${res.recipient} via ${res.provider}! Check your inbox or spam folder.`,
            `✓ टेस्ट ईमेल ${res.recipient} को भेजा गया!`
          )
        );
      } else {
        setSmtpError(
          res.reason === 'no_email_provider_configured'
            ? tr(
                language,
                'এখনো কোনো Resend API Key সেভ করা নেই। resend.com থেকে ফ্রি Key (re_...) নিয়ে এখানে সেভ করুন।',
                'No Resend API Key configured yet. Get a free key (re_...) from resend.com and save it here.',
                'अभी कोई Resend API Key सेव नहीं है। resend.com से फ्री Key लेकर यहाँ सेव करें।'
              )
            : `Email test returned: ${res.reason || 'failed'}`
        );
      }
    } catch (err: any) {
      setSmtpError(err?.message || 'Failed to send test email');
    } finally {
      setTestingEmail(false);
    }
  };

  const handleSaveUpiQrOnly = async (e: React.FormEvent) => {
    e.preventDefault();
    setUpiSaving(true);
    setUpiNotice('');
    setUpiError('');
    try {
      await saveAppConfig(
        user.id,
        {
          ownerUpiId: ownerUpiId.trim(),
          ownerQrUrl,
          ownerPayeeName: ownerPayeeName.trim(),
          ownerPhonePeNumber,
          ownerMerchantCode,
          ownerDocumentType,
          ownerDocumentNumber: ownerDocumentNumber.trim(),
        },
        config.configRevision || 1
      );
      dirtyConfigRef.current = false;
      setUpiNotice(
        tr(
          language,
          'App Owner UPI ID ও QR স্ক্যানার স্থায়ীভাবে সেভ হয়েছে!',
          'Direct UPI & QR scanner settings saved permanently!',
          'Direct UPI और QR स्कैनर सेटिंग्स स्थायी रूप से सेव हो गईं!'
        )
      );
    } catch (err: any) {
      setUpiError(err?.message || 'Failed to save UPI/QR settings');
    } finally {
      setUpiSaving(false);
    }
  };

  const handleUpdateShop = async (
    sh: Shop,
    updates: { approvalStatus?: Shop['approvalStatus']; registrationFeePaid?: boolean }
  ) => {
    setAuthError('');
    try {
      await updateShopFirestore(sh.id, sh.ownerUserId, updates);
      if (sh.ownerEmail && (updates.approvalStatus === 'approved' || updates.registrationFeePaid === true)) {
        void notifyPaymentEvent({
          language,
          recipientUid: sh.ownerUserId,
          recipientEmail: sh.ownerEmail,
          recipientName: sh.name,
          category: 'shop_registration',
          itemTitle: sh.name,
          shopName: sh.name,
          originalAmount: Number(sh.originalFeeAmount ?? ((sh.registrationFeeAmount || 0) + (sh.discountAmount || 0))),
          discountAmount: Number(sh.discountAmount ?? 0),
          couponCode: sh.couponCode,
          amountPaid: Number(sh.registrationFeeAmount ?? 0),
          paymentMethod: sh.registrationPaymentRef?.startsWith('pay_') ? 'Razorpay' : 'UPI / App Owner Verification',
          paymentRef: sh.registrationPaymentRef || sh.id,
          paymentStatus: 'approved',
          approvalPendingFrom: 'none',
        });
      }
    } catch (err: any) {
      setAuthError(err?.message || 'Shop update failed');
    }
  };

  const handleDeleteShop = async (shopId: string, shopName: string) => {
    setDeletingShopId(shopId);
    setNotice('');
    setAuthError('');
    try {
      await deleteShopCascadeFirestore(shopId);
      setConfirmDeleteShopId(null);
      setNotice(
        tr(
          language,
          `"${shopName}" এবং এর সমস্ত প্রোডাক্ট/অফার স্থায়ীভাবে মুছে ফেলা হয়েছে।`,
          `"${shopName}" and all associated products, offers & coupons deleted.`,
          `"${shopName}" और उसका डेटा स्थायी रूप से हटाया गया।`
        )
      );
    } catch (err: any) {
      setAuthError(err?.message || 'Failed to delete shop');
    } finally {
      setDeletingShopId(null);
    }
  };

  const handleInviteEmployee = async (e: React.FormEvent) => {
    e.preventDefault();
    setNotice('');
    setAuthError('');
    const cleanEmail = empEmail.trim().toLowerCase();
    const cleanPin = empPinCode.replace(/\D/g, '').slice(0, 6);
    const cleanPhone = empContactNumber.replace(/\D/g, '').slice(-10);
    if (!cleanEmail.includes('@')) {
      setAuthError(tr(language, 'কর্মচারীর সঠিক Gmail ঠিকানা দিন।', 'Enter a valid Gmail address for the employee.', 'सही Gmail पता दर्ज करें।'));
      return;
    }
    if (cleanPin.length !== 6) {
      setAuthError(tr(language, 'সঠিক ৬ সংখ্যার PIN কোড দিন।', 'Enter a valid 6-digit PIN code.', 'सही 6 अंकों का PIN कोड दर्ज करें।'));
      return;
    }
    if (cleanPhone.length !== 10) {
      setAuthError(tr(language, 'সঠিক ১০ সংখ্যার মোবাইল নম্বর দিন।', 'Enter a valid 10-digit mobile number.', 'सही 10 अंकों का मोबाइल नंबर दर्ज करें।'));
      return;
    }
    setInvitingEmp(true);
    try {
      const { immediatelyActivated } = await inviteEmployeeByEmailFirestore(user.id, {
        email: cleanEmail,
        name: empName,
        pinCode: cleanPin,
        areaName: empAreaName,
        profession: empProfession,
        contactNumber: cleanPhone,
      });
      setEmpEmail('');
      setEmpName('');
      setEmpPinCode('');
      setEmpAreaName('');
      setEmpContactNumber('');
      setNotice(
        immediatelyActivated
          ? tr(
              language,
              `কর্মচারী (${cleanEmail}) তাৎক্ষণিকভাবে সক্রিয় হয়েছেন! তিনি এখন Employee প্যানেলে লগইন করতে পারবেন।`,
              `Employee (${cleanEmail}) activated immediately! They can now sign in to the Employee Panel.`,
              `कर्मचारी (${cleanEmail}) तुरंत सक्रिय हो गए!`
            )
          : tr(
              language,
              `কর্মচারীর Gmail (${cleanEmail}) যুক্ত হয়েছে! এই Gmail দিয়ে Employee অপশনে লগইন করলেই ভেরিফিকেশন সম্পন্ন হবে।`,
              `Employee Gmail (${cleanEmail}) invited! When they sign in at the Employee option with this Gmail, verification will activate automatically.`,
              `कर्मचारी Gmail (${cleanEmail}) आमंत्रित किया गया!`
            )
      );
      await loadDirectory();
    } catch (err: any) {
      setAuthError(err?.message || 'Failed to create invite');
    } finally {
      setInvitingEmp(false);
    }
  };

  const handleDeleteUserOrEmployee = async (targetUser: UserProfile) => {
    setDeletingUserId(targetUser.id);
    setNotice('');
    setAuthError('');
    try {
      await deleteEmployeeOrUserAdminFirestore(targetUser);
      setConfirmDeleteUserId(null);
      if (editingUserId === targetUser.id) setEditingUserId(null);
      setNotice(
        tr(
          language,
          `"${targetUser.name}" (${targetUser.email || targetUser.mobile}) সফলভাবে মুছে ফেলা হয়েছে।`,
          `Deleted "${targetUser.name}" (${targetUser.email || targetUser.mobile}) permanently.`,
          `"${targetUser.name}" स्थायी रूप से हटाए गए।`
        )
      );
      await loadDirectory();
    } catch (err: any) {
      setAuthError(err?.message || 'Failed to delete user/employee');
    } finally {
      setDeletingUserId(null);
    }
  };

  const handleDeleteInvite = async (invite: RoleInvite) => {
    setDeletingInviteId(invite.id);
    setNotice('');
    setAuthError('');
    try {
      await deleteRoleInviteAdminFirestore(invite);
      setConfirmDeleteInviteId(null);
      setNotice(
        tr(
          language,
          `আমন্ত্রণ (${invite.email}) মুছে ফেলা হয়েছে।`,
          `Removed invite for ${invite.email}.`,
          `आमंत्रण (${invite.email}) हटाया गया।`
        )
      );
      await loadDirectory();
    } catch (err: any) {
      setAuthError(err?.message || 'Failed to delete invite');
    } finally {
      setDeletingInviteId(null);
    }
  };

  const handleUpdateUserRole = async (e: React.FormEvent, targetUser: UserProfile) => {
    e.preventDefault();
    setNotice('');
    setAuthError('');
    try {
      await updateUserRoleOrPinAdminFirestore(targetUser, {
        role: editUserRole,
        pinCode: editUserPin.replace(/\D/g, '').slice(0, 6) || targetUser.pinCode,
        areaName: editUserArea.trim() || targetUser.areaName,
        profession: editUserProf.trim() || undefined,
        contactNumber: editUserContact.trim() || undefined,
        ...(editUserMobile.replace(/\D/g, '').length === 10
          ? { mobile: editUserMobile.replace(/\D/g, '').slice(-10) }
          : {}),
      });
      setEditingUserId(null);
      setNotice(
        tr(
          language,
          `${targetUser.name}-এর রোল (${editUserRole}) ও PIN আপডেট হয়েছে!`,
          `Updated ${targetUser.name}'s role (${editUserRole}) & PIN permanently!`,
          `${targetUser.name} की भूमिका और PIN अपडेट हो गई!`
        )
      );
      await loadDirectory();
    } catch (err: any) {
      setAuthError(err?.message || 'Role update failed');
    }
  };

  const handleAddDeliveryApp = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError('');
    setAppHubNotice('');
    setAppHubError('');
    const rawUrl = appUrl.trim();
    const normalizedUrl =
      rawUrl && !/^https?:\/\//i.test(rawUrl) ? `https://${rawUrl}` : rawUrl;
    if (!normalizedUrl || !/^https?:\/\/[^\s/$.?#].[^\s]*$/i.test(normalizedUrl)) {
      setAppHubError(
        tr(
          language,
          'সঠিক অ্যাপ লিংক (URL) লিখুন (যেমন https://www.example.com)',
          'Please enter a valid app URL (e.g. https://www.example.com)',
          'कृपया सही ऐप लिंक (URL) दर्ज करें'
        )
      );
      return;
    }
    try {
      const accentMap: Record<HubCategory, string> = {
        delivery: '#1d4ed8',
        food: '#e11d48',
        ride: '#ca8a04',
        booking: '#7c3aed',
        streaming: '#9333ea',
        medicine: '#0d9488',
      };
      await createDeliveryAppFirestore({
        name: appName.trim(),
        category: appCat,
        description: appDesc.trim(),
        url: normalizedUrl,
        accentColor: accentMap[appCat] || '#1d4ed8',
        isActive: true,
      });
      const okMsg = tr(
        language,
        `"${appName.trim()}" সফলভাবে ${appCat.toUpperCase()} ক্যাটাগরিতে যুক্ত হয়েছে!`,
        `"${appName.trim()}" added to ${appCat.toUpperCase()} category!`,
        `"${appName.trim()}" सफलतापूर्वक ${appCat.toUpperCase()} कैटेगरी में जोड़ा गया!`
      );
      setAppName('');
      setAppDesc('');
      setAppUrl('');
      setAppListFilter(appCat);
      setAppHubNotice(okMsg);
      setNotice(okMsg);
    } catch (err: any) {
      const errMsg = err?.message || 'Failed to add delivery app';
      setAppHubError(errMsg);
      setAuthError(errMsg);
    }
  };

  const handleAddGlobalCoupon = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError('');
    setGlobalCouponNotice('');
    setGlobalCouponError('');
    const code = globalCode.trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '');
    if (code.length < 3) {
      setGlobalCouponError(
        tr(language, 'কমপক্ষে ৩ অক্ষরের কুপন কোড লিখুন।', 'Coupon code must be at least 3 characters.', 'कम से कम 3 अक्षरों का कूपन कोड लिखें।')
      );
      return;
    }
    const rawVal = Number(globalVal);
    if (!Number.isFinite(rawVal) || (globalType === 'fixed_price' ? rawVal < 0 : rawVal <= 0)) {
      setGlobalCouponError(
        tr(language, 'সঠিক অফার বা ছাড়ের পরিমাণ লিখুন।', 'Enter a valid offer price or discount value.', 'सही ऑफ़र मूल्य या छूट दर्ज करें।')
      );
      return;
    }
    const parsedDays = Math.max(0, Math.round(Number(globalValidDays) || 0));
    const parsedMaxUses = Math.max(0, Math.round(Number(globalMaxUses) || 0));
    try {
      await createCouponFirestore({
        code,
        shopId: 'ALL',
        ownerUid: user.id,
        title: globalTitle.trim() || `${code} Platform Offer`,
        discountType: globalType,
        discountValue: rawVal,
        minOrderAmount: 0,
        maxDiscount: globalType === 'percent' ? Math.max(10, Number(globalMax) || 150) : undefined,
        validDays: parsedDays > 0 ? parsedDays : undefined,
        expiresAt: computeCouponExpirationIso(parsedDays),
        maxUses: parsedMaxUses > 0 ? parsedMaxUses : undefined,
        usedCount: 0,
        targetScope: globalTargetScope,
        isActive: true,
      });
      setGlobalCode('');
      setGlobalTitle('');
      const okMsg = tr(
        language,
        `প্ল্যাটফর্ম কুপন "${code}" তৈরি হয়েছে! (${parsedDays > 0 ? `${parsedDays} দিন` : 'সীমাহীন মেয়াদ'}, ${parsedMaxUses > 0 ? `সর্বোচ্চ ${parsedMaxUses} জন` : 'সীমাহীন ব্যবহারকারী'})`,
        `Platform coupon "${code}" created! (${parsedDays > 0 ? `${parsedDays} days` : 'No expiry'}, ${parsedMaxUses > 0 ? `Max ${parsedMaxUses} users` : 'Unlimited users'})`,
        `प्लेटफॉर्म कूपन "${code}" बन गया!`
      );
      setGlobalCouponNotice(okMsg);
      setNotice(okMsg);
    } catch (err: any) {
      const errMsg = err?.message || 'Coupon creation failed';
      setGlobalCouponError(errMsg);
      setAuthError(errMsg);
    }
  };

  const resetStreamPassForm = () => {
    setEditingPassId(null);
    setSpTitle('');
    setSpBadge('LIVE STREAM');
    setSpDesc('');
    setSpPrice('0');
    setSpPackType('single');
    setSpPrice7Days('');
    setSpPriceMonthly('');
    setSpPriceYearly('');
    setSpAccessCode('');
    setSpStreamUrl('');
    setSpNote('');
    setSpAccent('#7c3aed');
  };

  const populateStreamPassEdit = (sp: StreamPass) => {
    const sec = streamPassSecrets.find((s) => s.passId === sp.id);
    setEditingPassId(sp.id);
    setSpTitle(sp.title);
    setSpBadge(sp.badgeText || '');
    setSpDesc(sp.description || '');
    setSpPrice(String(sp.passPrice ?? 0));
    setSpPackType(sp.isAllAccess || sp.packType === 'all_access' ? 'all_access' : 'single');
    setSpPrice7Days(sp.price7Days !== undefined ? String(sp.price7Days) : '');
    setSpPriceMonthly(sp.priceMonthly !== undefined ? String(sp.priceMonthly) : '');
    setSpPriceYearly(sp.priceYearly !== undefined ? String(sp.priceYearly) : '');
    setSpAccessCode(sec?.accessCode || '');
    setSpStreamUrl(sec?.streamUrl || '');
    setSpNote(sec?.note || '');
    setSpAccent(sp.accentColor || '#7c3aed');
    setSpNotice('');
    setSpError('');
  };

  const handleSaveStreamPass = async (e: React.FormEvent) => {
    e.preventDefault();
    setSpNotice('');
    setSpError('');
    setAuthError('');
    const titleClean = spTitle.trim();
    const parsedPrice = Math.max(0, Math.round(Number(spPrice) || 0));
    const parsed7Days = spPrice7Days.trim() ? Math.max(0, Math.round(Number(spPrice7Days))) : undefined;
    const parsedMonthly = spPriceMonthly.trim() ? Math.max(0, Math.round(Number(spPriceMonthly))) : undefined;
    const parsedYearly = spPriceYearly.trim() ? Math.max(0, Math.round(Number(spPriceYearly))) : undefined;
    const isAllAccess = spPackType === 'all_access';
    const isPaid = parsedPrice > 0 || parsed7Days !== undefined || parsedMonthly !== undefined || parsedYearly !== undefined;

    const cleanCode = spAccessCode.trim().toUpperCase();
    const rawUrl = isAllAccess ? '' : spStreamUrl.trim();
    const normalizedUrl =
      rawUrl && !/^https?:\/\//i.test(rawUrl) ? `https://${rawUrl}` : rawUrl;
    if (!titleClean) {
      setSpError(
        tr(
          language,
          isAllAccess ? 'ভিআইপি প্যাকের নাম লিখুন।' : 'স্ট্রিম অ্যাপের নাম লিখুন।',
          isAllAccess ? 'Enter VIP pack title.' : 'Enter stream title.',
          isAllAccess ? 'VIP पैक का नाम लिखें।' : 'स्ट्रीम का नाम लिखें।'
        )
      );
      return;
    }
    if (!isAllAccess && (!normalizedUrl || !/^https?:\/\/[^\s/$.?#].[^\s]*$/i.test(normalizedUrl))) {
      setSpError(
        tr(
          language,
          'সঠিক লাইভ স্ট্রিম বা অ্যাপ লিংক (https://...) লিখুন।',
          'Enter a valid stream or app URL (https://...).',
          'सही स्ट्रीम या ऐप लिंक (https://...) दर्ज करें।'
        )
      );
      return;
    }
    if ((isPaid || isAllAccess) && cleanCode.length < 2) {
      setSpError(
        tr(
          language,
          'পেইড স্ট্রিম বা অল-অ্যাক্সেস ভিআইপি পাসের জন্য কমপক্ষে ২ অক্ষরের একটি পাসওয়ার্ড কোড দিন।',
          'Enter a preset unlock password code (min 2 chars) for paid / VIP passes.',
          'पेड या वीआईपी स्ट्रीम पास के लिए कम से कम 2 अक्षरों का पासवर्ड कोड दें।'
        )
      );
      return;
    }
    setSpSaving(true);
    try {
      const defaultBadge = !isPaid && !isAllAccess ? 'FREE LIVE' : isAllAccess ? 'ALL-ACCESS VIP' : 'STREAM PASS';
      if (editingPassId) {
        await updateStreamPassFirestore(
          editingPassId,
          {
            title: titleClean,
            description: spDesc.trim(),
            badgeText: spBadge.trim() || defaultBadge,
            passPrice: parsedPrice,
            price7Days: parsed7Days,
            priceMonthly: parsedMonthly,
            priceYearly: parsedYearly,
            isAllAccess,
            packType: spPackType,
            accentColor: spAccent || '#7c3aed',
          },
          {
            streamUrl: isAllAccess ? '' : normalizedUrl,
            accessCode: cleanCode || 'FREE',
            note: spNote.trim(),
          }
        );
        setSpNotice(
          tr(
            language,
            `"${titleClean}" স্ট্রিম পাস আপডেট হয়েছে!`,
            `Updated "${titleClean}" stream pass!`,
            `"${titleClean}" स्ट्रीम पास अपडेट हो गया!`
          )
        );
      } else {
        await createStreamPassFirestore({
          id: isAllAccess ? 'all_access' : undefined,
          title: titleClean,
          description: spDesc.trim(),
          badgeText: spBadge.trim() || defaultBadge,
          passPrice: parsedPrice,
          price7Days: parsed7Days,
          priceMonthly: parsedMonthly,
          priceYearly: parsedYearly,
          isAllAccess,
          packType: spPackType,
          accentColor: spAccent || '#7c3aed',
          streamUrl: isAllAccess ? '' : normalizedUrl,
          accessCode: cleanCode || 'FREE',
          note: spNote.trim(),
        });
        setSpNotice(
          tr(
            language,
            `"${titleClean}" স্পেশাল স্ট্রিম পাস চালু হয়েছে!`,
            `Created "${titleClean}" special stream pass!`,
            `"${titleClean}" स्पेशल स्ट्रीम पास बन गया!`
          )
        );
      }
      resetStreamPassForm();
    } catch (err: any) {
      setSpError(err?.message || 'Failed to save stream pass');
    } finally {
      setSpSaving(false);
    }
  };

  const handleExportBackup = async () => {
    setBackupLoading(true);
    setBackupNotice('');
    setBackupError('');
    try {
      const snapshot = await exportFullCloudBackupJson();
      const blob = new Blob([JSON.stringify(snapshot, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `mcart-cloud-backup-${new Date().toISOString().slice(0, 10)}.json`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      setBackupNotice(
        tr(
          language,
          'সমস্ত দোকান, প্রোডাক্ট, অর্ডার, অফার ও সেটিংস ব্যাকআপ ফাইল ডাউনলোড হয়েছে!',
          'Full Cloud Firestore backup downloaded (.json)!',
          'पूरा क्लाउड बैकअप डाउनलोड हो गया (.json)!'
        )
      );
    } catch (err: any) {
      setBackupError(err?.message || 'Backup export failed');
    } finally {
      setBackupLoading(false);
    }
  };

  const handleRestoreBackup = async (file: File) => {
    setRestoreLoading(true);
    setBackupNotice('');
    setBackupError('');
    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      const res = await restoreCloudBackupJson(user.id, parsed);
      setBackupNotice(
        tr(
          language,
          `রিস্টোর সফল হয়েছে: ${res.counts.shops} দোকান, ${res.counts.products} প্রোডাক্ট, ${res.counts.offers} অফার!`,
          `Restored cleanly: ${res.counts.shops} shops, ${res.counts.products} products, ${res.counts.offers} offers!`,
          `रीस्टोर सफल: ${res.counts.shops} दुकानें, ${res.counts.products} उत्पाद!`
        )
      );
    } catch (err: any) {
      setBackupError(err?.message || 'Backup restore failed');
    } finally {
      setRestoreLoading(false);
    }
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-8 space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <button
            type="button"
            onClick={onBack}
            className="text-xs font-semibold text-blue-700 dark:text-blue-400 hover:underline mb-2 cursor-pointer"
          >
            ← {t(language, 'backToHome')}
          </button>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
            <ShieldCheck className="w-6 h-6 text-blue-700 dark:text-blue-400" />
            <span>{t(language, 'appOwnerMenu')}</span>
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            {tr(
              language,
              `Cloud Firestore স্থায়ী ডাটাবেসে সংযুক্ত · অ্যাডমিন: ${user.email || user.name}`,
              `Connected to permanent Cloud Firestore · Admin: ${user.email || user.name}`,
              `स्थायी Cloud Firestore से जुड़ा · एडमिन: ${user.email || user.name}`
            )}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={medicineToggling}
            onClick={handleToggleMedicine}
            className={`inline-flex items-center gap-2 px-4 py-2.5 text-xs font-bold rounded-xl cursor-pointer disabled:opacity-50 ${
              medicineEnabled
                ? 'bg-amber-700 hover:bg-amber-800 text-white'
                : 'bg-emerald-700 hover:bg-emerald-800 text-white'
            }`}
          >
            <Pill className="w-4 h-4" />
            <span>
              {medicineToggling
                ? '...'
                : medicineEnabled
                  ? tr(language, 'ওষুধ ও ক্লিনিক হাইড করুন (OFF)', 'Hide Medicine & Clinic (OFF)', 'दवा व क्लिनिक छिपाएं (OFF)')
                  : tr(language, 'ওষুধ ও ক্লিনিক চালু করুন (ON)', 'Enable Medicine & Clinic (ON)', 'दवा व क्लिनिक चालू करें (ON)')}
            </span>
          </button>
          <button
            type="button"
            onClick={() => setShowPwdEditor((v) => !v)}
            className="inline-flex items-center gap-1.5 px-3 py-2.5 text-xs font-semibold border border-blue-200 dark:border-blue-800 bg-blue-50 dark:bg-blue-950/50 text-blue-800 dark:text-blue-200 rounded-xl hover:bg-blue-100 dark:hover:bg-blue-900 cursor-pointer"
          >
            <ShieldCheck className="w-3.5 h-3.5" />
            <span>{tr(language, 'পাসওয়ার্ড সেট/বদলান', 'Set/Change Password', 'पासवर्ड बदलें')}</span>
          </button>
          <button
            type="button"
            onClick={() => setPanelUnlocked(false)}
            className="inline-flex items-center gap-1.5 px-3 py-2.5 text-xs font-semibold border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 rounded-xl hover:bg-slate-50 dark:hover:bg-slate-700 cursor-pointer"
          >
            <Lock className="w-3.5 h-3.5" />
            <span>{tr(language, 'প্যানেল লক করুন', 'Lock Panel', 'लॉक करें')}</span>
          </button>
        </div>
      </div>

      {/* KPI Metrics Row */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
          <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
            {tr(language, 'মোট দোকান', 'Total Shops', 'कुल दुकानें')}
          </p>
          <p className="text-2xl font-black font-mono tabular-nums text-slate-900 dark:text-slate-100 mt-1">
            {shops.length}
          </p>
        </div>
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
          <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
            {tr(language, 'অনুমোদন বাকি', 'Pending Approval', 'लंबित अनुमोदन')}
          </p>
          <p className="text-2xl font-black font-mono tabular-nums text-amber-600 dark:text-amber-400 mt-1">
            {shops.filter((s) => s.approvalStatus === 'pending').length}
          </p>
        </div>
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
          <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
            {tr(language, 'মোট অর্ডার', 'Total Orders', 'कुल ऑर्डर')}
          </p>
          <p className="text-2xl font-black font-mono tabular-nums text-blue-700 dark:text-blue-400 mt-1">
            {orders.length}
          </p>
        </div>
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
          <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
            {tr(language, 'মোট বিক্রি', 'Gross Order Volume', 'कुल बिक्री')}
          </p>
          <p className="text-2xl font-black font-mono tabular-nums text-emerald-700 dark:text-emerald-400 mt-1">
            ₹{totalRevenue.toLocaleString()}
          </p>
        </div>
      </div>

      {notice && (
        <div className="p-3.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800 text-xs font-semibold text-emerald-800 dark:text-emerald-300">
          {notice}
        </div>
      )}
      {authError && (
        <div className="p-3.5 rounded-xl bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-900 text-xs font-semibold text-red-700 dark:text-red-300">
          {authError}
        </div>
      )}

      {/* Authorized App Owner Mobile + Password Quick Setup */}
      {(!ownerPwdLinked || showPwdEditor) && (
        <div className="bg-blue-50/80 dark:bg-blue-950/40 border border-blue-200 dark:border-blue-800 rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="space-y-1">
            <p className="text-xs font-bold text-blue-900 dark:text-blue-200">
              {tr(
                language,
                `App Owner মোবাইল (${user.mobile || PRIMARY_OWNER_MOBILE}) + পাসওয়ার্ড লগইন সক্রিয় করুন`,
                `Activate App Owner Mobile (${user.mobile || PRIMARY_OWNER_MOBILE}) + Password Login`,
                `App Owner मोबाइल (${user.mobile || PRIMARY_OWNER_MOBILE}) + पासवर्ड लॉगिन सक्रिय करें`
              )}
            </p>
            <p className="text-[11px] text-blue-800/80 dark:text-blue-300/80">
              {tr(
                language,
                'একবার আপনার পছন্দের পাসওয়ার্ড এখানে সেভ করলে Google ছাড়াও মোবাইল নম্বর ও পাসওয়ার্ড দিয়ে App Owner প্যানেলে ঢুকতে পারবেন।',
                'Save your chosen login password once so you can sign in via Mobile No + Password as well as Google Sign-In.',
                'एक बार अपना पासवर्ड यहाँ सेव करने पर आप मोबाइल नंबर + पासवर्ड से भी लॉगिन कर सकेंगे।'
              )}
            </p>
          </div>
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 shrink-0">
            <input
              type="password"
              value={ownerPwdInput}
              onChange={(e) => setOwnerPwdInput(e.target.value)}
              placeholder={tr(language, 'নতুন পাসওয়ার্ড', 'New Password (min 6)', 'नया पासवर्ड')}
              className="px-3 py-2 text-xs bg-white dark:bg-slate-900 border border-blue-300 dark:border-blue-700 rounded-xl w-full sm:w-44"
            />
            <button
              type="button"
              disabled={ownerPwdSaving || ownerPwdInput.length < 6}
              onClick={async () => {
                setAuthError('');
                setNotice('');
                setOwnerPwdSaving(true);
                try {
                  if (!user.mobile && auth.currentUser?.email?.toLowerCase() === 'ownerayan7@gmail.com') {
                    await updateMyProfile(user.id, { mobile: PRIMARY_OWNER_MOBILE });
                  }
                  await saveOrUpdateAccountPassword(ownerPwdInput);
                  setOwnerPwdLinked(true);
                  setOwnerPwdInput('');
                  setNotice(
                    tr(
                      language,
                      `মোবাইল (${user.mobile || PRIMARY_OWNER_MOBILE}) ও পাসওয়ার্ড স্থায়ীভাবে সেভ হয়েছে!`,
                      `Mobile (${user.mobile || PRIMARY_OWNER_MOBILE}) & password saved permanently!`,
                      `मोबाइल और पासवर्ड स्थायी रूप से सेव हो गए!`
                    )
                  );
                } catch (err: any) {
                  setAuthError(err?.message || 'Failed to save password');
                } finally {
                  setOwnerPwdSaving(false);
                }
              }}
              className="px-3.5 py-2 bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold rounded-xl cursor-pointer disabled:opacity-50"
            >
              {ownerPwdSaving ? '...' : tr(language, 'সেভ করুন', 'Activate', 'सेव करें')}
            </button>
          </div>
        </div>
      )}

      {/* Navigation Tabs */}
      <div className="flex overflow-x-auto sm:flex-wrap gap-2 p-1.5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl">
        {(
          [
            {
              id: 'shops',
              label: tr(language, `দোকানদার ও অনুমতি (${shops.length})`, `Shops & Approval (${shops.length})`, `दुकानें (${shops.length})`),
              icon: Store,
            },
            {
              id: 'fees',
              label: tr(language, 'ব্র্যান্ডিং, প্রথম পেজ ও পেমেন্ট', 'Branding, Hero & Payments', 'ब्रांडिंग, हीरो व पेमेंट'),
              icon: IndianRupee,
            },
            {
              id: 'offers_apps',
              label: tr(language, 'অফার, কুপন ও অ্যাপ হাব', 'Offers, Coupons & Apps', 'ऑफ़र, कूपन व ऐप्स'),
              icon: Sparkles,
            },
            {
              id: 'employees',
              label: tr(language, 'কর্মচারী ও ইউজার ম্যানেজমেন্ট', 'Team & Users Directory', 'टीम और उपयोगकर्ता'),
              icon: UserPlus,
            },
            {
              id: 'issues',
              label: tr(
                language,
                `অভিযোগ ও সমাধান${pendingIssuesCount > 0 ? ` (${pendingIssuesCount})` : ''}`,
                `Complaints & Issues${pendingIssuesCount > 0 ? ` (${pendingIssuesCount})` : ''}`,
                `शिकायतें व समाधान${pendingIssuesCount > 0 ? ` (${pendingIssuesCount})` : ''}`
              ),
              icon: HelpCircle,
            },
            {
              id: 'backup',
              label: tr(language, 'ব্যাকআপ ও রিস্টোর', 'Cloud Backup / Restore', 'बैकअप व रीस्टोर'),
              icon: Database,
            },
          ] as const
        ).map((item) => {
          const Icon = item.icon;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              className={`flex items-center gap-2 px-4 py-2.5 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
                tab === item.id
                  ? 'bg-slate-900 dark:bg-blue-600 text-white'
                  : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
              }`}
            >
              <Icon className="w-4 h-4" />
              {item.label}
            </button>
          );
        })}
      </div>

      {/* Tab 1: Shop Approval & Deletion */}
      {tab === 'shops' && (
        <div className="space-y-3">
          {shops.length === 0 ? (
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-8 text-center text-xs text-slate-500 dark:text-slate-400">
              {tr(language, 'এখনো কোনো দোকানদার রেজিস্টার করেনি।', 'No registered shops yet.', 'अभी तक कोई दुकान पंजीकृत नहीं है।')}
            </div>
          ) : (
            shops.map((sh) => (
              <div
                key={sh.id}
                className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 sm:p-5 flex flex-col gap-3"
              >
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                    <span className="font-mono font-bold text-blue-700 dark:text-blue-400">PIN {sh.pinCode}</span>
                    <span>·</span>
                    <span>{t(language, sh.category)}</span>
                    <span>·</span>
                    <span>{sh.onboardingBy}</span>
                  </div>
                  <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">
                    {pickLocalized(sh.nameI18n, sh.name, language)}
                  </h3>
                  <p className="text-xs text-slate-600 dark:text-slate-400">
                    {sh.address} · <span className="font-mono">{sh.phone}</span> · UPI:{' '}
                    <span className="font-mono">{sh.upiId || '—'}</span>
                    {sh.registrationPaymentRef ? ` · Fee Ref: ${sh.registrationPaymentRef}` : ''}
                  </p>
                  <div className="flex flex-wrap items-center gap-2 pt-1 text-xs">
                    <span
                      className={`px-2 py-0.5 text-[11px] font-bold rounded-md border ${
                        sh.registrationFeePaid
                          ? 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border-emerald-200'
                          : 'bg-amber-50 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 border-amber-200'
                      }`}
                    >
                      ₹{sh.registrationFeeAmount}: {sh.registrationFeePaid ? 'PAID' : 'UNPAID'}
                    </span>
                    {sh.couponCode && (
                      <span className="px-2 py-0.5 text-[11px] font-bold rounded-md border bg-indigo-50 dark:bg-indigo-950/60 text-indigo-800 dark:text-indigo-200 border-indigo-200 dark:border-indigo-800 font-mono">
                        Use payment by coupon code: {sh.couponCode}
                        {sh.originalFeeAmount !== undefined
                          ? ` (₹${sh.originalFeeAmount} → ₹${sh.registrationFeeAmount})`
                          : sh.discountAmount
                            ? ` (−₹${sh.discountAmount})`
                            : ''}
                      </span>
                    )}
                    <span
                      className={`px-2 py-0.5 text-[11px] font-bold rounded-md border ${
                        sh.approvalStatus === 'approved'
                          ? 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border-emerald-200'
                          : sh.approvalStatus === 'suspended'
                            ? 'bg-red-50 dark:bg-red-950/60 text-red-700 dark:text-red-300 border-red-200'
                            : 'bg-amber-50 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 border-amber-200'
                      }`}
                    >
                      {sh.approvalStatus.toUpperCase()}
                    </span>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 pt-3 border-t border-slate-100 dark:border-slate-800">
                  <button
                    type="button"
                    onClick={() => handleUpdateShop(sh, { registrationFeePaid: !sh.registrationFeePaid })}
                    className="px-2.5 py-1.5 text-xs font-semibold border border-slate-300 dark:border-slate-700 rounded-lg cursor-pointer"
                  >
                    {sh.registrationFeePaid
                      ? tr(language, 'অপরিশোধিত', 'Mark Unpaid', 'अवैतनिक')
                      : tr(language, 'ফি পরিশোধিত', 'Mark Fee Paid', 'शुल्क प्राप्त')}
                  </button>
                  {sh.approvalStatus !== 'approved' && (
                    <button
                      type="button"
                      onClick={() => handleUpdateShop(sh, { approvalStatus: 'approved', registrationFeePaid: true })}
                      className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg cursor-pointer"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      <span>{tr(language, 'ভেরিফাই ও অনুমতি দিন', 'Approve & Grant Permission', 'स्वीकृत करें')}</span>
                    </button>
                  )}
                  {sh.approvalStatus !== 'suspended' && (
                    <button
                      type="button"
                      onClick={() => handleUpdateShop(sh, { approvalStatus: 'suspended' })}
                      className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold text-red-700 dark:text-red-300 bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-900 rounded-lg cursor-pointer"
                    >
                      <Ban className="w-3.5 h-3.5" />
                      <span>{tr(language, 'সাসপেন্ড', 'Suspend', 'निलंबित करें')}</span>
                    </button>
                  )}

                  {confirmDeleteShopId === sh.id ? (
                    <div className="inline-flex items-center gap-1.5 bg-red-50 dark:bg-red-950/60 border border-red-200 rounded-lg px-2 py-1">
                      <button
                        type="button"
                        disabled={deletingShopId === sh.id}
                        onClick={() => handleDeleteShop(sh.id, sh.name)}
                        className="px-2.5 py-1 text-[11px] font-bold text-white bg-red-600 rounded cursor-pointer"
                      >
                        {deletingShopId === sh.id ? '...' : tr(language, 'হ্যাঁ, মুছে ফেলুন', 'Confirm Delete', 'हाँ, हटाएं')}
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteShopId(null)}
                        className="px-2 py-1 text-[11px] font-semibold bg-white dark:bg-slate-800 rounded border cursor-pointer"
                      >
                        {tr(language, 'বাতিল', 'Cancel', 'रद्द करें')}
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteShopId(sh.id)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-red-700 dark:text-red-300 border border-red-200 dark:border-red-900 rounded-lg cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>{tr(language, 'মুছে ফেলুন', 'Delete', 'हटाएं')}</span>
                    </button>
                  )}
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {/* Tab 2: Branding, First Page, Fees & Payment Gateway */}
      {tab === 'fees' && (
        <div className="space-y-6 max-w-3xl">
          {/* Card 1: Hero Branding */}
          <form
            onSubmit={handleSaveHeroOnly}
            className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 space-y-4"
          >
            <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
              {tr(language, '১. প্রথম পেজের ছবি ও বিবরণ পরিবর্তন', '1. First-Page Hero Customization (Permanent Cloud Save)', '1. पहला पेज कस्टमाइज़ेशन')}
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <input
                type="text"
                value={config.appName && config.appName !== 'Mcart' && config.appName !== 'Acarts' ? config.appName : 'Mycarts'}
                disabled
                readOnly
                className="w-full px-3.5 py-2.5 text-sm font-bold bg-slate-100 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg"
              />
              <input
                type="text"
                required
                value={heroTagline}
                onChange={(e) => {
                  dirtyConfigRef.current = true;
                  dirtyHeroTextRef.current = true;
                  setHeroTagline(e.target.value);
                }}
                placeholder={tr(language, 'প্রথম পেজের মূল শিরোনাম', 'First-Page Headline', 'मुख्य शीर्षक')}
                className="w-full px-3.5 py-2.5 text-sm bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg"
              />
            </div>
            <textarea
              rows={3}
              required
              value={heroDescription}
              onChange={(e) => {
                dirtyConfigRef.current = true;
                dirtyHeroTextRef.current = true;
                setHeroDescription(e.target.value);
              }}
              placeholder={tr(language, 'বিবরণ লিখুন', 'Hero description', 'विवरण')}
              className="w-full px-3.5 py-2.5 text-sm bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg"
            />
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <input
                type="text"
                value={heroHighlight1}
                onChange={(e) => {
                  dirtyConfigRef.current = true;
                  dirtyHeroTextRef.current = true;
                  setHeroHighlight1(e.target.value);
                }}
                placeholder={tr(language, 'হাইলাইট ১', 'Highlight 1', 'हाइलाइट 1')}
                className="w-full px-3.5 py-2 text-xs bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg"
              />
              <input
                type="text"
                value={heroHighlight2}
                onChange={(e) => {
                  dirtyConfigRef.current = true;
                  dirtyHeroTextRef.current = true;
                  setHeroHighlight2(e.target.value);
                }}
                placeholder={tr(language, 'হাইলাইট ২', 'Highlight 2', 'हाइलाइट 2')}
                className="w-full px-3.5 py-2 text-xs bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg"
              />
            </div>

            <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 space-y-3">
              {heroImageUrl && (
                <img
                  src={heroImageUrl}
                  alt="Hero preview"
                  referrerPolicy="no-referrer"
                  className="w-full max-w-md h-36 object-cover rounded-lg border border-slate-200 dark:border-slate-700"
                />
              )}
              <input
                type="file"
                accept="image/*"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) void handleHeroImageUpload(file);
                }}
                className="block w-full text-xs text-slate-600 dark:text-slate-300"
              />
            </div>

            {heroNotice && <p className="text-xs font-semibold text-emerald-700 dark:text-emerald-300">{heroNotice}</p>}
            {heroError && <p className="text-xs font-semibold text-red-600 dark:text-red-300">{heroError}</p>}

            <button
              type="submit"
              disabled={heroSaving || mediaUploading === 'hero'}
              className="px-5 py-2.5 bg-blue-700 hover:bg-blue-800 disabled:opacity-50 text-white text-xs font-bold rounded-xl cursor-pointer"
            >
              {heroSaving ? '...' : tr(language, 'প্রথম পেজ সেভ করুন', 'Save First-Page Settings', 'पहला पेज सेव करें')}
            </button>
          </form>

          {/* Card 2: Fees */}
          <form
            onSubmit={handleSaveFeesOnly}
            className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 space-y-4"
          >
            <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
              {tr(language, '২. প্ল্যাটফর্ম ফি সেটিংস', '2. Platform Fees Settings', '2. प्लेटफॉर्म शुल्क सेटिंग्स')}
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold mb-1">
                  {tr(language, 'দোকান রেজিস্ট্রেশন ফি (₹)', 'Shop Registration Fee (₹)', 'दुकान पंजीकरण शुल्क (₹)')}
                </label>
                <input
                  type="number"
                  min={0}
                  value={regFee}
                  onChange={(e) => {
                    dirtyConfigRef.current = true;
                    setRegFee(Number(e.target.value));
                  }}
                  className="w-full px-3.5 py-2.5 text-sm font-mono bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">
                  {tr(language, 'হাইলাইট অফার বুস্ট ফি (₹)', 'Offer Boost Fee (₹)', 'ऑफर बूस्ट शुल्क (₹)')}
                </label>
                <input
                  type="number"
                  min={0}
                  value={boostFee}
                  onChange={(e) => {
                    dirtyConfigRef.current = true;
                    setBoostFee(Number(e.target.value));
                  }}
                  className="w-full px-3.5 py-2.5 text-sm font-mono bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg"
                />
              </div>
            </div>
            {feesNotice && <p className="text-xs font-semibold text-emerald-700 dark:text-emerald-300">{feesNotice}</p>}
            {feesError && <p className="text-xs font-semibold text-red-600 dark:text-red-300">{feesError}</p>}
            <button
              type="submit"
              disabled={feesSaving}
              className="px-5 py-2.5 bg-slate-900 dark:bg-blue-600 text-white text-xs font-bold rounded-xl cursor-pointer"
            >
              {feesSaving ? '...' : tr(language, 'ফি সেভ করুন', 'Save Platform Fees', 'शुल्क सेव करें')}
            </button>
          </form>

          {/* Card 3: Payment Gateway & Razorpay */}
          <form
            onSubmit={handleSavePaymentGatewayOnly}
            className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 space-y-4"
          >
            <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
              {tr(language, '৩. পেমেন্ট গেটওয়ে ও Razorpay সেটিংস', '3. Active Payment Method & Razorpay Settings', '3. पेमेंट गेटवे और Razorpay सेटिंग्स')}
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              {(['both', 'razorpay', 'upi_qr'] as const).map((opt) => (
                <button
                  key={opt}
                  type="button"
                  onClick={() => {
                    dirtyConfigRef.current = true;
                    setOwnerPaymentGateway(opt);
                  }}
                  className={`p-3 rounded-xl border text-left text-xs font-bold cursor-pointer ${
                    ownerPaymentGateway === opt
                      ? 'bg-blue-700 border-blue-700 text-white'
                      : 'bg-white dark:bg-slate-800 border-slate-300 dark:border-slate-700'
                  }`}
                >
                  {opt === 'both'
                    ? tr(language, 'উভয়ই (Razorpay + UPI)', 'Both (Razorpay + UPI)', 'दोनों (Razorpay + UPI)')
                    : opt === 'razorpay'
                      ? tr(language, 'শুধু Razorpay', 'Razorpay Only', 'केवल Razorpay')
                      : tr(language, 'সরাসরি UPI / QR', 'Direct UPI / QR', 'डायरेक्ट UPI / QR')}
                </button>
              ))}
            </div>

            {(ownerPaymentGateway === 'razorpay' || ownerPaymentGateway === 'both') && (
              <div className="p-4 rounded-xl bg-blue-50/50 dark:bg-blue-950/30 border border-blue-200 dark:border-blue-900 space-y-3">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <input
                    type="text"
                    required
                    value={razorpayKeyId}
                    onChange={(e) => {
                      dirtyConfigRef.current = true;
                      setRzpTestResult(null);
                      setRazorpayKeyId(e.target.value);
                    }}
                    placeholder={tr(language, 'Razorpay Key ID লিখুন', 'Razorpay Key ID', 'Razorpay Key ID')}
                    className="w-full px-3.5 py-2.5 text-sm font-mono bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg"
                  />
                  <div className="relative">
                    <input
                      type={showRzpSecret ? 'text' : 'password'}
                      value={razorpayKeySecret}
                      onChange={(e) => {
                        dirtyConfigRef.current = true;
                        setRazorpayKeySecret(e.target.value);
                      }}
                      placeholder={
                        config.razorpaySecretConfigured
                          ? tr(language, 'সেভ করা আছে (বদলাতে চাইলে লিখুন)', 'Saved (enter to update)', 'सेव है (बदलने के लिए लिखें)')
                          : tr(language, 'Razorpay Key Secret (ঐচ্ছিক)', 'Razorpay Key Secret (Optional)', 'Razorpay Key Secret (वैकल्पिक)')
                      }
                      className="w-full pl-3.5 pr-10 py-2.5 text-sm font-mono bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg"
                    />
                    <button
                      type="button"
                      onClick={() => setShowRzpSecret((v) => !v)}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-500 cursor-pointer"
                    >
                      {showRzpSecret ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={rzpTesting || !razorpayKeyId.trim()}
                    onClick={handleTestRazorpayKey}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold bg-white dark:bg-slate-800 border border-blue-300 rounded-lg cursor-pointer"
                  >
                    <CreditCard className="w-3.5 h-3.5 text-blue-700" />
                    <span>{rzpTesting ? '...' : tr(language, 'Razorpay Key যাচাই করুন', 'Verify Razorpay Key', 'Razorpay वेरीफाई करें')}</span>
                  </button>
                  <span
                    className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-bold ${
                      serverSecretActive
                        ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300'
                        : 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300'
                    }`}
                  >
                    {serverSecretActive
                      ? tr(language, 'সার্ভার Secret সংযুক্ত আছে', 'Server Live Secret Active', 'सर्वर Live Secret सक्रिय है')
                      : tr(language, 'লাইভ পেমেন্টের জন্য Key Secret সেভ করুন', 'Enter Live Key Secret to Connect', 'लाइव पेमेंट के लिए Key Secret सेव करें')}
                  </span>
                  {rzpStatus.checked && (
                    <span className="text-[11px] text-slate-600 dark:text-slate-400">
                      UPI: {rzpStatus.upiEnabled ? 'ON' : 'OFF'} · Card: {rzpStatus.cardEnabled ? 'ON' : 'OFF'}
                    </span>
                  )}
                </div>
                {rzpTestResult && (
                  <p className={`text-xs font-semibold ${rzpTestResult.ok ? 'text-emerald-700 dark:text-emerald-300' : 'text-red-600 dark:text-red-300'}`}>
                    {rzpTestResult.msg}
                  </p>
                )}
              </div>
            )}

            <input
              type="text"
              value={ownerNote}
              onChange={(e) => {
                dirtyConfigRef.current = true;
                setOwnerNote(e.target.value);
              }}
              placeholder={tr(language, 'পেমেন্ট নোট', 'Settlement note', 'भुगतान नोट')}
              className="w-full px-3.5 py-2.5 text-sm bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg"
            />
            <label className="flex items-start gap-2.5 p-3 rounded-xl bg-amber-50/70 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 cursor-pointer">
              <input
                type="checkbox"
                checked={requireStreamUtrApproval}
                onChange={(e) => {
                  dirtyConfigRef.current = true;
                  setRequireStreamUtrApproval(e.target.checked);
                }}
                className="mt-0.5 w-4 h-4 accent-blue-700 rounded cursor-pointer"
              />
              <div className="min-w-0">
                <p className="text-xs font-bold text-slate-900 dark:text-slate-100">
                  {tr(
                    language,
                    'UPI/QR স্ট্রিম পাস পেমেন্টে App Owner-এর UTR যাচাইয়ের পর কোড দিন',
                    'Require App Owner Manual UTR Verification Before Issuing Stream Code',
                    'UPI/QR स्ट्रीम पास भुगतान में App Owner की UTR जांच के बाद कोड भेजें'
                  )}
                </p>
                <p className="text-[11px] text-slate-600 dark:text-slate-400">
                  {tr(
                    language,
                    'চালু থাকলে: কাস্টমার সঠিক Transaction ID / UTR দেওয়ার পর আপনি নিজের অ্যাকাউন্টে টাকা চেক করে "Approve UTR" চাপলে তবেই পাসওয়ার্ড কোড পাবেন। বন্ধ থাকলে: সঠিক Transaction ID / UTR দিলে সাথে সাথে কোড চলে যাবে।',
                    'ON: Customer receives unlock code only after you approve their submitted UTR. OFF: Valid Transaction ID / UTR releases code immediately.',
                    'ऑन: ग्राहक को कोड तभी मिलेगा जब आप UTR अप्रूव करेंगे। ऑफ: सही Transaction ID / UTR पर तुरंत कोड मिलेगा।'
                  )}
                </p>
              </div>
            </label>
            {gatewayNotice && <p className="text-xs font-semibold text-emerald-700 dark:text-emerald-300">{gatewayNotice}</p>}
            {gatewayError && <p className="text-xs font-semibold text-red-600 dark:text-red-300">{gatewayError}</p>}
            <button
              type="submit"
              disabled={gatewaySaving}
              className="px-5 py-2.5 bg-slate-900 dark:bg-blue-600 text-white text-xs font-bold rounded-xl cursor-pointer"
            >
              {gatewaySaving ? '...' : tr(language, 'গেটওয়ে সেভ করুন', 'Save Payment Gateway', 'गेटवे सेव करें')}
            </button>
          </form>

          {/* Card 4: Direct UPI & QR */}
          {(ownerPaymentGateway === 'upi_qr' || ownerPaymentGateway === 'both') && (
            <form
              onSubmit={handleSaveUpiQrOnly}
              className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 space-y-4"
            >
              <h2 className="text-base font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
                <QrCode className="w-4 h-4 text-blue-700" />
                <span>{tr(language, '৪. App Owner UPI ও QR স্ক্যানার', '4. App Owner UPI & QR Scanner', '4. App Owner UPI और QR स्कैनर')}</span>
              </h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <input
                  type="text"
                  value={ownerUpiId}
                  onChange={(e) => {
                    dirtyConfigRef.current = true;
                    setOwnerUpiId(e.target.value);
                  }}
                  placeholder={tr(language, 'App Owner UPI আইডি', 'App Owner UPI ID', 'App Owner UPI ID')}
                  className="w-full px-3.5 py-2.5 text-sm font-mono bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg"
                />
                <input
                  type="file"
                  accept="image/*"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (file) void handleOwnerQrUpload(file);
                  }}
                  className="block w-full text-xs bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg p-1.5"
                />
              </div>
              {ownerQrLinkStatus && <p className="text-xs font-semibold text-emerald-700 dark:text-emerald-300">{ownerQrLinkStatus}</p>}
              {ownerQrUrl && (
                <div className="flex items-center gap-3 p-2.5 bg-slate-50 dark:bg-slate-800 rounded-xl max-w-sm">
                  <img src={ownerQrUrl} alt="Owner QR" className="w-16 h-16 object-contain bg-white rounded p-1" />
                  <div className="text-xs font-mono truncate">{ownerUpiId}</div>
                </div>
              )}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <input
                  type="text"
                  value={ownerPayeeName}
                  onChange={(e) => {
                    dirtyConfigRef.current = true;
                    setOwnerPayeeName(e.target.value);
                  }}
                  placeholder={tr(language, 'প্রাপকের নাম', 'Payee Name', 'प्राप्तकर्ता का नाम')}
                  className="w-full px-3 py-2 text-xs bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg"
                />
                <input
                  type="tel"
                  maxLength={10}
                  value={ownerPhonePeNumber}
                  onChange={(e) => {
                    dirtyConfigRef.current = true;
                    setOwnerPhonePeNumber(e.target.value.replace(/\D/g, '').slice(0, 10));
                  }}
                  placeholder={tr(language, 'UPI মোবাইল নম্বর', 'UPI Mobile No.', 'UPI मोबाइल नंबर')}
                  className="w-full px-3 py-2 text-xs font-mono bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg"
                />
                <input
                  type="text"
                  maxLength={6}
                  value={ownerMerchantCode}
                  onChange={(e) => {
                    dirtyConfigRef.current = true;
                    setOwnerMerchantCode(e.target.value.replace(/\D/g, '').slice(0, 6));
                  }}
                  placeholder={tr(language, 'MCC কোড', 'MCC', 'MCC कोड')}
                  className="w-full px-3 py-2 text-xs font-mono bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg"
                />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <select
                  value={ownerDocumentType}
                  onChange={(e) => {
                    dirtyConfigRef.current = true;
                    setOwnerDocumentType(e.target.value);
                  }}
                  className="w-full px-3 py-2 text-xs bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg"
                >
                  <option value="PhonePe Business MID">{tr(language, 'UPI / PhonePe / GPay Business MID', 'UPI / PhonePe / GPay Business MID', 'UPI / PhonePe / GPay Business MID')}</option>
                  <option value="Trade License">{tr(language, 'ট্রেড লাইসেন্স', 'Trade License', 'ट्रेड लाइसेंस')}</option>
                  <option value="PAN Card">{tr(language, 'প্যান কার্ড', 'PAN Card', 'पैन कार्ड')}</option>
                  <option value="GSTIN">{tr(language, 'GSTIN নম্বর', 'GSTIN', 'GSTIN नंबर')}</option>
                </select>
                <input
                  type="text"
                  value={ownerDocumentNumber}
                  onChange={(e) => {
                    dirtyConfigRef.current = true;
                    setOwnerDocumentNumber(e.target.value);
                  }}
                  placeholder={tr(language, 'MID / ডকুমেন্ট নম্বর', 'MID / Document No.', 'MID / दस्तावेज़ संख्या')}
                  className="w-full px-3 py-2 text-xs font-mono bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg"
                />
              </div>
              {upiNotice && <p className="text-xs font-semibold text-emerald-700 dark:text-emerald-300">{upiNotice}</p>}
              {upiError && <p className="text-xs font-semibold text-red-600 dark:text-red-300">{upiError}</p>}
              <button
                type="submit"
                disabled={upiSaving || mediaUploading === 'ownerqr'}
                className="px-5 py-2.5 bg-emerald-700 hover:bg-emerald-800 disabled:opacity-50 text-white text-xs font-bold rounded-xl cursor-pointer"
              >
                {upiSaving ? '...' : tr(language, 'UPI ও QR সেভ করুন', 'Save UPI & QR Scanner', 'UPI व QR सेव करें')}
              </button>
            </form>
          )}

          {/* Card 5: Automatic Gmail Payment Receipt & Approval Mailer (No 16-char Password Needed) */}
          <form
            onSubmit={handleSaveGmailSmtp}
            className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 space-y-4 lg:col-span-2"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-base font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
                <Mail className="w-4 h-4 text-indigo-600" />
                <span>
                  {tr(
                    language,
                    '৫. স্বয়ংক্রিয় Gmail পেমেন্ট রসিদ ও অ্যাপ্রুভাল নোটিফিকেশন',
                    '5. Automatic Gmail Payment Receipt & Approval Alerts',
                    '5. ऑटोमैटिक Gmail पेमेंट रसीद और अप्रूवल अलर्ट'
                  )}
                </span>
              </h2>
              <span
                className={`px-2.5 py-1 rounded-full text-[11px] font-bold ${
                  emailStatus.configured
                    ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300'
                    : emailStatus.senderEmail
                    ? 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300'
                    : 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300'
                }`}
              >
                {emailStatus.configured
                  ? `${tr(language, 'সংযুক্ত', 'Live', 'सक्रिय')}: ${emailStatus.senderEmail || emailStatus.provider} (${
                      emailStatus.hasSmtp && emailStatus.hasResendKey
                        ? 'SMTP + RESEND'
                        : emailStatus.provider.toUpperCase()
                    })`
                  : emailStatus.senderEmail
                  ? `${tr(language, 'Gmail সেভড — Resend Key প্রয়োজন', 'Gmail Saved — Needs Resend Key', 'Gmail सेव्ड — Resend Key आवश्यक')}: ${emailStatus.senderEmail}`
                  : tr(language, 'এখনো Gmail সংযুক্ত নয়', 'Not Configured Yet', 'अभी सेट नहीं है')}
              </span>
            </div>

            <div className="p-3 rounded-xl bg-indigo-50/70 dark:bg-indigo-950/30 border border-indigo-200 dark:border-indigo-900 text-xs text-slate-700 dark:text-slate-300 space-y-1">
              <p className="font-bold text-indigo-900 dark:text-indigo-200">
                {tr(language, 'এটি কীভাবে কাজ করে? (১৬-অক্ষরের App Password ছাড়াই):', 'How it works (No 16-char Google App Password required):', 'यह कैसे काम करता है?')}
              </p>
              <p>
                {tr(
                  language,
                  'কাস্টমার বা দোকানদার পেমেন্ট করলে, পেমেন্ট Approve করলে বা কোনো অভিযোগের সমাধান করলে এই সিস্টেমটি আপনার সংযুক্ত প্রেরক Gmail (Reply-To) থেকে সরাসরি তাদের লগইন করা Gmail-এ রসিদ, আনলক কোড ও সমাধান ইমেইল পাঠায়। কোনো ১৬-অক্ষরের Google App Password দেওয়ার দরকার নেই।',
                  'Whenever a customer or shop owner pays, gets approved, or receives a ticket reply, the server automatically emails the receipt, unlock code, or reply to their signed-in Gmail with your saved Gmail as Reply-To. No 16-character Google password needed.',
                  'जब कोई पेमेंट करता है, अप्रूव होता है या शिकायत हल होती है, तो सिस्टम ऑटोमैटिक उनके Gmail पर रसीद व उत्तर भेज देता है। किसी 16-अक्षर के पासवर्ड की जरूरत नहीं है।'
                )}
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-400 mb-1">
                  {tr(language, 'আপনার প্রেরক / রিপ্লাই-টু Gmail *', 'Your Sender / Reply-To Gmail *', 'आपका प्रेषक Gmail *')}
                </label>
                <input
                  type="email"
                  value={smtpUser}
                  onChange={(e) => setSmtpUser(e.target.value)}
                  placeholder={emailStatus.senderEmail || 'ownerayan7@gmail.com'}
                  className="w-full px-3.5 py-2.5 text-sm bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-400 mb-1">
                  {tr(
                    language,
                    'Resend API Key (রিয়েল ইমেইল পাঠানোর জন্য — resend.com থেকে ফ্রি)',
                    'Resend API Key (for live email delivery — free at resend.com)',
                    'Resend API Key (लाइव ईमेल भेजने के लिए — resend.com पर फ्री)'
                  )}
                </label>
                <div className="relative">
                  <input
                    type={showResendKey ? 'text' : 'password'}
                    value={resendKeyInput}
                    onChange={(e) => setResendKeyInput(e.target.value)}
                    placeholder={
                      emailStatus.resendKeyMasked
                        ? `Saved: ${emailStatus.resendKeyMasked}`
                        : 're_xxxxxxxxxxxxxxxxxxxxxxxxxx'
                    }
                    className="w-full pl-3.5 pr-10 py-2.5 text-sm font-mono bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg"
                  />
                  <button
                    type="button"
                    onClick={() => setShowResendKey((v) => !v)}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-500 cursor-pointer"
                  >
                    {showResendKey ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>
            </div>

            {smtpNotice && <p className="text-xs font-semibold text-emerald-700 dark:text-emerald-300">{smtpNotice}</p>}
            {smtpError && <p className="text-xs font-semibold text-red-600 dark:text-red-300">{smtpError}</p>}

            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="submit"
                disabled={smtpSaving || !smtpUser.trim()}
                className="px-5 py-2.5 bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white text-xs font-bold rounded-xl cursor-pointer"
              >
                {smtpSaving
                  ? tr(language, 'সেভ হচ্ছে...', 'Saving...', 'सेव हो रहा है...')
                  : tr(language, 'Gmail ও ইমেইল সেটিংস সেভ করুন', 'Save Gmail Notification Settings', 'Gmail सेटिंग्स सेव करें')}
              </button>
              <button
                type="button"
                disabled={testingEmail || !emailStatus.configured}
                onClick={() => void handleSendTestEmail()}
                className="px-4 py-2.5 bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 disabled:opacity-50 text-slate-800 dark:text-slate-200 text-xs font-bold rounded-xl cursor-pointer border border-slate-300 dark:border-slate-700"
              >
                {testingEmail
                  ? tr(language, 'পাঠানো হচ্ছে...', 'Sending...', 'भेजा जा रहा है...')
                  : tr(language, 'টেস্ট ইমেইল পাঠিয়ে যাচাই করুন', 'Send Test Email', 'टेस्ट ईमेल भेजें')}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Tab 3: Offers, Global Promo Coupons & Delivery Apps */}
      {tab === 'offers_apps' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Highlight Offers */}
          <div className="lg:col-span-6 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 space-y-4">
            <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
              {tr(language, 'হাইলাইট অফারসমূহ', 'Highlight Offers', 'हाइलाइट ऑफर्स')} ({offers.length})
            </h2>
            {offers.map((of) => (
              <div
                key={of.id}
                className="border border-slate-200 dark:border-slate-800 rounded-xl p-3 flex items-center justify-between gap-3"
              >
                <div className="min-w-0 flex-1">
                  <p className="text-xs font-mono text-blue-700 dark:text-blue-400">
                    {of.shopName} · PIN {of.pinCode}
                  </p>
                  <p className="text-sm font-bold text-slate-900 dark:text-slate-100 truncate">{of.title}</p>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Boost ₹{of.boostFeePaid} {of.paymentRef ? `· ${of.paymentRef}` : ''}
                  </p>
                  {of.couponCode && (
                    <p className="mt-1 inline-block px-2 py-0.5 text-[11px] font-mono font-bold rounded bg-indigo-50 dark:bg-indigo-950/60 text-indigo-800 dark:text-indigo-200 border border-indigo-200 dark:border-indigo-800">
                      Use payment by coupon code: {of.couponCode}
                      {of.originalFeeAmount !== undefined
                        ? ` (₹${of.originalFeeAmount} → ₹${of.boostFeePaid})`
                        : of.discountAmount
                          ? ` (−₹${of.discountAmount})`
                          : ''}
                    </p>
                  )}
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={async () => {
                      const nextStatus = of.status === 'active' ? 'paused' : 'active';
                      await updateOfferStatusFirestore(of.id, nextStatus);
                      if (of.status === 'pending_system_check' && nextStatus === 'active' && of.ownerEmail) {
                        const targetShop = shops.find((s) => s.id === of.shopId);
                        if (targetShop) {
                          void notifyPaymentEvent({
                            language,
                            recipientUid: targetShop.ownerUserId,
                            recipientEmail: of.ownerEmail,
                            recipientName: of.shopName,
                            category: 'offer_boost',
                            itemTitle: of.title,
                            shopName: of.shopName,
                            originalAmount: Number(of.originalFeeAmount ?? ((of.boostFeePaid || 0) + (of.discountAmount || 0))),
                            discountAmount: Number(of.discountAmount ?? 0),
                            couponCode: of.couponCode,
                            amountPaid: Number(of.boostFeePaid ?? 0),
                            paymentMethod: of.paymentRef?.startsWith('pay_') ? 'Razorpay' : 'UPI / App Owner Verification',
                            paymentRef: of.paymentRef || of.id,
                            paymentStatus: 'approved',
                            approvalPendingFrom: 'none',
                          });
                        }
                      }
                    }}
                    className={`px-3 py-1.5 text-xs font-semibold rounded-lg border cursor-pointer ${
                      of.status === 'active'
                        ? 'bg-emerald-50 dark:bg-emerald-950/60 border-emerald-200 text-emerald-800 dark:text-emerald-300'
                        : 'bg-amber-50 dark:bg-amber-950/60 border-amber-200 text-amber-800 dark:text-amber-300'
                    }`}
                  >
                    {of.status === 'active'
                      ? tr(language, 'সক্রিয়', 'Active', 'सक्रिय')
                      : of.status === 'pending_system_check'
                        ? tr(language, 'Approve করুন', 'Approve', 'अप्रूव करें')
                        : tr(language, 'বিরতি', 'Paused', 'रुका हुआ')}
                  </button>
                  <button
                    type="button"
                    onClick={() => deleteOfferFirestore(of.id)}
                    className="p-1.5 text-slate-400 hover:text-red-600 cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            ))}
          </div>

          {/* Delivery Hub + Global Coupons */}
          <div className="lg:col-span-6 space-y-6">
            {/* Delivery, Food, Ride, Booking & Medicine Apps */}
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 space-y-4">
              <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
                {tr(
                  language,
                  'ডেলিভারি, ফুড, রাইড, বুকিং, স্ট্রিমিং ও ওষুধ অ্যাপ হাব',
                  'Delivery, Food, Ride, Booking, Streaming & Medicine Hub',
                  'डिलीवरी, फूड, राइड, बुकिंग, स्ट्रीमिंग व दवा ऐप हब'
                )}
              </h2>
              <form onSubmit={handleAddDeliveryApp} className="space-y-2.5 pb-4 border-b border-slate-100 dark:border-slate-800">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1">
                      {tr(language, 'অ্যাপের নাম', 'App Name', 'ऐप का नाम')}
                    </label>
                    <input
                      type="text"
                      required
                      value={appName}
                      onChange={(e) => setAppName(e.target.value)}
                      placeholder={tr(language, 'যেমন: Rapido, redBus, Netflix...', 'e.g. Rapido, redBus, Netflix...', 'जैसे: Rapido, redBus, Netflix...')}
                      className="w-full px-3 py-2 text-xs bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1">
                      {tr(language, 'এটি কোন ধরনের অ্যাপ (ক্যাটাগরি)', 'App Type / Category', 'यह किस प्रकार का ऐप है (कैटेगरी)')}
                    </label>
                    <select
                      value={appCat}
                      onChange={(e) => setAppCat(e.target.value as HubCategory)}
                      className="w-full px-3 py-2 text-xs bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg"
                    >
                      <option value="delivery">{tr(language, 'ডেলিভারি অ্যাপ (Delivery)', 'Delivery App', 'डिलीवरी ऐप (Delivery)')}</option>
                      <option value="food">{tr(language, 'খাবার অ্যাপ (Food)', 'Food App', 'फूड ऐप (Food)')}</option>
                      <option value="ride">{tr(language, 'রাইড অ্যাপ (Ride — Bike/Cab/Auto)', 'Ride App (Bike/Cab/Auto)', 'राइड ऐप (Ride)')}</option>
                      <option value="booking">{tr(language, 'বুকিং অ্যাপ (Booking — Train/Bus/Hotel/Movie)', 'Booking App (Train/Bus/Hotel/Movie)', 'बुकिंग ऐप (Booking)')}</option>
                      <option value="streaming">{tr(language, 'স্ট্রিমিং ও মিউজিক (Streaming — OTT/Music)', 'Streaming & Music App', 'स्ट्रीमिंग व म्यूजिक (Streaming)')}</option>
                      <option value="medicine">{tr(language, 'ওষুধ অ্যাপ (Medicine)', 'Medicine App', 'दवा ऐप (Medicine)')}</option>
                    </select>
                  </div>
                </div>
                <input
                  type="text"
                  value={appDesc}
                  onChange={(e) => setAppDesc(e.target.value)}
                  placeholder={tr(language, 'সংক্ষিপ্ত বিবরণ', 'Short description', 'संक्षिप्त विवरण')}
                  className="w-full px-3 py-2 text-xs bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg"
                />
                <div className="flex flex-col sm:flex-row gap-2">
                  <input
                    type="text"
                    inputMode="url"
                    required
                    value={appUrl}
                    onChange={(e) => setAppUrl(e.target.value)}
                    placeholder={tr(language, 'অ্যাপের ওয়েবসাইট লিংক (যেমন https://...)', 'App website link (e.g. https://...)', 'ऐप लिंक (जैसे https://...)')}
                    className="flex-1 min-w-0 px-3 py-2 text-xs bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg"
                  />
                  <button
                    type="submit"
                    className="px-4 py-2 bg-slate-900 dark:bg-blue-600 text-white text-xs font-semibold rounded-lg cursor-pointer shrink-0"
                  >
                    Add App
                  </button>
                </div>
                {appHubNotice && (
                  <p className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-400">
                    {appHubNotice}
                  </p>
                )}
                {appHubError && (
                  <p className="text-[11px] font-semibold text-red-600 dark:text-red-400">
                    {appHubError}
                  </p>
                )}
              </form>
              <div className="flex flex-wrap gap-1.5">
                {(['all', 'delivery', 'food', 'ride', 'booking', 'streaming', 'medicine'] as const).map((catKey) => {
                  const cnt =
                    catKey === 'all'
                      ? deliveryApps.length
                      : deliveryApps.filter((a) => a.category === catKey).length;
                  return (
                    <button
                      key={catKey}
                      type="button"
                      onClick={() => setAppListFilter(catKey)}
                      className={`px-2.5 py-1 text-[11px] font-semibold rounded-lg border cursor-pointer capitalize ${
                        appListFilter === catKey
                          ? 'bg-slate-900 dark:bg-blue-600 text-white border-slate-900 dark:border-blue-600'
                          : 'bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                      }`}
                    >
                      {catKey === 'all' ? 'All' : catKey} ({cnt})
                    </button>
                  );
                })}
              </div>
              <div className="space-y-2 max-h-96 overflow-y-auto pr-0.5">
                {deliveryApps
                  .filter((a) => appListFilter === 'all' || a.category === appListFilter)
                  .sort((a, b) => {
                    const order: Record<string, number> = {
                      delivery: 0,
                      food: 1,
                      ride: 2,
                      booking: 3,
                      streaming: 4,
                      medicine: 5,
                    };
                    return (order[a.category] ?? 9) - (order[b.category] ?? 9);
                  })
                  .map((app) => (
                  <div key={app.id} className="border border-slate-200 dark:border-slate-800 rounded-xl p-3 flex items-center justify-between gap-2">
                    <div className="min-w-0 flex-1">
                      <p className="text-xs font-bold truncate">
                        {app.name} · <span className="capitalize text-blue-700 dark:text-blue-400">{app.category}</span>
                      </p>
                      <a href={app.url} target="_blank" rel="noopener noreferrer" className="text-[11px] text-blue-600 inline-flex items-center gap-1 hover:underline truncate max-w-full">
                        <span className="truncate">{app.url}</span>
                        <ExternalLink className="w-3 h-3 shrink-0" />
                      </a>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => updateDeliveryAppFirestore(app.id, { isActive: !app.isActive })}
                        className={`px-2.5 py-1 text-xs font-semibold rounded-lg border cursor-pointer ${
                          app.isActive ? 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300' : 'bg-slate-100 dark:bg-slate-800 text-slate-600'
                        }`}
                      >
                        {app.isActive ? 'Enabled' : 'Disabled'}
                      </button>
                      <button
                        type="button"
                        onClick={() => deleteDeliveryAppFirestore(app.id)}
                        className="p-1.5 text-slate-400 hover:text-red-600 cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Global Promo Coupons & Master Toggles */}
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-slate-100 dark:border-slate-800">
                <div className="space-y-1">
                  <h2 className="text-base font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
                    <TicketPercent className="w-5 h-5 text-purple-600" />
                    <span>
                      {tr(
                        language,
                        'অ্যাপ ওনার কুপন ও স্ট্রিম পাস অফার মাস্টার কন্ট্রোল',
                        'App Owner Coupons & Stream Pass Offer Master Control',
                        'ऐप ओनर कूपन और स्ट्रीम पास ऑफ़र मास्टर कंट्रोल'
                      )}
                    </span>
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    {tr(
                      language,
                      'পুরো অ্যাপের কুপন সিস্টেম এবং স্ট্রিমিং প্যাক কুপন সিস্টেম চালু (ON) বা বন্ধ (OFF) রাখুন।',
                      'Globally turn ON or OFF the coupon system and stream pass coupon system.',
                      'पूरे ऐप के कूपन सिस्टम और स्ट्रीमिंग पास कूपन सिस्टम को चालू या बंद करें।'
                    )}
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-3">
                  <button
                    type="button"
                    onClick={async () => {
                      const nextVal = config.couponsEnabled === false;
                      try {
                        await saveAppConfig(user.id, { couponsEnabled: nextVal }, config.configRevision || 1);
                        setNotice(
                          nextVal
                            ? tr(language, '✓ গ্লোবাল কুপন সিস্টেম চালু করা হয়েছে।', '✓ Global coupons enabled.', '✓ ग्लोबल कूपन चालू किया गया।')
                            : tr(language, '✓ গ্লোবাল কুপন সিস্টেম বন্ধ করা হয়েছে।', '✓ Global coupons disabled.', '✓ ग्लोबल कूपन बंद किया गया।')
                        );
                      } catch (err: any) {
                        setAuthError(err?.message || 'Failed to toggle global coupons');
                      }
                    }}
                    className={`px-4 py-2 text-xs font-bold rounded-xl border transition-all cursor-pointer ${
                      config.couponsEnabled !== false
                        ? 'bg-emerald-600 text-white border-emerald-700 shadow-sm'
                        : 'bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-300 dark:border-slate-700'
                    }`}
                  >
                    {config.couponsEnabled !== false
                      ? tr(language, '🟢 গ্লোবাল কুপন: চালু (ON)', '🟢 Global Coupons: ON', '🟢 ग्लोबल कूपन: चालू')
                      : tr(language, '🔴 গ্লোবাল কুপন: বন্ধ (OFF)', '🔴 Global Coupons: OFF', '🔴 ग्लोबल कूपन: बंद')}
                  </button>

                  <button
                    type="button"
                    onClick={async () => {
                      const nextVal = config.streamCouponsEnabled === false;
                      try {
                        await saveAppConfig(user.id, { streamCouponsEnabled: nextVal }, config.configRevision || 1);
                        setNotice(
                          nextVal
                            ? tr(language, '✓ স্ট্রিমিং পাস কুপন সিস্টেম চালু করা হয়েছে।', '✓ Stream pass coupons enabled.', '✓ स्ट्रीमिंग पास कूपन चालू किए गए।')
                            : tr(language, '✓ স্ট্রিমিং পাস কুপন সিস্টেম বন্ধ করা হয়েছে।', '✓ Stream pass coupons disabled.', '✓ स्ट्रीमिंग पास कूपन बंद किए गए।')
                        );
                      } catch (err: any) {
                        setAuthError(err?.message || 'Failed to toggle stream coupons');
                      }
                    }}
                    className={`px-4 py-2 text-xs font-bold rounded-xl border transition-all cursor-pointer ${
                      config.streamCouponsEnabled !== false
                        ? 'bg-purple-600 text-white border-purple-700 shadow-sm'
                        : 'bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-300 dark:border-slate-700'
                    }`}
                  >
                    {config.streamCouponsEnabled !== false
                      ? tr(language, '🟣 স্ট্রিম পাস কুপন: চালু (ON)', '🟣 Stream Coupons: ON', '🟣 स्ट्रीम कूपन: चालू')
                      : tr(language, '🟣 স্ট্রিম পাস কুপন: বন্ধ (OFF)', '🟣 Stream Coupons: OFF', '🟣 स्ट्रीम कूपन: बंद')}
                  </button>
                </div>
              </div>

              <div className="space-y-1">
                <h2 className="text-base font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
                  <TicketPercent className="w-4 h-4 text-blue-700 shrink-0" />
                  <span>
                    {tr(
                      language,
                      'অ্যাপ ওনার অফার ও কুপন কোড (দোকানদার ও স্ট্রিম পাস)',
                      'App Owner Offer Coupons (Shop Owners & Stream Passes)',
                      'ऐप ओनर ऑफ़र कूपन (दुकानदार और स्ट्रीम पास)'
                    )}
                  </span>
                </h2>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  {tr(
                    language,
                    'দোকানদারদের অ্যাপ রেজিস্ট্রেশন ফি, হাইলাইট ভিডিও/পোস্ট বুস্ট ফি, অথবা স্ট্রিমিং পাস / VIP প্যাকের জন্য অফার কুপন তৈরি করুন।',
                    'Create promo coupons for Shop Registration Fee, Highlight Video/Post Boost Fee, or Streaming Passes & VIP Packs.',
                    'दुकान रजिस्ट्रेशन शुल्क, हाइलाइट वीडियो/पोस्ट बूस्ट शुल्क, या स्ट्रीमिंग पास व VIP पैक के लिए ऑफ़र कूपन बनाएं।'
                  )}
                </p>
              </div>
              <form onSubmit={handleAddGlobalCoupon} className="space-y-2.5 pb-3 border-b border-slate-100 dark:border-slate-800">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1">
                      {tr(language, 'কুপন কোড', 'Coupon Code', 'कूपन कोड')}
                    </label>
                    <input
                      type="text"
                      required
                      value={globalCode}
                      onChange={(e) => setGlobalCode(e.target.value.toUpperCase())}
                      placeholder={tr(language, 'যেমন: OFFER199', 'e.g. OFFER199', 'जैसे: OFFER199')}
                      className="w-full px-3 py-2 text-xs font-mono uppercase bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1">
                      {tr(language, 'কুপনের বিবরণ (ঐচ্ছিক)', 'Offer Title (Optional)', 'ऑफ़र शीर्षक (वैकल्पिक)')}
                    </label>
                    <input
                      type="text"
                      value={globalTitle}
                      onChange={(e) => setGlobalTitle(e.target.value)}
                      placeholder={tr(language, 'যেমন: দোকানদার উৎসব অফার', 'e.g. Shop Owner Special', 'जैसे: विशेष ऑफ़र')}
                      className="w-full px-3 py-2 text-xs bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1">
                    {tr(language, 'এই অফারটি কিসের জন্য প্রযোজ্য', 'What Fee / Pass This Offer Applies To', 'यह ऑफ़र किस शुल्क / पास के लिए है')}
                  </label>
                  <select
                    value={globalTargetScope}
                    onChange={(e) => setGlobalTargetScope(e.target.value as CouponTargetScope)}
                    className="w-full px-2.5 py-2 text-xs bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg"
                  >
                    <option value="shop_registration">
                      {tr(language, 'দোকানদার অ্যাপ রেজিস্ট্রেশন ফি অফার (Shop Registration Fee)', 'Shop Registration Fee Offer', 'दुकान रजिस्ट्रेशन शुल्क ऑफ़र')}
                    </option>
                    <option value="offer_boost">
                      {tr(language, 'দোকানদার হাইলাইট ভিডিও / পোস্ট বুস্ট ফি অফার (Highlight Post Fee)', 'Shop Highlight Video / Post Boost Fee Offer', 'हाइलाइट वीडियो / पोस्ट बूस्ट शुल्क ऑफ़र')}
                    </option>
                    <option value="shop_fees">
                      {tr(language, 'দোকানদার উভয় ফি (রেজিস্ট্রেশন + হাইলাইট ভিডিও/পোস্ট)', 'Both Shop Owner Fees (Registration + Highlight Post)', 'दोनों दुकानदार शुल्क (रजिस्ट्रेशन + पोस्ट)')}
                    </option>
                    <option value="stream_passes">
                      {tr(language, 'স্পেশাল স্ট্রিমিং পাস ও অল-অ্যাক্সেস ভিআইপি (Streaming Passes & VIP)', 'Special Streaming Passes & All-Access VIP', 'स्पेशल स्ट्रीमिंग पास और VIP पैक')}
                    </option>
                  </select>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1">
                      {tr(language, 'অফারের ধরন', 'Offer Type', 'ऑफ़र प्रकार')}
                    </label>
                    <select
                      value={globalType}
                      onChange={(e) => setGlobalType(e.target.value as CouponDiscountType)}
                      className="w-full px-2 py-2 text-xs bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg"
                    >
                      <option value="fixed_price">{tr(language, 'নতুন অফার দাম (₹)', 'Offer Price (₹)', 'नया ऑफ़र मूल्य (₹)')}</option>
                      <option value="percent">{tr(language, 'শতাংশ ছাড় (% Off)', '% Off', '% छूट')}</option>
                      <option value="flat">{tr(language, 'ফ্ল্যাট ছাড় (₹ Off)', '₹ Flat Off', '₹ फ्लैट छूट')}</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1">
                      {globalType === 'fixed_price'
                        ? tr(language, 'নতুন অফার টাকা (₹)', 'Offer Price (₹)', 'ऑफ़र मूल्य (₹)')
                        : globalType === 'percent'
                          ? tr(language, 'ছাড়ের হার (%)', 'Discount (%)', 'छूट (%)')
                          : tr(language, 'ছাড়ের টাকা (₹)', 'Flat Off (₹)', 'छूट राशि (₹)')}
                    </label>
                    <input
                      type="number"
                      required
                      min={globalType === 'fixed_price' ? 0 : 1}
                      value={globalVal}
                      onChange={(e) => setGlobalVal(e.target.value)}
                      className="w-full px-2.5 py-2 text-xs font-mono bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1">
                      {tr(language, 'কত দিন চলবে (দিন)', 'Valid Days (0=No limit)', 'कितने दिन चलेगा')}
                    </label>
                    <input
                      type="number"
                      min={0}
                      value={globalValidDays}
                      onChange={(e) => setGlobalValidDays(e.target.value)}
                      placeholder="7"
                      className="w-full px-2.5 py-2 text-xs font-mono bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1">
                      {tr(language, 'সর্বোচ্চ কতজন পাবে', 'Max Users (0=Unlimited)', 'अधिकतम उपयोगकर्ता')}
                    </label>
                    <input
                      type="number"
                      min={0}
                      value={globalMaxUses}
                      onChange={(e) => setGlobalMaxUses(e.target.value)}
                      placeholder="50"
                      className="w-full px-2.5 py-2 text-xs font-mono bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg"
                    />
                  </div>
                  {globalType === 'percent' ? (
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1">
                        {tr(language, 'সর্বোচ্চ ছাড় (₹)', 'Max Off (₹)', 'अधिकतम छूट (₹)')}
                      </label>
                      <input
                        type="number"
                        min={1}
                        value={globalMax}
                        onChange={(e) => setGlobalMax(e.target.value)}
                        className="w-full px-2.5 py-2 text-xs font-mono bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg"
                      />
                    </div>
                  ) : (
                    <div className="flex items-end col-span-2 sm:col-span-1">
                      <button
                        type="submit"
                        className="w-full px-3 py-2 bg-blue-700 hover:bg-blue-800 text-white text-xs font-bold rounded-lg cursor-pointer"
                      >
                        + {tr(language, 'কুপন যোগ করুন', 'Create Coupon', 'कूपन जोड़ें')}
                      </button>
                    </div>
                  )}
                </div>

                {globalType === 'percent' && (
                  <button
                    type="submit"
                    className="w-full px-3 py-2 bg-blue-700 hover:bg-blue-800 text-white text-xs font-bold rounded-lg cursor-pointer"
                  >
                    + {tr(language, 'কুপন যোগ করুন', 'Create Coupon', 'कूपन जोड़ें')}
                  </button>
                )}

                {globalCouponNotice && (
                  <p className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-400">
                    {globalCouponNotice}
                  </p>
                )}
                {globalCouponError && (
                  <p className="text-[11px] font-semibold text-red-600 dark:text-red-400">
                    {globalCouponError}
                  </p>
                )}
              </form>
              <div className="space-y-2 max-h-96 overflow-y-auto pr-0.5">
                {globalCoupons.length === 0 ? (
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    {tr(language, 'এখনো কোনো গ্লোবাল কুপন তৈরি হয়নি।', 'No global coupons created yet.', 'अभी तक कोई ग्लोबल कूपन नहीं बना है।')}
                  </p>
                ) : (
                  globalCoupons.map((cpn) => (
                    <div key={cpn.id} className="border border-slate-200 dark:border-slate-800 rounded-xl p-3 flex flex-wrap items-center justify-between gap-2">
                      <div className="min-w-0 flex-1 space-y-0.5">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="text-xs font-black font-mono text-blue-700 dark:text-blue-400">{cpn.code}</span>
                          <span
                            className={`px-1.5 py-0.5 text-[10px] font-bold rounded ${
                              cpn.isActive
                                ? 'bg-emerald-100 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300'
                                : 'bg-red-100 dark:bg-red-950/60 text-red-700 dark:text-red-300'
                            }`}
                          >
                            {cpn.isActive
                              ? tr(language, 'অফার চালু', 'Active', 'सक्रिय')
                              : tr(language, 'অফার বন্ধ', 'Closed', 'बंद')}
                          </span>
                          <span className="px-1.5 py-0.5 text-[10px] font-bold rounded bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300">
                            {cpn.targetScope === 'stream_passes'
                              ? tr(language, 'স্ট্রিমিং পাস / VIP', 'Stream Passes & VIP', 'स्ट्रीमिंग पास / VIP')
                              : cpn.targetScope === 'shop_registration'
                                ? tr(language, 'দোকান রেজিস্ট্রেশন ফি', 'Shop Registration Fee', 'दुकान रजिस्ट्रेशन शुल्क')
                                : cpn.targetScope === 'offer_boost'
                                  ? tr(language, 'হাইলাইট ভিডিও/পোস্ট ফি', 'Highlight Post Fee', 'हाइलाइट पोस्ट शुल्क')
                                  : cpn.targetScope === 'shop_fees'
                                    ? tr(language, 'দোকানদার উভয় ফি', 'Both Shop Fees', 'दोनों दुकानदार शुल्क')
                                    : cpn.targetScope === 'customer_orders'
                                      ? tr(language, 'কাস্টমার অর্ডার', 'Customer Orders', 'ग्राहक ऑर्डर')
                                      : tr(language, 'সব প্ল্যাটফর্ম অফার', 'All Platform Offers', 'सभी ऑफ़र')}
                          </span>
                        </div>
                        <p className="text-[11px] font-semibold text-slate-700 dark:text-slate-300">
                          {formatCouponValueLabel(cpn, language)}
                          {cpn.minOrderAmount > 0 ? ` · Min ₹${cpn.minOrderAmount}` : ''}
                        </p>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400">
                          {formatCouponUsageLabel(cpn, language)} · {formatCouponValidityLabel(cpn, language)}
                        </p>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() => toggleCouponFirestore(cpn.id, !cpn.isActive)}
                          className={`px-2.5 py-1 text-xs font-semibold rounded-lg border cursor-pointer ${
                            cpn.isActive
                              ? 'bg-amber-50 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 border-amber-200 dark:border-amber-800 hover:bg-amber-100'
                              : 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800 hover:bg-emerald-100'
                          }`}
                        >
                          {cpn.isActive
                            ? tr(language, 'অফার বন্ধ করুন', 'Close Offer', 'ऑफ़र बंद करें')
                            : tr(language, 'আবার চালু করুন', 'Reopen Offer', 'फिर से चालू करें')}
                        </button>
                        <button
                          type="button"
                          title={tr(language, 'অফার মুছুন', 'Delete Offer', 'ऑफ़र हटाएं')}
                          onClick={() => deleteCouponFirestore(cpn.id)}
                          className="p-1.5 text-slate-400 hover:text-red-600 cursor-pointer"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>

            {/* App Owner Exclusive: Special Streaming Passes & Free Live Streams */}
            <div className="bg-white dark:bg-slate-900 border border-purple-200 dark:border-purple-900/70 rounded-2xl p-5 space-y-4">
              <div className="space-y-1">
                <h2 className="text-base font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
                  <Tv className="w-4 h-4 text-purple-600 shrink-0" />
                  <span>
                    {tr(
                      language,
                      'App Owner স্পেশাল স্ট্রিমিং পাস ও ফ্রি লাইভ স্ট্রিম',
                      'App Owner Special Streaming Passes & Free Live Streams',
                      'App Owner स्पेशल स्ट्रीमिंग पास और फ्री लाइव स्ट्रीम'
                    )}
                  </span>
                </h2>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  {tr(
                    language,
                    'অন্যান্য সব স্ট্রিমিং অ্যাপ সবাই ফ্রি দেখতে পারবে; এখানে সেট করা স্পেশাল লাইভ খেলা বা মুভি পাসে ₹০ দিলে ফ্রি চলবে, আর টাকা সেট করলে পেমেন্টের পর স্বয়ংক্রিয়ভাবে পাসওয়ার্ড কোড কাস্টমারের Active Plan-এ যাবে।',
                    'Regular streaming apps stay open for all. Set ₹0 for a Free Live Stream, or set a pass price + preset password code so paying customers receive the code automatically in Account > Active Plan.',
                    'अन्य सभी स्ट्रीमिंग ऐप सबके लिए खुले हैं। फ्री लाइव स्ट्रीम के लिए ₹0 रखें या पेड पास के लिए कीमत व पासवर्ड कोड सेट करें।'
                  )}
                </p>
              </div>

              <form onSubmit={handleSaveStreamPass} className="space-y-2.5 pb-4 border-b border-slate-100 dark:border-slate-800">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1">
                      {spPackType === 'all_access'
                        ? tr(language, 'ভিআইপি প্যাকের নাম', 'VIP Pack Title', 'VIP पैक का नाम')
                        : tr(language, 'স্ট্রিম / অ্যাপের নাম', 'Stream / App Title', 'स्ट्रीम / ऐप का नाम')}
                    </label>
                    <input
                      type="text"
                      required
                      value={spTitle}
                      onChange={(e) => setSpTitle(e.target.value)}
                      placeholder={
                        spPackType === 'all_access'
                          ? tr(language, 'যেমন: 👑 অল-অ্যাক্সেস ভিআইপি সাবস্ক্রিপশন', 'e.g. All-Access VIP Subscription', 'जैसे: ऑल-एक्सेस वीआईपी सब्सक्रिप्शन')
                          : tr(language, 'যেমন: IPL Live Pass / Movie Night', 'e.g. Live Cricket Pass / Weekend Movie', 'जैसे: लाइव क्रिकेट पास')
                      }
                      className="w-full px-3 py-2 text-xs bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1">
                      {tr(language, 'ব্যাজ টেক্সট (যেমন FREE LIVE)', 'Badge Text (e.g. FREE LIVE)', 'बैज टेक्स्ट')}
                    </label>
                    <input
                      type="text"
                      value={spBadge}
                      onChange={(e) => setSpBadge(e.target.value)}
                      placeholder={tr(language, 'ফ্রি লাইভ / স্পোর্টস পাস', 'FREE LIVE / SPORTS PASS', 'फ्री लाइव / स्पोर्ट्स पास')}
                      className="w-full px-3 py-2 text-xs bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg"
                    />
                  </div>
                </div>

                {/* Pack Type Selector */}
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1">
                    {tr(language, 'পাসের ধরন (Pack Type)', 'Pass Type (Pack Type)', 'पास का प्रकार')}
                  </label>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setSpPackType('single');
                        if (spTitle.includes('অল-অ্যাক্সেস') || spTitle.includes('VIP')) {
                          setSpTitle('');
                        }
                        if (spBadge === 'ALL-ACCESS VIP') {
                          setSpBadge('STREAM PASS');
                        }
                      }}
                      className={`p-2 rounded-lg text-xs font-bold border text-left cursor-pointer transition-all ${
                        spPackType === 'single'
                          ? 'bg-purple-50 dark:bg-purple-950/60 border-purple-500 text-purple-700 dark:text-purple-300 ring-1 ring-purple-500'
                          : 'bg-white dark:bg-slate-800 border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-400'
                      }`}
                    >
                      📺 {tr(language, 'নির্দিষ্ট একক স্ট্রিম পাস', 'Single Stream Pass', 'सिंगल स्ट्रीम पास')}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setSpPackType('all_access');
                        if (!spTitle || spTitle === 'IPL Live Pass' || !spTitle.includes('VIP')) {
                          setSpTitle('👑 অল-অ্যাক্সেস ভিআইপি সাবস্ক্রিপশন (সব স্ট্রিম আনলক)');
                        }
                        if (!spBadge || spBadge === 'LIVE STREAM') {
                          setSpBadge('ALL-ACCESS VIP');
                        }
                      }}
                      className={`p-2 rounded-lg text-xs font-bold border text-left cursor-pointer transition-all ${
                        spPackType === 'all_access'
                          ? 'bg-amber-50 dark:bg-amber-950/60 border-amber-500 text-amber-700 dark:text-amber-300 ring-1 ring-amber-500'
                          : 'bg-white dark:bg-slate-800 border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-400'
                      }`}
                    >
                      👑 {tr(language, 'অল-অ্যাক্সেস ভিআইপি সাবস্ক্রিপশন (সব স্ট্রিম আনলক)', 'All-Access VIP (Unlocks All Streams)', 'ऑल-एक्सेस वीआईपी (सभी स्ट्रीम अनलॉक)')}
                    </button>
                  </div>
                </div>

                {/* Subscription Pack Tier Pricing */}
                <div className="p-3 bg-slate-50 dark:bg-slate-900/60 rounded-xl border border-slate-200 dark:border-slate-800 space-y-2">
                  <p className="text-[11px] font-bold text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
                    <Calendar className="w-3.5 h-3.5 text-purple-600 dark:text-purple-400" />
                    <span>{tr(language, 'সাবস্ক্রিপশন প্যাক প্রাইসিং (Pack Tiers)', 'Subscription Pack Pricing Tiers', 'सब्सक्रिप्शन पैक मूल्य')}</span>
                  </p>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                    <div>
                      <label className="block text-[10px] font-semibold text-slate-600 dark:text-slate-400 mb-0.5">
                        {tr(language, '৭ দিনের প্যাক (₹)', '7 Days Pack (₹)', '7 दिन का पैक (₹)')}
                      </label>
                      <input
                        type="number"
                        min={0}
                        value={spPrice7Days}
                        onChange={(e) => setSpPrice7Days(e.target.value)}
                        placeholder={tr(language, 'যেমন 29', 'e.g. 29', 'जैसे 29')}
                        className="w-full px-2.5 py-1.5 text-xs font-mono bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg"
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] font-semibold text-slate-600 dark:text-slate-400 mb-0.5">
                        {tr(language, 'মাসিক প্যাক (₹, ৩০ দিন)', 'Monthly Pack (₹, 30 Days)', 'मासिक पैक (₹, 30 दिन)')}
                      </label>
                      <input
                        type="number"
                        min={0}
                        value={spPriceMonthly}
                        onChange={(e) => setSpPriceMonthly(e.target.value)}
                        placeholder={tr(language, 'যেমন 99', 'e.g. 99', 'जैसे 99')}
                        className="w-full px-2.5 py-1.5 text-xs font-mono bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg"
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] font-semibold text-slate-600 dark:text-slate-400 mb-0.5">
                        {tr(language, 'বার্ষিক প্যাক (₹, ৩৬৫ দিন)', 'Yearly Pack (₹, 365 Days)', 'वार्षिक पैक (₹, 365 दिन)')}
                      </label>
                      <input
                        type="number"
                        min={0}
                        value={spPriceYearly}
                        onChange={(e) => setSpPriceYearly(e.target.value)}
                        placeholder={tr(language, 'যেমন 499', 'e.g. 499', 'जैसे 499')}
                        className="w-full px-2.5 py-1.5 text-xs font-mono bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg"
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] font-semibold text-slate-600 dark:text-slate-400 mb-0.5">
                        {tr(language, 'এককালীন / ফ্ল্যাট (₹, ০=ফ্রি)', 'Flat / Single (₹, 0=Free)', 'फ्लैट / सिंगल (₹, 0=फ्री)')}
                      </label>
                      <input
                        type="number"
                        min={0}
                        value={spPrice}
                        onChange={(e) => setSpPrice(e.target.value)}
                        placeholder="0"
                        className="w-full px-2.5 py-1.5 text-xs font-mono bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg"
                      />
                    </div>
                  </div>
                </div>

                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1">
                    {tr(language, 'খোলার পাসওয়ার্ড কোড (Single বা VIP কোড)', 'Preset Unlock Password Code (Single or VIP Code)', 'अनलॉक पासवर्ड कोड')}
                  </label>
                  <input
                    type="text"
                    value={spAccessCode}
                    onChange={(e) => setSpAccessCode(e.target.value.toUpperCase())}
                    placeholder={spPackType === 'all_access' ? 'VIPALL2026' : 'LIVE2026'}
                    className="w-full px-3 py-2 text-xs font-mono uppercase bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg"
                  />
                </div>

                {spPackType === 'single' ? (
                  <input
                    type="text"
                    inputMode="url"
                    required
                    value={spStreamUrl}
                    onChange={(e) => setSpStreamUrl(e.target.value)}
                    placeholder={tr(language, 'লাইভ স্ট্রিম / ভিডিও / অ্যাপ লিংক (https://...)', 'Live stream / video / app URL (https://...)', 'लाइव स्ट्रीम / वीडियो लिंक (https://...)')}
                    className="w-full px-3 py-2 text-xs bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg"
                  />
                ) : (
                  <div className="p-3 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 text-[11px] text-amber-900 dark:text-amber-200 leading-relaxed">
                    <strong>👑 {tr(language, 'অল-অ্যাক্সেস ভিআইপি:', 'All-Access VIP:', 'ऑल-एक्सेस वीआईपी:')}</strong>{' '}
                    {tr(
                      language,
                      'এই প্যাকে কোনো আলাদা অ্যাপ বা ভিডিও লিংক দিতে হবে না। কাস্টমার এই ভিআইপি পাসওয়ার্ড কোড পেলে অ্যাপের সমস্ত লক থাকা একক স্ট্রিম অ্যাপ এই একই ভিআইপি কোড দিয়ে খুলতে পারবেন!',
                      'No stream URL is needed here. Subscribers receive this VIP password code, which automatically unlocks ALL locked Single Stream apps across the platform!',
                      'इसमें किसी अलग ऐप या वीडियो लिंक की जरूरत नहीं है। ग्राहक इस VIP कोड से लॉक किए गए सभी सिंगल स्ट्रीम ऐप अनलॉक कर सकेंगे।'
                    )}
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <input
                    type="text"
                    value={spDesc}
                    onChange={(e) => setSpDesc(e.target.value)}
                    placeholder={tr(language, 'সংক্ষিপ্ত বর্ণনা', 'Short description', 'संक्षिप्त विवरण')}
                    className="w-full px-3 py-2 text-xs bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg"
                  />
                  <input
                    type="text"
                    value={spNote}
                    onChange={(e) => setSpNote(e.target.value)}
                    placeholder={tr(language, 'আনলকের পরের নির্দেশনা (ঐচ্ছিক)', 'Post-unlock viewer note (optional)', 'दर्शक के लिए नोट (वैकल्पिक)')}
                    className="w-full px-3 py-2 text-xs bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg"
                  />
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="submit"
                    disabled={spSaving}
                    className="px-4 py-2 bg-purple-700 hover:bg-purple-800 disabled:opacity-50 text-white text-xs font-bold rounded-lg cursor-pointer inline-flex items-center gap-1.5"
                  >
                    <Play className="w-3.5 h-3.5" />
                    <span>
                      {spSaving
                        ? '...'
                        : editingPassId
                          ? tr(language, 'স্ট্রিম পাস আপডেট করুন', 'Update Stream Pass', 'स्ट्रीम पास अपडेट करें')
                          : tr(language, '+ স্পেশাল স্ট্রিম যোগ করুন', '+ Add Special Stream Pass', '+ स्पेशल स्ट्रीम जोड़ें')}
                    </span>
                  </button>
                  {editingPassId && (
                    <button
                      type="button"
                      onClick={resetStreamPassForm}
                      className="px-3 py-2 text-xs font-semibold text-slate-600 dark:text-slate-300 border border-slate-300 dark:border-slate-700 rounded-lg cursor-pointer"
                    >
                      {tr(language, 'বাতিল', 'Cancel', 'रद्द')}
                    </button>
                  )}
                </div>
                {spNotice && <p className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-400">{spNotice}</p>}
                {spError && <p className="text-[11px] font-semibold text-red-600 dark:text-red-400">{spError}</p>}
              </form>

              {/* Configured Special Stream Passes List */}
              <div className="space-y-2 max-h-80 overflow-y-auto pr-0.5">
                {streamPasses.length === 0 ? (
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    {tr(language, 'এখনো কোনো স্পেশাল স্ট্রিমিং পাস যোগ করা হয়নি।', 'No special stream passes created yet.', 'अभी तक कोई स्पेशल स्ट्रीम पास नहीं बनाया गया है।')}
                  </p>
                ) : (
                  streamPasses.map((sp) => {
                    const sec = streamPassSecrets.find((s) => s.passId === sp.id);
                    return (
                      <div key={sp.id} className="border border-slate-200 dark:border-slate-800 rounded-xl p-3 space-y-1.5">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="min-w-0 flex-1 space-y-0.5">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="text-xs font-bold text-slate-900 dark:text-slate-100">{sp.title}</span>
                              {sp.isAllAccess && (
                                <span className="px-1.5 py-0.5 text-[10px] font-black rounded bg-amber-500 text-slate-950">
                                  VIP ALL-ACCESS
                                </span>
                              )}
                              <span className={`px-1.5 py-0.5 text-[10px] font-bold rounded ${
                                sp.passPrice === 0 && sp.price7Days === undefined && sp.priceMonthly === undefined && sp.priceYearly === undefined && !sp.isAllAccess
                                  ? 'bg-emerald-100 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300'
                                  : 'bg-purple-100 dark:bg-purple-950/60 text-purple-800 dark:text-purple-300'
                              }`}>
                                {sp.passPrice === 0 && sp.price7Days === undefined && sp.priceMonthly === undefined && sp.priceYearly === undefined && !sp.isAllAccess
                                  ? tr(language, 'ফ্রি লাইভ', 'FREE LIVE', 'फ्री लाइव')
                                  : `₹${sp.passPrice}`}
                              </span>
                              {sp.price7Days !== undefined && (
                                <span className="px-1.5 py-0.5 text-[10px] font-mono rounded bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300">
                                  7D: ₹{sp.price7Days}
                                </span>
                              )}
                              {sp.priceMonthly !== undefined && (
                                <span className="px-1.5 py-0.5 text-[10px] font-mono rounded bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300">
                                  30D: ₹{sp.priceMonthly}
                                </span>
                              )}
                              {sp.priceYearly !== undefined && (
                                <span className="px-1.5 py-0.5 text-[10px] font-mono rounded bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300">
                                  365D: ₹{sp.priceYearly}
                                </span>
                              )}
                              <span className={`px-1.5 py-0.5 text-[10px] font-bold rounded ${
                                sp.isActive
                                  ? 'bg-blue-100 dark:bg-blue-950/60 text-blue-800 dark:text-blue-300'
                                  : 'bg-red-100 dark:bg-red-950/60 text-red-700 dark:text-red-300'
                              }`}>
                                {sp.isActive ? tr(language, 'চালু', 'Active', 'सक्रिय') : tr(language, 'বন্ধ', 'Closed', 'बंद')}
                              </span>
                            </div>
                            {sec && (
                              <p className="text-[11px] font-mono text-slate-600 dark:text-slate-400 truncate">
                                <KeyRound className="w-3 h-3 inline mr-1 text-amber-600" />
                                Code: <strong className="text-slate-900 dark:text-slate-200">{sec.accessCode}</strong>
                                {sec.streamUrl
                                  ? ` · ${sec.streamUrl}`
                                  : sp.isAllAccess
                                    ? ` · ${tr(language, 'সব লক থাকা স্ট্রিম আনলক করবে', 'Unlocks all locked single streams', 'सभी लॉक स्ट्रीम अनलॉक करता है')}`
                                    : ''}
                              </p>
                            )}
                          </div>
                          <div className="flex items-center gap-1.5 shrink-0">
                            <button
                              type="button"
                              onClick={() => populateStreamPassEdit(sp)}
                              title={tr(language, 'এডিট করুন', 'Edit', 'संपादित करें')}
                              className="p-1.5 text-slate-500 hover:text-blue-700 cursor-pointer"
                            >
                              <Edit3 className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => updateStreamPassFirestore(sp.id, { isActive: !sp.isActive })}
                              className={`px-2 py-1 text-[11px] font-semibold rounded-lg border cursor-pointer ${
                                sp.isActive
                                  ? 'bg-amber-50 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 border-amber-200 dark:border-amber-800'
                                  : 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800'
                              }`}
                            >
                              {sp.isActive
                                ? tr(language, 'বন্ধ করুন', 'Close Offer', 'बंद करें')
                                : tr(language, 'চালু করুন', 'Reopen Offer', 'चालू करें')}
                            </button>
                            <button
                              type="button"
                              onClick={() => deleteStreamPassFirestore(sp.id)}
                              className="p-1.5 text-slate-400 hover:text-red-600 cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>

              {/* Stream Pass Payment Details & Subscribers */}
              {streamPassSubs.length > 0 && (
                <div className="pt-3 border-t border-slate-100 dark:border-slate-800 space-y-2">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-slate-400">
                    {tr(language, 'স্ট্রিম পাস পেমেন্ট ও সাবস্ক্রাইবার', 'Stream Pass Payment Details & Subscribers', 'स्ट्रीम पास पेमेंट विवरण')} ({streamPassSubs.length})
                  </h3>
                  <div className="space-y-2 max-h-72 overflow-y-auto pr-0.5">
                    {streamPassSubs.map((sub) => {
                      const isExpired = sub.expiresAt ? Date.parse(sub.expiresAt) < Date.now() : false;
                      const daysLeft = sub.expiresAt
                        ? Math.max(0, Math.ceil((Date.parse(sub.expiresAt) - Date.now()) / (1000 * 60 * 60 * 24)))
                        : null;
                      return (
                        <div key={sub.id} className="border border-slate-200 dark:border-slate-800 rounded-xl p-3 flex flex-wrap items-center justify-between gap-2 text-xs">
                          <div className="min-w-0 flex-1 space-y-0.5">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <p className="font-bold text-slate-900 dark:text-slate-100 truncate">
                                {sub.userName} ({sub.userMobile || sub.userEmail || 'User'}) · {sub.passTitle}
                              </p>
                              {sub.planDuration && (
                                <span className="px-1.5 py-0.2 text-[10px] font-mono rounded bg-purple-100 dark:bg-purple-950/60 text-purple-700 dark:text-purple-300">
                                  {sub.planDuration === '7_days' ? '7 Days' : sub.planDuration === 'monthly' ? '30 Days' : sub.planDuration === 'yearly' ? '365 Days' : sub.planDuration}
                                </span>
                              )}
                              {sub.expiresAt && (
                                <span className={`px-1.5 py-0.2 text-[10px] font-mono rounded ${
                                  isExpired
                                    ? 'bg-red-100 dark:bg-red-950/60 text-red-700 dark:text-red-300'
                                    : 'bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300'
                                }`}>
                                  {isExpired ? 'Expired' : `${daysLeft}d left`}
                                </span>
                              )}
                            </div>
                            <p className="text-[11px] font-mono text-slate-600 dark:text-slate-400">
                              Paid ₹{sub.amountPaid} · {sub.paymentMethod} {sub.paymentRef ? `· ${sub.paymentRef}` : ''}
                            </p>
                            <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                              {sub.couponCode && (
                                <span className="px-2 py-0.5 text-[10px] font-mono font-bold rounded bg-indigo-50 dark:bg-indigo-950/60 text-indigo-800 dark:text-indigo-200 border border-indigo-200 dark:border-indigo-800">
                                  Use payment by coupon code: {sub.couponCode}
                                  {sub.discountAmount ? ` (−₹${sub.discountAmount})` : ''}
                                </span>
                              )}
                              <span className={`px-1.5 py-0.5 text-[10px] font-bold rounded ${
                                sub.status === 'pending'
                                  ? 'bg-orange-100 dark:bg-orange-950/60 text-orange-800 dark:text-orange-300'
                                  : sub.status === 'revoked'
                                    ? 'bg-red-100 dark:bg-red-950/60 text-red-700 dark:text-red-300'
                                    : sub.unlockedInApp
                                      ? 'bg-emerald-100 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300'
                                      : 'bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300'
                              }`}>
                                {sub.status === 'pending'
                                  ? tr(language, 'UTR যাচাই বাকি', 'Pending UTR Check', 'UTR जांच बाकी')
                                  : sub.status === 'revoked'
                                    ? tr(language, 'বাতিল', 'Revoked', 'रद्द')
                                    : sub.unlockedInApp
                                      ? tr(language, 'আনলক সম্পন্ন', 'Unlocked', 'अनलॉक')
                                      : tr(language, 'কোড পাঠানো হয়েছে', 'Code Sent', 'कोड भेजा गया')}
                              </span>
                            </div>
                          </div>
                          <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                            {sub.status === 'pending' ? (
                              <>
                                <button
                                  type="button"
                                  onClick={async () => {
                                    await adminUpdateStreamSubStatusFirestore(sub.id, 'active');
                                    const secret = await getStreamPassSecretFirestore(sub.passId).catch(() => null);
                                    void notifyPaymentEvent({
                                      language,
                                      recipientUid: sub.userId,
                                      recipientEmail: sub.userEmail,
                                      recipientName: sub.userName,
                                      category: 'stream_pass',
                                      itemTitle: sub.passTitle,
                                      originalAmount: Number(sub.originalAmount ?? ((sub.amountPaid || 0) + (sub.discountAmount || 0))),
                                      discountAmount: Number(sub.discountAmount ?? 0),
                                      couponCode: sub.couponCode,
                                      amountPaid: Number(sub.amountPaid ?? 0),
                                      paymentMethod: sub.paymentMethod === 'razorpay' ? 'Razorpay' : sub.paymentMethod === 'free' ? 'Free / Coupon' : 'UPI / QR',
                                      paymentRef: sub.paymentRef,
                                      paymentStatus: 'approved',
                                      approvalPendingFrom: 'none',
                                      durationDays: sub.durationDays,
                                      planDuration: sub.planDuration,
                                      expiresAt: sub.expiresAt,
                                      accessCode: secret?.accessCode,
                                    });
                                  }}
                                  className="px-2.5 py-1 text-[11px] font-bold rounded-lg border bg-emerald-600 hover:bg-emerald-500 text-white border-emerald-600 cursor-pointer"
                                >
                                  ✓ {tr(language, 'UTR যাচাই ও কোড পাঠান', 'Approve UTR & Send Code', 'UTR अप्रूव कर कोड भेजें')}
                                </button>
                                <button
                                  type="button"
                                  onClick={async () => {
                                    await adminUpdateStreamSubStatusFirestore(sub.id, 'revoked');
                                    void notifyPaymentEvent({
                                      language,
                                      recipientUid: sub.userId,
                                      recipientEmail: sub.userEmail,
                                      recipientName: sub.userName,
                                      category: 'stream_pass',
                                      itemTitle: sub.passTitle,
                                      originalAmount: Number(sub.originalAmount ?? ((sub.amountPaid || 0) + (sub.discountAmount || 0))),
                                      discountAmount: Number(sub.discountAmount ?? 0),
                                      couponCode: sub.couponCode,
                                      amountPaid: Number(sub.amountPaid ?? 0),
                                      paymentMethod: sub.paymentMethod === 'razorpay' ? 'Razorpay' : 'UPI / QR',
                                      paymentRef: sub.paymentRef,
                                      paymentStatus: 'rejected',
                                      approvalPendingFrom: 'none',
                                      durationDays: sub.durationDays,
                                      planDuration: sub.planDuration,
                                    });
                                  }}
                                  className="px-2.5 py-1 text-[11px] font-semibold rounded-lg border bg-red-50 dark:bg-red-950/50 text-red-700 dark:text-red-300 border-red-200 dark:border-red-800 cursor-pointer"
                                >
                                  {tr(language, 'বাতিল', 'Reject', 'रद्द करें')}
                                </button>
                              </>
                            ) : (
                              <button
                                type="button"
                                onClick={async () => {
                                  const nextStatus = sub.status === 'active' ? 'revoked' : 'active';
                                  await adminUpdateStreamSubStatusFirestore(sub.id, nextStatus);
                                  const secret =
                                    nextStatus === 'active'
                                      ? await getStreamPassSecretFirestore(sub.passId).catch(() => null)
                                      : null;
                                  void notifyPaymentEvent({
                                    language,
                                    recipientUid: sub.userId,
                                    recipientEmail: sub.userEmail,
                                    recipientName: sub.userName,
                                    category: 'stream_pass',
                                    itemTitle: sub.passTitle,
                                    originalAmount: Number(sub.originalAmount ?? ((sub.amountPaid || 0) + (sub.discountAmount || 0))),
                                    discountAmount: Number(sub.discountAmount ?? 0),
                                    couponCode: sub.couponCode,
                                    amountPaid: Number(sub.amountPaid ?? 0),
                                    paymentMethod: sub.paymentMethod === 'razorpay' ? 'Razorpay' : 'UPI / QR',
                                    paymentRef: sub.paymentRef,
                                    paymentStatus: nextStatus === 'active' ? 'approved' : 'rejected',
                                    approvalPendingFrom: 'none',
                                    durationDays: sub.durationDays,
                                    planDuration: sub.planDuration,
                                    expiresAt: sub.expiresAt,
                                    accessCode: secret?.accessCode,
                                  });
                                }}
                                className={`px-2.5 py-1 text-[11px] font-semibold rounded-lg border cursor-pointer shrink-0 ${
                                  sub.status === 'active'
                                    ? 'bg-red-50 dark:bg-red-950/50 text-red-700 dark:text-red-300 border-red-200 dark:border-red-800'
                                    : 'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800'
                                }`}
                              >
                                {sub.status === 'active'
                                  ? tr(language, 'অ্যাক্সেস বন্ধ', 'Revoke', 'रद्द करें')
                                  : tr(language, 'পুনরায় চালু', 'Re-activate', 'फिर से चालू')}
                              </button>
                            )}
                            {confirmDeleteSubId === sub.id ? (
                              <div className="inline-flex items-center gap-1.5">
                                <button
                                  type="button"
                                  disabled={deletingSubId === sub.id}
                                  onClick={async () => {
                                    setDeletingSubId(sub.id);
                                    try {
                                      await deleteStreamPassSubscriptionFirestore(sub.id);
                                      setConfirmDeleteSubId(null);
                                    } catch (err: any) {
                                      setSpError(err?.message || 'Failed to delete subscriber record');
                                    } finally {
                                      setDeletingSubId(null);
                                    }
                                  }}
                                  className="px-2.5 py-1 text-[11px] font-bold rounded-lg bg-red-600 hover:bg-red-700 text-white cursor-pointer disabled:opacity-50"
                                >
                                  {deletingSubId === sub.id
                                    ? '...'
                                    : tr(language, 'হ্যাঁ, চিরতরে ডিলিট করুন', 'Confirm Delete', 'पक्का हटाएं')}
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteSubId(null)}
                                  className="px-2 py-1 text-[11px] font-semibold rounded-lg bg-slate-200 dark:bg-slate-700 text-slate-700 dark:text-slate-200 cursor-pointer"
                                >
                                  {tr(language, 'বাতিল', 'Cancel', 'रद्द')}
                                </button>
                              </div>
                            ) : (
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteSubId(sub.id)}
                                className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-bold rounded-lg bg-red-100 hover:bg-red-200 dark:bg-red-950 dark:hover:bg-red-900 text-red-800 dark:text-red-200 border border-red-300 dark:border-red-800 cursor-pointer"
                              >
                                <Trash2 className="w-3 h-3" />
                                <span>{tr(language, 'ডিলিট', 'Delete', 'हटाएं')}</span>
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Tab 4: Google Email Employee Invite, Employees Directory & Client Details */}
      {tab === 'employees' && (() => {
        const activeEmployees = allUsers.filter((u) => u.role === 'employee');
        const pendingInvites = roleInvites.filter((i) => !i.claimed);
        const q = userSearchQuery.trim().toLowerCase();
        const filteredUsers = allUsers.filter((u) => {
          if (userRoleFilter !== 'all' && u.role !== userRoleFilter) return false;
          if (!q) return true;
          return (
            (u.name || '').toLowerCase().includes(q) ||
            (u.email || '').toLowerCase().includes(q) ||
            (u.mobile || '').includes(q) ||
            (u.contactNumber || '').includes(q) ||
            (u.pinCode || '').includes(q) ||
            (u.areaName || '').toLowerCase().includes(q) ||
            (u.address || '').toLowerCase().includes(q)
          );
        });

        const renderInlineUserEditor = (u: UserProfile) => (
          <form
            onSubmit={(e) => handleUpdateUserRole(e, u)}
            className="pt-3 border-t border-slate-200 dark:border-slate-700 grid grid-cols-1 sm:grid-cols-2 gap-2.5"
          >
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1">
                {tr(language, 'রোল (Role)', 'Role', 'भूमिका')}
              </label>
              <select
                value={editUserRole}
                onChange={(e) => setEditUserRole(e.target.value as UserRole)}
                className="w-full px-3 py-2 text-xs bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg"
              >
                <option value="customer">{tr(language, 'কাস্টমার (Customer)', 'Customer', 'ग्राहक')}</option>
                <option value="employee">{tr(language, 'কর্মচারী (Field Officer)', 'Employee (Field Officer)', 'कर्मचारी (फील्ड ऑफिसर)')}</option>
                <option value="shop_owner">{tr(language, 'দোকানদার (Shop Owner)', 'Shop Owner', 'दुकानदार')}</option>
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1">
                {tr(language, 'মোবাইল নম্বর (১০ সংখ্যা)', 'Mobile No (10 digits)', 'मोबाइल नंबर')}
              </label>
              <input
                type="tel"
                maxLength={10}
                value={editUserMobile}
                onChange={(e) => setEditUserMobile(e.target.value.replace(/\D/g, '').slice(0, 10))}
                placeholder={tr(language, '১০-অঙ্কের মোবাইল', '10-digit Mobile', '10-अंकीय मोबाइल')}
                className="w-full px-3 py-2 text-xs font-mono bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1">
                {tr(language, 'PIN কোড', 'PIN Code', 'PIN कोड')}
              </label>
              <input
                type="text"
                maxLength={6}
                value={editUserPin}
                onChange={(e) => setEditUserPin(e.target.value.replace(/\D/g, '').slice(0, 6))}
                placeholder={tr(language, '৬-অঙ্কের PIN', '6-digit PIN', '6-अंकीय PIN')}
                className="w-full px-3 py-2 text-xs font-mono bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1">
                {tr(language, 'এলাকা (Area)', 'Area Name', 'क्षेत्र')}
              </label>
              <input
                type="text"
                value={editUserArea}
                onChange={(e) => setEditUserArea(e.target.value)}
                placeholder={tr(language, 'এলাকার নাম', 'Area Name', 'क्षेत्र का नाम')}
                className="w-full px-3 py-2 text-xs bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1">
                {tr(language, 'পদবী / পেশা', 'Profession', 'पद')}
              </label>
              <input
                type="text"
                value={editUserProf}
                onChange={(e) => setEditUserProf(e.target.value)}
                placeholder={tr(language, 'পদবী / পেশা', 'Profession', 'पद')}
                className="w-full px-3 py-2 text-xs bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1">
                {tr(language, 'সাপোর্ট ফোন', 'Support Contact No', 'संपर्क नंबर')}
              </label>
              <input
                type="tel"
                maxLength={10}
                value={editUserContact}
                onChange={(e) => setEditUserContact(e.target.value.replace(/\D/g, '').slice(0, 10))}
                placeholder={tr(language, 'সাপোর্ট ফোন নম্বর', 'Support Phone', 'सपोर्ट फ़ोन नंबर')}
                className="w-full px-3 py-2 text-xs font-mono bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg"
              />
            </div>
            <button
              type="submit"
              className="sm:col-span-2 px-4 py-2 bg-blue-700 hover:bg-blue-800 text-white text-xs font-bold rounded-lg cursor-pointer"
            >
              {tr(language, 'তথ্য সেভ করুন', 'Save Role & Details', 'सेव करें')}
            </button>
          </form>
        );

        return (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
            {/* Left Column: Employee Registration Form + Support Directory */}
            <div className="lg:col-span-5 space-y-5 min-w-0">
              <form
                onSubmit={handleInviteEmployee}
                className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 sm:p-5 space-y-3"
              >
                <h2 className="text-base font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
                  <Mail className="w-4 h-4 text-blue-700 shrink-0" />
                  <span>
                    {tr(
                      language,
                      'কর্মচারী রেজিস্ট্রেশন ও Gmail যুক্ত করুন',
                      'Add Employee via Google (Gmail)',
                      'Google (Gmail) से कर्मचारी जोड़ें'
                    )}
                  </span>
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                  {tr(
                    language,
                    'এখানে কর্মচারীর সঠিক Gmail ঠিকানা যুক্ত করলে শুধুমাত্র সেই অনুমোদিত কর্মচারীরাই Employee অপশনে Google / মোবাইল+পাসওয়ার্ড দিয়ে লগইন ভেরিফিকেশন করতে পারবেন (অন্য কেউ নয়)।',
                    'Add the employee’s exact Gmail address here so ONLY approved employees can pass Google / Mobile+Password verification inside the Employee option.',
                    'यहाँ कर्मचारी का सही Gmail जोड़ें ताकि केवल स्वीकृत कर्मचारी ही Employee पैनल में लॉगिन सत्यापन कर सकें।'
                  )}
                </p>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    {tr(language, 'কর্মচারীর Gmail ঠিকানা (লগইন ভেরিফিকেশন) *', 'Employee Gmail Address (For Login Verification) *', 'कर्मचारी Gmail *')}
                  </label>
                  <input
                    type="email"
                    required
                    value={empEmail}
                    onChange={(e) => setEmpEmail(e.target.value)}
                    placeholder="example.employee@gmail.com"
                    className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    {tr(language, 'কর্মচারীর পুরো নাম *', 'Employee Full Name *', 'कर्मचारी का पूरा नाम *')}
                  </label>
                  <input
                    type="text"
                    required
                    value={empName}
                    onChange={(e) => setEmpName(e.target.value)}
                    placeholder={tr(language, 'নাম লিখুন', 'Full Name', 'नाम लिखें')}
                    className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                      {tr(language, 'এলাকার PIN (৬ সংখ্যা) *', 'Assigned PIN (6 digits) *', 'PIN कोड *')}
                    </label>
                    <input
                      type="text"
                      required
                      maxLength={6}
                      value={empPinCode}
                      onChange={(e) => setEmpPinCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                      placeholder={tr(language, 'যেমন 721641', 'e.g. 721641', 'जैसे 721641')}
                      className="w-full px-3 py-2 text-sm font-mono bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                      {tr(language, 'এলাকার নাম', 'Area Name', 'क्षेत्र का नाम')}
                    </label>
                    <input
                      type="text"
                      value={empAreaName}
                      onChange={(e) => setEmpAreaName(e.target.value)}
                      placeholder={tr(language, 'যেমন: তমলুক / কলকাতা', 'Area Name', 'क्षेत्र')}
                      className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    {tr(language, 'পদবী / দায়িত্ব *', 'Profession / Role *', 'पद *')}
                  </label>
                  <input
                    type="text"
                    required
                    value={empProfession}
                    onChange={(e) => setEmpProfession(e.target.value)}
                    placeholder={tr(language, 'ফিল্ড অফিসার ও কাস্টমার কেয়ার', 'Field Officer & Customer Care', 'फील्ड ऑफिसर व कस्टमर केयर')}
                    className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    {tr(language, 'মোবাইল ও সাপোর্ট নম্বর (১০ সংখ্যা) *', 'Mobile / Support Phone (10 digits) *', 'मोबाइल नंबर *')}
                  </label>
                  <input
                    type="tel"
                    required
                    maxLength={10}
                    value={empContactNumber}
                    onChange={(e) => setEmpContactNumber(e.target.value.replace(/\D/g, '').slice(0, 10))}
                    placeholder={tr(language, '১০-অঙ্কের মোবাইল নম্বর', '10-digit Mobile Number', '10-अंकीय मोबाइल नंबर')}
                    className="w-full px-3 py-2 text-sm font-mono bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg"
                  />
                </div>

                <button
                  type="submit"
                  disabled={invitingEmp}
                  className="w-full py-2.5 bg-blue-700 hover:bg-blue-800 disabled:opacity-50 text-white text-xs font-bold rounded-xl cursor-pointer"
                >
                  {invitingEmp
                    ? '...'
                    : tr(language, 'কর্মচারী রেজিস্ট্রেশন সেভ করুন', 'Save & Authorize Employee Gmail', 'कर्मचारी सेव करें')}
                </button>
              </form>

              {/* Support Directory Quick List */}
              {supportOfficers.length > 0 && (
                <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 sm:p-5 space-y-2.5">
                  <p className="text-xs font-bold text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
                    <Phone className="w-3.5 h-3.5 text-blue-700 dark:text-blue-400" />
                    <span>
                      {tr(language, 'পাবলিক সাপোর্ট ডিরেক্টরি', 'Public Support Directory', 'सार्वजनिक सहायता निर्देशिका')} ({supportOfficers.length})
                    </span>
                  </p>
                  {supportOfficers.map((sup) => (
                    <div
                      key={sup.id}
                      className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200/70 dark:border-slate-700/70 flex items-start justify-between gap-2 text-xs"
                    >
                      <div className="min-w-0 flex-1 space-y-0.5">
                        <p className="font-bold text-slate-900 dark:text-slate-100 break-words">{sup.name}</p>
                        <p className="text-[11px] font-mono text-slate-500 dark:text-slate-400 break-all">
                          PIN {sup.pinCode} · {sup.contactNumber} · {sup.areaName}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => deleteSupportOfficerFirestore(sup.id)}
                        title={tr(language, 'মুছে ফেলুন', 'Delete', 'हटाएं')}
                        className="p-1.5 text-slate-400 hover:text-red-600 cursor-pointer shrink-0"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Right Column: Dedicated Employees Card + Mobile-Friendly Client/Customer Directory */}
            <div className="lg:col-span-7 space-y-5 min-w-0">
              {/* Card 1: Clear Employees & Pending Gmail Invites Directory */}
              <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 sm:p-5 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="text-base font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
                      <Briefcase className="w-4 h-4 text-blue-700 dark:text-blue-400 shrink-0" />
                      <span>
                        {tr(
                          language,
                          `কর্মচারী তালিকা (${activeEmployees.length} সক্রিয় · ${pendingInvites.length} অপেক্ষমাণ)`,
                          `Employees & Gmail Invites (${activeEmployees.length} Active · ${pendingInvites.length} Pending)`,
                          `कर्मचारी सूची (${activeEmployees.length} सक्रिय · ${pendingInvites.length} लंबित)`
                        )}
                      </span>
                    </h3>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                      {tr(
                        language,
                        'অ্যাপের সমস্ত কর্মচারীর বিস্তারিত, Gmail ও ডিলিট কন্ট্রোল',
                        'Manage all authorized employees, their verification Gmail, mobile, PIN, and remove access anytime.',
                        'सभी कर्मचारियों का विवरण देखें या उन्हें हटाएं।'
                      )}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => void loadDirectory()}
                    className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold border border-slate-300 dark:border-slate-700 rounded-lg cursor-pointer shrink-0"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${loadingDirectory ? 'animate-spin' : ''}`} />
                    <span>{tr(language, 'রিফ্রেশ', 'Refresh', 'रिफ्रेश')}</span>
                  </button>
                </div>

                {/* Active Employees List */}
                {activeEmployees.length === 0 && pendingInvites.length === 0 ? (
                  <p className="text-xs text-slate-500 dark:text-slate-400 bg-slate-50 dark:bg-slate-800/50 rounded-xl p-4">
                    {tr(
                      language,
                      'এখনো কোনো কর্মচারী যুক্ত করা হয়নি। বাঁদিকের ফর্ম থেকে কর্মচারীর Gmail দিয়ে যুক্ত করুন।',
                      'No employees added yet. Use the form to authorize an employee Gmail.',
                      'अभी तक कोई कर्मचारी नहीं जोड़ा गया है।'
                    )}
                  </p>
                ) : (
                  <div className="space-y-3">
                    {activeEmployees.map((emp) => (
                      <div
                        key={emp.id}
                        className="border border-blue-200/80 dark:border-blue-900/60 bg-blue-50/30 dark:bg-blue-950/20 rounded-xl p-3.5 sm:p-4 space-y-2.5"
                      >
                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                          <div className="min-w-0">
                            <p className="text-sm sm:text-base font-bold text-slate-900 dark:text-slate-100 break-words">
                              {emp.name}
                            </p>
                            <p className="text-[11px] text-slate-500 dark:text-slate-400 break-words">
                              {emp.profession || 'Field Officer & Customer Care'}
                            </p>
                          </div>
                          <span className="self-start sm:self-center px-2.5 py-0.5 text-[11px] font-bold rounded-md bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800 shrink-0">
                            {tr(language, 'সক্রিয় কর্মচারী (Employee)', 'Active Employee', 'सक्रिय कर्मचारी')}
                          </span>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs bg-white/80 dark:bg-slate-900/70 rounded-lg p-2.5 border border-slate-200/70 dark:border-slate-700/70">
                          <div className="min-w-0">
                            <span className="text-[10px] font-semibold uppercase tracking-wide text-slate-400 block">
                              Gmail
                            </span>
                            <span className="font-mono text-slate-800 dark:text-slate-200 break-all">
                              {emp.email || '—'}
                            </span>
                          </div>
                          <div className="min-w-0">
                            <span className="text-[10px] font-semibold uppercase tracking-wide text-slate-400 block">
                              {tr(language, 'মোবাইল নম্বর', 'Mobile / Phone', 'मोबाइल नंबर')}
                            </span>
                            <span className="font-mono text-slate-800 dark:text-slate-200 break-all">
                              {emp.mobile || emp.contactNumber || '—'}
                            </span>
                          </div>
                          <div className="min-w-0 sm:col-span-2">
                            <span className="text-[10px] font-semibold uppercase tracking-wide text-slate-400 block">
                              {tr(language, 'PIN ও এলাকা', 'Assigned PIN & Area', 'PIN और क्षेत्र')}
                            </span>
                            <span className="font-mono font-semibold text-blue-700 dark:text-blue-400">
                              PIN {emp.pinCode || '—'}
                            </span>{' '}
                            · <span className="text-slate-700 dark:text-slate-300 break-words">{emp.areaName || '—'}</span>
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-2">
                          <button
                            type="button"
                            onClick={() => {
                              if (editingUserId === emp.id) {
                                setEditingUserId(null);
                              } else {
                                setEditingUserId(emp.id);
                                setEditUserRole(emp.role);
                                setEditUserPin(emp.pinCode || '');
                                setEditUserArea(emp.areaName || '');
                                setEditUserProf(emp.profession || '');
                                setEditUserContact(emp.contactNumber || emp.mobile || '');
                                setEditUserMobile(emp.mobile || '');
                              }
                            }}
                            className="px-3 py-1.5 text-xs font-semibold border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 rounded-lg cursor-pointer"
                          >
                            {tr(language, 'এডিট (Role / Mobile / PIN)', 'Edit Role / Mobile / PIN', 'एडिट करें')}
                          </button>

                          {confirmDeleteUserId === emp.id ? (
                            <div className="inline-flex flex-wrap items-center gap-1.5 bg-red-50 dark:bg-red-950/60 border border-red-200 dark:border-red-800 rounded-lg px-2 py-1">
                              <button
                                type="button"
                                disabled={deletingUserId === emp.id}
                                onClick={() => void handleDeleteUserOrEmployee(emp)}
                                className="px-2.5 py-1 text-[11px] font-bold text-white bg-red-600 hover:bg-red-700 rounded cursor-pointer disabled:opacity-50"
                              >
                                {deletingUserId === emp.id
                                  ? '...'
                                  : tr(language, 'হ্যাঁ, ডিলিট করুন', 'Confirm Delete', 'हाँ, हटाएं')}
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteUserId(null)}
                                className="px-2 py-1 text-[11px] font-semibold bg-white dark:bg-slate-800 rounded border border-slate-300 dark:border-slate-600 cursor-pointer"
                              >
                                {tr(language, 'বাতিল', 'Cancel', 'रद्द करें')}
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteUserId(emp.id)}
                              className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold text-red-700 dark:text-red-300 bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-900 rounded-lg hover:bg-red-100 cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5 shrink-0" />
                              <span>{tr(language, 'কর্মচারী ডিলিট করুন', 'Delete Employee', 'कर्मचारी हटाएं')}</span>
                            </button>
                          )}
                        </div>

                        {editingUserId === emp.id && renderInlineUserEditor(emp)}
                      </div>
                    ))}

                    {/* Pending Gmail Invites */}
                    {pendingInvites.map((inv) => (
                      <div
                        key={inv.id}
                        className="p-3.5 rounded-xl bg-amber-50/70 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 space-y-2"
                      >
                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                          <div className="min-w-0">
                            <p className="text-sm font-bold text-amber-950 dark:text-amber-100 break-words">
                              {inv.name}
                            </p>
                            <p className="text-xs font-mono text-amber-800 dark:text-amber-300 break-all">
                              {inv.email}
                            </p>
                          </div>
                          <span className="self-start sm:self-center px-2.5 py-0.5 text-[11px] font-bold rounded-md bg-amber-100 dark:bg-amber-900/60 text-amber-900 dark:text-amber-200 border border-amber-300 dark:border-amber-700 shrink-0">
                            {tr(language, 'লগইন অপেক্ষমাণ (Pending)', 'Pending First Login', 'लंबित')}
                          </span>
                        </div>
                        <p className="text-xs text-amber-900 dark:text-amber-200 break-words">
                          <span className="font-mono">PIN {inv.pinCode}</span> · {inv.areaName}
                          {inv.contactNumber ? ` · Phone: ${inv.contactNumber}` : ''}
                          {inv.profession ? ` · ${inv.profession}` : ''}
                        </p>
                        <div className="flex flex-wrap items-center gap-2 pt-1">
                          {confirmDeleteInviteId === inv.id ? (
                            <div className="inline-flex items-center gap-1.5 bg-red-50 dark:bg-red-950/60 border border-red-200 dark:border-red-800 rounded-lg px-2 py-1">
                              <button
                                type="button"
                                disabled={deletingInviteId === inv.id}
                                onClick={() => void handleDeleteInvite(inv)}
                                className="px-2.5 py-1 text-[11px] font-bold text-white bg-red-600 rounded cursor-pointer"
                              >
                                {deletingInviteId === inv.id ? '...' : tr(language, 'হ্যাঁ, মুছে দিন', 'Confirm Delete', 'हाँ, हटाएं')}
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteInviteId(null)}
                                className="px-2 py-1 text-[11px] font-semibold bg-white dark:bg-slate-800 rounded border cursor-pointer"
                              >
                                {tr(language, 'বাতিল', 'Cancel', 'रद्द करें')}
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteInviteId(inv.id)}
                              className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold text-red-700 dark:text-red-300 bg-white dark:bg-slate-900 border border-red-200 dark:border-red-800 rounded-lg cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                              <span>{tr(language, 'আমন্ত্রণ মুছে ফেলুন', 'Delete Invite', 'आमंत्रण हटाएं')}</span>
                            </button>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Card 2: Mobile-Optimized Registered Users & Customers Directory */}
              <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 sm:p-5 space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                  <h3 className="text-base font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
                    <Users className="w-4 h-4 text-blue-700 dark:text-blue-400 shrink-0" />
                    <span>
                      {tr(
                        language,
                        `নিবন্ধিত ইউজার ও ক্লায়েন্ট (${allUsers.length})`,
                        `Registered Users & Clients (${allUsers.length})`,
                        `पंजीकृत उपयोगकर्ता व क्लाइंट (${allUsers.length})`
                      )}
                    </span>
                  </h3>
                  <button
                    type="button"
                    onClick={() => void loadDirectory()}
                    className="self-start sm:self-auto inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold border border-slate-300 dark:border-slate-700 rounded-lg cursor-pointer"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${loadingDirectory ? 'animate-spin' : ''}`} />
                    <span>{tr(language, 'রিফ্রেশ', 'Refresh', 'रिफ्रेश')}</span>
                  </button>
                </div>

                {/* Search + Role Filter Pills (Clean on Mobile) */}
                <div className="space-y-2.5">
                  <input
                    type="text"
                    value={userSearchQuery}
                    onChange={(e) => setUserSearchQuery(e.target.value)}
                    placeholder={tr(
                      language,
                      'নাম, মোবাইল নম্বর, Gmail, PIN বা ঠিকানা খুঁজুন...',
                      'Search name, mobile, Gmail, PIN or address...',
                      'नाम, मोबाइल, Gmail, PIN या पता खोजें...'
                    )}
                    className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl"
                  />
                  <div className="flex flex-wrap items-center gap-1.5">
                    {(
                      [
                        { id: 'all', label: tr(language, `সব (${allUsers.length})`, `All (${allUsers.length})`, `सभी (${allUsers.length})`) },
                        {
                          id: 'customer',
                          label: tr(
                            language,
                            `কাস্টমার (${allUsers.filter((u) => u.role === 'customer').length})`,
                            `Customers (${allUsers.filter((u) => u.role === 'customer').length})`,
                            `ग्राहक (${allUsers.filter((u) => u.role === 'customer').length})`
                          ),
                        },
                        {
                          id: 'shop_owner',
                          label: tr(
                            language,
                            `দোকানদার (${allUsers.filter((u) => u.role === 'shop_owner').length})`,
                            `Shop Owners (${allUsers.filter((u) => u.role === 'shop_owner').length})`,
                            `दुकानदार (${allUsers.filter((u) => u.role === 'shop_owner').length})`
                          ),
                        },
                        {
                          id: 'employee',
                          label: tr(
                            language,
                            `কর্মচারী (${activeEmployees.length})`,
                            `Employees (${activeEmployees.length})`,
                            `कर्मचारी (${activeEmployees.length})`
                          ),
                        },
                      ] as const
                    ).map((f) => (
                      <button
                        key={f.id}
                        type="button"
                        onClick={() => setUserRoleFilter(f.id)}
                        className={`px-2.5 py-1 text-[11px] font-bold rounded-lg border cursor-pointer transition-colors ${
                          userRoleFilter === f.id
                            ? 'bg-blue-700 border-blue-700 text-white'
                            : 'bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300'
                        }`}
                      >
                        {f.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="space-y-3">
                  {filteredUsers.length === 0 ? (
                    <p className="text-xs text-slate-500 dark:text-slate-400 p-4 text-center bg-slate-50 dark:bg-slate-800/40 rounded-xl">
                      {tr(language, 'কোনো ইউজার পাওয়া যায়নি।', 'No matching users found.', 'कोई उपयोगकर्ता नहीं मिला।')}
                    </p>
                  ) : (
                    filteredUsers.map((u) => (
                      <div
                        key={u.id}
                        className="border border-slate-200 dark:border-slate-800 rounded-xl p-3.5 sm:p-4 space-y-3 bg-white dark:bg-slate-900 shadow-2xs"
                      >
                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                          <div className="min-w-0">
                            <p className="text-sm sm:text-base font-bold text-slate-900 dark:text-slate-100 break-words">
                              {u.name || tr(language, 'নাম নেই', 'Unnamed User', 'नाम नहीं')}
                            </p>
                            {u.createdAt && (
                              <p className="text-[11px] text-slate-400 dark:text-slate-500">
                                {tr(language, 'যুক্ত:', 'Joined:', 'जुड़े:')}{' '}
                                {new Date(u.createdAt).toLocaleDateString()}
                              </p>
                            )}
                          </div>
                          <span
                            className={`self-start sm:self-center text-[11px] font-bold px-2.5 py-0.5 rounded-md border shrink-0 ${
                              u.role === 'app_owner'
                                ? 'bg-purple-50 dark:bg-purple-950/60 text-purple-700 dark:text-purple-300 border-purple-200 dark:border-purple-800'
                                : u.role === 'employee'
                                  ? 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800'
                                  : u.role === 'shop_owner'
                                    ? 'bg-amber-50 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 border-amber-200 dark:border-amber-800'
                                    : 'bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 border-blue-200 dark:border-blue-800'
                            }`}
                          >
                            {u.role}
                          </span>
                        </div>

                        {/* Full Client/User Details Grid — No Truncation on Mobile */}
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs bg-slate-50 dark:bg-slate-800/60 rounded-xl p-3 border border-slate-200/70 dark:border-slate-700/70">
                          <div className="min-w-0">
                            <span className="text-[10px] font-semibold uppercase tracking-wide text-slate-400 block">
                              Gmail / Email
                            </span>
                            <span className="font-mono text-slate-800 dark:text-slate-200 break-all">
                              {u.email || '—'}
                            </span>
                          </div>
                          <div className="min-w-0">
                            <span className="text-[10px] font-semibold uppercase tracking-wide text-slate-400 block">
                              {tr(language, 'মোবাইল নম্বর', 'Mobile Number', 'मोबाइल नंबर')}
                            </span>
                            <span className="font-mono text-slate-800 dark:text-slate-200 break-all">
                              {u.mobile || u.contactNumber || '—'}
                            </span>
                          </div>
                          <div className="min-w-0">
                            <span className="text-[10px] font-semibold uppercase tracking-wide text-slate-400 block">
                              {tr(language, 'PIN ও এলাকা', 'PIN & Area', 'PIN और क्षेत्र')}
                            </span>
                            <span className="font-mono font-semibold text-blue-700 dark:text-blue-400">
                              PIN {u.pinCode || '—'}
                            </span>
                            {u.areaName ? (
                              <span className="text-slate-700 dark:text-slate-300 break-words">
                                {' '}
                                · {u.areaName}
                              </span>
                            ) : null}
                          </div>
                          {u.profession && (
                            <div className="min-w-0">
                              <span className="text-[10px] font-semibold uppercase tracking-wide text-slate-400 block">
                                {tr(language, 'পদবী / পেশা', 'Profession', 'पेशा')}
                              </span>
                              <span className="text-slate-700 dark:text-slate-300 break-words">
                                {u.profession}
                              </span>
                            </div>
                          )}
                          <div className="min-w-0 sm:col-span-2">
                            <span className="text-[10px] font-semibold uppercase tracking-wide text-slate-400 flex items-center gap-1">
                              <MapPin className="w-3 h-3 shrink-0" />
                              <span>{tr(language, 'সম্পূর্ণ ঠিকানা', 'Full Delivery Address', 'पूरा पता')}</span>
                            </span>
                            <span className="text-slate-700 dark:text-slate-300 break-words leading-relaxed">
                              {u.address || '—'}
                            </span>
                          </div>
                        </div>

                        {u.role !== 'app_owner' && (
                          <div className="flex flex-wrap items-center gap-2 pt-0.5">
                            <button
                              type="button"
                              onClick={() => {
                                if (editingUserId === u.id) {
                                  setEditingUserId(null);
                                } else {
                                  setEditingUserId(u.id);
                                  setEditUserRole(u.role);
                                  setEditUserPin(u.pinCode || '');
                                  setEditUserArea(u.areaName || '');
                                  setEditUserProf(u.profession || '');
                                  setEditUserContact(u.contactNumber || u.mobile || '');
                                  setEditUserMobile(u.mobile || '');
                                }
                              }}
                              className="px-3 py-1.5 text-xs font-semibold border border-slate-300 dark:border-slate-700 rounded-lg cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-800"
                            >
                              {tr(language, 'এডিট (Role / Mobile / PIN)', 'Edit Role / Mobile / PIN', 'एडिट करें')}
                            </button>

                            {confirmDeleteUserId === u.id ? (
                              <div className="inline-flex flex-wrap items-center gap-1.5 bg-red-50 dark:bg-red-950/60 border border-red-200 dark:border-red-800 rounded-lg px-2 py-1">
                                <button
                                  type="button"
                                  disabled={deletingUserId === u.id}
                                  onClick={() => void handleDeleteUserOrEmployee(u)}
                                  className="px-2.5 py-1 text-[11px] font-bold text-white bg-red-600 rounded cursor-pointer disabled:opacity-50"
                                >
                                  {deletingUserId === u.id
                                    ? '...'
                                    : tr(language, 'হ্যাঁ, ডিলিট করুন', 'Confirm Delete', 'हाँ, हटाएं')}
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteUserId(null)}
                                  className="px-2 py-1 text-[11px] font-semibold bg-white dark:bg-slate-800 rounded border border-slate-300 dark:border-slate-600 cursor-pointer"
                                >
                                  {tr(language, 'বাতিল', 'Cancel', 'रद्द करें')}
                                </button>
                              </div>
                            ) : (
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteUserId(u.id)}
                                className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold text-red-700 dark:text-red-300 border border-red-200 dark:border-red-900 rounded-lg hover:bg-red-50 dark:hover:bg-red-950/40 cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5 shrink-0" />
                                <span>{tr(language, 'ডিলিট', 'Delete', 'हटाएं')}</span>
                              </button>
                            )}
                          </div>
                        )}

                        {editingUserId === u.id && renderInlineUserEditor(u)}
                      </div>
                    ))
                  )}
                </div>
              </div>
            </div>
          </div>
        );
      })()}

      {/* Tab: Customer Issues & Complaints Management */}
      {tab === 'issues' && (() => {
        const queryLower = issuesSearch.trim().toLowerCase();
        const filteredIssues = issues.filter((t) => {
          if (issuesFilterStatus !== 'all' && t.status !== issuesFilterStatus) return false;
          if (issuesFilterCategory !== 'all' && t.category !== issuesFilterCategory) return false;
          if (!queryLower) return true;
          const utrStr = (t.extractedUtr || t.utr || '').toLowerCase();
          return (
            (t.id || '').toLowerCase().includes(queryLower) ||
            (t.userEmail || '').toLowerCase().includes(queryLower) ||
            (t.userName || '').toLowerCase().includes(queryLower) ||
            (t.userMobile || '').toLowerCase().includes(queryLower) ||
            utrStr.includes(queryLower) ||
            (t.orderId || '').toLowerCase().includes(queryLower) ||
            (t.shopName || '').toLowerCase().includes(queryLower) ||
            (t.subject || '').toLowerCase().includes(queryLower) ||
            (t.description || '').toLowerCase().includes(queryLower)
          );
        });

        const pendingCount = issues.filter((i) => i.status === 'pending').length;
        const inReviewCount = issues.filter((i) => i.status === 'in_review').length;
        const resolvedCount = issues.filter((i) => i.status === 'resolved').length;
        const rejectedCount = issues.filter((i) => i.status === 'rejected').length;

        const getCategoryBadge = (cat: IssueCategory) => {
          switch (cat) {
            case 'payment':
              return { label: tr(language, '💳 পেমেন্ট / UTR', '💳 Payment / UTR', '💳 भुगतान / UTR'), color: 'bg-indigo-100 text-indigo-800 dark:bg-indigo-950/60 dark:text-indigo-300' };
            case 'streaming':
              return { label: tr(language, '🎬 স্ট্রিম পাস', '🎬 Stream Pass', '🎬 स्ट्रीम पास'), color: 'bg-purple-100 text-purple-800 dark:bg-purple-950/60 dark:text-purple-300' };
            case 'shop_order':
            case 'order_problem':
              return { label: tr(language, '🛍️ অর্ডার ও দোকান', '🛍️ Shop / Order', '🛍️ ऑर्डर व दुकान'), color: 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300' };
            case 'delivery_issue':
              return { label: tr(language, '🚚 ডেলিভারি সমস্যা', '🚚 Delivery Issue', '🚚 डिलीवरी समस्या'), color: 'bg-orange-100 text-orange-800 dark:bg-orange-950/60 dark:text-orange-300' };
            case 'account_login':
            case 'account_issue':
              return { label: tr(language, '👤 অ্যাকাউন্ট সমস্যা', '👤 Account Issue', '👤 अकाउंट समस्या'), color: 'bg-cyan-100 text-cyan-800 dark:bg-cyan-950/60 dark:text-cyan-300' };
            case 'bug_technical':
            case 'app_bug':
              return { label: tr(language, '⚙️ কারিগরি ত্রুটি', '⚙️ Technical Bug', '⚙️ तकनीकी समस्या'), color: 'bg-violet-100 text-violet-800 dark:bg-violet-950/60 dark:text-violet-300' };
            default:
              return { label: tr(language, '📝 সাধারণ অভিযোগ', '📝 General Issue', '📝 सामान्य शिकायत'), color: 'bg-slate-100 text-slate-800 dark:bg-slate-800 dark:text-slate-200' };
          }
        };

        return (
          <div className="space-y-4">
            {/* Top Overview & Action Bar */}
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <div className="p-3 rounded-xl bg-blue-600 text-white shadow-sm">
                    <HelpCircle className="w-5 h-5" />
                  </div>
                  <div>
                    <h2 className="text-base font-extrabold text-slate-900 dark:text-slate-100">
                      {tr(
                        language,
                        'গ্রাহক ও দোকানদার অভিযোগ সমাধান ড্যাশবোর্ড',
                        'Customer & Shop Complaints Dashboard',
                        'ग्राहक व दुकानदार शिकायत समाधान डैशबोर्ड'
                      )}
                    </h2>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                      {tr(
                        language,
                        'পেমেন্ট রসিদ ও Transaction ID / UTR যাচাই করুন, কাস্টমার/দোকানদারের সম্পূর্ণ তথ্য দেখুন, উত্তর দিন বা টিকেট ডিলিট করুন।',
                        'Verify payment receipts & Transaction ID / UTR, inspect customer/shop details, reply or delete tickets.',
                        'पेमेंट रसीद व Transaction ID / UTR जांचें, समाधान करें या टिकट हटाएं।'
                      )}
                    </p>
                  </div>
                </div>

                <button
                  type="button"
                  disabled={issuesLoading}
                  onClick={() => void loadAppIssues()}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 rounded-xl transition-colors cursor-pointer"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${issuesLoading ? 'animate-spin' : ''}`} />
                  <span>{tr(language, 'রিফ্রেশ', 'Refresh', 'रिफ्रेश')}</span>
                </button>
              </div>

              {/* Status Overview Badges */}
              <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setIssuesFilterStatus('all')}
                  className={`p-3 rounded-xl border text-left transition-all cursor-pointer ${
                    issuesFilterStatus === 'all'
                      ? 'bg-slate-900 text-white dark:bg-blue-600'
                      : 'bg-slate-50 dark:bg-slate-800/50 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300'
                  }`}
                >
                  <p className="text-[11px] font-bold opacity-80">{tr(language, 'সর্বমোট', 'Total Issues', 'कुल शिकायतें')}</p>
                  <p className="text-lg font-black">{issues.length}</p>
                </button>

                <button
                  type="button"
                  onClick={() => setIssuesFilterStatus('pending')}
                  className={`p-3 rounded-xl border text-left transition-all cursor-pointer ${
                    issuesFilterStatus === 'pending'
                      ? 'bg-amber-500 text-white border-amber-600'
                      : 'bg-amber-50 dark:bg-amber-950/30 border-amber-200 dark:border-amber-800 text-amber-900 dark:text-amber-200'
                  }`}
                >
                  <p className="text-[11px] font-bold opacity-80">{tr(language, 'অপেক্ষমান (Pending)', 'Pending Review', 'प्रतीक्षारत')}</p>
                  <p className="text-lg font-black">{pendingCount}</p>
                </button>

                <button
                  type="button"
                  onClick={() => setIssuesFilterStatus('in_review')}
                  className={`p-3 rounded-xl border text-left transition-all cursor-pointer ${
                    issuesFilterStatus === 'in_review'
                      ? 'bg-blue-600 text-white border-blue-700'
                      : 'bg-blue-50 dark:bg-blue-950/30 border-blue-200 dark:border-blue-800 text-blue-900 dark:text-blue-200'
                  }`}
                >
                  <p className="text-[11px] font-bold opacity-80">{tr(language, 'তদন্ত চলছে (Review)', 'Under Review', 'जांच जारी')}</p>
                  <p className="text-lg font-black">{inReviewCount}</p>
                </button>

                <button
                  type="button"
                  onClick={() => setIssuesFilterStatus('resolved')}
                  className={`p-3 rounded-xl border text-left transition-all cursor-pointer ${
                    issuesFilterStatus === 'resolved'
                      ? 'bg-emerald-600 text-white border-emerald-700'
                      : 'bg-emerald-50 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-800 text-emerald-900 dark:text-emerald-200'
                  }`}
                >
                  <p className="text-[11px] font-bold opacity-80">{tr(language, 'সমাধান হয়েছে', 'Resolved', 'समाधान हुआ')}</p>
                  <p className="text-lg font-black">{resolvedCount}</p>
                </button>

                <button
                  type="button"
                  onClick={() => setIssuesFilterStatus('rejected')}
                  className={`p-3 rounded-xl border text-left transition-all cursor-pointer ${
                    issuesFilterStatus === 'rejected'
                      ? 'bg-red-600 text-white border-red-700'
                      : 'bg-red-50 dark:bg-red-950/30 border-red-200 dark:border-red-800 text-red-900 dark:text-red-200'
                  }`}
                >
                  <p className="text-[11px] font-bold opacity-80">{tr(language, 'বাতিল / ক্লোজড', 'Rejected / Closed', 'रद्द / बंद')}</p>
                  <p className="text-lg font-black">{rejectedCount}</p>
                </button>
              </div>

              {/* Search & Category Filter */}
              <div className="flex flex-wrap items-center gap-3 pt-2 border-t border-slate-100 dark:border-slate-800">
                <div className="relative flex-1 min-w-[240px]">
                  <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                  <input
                    type="text"
                    value={issuesSearch}
                    onChange={(e) => setIssuesSearch(e.target.value)}
                    placeholder={tr(
                      language,
                      'টিকেট নং, Transaction ID / UTR, নাম, মোবাইল বা ইমেইল দিয়ে খুঁজুন...',
                      'Search by Ticket ID, Transaction ID / UTR, name, mobile or email...',
                      'टिकट नं, Transaction ID / UTR, नाम, मोबाइल या ईमेल से खोजें...'
                    )}
                    className="w-full pl-9 pr-3 py-2 text-xs rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 focus:ring-2 focus:ring-blue-500"
                  />
                  {issuesSearch && (
                    <button
                      type="button"
                      onClick={() => setIssuesSearch('')}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-xs text-slate-400 hover:text-slate-600"
                    >
                      ×
                    </button>
                  )}
                </div>

                <select
                  value={issuesFilterCategory}
                  onChange={(e) => setIssuesFilterCategory(e.target.value as any)}
                  className="px-3 py-2 text-xs rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100"
                >
                  <option value="all">{tr(language, 'সব ক্যাটাগরি', 'All Categories', 'सभी श्रेणियां')}</option>
                  <option value="payment">{tr(language, 'পেমেন্ট / UTR সমস্যা', 'Payment / UTR Issue', 'भुगतान / UTR समस्या')}</option>
                  <option value="streaming">{tr(language, 'স্ট্রিম পাস সমস্যা', 'Stream Pass', 'स्ट्रीम पास')}</option>
                  <option value="shop_order">{tr(language, 'অর্ডার ও দোকান সমস্যা', 'Shop / Order Issue', 'ऑर्डर व दुकान समस्या')}</option>
                  <option value="account_login">{tr(language, 'অ্যাকাউন্ট / লগইন', 'Account / Login', 'अकाउंट / लॉगिन')}</option>
                  <option value="bug_technical">{tr(language, 'কারিগরি ত্রুটি', 'Technical Bug', 'तकनीकी समस्या')}</option>
                  <option value="general">{tr(language, 'অন্যান্য', 'General / Other', 'अन्य')}</option>
                </select>
              </div>
            </div>

            {/* Notice / Error Feedback */}
            {issueNotice && (
              <div className="p-3.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800 text-xs font-semibold text-emerald-800 dark:text-emerald-200 flex items-center justify-between">
                <span>{issueNotice}</span>
                <button type="button" onClick={() => setIssueNotice('')} className="text-emerald-600 hover:text-emerald-800 font-bold ml-2">×</button>
              </div>
            )}
            {issueError && (
              <div className="p-3.5 rounded-xl bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-800 text-xs font-semibold text-red-800 dark:text-red-200 flex items-center justify-between">
                <span>{issueError}</span>
                <button type="button" onClick={() => setIssueError('')} className="text-red-600 hover:text-red-800 font-bold ml-2">×</button>
              </div>
            )}

            {/* Issues List */}
            {filteredIssues.length === 0 ? (
              <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-10 text-center space-y-2">
                <HelpCircle className="w-10 h-10 text-slate-300 dark:text-slate-600 mx-auto" />
                <p className="text-sm font-bold text-slate-700 dark:text-slate-300">
                  {tr(language, 'কোনো অভিযোগ বা সমস্যা পাওয়া যায়নি', 'No complaints or issues found', 'कोई शिकायत नहीं मिली')}
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {issues.length === 0
                    ? tr(language, 'কাস্টমারদের পক্ষ থেকে এখনো কোনো নতুন অভিযোগ আসেনি।', 'No issues submitted by customers yet.', 'ग्राहकों द्वारा अभी तक कोई शिकायत दर्ज नहीं की गई है।')
                    : tr(language, 'সার্চ বা ফিল্টারের সাথে মিল রেখে কোনো টিকেট পাওয়া যায়নি।', 'No tickets match the active search / filter.', 'फ़िल्टर के अनुसार कोई टिकट नहीं मिला।')}
                </p>
              </div>
            ) : (
              <div className="space-y-4">
                {filteredIssues.map((t) => {
                  const catBadge = getCategoryBadge(t.category);
                  const currentStatus = resolutionStatusInput[t.id] || t.status;
                  const currentNote = resolutionNoteInput[t.id] !== undefined ? resolutionNoteInput[t.id] : (t.resolutionNote || '');
                  const isPending = t.status === 'pending';
                  const isResolved = t.status === 'resolved';
                  const ticketUtr = (t.extractedUtr || t.utr || '').trim();
                  const userRecord = allUsers.find(
                    (u) => u.id === t.userId || (t.userEmail && u.email?.toLowerCase() === t.userEmail.toLowerCase())
                  );

                  return (
                    <div
                      key={t.id}
                      className={`rounded-2xl border p-5 space-y-4 transition-all bg-white dark:bg-slate-900 ${
                        isPending
                          ? 'border-amber-300 dark:border-amber-800/80 shadow-sm'
                          : isResolved
                          ? 'border-emerald-200 dark:border-emerald-800/50'
                          : 'border-slate-200 dark:border-slate-800'
                      }`}
                    >
                      {/* Ticket Header */}
                      <div className="flex flex-wrap items-start justify-between gap-2 pb-3 border-b border-slate-100 dark:border-slate-800">
                        <div className="space-y-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-mono text-xs font-black px-2.5 py-0.5 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-200">
                              #{t.id}
                            </span>
                            <span className={`px-2.5 py-0.5 rounded-lg text-xs font-bold ${catBadge.color}`}>
                              {catBadge.label}
                            </span>
                            {t.targetRole === 'shop_owner' && (
                              <span className="px-2.5 py-0.5 rounded-lg text-xs font-bold bg-indigo-50 text-indigo-800 dark:bg-indigo-950/60 dark:text-indigo-300">
                                🏪 {t.shopName || t.shopId || 'Shop Owner'}
                              </span>
                            )}
                            <span
                              className={`px-2.5 py-0.5 rounded-lg text-xs font-extrabold uppercase ${
                                t.status === 'resolved'
                                  ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300'
                                  : t.status === 'in_review'
                                  ? 'bg-blue-100 text-blue-800 dark:bg-blue-950 dark:text-blue-300'
                                  : t.status === 'rejected'
                                  ? 'bg-red-100 text-red-800 dark:bg-red-950 dark:text-red-300'
                                  : 'bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300'
                              }`}
                            >
                              {t.status}
                            </span>
                          </div>
                          <p className="text-[11px] text-slate-500 dark:text-slate-400">
                            {tr(language, 'জমা দেওয়ার সময়:', 'Submitted at:', 'दर्ज करने का समय:')} {new Date(t.createdAt).toLocaleString()}
                          </p>
                        </div>

                        {/* Customer / Shop Owner Profile & Delete */}
                        <div className="flex flex-wrap items-center gap-2 text-xs">
                          <span className="font-bold text-slate-800 dark:text-slate-200">
                            {t.userName || userRecord?.name || 'Customer'} ({t.userRole || userRecord?.role || 'customer'})
                          </span>
                          {t.userEmail && (
                            <a
                              href={`mailto:${t.userEmail}?subject=${encodeURIComponent(`Re: [Mycarts #${t.id}] ${t.subject}`)}`}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-300 hover:underline"
                            >
                              <Mail className="w-3 h-3" />
                              <span>{t.userEmail}</span>
                            </a>
                          )}
                          {(t.userMobile || userRecord?.mobile) && (
                            <a
                              href={`tel:${t.userMobile || userRecord?.mobile}`}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 hover:underline font-mono"
                            >
                              <Phone className="w-3 h-3" />
                              <span>{t.userMobile || userRecord?.mobile}</span>
                            </a>
                          )}
                          {confirmDeleteIssueId === t.id ? (
                            <div className="inline-flex items-center gap-1">
                              <button
                                type="button"
                                disabled={deletingIssueId === t.id}
                                onClick={() => void handleDeleteIssue(t.id)}
                                className="px-2.5 py-1 rounded-lg bg-red-600 hover:bg-red-700 text-white font-bold cursor-pointer disabled:opacity-50"
                              >
                                {deletingIssueId === t.id ? '...' : tr(language, 'হ্যাঁ, ডিলিট', 'Confirm', 'पक्का हटाएं')}
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteIssueId(null)}
                                className="px-2 py-1 rounded-lg bg-slate-200 dark:bg-slate-700 text-slate-700 dark:text-slate-200 cursor-pointer"
                              >
                                {tr(language, 'না', 'No', 'नहीं')}
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteIssueId(t.id)}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-red-50 hover:bg-red-100 dark:bg-red-950/40 dark:hover:bg-red-900/60 text-red-700 dark:text-red-300 font-semibold cursor-pointer"
                              title={tr(language, 'টিকেট ডিলিট করুন', 'Delete Ticket', 'टिकट हटाएं')}
                            >
                              <Trash2 className="w-3 h-3" />
                              <span>{tr(language, 'ডিলিট', 'Delete', 'हटाएं')}</span>
                            </button>
                          )}
                        </div>
                      </div>

                      {/* Address / PIN / Order Context Row */}
                      {(t.userPin || userRecord?.pinCode || t.userArea || userRecord?.areaName || t.userAddress || userRecord?.address || t.orderId || t.streamPassId) && (
                        <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-600 dark:text-slate-400">
                          {(t.userPin || userRecord?.pinCode) && (
                            <span className="px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800 font-mono">
                              PIN: {t.userPin || userRecord?.pinCode}
                            </span>
                          )}
                          {(t.userArea || userRecord?.areaName) && (
                            <span className="px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800">
                              {t.userArea || userRecord?.areaName}
                            </span>
                          )}
                          {(t.userAddress || userRecord?.address) && (
                            <span className="px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800">
                              {t.userAddress || userRecord?.address}
                            </span>
                          )}
                          {t.orderId && (
                            <span className="px-2 py-0.5 rounded bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-300 font-mono font-bold">
                              Order ID: {t.orderId}
                            </span>
                          )}
                          {t.streamPassId && (
                            <span className="px-2 py-0.5 rounded bg-purple-50 dark:bg-purple-950/50 text-purple-700 dark:text-purple-300 font-mono font-bold">
                              Pass ID: {t.streamPassId}
                            </span>
                          )}
                        </div>
                      )}

                      {/* Subject & Description */}
                      <div className="space-y-1.5">
                        <h3 className="text-sm font-extrabold text-slate-900 dark:text-white">
                          {t.subject}
                        </h3>
                        <p className="text-xs text-slate-700 dark:text-slate-300 whitespace-pre-wrap leading-relaxed bg-slate-50 dark:bg-slate-950/60 p-3 rounded-xl border border-slate-100 dark:border-slate-800">
                          {t.description}
                        </p>
                      </div>

                      {/* Payment Proof / Transaction ID & Full Form Details */}
                      {(ticketUtr ||
                        t.paymentProofUrl ||
                        (t.paymentAmount && t.paymentAmount > 0) ||
                        t.paymentDate ||
                        t.paymentTime ||
                        t.payerName ||
                        t.payeeName ||
                        t.receiptStatus ||
                        t.paymentApp ||
                        t.orderId ||
                        t.streamPassId ||
                        t.rawTextSummary) && (
                        <div className="p-3.5 rounded-xl bg-indigo-50/70 dark:bg-indigo-950/30 border border-indigo-200 dark:border-indigo-800 space-y-3">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="text-xs font-bold text-indigo-950 dark:text-indigo-200 flex items-center gap-1.5">
                              <CreditCard className="w-4 h-4 text-indigo-700 dark:text-indigo-400" />
                              <span>{tr(language, 'পেমেন্ট তথ্য ও সম্পূর্ণ ফর্ম রেকর্ড:', 'Complete Payment & Receipt Details:', 'भुगतान और रसीद का पूरा विवरण:')}</span>
                            </span>
                            {t.receiptStatus && (
                              <span className="text-xs font-bold text-blue-800 dark:text-blue-300 bg-blue-100 dark:bg-blue-950/60 px-2.5 py-0.5 rounded-md border border-blue-200 dark:border-blue-800">
                                {tr(language, 'রসিদ স্ট্যাটাস:', 'Receipt Status:', 'रसीद स्थिति:')} {t.receiptStatus}
                              </span>
                            )}
                          </div>

                          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2 text-xs">
                            <div className="p-2.5 rounded-lg bg-white dark:bg-slate-900 border border-indigo-100 dark:border-indigo-900 col-span-2 sm:col-span-2">
                              <div className="flex items-center justify-between gap-1">
                                <p className="text-[10px] text-slate-500 dark:text-slate-400 font-semibold">Transaction ID / UTR</p>
                                {ticketUtr && (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      navigator.clipboard?.writeText(ticketUtr);
                                      setCopiedIssueUtrId(t.id);
                                      setTimeout(() => setCopiedIssueUtrId(null), 1500);
                                    }}
                                    className="inline-flex items-center gap-0.5 text-[10px] font-bold text-indigo-600 dark:text-indigo-400 hover:underline cursor-pointer"
                                  >
                                    {copiedIssueUtrId === t.id ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                                    <span>{copiedIssueUtrId === t.id ? tr(language, 'কপি হয়েছে', 'Copied', 'कॉपी हुआ') : tr(language, 'কপি', 'Copy', 'कॉपी')}</span>
                                  </button>
                                )}
                              </div>
                              <p className="font-mono font-bold text-indigo-800 dark:text-indigo-200 select-all break-all mt-0.5">
                                {ticketUtr || '—'}
                              </p>
                            </div>

                            <div className="p-2.5 rounded-lg bg-white dark:bg-slate-900 border border-indigo-100 dark:border-indigo-900">
                              <p className="text-[10px] text-slate-500 dark:text-slate-400 font-semibold">{tr(language, 'টাকার পরিমাণ', 'Amount Paid', 'भुगतान राशि')}</p>
                              <p className="font-mono font-bold text-slate-900 dark:text-slate-100 mt-0.5">
                                {t.paymentAmount ? `₹${t.paymentAmount}` : '—'}
                              </p>
                            </div>

                            <div className="p-2.5 rounded-lg bg-white dark:bg-slate-900 border border-indigo-100 dark:border-indigo-900">
                              <p className="text-[10px] text-slate-500 dark:text-slate-400 font-semibold">{tr(language, 'পেমেন্ট অ্যাপ', 'Payment App', 'पेमेंट ऐप')}</p>
                              <p className="font-semibold text-slate-800 dark:text-slate-200 mt-0.5">
                                {t.paymentApp || '—'}
                              </p>
                            </div>

                            <div className="p-2.5 rounded-lg bg-white dark:bg-slate-900 border border-indigo-100 dark:border-indigo-900">
                              <p className="text-[10px] text-slate-500 dark:text-slate-400 font-semibold">{tr(language, 'পেমেন্টের তারিখ', 'Payment Date', 'भुगतान तिथि')}</p>
                              <p className="font-mono text-slate-800 dark:text-slate-200 mt-0.5">
                                {t.paymentDate || '—'}
                              </p>
                            </div>

                            <div className="p-2.5 rounded-lg bg-white dark:bg-slate-900 border border-indigo-100 dark:border-indigo-900">
                              <p className="text-[10px] text-slate-500 dark:text-slate-400 font-semibold">{tr(language, 'পেমেন্টের সময়', 'Payment Time', 'भुगतान समय')}</p>
                              <p className="font-mono text-slate-800 dark:text-slate-200 mt-0.5">
                                {t.paymentTime || '—'}
                              </p>
                            </div>

                            <div className="p-2.5 rounded-lg bg-white dark:bg-slate-900 border border-indigo-100 dark:border-indigo-900">
                              <p className="text-[10px] text-slate-500 dark:text-slate-400 font-semibold">{tr(language, 'কে পেমেন্ট করেছে (Paid By)', 'Paid By (Payer)', 'भुगतानकर्ता (Payer)')}</p>
                              <p className="font-semibold text-emerald-800 dark:text-emerald-300 break-words mt-0.5">
                                {t.payerName || '—'}
                              </p>
                            </div>

                            <div className="p-2.5 rounded-lg bg-white dark:bg-slate-900 border border-indigo-100 dark:border-indigo-900">
                              <p className="text-[10px] text-slate-500 dark:text-slate-400 font-semibold">{tr(language, 'কাকে পেমেন্ট হয়েছে (Payee)', 'Paid To (Payee)', 'प्राप्तकर्ता (Payee)')}</p>
                              <p className="font-semibold text-indigo-800 dark:text-indigo-300 break-words mt-0.5">
                                {t.payeeName || '—'}
                              </p>
                            </div>

                            <div className="p-2.5 rounded-lg bg-white dark:bg-slate-900 border border-indigo-100 dark:border-indigo-900">
                              <p className="text-[10px] text-slate-500 dark:text-slate-400 font-semibold">{tr(language, 'পেমেন্ট স্ট্যাটাস', 'Payment Status', 'भुगतान स्थिति')}</p>
                              <p className="font-bold text-slate-800 dark:text-slate-200 mt-0.5">
                                {t.receiptStatus || '—'}
                              </p>
                            </div>

                            <div className="p-2.5 rounded-lg bg-white dark:bg-slate-900 border border-indigo-100 dark:border-indigo-900">
                              <p className="text-[10px] text-slate-500 dark:text-slate-400 font-semibold">{tr(language, 'অর্ডার / পাস ID', 'Order / Pass ID', 'ऑर्डर / पास ID')}</p>
                              <p className="font-mono font-semibold text-slate-800 dark:text-slate-200 break-all mt-0.5">
                                {t.orderId || t.streamPassId || '—'}
                              </p>
                            </div>
                          </div>

                          {t.rawTextSummary && (
                            <div className="p-2.5 rounded-lg bg-white/90 dark:bg-slate-900/90 border border-indigo-100 dark:border-indigo-900">
                              <p className="text-[10px] text-slate-500 dark:text-slate-400 font-semibold mb-1">
                                {tr(language, 'রসিদ থেকে স্ক্যান করা সম্পূর্ণ বিবরণ:', 'Full Extracted Receipt Text:', 'रसीद से पढ़ा गया पूरा विवरण:')}
                              </p>
                              <p className="text-[11px] text-slate-700 dark:text-slate-300 whitespace-pre-wrap leading-relaxed">
                                {t.rawTextSummary}
                              </p>
                            </div>
                          )}

                          {/* Payment Screenshot Thumbnail */}
                          {t.paymentProofUrl && (
                            <div className="space-y-1.5 pt-1">
                              <p className="text-[11px] font-bold text-indigo-900 dark:text-indigo-300">
                                {tr(language, 'কাস্টমারের আপলোড করা পেমেন্ট রসিদ / স্ক্রিনশট:', 'Customer Uploaded Receipt / Screenshot:', 'ग्राहक द्वारा अपलोड की गई रसीद:')}
                              </p>
                              <div className="flex items-center gap-3">
                                <button
                                  type="button"
                                  onClick={() => setViewingProofUrl(t.paymentProofUrl || null)}
                                  className="relative group rounded-xl overflow-hidden border border-indigo-300 dark:border-indigo-700 shadow-sm cursor-pointer"
                                >
                                  <img
                                    src={t.paymentProofUrl}
                                    alt="Payment receipt proof"
                                    className="w-32 h-20 object-cover object-top group-hover:scale-105 transition-transform"
                                  />
                                  <span className="absolute inset-0 bg-black/40 text-white text-[10px] font-bold flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity">
                                    {tr(language, 'বড় করে দেখুন', 'View Full', 'बड़ा देखें')}
                                  </span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setViewingProofUrl(t.paymentProofUrl || null)}
                                  className="text-xs font-semibold text-indigo-700 dark:text-indigo-300 hover:underline cursor-pointer"
                                >
                                  {tr(language, 'ফুল স্ক্রিন রসিদ ওপেন করুন', 'Open full-size screenshot', 'फुल स्क्रीन रसीद खोलें')}
                                </button>
                              </div>
                            </div>
                          )}
                        </div>
                      )}

                      {/* App Owner Resolution Form */}
                      <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-950/80 border border-slate-200 dark:border-slate-800 space-y-3">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <label className="text-xs font-extrabold text-slate-900 dark:text-slate-100 flex items-center gap-1.5">
                            <ShieldCheck className="w-4 h-4 text-blue-600" />
                            <span>{tr(language, 'অ্যাডমিন সমাধান ও কাস্টমার রেসপন্স:', 'App Owner Resolution & Customer Reply:', 'समाधान व ग्राहक को उत्तर:')}</span>
                          </label>

                          <div className="flex items-center gap-2">
                            <span className="text-[11px] font-semibold text-slate-500">{tr(language, 'স্ট্যাটাস পরিবর্তন:', 'Change Status:', 'स्थिति:')}</span>
                            <select
                              value={currentStatus}
                              onChange={(e) =>
                                setResolutionStatusInput((prev) => ({
                                  ...prev,
                                  [t.id]: e.target.value as IssueStatus,
                                }))
                              }
                              className="px-2.5 py-1 text-xs font-bold rounded-lg bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100"
                            >
                              <option value="pending">{tr(language, 'অপেক্ষমান (Pending)', 'Pending', 'प्रतीक्षारत')}</option>
                              <option value="in_review">{tr(language, 'তদন্ত চলছে (In Review)', 'In Review', 'जांच जारी')}</option>
                              <option value="resolved">{tr(language, 'সমাধান হয়েছে (Resolved)', 'Resolved', 'समाधान हो गया')}</option>
                              <option value="rejected">{tr(language, 'বাতিল / ক্লোজড (Rejected)', 'Rejected', 'रद्द / बंद')}</option>
                            </select>
                          </div>
                        </div>

                        {/* Quick Auto-Fill Buttons */}
                        <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                          <span className="text-slate-500 font-semibold">{tr(language, 'দ্রুত মেসেজ:', 'Quick Fill:', 'त्वरित संदेश:')}</span>
                          <button
                            type="button"
                            onClick={() => {
                              setResolutionStatusInput((prev) => ({ ...prev, [t.id]: 'resolved' }));
                              setResolutionNoteInput((prev) => ({
                                ...prev,
                                [t.id]: tr(
                                  language,
                                  `আপনার দেওয়া Transaction ID / UTR (${ticketUtr || 'পেমেন্ট'}) সফলভাবে যাচাই করা হয়েছে এবং সমাধান সম্পন্ন হয়েছে। ধন্যবাদ!`,
                                  `Your Transaction ID / UTR (${ticketUtr || 'payment'}) has been verified successfully. Your request has been approved and completed. Thank you!`,
                                  `आपका Transaction ID / UTR (${ticketUtr || 'पेमेंट'}) सत्यापित हो गया है और समस्या का समाधान कर दिया गया है। धन्यवाद!`
                                ),
                              }));
                            }}
                            className="px-2 py-0.5 rounded bg-emerald-100 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300 hover:bg-emerald-200 cursor-pointer"
                          >
                            ✓ {tr(language, 'UTR যাচাই ও সমাধান', 'UTR Verified & Resolved', 'UTR सत्यापित व हल')}
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setResolutionStatusInput((prev) => ({ ...prev, [t.id]: 'in_review' }));
                              setResolutionNoteInput((prev) => ({
                                ...prev,
                                [t.id]: tr(
                                  language,
                                  'আপনার বিষয়টি আমরা গুরুত্ব সহকারে তদন্ত করছি। ব্যাংক স্টেটমেন্ট ভেরিফাই করে খুব শীঘ্রই আপনাকে জানানো হচ্ছে।',
                                  'We are actively investigating this with the payment gateway / bank. We will update you shortly.',
                                  'हम इस मामले की जांच कर रहे हैं। जल्द ही आपको सूचित किया जाएगा।'
                                ),
                              }));
                            }}
                            className="px-2 py-0.5 rounded bg-blue-100 dark:bg-blue-950/60 text-blue-800 dark:text-blue-300 hover:bg-blue-200 cursor-pointer"
                          >
                            ⏳ {tr(language, 'তদন্ত চলছে', 'Under Investigation', 'जांच जारी')}
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setResolutionStatusInput((prev) => ({ ...prev, [t.id]: 'rejected' }));
                              setResolutionNoteInput((prev) => ({
                                ...prev,
                                [t.id]: tr(
                                  language,
                                  'আপনার দেওয়া Transaction ID / UTR নম্বরের সাথে ব্যাংক অ্যাকাউন্টে কোনো পেমেন্ট পাওয়া যায়নি। অনুগ্রহ করে সঠিক রসিদ ও আসল Transaction ID দিয়ে নতুন অভিযোগ দিন।',
                                  'The provided Transaction ID / UTR did not match any incoming payment. Please verify in your payment app and submit valid proof.',
                                  'प्रदान किए गए Transaction ID / UTR से कोई भुगतान नहीं मिला। कृपया सही रसीद के साथ दोबारा दर्ज करें।'
                                ),
                              }));
                            }}
                            className="px-2 py-0.5 rounded bg-red-100 dark:bg-red-950/60 text-red-800 dark:text-red-300 hover:bg-red-200 cursor-pointer"
                          >
                            ⚠ {tr(language, 'ভুল UTR / বাতিল', 'Invalid UTR / Reject', 'गलत UTR / अस्वीकृत')}
                          </button>
                        </div>

                        <textarea
                          rows={3}
                          value={currentNote}
                          onChange={(e) =>
                            setResolutionNoteInput((prev) => ({
                              ...prev,
                              [t.id]: e.target.value,
                            }))
                          }
                          placeholder={tr(
                            language,
                            'কাস্টমারকে সমাধানের বার্তা লিখুন (এটি কাস্টমারের অ্যাকাউন্টে দেখা যাবে এবং Gmail সেটআপ থাকলে ইমেইল যাবে)...',
                            'Write resolution note for the customer (shown in their Account and emailed if mail service is configured)...',
                            'ग्राहक को समाधान संदेश लिखें (यह उनके खाते में दिखेगा और Gmail पर जाएगा)...'
                          )}
                          className="w-full px-3.5 py-2 text-xs rounded-xl bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100 focus:ring-2 focus:ring-blue-500"
                        />

                        <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                          {t.resolvedAt ? (
                            <span className="text-[11px] text-slate-500 dark:text-slate-400">
                              {tr(language, 'সর্বশেষ আপডেট:', 'Last updated:', 'अंतिम अपडेट:')} {new Date(t.resolvedAt).toLocaleString()} {t.resolvedBy ? `(${t.resolvedBy})` : ''}
                            </span>
                          ) : (
                            <span className="text-[11px] text-amber-600 dark:text-amber-400 font-semibold">
                              ● {tr(language, 'এখনো কোনো সমাধান দেওয়া হয়নি', 'No resolution provided yet', 'अभी तक कोई समाधान नहीं')}
                            </span>
                          )}

                          <button
                            type="button"
                            disabled={updatingIssueId === t.id}
                            onClick={() => void handleUpdateIssueStatus(t.id)}
                            className="inline-flex items-center gap-1.5 px-4 py-2 bg-blue-700 hover:bg-blue-800 disabled:opacity-50 text-white text-xs font-bold rounded-xl transition-colors shadow-sm cursor-pointer"
                          >
                            {updatingIssueId === t.id ? (
                              <>
                                <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                                <span>{tr(language, 'আপডেট হচ্ছে...', 'Saving...', 'अपडेट हो रहा है...')}</span>
                              </>
                            ) : (
                              <>
                                <Send className="w-3.5 h-3.5" />
                                <span>
                                  {tr(
                                    language,
                                    'স্ট্যাটাস সেভ করুন ও উত্তর পাঠান',
                                    'Save Status & Send Reply',
                                    'स्थिति सेव करें व उत्तर भेजें'
                                  )}
                                </span>
                              </>
                            )}
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            {/* Fullscreen Proof Image Modal */}
            {viewingProofUrl && (
              <div
                className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-4 backdrop-blur-sm"
                onClick={() => setViewingProofUrl(null)}
              >
                <div
                  className="relative max-w-3xl max-h-[90vh] bg-slate-900 rounded-2xl overflow-hidden shadow-2xl p-2 border border-slate-700"
                  onClick={(e) => e.stopPropagation()}
                >
                  <button
                    type="button"
                    onClick={() => setViewingProofUrl(null)}
                    className="absolute top-4 right-4 z-10 p-2 rounded-full bg-black/60 text-white hover:bg-black cursor-pointer"
                  >
                    ✕
                  </button>
                  <img
                    src={viewingProofUrl}
                    alt="Full payment proof receipt"
                    className="max-h-[82vh] w-auto mx-auto object-contain rounded-lg"
                  />
                  <div className="p-2 text-center text-xs text-slate-300 font-mono">
                    {tr(language, 'পেমেন্ট স্ক্রিনশট / রশিদ', 'Payment Screenshot Receipt', 'पेमेंट रसीद')}
                  </div>
                </div>
              </div>
            )}
          </div>
        );
      })()}

      {/* Tab 5: Cloud Backup & Restore */}
      {tab === 'backup' && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 space-y-4 max-w-3xl">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
                {tr(language, 'ক্লাউড ডাটাবেস ব্যাকআপ ও রিস্টোর (.json)', 'Cloud Firestore Backup & Restore (.json)', 'क्लाउड बैकअप व रीस्टोर (.json)')}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                {tr(
                  language,
                  'আপনার সমস্ত তথ্য স্থায়ীভাবে Google Cloud Firestore-এ সংরক্ষিত আছে। এখান থেকে অতিরিক্ত অফলাইন ব্যাকআপও ডাউনলোড করতে পারবেন।',
                  'All app settings, shops, products, offers, and orders live permanently in Cloud Firestore. Export or restore a JSON snapshot anytime.',
                  'आपका सारा डेटा स्थायी रूप से Cloud Firestore में सुरक्षित है। यहाँ से JSON बैकअप डाउनलोड या रीस्टोर करें।'
                )}
              </p>
            </div>
            <span className="font-mono text-xs font-bold px-2.5 py-1 rounded-lg bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 border border-blue-200">
              v{config.appVersion || '2.1.0'}
            </span>
          </div>

          {backupNotice && <p className="text-xs font-semibold text-emerald-700 dark:text-emerald-300">{backupNotice}</p>}
          {backupError && <p className="text-xs font-semibold text-red-600 dark:text-red-300">{backupError}</p>}

          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              disabled={backupLoading}
              onClick={handleExportBackup}
              className="inline-flex items-center gap-2 px-4 py-2.5 bg-blue-700 hover:bg-blue-800 disabled:opacity-50 text-white text-xs font-bold rounded-xl cursor-pointer"
            >
              <Download className="w-4 h-4" />
              <span>{backupLoading ? '...' : tr(language, 'সম্পূর্ণ ব্যাকআপ ডাউনলোড (.json)', 'Download Full Backup (.json)', 'पूरा बैकअप डाउनलोड (.json)')}</span>
            </button>
            <label className="inline-flex items-center gap-2 px-4 py-2.5 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 border border-slate-300 dark:border-slate-700 text-xs font-bold rounded-xl cursor-pointer">
              <Upload className="w-4 h-4" />
              <span>{restoreLoading ? '...' : tr(language, 'ব্যাকআপ ফাইল থেকে রিস্টোর করুন', 'Restore from Backup (.json)', 'बैकअप से रीस्टोर करें')}</span>
              <input
                type="file"
                accept="application/json,.json"
                disabled={restoreLoading}
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  e.target.value = '';
                  if (file) void handleRestoreBackup(file);
                }}
              />
            </label>
          </div>
        </div>
      )}
    </div>
  );
};

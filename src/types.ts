export type Language =
  | 'bn'
  | 'en'
  | 'hi'
  | 'ta'
  | 'te'
  | 'mr'
  | 'gu'
  | 'kn'
  | 'ml'
  | 'pa'
  | 'or'
  | 'as'
  | 'ur'
  | 'kok'
  | 'ne'
  | 'mni'
  | 'mai'
  | 'ks'
  | 'doi'
  | 'brx'
  | 'sat'
  | 'lus'
  | 'trp'
  | 'kha';
export type ThemeMode = 'light' | 'dark';
export type LocalizedTextMap = Partial<Record<Language, string>>;

export type UserRole = 'customer' | 'shop_owner' | 'app_owner' | 'employee';

export type ShopCategory =
  | 'grocery'
  | 'pharmacy'
  | 'clinic'
  | 'coaching'
  | 'food'
  | 'electronics'
  | 'sports'
  | 'general';

export type PaymentMode = 'COD' | 'UPI';
export type PaymentGatewayMode = 'razorpay' | 'upi_qr' | 'both';
export type PaymentStatus = 'Paid' | 'Checking' | 'Pending' | 'Failed';
export type DeliveryType = 'home_delivery' | 'pickup';
export type OrderStatus =
  | 'Placed'
  | 'Confirmed'
  | 'Packed'
  | 'Shipped'
  | 'Out for Delivery'
  | 'Delivered'
  | 'Cancelled';
export type ReturnStatus = 'none' | 'requested' | 'approved' | 'returned' | 'rejected';
export type RefundStatus = 'none' | 'pending' | 'refunded' | 'overdue';

export interface OrderTrackingEvent {
  stage: OrderStatus;
  label: string;
  note?: string;
  time: string;
}

export interface UserProfile {
  id: string;
  email?: string;
  name: string;
  mobile: string;
  role: UserRole;
  areaName: string;
  pinCode: string;
  address: string;
  lat: number;
  lng: number;
  language: Language;
  profession?: string;
  contactNumber?: string;
  inviteId?: string;
  createdAt: string;
}

export interface AppConfig {
  appName: string;
  heroImageUrl: string;
  heroTagline: string;
  heroDescription: string;
  heroHighlight1: string;
  heroHighlight2: string;
  heroTaglineI18n?: LocalizedTextMap;
  heroDescriptionI18n?: LocalizedTextMap;
  heroHighlight1I18n?: LocalizedTextMap;
  heroHighlight2I18n?: LocalizedTextMap;
  configUpdatedAt?: string;
  configRevision?: number;
  shopRegistrationFee: number;
  offerBoostFee: number;
  ownerPaymentGateway: PaymentGatewayMode;
  razorpayKeyId: string;
  razorpaySecretConfigured?: boolean;
  ownerUpiId: string;
  ownerQrUrl: string;
  ownerPaymentNote: string;
  ownerPayeeName?: string;
  ownerPhonePeNumber?: string;
  ownerMerchantCode?: string;
  ownerDocumentType?: string;
  ownerDocumentNumber?: string;
  ownerDocumentDetails?: string;
  appOwnerClaimed: boolean;
  envConfigured: boolean;
  medicineEnabled: boolean;
  requireStreamUtrApproval?: boolean;
  couponsEnabled?: boolean;
  streamCouponsEnabled?: boolean;
  appVersion?: string;
  appBuildId?: string;
  appClientHash?: string;
  releaseNotes?: Partial<Record<Language, string[]>>;
}

export interface Shop {
  id: string;
  ownerUserId: string;
  name: string;
  nameI18n?: LocalizedTextMap;
  category: ShopCategory;
  pinCode: string;
  areaName: string;
  areaNameI18n?: LocalizedTextMap;
  address: string;
  addressI18n?: LocalizedTextMap;
  phone: string;
  whatsappNumber?: string;
  refundPolicyNote?: string;
  refundPolicyNoteI18n?: LocalizedTextMap;
  hours: string;
  isOpen: boolean;
  hasHomeDelivery: boolean;
  deliveryCharge: number;
  deliveryTerms: string;
  deliveryTermsI18n?: LocalizedTextMap;
  codEnabled: boolean;
  onlineUpiEnabled: boolean;
  paymentGatewayMode?: PaymentGatewayMode;
  razorpayKeyId?: string;
  razorpaySecretConfigured?: boolean;
  upiId: string;
  upiPayeeName?: string;
  phonePeNumber?: string;
  merchantCode?: string;
  merchantDocumentType?: string;
  merchantDocumentNumber?: string;
  merchantVerified?: boolean;
  qrImageUrl: string;
  lat: number;
  lng: number;
  registrationFeePaid: boolean;
  registrationFeeAmount: number;
  registrationPaymentRef?: string;
  couponCode?: string;
  originalFeeAmount?: number;
  discountAmount?: number;
  termsAcceptedAt: string | null;
  onboardingBy: string;
  ownerEmail?: string;
  approvalStatus: 'pending' | 'approved' | 'suspended';
  couponsEnabled?: boolean;
  showCouponsPublicly?: boolean;
  createdAt: string;
}

export interface Product {
  id: string;
  shopId: string;
  name: string;
  nameI18n?: LocalizedTextMap;
  description: string;
  descriptionI18n?: LocalizedTextMap;
  category: string;
  price: number;
  mrp: number;
  discountLabel: string;
  inStock: boolean;
  returnable: boolean;
  returnWindowHours: number;
  cancelable: boolean;
  returnPolicyNote?: string;
  returnPolicyNoteI18n?: LocalizedTextMap;
  imageUrl: string;
  createdAt: string;
}

export interface ProductWithShop extends Product {
  shopName: string;
  shopNameI18n?: LocalizedTextMap;
  shopCategory: ShopCategory;
  shopIsOpen: boolean;
  shopHasHomeDelivery: boolean;
  shopDeliveryCharge: number;
  shopPinCode: string;
  shopAreaName: string;
  avgRating?: number;
  reviewCount?: number;
}

export interface HighlightOffer {
  id: string;
  shopId: string;
  shopName: string;
  shopNameI18n?: LocalizedTextMap;
  shopCategory: ShopCategory;
  pinCode: string;
  title: string;
  titleI18n?: LocalizedTextMap;
  offerText: string;
  offerTextI18n?: LocalizedTextMap;
  mediaType: 'image' | 'video';
  mediaUrl: string;
  boostFeePaid: number;
  paymentRef?: string;
  couponCode?: string;
  originalFeeAmount?: number;
  discountAmount?: number;
  ownerEmail?: string;
  status: 'active' | 'paused' | 'pending_system_check';
  createdAt: string;
}

export interface OrderItem {
  productId: string;
  name: string;
  price: number;
  quantity: number;
  imageUrl: string;
  returnable?: boolean;
  returnWindowHours?: number;
  cancelable?: boolean;
}

export interface Order {
  id: string;
  customerId: string;
  shopId: string;
  shopOwnerId?: string;
  shopName: string;
  items: OrderItem[];
  subtotal: number;
  subtotalBeforeDiscount?: number;
  deliveryFee: number;
  discountAmount?: number;
  couponCode?: string;
  totalAmount: number;
  deliveryType: DeliveryType;
  customerName: string;
  customerMobile: string;
  customerEmail?: string;
  customerAddress: string;
  customerArea?: string;
  customerPin: string;
  customerLat: number;
  customerLng: number;
  paymentMode: PaymentMode;
  paymentStatus: PaymentStatus;
  paymentRef: string;
  orderStatus: OrderStatus;
  deliveryEta?: string;
  deliveryDate?: string;
  trackingNote?: string;
  trackingHistory?: OrderTrackingEvent[];
  deliveredAt?: string;
  cancelledAt?: string;
  cancelReason?: string;
  cancelledBy?: 'customer' | 'shop_owner' | '';
  returnStatus?: ReturnStatus;
  returnReason?: string;
  returnNote?: string;
  returnRequestedAt?: string;
  returnCompletedAt?: string;
  returnDeadlineAt?: string;
  refundStatus?: RefundStatus;
  refundAmount?: number;
  refundRef?: string;
  refundRequestedAt?: string;
  refundDeadlineAt?: string;
  refundCompletedAt?: string;
  shopPhone?: string;
  shopWhatsapp?: string;
  shopRefundPolicyNote?: string;
  shopPinCode?: string;
  shopPaymentGatewayMode?: PaymentGatewayMode;
  shopRazorpayKeyId?: string;
  shopUpiId?: string;
  shopPayeeName?: string;
  shopQrImageUrl?: string;
  shopPhonePeNumber?: string;
  shopMerchantCode?: string;
  shopMerchantDocumentType?: string;
  shopMerchantDocumentNumber?: string;
  shopMerchantVerified?: boolean;
  createdAt: string;
}

export interface CartItem {
  id: string;
  productId: string;
  shopId: string;
  shopName: string;
  productName: string;
  price: number;
  mrp: number;
  inStock: boolean;
  imageUrl: string;
  quantity: number;
}

export interface SavedItem {
  id: string;
  itemType: 'product' | 'shop';
  itemId: string;
  title: string;
  subtitle: string;
  price?: number;
  imageUrl?: string;
  shopId: string;
  createdAt: string;
}

export type HubCategory = 'delivery' | 'food' | 'ride' | 'booking' | 'streaming' | 'medicine';

export interface DeliveryAppLink {
  id: string;
  name: string;
  category: HubCategory;
  description: string;
  url: string;
  accentColor: string;
  isActive: boolean;
}

export interface Review {
  id: string;
  userId: string;
  userName: string;
  shopId: string;
  productId?: string;
  orderId: string;
  rating: number;
  comment: string;
  createdAt: string;
}

export type CouponDiscountType = 'percent' | 'flat' | 'fixed_price';
export type CouponTargetScope =
  | 'all'
  | 'shop_registration'
  | 'offer_boost'
  | 'shop_fees'
  | 'customer_orders'
  | 'stream_passes';

export interface Coupon {
  id: string;
  code: string;
  shopId: string;
  ownerUid: string;
  title?: string;
  discountType: CouponDiscountType;
  discountValue: number;
  minOrderAmount: number;
  maxDiscount?: number;
  validDays?: number;
  expiresAt?: string;
  maxUses?: number;
  usedCount?: number;
  targetScope?: CouponTargetScope;
  appliesTo?: string;
  productId?: string;
  productName?: string;
  isActive: boolean;
  createdAt: string;
}

export interface RoleInvite {
  id: string;
  email: string;
  name: string;
  role: 'employee';
  pinCode: string;
  areaName: string;
  profession?: string;
  contactNumber?: string;
  claimed: boolean;
  createdAt: string;
}

export interface SupportOfficer {
  id: string;
  userId?: string;
  name: string;
  pinCode: string;
  areaName: string;
  profession: string;
  contactNumber: string;
  isActive: boolean;
}

export type StreamPassPlanDuration = '7_days' | 'monthly' | 'yearly' | 'lifetime' | 'custom';

export interface StreamPass {
  id: string;
  title: string;
  description: string;
  badgeText?: string;
  accentColor: string;
  passPrice: number;
  price7Days?: number;
  priceMonthly?: number;
  priceYearly?: number;
  isAllAccess?: boolean;
  packType?: 'single' | 'all_access';
  planDuration?: StreamPassPlanDuration;
  durationDays?: number;
  validityNote?: string;
  isActive: boolean;
  createdAtStr?: string;
  createdAt: string;
  updatedAt?: string;
}

export interface StreamPassSecret {
  passId: string;
  accessCode: string;
  streamUrl: string;
  note?: string;
}

export interface StreamPassSubscription {
  id: string;
  userId: string;
  userName: string;
  userMobile: string;
  userEmail?: string;
  passId: string;
  passTitle: string;
  passPaid: boolean;
  amountPaid: number;
  originalAmount?: number;
  discountAmount?: number;
  couponCode?: string;
  paymentMethod: 'razorpay' | 'upi_qr' | 'free';
  paymentRef: string;
  status: 'active' | 'pending' | 'revoked';
  unlockedInApp: boolean;
  packType?: 'single' | 'all_access';
  isAllAccess?: boolean;
  planDuration?: StreamPassPlanDuration;
  durationDays?: number;
  expiresAt?: string;
  createdAtStr?: string;
  createdAt: string;
  updatedAt?: string;
}

export type PaymentEventCategory =
  | 'stream_pass'
  | 'customer_order'
  | 'shop_registration'
  | 'offer_boost';

export interface PaymentNotification {
  id: string;
  recipientUid: string;
  recipientEmail: string;
  recipientName: string;
  category: PaymentEventCategory;
  itemTitle: string;
  originalAmount: number;
  discountAmount: number;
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
  emailSent?: boolean;
  emailProvider?: string;
  statusMessage?: string;
  orderId?: string;
  shopName?: string;
  orderItems?: Array<{ name: string; quantity: number; price: number }>;
  subtotal?: number;
  deliveryFee?: number;
  deliveryType?: string;
  deliveryAddress?: string;
  refundAmount?: number;
  refundRef?: string;
  read: boolean;
  createdAt: string;
}

export type IssueCategory =
  | 'payment'
  | 'streaming'
  | 'shop_order'
  | 'account_login'
  | 'bug_technical'
  | 'general'
  | 'order_problem'
  | 'delivery_issue'
  | 'account_issue'
  | 'app_bug'
  | 'other';

export type IssueStatus = 'pending' | 'in_review' | 'resolved' | 'rejected';

export interface AppIssueTicket {
  id: string;
  userId: string;
  userName: string;
  userEmail: string;
  userMobile?: string;
  userRole: UserRole;
  targetRole?: 'app_owner' | 'shop_owner';
  shopId?: string;
  shopName?: string;
  userPin?: string;
  userArea?: string;
  userAddress?: string;
  category: IssueCategory;
  subject: string;
  description: string;
  status: IssueStatus;
  createdAt: string;
  updatedAt: string;
  paymentProofUrl?: string;
  extractedUtr?: string;
  utr?: string;
  paymentAmount?: number;
  paymentDate?: string;
  paymentTime?: string;
  paymentApp?: string;
  payeeName?: string;
  payerName?: string;
  receiptStatus?: string;
  orderId?: string;
  streamPassId?: string;
  rawTextSummary?: string;
  resolutionNote?: string;
  resolvedAt?: string;
  resolvedBy?: string;
  resolvedByEmail?: string;
  adminReplyEmailSent?: boolean;
  emailSent?: boolean;
}


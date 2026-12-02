import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  onSnapshot,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
  type Unsubscribe,
} from 'firebase/firestore';
import {
  EmailAuthProvider,
  confirmPasswordReset,
  createUserWithEmailAndPassword,
  linkWithCredential,
  reload,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  updatePassword,
  verifyPasswordResetCode,
  type User as FirebaseUser,
} from 'firebase/auth';
import {
  auth,
  db,
  googleProvider,
  handleFirestoreError,
  isAdminEmail,
  OperationType,
  PRIMARY_ADMIN_EMAIL,
  PRIMARY_OWNER_MOBILE,
} from '../firebaseConfig';
import { apiRequest } from '../api';
import { DEFAULT_HERO_COPY } from '../i18n';
import { isValidLanguage } from '../locales/indianLanguages';
import { compressMediaForCloud } from '../utils/imageCompress';
import type {
  AppConfig,
  CartItem,
  Coupon,
  DeliveryAppLink,
  HighlightOffer,
  Language,
  Order,
  OrderStatus,
  OrderTrackingEvent,
  PaymentNotification,
  Product,
  ProductWithShop,
  Review,
  RoleInvite,
  SavedItem,
  Shop,
  StreamPass,
  StreamPassPlanDuration,
  StreamPassSecret,
  StreamPassSubscription,
  SupportOfficer,
  UserProfile,
  UserRole,
  AppIssueTicket,
  IssueCategory,
  IssueStatus,
} from '../types';

export const DEFAULT_LIVE_RAZORPAY_KEY_ID = 'rzp_live_U5und3JFMI2I6n';

export const DEFAULT_APP_CONFIG: AppConfig = {
  appName: 'Mycarts',
  heroImageUrl: '/src/assets/images/hero_velo_market_1795271862191.jpg',
  heroTagline: DEFAULT_HERO_COPY.heroTagline.bn || 'আপনার এলাকার বিশ্বস্ত দোকান ও ডেলিভারি হাব',
  heroDescription: DEFAULT_HERO_COPY.heroDescription.en || '',
  heroHighlight1: DEFAULT_HERO_COPY.heroHighlight1.en || '',
  heroHighlight2: DEFAULT_HERO_COPY.heroHighlight2.en || '',
  heroTaglineI18n: DEFAULT_HERO_COPY.heroTagline,
  heroDescriptionI18n: DEFAULT_HERO_COPY.heroDescription,
  heroHighlight1I18n: DEFAULT_HERO_COPY.heroHighlight1,
  heroHighlight2I18n: DEFAULT_HERO_COPY.heroHighlight2,
  shopRegistrationFee: 499,
  offerBoostFee: 49,
  ownerPaymentGateway: 'both',
  razorpayKeyId: DEFAULT_LIVE_RAZORPAY_KEY_ID,
  razorpaySecretConfigured: true,
  ownerUpiId: 'mycarts.owner@okicici',
  ownerQrUrl: '/src/assets/images/shop_qr_sample_1795267059390.jpg',
  ownerPaymentNote: 'Mycarts Official Merchant Settlement',
  ownerPayeeName: 'Mycarts Official',
  ownerPhonePeNumber: '',
  ownerMerchantCode: '',
  ownerDocumentType: 'PhonePe Business MID',
  ownerDocumentNumber: '',
  appOwnerClaimed: true,
  envConfigured: true,
  medicineEnabled: true,
  requireStreamUtrApproval: false,
  couponsEnabled: true,
  streamCouponsEnabled: true,
  appVersion: '2.1.0',
  configRevision: 1,
};

const DEFAULT_DELIVERY_APPS: Array<Omit<DeliveryAppLink, 'id'> & { id: string }> = [
  // Delivery & Online Shopping Hubs
  {
    id: 'app_flipkart',
    name: 'Flipkart',
    category: 'delivery',
    description: 'Mobiles, electronics, fashion & groceries',
    url: 'https://www.flipkart.com',
    accentColor: '#2563eb',
    isActive: true,
  },
  {
    id: 'app_amazon',
    name: 'Amazon India',
    category: 'delivery',
    description: 'Everything store, Prime fast delivery & deals',
    url: 'https://www.amazon.in',
    accentColor: '#d97706',
    isActive: true,
  },
  {
    id: 'app_meesho',
    name: 'Meesho',
    category: 'delivery',
    description: 'Lowest-price fashion, home & daily essentials',
    url: 'https://www.meesho.com',
    accentColor: '#db2777',
    isActive: true,
  },
  {
    id: 'app_blinkit',
    name: 'Blinkit',
    category: 'delivery',
    description: '10-minute groceries & daily essentials',
    url: 'https://blinkit.com',
    accentColor: '#eab308',
    isActive: true,
  },
  {
    id: 'app_zepto',
    name: 'Zepto',
    category: 'delivery',
    description: 'Superfast neighborhood groceries & snacks',
    url: 'https://www.zeptonow.com',
    accentColor: '#7e22ce',
    isActive: true,
  },
  {
    id: 'app_instamart',
    name: 'Swiggy Instamart',
    category: 'delivery',
    description: 'Fresh vegetables, dairy & household items',
    url: 'https://www.swiggy.com/instamart',
    accentColor: '#ea580c',
    isActive: true,
  },
  {
    id: 'app_bigbasket',
    name: 'BigBasket',
    category: 'delivery',
    description: 'Fresh farm produce, staples & household groceries',
    url: 'https://www.bigbasket.com',
    accentColor: '#16a34a',
    isActive: true,
  },
  {
    id: 'app_jiomart',
    name: 'JioMart',
    category: 'delivery',
    description: 'Best wholesale deals on groceries & home needs',
    url: 'https://www.jiomart.com',
    accentColor: '#1d4ed8',
    isActive: true,
  },
  {
    id: 'app_myntra',
    name: 'Myntra',
    category: 'delivery',
    description: 'Top fashion, footwear & lifestyle brands',
    url: 'https://www.myntra.com',
    accentColor: '#e11d48',
    isActive: true,
  },
  // Food Delivery Hubs
  {
    id: 'app_zomato',
    name: 'Zomato',
    category: 'food',
    description: 'Nearby restaurants, biryani & fast food',
    url: 'https://www.zomato.com',
    accentColor: '#e11d48',
    isActive: true,
  },
  {
    id: 'app_swiggy_food',
    name: 'Swiggy Food',
    category: 'food',
    description: 'Hot meals delivered from local eateries',
    url: 'https://www.swiggy.com',
    accentColor: '#f97316',
    isActive: true,
  },
  {
    id: 'app_dominos',
    name: "Domino's Pizza",
    category: 'food',
    description: '30-minute hot pizza, pasta & sides',
    url: 'https://www.dominos.co.in',
    accentColor: '#1d4ed8',
    isActive: true,
  },
  {
    id: 'app_kfc',
    name: 'KFC India',
    category: 'food',
    description: 'Crispy chicken, burgers & meal buckets',
    url: 'https://online.kfc.co.in',
    accentColor: '#dc2626',
    isActive: true,
  },
  {
    id: 'app_eatsure',
    name: 'EatSure',
    category: 'food',
    description: 'Zero-packaging-fee trusted food court brands',
    url: 'https://www.eatsure.com',
    accentColor: '#7c3aed',
    isActive: true,
  },
  // Ride Apps (Bike, Auto & Cab)
  {
    id: 'app_rapido',
    name: 'Rapido',
    category: 'ride',
    description: 'Fast bike taxi, auto & cab rides',
    url: 'https://www.rapido.bike',
    accentColor: '#ca8a04',
    isActive: true,
  },
  {
    id: 'app_uber',
    name: 'Uber',
    category: 'ride',
    description: 'Cabs, Uber Auto, Moto & airport rides',
    url: 'https://www.uber.com/in/en/',
    accentColor: '#0f172a',
    isActive: true,
  },
  {
    id: 'app_ola',
    name: 'Ola Cabs',
    category: 'ride',
    description: 'Auto, bike, mini, prime & outstation cabs',
    url: 'https://www.olacabs.com',
    accentColor: '#16a34a',
    isActive: true,
  },
  {
    id: 'app_indrive',
    name: 'inDrive',
    category: 'ride',
    description: 'Bid and negotiate your fair cab or bike fare',
    url: 'https://indrive.com',
    accentColor: '#15803d',
    isActive: true,
  },
  {
    id: 'app_namma_yatri',
    name: 'Namma Yatri',
    category: 'ride',
    description: 'Direct zero-commission auto & cab booking',
    url: 'https://nammayatri.in',
    accentColor: '#0284c7',
    isActive: true,
  },
  {
    id: 'app_yatri_sathi',
    name: 'Yatri Sathi',
    category: 'ride',
    description: 'Smart local cab & taxi rides across West Bengal',
    url: 'https://yatrisathi.in',
    accentColor: '#1d4ed8',
    isActive: true,
  },
  {
    id: 'app_blusmart',
    name: 'BluSmart',
    category: 'ride',
    description: 'All-electric zero-cancellation cab rides',
    url: 'https://blu-smart.com',
    accentColor: '#2563eb',
    isActive: true,
  },
  // Booking Apps (Train, Bus, Flight & Hotel)
  {
    id: 'app_confirmtkt',
    name: 'ConfirmTkt',
    category: 'booking',
    description: 'Train ticket booking, PNR prediction & live status',
    url: 'https://www.confirmtkt.com',
    accentColor: '#16a34a',
    isActive: true,
  },
  {
    id: 'app_irctc',
    name: 'IRCTC Rail Connect',
    category: 'booking',
    description: 'Official Indian Railways train ticket booking',
    url: 'https://www.irctc.co.in',
    accentColor: '#1d4ed8',
    isActive: true,
  },
  {
    id: 'app_ixigo',
    name: 'ixigo',
    category: 'booking',
    description: 'Train, flight, bus & hotel booking app',
    url: 'https://www.ixigo.com',
    accentColor: '#ea580c',
    isActive: true,
  },
  {
    id: 'app_redbus',
    name: 'redBus',
    category: 'booking',
    description: 'Online AC, sleeper & Volvo bus ticket booking',
    url: 'https://www.redbus.in',
    accentColor: '#dc2626',
    isActive: true,
  },
  {
    id: 'app_abhibus',
    name: 'AbhiBus',
    category: 'booking',
    description: 'Bus tickets, RTC buses & instant seat booking',
    url: 'https://www.abhibus.com',
    accentColor: '#e11d48',
    isActive: true,
  },
  {
    id: 'app_goibibo',
    name: 'Goibibo',
    category: 'booking',
    description: 'Hotels, flights, buses, trains & cabs',
    url: 'https://www.goibibo.com',
    accentColor: '#ea580c',
    isActive: true,
  },
  {
    id: 'app_makemytrip',
    name: 'MakeMyTrip',
    category: 'booking',
    description: 'Flights, hotels, buses, trains & holidays',
    url: 'https://www.makemytrip.com',
    accentColor: '#dc2626',
    isActive: true,
  },
  {
    id: 'app_oyo',
    name: 'OYO',
    category: 'booking',
    description: 'Budget hotels, rooms & instant stay booking',
    url: 'https://www.oyorooms.com',
    accentColor: '#b91c1c',
    isActive: true,
  },
  {
    id: 'app_railyatri',
    name: 'RailYatri',
    category: 'booking',
    description: 'Train tickets, PNR status & IntrCity SmartBus',
    url: 'https://www.railyatri.in',
    accentColor: '#0284c7',
    isActive: true,
  },
  {
    id: 'app_cleartrip',
    name: 'Cleartrip',
    category: 'booking',
    description: 'Flights, hotels & IRCTC train ticket booking',
    url: 'https://www.cleartrip.com',
    accentColor: '#f97316',
    isActive: true,
  },
  {
    id: 'app_easemytrip',
    name: 'EaseMyTrip',
    category: 'booking',
    description: 'Zero-convenience-fee flights, hotels & buses',
    url: 'https://www.easemytrip.com',
    accentColor: '#0284c7',
    isActive: true,
  },
  {
    id: 'app_yatra',
    name: 'Yatra',
    category: 'booking',
    description: 'Hotels, flights, rail tickets & tour packages',
    url: 'https://www.yatra.com',
    accentColor: '#dc2626',
    isActive: true,
  },
  {
    id: 'app_agoda',
    name: 'Agoda',
    category: 'booking',
    description: 'Hotels, resorts & homestay deals',
    url: 'https://www.agoda.com',
    accentColor: '#7c3aed',
    isActive: true,
  },
  {
    id: 'app_booking_com',
    name: 'Booking.com',
    category: 'booking',
    description: 'Hotels, guesthouses & vacation rentals',
    url: 'https://www.booking.com',
    accentColor: '#1e3a8a',
    isActive: true,
  },
  {
    id: 'app_bookmyshow',
    name: 'BookMyShow',
    category: 'booking',
    description: 'Movie tickets, live shows, events & concerts',
    url: 'https://in.bookmyshow.com',
    accentColor: '#dc2626',
    isActive: true,
  },
  // Streaming & Music Hubs
  {
    id: 'app_jiohotstar',
    name: 'JioHotstar',
    category: 'streaming',
    description: 'Live cricket, sports, movies & TV shows',
    url: 'https://www.hotstar.com',
    accentColor: '#2563eb',
    isActive: true,
  },
  {
    id: 'app_netflix',
    name: 'Netflix',
    category: 'streaming',
    description: 'Movies, web series, documentaries & originals',
    url: 'https://www.netflix.com',
    accentColor: '#dc2626',
    isActive: true,
  },
  {
    id: 'app_primevideo',
    name: 'Amazon Prime Video',
    category: 'streaming',
    description: 'Blockbuster movies, series & Prime originals',
    url: 'https://www.primevideo.com',
    accentColor: '#0284c7',
    isActive: true,
  },
  {
    id: 'app_sonyliv',
    name: 'SonyLIV',
    category: 'streaming',
    description: 'Sony shows, live sports, movies & originals',
    url: 'https://www.sonyliv.com',
    accentColor: '#4f46e5',
    isActive: true,
  },
  {
    id: 'app_zee5',
    name: 'ZEE5',
    category: 'streaming',
    description: 'Hindi, Bengali & regional movies, shows & live TV',
    url: 'https://www.zee5.com',
    accentColor: '#7c3aed',
    isActive: true,
  },
  {
    id: 'app_hoichoi',
    name: 'Hoichoi',
    category: 'streaming',
    description: 'Bengali movies, web series & originals',
    url: 'https://www.hoichoi.tv',
    accentColor: '#e11d48',
    isActive: true,
  },
  {
    id: 'app_addatimes',
    name: 'Addatimes',
    category: 'streaming',
    description: 'Bengali original series, short films & movies',
    url: 'https://www.addatimes.com',
    accentColor: '#ea580c',
    isActive: true,
  },
  {
    id: 'app_klikk',
    name: 'KLIKK',
    category: 'streaming',
    description: 'Bengali cinema, classics & original web series',
    url: 'https://www.klikk.tv',
    accentColor: '#be123c',
    isActive: true,
  },
  {
    id: 'app_mxplayer',
    name: 'Amazon MX Player',
    category: 'streaming',
    description: 'Free web series, movies, dramas & TV shows',
    url: 'https://www.mxplayer.in',
    accentColor: '#0ea5e9',
    isActive: true,
  },
  {
    id: 'app_youtube',
    name: 'YouTube',
    category: 'streaming',
    description: 'Videos, news, vlogs, shorts & live streams',
    url: 'https://www.youtube.com',
    accentColor: '#dc2626',
    isActive: true,
  },
  {
    id: 'app_jiotv',
    name: 'JioTV',
    category: 'streaming',
    description: 'Live TV channels, news, sports & entertainment',
    url: 'https://www.jiotv.com',
    accentColor: '#b91c1c',
    isActive: true,
  },
  {
    id: 'app_spotify',
    name: 'Spotify',
    category: 'streaming',
    description: 'Music streaming, playlists & podcasts',
    url: 'https://open.spotify.com',
    accentColor: '#16a34a',
    isActive: true,
  },
  {
    id: 'app_youtube_music',
    name: 'YouTube Music',
    category: 'streaming',
    description: 'Official songs, albums, remixes & music videos',
    url: 'https://music.youtube.com',
    accentColor: '#dc2626',
    isActive: true,
  },
  {
    id: 'app_jiosaavn',
    name: 'JioSaavn',
    category: 'streaming',
    description: 'Bollywood, Bengali, regional songs & JioTunes',
    url: 'https://www.jiosaavn.com',
    accentColor: '#0d9488',
    isActive: true,
  },
  {
    id: 'app_gaana',
    name: 'Gaana',
    category: 'streaming',
    description: 'Indian & international music, radio & podcasts',
    url: 'https://www.gaana.com',
    accentColor: '#e11d48',
    isActive: true,
  },
  // Medicine & Pharmacy Hubs
  {
    id: 'app_truemeds',
    name: 'Truemeds',
    category: 'medicine',
    description: 'Save up to 72% on genuine substitute medicines',
    url: 'https://www.truemeds.in',
    accentColor: '#0284c7',
    isActive: true,
  },
  {
    id: 'app_1mg',
    name: 'Tata 1mg',
    category: 'medicine',
    description: 'Genuine medicines, lab tests & doctor consult',
    url: 'https://www.1mg.com',
    accentColor: '#dc2626',
    isActive: true,
  },
  {
    id: 'app_pharmeasy',
    name: 'PharmEasy',
    category: 'medicine',
    description: 'Medicines, wellness & diagnostic tests',
    url: 'https://pharmeasy.in',
    accentColor: '#0d9488',
    isActive: true,
  },
  {
    id: 'app_netmeds',
    name: 'Netmeds',
    category: 'medicine',
    description: 'India Ki Pharmacy — fast doorstep medicine delivery',
    url: 'https://www.netmeds.com',
    accentColor: '#0891b2',
    isActive: true,
  },
  {
    id: 'app_apollo247',
    name: 'Apollo 24|7',
    category: 'medicine',
    description: '2-hour medicine delivery & Apollo doctors',
    url: 'https://www.apollo247.com',
    accentColor: '#0f766e',
    isActive: true,
  },
  {
    id: 'app_medplus',
    name: 'MedPlus Mart',
    category: 'medicine',
    description: 'Trusted neighborhood pharmacy & health store',
    url: 'https://www.medplusmart.com',
    accentColor: '#b91c1c',
    isActive: true,
  },
];

function newId(prefix: string): string {
  const uuid =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID().replace(/-/g, '')
      : `${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
  return `${prefix}_${uuid}`;
}

function stripUndefined<T extends Record<string, any>>(obj: T): Record<string, any> {
  const out: Record<string, any> = {};
  for (const [k, v] of Object.entries(obj)) {
    if (v !== undefined) out[k] = v;
  }
  return out;
}

function toIsoString(val: unknown, fallback = new Date().toISOString()): string {
  if (!val) return fallback;
  if (typeof val === 'string') return val;
  if (val instanceof Timestamp) return val.toDate().toISOString();
  if (typeof (val as any)?.toDate === 'function') {
    return (val as any).toDate().toISOString();
  }
  return fallback;
}

export function mapUserDoc(data: any): UserProfile {
  return {
    id: String(data.id || ''),
    email: String(data.email || ''),
    name: String(data.name || ''),
    mobile: String(data.mobile || ''),
    role: (data.role || 'customer') as UserRole,
    areaName: String(data.areaName || ''),
    pinCode: String(data.pinCode || ''),
    address: String(data.address || ''),
    lat: Number.isFinite(Number(data.lat)) ? Number(data.lat) : 22.5726,
    lng: Number.isFinite(Number(data.lng)) ? Number(data.lng) : 88.3639,
    language: (isValidLanguage(data.language) ? data.language : 'bn') as Language,
    profession: data.profession ? String(data.profession) : undefined,
    contactNumber: data.contactNumber ? String(data.contactNumber) : undefined,
    inviteId: data.inviteId ? String(data.inviteId) : undefined,
    createdAt: data.createdAtStr ? String(data.createdAtStr) : toIsoString(data.createdAt),
  };
}

export function mapShopDoc(data: any): Shop {
  return {
    id: String(data.id || ''),
    ownerUserId: String(data.ownerUserId || ''),
    name: String(data.name || ''),
    nameI18n: data.nameI18n || undefined,
    category: data.category || 'general',
    pinCode: String(data.pinCode || ''),
    areaName: String(data.areaName || ''),
    areaNameI18n: data.areaNameI18n || undefined,
    address: String(data.address || ''),
    addressI18n: data.addressI18n || undefined,
    phone: String(data.phone || ''),
    whatsappNumber: data.whatsappNumber ? String(data.whatsappNumber) : undefined,
    refundPolicyNote: data.refundPolicyNote ? String(data.refundPolicyNote) : undefined,
    refundPolicyNoteI18n: data.refundPolicyNoteI18n || undefined,
    hours: String(data.hours || '09:00 AM - 09:30 PM'),
    isOpen: data.isOpen !== false,
    hasHomeDelivery: data.hasHomeDelivery !== false,
    deliveryCharge: Number(data.deliveryCharge ?? 0),
    deliveryTerms: String(data.deliveryTerms || ''),
    deliveryTermsI18n: data.deliveryTermsI18n || undefined,
    codEnabled: data.codEnabled !== false,
    onlineUpiEnabled: data.onlineUpiEnabled !== false,
    paymentGatewayMode: data.paymentGatewayMode || 'upi_qr',
    razorpayKeyId: data.razorpayKeyId ? String(data.razorpayKeyId) : '',
    razorpaySecretConfigured: Boolean(data.razorpaySecretConfigured),
    upiId: String(data.upiId || ''),
    upiPayeeName: data.upiPayeeName ? String(data.upiPayeeName) : '',
    phonePeNumber: data.phonePeNumber ? String(data.phonePeNumber) : '',
    merchantCode: data.merchantCode ? String(data.merchantCode) : '',
    merchantDocumentType: data.merchantDocumentType ? String(data.merchantDocumentType) : '',
    merchantDocumentNumber: data.merchantDocumentNumber ? String(data.merchantDocumentNumber) : '',
    merchantVerified: Boolean(data.merchantVerified),
    qrImageUrl: String(data.qrImageUrl || ''),
    lat: Number.isFinite(Number(data.lat)) ? Number(data.lat) : 22.5726,
    lng: Number.isFinite(Number(data.lng)) ? Number(data.lng) : 88.3639,
    registrationFeePaid: Boolean(data.registrationFeePaid),
    registrationFeeAmount: Number(data.registrationFeeAmount ?? 499),
    registrationPaymentRef: data.registrationPaymentRef ? String(data.registrationPaymentRef) : '',
    couponCode: data.couponCode ? String(data.couponCode) : undefined,
    originalFeeAmount: data.originalFeeAmount !== undefined ? Number(data.originalFeeAmount) : undefined,
    discountAmount: data.discountAmount !== undefined ? Number(data.discountAmount) : undefined,
    termsAcceptedAt: data.termsAcceptedAt ?? null,
    onboardingBy: String(data.onboardingBy || 'Self'),
    ownerEmail: data.ownerEmail ? String(data.ownerEmail) : undefined,
    couponsEnabled: data.couponsEnabled !== false,
    showCouponsPublicly: data.showCouponsPublicly !== false,
    approvalStatus: data.approvalStatus || 'pending',
    createdAt: data.createdAtStr ? String(data.createdAtStr) : toIsoString(data.createdAt),
  };
}

export function mapProductDoc(data: any): Product {
  return {
    id: String(data.id || ''),
    shopId: String(data.shopId || ''),
    name: String(data.name || ''),
    nameI18n: data.nameI18n || undefined,
    description: String(data.description || ''),
    descriptionI18n: data.descriptionI18n || undefined,
    category: String(data.category || 'general'),
    price: Number(data.price ?? 0),
    mrp: Number(data.mrp ?? data.price ?? 0),
    discountLabel: String(data.discountLabel || ''),
    inStock: data.inStock !== false,
    returnable: data.returnable !== false,
    returnWindowHours: Number(data.returnWindowHours ?? 72),
    cancelable: data.cancelable !== false,
    returnPolicyNote: data.returnPolicyNote ? String(data.returnPolicyNote) : undefined,
    returnPolicyNoteI18n: data.returnPolicyNoteI18n || undefined,
    imageUrl: String(data.imageUrl || ''),
    createdAt: data.createdAtStr ? String(data.createdAtStr) : toIsoString(data.createdAt),
  };
}

export function mapOfferDoc(data: any): HighlightOffer {
  return {
    id: String(data.id || ''),
    shopId: String(data.shopId || ''),
    shopName: String(data.shopName || ''),
    shopNameI18n: data.shopNameI18n || undefined,
    shopCategory: data.shopCategory || 'general',
    pinCode: String(data.pinCode || ''),
    title: String(data.title || ''),
    titleI18n: data.titleI18n || undefined,
    offerText: String(data.offerText || ''),
    offerTextI18n: data.offerTextI18n || undefined,
    mediaType: data.mediaType === 'video' ? 'video' : 'image',
    mediaUrl: String(data.mediaUrl || ''),
    boostFeePaid: Number(data.boostFeePaid ?? 0),
    paymentRef: data.paymentRef ? String(data.paymentRef) : '',
    couponCode: data.couponCode ? String(data.couponCode) : undefined,
    originalFeeAmount: data.originalFeeAmount !== undefined ? Number(data.originalFeeAmount) : undefined,
    discountAmount: data.discountAmount !== undefined ? Number(data.discountAmount) : undefined,
    ownerEmail: data.ownerEmail ? String(data.ownerEmail) : undefined,
    status: data.status || 'active',
    createdAt: data.createdAtStr ? String(data.createdAtStr) : toIsoString(data.createdAt),
  };
}

export function mapOrderDoc(data: any): Order {
  return {
    ...data,
    id: String(data.id || ''),
    customerId: String(data.customerId || ''),
    shopId: String(data.shopId || ''),
    shopOwnerId: String(data.shopOwnerId || ''),
    shopName: String(data.shopName || ''),
    customerEmail: data.customerEmail ? String(data.customerEmail) : undefined,
    items: Array.isArray(data.items) ? data.items : [],
    subtotal: Number(data.subtotal ?? 0),
    deliveryFee: Number(data.deliveryFee ?? 0),
    discountAmount: Number(data.discountAmount ?? 0),
    couponCode: data.couponCode ? String(data.couponCode) : undefined,
    totalAmount: Number(data.totalAmount ?? 0),
    trackingHistory: Array.isArray(data.trackingHistory) ? data.trackingHistory : [],
    createdAt: data.createdAtStr ? String(data.createdAtStr) : toIsoString(data.createdAt),
  } as Order;
}

export function hasCompleteDeliveryProfile(u: UserProfile | null): boolean {
  if (!u) return false;
  const digits = (u.mobile || '').replace(/\D/g, '');
  const pin = (u.pinCode || '').replace(/\D/g, '');
  return digits.length === 10 && pin.length === 6 && Boolean((u.address || '').trim()) && Boolean((u.name || '').trim());
}

// ============================================================================
// Authentication & Permanent User Provisioning
// ============================================================================

export function maskEmailAddress(email: string): string {
  const clean = email.trim();
  const [userPart, domain] = clean.split('@');
  if (!userPart || !domain) return clean;
  if (userPart.length <= 2) return `${userPart[0] || '*'}*@${domain}`;
  return `${userPart.slice(0, 2)}${'*'.repeat(Math.min(6, userPart.length - 2))}@${domain}`;
}

export async function upsertMobileLookup(
  uid: string,
  email: string,
  mobile: string
): Promise<void> {
  const cleanMobile = mobile.replace(/\D/g, '').slice(-10);
  const cleanEmail = email.trim().toLowerCase();
  if (cleanMobile.length !== 10 || !cleanEmail.includes('@') || !uid) return;
  const ref = doc(db, 'mobile_lookup', cleanMobile);
  try {
    const snap = await getDoc(ref);
    if (snap.exists()) {
      const existingData = snap.data();
      if (existingData.email !== cleanEmail || existingData.uid !== uid) {
        await updateDoc(ref, {
          email: cleanEmail,
          uid,
          updatedAt: serverTimestamp(),
        });
      }
    } else {
      await setDoc(ref, {
        mobile: cleanMobile,
        email: cleanEmail,
        uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (err) {
    console.warn('mobile_lookup upsert skipped:', err);
  }
}

export async function resolveEmailForLoginIdentifier(identifier: string): Promise<string> {
  const raw = identifier.trim();
  if (!raw) {
    throw new Error('Please enter your 10-digit Mobile Number or Gmail address.');
  }
  if (raw.includes('@')) {
    return raw.toLowerCase();
  }
  const cleanMobile = raw.replace(/\D/g, '').slice(-10);
  if (cleanMobile.length !== 10) {
    throw new Error('Please enter a valid 10-digit Mobile Number or Gmail address.');
  }
  const snap = await getDoc(doc(db, 'mobile_lookup', cleanMobile));
  if (snap.exists() && snap.data()?.email) {
    return String(snap.data().email).trim().toLowerCase();
  }
  if (cleanMobile === PRIMARY_OWNER_MOBILE) {
    return PRIMARY_ADMIN_EMAIL;
  }
  throw new Error(
    'এই মোবাইল নম্বরটি এখনো পাসওয়ার্ড অ্যাকাউন্টের সাথে যুক্ত নেই। অনুগ্রহ করে Google দিয়ে লগইন করে প্রোফাইল থেকে পাসওয়ার্ড সেভ করুন অথবা নতুন অ্যাকাউন্ট তৈরি করুন।'
  );
}

export async function registerWithEmailPassword(input: {
  email: string;
  password: string;
  name: string;
  mobile: string;
  pinCode: string;
  areaName: string;
  address: string;
  lat: number;
  lng: number;
  language: Language;
}): Promise<UserProfile> {
  const cleanEmail = input.email.trim().toLowerCase();
  const cred = await createUserWithEmailAndPassword(auth, cleanEmail, input.password);
  const profile = await completeUserProfile(cred.user, {
    name: input.name,
    mobile: input.mobile,
    pinCode: input.pinCode,
    areaName: input.areaName,
    address: input.address,
    lat: input.lat,
    lng: input.lng,
    language: input.language,
  });
  return profile;
}

export async function loginWithMobileOrEmailPassword(
  identifier: string,
  password: string
): Promise<FirebaseUser> {
  const email = await resolveEmailForLoginIdentifier(identifier);
  const cred = await signInWithEmailAndPassword(auth, email, password);
  return cred.user;
}

export async function sendGmailPasswordReset(
  identifier: string
): Promise<{ email: string; maskedEmail: string }> {
  const email = await resolveEmailForLoginIdentifier(identifier);
  await sendPasswordResetEmail(auth, email, {
    url: 'https://mycarts.ai.studio',
    handleCodeInApp: true,
  });
  return { email, maskedEmail: maskEmailAddress(email) };
}

export function extractOobCodeFromInput(rawInput: string): string {
  const trimmed = rawInput.trim();
  if (!trimmed) return '';
  if (trimmed.includes('oobCode=')) {
    try {
      const parsed = new URL(trimmed);
      const code = parsed.searchParams.get('oobCode');
      if (code) return code.trim();
    } catch {
      const match = trimmed.match(/oobCode=([^&]+)/i);
      if (match?.[1]) return decodeURIComponent(match[1]).trim();
    }
  }
  return trimmed;
}

export async function confirmGmailResetWithCode(
  rawCodeOrLink: string,
  newPassword: string
): Promise<string> {
  const oobCode = extractOobCodeFromInput(rawCodeOrLink);
  if (!oobCode || oobCode.length < 6) {
    throw new Error('Please enter your reset code or sign in with Google / update password in Settings.');
  }
  try {
    const email = await verifyPasswordResetCode(auth, oobCode);
    await confirmPasswordReset(auth, oobCode, newPassword);
    return email;
  } catch {
    throw new Error('Please sign in with Google or update your password in Account Settings.');
  }
}

export function hasPasswordProviderLinked(fbUser: FirebaseUser | null = auth.currentUser): boolean {
  if (!fbUser) return false;
  return fbUser.providerData.some((p) => p.providerId === 'password');
}

export async function saveOrUpdateAccountPassword(newPassword: string): Promise<void> {
  const current = auth.currentUser;
  if (!current || !current.email) {
    throw new Error('Please sign in first to set or update your login password.');
  }
  if (newPassword.length < 6) {
    throw new Error('Password must be at least 6 characters.');
  }
  if (hasPasswordProviderLinked(current)) {
    await updatePassword(current, newPassword);
  } else {
    const credential = EmailAuthProvider.credential(current.email, newPassword);
    await linkWithCredential(current, credential);
  }
}

export async function signInWithGoogleAccount(): Promise<FirebaseUser> {
  const cred = await signInWithPopup(auth, googleProvider);
  return cred.user;
}

export async function sendAccountVerificationEmail(): Promise<string> {
  const current = auth.currentUser;
  if (!current || !current.email) {
    throw new Error('Please sign in first to send a verification email.');
  }
  await apiRequest('/api/notifications/auth-email', {
    method: 'POST',
    body: JSON.stringify({ email: current.email, type: 'email_verification' }),
  });
  return current.email;
}

export async function refreshCurrentUserSession(): Promise<FirebaseUser | null> {
  const current = auth.currentUser;
  if (!current) return null;
  await reload(current);
  await current.getIdToken(true);
  return auth.currentUser;
}

export async function signOutAccount(): Promise<void> {
  await signOut(auth);
}

export async function fetchOrProvisionUserProfile(
  authUser: FirebaseUser,
  defaultLanguage: Language = 'bn'
): Promise<{ user: UserProfile | null; pendingInvite: RoleInvite | null }> {
  const userRef = doc(db, 'users', authUser.uid);
  let snap;
  try {
    snap = await getDoc(userRef);
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, `users/${authUser.uid}`);
  }

  const email = (authUser.email || '').trim().toLowerCase();
  const isAllowedAdminEmail = isAdminEmail(email);
  const isAdminUser = Boolean(authUser.emailVerified && isAllowedAdminEmail);

  // Check if an admin invited this email as an employee
  let pendingInvite: RoleInvite | null = null;
  if (email && authUser.emailVerified) {
    try {
      const invQ = query(
        collection(db, 'role_invites'),
        where('email', '==', email),
        where('claimed', '==', false)
      );
      const invSnaps = await getDocs(invQ);
      if (!invSnaps.empty) {
        const d = invSnaps.docs[0].data();
        pendingInvite = {
          id: d.id,
          email: d.email,
          name: d.name,
          role: 'employee',
          pinCode: d.pinCode,
          areaName: d.areaName,
          profession: d.profession,
          contactNumber: d.contactNumber,
          claimed: Boolean(d.claimed),
          createdAt: toIsoString(d.createdAt),
        };
      }
    } catch {
      // Ignore invite lookup if none
    }
  }

  if (snap.exists()) {
    const existing = mapUserDoc(snap.data());
    if (isAdminUser) {
      const updatesNeeded: Record<string, any> = {};
      if (existing.role !== 'app_owner') {
        updatesNeeded.role = 'app_owner';
        existing.role = 'app_owner';
      }
      if (email === PRIMARY_ADMIN_EMAIL && !existing.mobile) {
        updatesNeeded.mobile = PRIMARY_OWNER_MOBILE;
        updatesNeeded.contactNumber = existing.contactNumber || PRIMARY_OWNER_MOBILE;
        existing.mobile = PRIMARY_OWNER_MOBILE;
      }
      if (Object.keys(updatesNeeded).length > 0) {
        try {
          await updateDoc(userRef, { ...updatesNeeded, updatedAt: serverTimestamp() });
        } catch (err) {
          handleFirestoreError(err, OperationType.UPDATE, `users/${authUser.uid}`);
        }
      }
    } else if (isAllowedAdminEmail) {
      // Admin signed in via password with emailVerified=false: preserve app_owner profile without overwriting
      if (existing.mobile && email) {
        void upsertMobileLookup(authUser.uid, email, existing.mobile);
      }
      return { user: existing, pendingInvite: null };
    } else if (existing.role === 'app_owner') {
      // Strictly revoke stale app_owner role if email is not in ADMIN_EMAILS (non-fatal)
      try {
        await updateDoc(userRef, { role: 'customer', updatedAt: serverTimestamp() });
        existing.role = 'customer';
      } catch (err) {
        console.warn('Stale app_owner role cleanup skipped:', err);
      }
    } else if (pendingInvite && existing.role === 'customer') {
      try {
        await updateDoc(userRef, {
          role: 'employee',
          inviteId: pendingInvite.id,
          pinCode: pendingInvite.pinCode || existing.pinCode,
          areaName: pendingInvite.areaName || existing.areaName,
          profession: pendingInvite.profession || existing.profession || 'Field Officer & Customer Care',
          contactNumber: pendingInvite.contactNumber || existing.contactNumber || existing.mobile,
          updatedAt: serverTimestamp(),
        });
        await updateDoc(doc(db, 'role_invites', pendingInvite.id), {
          claimed: true,
          updatedAt: serverTimestamp(),
        });
        existing.role = 'employee';
        if (pendingInvite.pinCode) existing.pinCode = pendingInvite.pinCode;
        if (pendingInvite.areaName) existing.areaName = pendingInvite.areaName;
        if (pendingInvite.profession) existing.profession = pendingInvite.profession;
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `users/${authUser.uid}`);
      }
    }
    if (existing.mobile && email) {
      void upsertMobileLookup(authUser.uid, email, existing.mobile);
    }
    return { user: existing, pendingInvite: null };
  }

  // Only verified ownerayan7@gmail.com or 7ownerayan@gmail.com can auto-provision as app_owner
  if (isAdminUser) {
    const nowIso = new Date().toISOString();
    const defaultMobile = email === PRIMARY_ADMIN_EMAIL ? PRIMARY_OWNER_MOBILE : '';
    const adminProfile = stripUndefined({
      id: authUser.uid,
      email,
      name: authUser.displayName || 'Mycarts App Owner',
      mobile: defaultMobile,
      role: 'app_owner' as UserRole,
      areaName: 'App Headquarter',
      pinCode: '721641',
      address: 'Mycarts Headquarter',
      lat: 22.5726,
      lng: 88.3639,
      language: defaultLanguage,
      contactNumber: defaultMobile || undefined,
      createdAtStr: nowIso,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    try {
      await setDoc(userRef, adminProfile);
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `users/${authUser.uid}`);
    }
    if (defaultMobile && email) {
      void upsertMobileLookup(authUser.uid, email, defaultMobile);
    }
    await ensureInitialAppConfigAndApps(authUser.uid);
    return {
      user: mapUserDoc({ ...adminProfile, createdAtStr: nowIso }),
      pendingInvite: null,
    };
  }

  return { user: null, pendingInvite };
}

export async function verifyEmployeeGateAccess(
  authUser: FirebaseUser,
  defaultLanguage: Language = 'bn'
): Promise<{ authorized: boolean; user: UserProfile | null; hasProfile: boolean }> {
  const email = (authUser.email || '').trim().toLowerCase();
  const isAllowedAdmin = Boolean(authUser.emailVerified && isAdminEmail(email));

  if (isAllowedAdmin) {
    const res = await fetchOrProvisionUserProfile(authUser, defaultLanguage);
    return {
      authorized: true,
      user: res.user,
      hasProfile: Boolean(res.user),
    };
  }

  const userRef = doc(db, 'users', authUser.uid);
  let snap;
  try {
    snap = await getDoc(userRef);
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, `users/${authUser.uid}`);
  }

  // Look up matching invite when Gmail is verified
  let matchingInvite: RoleInvite | null = null;
  if (email && authUser.emailVerified) {
    try {
      const invQ = query(collection(db, 'role_invites'), where('email', '==', email));
      const invSnaps = await getDocs(invQ);
      if (!invSnaps.empty) {
        const unclaimedDoc = invSnaps.docs.find((docSnap) => !docSnap.data()?.claimed) || invSnaps.docs[0];
        const d = unclaimedDoc.data();
        matchingInvite = {
          id: String(d.id || unclaimedDoc.id),
          email: String(d.email || email),
          name: String(d.name || ''),
          role: 'employee',
          pinCode: String(d.pinCode || ''),
          areaName: String(d.areaName || ''),
          profession: d.profession ? String(d.profession) : undefined,
          contactNumber: d.contactNumber ? String(d.contactNumber) : undefined,
          claimed: Boolean(d.claimed),
          createdAt: toIsoString(d.createdAt),
        };
      }
    } catch {
      // Ignore if no invite readable
    }
  }

  if (snap.exists()) {
    const existing = mapUserDoc(snap.data());
    if (existing.role === 'employee') {
      if (existing.mobile && email) {
        void upsertMobileLookup(authUser.uid, email, existing.mobile);
      }
      return { authorized: true, user: existing, hasProfile: true };
    }

    if (matchingInvite && authUser.emailVerified) {
      const nextPin = matchingInvite.pinCode || existing.pinCode;
      const nextArea = matchingInvite.areaName || existing.areaName;
      const nextProf = matchingInvite.profession || existing.profession || 'Field Officer & Customer Care';
      const nextContact = matchingInvite.contactNumber || existing.contactNumber || existing.mobile;
      const cleanInvMobile = (matchingInvite.contactNumber || '').replace(/\D/g, '').slice(-10);
      const nextMobile =
        existing.mobile && existing.mobile.length === 10
          ? existing.mobile
          : cleanInvMobile.length === 10
            ? cleanInvMobile
            : existing.mobile;

      await updateDoc(
        userRef,
        stripUndefined({
          role: 'employee',
          inviteId: matchingInvite.id,
          pinCode: nextPin,
          areaName: nextArea,
          profession: nextProf,
          contactNumber: nextContact,
          mobile: nextMobile,
          updatedAt: serverTimestamp(),
        })
      );

      if (!matchingInvite.claimed) {
        await updateDoc(doc(db, 'role_invites', matchingInvite.id), {
          claimed: true,
          updatedAt: serverTimestamp(),
        }).catch(() => {});
      }

      if (nextMobile && nextMobile.length === 10 && email) {
        void upsertMobileLookup(authUser.uid, email, nextMobile);
      }

      const promoted: UserProfile = {
        ...existing,
        role: 'employee',
        inviteId: matchingInvite.id,
        pinCode: nextPin,
        areaName: nextArea,
        profession: nextProf,
        contactNumber: nextContact,
        mobile: nextMobile,
      };
      return { authorized: true, user: promoted, hasProfile: true };
    }

    return { authorized: false, user: existing, hasProfile: true };
  }

  // First-time Google sign-in directly on Employee Gate with valid Gmail invite
  if (matchingInvite && authUser.emailVerified) {
    const cleanPhone = (matchingInvite.contactNumber || '').replace(/\D/g, '').slice(-10);
    const provisioned = await completeUserProfile(authUser, {
      name: matchingInvite.name || authUser.displayName || 'Field Employee',
      mobile: cleanPhone.length === 10 ? cleanPhone : '',
      pinCode: matchingInvite.pinCode || '700001',
      areaName: matchingInvite.areaName || `PIN ${matchingInvite.pinCode || '700001'}`,
      address: matchingInvite.areaName || `PIN ${matchingInvite.pinCode || '700001'}`,
      lat: 22.5726,
      lng: 88.3639,
      language: defaultLanguage,
      pendingInvite: matchingInvite,
    });
    return { authorized: true, user: provisioned, hasProfile: true };
  }

  return { authorized: false, user: null, hasProfile: false };
}

export async function completeUserProfile(
  authUser: FirebaseUser,
  input: {
    name: string;
    mobile: string;
    pinCode: string;
    areaName: string;
    address: string;
    lat: number;
    lng: number;
    language: Language;
    pendingInvite?: RoleInvite | null;
  }
): Promise<UserProfile> {
  const uid = authUser.uid;
  const email = (authUser.email || '').trim().toLowerCase();
  const isAdminUser = Boolean(authUser.emailVerified && isAdminEmail(email));
  const role: UserRole = isAdminUser
    ? 'app_owner'
    : input.pendingInvite
      ? 'employee'
      : 'customer';
  const nowIso = new Date().toISOString();

  const userRef = doc(db, 'users', uid);
  const existingSnap = await getDoc(userRef);

  const payload = stripUndefined({
    id: uid,
    email,
    name: input.name.trim(),
    mobile: input.mobile.replace(/\D/g, '').slice(-10),
    role: existingSnap.exists() ? existingSnap.data().role : role,
    areaName: input.areaName.trim() || `PIN ${input.pinCode}`,
    pinCode: input.pinCode.replace(/\D/g, '').slice(0, 6),
    address: input.address.trim(),
    lat: Number.isFinite(input.lat) ? input.lat : 22.5726,
    lng: Number.isFinite(input.lng) ? input.lng : 88.3639,
    language: input.language,
    profession: input.pendingInvite?.profession || existingSnap.data()?.profession || undefined,
    contactNumber:
      input.pendingInvite?.contactNumber ||
      existingSnap.data()?.contactNumber ||
      input.mobile.replace(/\D/g, '').slice(-10),
    inviteId: input.pendingInvite?.id || existingSnap.data()?.inviteId || undefined,
    createdAtStr: existingSnap.exists() ? existingSnap.data().createdAtStr || nowIso : nowIso,
    updatedAt: serverTimestamp(),
  });

  try {
    if (existingSnap.exists()) {
      await updateDoc(userRef, payload);
    } else {
      await setDoc(userRef, { ...payload, createdAt: serverTimestamp() });
    }
    if (input.pendingInvite && !input.pendingInvite.claimed) {
      await updateDoc(doc(db, 'role_invites', input.pendingInvite.id), {
        claimed: true,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `users/${uid}`);
  }

  if (payload.mobile && email) {
    await upsertMobileLookup(uid, email, payload.mobile);
  }

  return mapUserDoc({ ...payload, createdAtStr: payload.createdAtStr });
}

export async function updateMyProfile(
  uid: string,
  updates: Partial<{
    name: string;
    mobile: string;
    areaName: string;
    pinCode: string;
    address: string;
    lat: number;
    lng: number;
    language: Language;
  }>
): Promise<UserProfile> {
  const ref = doc(db, 'users', uid);
  try {
    const cleanUpdates = stripUndefined({
      ...updates,
      updatedAt: serverTimestamp(),
    });
    await updateDoc(ref, cleanUpdates);
    const snap = await getDoc(ref);
    const updatedUser = mapUserDoc(snap.data());
    if (updatedUser.mobile && (updatedUser.email || auth.currentUser?.email)) {
      void upsertMobileLookup(uid, updatedUser.email || auth.currentUser?.email || '', updatedUser.mobile);
    }
    return updatedUser;
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `users/${uid}`);
  }
}

// ============================================================================
// App Config & Bootstrap (Idempotent — Never Overwrites Existing Owner Config)
// ============================================================================

export async function ensureInitialAppConfigAndApps(adminUid: string): Promise<void> {
  const cfgRef = doc(db, 'app_config', 'primary');
  try {
    const snap = await getDoc(cfgRef);
    if (!snap.exists()) {
      await setDoc(
        cfgRef,
        stripUndefined({
          appName: DEFAULT_APP_CONFIG.appName,
          heroImageUrl: DEFAULT_APP_CONFIG.heroImageUrl,
          heroTagline: DEFAULT_APP_CONFIG.heroTagline,
          heroDescription: DEFAULT_APP_CONFIG.heroDescription,
          heroHighlight1: DEFAULT_APP_CONFIG.heroHighlight1,
          heroHighlight2: DEFAULT_APP_CONFIG.heroHighlight2,
          heroTaglineI18n: DEFAULT_APP_CONFIG.heroTaglineI18n,
          heroDescriptionI18n: DEFAULT_APP_CONFIG.heroDescriptionI18n,
          heroHighlight1I18n: DEFAULT_APP_CONFIG.heroHighlight1I18n,
          heroHighlight2I18n: DEFAULT_APP_CONFIG.heroHighlight2I18n,
          shopRegistrationFee: DEFAULT_APP_CONFIG.shopRegistrationFee,
          offerBoostFee: DEFAULT_APP_CONFIG.offerBoostFee,
          ownerPaymentGateway: DEFAULT_APP_CONFIG.ownerPaymentGateway,
          razorpayKeyId: DEFAULT_APP_CONFIG.razorpayKeyId,
          razorpaySecretConfigured: false,
          ownerUpiId: DEFAULT_APP_CONFIG.ownerUpiId,
          ownerQrUrl: DEFAULT_APP_CONFIG.ownerQrUrl,
          ownerPaymentNote: DEFAULT_APP_CONFIG.ownerPaymentNote,
          ownerPayeeName: DEFAULT_APP_CONFIG.ownerPayeeName,
          ownerPhonePeNumber: '',
          ownerMerchantCode: '',
          ownerDocumentType: 'PhonePe Business MID',
          ownerDocumentNumber: '',
          medicineEnabled: true,
          requireStreamUtrApproval: false,
          appVersion: DEFAULT_APP_CONFIG.appVersion,
          configRevision: 1,
          configUpdatedAt: new Date().toISOString(),
          updatedByUid: adminUid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        })
      );
    }

    const appsSnap = await getDocs(collection(db, 'delivery_apps'));
    const existingIds = new Set(appsSnap.docs.map((d) => d.id));
    if (appsSnap.empty || !existingIds.has('app_flipkart')) {
      const batch = writeBatch(db);
      let addedCount = 0;
      for (const app of DEFAULT_DELIVERY_APPS) {
        if (!existingIds.has(app.id)) {
          batch.set(doc(db, 'delivery_apps', app.id), {
            ...app,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
          addedCount += 1;
        }
      }
      if (addedCount > 0) {
        await batch.commit();
      }
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, 'app_config/primary');
  }
}

export function subscribeAppConfig(onChange: (cfg: AppConfig) => void): Unsubscribe {
  return onSnapshot(
    doc(db, 'app_config', 'primary'),
    (snap) => {
      if (!snap.exists()) {
        onChange(DEFAULT_APP_CONFIG);
        return;
      }
      const d = snap.data();
      const normalizedAppName =
        !d.appName || d.appName === 'Mcart' || d.appName === 'Acarts' ? 'Mycarts' : d.appName;
      const normalizedPayeeName =
        !d.ownerPayeeName ||
        d.ownerPayeeName === 'Mcart Official' ||
        d.ownerPayeeName === 'Acarts Official'
          ? 'Mycarts Official'
          : d.ownerPayeeName;
      const normalizedPaymentNote =
        !d.ownerPaymentNote ||
        d.ownerPaymentNote === 'Mcart Official Merchant Settlement' ||
        d.ownerPaymentNote === 'Acarts Official Merchant Settlement'
          ? 'Mycarts Official Merchant Settlement'
          : d.ownerPaymentNote;
      const normalizedUpiId =
        !d.ownerUpiId ||
        d.ownerUpiId === 'mcart.owner@okicici' ||
        d.ownerUpiId === 'acarts.owner@okicici'
          ? 'mycarts.owner@okicici'
          : d.ownerUpiId;
      const normalizedRazorpayKeyId =
        !d.razorpayKeyId || d.razorpayKeyId === 'rzp_test_U3cadN4KfINFOQ'
          ? DEFAULT_LIVE_RAZORPAY_KEY_ID
          : d.razorpayKeyId;
      onChange({
        ...DEFAULT_APP_CONFIG,
        ...d,
        appName: normalizedAppName,
        ownerPayeeName: normalizedPayeeName,
        ownerPaymentNote: normalizedPaymentNote,
        ownerUpiId: normalizedUpiId,
        razorpayKeyId: normalizedRazorpayKeyId,
        appOwnerClaimed: true,
        envConfigured: true,
        medicineEnabled: d.medicineEnabled !== false,
        requireStreamUtrApproval: Boolean(d.requireStreamUtrApproval),
        couponsEnabled: d.couponsEnabled !== false,
        streamCouponsEnabled: d.streamCouponsEnabled !== false,
      } as AppConfig);
    },
    (err) => {
      console.warn('Config listener fallback:', err.message);
      onChange(DEFAULT_APP_CONFIG);
    }
  );
}

export async function saveAppConfig(
  adminUid: string,
  partial: Partial<AppConfig> & { razorpayKeySecret?: string; clearRazorpaySecret?: boolean },
  currentRevision = 1
): Promise<AppConfig> {
  const cfgRef = doc(db, 'app_config', 'primary');
  const { razorpayKeySecret, clearRazorpaySecret, ...publicUpdates } = partial;

  try {
    if (clearRazorpaySecret) {
      await setDoc(
        doc(db, 'app_secrets', 'primary'),
        {
          razorpayKeySecret: '',
          updatedByUid: adminUid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        },
        { merge: true }
      ).catch(async () => {
        await updateDoc(doc(db, 'app_secrets', 'primary'), {
          razorpayKeySecret: '',
          updatedByUid: adminUid,
          updatedAt: serverTimestamp(),
        });
      });
      publicUpdates.razorpaySecretConfigured = false;
    } else if (razorpayKeySecret && razorpayKeySecret.trim()) {
      const secRef = doc(db, 'app_secrets', 'primary');
      const secSnap = await getDoc(secRef);
      if (secSnap.exists()) {
        await updateDoc(secRef, {
          razorpayKeySecret: razorpayKeySecret.trim(),
          updatedByUid: adminUid,
          updatedAt: serverTimestamp(),
        });
      } else {
        await setDoc(secRef, {
          razorpayKeySecret: razorpayKeySecret.trim(),
          updatedByUid: adminUid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
      publicUpdates.razorpaySecretConfigured = true;
    }

    const snap = await getDoc(cfgRef);
    const nextRev = Math.max(currentRevision, Number(snap.data()?.configRevision || 0)) + 1;
    const nowIso = new Date().toISOString();

    const safePayload = stripUndefined({
      ...(snap.exists() ? {} : DEFAULT_APP_CONFIG),
      ...publicUpdates,
      appName: publicUpdates.appName || snap.data()?.appName || DEFAULT_APP_CONFIG.appName,
      shopRegistrationFee: Number(
        publicUpdates.shopRegistrationFee ?? snap.data()?.shopRegistrationFee ?? 499
      ),
      offerBoostFee: Number(publicUpdates.offerBoostFee ?? snap.data()?.offerBoostFee ?? 49),
      ownerPaymentGateway:
        publicUpdates.ownerPaymentGateway || snap.data()?.ownerPaymentGateway || 'both',
      medicineEnabled:
        publicUpdates.medicineEnabled !== undefined
          ? Boolean(publicUpdates.medicineEnabled)
          : snap.data()?.medicineEnabled !== false,
      requireStreamUtrApproval:
        publicUpdates.requireStreamUtrApproval !== undefined
          ? Boolean(publicUpdates.requireStreamUtrApproval)
          : Boolean(snap.data()?.requireStreamUtrApproval),
      couponsEnabled:
        publicUpdates.couponsEnabled !== undefined
          ? Boolean(publicUpdates.couponsEnabled)
          : snap.data()?.couponsEnabled !== false,
      streamCouponsEnabled:
        publicUpdates.streamCouponsEnabled !== undefined
          ? Boolean(publicUpdates.streamCouponsEnabled)
          : snap.data()?.streamCouponsEnabled !== false,
      appVersion: DEFAULT_APP_CONFIG.appVersion,
      configRevision: nextRev,
      configUpdatedAt: nowIso,
      updatedByUid: adminUid,
      updatedAt: serverTimestamp(),
    });
    delete safePayload.appOwnerClaimed;
    delete safePayload.envConfigured;
    delete safePayload.ownerDocumentDetails;
    delete safePayload.releaseNotes;
    delete safePayload.appBuildId;
    delete safePayload.appClientHash;

    if (snap.exists()) {
      await updateDoc(cfgRef, safePayload);
    } else {
      await setDoc(cfgRef, { ...safePayload, createdAt: serverTimestamp() });
    }

    const freshSnap = await getDoc(cfgRef);
    return {
      ...DEFAULT_APP_CONFIG,
      ...(freshSnap.data() || {}),
      appOwnerClaimed: true,
      envConfigured: true,
    } as AppConfig;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, 'app_config/primary');
  }
}

export async function getAppOwnerSecret(): Promise<string> {
  try {
    const snap = await getDoc(doc(db, 'app_secrets', 'primary'));
    return snap.exists() ? String(snap.data().razorpayKeySecret || '') : '';
  } catch {
    return '';
  }
}

export async function getShopSecret(shopId: string): Promise<string> {
  try {
    const snap = await getDoc(doc(db, 'shop_secrets', shopId));
    return snap.exists() ? String(snap.data().razorpayKeySecret || '') : '';
  } catch {
    return '';
  }
}

// ============================================================================
// Live Collection Subscriptions
// ============================================================================

export function subscribeMarketplace(callbacks: {
  onShops: (shops: Shop[]) => void;
  onProducts: (products: Product[]) => void;
  onOffers: (offers: HighlightOffer[]) => void;
  onDeliveryApps: (apps: DeliveryAppLink[]) => void;
  onReviews: (reviews: Review[]) => void;
  onCoupons: (coupons: Coupon[]) => void;
  onSearchedPins: (pins: Array<{ pinCode: string; areaName: string }>) => void;
  onSupportOfficers: (officers: SupportOfficer[]) => void;
  onStreamPasses?: (passes: StreamPass[]) => void;
}): Unsubscribe {
  const unsubs: Unsubscribe[] = [];

  unsubs.push(
    onSnapshot(
      collection(db, 'shops'),
      (snap) => callbacks.onShops(snap.docs.map((d) => mapShopDoc(d.data()))),
      (err) => console.warn('shops sub error:', err.message)
    )
  );
  unsubs.push(
    onSnapshot(
      collection(db, 'products'),
      (snap) => callbacks.onProducts(snap.docs.map((d) => mapProductDoc(d.data()))),
      (err) => console.warn('products sub error:', err.message)
    )
  );
  unsubs.push(
    onSnapshot(
      collection(db, 'highlight_offers'),
      (snap) => callbacks.onOffers(snap.docs.map((d) => mapOfferDoc(d.data()))),
      (err) => console.warn('offers sub error:', err.message)
    )
  );
  unsubs.push(
    onSnapshot(
      collection(db, 'delivery_apps'),
      (snap) => {
        const list = snap.docs.map((d) => {
          const v = d.data();
          return {
            id: String(v.id),
            name: String(v.name),
            category: v.category,
            description: String(v.description || ''),
            url: String(v.url),
            accentColor: String(v.accentColor || '#1D4ED8'),
            isActive: v.isActive !== false,
          } as DeliveryAppLink;
        });
        if (list.length === 0) {
          callbacks.onDeliveryApps(DEFAULT_DELIVERY_APPS);
          return;
        }
        const existingIds = new Set(list.map((item) => item.id));
        const hasRide = list.some((item) => item.category === 'ride');
        const hasBooking = list.some((item) => item.category === 'booking');
        const hasStreaming = list.some((item) => item.category === 'streaming');
        const needsBaseSeed = !existingIds.has('app_flipkart');
        const missingDefaults = DEFAULT_DELIVERY_APPS.filter((d) => {
          if (existingIds.has(d.id)) return false;
          if (needsBaseSeed) return true;
          if (!hasRide && d.category === 'ride') return true;
          if (!hasBooking && d.category === 'booking') return true;
          if (!hasStreaming && d.category === 'streaming') return true;
          if (d.id === 'app_bookmyshow') return true;
          return false;
        });
        if (missingDefaults.length > 0) {
          callbacks.onDeliveryApps([...list, ...missingDefaults]);
          return;
        }
        callbacks.onDeliveryApps(list);
      },
      () => callbacks.onDeliveryApps(DEFAULT_DELIVERY_APPS)
    )
  );
  unsubs.push(
    onSnapshot(
      collection(db, 'reviews'),
      (snap) =>
        callbacks.onReviews(
          snap.docs.map((d) => {
            const v = d.data();
            return {
              id: String(v.id),
              userId: String(v.userId),
              userName: String(v.userName),
              shopId: String(v.shopId),
              productId: v.productId ? String(v.productId) : undefined,
              orderId: String(v.orderId),
              rating: Number(v.rating ?? 5),
              comment: String(v.comment || ''),
              createdAt: v.createdAtStr ? String(v.createdAtStr) : toIsoString(v.createdAt),
            };
          })
        ),
      () => {}
    )
  );
  unsubs.push(
    onSnapshot(
      collection(db, 'coupons'),
      (snap) =>
        callbacks.onCoupons(
          snap.docs.map((d) => {
            const v = d.data();
            return {
              id: String(v.id),
              code: String(v.code),
              shopId: String(v.shopId),
              ownerUid: String(v.ownerUid),
              title: v.title ? String(v.title) : undefined,
              discountType:
                v.discountType === 'fixed_price'
                  ? 'fixed_price'
                  : v.discountType === 'flat'
                    ? 'flat'
                    : 'percent',
              discountValue: Number(v.discountValue ?? 10),
              minOrderAmount: Number(v.minOrderAmount ?? 0),
              maxDiscount: v.maxDiscount !== undefined ? Number(v.maxDiscount) : undefined,
              validDays: v.validDays !== undefined ? Number(v.validDays) : undefined,
              expiresAt: v.expiresAt ? String(v.expiresAt) : undefined,
              maxUses: v.maxUses !== undefined ? Number(v.maxUses) : undefined,
              usedCount: Number(v.usedCount ?? 0),
              targetScope:
                v.targetScope === 'shop_registration' ||
                v.targetScope === 'offer_boost' ||
                v.targetScope === 'shop_fees' ||
                v.targetScope === 'customer_orders' ||
                v.targetScope === 'stream_passes'
                  ? v.targetScope
                  : 'all',
              productId: v.productId ? String(v.productId) : undefined,
              productName: v.productName ? String(v.productName) : undefined,
              isActive: v.isActive !== false,
              createdAt: toIsoString(v.createdAt),
            };
          })
        ),
      () => {}
    )
  );
  unsubs.push(
    onSnapshot(
      collection(db, 'searched_pins'),
      (snap) =>
        callbacks.onSearchedPins(
          snap.docs
            .map((d) => ({
              pinCode: String(d.data().pinCode || ''),
              areaName: String(d.data().areaName || ''),
              lastSearched: String(d.data().lastSearched || ''),
            }))
            .sort((a, b) => b.lastSearched.localeCompare(a.lastSearched))
            .map(({ pinCode, areaName }) => ({ pinCode, areaName }))
        ),
      () => {}
    )
  );
  unsubs.push(
    onSnapshot(
      collection(db, 'support_directory'),
      (snap) =>
        callbacks.onSupportOfficers(
          snap.docs.map((d) => {
            const v = d.data();
            return {
              id: String(v.id),
              userId: v.userId ? String(v.userId) : undefined,
              name: String(v.name),
              pinCode: String(v.pinCode),
              areaName: String(v.areaName),
              profession: String(v.profession || 'Field Officer'),
              contactNumber: String(v.contactNumber || ''),
              isActive: v.isActive !== false,
            };
          })
        ),
      () => {}
    )
  );

  if (callbacks.onStreamPasses) {
    const emitStreamPasses = callbacks.onStreamPasses;
    unsubs.push(
      onSnapshot(
        collection(db, 'stream_passes'),
        (snap) => {
          const list = snap.docs
            .map((d) => {
              const v = d.data();
              return {
                id: String(v.id),
                title: String(v.title || ''),
                description: String(v.description || ''),
                badgeText: v.badgeText ? String(v.badgeText) : undefined,
                accentColor: String(v.accentColor || '#7c3aed'),
                passPrice: Number(v.passPrice ?? 0),
                price7Days: v.price7Days !== undefined ? Number(v.price7Days) : undefined,
                priceMonthly: v.priceMonthly !== undefined ? Number(v.priceMonthly) : undefined,
                priceYearly: v.priceYearly !== undefined ? Number(v.priceYearly) : undefined,
                isAllAccess: Boolean(v.isAllAccess),
                packType: v.packType ? (String(v.packType) as 'single' | 'all_access') : undefined,
                planDuration: v.planDuration ? (String(v.planDuration) as StreamPassPlanDuration) : undefined,
                durationDays: v.durationDays !== undefined ? Number(v.durationDays) : undefined,
                validityNote: v.validityNote ? String(v.validityNote) : undefined,
                isActive: v.isActive !== false,
                createdAt: v.createdAtStr ? String(v.createdAtStr) : toIsoString(v.createdAt),
              } as StreamPass;
            })
            .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
          emitStreamPasses(list);
        },
        () => {}
      )
    );
  }

  return () => unsubs.forEach((u) => u());
}

export function subscribeUserCollections(
  uid: string,
  isAdminUser: boolean,
  callbacks: {
    onCartRaw: (rows: Array<{ id: string; productId: string; shopId: string; quantity: number }>) => void;
    onSavedRaw: (rows: Array<{ id: string; itemType: 'product' | 'shop'; itemId: string; shopId: string; createdAt: string }>) => void;
    onMyOrders: (orders: Order[]) => void;
    onShopOrders: (orders: Order[]) => void;
    onAllOrders?: (orders: Order[]) => void;
    onMyStreamSubs?: (subs: StreamPassSubscription[]) => void;
    onAllStreamSubs?: (subs: StreamPassSubscription[]) => void;
    onAllStreamSecrets?: (secrets: StreamPassSecret[]) => void;
  }
): Unsubscribe {
  const unsubs: Unsubscribe[] = [];

  unsubs.push(
    onSnapshot(query(collection(db, 'cart_items'), where('userId', '==', uid)), (snap) => {
      callbacks.onCartRaw(
        snap.docs.map((d) => ({
          id: String(d.data().id),
          productId: String(d.data().productId),
          shopId: String(d.data().shopId),
          quantity: Number(d.data().quantity ?? 1),
        }))
      );
    })
  );

  unsubs.push(
    onSnapshot(query(collection(db, 'saved_items'), where('userId', '==', uid)), (snap) => {
      callbacks.onSavedRaw(
        snap.docs.map((d) => ({
          id: String(d.data().id),
          itemType: d.data().itemType === 'shop' ? 'shop' : 'product',
          itemId: String(d.data().itemId),
          shopId: String(d.data().shopId),
          createdAt: d.data().createdAtStr ? String(d.data().createdAtStr) : toIsoString(d.data().createdAt),
        }))
      );
    })
  );

  unsubs.push(
    onSnapshot(query(collection(db, 'orders'), where('customerId', '==', uid)), (snap) => {
      const sorted = snap.docs
        .map((d) => mapOrderDoc(d.data()))
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
      callbacks.onMyOrders(sorted);
    })
  );

  unsubs.push(
    onSnapshot(query(collection(db, 'orders'), where('shopOwnerId', '==', uid)), (snap) => {
      const sorted = snap.docs
        .map((d) => mapOrderDoc(d.data()))
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
      callbacks.onShopOrders(sorted);
    })
  );

  if (callbacks.onMyStreamSubs) {
    const emitMySubs = callbacks.onMyStreamSubs;
    unsubs.push(
      onSnapshot(
        query(collection(db, 'stream_pass_subscriptions'), where('userId', '==', uid)),
        (snap) => {
          const list = snap.docs
            .map((d) => {
              const v = d.data();
              return {
                id: String(v.id),
                userId: String(v.userId),
                userName: String(v.userName || ''),
                userMobile: String(v.userMobile || ''),
                userEmail: v.userEmail ? String(v.userEmail) : undefined,
                passId: String(v.passId),
                passTitle: String(v.passTitle || ''),
                passPaid: Boolean(v.passPaid),
                amountPaid: Number(v.amountPaid ?? 0),
                originalAmount: v.originalAmount !== undefined ? Number(v.originalAmount) : undefined,
                discountAmount: v.discountAmount !== undefined ? Number(v.discountAmount) : undefined,
                couponCode: v.couponCode ? String(v.couponCode) : undefined,
                paymentMethod: (v.paymentMethod as 'razorpay' | 'upi_qr' | 'free') || 'upi_qr',
                paymentRef: String(v.paymentRef || ''),
                status:
                  v.status === 'revoked'
                    ? 'revoked'
                    : v.status === 'pending'
                      ? 'pending'
                      : 'active',
                packType: v.packType ? (String(v.packType) as 'single' | 'all_access') : undefined,
                isAllAccess: Boolean(v.isAllAccess),
                planDuration: v.planDuration ? (String(v.planDuration) as StreamPassPlanDuration) : undefined,
                durationDays: v.durationDays !== undefined ? Number(v.durationDays) : undefined,
                expiresAt: v.expiresAt ? String(v.expiresAt) : undefined,
                unlockedInApp: Boolean(v.unlockedInApp),
                createdAt: v.createdAtStr ? String(v.createdAtStr) : toIsoString(v.createdAt),
              } as StreamPassSubscription;
            })
            .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
          emitMySubs(list);
        },
        () => {}
      )
    );
  }

  if (isAdminUser && callbacks.onAllOrders) {
    unsubs.push(
      onSnapshot(collection(db, 'orders'), (snap) => {
        const sorted = snap.docs
          .map((d) => mapOrderDoc(d.data()))
          .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
        callbacks.onAllOrders?.(sorted);
      })
    );
  }

  if (isAdminUser && callbacks.onAllStreamSubs) {
    const emitAllSubs = callbacks.onAllStreamSubs;
    unsubs.push(
      onSnapshot(
        collection(db, 'stream_pass_subscriptions'),
        (snap) => {
          const list = snap.docs
            .map((d) => {
              const v = d.data();
              return {
                id: String(v.id),
                userId: String(v.userId),
                userName: String(v.userName || ''),
                userMobile: String(v.userMobile || ''),
                userEmail: v.userEmail ? String(v.userEmail) : undefined,
                passId: String(v.passId),
                passTitle: String(v.passTitle || ''),
                passPaid: Boolean(v.passPaid),
                amountPaid: Number(v.amountPaid ?? 0),
                originalAmount: v.originalAmount !== undefined ? Number(v.originalAmount) : undefined,
                discountAmount: v.discountAmount !== undefined ? Number(v.discountAmount) : undefined,
                couponCode: v.couponCode ? String(v.couponCode) : undefined,
                paymentMethod: (v.paymentMethod as 'razorpay' | 'upi_qr' | 'free') || 'upi_qr',
                paymentRef: String(v.paymentRef || ''),
                status:
                  v.status === 'revoked'
                    ? 'revoked'
                    : v.status === 'pending'
                      ? 'pending'
                      : 'active',
                packType: v.packType ? (String(v.packType) as 'single' | 'all_access') : undefined,
                isAllAccess: Boolean(v.isAllAccess),
                planDuration: v.planDuration ? (String(v.planDuration) as StreamPassPlanDuration) : undefined,
                durationDays: v.durationDays !== undefined ? Number(v.durationDays) : undefined,
                expiresAt: v.expiresAt ? String(v.expiresAt) : undefined,
                unlockedInApp: Boolean(v.unlockedInApp),
                createdAt: v.createdAtStr ? String(v.createdAtStr) : toIsoString(v.createdAt),
              } as StreamPassSubscription;
            })
            .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
          emitAllSubs(list);
        },
        () => {}
      )
    );
  }

  if (isAdminUser && callbacks.onAllStreamSecrets) {
    const emitSecrets = callbacks.onAllStreamSecrets;
    unsubs.push(
      onSnapshot(
        collection(db, 'stream_pass_secrets'),
        (snap) => {
          const list = snap.docs.map((d) => {
            const v = d.data();
            return {
              passId: String(v.passId),
              accessCode: String(v.accessCode || ''),
              streamUrl: String(v.streamUrl || ''),
              note: v.note ? String(v.note) : undefined,
            } as StreamPassSecret;
          });
          emitSecrets(list);
        },
        () => {}
      )
    );
  }

  return () => unsubs.forEach((u) => u());
}

// ============================================================================
// Cart, Saved Items & PIN Recording
// ============================================================================

export async function addToCartFirestore(
  uid: string,
  product: Product,
  quantity = 1
): Promise<void> {
  const id = `crt_${uid}_${product.id}`;
  const ref = doc(db, 'cart_items', id);
  try {
    const snap = await getDoc(ref);
    if (snap.exists()) {
      const nextQty = Math.min(50, Number(snap.data().quantity || 0) + quantity);
      await updateDoc(ref, { quantity: nextQty, updatedAt: serverTimestamp() });
    } else {
      await setDoc(ref, {
        id,
        userId: uid,
        productId: product.id,
        shopId: product.shopId,
        quantity: Math.max(1, Math.min(50, quantity)),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `cart_items/${id}`);
  }
}

export async function updateCartItemQtyFirestore(
  cartItemId: string,
  quantity: number
): Promise<void> {
  const ref = doc(db, 'cart_items', cartItemId);
  try {
    if (quantity <= 0) {
      await deleteDoc(ref);
    } else {
      await updateDoc(ref, { quantity: Math.min(50, quantity), updatedAt: serverTimestamp() });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `cart_items/${cartItemId}`);
  }
}

export async function removeCartItemFirestore(cartItemId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'cart_items', cartItemId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `cart_items/${cartItemId}`);
  }
}

export async function clearShopCartItemsFirestore(uid: string, shopId: string): Promise<void> {
  try {
    const q = query(
      collection(db, 'cart_items'),
      where('userId', '==', uid),
      where('shopId', '==', shopId)
    );
    const snaps = await getDocs(q);
    if (snaps.empty) return;
    const batch = writeBatch(db);
    snaps.docs.forEach((d) => batch.delete(d.ref));
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, 'cart_items');
  }
}

export async function toggleSavedItemFirestore(
  uid: string,
  itemType: 'product' | 'shop',
  itemId: string,
  shopId: string
): Promise<boolean> {
  const id = `sav_${uid}_${itemType}_${itemId}`;
  const ref = doc(db, 'saved_items', id);
  try {
    const snap = await getDoc(ref);
    if (snap.exists()) {
      await deleteDoc(ref);
      return false;
    }
    await setDoc(ref, {
      id,
      userId: uid,
      itemType,
      itemId,
      shopId,
      createdAtStr: new Date().toISOString(),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return true;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `saved_items/${id}`);
  }
}

export async function recordSearchedPinFirestore(pinCode: string, areaName: string): Promise<void> {
  const cleanPin = pinCode.replace(/\D/g, '').slice(0, 6);
  if (cleanPin.length !== 6) return;
  const ref = doc(db, 'searched_pins', cleanPin);
  try {
    const snap = await getDoc(ref);
    const payload = {
      pinCode: cleanPin,
      areaName: areaName.trim() || `PIN ${cleanPin}`,
      lastSearched: new Date().toISOString(),
      updatedAt: serverTimestamp(),
    };
    if (snap.exists()) {
      await updateDoc(ref, payload);
    } else {
      await setDoc(ref, { ...payload, createdAt: serverTimestamp() });
    }
  } catch {
    // Non-critical PIN tracking failure
  }
}

// ============================================================================
// Orders, Tracking, Cancels, Returns, Refunds & Reviews
// ============================================================================

export async function createOrderFirestore(params: {
  customer: UserProfile;
  shop: Shop;
  items: Order['items'];
  subtotal: number;
  deliveryFee: number;
  discountAmount?: number;
  couponCode?: string;
  totalAmount: number;
  deliveryType: 'home_delivery' | 'pickup';
  customerName: string;
  customerMobile: string;
  customerEmail?: string;
  customerAddress: string;
  customerArea: string;
  customerPin: string;
  customerLat: number;
  customerLng: number;
  paymentMode: 'COD' | 'UPI';
  paymentStatus: 'Paid' | 'Checking' | 'Pending' | 'Failed';
  paymentRef: string;
}): Promise<Order> {
  const id = newId('ord');
  const nowIso = new Date().toISOString();
  const initialEvent: OrderTrackingEvent = {
    stage: 'Placed',
    label:
      params.paymentStatus === 'Checking'
        ? 'Order placed · Payment verification pending'
        : 'Order placed',
    note: params.paymentMode === 'COD' ? 'Cash on Delivery selected' : `Payment: ${params.paymentStatus}`,
    time: nowIso,
  };

  const docData = stripUndefined({
    id,
    customerId: params.customer.id,
    shopId: params.shop.id,
    shopOwnerId: params.shop.ownerUserId,
    shopName: params.shop.name,
    items: params.items,
    subtotal: Number(params.subtotal),
    deliveryFee: Number(params.deliveryFee),
    discountAmount: Number(params.discountAmount ?? 0),
    couponCode: params.couponCode || undefined,
    totalAmount: Number(params.totalAmount),
    deliveryType: params.deliveryType,
    customerName: params.customerName,
    customerMobile: params.customerMobile,
    customerEmail: params.customerEmail || params.customer.email || auth.currentUser?.email || undefined,
    customerAddress: params.customerAddress,
    customerArea: params.customerArea,
    customerPin: params.customerPin,
    customerLat: Number(params.customerLat),
    customerLng: Number(params.customerLng),
    paymentMode: params.paymentMode,
    paymentStatus: params.paymentStatus,
    paymentRef: params.paymentRef || '',
    orderStatus: 'Placed' as OrderStatus,
    deliveryEta: '',
    deliveryDate: '',
    trackingNote: '',
    trackingHistory: [initialEvent],
    returnStatus: 'none',
    refundStatus: 'none',
    shopPhone: params.shop.phone || '',
    shopWhatsapp: params.shop.whatsappNumber || params.shop.phone || '',
    shopRefundPolicyNote: params.shop.refundPolicyNote || '',
    shopPinCode: params.shop.pinCode || '',
    shopPaymentGatewayMode: params.shop.paymentGatewayMode || 'upi_qr',
    shopRazorpayKeyId: params.shop.razorpayKeyId || '',
    shopUpiId: params.shop.upiId || '',
    shopPayeeName: params.shop.upiPayeeName || params.shop.name || '',
    shopQrImageUrl: params.shop.qrImageUrl || '',
    shopPhonePeNumber: params.shop.phonePeNumber || '',
    shopMerchantCode: params.shop.merchantCode || '',
    shopMerchantDocumentType: params.shop.merchantDocumentType || '',
    shopMerchantDocumentNumber: params.shop.merchantDocumentNumber || '',
    shopMerchantVerified: Boolean(params.shop.merchantVerified),
    createdAtStr: nowIso,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  try {
    await setDoc(doc(db, 'orders', id), docData);
    await clearShopCartItemsFirestore(params.customer.id, params.shop.id);
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `orders/${id}`);
  }

  return mapOrderDoc({ ...docData, createdAtStr: nowIso });
}

export async function cancelOrderByCustomerFirestore(order: Order, reason: string): Promise<void> {
  const nowIso = new Date().toISOString();
  const isUpiPaid =
    order.paymentMode === 'UPI' &&
    (order.paymentStatus === 'Paid' || order.paymentStatus === 'Checking');
  const refundDeadline = new Date(Date.now() + 3 * 24 * 60 * 60 * 1000).toISOString();
  const nextHistory: OrderTrackingEvent[] = [
    ...(order.trackingHistory || []),
    {
      stage: 'Cancelled',
      label: 'Cancelled by Customer',
      note: reason,
      time: nowIso,
    },
  ];
  const updates = stripUndefined({
    orderStatus: 'Cancelled' as OrderStatus,
    cancelledAt: nowIso,
    cancelReason: reason,
    cancelledBy: 'customer',
    trackingNote: `Cancelled by Customer: ${reason}`,
    trackingHistory: nextHistory.slice(-30),
    ...(isUpiPaid
      ? {
          refundStatus: 'pending',
          refundAmount: order.totalAmount,
          refundRequestedAt: nowIso,
          refundDeadlineAt: refundDeadline,
        }
      : {}),
    updatedAt: serverTimestamp(),
  });

  try {
    await updateDoc(doc(db, 'orders', order.id), updates);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `orders/${order.id}`);
  }
}

export async function requestReturnByCustomerFirestore(
  order: Order,
  reason: string,
  note: string
): Promise<void> {
  const nowIso = new Date().toISOString();
  const refundDeadline = new Date(Date.now() + 3 * 24 * 60 * 60 * 1000).toISOString();
  const isUpiPaid =
    order.paymentMode === 'UPI' &&
    (order.paymentStatus === 'Paid' || order.paymentStatus === 'Checking');

  const updates = stripUndefined({
    returnStatus: 'requested',
    returnReason: reason,
    returnNote: note,
    returnRequestedAt: nowIso,
    ...(isUpiPaid
      ? {
          refundStatus: 'pending',
          refundAmount: order.totalAmount,
          refundRequestedAt: nowIso,
          refundDeadlineAt: refundDeadline,
        }
      : {}),
    updatedAt: serverTimestamp(),
  });

  try {
    await updateDoc(doc(db, 'orders', order.id), updates);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `orders/${order.id}`);
  }
}

export async function submitOrderUpiPaymentFirestore(
  order: Order,
  paymentRef: string,
  paymentStatus: 'Checking' | 'Paid' = 'Checking'
): Promise<void> {
  const nowIso = new Date().toISOString();
  const nextHistory: OrderTrackingEvent[] = [
    ...(order.trackingHistory || []),
    {
      stage: order.orderStatus,
      label: paymentStatus === 'Paid' ? 'UPI Payment Completed' : 'UTR Submitted (Shop Owner Checking)',
      note: `Ref: ${paymentRef}`,
      time: nowIso,
    },
  ];
  try {
    await updateDoc(doc(db, 'orders', order.id), {
      paymentMode: 'UPI',
      paymentStatus,
      paymentRef: paymentRef.trim(),
      trackingNote:
        paymentStatus === 'Paid'
          ? `Online Payment Paid (${paymentRef.trim()})`
          : `UTR submitted: ${paymentRef.trim()}`,
      trackingHistory: nextHistory.slice(-30),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `orders/${order.id}`);
  }
}

export async function updateOrderByShopFirestore(
  order: Order,
  updates: {
    orderStatus?: OrderStatus;
    paymentStatus?: 'Paid' | 'Checking' | 'Pending' | 'Failed';
    deliveryEta?: string;
    deliveryDate?: string;
    trackingNote?: string;
    cancelReason?: string;
    returnStatus?: 'none' | 'requested' | 'approved' | 'returned' | 'rejected';
    refundStatus?: 'none' | 'pending' | 'refunded' | 'overdue';
    refundRef?: string;
  }
): Promise<void> {
  const nowIso = new Date().toISOString();
  const nextStatus = updates.orderStatus || order.orderStatus;
  const maxReturnHours = order.items
    .filter((i) => i.returnable !== false)
    .reduce((m, i) => Math.max(m, Number(i.returnWindowHours ?? 72)), 0);

  const nextHistory: OrderTrackingEvent[] = [...(order.trackingHistory || [])];
  if (updates.orderStatus && updates.orderStatus !== order.orderStatus) {
    nextHistory.push({
      stage: updates.orderStatus,
      label: updates.orderStatus,
      note: updates.trackingNote || updates.cancelReason || undefined,
      time: nowIso,
    });
  } else if (updates.paymentStatus && updates.paymentStatus !== order.paymentStatus) {
    nextHistory.push({
      stage: nextStatus,
      label: `Payment ${updates.paymentStatus}`,
      note: updates.trackingNote || undefined,
      time: nowIso,
    });
  }

  const patch: Record<string, any> = stripUndefined({
    ...updates,
    trackingHistory: nextHistory.slice(-30),
    updatedAt: serverTimestamp(),
  });

  if (updates.orderStatus === 'Delivered' && order.orderStatus !== 'Delivered') {
    patch.deliveredAt = nowIso;
    if (maxReturnHours > 0) {
      patch.returnDeadlineAt = new Date(Date.now() + maxReturnHours * 60 * 60 * 1000).toISOString();
    }
  }
  if (updates.orderStatus === 'Cancelled' && order.orderStatus !== 'Cancelled') {
    patch.cancelledAt = nowIso;
    patch.cancelledBy = 'shop_owner';
    if (order.paymentMode === 'UPI' && (order.paymentStatus === 'Paid' || order.paymentStatus === 'Checking')) {
      patch.refundStatus = 'pending';
      patch.refundAmount = order.totalAmount;
      patch.refundRequestedAt = nowIso;
      patch.refundDeadlineAt = new Date(Date.now() + 3 * 24 * 60 * 60 * 1000).toISOString();
    }
  }
  if (updates.returnStatus === 'returned') {
    patch.returnCompletedAt = nowIso;
  }
  if (updates.refundStatus === 'refunded') {
    patch.refundCompletedAt = nowIso;
  }

  try {
    await updateDoc(doc(db, 'orders', order.id), patch);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `orders/${order.id}`);
  }
}

export async function submitReviewFirestore(params: {
  user: UserProfile;
  order: Order;
  productId?: string;
  rating: number;
  comment: string;
}): Promise<void> {
  const id = `rev_${params.order.id}_${params.productId || 'shop'}`;
  const nowIso = new Date().toISOString();
  try {
    await setDoc(
      doc(db, 'reviews', id),
      stripUndefined({
        id,
        userId: params.user.id,
        userName: params.user.name || 'Customer',
        shopId: params.order.shopId,
        productId: params.productId || undefined,
        orderId: params.order.id,
        rating: Math.max(1, Math.min(5, Math.round(params.rating))),
        comment: params.comment.trim().slice(0, 1000),
        createdAtStr: nowIso,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      })
    );
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `reviews/${id}`);
  }
}

// ============================================================================
// Shop, Product, Offer & Coupon Management
// ============================================================================

export async function createShopFirestore(
  ownerUser: UserProfile,
  payload: Omit<Shop, 'id' | 'ownerUserId' | 'approvalStatus' | 'createdAt'> & {
    razorpayKeySecret?: string;
    approvalStatus?: Shop['approvalStatus'];
  }
): Promise<Shop> {
  const id = newId('shop');
  const nowIso = new Date().toISOString();
  const { razorpayKeySecret, approvalStatus, ...shopFields } = payload;

  const docData = stripUndefined({
    ...shopFields,
    id,
    ownerUserId: ownerUser.id,
    approvalStatus: approvalStatus || 'pending',
    razorpaySecretConfigured: Boolean(razorpayKeySecret && razorpayKeySecret.trim()),
    createdAtStr: nowIso,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  try {
    await setDoc(doc(db, 'shops', id), docData);
    if (razorpayKeySecret && razorpayKeySecret.trim()) {
      await setDoc(doc(db, 'shop_secrets', id), {
        shopId: id,
        ownerUserId: ownerUser.id,
        razorpayKeySecret: razorpayKeySecret.trim(),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `shops/${id}`);
  }

  return mapShopDoc({ ...docData, createdAtStr: nowIso });
}

export async function updateShopFirestore(
  shopId: string,
  ownerUserId: string,
  updates: Partial<Shop> & { razorpayKeySecret?: string; clearRazorpaySecret?: boolean }
): Promise<void> {
  const { razorpayKeySecret, clearRazorpaySecret, ...publicUpdates } = updates;
  try {
    if (clearRazorpaySecret) {
      await setDoc(
        doc(db, 'shop_secrets', shopId),
        {
          shopId,
          ownerUserId,
          razorpayKeySecret: '',
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        },
        { merge: true }
      ).catch(async () => {
        await updateDoc(doc(db, 'shop_secrets', shopId), {
          razorpayKeySecret: '',
          updatedAt: serverTimestamp(),
        });
      });
      publicUpdates.razorpaySecretConfigured = false;
    } else if (razorpayKeySecret && razorpayKeySecret.trim()) {
      const secRef = doc(db, 'shop_secrets', shopId);
      const secSnap = await getDoc(secRef);
      if (secSnap.exists()) {
        await updateDoc(secRef, {
          razorpayKeySecret: razorpayKeySecret.trim(),
          updatedAt: serverTimestamp(),
        });
      } else {
        await setDoc(secRef, {
          shopId,
          ownerUserId,
          razorpayKeySecret: razorpayKeySecret.trim(),
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
      publicUpdates.razorpaySecretConfigured = true;
    }

    await updateDoc(
      doc(db, 'shops', shopId),
      stripUndefined({
        ...publicUpdates,
        updatedAt: serverTimestamp(),
      })
    );
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `shops/${shopId}`);
  }
}

export async function deleteShopCascadeFirestore(shopId: string): Promise<void> {
  try {
    const [prodSnaps, offSnaps, couponSnaps, ordSnaps] = await Promise.all([
      getDocs(query(collection(db, 'products'), where('shopId', '==', shopId))),
      getDocs(query(collection(db, 'highlight_offers'), where('shopId', '==', shopId))),
      getDocs(query(collection(db, 'coupons'), where('shopId', '==', shopId))),
      getDocs(query(collection(db, 'orders'), where('shopId', '==', shopId))),
    ]);
    const batch = writeBatch(db);
    prodSnaps.docs.forEach((d) => batch.delete(d.ref));
    offSnaps.docs.forEach((d) => batch.delete(d.ref));
    couponSnaps.docs.forEach((d) => batch.delete(d.ref));
    ordSnaps.docs.forEach((d) => batch.delete(d.ref));
    batch.delete(doc(db, 'shop_secrets', shopId));
    batch.delete(doc(db, 'shops', shopId));
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `shops/${shopId}`);
  }
}

export async function createProductFirestore(
  payload: Omit<Product, 'id' | 'createdAt'>
): Promise<Product> {
  const id = newId('prod');
  const nowIso = new Date().toISOString();
  const docData = stripUndefined({
    ...payload,
    id,
    createdAtStr: nowIso,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  try {
    await setDoc(doc(db, 'products', id), docData);
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `products/${id}`);
  }
  return mapProductDoc({ ...docData, createdAtStr: nowIso });
}

export async function updateProductFirestore(
  productId: string,
  updates: Partial<Product>
): Promise<void> {
  try {
    await updateDoc(
      doc(db, 'products', productId),
      stripUndefined({
        ...updates,
        updatedAt: serverTimestamp(),
      })
    );
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `products/${productId}`);
  }
}

export async function deleteProductFirestore(productId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'products', productId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `products/${productId}`);
  }
}

export async function createOfferFirestore(
  payload: Omit<HighlightOffer, 'id' | 'createdAt'>
): Promise<HighlightOffer> {
  const id = newId('off');
  const nowIso = new Date().toISOString();
  const docData = stripUndefined({
    ...payload,
    id,
    createdAtStr: nowIso,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  try {
    await setDoc(doc(db, 'highlight_offers', id), docData);
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `highlight_offers/${id}`);
  }
  return mapOfferDoc({ ...docData, createdAtStr: nowIso });
}

export async function updateOfferStatusFirestore(
  offerId: string,
  status: HighlightOffer['status']
): Promise<void> {
  try {
    await updateDoc(doc(db, 'highlight_offers', offerId), {
      status,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `highlight_offers/${offerId}`);
  }
}

export async function deleteOfferFirestore(offerId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'highlight_offers', offerId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `highlight_offers/${offerId}`);
  }
}

export async function createCouponFirestore(
  payload: Omit<Coupon, 'id' | 'createdAt'>
): Promise<void> {
  const id = newId('cpn');
  try {
    await setDoc(
      doc(db, 'coupons', id),
      stripUndefined({
        ...payload,
        id,
        code: payload.code.trim().toUpperCase(),
        usedCount: Number(payload.usedCount ?? 0),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      })
    );
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `coupons/${id}`);
  }
}

export async function redeemCouponFirestore(couponId: string): Promise<void> {
  if (!couponId) return;
  const ref = doc(db, 'coupons', couponId);
  try {
    await runTransaction(db, async (tx) => {
      const snap = await tx.get(ref);
      if (!snap.exists()) {
        throw new Error('Coupon no longer exists.');
      }
      const data = snap.data();
      if (data.isActive === false) {
        throw new Error('Coupon is no longer active.');
      }
      if (data.expiresAt) {
        const exp = Date.parse(String(data.expiresAt));
        if (Number.isFinite(exp) && exp <= Date.now()) {
          throw new Error('Coupon has expired.');
        }
      }
      const currentUsed = Number(data.usedCount ?? 0);
      const maxUses = Number(data.maxUses ?? 0);
      if (maxUses > 0 && currentUsed >= maxUses) {
        throw new Error('Coupon maximum usage limit reached.');
      }
      tx.update(ref, {
        usedCount: currentUsed + 1,
        updatedAt: serverTimestamp(),
      });
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `coupons/${couponId}`);
  }
}

export async function toggleCouponFirestore(couponId: string, isActive: boolean): Promise<void> {
  try {
    await updateDoc(doc(db, 'coupons', couponId), {
      isActive,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `coupons/${couponId}`);
  }
}

export async function deleteCouponFirestore(couponId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'coupons', couponId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `coupons/${couponId}`);
  }
}

// ============================================================================
// Admin / Employee Directory, Invites, Delivery Apps & JSON Cloud Export/Restore
// ============================================================================

export async function createDeliveryAppFirestore(
  payload: Omit<DeliveryAppLink, 'id'>
): Promise<void> {
  const id = newId('app');
  try {
    await setDoc(doc(db, 'delivery_apps', id), {
      ...payload,
      id,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `delivery_apps/${id}`);
  }
}

export async function updateDeliveryAppFirestore(
  id: string,
  updates: Partial<DeliveryAppLink>
): Promise<void> {
  try {
    const ref = doc(db, 'delivery_apps', id);
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      const def = DEFAULT_DELIVERY_APPS.find((d) => d.id === id);
      if (def) {
        await setDoc(
          ref,
          stripUndefined({
            ...def,
            ...updates,
            id,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          })
        );
        return;
      }
    }
    await updateDoc(ref, stripUndefined({ ...updates, updatedAt: serverTimestamp() }));
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `delivery_apps/${id}`);
  }
}

export async function deleteDeliveryAppFirestore(id: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'delivery_apps', id));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `delivery_apps/${id}`);
  }
}

export async function createStreamPassFirestore(payload: {
  id?: string;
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
  accessCode: string;
  streamUrl: string;
  note?: string;
  isActive?: boolean;
}): Promise<StreamPass> {
  const id = payload.id?.trim() || newId('strp');
  const nowIso = new Date().toISOString();
  const passDoc = stripUndefined({
    id,
    title: payload.title.trim().slice(0, 160),
    description: payload.description.trim().slice(0, 600),
    badgeText: payload.badgeText?.trim().slice(0, 60) || undefined,
    accentColor: payload.accentColor || '#7c3aed',
    passPrice: Math.max(0, Number(payload.passPrice) || 0),
    price7Days: payload.price7Days !== undefined ? Math.max(0, Number(payload.price7Days)) : undefined,
    priceMonthly: payload.priceMonthly !== undefined ? Math.max(0, Number(payload.priceMonthly)) : undefined,
    priceYearly: payload.priceYearly !== undefined ? Math.max(0, Number(payload.priceYearly)) : undefined,
    isAllAccess: payload.isAllAccess === true,
    packType: payload.packType,
    planDuration: payload.planDuration,
    durationDays: payload.durationDays !== undefined ? Math.max(0, Number(payload.durationDays)) : undefined,
    validityNote: payload.validityNote?.trim().slice(0, 200) || undefined,
    isActive: payload.isActive !== false,
    createdAtStr: nowIso,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  const secretDoc = stripUndefined({
    passId: id,
    accessCode: payload.accessCode.trim().slice(0, 64),
    streamUrl: payload.streamUrl.trim().slice(0, 1000),
    note: payload.note?.trim().slice(0, 400) || undefined,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  try {
    const batch = writeBatch(db);
    batch.set(doc(db, 'stream_passes', id), passDoc);
    batch.set(doc(db, 'stream_pass_secrets', id), secretDoc);
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `stream_passes/${id}`);
  }

  return {
    id,
    title: passDoc.title,
    description: passDoc.description,
    badgeText: passDoc.badgeText,
    accentColor: passDoc.accentColor,
    passPrice: passDoc.passPrice,
    price7Days: passDoc.price7Days,
    priceMonthly: passDoc.priceMonthly,
    priceYearly: passDoc.priceYearly,
    isAllAccess: passDoc.isAllAccess,
    packType: passDoc.packType,
    planDuration: passDoc.planDuration,
    durationDays: passDoc.durationDays,
    validityNote: passDoc.validityNote,
    isActive: passDoc.isActive,
    createdAt: nowIso,
  };
}

export async function updateStreamPassFirestore(
  passId: string,
  updates: Partial<Omit<StreamPass, 'id' | 'createdAt'>>,
  secretUpdates?: Partial<Omit<StreamPassSecret, 'passId'>>
): Promise<void> {
  try {
    const batch = writeBatch(db);
    if (Object.keys(updates).length > 0) {
      batch.update(
        doc(db, 'stream_passes', passId),
        stripUndefined({
          ...updates,
          updatedAt: serverTimestamp(),
        })
      );
    }
    if (secretUpdates && Object.keys(secretUpdates).length > 0) {
      batch.update(
        doc(db, 'stream_pass_secrets', passId),
        stripUndefined({
          ...secretUpdates,
          updatedAt: serverTimestamp(),
        })
      );
    }
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `stream_passes/${passId}`);
  }
}

export async function deleteStreamPassFirestore(passId: string): Promise<void> {
  try {
    const batch = writeBatch(db);
    batch.delete(doc(db, 'stream_passes', passId));
    batch.delete(doc(db, 'stream_pass_secrets', passId));
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `stream_passes/${passId}`);
  }
}

export async function deleteStreamPassSubscriptionFirestore(subId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'stream_pass_subscriptions', subId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `stream_pass_subscriptions/${subId}`);
  }
}

export async function getStreamPassSecretFirestore(passId: string): Promise<StreamPassSecret | null> {
  try {
    const snap = await getDoc(doc(db, 'stream_pass_secrets', passId));
    if (!snap.exists()) return null;
    const v = snap.data();
    return {
      passId: String(v.passId),
      accessCode: String(v.accessCode || ''),
      streamUrl: String(v.streamUrl || ''),
      note: v.note ? String(v.note) : undefined,
    };
  } catch {
    return null;
  }
}

export async function purchaseStreamPassFirestore(params: {
  user: UserProfile;
  pass: StreamPass;
  amountPaid: number;
  originalAmount?: number;
  discountAmount?: number;
  couponCode?: string;
  paymentMethod: 'razorpay' | 'upi_qr' | 'free';
  paymentRef: string;
  status?: 'active' | 'pending';
  planDuration?: StreamPassPlanDuration;
  durationDays?: number;
  isAllAccess?: boolean;
  packType?: 'single' | 'all_access';
}): Promise<{ subscription: StreamPassSubscription; secret: StreamPassSecret | null }> {
  const subId = `${params.user.id}_${params.pass.id}`;
  const nowIso = new Date().toISOString();
  const subStatus: 'active' | 'pending' = params.status === 'pending' ? 'pending' : 'active';

  // Calculate expiration date
  let computedDays = params.durationDays;
  if (!computedDays && params.planDuration) {
    if (params.planDuration === '7_days') computedDays = 7;
    else if (params.planDuration === 'monthly') computedDays = 30;
    else if (params.planDuration === 'yearly') computedDays = 365;
  }
  const expiresAt =
    computedDays && computedDays > 0
      ? new Date(Date.now() + computedDays * 24 * 60 * 60 * 1000).toISOString()
      : undefined;

  const baseData = stripUndefined({
    id: subId,
    userId: params.user.id,
    userName: params.user.name || 'Customer',
    userMobile: params.user.mobile || '',
    userEmail: params.user.email || undefined,
    passId: params.pass.id,
    passTitle: params.pass.title,
    passPaid: true,
    amountPaid: Math.max(0, Number(params.amountPaid) || 0),
    originalAmount:
      params.originalAmount !== undefined ? Math.max(0, Number(params.originalAmount)) : undefined,
    discountAmount:
      params.discountAmount !== undefined ? Math.max(0, Number(params.discountAmount)) : undefined,
    couponCode: params.couponCode?.trim() || undefined,
    paymentMethod: params.paymentMethod,
    paymentRef: params.paymentRef.trim().slice(0, 200),
    status: subStatus,
    packType: params.packType || params.pass.packType,
    isAllAccess: params.isAllAccess ?? params.pass.isAllAccess,
    planDuration: params.planDuration || params.pass.planDuration,
    durationDays: computedDays,
    expiresAt,
    unlockedInApp:
      subStatus === 'active' &&
      params.pass.passPrice === 0 &&
      params.pass.price7Days === undefined &&
      params.pass.priceMonthly === undefined &&
      params.pass.priceYearly === undefined &&
      !params.pass.isAllAccess &&
      params.pass.packType !== 'all_access',
    createdAtStr: nowIso,
    updatedAt: serverTimestamp(),
  });

  const subRef = doc(db, 'stream_pass_subscriptions', subId);
  try {
    const existingSnap = await getDoc(subRef);
    if (existingSnap.exists()) {
      await updateDoc(subRef, baseData);
    } else {
      await setDoc(subRef, { ...baseData, createdAt: serverTimestamp() });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `stream_pass_subscriptions/${subId}`);
  }

  const secret = subStatus === 'active' ? await getStreamPassSecretFirestore(params.pass.id) : null;
  return {
    subscription: {
      id: subId,
      userId: params.user.id,
      userName: baseData.userName,
      userMobile: baseData.userMobile,
      userEmail: baseData.userEmail,
      passId: params.pass.id,
      passTitle: params.pass.title,
      passPaid: true,
      amountPaid: baseData.amountPaid,
      originalAmount: baseData.originalAmount,
      discountAmount: baseData.discountAmount,
      couponCode: baseData.couponCode,
      paymentMethod: params.paymentMethod,
      paymentRef: baseData.paymentRef,
      status: subStatus,
      packType: baseData.packType,
      isAllAccess: baseData.isAllAccess,
      planDuration: baseData.planDuration,
      durationDays: baseData.durationDays,
      expiresAt: baseData.expiresAt,
      unlockedInApp: baseData.unlockedInApp,
      createdAt: nowIso,
    },
    secret,
  };
}

export async function unlockSingleStreamViaVipFirestore(
  user: UserProfile,
  pass: StreamPass,
  vipSub: StreamPassSubscription
): Promise<void> {
  const subId = `${user.id}_${pass.id}`;
  const nowIso = new Date().toISOString();
  const subRef = doc(db, 'stream_pass_subscriptions', subId);

  const baseData = stripUndefined({
    id: subId,
    userId: user.id,
    userName: user.name || 'Customer',
    userMobile: user.mobile || '',
    userEmail: user.email || undefined,
    passId: pass.id,
    passTitle: pass.title,
    passPaid: true,
    amountPaid: 0,
    paymentMethod: 'free' as const,
    paymentRef: `VIP:${vipSub.passId}`,
    status: 'active' as const,
    packType: 'single' as const,
    isAllAccess: false,
    planDuration: vipSub.planDuration,
    durationDays: vipSub.durationDays,
    expiresAt: vipSub.expiresAt,
    unlockedInApp: true,
    createdAtStr: nowIso,
    updatedAt: serverTimestamp(),
  });

  try {
    const existingSnap = await getDoc(subRef);
    if (existingSnap.exists()) {
      await updateDoc(subRef, baseData);
    } else {
      await setDoc(subRef, { ...baseData, createdAt: serverTimestamp() });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `stream_pass_subscriptions/${subId}`);
  }
}

export async function markStreamPassUnlockedFirestore(userId: string, passId: string): Promise<void> {
  const subId = `${userId}_${passId}`;
  try {
    await updateDoc(doc(db, 'stream_pass_subscriptions', subId), {
      unlockedInApp: true,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `stream_pass_subscriptions/${subId}`);
  }
}

export async function adminUpdateStreamSubStatusFirestore(
  subId: string,
  status: 'active' | 'pending' | 'revoked'
): Promise<void> {
  try {
    await updateDoc(doc(db, 'stream_pass_subscriptions', subId), {
      status,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `stream_pass_subscriptions/${subId}`);
  }
}

export async function listAllUsersAdminFirestore(): Promise<UserProfile[]> {
  try {
    const snaps = await getDocs(collection(db, 'users'));
    return snaps.docs.map((d) => mapUserDoc(d.data()));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'users');
  }
}

export async function listRoleInvitesAdminFirestore(): Promise<RoleInvite[]> {
  try {
    const snaps = await getDocs(collection(db, 'role_invites'));
    return snaps.docs.map((d) => {
      const v = d.data();
      return {
        id: String(v.id),
        email: String(v.email),
        name: String(v.name),
        role: 'employee',
        pinCode: String(v.pinCode),
        areaName: String(v.areaName),
        profession: v.profession ? String(v.profession) : undefined,
        contactNumber: v.contactNumber ? String(v.contactNumber) : undefined,
        claimed: Boolean(v.claimed),
        createdAt: toIsoString(v.createdAt),
      };
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'role_invites');
  }
}

export async function inviteEmployeeByEmailFirestore(
  adminUid: string,
  input: {
    email: string;
    name: string;
    pinCode: string;
    areaName: string;
    profession: string;
    contactNumber: string;
  }
): Promise<{ immediatelyActivated: boolean }> {
  const cleanEmail = input.email.trim().toLowerCase();
  const cleanPhone = input.contactNumber.replace(/\D/g, '').slice(-10) || input.contactNumber.trim();
  const cleanPin = input.pinCode.replace(/\D/g, '').slice(0, 6) || input.pinCode.trim();
  const cleanArea = input.areaName.trim() || `PIN ${cleanPin}`;
  const cleanProf = input.profession.trim() || 'Field Officer & Customer Care';
  const cleanName = input.name.trim();

  const invId = newId('inv');
  let supId = `sup_${invId}`;
  let immediatelyActivated = false;

  try {
    // If a user with this Gmail already exists in Firestore, promote them immediately
    const existingUsersSnap = await getDocs(
      query(collection(db, 'users'), where('email', '==', cleanEmail))
    );
    const targetDoc = existingUsersSnap.docs.find((d) => d.data()?.role !== 'app_owner');

    if (targetDoc) {
      const existingData = mapUserDoc(targetDoc.data());
      supId = `sup_${existingData.id}`;
      const nextMobile =
        cleanPhone.length === 10 ? cleanPhone : existingData.mobile;

      await updateDoc(
        doc(db, 'users', existingData.id),
        stripUndefined({
          role: 'employee',
          inviteId: invId,
          name: cleanName || existingData.name,
          pinCode: cleanPin || existingData.pinCode,
          areaName: cleanArea || existingData.areaName,
          profession: cleanProf,
          contactNumber: cleanPhone || existingData.contactNumber || existingData.mobile,
          mobile: nextMobile,
          updatedAt: serverTimestamp(),
        })
      );

      if (nextMobile && nextMobile.length === 10 && cleanEmail) {
        await upsertMobileLookup(existingData.id, cleanEmail, nextMobile);
      }
      immediatelyActivated = true;
    }

    await setDoc(
      doc(db, 'role_invites', invId),
      stripUndefined({
        id: invId,
        email: cleanEmail,
        name: cleanName,
        role: 'employee',
        pinCode: cleanPin,
        areaName: cleanArea,
        profession: cleanProf,
        contactNumber: cleanPhone,
        claimed: immediatelyActivated,
        createdByUid: adminUid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      })
    );

    const supPayload = stripUndefined({
      id: supId,
      userId: targetDoc ? targetDoc.id : undefined,
      name: cleanName,
      pinCode: cleanPin,
      areaName: cleanArea,
      profession: cleanProf,
      contactNumber: cleanPhone,
      isActive: true,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    await setDoc(doc(db, 'support_directory', supId), supPayload);

    return { immediatelyActivated };
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, 'role_invites');
  }
}

export async function updateUserRoleOrPinAdminFirestore(
  user: UserProfile,
  updates: {
    role?: UserRole;
    pinCode?: string;
    areaName?: string;
    profession?: string;
    contactNumber?: string;
    mobile?: string;
  }
): Promise<void> {
  try {
    const sanitizedUpdates = {
      ...updates,
      ...(updates.mobile !== undefined
        ? { mobile: updates.mobile.replace(/\D/g, '').slice(-10) }
        : {}),
    };
    await updateDoc(
      doc(db, 'users', user.id),
      stripUndefined({
        ...sanitizedUpdates,
        updatedAt: serverTimestamp(),
      })
    );

    const nextMobile = sanitizedUpdates.mobile || user.mobile;
    if (nextMobile && nextMobile.length === 10 && user.email) {
      void upsertMobileLookup(user.id, user.email, nextMobile);
    }

    // Sync support_directory entry if employee
    const nextRole = updates.role || user.role;
    const supRef = doc(db, 'support_directory', `sup_${user.id}`);
    if (nextRole === 'employee') {
      const snap = await getDoc(supRef);
      const data = {
        id: `sup_${user.id}`,
        userId: user.id,
        name: user.name,
        pinCode: updates.pinCode ?? user.pinCode,
        areaName: updates.areaName ?? user.areaName,
        profession: updates.profession ?? user.profession ?? 'Field Officer & Customer Care',
        contactNumber: updates.contactNumber ?? nextMobile ?? user.contactNumber ?? user.mobile,
        isActive: true,
        updatedAt: serverTimestamp(),
      };
      if (snap.exists()) await updateDoc(supRef, data);
      else await setDoc(supRef, { ...data, createdAt: serverTimestamp() });
    } else if (updates.role && updates.role !== 'employee') {
      await deleteDoc(supRef).catch(() => {});
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `users/${user.id}`);
  }
}

export async function deleteSupportOfficerFirestore(id: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'support_directory', id));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `support_directory/${id}`);
  }
}

export async function deleteRoleInviteAdminFirestore(invite: RoleInvite): Promise<void> {
  try {
    await deleteDoc(doc(db, 'role_invites', invite.id));
    await deleteDoc(doc(db, 'support_directory', `sup_${invite.id}`)).catch(() => {});
    const supSnaps = await getDocs(
      query(collection(db, 'support_directory'), where('pinCode', '==', invite.pinCode))
    );
    for (const d of supSnaps.docs) {
      const data = d.data();
      if (
        String(data.name || '').trim() === invite.name.trim() &&
        String(data.contactNumber || '').trim() === String(invite.contactNumber || '').trim()
      ) {
        await deleteDoc(d.ref).catch(() => {});
      }
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `role_invites/${invite.id}`);
  }
}

export async function deleteEmployeeOrUserAdminFirestore(targetUser: UserProfile): Promise<void> {
  if (targetUser.role === 'app_owner' || isAdminEmail(targetUser.email)) {
    throw new Error('Cannot delete App Owner account.');
  }
  try {
    await deleteDoc(doc(db, 'users', targetUser.id));
    await deleteDoc(doc(db, 'support_directory', `sup_${targetUser.id}`)).catch(() => {});

    if (targetUser.inviteId) {
      await deleteDoc(doc(db, 'role_invites', targetUser.inviteId)).catch(() => {});
      await deleteDoc(doc(db, 'support_directory', `sup_${targetUser.inviteId}`)).catch(() => {});
    }

    const cleanEmail = (targetUser.email || '').trim().toLowerCase();
    if (cleanEmail) {
      const invSnaps = await getDocs(
        query(collection(db, 'role_invites'), where('email', '==', cleanEmail))
      );
      for (const invDoc of invSnaps.docs) {
        await deleteDoc(invDoc.ref).catch(() => {});
        await deleteDoc(doc(db, 'support_directory', `sup_${invDoc.id}`)).catch(() => {});
      }
    }

    const supByUserSnaps = await getDocs(
      query(collection(db, 'support_directory'), where('userId', '==', targetUser.id))
    );
    for (const supDoc of supByUserSnaps.docs) {
      await deleteDoc(supDoc.ref).catch(() => {});
    }

    const cleanMobile = (targetUser.mobile || '').replace(/\D/g, '').slice(-10);
    if (cleanMobile.length === 10) {
      await deleteDoc(doc(db, 'mobile_lookup', cleanMobile)).catch(() => {});
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `users/${targetUser.id}`);
  }
}

export async function exportFullCloudBackupJson(): Promise<Record<string, any>> {
  const [cfgSnap, shopsSnap, prodSnap, offSnap, ordSnap, appsSnap, cpnSnap, supSnap] =
    await Promise.all([
      getDoc(doc(db, 'app_config', 'primary')),
      getDocs(collection(db, 'shops')),
      getDocs(collection(db, 'products')),
      getDocs(collection(db, 'highlight_offers')),
      getDocs(collection(db, 'orders')),
      getDocs(collection(db, 'delivery_apps')),
      getDocs(collection(db, 'coupons')),
      getDocs(collection(db, 'support_directory')),
    ]);
  return {
    exportedAt: new Date().toISOString(),
    version: DEFAULT_APP_CONFIG.appVersion,
    appConfig: cfgSnap.exists() ? cfgSnap.data() : DEFAULT_APP_CONFIG,
    shops: shopsSnap.docs.map((d) => d.data()),
    products: prodSnap.docs.map((d) => d.data()),
    offers: offSnap.docs.map((d) => d.data()),
    orders: ordSnap.docs.map((d) => d.data()),
    deliveryApps: appsSnap.docs.map((d) => d.data()),
    coupons: cpnSnap.docs.map((d) => d.data()),
    supportDirectory: supSnap.docs.map((d) => d.data()),
  };
}

export async function restoreCloudBackupJson(
  adminUid: string,
  backup: Record<string, any>
): Promise<{ counts: Record<string, number> }> {
  const counts: Record<string, number> = { shops: 0, products: 0, offers: 0, deliveryApps: 0, coupons: 0 };
  try {
    if (backup.appConfig && typeof backup.appConfig === 'object') {
      await saveAppConfig(adminUid, backup.appConfig);
    }
    const writeCollection = async (colName: string, items: any[], countKey: string) => {
      if (!Array.isArray(items)) return;
      for (const item of items) {
        if (!item?.id) continue;
        const clean = { ...item };
        delete clean.createdAt;
        delete clean.updatedAt;
        const ref = doc(db, colName, String(item.id));
        const existing = await getDoc(ref);
        if (existing.exists()) {
          await updateDoc(ref, { ...clean, updatedAt: serverTimestamp() });
        } else {
          await setDoc(ref, { ...clean, createdAt: serverTimestamp(), updatedAt: serverTimestamp() });
        }
        counts[countKey] = (counts[countKey] || 0) + 1;
      }
    };
    await writeCollection('shops', backup.shops, 'shops');
    await writeCollection('products', backup.products, 'products');
    await writeCollection('highlight_offers', backup.offers, 'offers');
    await writeCollection('delivery_apps', backup.deliveryApps, 'deliveryApps');
    await writeCollection('coupons', backup.coupons, 'coupons');
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, 'backup_restore');
  }
  return { counts };
}

// Utility for joining products with parent shop info & real buyer ratings
export function buildProductsWithShop(
  products: Product[],
  shops: Shop[],
  reviews: Review[]
): ProductWithShop[] {
  const shopMap = new Map(shops.map((s) => [s.id, s]));
  const ratingByProduct = new Map<string, { sum: number; count: number }>();
  const ratingByShop = new Map<string, { sum: number; count: number }>();

  for (const r of reviews) {
    if (r.productId) {
      const pEntry = ratingByProduct.get(r.productId) || { sum: 0, count: 0 };
      pEntry.sum += r.rating;
      pEntry.count += 1;
      ratingByProduct.set(r.productId, pEntry);
    }
    const sEntry = ratingByShop.get(r.shopId) || { sum: 0, count: 0 };
    sEntry.sum += r.rating;
    sEntry.count += 1;
    ratingByShop.set(r.shopId, sEntry);
  }

  return products
    .filter((p) => {
      const sh = shopMap.get(p.shopId);
      return sh && sh.approvalStatus === 'approved';
    })
    .map((p) => {
      const sh = shopMap.get(p.shopId)!;
      const pStat = ratingByProduct.get(p.id) || ratingByShop.get(sh.id);
      return {
        ...p,
        shopName: sh.name,
        shopNameI18n: sh.nameI18n,
        shopCategory: sh.category,
        shopIsOpen: sh.isOpen,
        shopHasHomeDelivery: sh.hasHomeDelivery,
        shopDeliveryCharge: sh.deliveryCharge,
        shopPinCode: sh.pinCode,
        shopAreaName: sh.areaName,
        avgRating: pStat ? Number((pStat.sum / pStat.count).toFixed(1)) : undefined,
        reviewCount: pStat ? pStat.count : 0,
      };
    });
}

// ============================================================================
// Payment Notifications & Receipts
// ============================================================================

export function mapPaymentNotificationDoc(data: any): PaymentNotification {
  return {
    id: String(data.id || ''),
    recipientUid: String(data.recipientUid || ''),
    recipientEmail: String(data.recipientEmail || ''),
    recipientName: String(data.recipientName || ''),
    category: (data.category as PaymentNotification['category']) || 'customer_order',
    itemTitle: String(data.itemTitle || ''),
    originalAmount: Number(data.originalAmount ?? 0),
    discountAmount: Number(data.discountAmount ?? 0),
    couponCode: data.couponCode ? String(data.couponCode) : undefined,
    amountPaid: Number(data.amountPaid ?? 0),
    paymentMethod: String(data.paymentMethod || ''),
    paymentRef: String(data.paymentRef || ''),
    paymentStatus: (data.paymentStatus as PaymentNotification['paymentStatus']) || 'paid',
    approvalPendingFrom: (data.approvalPendingFrom as PaymentNotification['approvalPendingFrom']) || 'none',
    durationDays: data.durationDays !== undefined ? Number(data.durationDays) : undefined,
    planDuration: data.planDuration ? String(data.planDuration) : undefined,
    expiresAt: data.expiresAt ? String(data.expiresAt) : undefined,
    accessCode: data.accessCode ? String(data.accessCode) : undefined,
    emailSent: Boolean(data.emailSent),
    emailProvider: data.emailProvider ? String(data.emailProvider) : undefined,
    statusMessage: data.statusMessage ? String(data.statusMessage) : undefined,
    read: Boolean(data.read),
    createdAt: data.createdAtStr ? String(data.createdAtStr) : toIsoString(data.createdAt),
  };
}

export async function createPaymentNotificationFirestore(
  payload: Omit<PaymentNotification, 'id' | 'createdAt' | 'read'>
): Promise<PaymentNotification> {
  const id = newId('pnot');
  const nowIso = new Date().toISOString();
  const docData = stripUndefined({
    ...payload,
    id,
    read: false,
    createdAtStr: nowIso,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  try {
    await setDoc(doc(db, 'payment_notifications', id), docData);
  } catch (err) {
    console.warn('Could not persist payment_notifications doc:', err);
  }
  return mapPaymentNotificationDoc({ ...docData, createdAtStr: nowIso });
}

export function subscribeUserPaymentNotifications(
  uid: string,
  onChange: (items: PaymentNotification[]) => void
): Unsubscribe {
  const q = query(collection(db, 'payment_notifications'), where('recipientUid', '==', uid));
  return onSnapshot(
    q,
    (snap) => {
      const list = snap.docs
        .map((d) => mapPaymentNotificationDoc(d.data()))
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
      onChange(list);
    },
    () => {}
  );
}

export async function markPaymentNotificationReadFirestore(notifId: string): Promise<void> {
  try {
    await updateDoc(doc(db, 'payment_notifications', notifId), {
      read: true,
      updatedAt: serverTimestamp(),
    });
  } catch {
    // ignore non-fatal read receipt error
  }
}

// =========================================================================
// Payment Screenshot / Receipt OCR Auto-Extraction
// =========================================================================
export async function extractPaymentDetailsFromImage(
  input: File | string
): Promise<{
  utr: string;
  amount: number;
  paymentApp: string;
  date: string;
  time: string;
  status: string;
  payee: string;
  payer: string;
  orderId: string;
  rawTextSummary: string;
}> {
  let base64 = '';
  let mimeType = 'image/jpeg';

  if (typeof input === 'string') {
    base64 = input;
    const match = input.match(/^data:([^;]+);base64,/);
    if (match) mimeType = match[1];
  } else {
    try {
      if (input.size <= 900 * 1024 && /^image\/(png|jpeg|jpg|webp)$/i.test(input.type)) {
        mimeType = input.type.toLowerCase() === 'image/jpg' ? 'image/jpeg' : input.type;
        base64 = await new Promise<string>((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => resolve(String(reader.result || ''));
          reader.onerror = reject;
          reader.readAsDataURL(input);
        });
      } else {
        const compressed = await compressMediaForCloud(input, {
          maxDim: 1600,
          maxChars: 1200000,
          preserveCrisp: true,
        });
        base64 = compressed.dataUrl;
        const match = base64.match(/^data:([^;]+);base64,/);
        mimeType = match ? match[1] : 'image/jpeg';
      }
    } catch {
      mimeType = input.type || 'image/jpeg';
      base64 = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result || ''));
        reader.onerror = reject;
        reader.readAsDataURL(input);
      });
    }
  }

  const res = await fetch('/api/extract-payment-proof', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ imageBase64: base64, mimeType }),
  });

  const json = await res.json().catch(() => null);
  if (!res.ok || !json?.ok || !json?.data) {
    throw new Error(json?.error || `OCR failed with HTTP ${res.status}`);
  }

  return {
    utr: String(json.data.utr || '').trim(),
    amount: Number(json.data.amount) || 0,
    paymentApp: String(json.data.paymentApp || '').trim(),
    date: String(json.data.date || '').trim(),
    time: String(json.data.time || '').trim(),
    status: String(json.data.status || '').trim(),
    payee: String(json.data.payee || '').trim(),
    payer: String(json.data.payer || '').trim(),
    orderId: String(json.data.orderId || '').trim(),
    rawTextSummary: String(json.data.rawTextSummary || '').trim(),
  };
}

// =========================================================================
// App Owner & Shop Owner Support Tickets & Issue System
// =========================================================================
export async function submitAppIssue(payload: {
  userId: string;
  userName: string;
  userEmail: string;
  userMobile?: string;
  userPin?: string;
  userArea?: string;
  userAddress?: string;
  userRole: UserRole;
  targetRole?: 'app_owner' | 'shop_owner';
  shopId?: string;
  shopName?: string;
  category: IssueCategory;
  subject: string;
  description: string;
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
}): Promise<AppIssueTicket> {
  const generatedId = newId('iss');
  const nowIso = new Date().toISOString();
  const normalizedUtr = (payload.extractedUtr || payload.utr || '').trim();
  const normalizedPayload = stripUndefined({
    ...payload,
    targetRole: payload.targetRole || (payload.shopId ? 'shop_owner' : 'app_owner'),
    extractedUtr: normalizedUtr,
    utr: normalizedUtr,
  });

  let finalId = generatedId;
  let finalCreatedAt = nowIso;

  // 1. Try server SQLite endpoint
  try {
    const authHeaders: Record<string, string> = { 'Content-Type': 'application/json' };
    if (auth.currentUser) {
      try {
        const token = await auth.currentUser.getIdToken();
        authHeaders.Authorization = `Bearer ${token}`;
      } catch {
        // ignore
      }
    }
    const res = await fetch('/api/issues/create', {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify(normalizedPayload),
    });
    if (res.ok) {
      const data = await res.json();
      if (data.ok && data.id) {
        finalId = data.id;
        finalCreatedAt = data.createdAt || nowIso;
      }
    }
  } catch (err) {
    console.warn('Server issue creation fallback to Firestore/local:', err);
  }

  // 2. Always mirror to Firestore app_issues for cross-session persistence
  const docData = stripUndefined({
    ...normalizedPayload,
    id: finalId,
    status: 'pending' as IssueStatus,
    createdAt: finalCreatedAt,
    updatedAt: finalCreatedAt,
  });

  try {
    await setDoc(doc(db, 'app_issues', finalId), {
      ...docData,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    console.warn('Firestore app_issues mirror failed:', err);
  }

  const ticket = docData as AppIssueTicket;
  saveLocalIssue(ticket);
  return ticket;
}

function saveLocalIssue(ticket: AppIssueTicket) {
  try {
    const raw = localStorage.getItem('mycarts_app_issues');
    const list: AppIssueTicket[] = raw ? JSON.parse(raw) : [];
    const filtered = list.filter((x) => x.id !== ticket.id);
    filtered.unshift(ticket);
    localStorage.setItem('mycarts_app_issues', JSON.stringify(filtered.slice(0, 100)));
  } catch {
    // ignore local storage errors
  }
}

function removeLocalIssue(id: string) {
  try {
    const raw = localStorage.getItem('mycarts_app_issues');
    if (!raw) return;
    const list: AppIssueTicket[] = JSON.parse(raw);
    localStorage.setItem('mycarts_app_issues', JSON.stringify(list.filter((x) => x.id !== id)));
  } catch {
    // ignore
  }
}

function mapFirestoreIssueDoc(d: any): AppIssueTicket {
  const data = d.data ? d.data() : d;
  const createdIso = data.createdAt?.toDate ? data.createdAt.toDate().toISOString() : String(data.createdAt || '');
  const updatedIso = data.updatedAt?.toDate ? data.updatedAt.toDate().toISOString() : String(data.updatedAt || '');
  const utrVal = String(data.extractedUtr || data.utr || '').trim();
  return {
    ...(data as AppIssueTicket),
    id: d.id || data.id,
    extractedUtr: utrVal,
    utr: utrVal,
    payerName: data.payerName ? String(data.payerName) : undefined,
    receiptStatus: data.receiptStatus ? String(data.receiptStatus) : undefined,
    userPin: data.userPin ? String(data.userPin) : undefined,
    userArea: data.userArea ? String(data.userArea) : undefined,
    userAddress: data.userAddress ? String(data.userAddress) : undefined,
    rawTextSummary: data.rawTextSummary ? String(data.rawTextSummary) : undefined,
    createdAt: createdIso,
    updatedAt: updatedIso,
  };
}

export async function fetchAppIssues(params?: {
  email?: string;
  userId?: string;
  shopId?: string;
  isAdmin?: boolean;
}): Promise<AppIssueTicket[]> {
  // 1. Try server endpoint first
  try {
    const queryParts = [];
    if (params?.email) queryParts.push(`email=${encodeURIComponent(params.email)}`);
    if (params?.userId) queryParts.push(`userId=${encodeURIComponent(params.userId)}`);
    if (params?.shopId) queryParts.push(`shopId=${encodeURIComponent(params.shopId)}`);
    const qStr = queryParts.length ? `?${queryParts.join('&')}` : '';

    const authHeaders: Record<string, string> = {};
    if (auth.currentUser) {
      try {
        const token = await auth.currentUser.getIdToken();
        authHeaders.Authorization = `Bearer ${token}`;
      } catch {
        // ignore
      }
    }

    const res = await fetch(`/api/issues${qStr}`, { headers: authHeaders });
    if (res.ok) {
      const json = await res.json();
      if (json.ok && Array.isArray(json.issues)) {
        return json.issues.map((item: AppIssueTicket) => {
          const utrVal = String(item.extractedUtr || item.utr || '').trim();
          return { ...item, extractedUtr: utrVal, utr: utrVal };
        });
      }
    }
  } catch (e) {
    console.warn('Server fetch issues fallback to Firestore:', e);
  }

  // 2. Fallback to Firestore
  try {
    let q;
    if (params?.isAdmin) {
      q = query(collection(db, 'app_issues'));
    } else if (params?.shopId) {
      q = query(collection(db, 'app_issues'), where('shopId', '==', params.shopId));
    } else if (params?.userId) {
      q = query(collection(db, 'app_issues'), where('userId', '==', params.userId));
    } else if (params?.email) {
      q = query(collection(db, 'app_issues'), where('userEmail', '==', params.email));
    } else {
      q = query(collection(db, 'app_issues'));
    }

    const snap = await getDocs(q);
    const list = snap.docs.map(mapFirestoreIssueDoc);
    list.sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
    if (list.length > 0) return list;
  } catch (e) {
    console.warn('Firestore fetch issues failed, loading local:', e);
  }

  // 3. Fallback to local storage
  try {
    const raw = localStorage.getItem('mycarts_app_issues');
    if (raw) {
      const list: AppIssueTicket[] = JSON.parse(raw);
      if (params?.shopId) {
        return list.filter((x) => x.shopId === params.shopId);
      }
      if (params?.email) {
        return list.filter((x) => x.userEmail === params.email);
      }
      if (params?.userId) {
        return list.filter((x) => x.userId === params.userId);
      }
      return list;
    }
  } catch {
    // ignore
  }

  return [];
}

export async function updateAppIssueStatus(
  id: string,
  status: IssueStatus,
  resolutionNote?: string,
  sendEmail: boolean = true
): Promise<{ emailSent: boolean; emailProvider?: string; reason?: string }> {
  const nowIso = new Date().toISOString();
  let emailResult: { emailSent: boolean; emailProvider?: string; reason?: string } = {
    emailSent: false,
    reason: 'no_server_response',
  };

  // 1. Try server endpoint
  try {
    const authHeaders: Record<string, string> = { 'Content-Type': 'application/json' };
    if (auth.currentUser) {
      try {
        const token = await auth.currentUser.getIdToken();
        authHeaders.Authorization = `Bearer ${token}`;
      } catch {
        // ignore
      }
    }

    const res = await fetch('/api/issues/update-status', {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({ id, status, resolutionNote, sendEmail }),
    });
    if (res.ok) {
      const data = await res.json();
      if (data.ok) {
        emailResult = {
          emailSent: Boolean(data.emailSent),
          emailProvider: data.emailProvider,
          reason: data.reason,
        };
      }
    }
  } catch (e) {
    console.warn('Server update issue fallback to Firestore:', e);
  }

  // 2. Sync Firestore mirror
  try {
    await updateDoc(doc(db, 'app_issues', id), {
      status,
      resolutionNote: resolutionNote || '',
      resolvedAt: nowIso,
      updatedAt: serverTimestamp(),
      adminReplyEmailSent: emailResult.emailSent,
    });
  } catch {
    // ignore if ticket only exists in SQLite or permissions differ
  }

  return emailResult;
}

export async function deleteAppIssue(id: string): Promise<void> {
  const authHeaders: Record<string, string> = { 'Content-Type': 'application/json' };
  if (auth.currentUser) {
    try {
      const token = await auth.currentUser.getIdToken();
      authHeaders.Authorization = `Bearer ${token}`;
    } catch {
      // ignore
    }
  }

  let serverDeleted = false;
  try {
    const res = await fetch('/api/issues/delete', {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({ id }),
    });
    if (res.ok) {
      const data = await res.json();
      if (data.ok) serverDeleted = true;
    }
  } catch (err) {
    console.warn('Server issue delete fallback to Firestore:', err);
  }

  try {
    await deleteDoc(doc(db, 'app_issues', id));
  } catch (err) {
    if (!serverDeleted) {
      console.warn('Firestore issue delete failed:', err);
      throw err;
    }
  }

  removeLocalIssue(id);
}


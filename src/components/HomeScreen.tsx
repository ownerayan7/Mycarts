import React, { useEffect, useMemo, useRef, useState } from 'react';
import { resolveAddressFromCoords } from '../utils/gpsLocation';
import { recordSearchedPinFirestore } from '../services/firestoreDb';
import { pickLocalized, t, tr } from '../i18n';
import { formatWindowLabel } from './PolicyGuideContent';
import { StreamPassModal } from './StreamPassModal';
import type {
  AppConfig,
  CartItem,
  Coupon,
  DeliveryAppLink,
  HighlightOffer,
  HubCategory,
  Language,
  ProductWithShop,
  Shop,
  ShopCategory,
  StreamPass,
  StreamPassSubscription,
  UserProfile,
} from '../types';
import {
  Search,
  MapPin,
  ExternalLink,
  ShoppingBag,
  Pill,
  Utensils,
  Car,
  Ticket,
  Tv,
  Stethoscope,
  GraduationCap,
  Cpu,
  Store,
  ChevronLeft,
  ChevronRight,
  Heart,
  Trophy,
  Volume2,
  VolumeX,
  Crosshair,
  CheckCircle2,
  AlertCircle,
  Star,
  ArrowUpDown,
  Lock,
  Unlock,
  Play,
  KeyRound,
} from 'lucide-react';

interface HomeScreenProps {
  language: Language;
  medicineEnabled?: boolean;
  activePin: string;
  activeArea: string;
  availablePins: Array<{ pinCode: string; areaName: string }>;
  matchingPinsForQuery?: Array<{ pinCode: string; areaName: string }>;
  onChangePin: (pinCode: string, areaName: string) => void;
  searchQuery: string;
  onSearchChange: (q: string) => void;
  selectedCategory: string;
  onSelectCategory: (cat: string) => void;
  offers: HighlightOffer[];
  shops: Shop[];
  products: ProductWithShop[];
  deliveryApps: DeliveryAppLink[];
  streamPasses?: StreamPass[];
  streamSubs?: StreamPassSubscription[];
  config?: AppConfig;
  user?: UserProfile;
  coupons?: Coupon[];
  onOpenActivePlan?: () => void;
  cartItems?: CartItem[];
  loading: boolean;
  onOpenShop: (shopId: string, highlightProductId?: string) => void;
  onOpenProduct?: (prod: ProductWithShop) => void;
  onAddToCart: (productId: string) => void;
  onToggleSave: (itemType: 'product' | 'shop', itemId: string) => void;
  savedIds: Set<string>;
}

const FALLBACK_PRODUCT_IMG = '/src/assets/images/hero_hyperlocal_market_1795267060989.jpg';

const CATEGORY_ITEMS: Array<{ id: string; key: any; icon: React.ComponentType<any>; medical?: boolean }> = [
  { id: 'all', key: 'allLocal', icon: Store },
  { id: 'grocery', key: 'grocery', icon: ShoppingBag },
  { id: 'pharmacy', key: 'pharmacy', icon: Pill, medical: true },
  { id: 'clinic', key: 'clinic', icon: Stethoscope, medical: true },
  { id: 'food', key: 'food', icon: Utensils },
  { id: 'coaching', key: 'coaching', icon: GraduationCap },
  { id: 'electronics', key: 'electronics', icon: Cpu },
  { id: 'sports', key: 'sports', icon: Trophy },
];

type SortMode = 'featured' | 'price_asc' | 'price_desc' | 'top_rated';

export const HomeScreen: React.FC<HomeScreenProps> = ({
  language,
  medicineEnabled = true,
  activePin,
  activeArea,
  availablePins,
  matchingPinsForQuery = [],
  onChangePin,
  searchQuery,
  onSearchChange,
  selectedCategory,
  onSelectCategory,
  offers,
  shops,
  products,
  deliveryApps,
  streamPasses = [],
  streamSubs = [],
  config,
  user,
  coupons = [],
  onOpenActivePlan,
  cartItems = [],
  loading,
  onOpenShop,
  onOpenProduct,
  onAddToCart,
  onToggleSave,
  savedIds,
}) => {
  const [pinModalOpen, setPinModalOpen] = useState(false);
  const [customPinInput, setCustomPinInput] = useState(activePin);
  const [gpsLoading, setGpsLoading] = useState(false);
  const [gpsMessage, setGpsMessage] = useState<string | null>(null);
  const [gpsStatusType, setGpsStatusType] = useState<'info' | 'success' | 'error'>('info');
  const [hubTab, setHubTab] = useState<HubCategory>('delivery');
  const [fallbackHubOverride, setFallbackHubOverride] = useState<HubCategory | null>(null);
  const [activeOfferIndex, setActiveOfferIndex] = useState(0);
  const [carouselPaused, setCarouselPaused] = useState(false);
  const [videoUnmuted, setVideoUnmuted] = useState(false);
  const [sortMode, setSortMode] = useState<SortMode>('featured');
  const [inStockOnly, setInStockOnly] = useState(false);
  const [selectedStreamPassId, setSelectedStreamPassId] = useState<string | null>(null);
  const touchStartX = useRef<number | null>(null);

  const activeStreamPasses = useMemo(
    () => streamPasses.filter((sp) => sp.isActive),
    [streamPasses]
  );
  const streamSubMap = useMemo(
    () => new Map(streamSubs.map((s) => [s.passId, s])),
    [streamSubs]
  );
  const selectedStreamPass = useMemo(
    () => (selectedStreamPassId ? activeStreamPasses.find((sp) => sp.id === selectedStreamPassId) || null : null),
    [selectedStreamPassId, activeStreamPasses]
  );

  useEffect(() => {
    if (!medicineEnabled) {
      if (hubTab === 'medicine') setHubTab('delivery');
      if (fallbackHubOverride === 'medicine') setFallbackHubOverride(null);
    }
  }, [medicineEnabled, hubTab, fallbackHubOverride]);

  useEffect(() => {
    setFallbackHubOverride(null);
  }, [searchQuery, selectedCategory]);

  useEffect(() => {
    setActiveOfferIndex(0);
  }, [activePin, offers.length]);

  const safeOfferIndex = offers.length > 0 ? activeOfferIndex % offers.length : 0;
  const activeOffer = offers[safeOfferIndex];

  useEffect(() => {
    if (offers.length <= 1 || carouselPaused || searchQuery) return;
    const delayMs = activeOffer?.mediaType === 'video' ? 7500 : 3800;
    const timer = window.setTimeout(() => {
      setActiveOfferIndex((prev) => (prev + 1) % offers.length);
    }, delayMs);
    return () => window.clearTimeout(timer);
  }, [offers.length, safeOfferIndex, carouselPaused, searchQuery, activeOffer?.mediaType]);

  const cartQtyMap = useMemo(() => {
    const m = new Map<string, number>();
    for (const c of cartItems) {
      m.set(c.productId, (m.get(c.productId) || 0) + c.quantity);
    }
    return m;
  }, [cartItems]);

  const sortedProducts = useMemo(() => {
    let list = inStockOnly ? products.filter((p) => p.inStock) : [...products];
    if (sortMode === 'price_asc') {
      list.sort((a, b) => a.price - b.price);
    } else if (sortMode === 'price_desc') {
      list.sort((a, b) => b.price - a.price);
    } else if (sortMode === 'top_rated') {
      list.sort((a, b) => (b.avgRating || 0) - (a.avgRating || 0) || (b.reviewCount || 0) - (a.reviewCount || 0));
    }
    return list;
  }, [products, sortMode, inStockOnly]);

  const handleApplyPin = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = customPinInput.replace(/\D/g, '').slice(0, 6);
    if (cleaned.length === 6) {
      const matched = availablePins.find((p) => p.pinCode === cleaned);
      const chosenArea = matched?.areaName || `PIN ${cleaned}`;
      onChangePin(cleaned, chosenArea);
      setPinModalOpen(false);
      await recordSearchedPinFirestore(cleaned, chosenArea);
    }
  };

  const handleGpsDetect = () => {
    if (gpsLoading) return;
    if (!navigator.geolocation) {
      setGpsStatusType('error');
      setGpsMessage(
        tr(
          language,
          'আপনার ব্রাউজারে GPS কাজ করছে না।',
          'GPS geolocation is not supported on this device/browser.',
          'आपके ब्राउज़र या डिवाइस पर GPS सपोर्ट नहीं करता।'
        )
      );
      return;
    }
    setGpsLoading(true);
    setGpsStatusType('info');
    setGpsMessage(
      tr(
        language,
        'GPS লোকেশন খোঁজা হচ্ছে... অনুগ্রহ করে ব্রাউজারে লোকেশন পারমিশন দিন...',
        'Detecting GPS location... Please allow browser location permission...',
        'GPS लोकेशन खोजी जा रही है... कृपया ब्राउज़र में लोकेशन अनुमति दें...'
      )
    );

    const resolvePosition = async (pos: GeolocationPosition) => {
      try {
        const lat = pos.coords.latitude;
        const lng = pos.coords.longitude;
        const res = await resolveAddressFromCoords(lat, lng, { record: false });

        if (res.pinCode && res.pinCode.length === 6) {
          const detectedArea = res.areaName || `PIN ${res.pinCode}`;
          onChangePin(res.pinCode, detectedArea);
          setCustomPinInput(res.pinCode);
          void recordSearchedPinFirestore(res.pinCode, detectedArea);
          setGpsStatusType('success');
          setGpsMessage(
            tr(
              language,
              `GPS সফল! আপনার এলাকার PIN কোড ${res.pinCode} (${detectedArea}) সেট করা হয়েছে।`,
              `GPS Success! PIN ${res.pinCode} (${detectedArea}) set as your active area.`,
              `GPS सफल! आपका एरिया PIN कोड ${res.pinCode} (${detectedArea}) सेट हो गया है।`
            )
          );
          setTimeout(() => {
            setGpsMessage(null);
            setPinModalOpen(false);
          }, 2500);
        } else {
          setGpsStatusType('error');
          setGpsMessage(
            tr(
              language,
              'GPS থেকে ৬ সংখ্যার PIN কোড পাওয়া যায়নি। এলাকা/PIN বদলান থেকে আপনার PIN কোড লিখুন।',
              'Could not resolve exact 6-digit PIN code. Please type your PIN code in Change Area/PIN.',
              'GPS से सटीक 6-अंकों का PIN कोड नहीं मिला। कृपया ऊपर जाकर PIN कोड लिखें।'
            )
          );
        }
      } catch {
        setGpsStatusType('error');
        setGpsMessage(
          tr(
            language,
            'GPS থেকে ঠিকানা নির্ধারণ করা যায়নি। অনুগ্রহ করে এলাকা/PIN বদলান থেকে PIN কোড লিখুন।',
            'Failed to reverse geocode GPS location. Please enter PIN code manually.',
            'GPS से पता नहीं मिल सका। कृपया PIN कोड मैनुअल दर्ज करें।'
          )
        );
      } finally {
        setGpsLoading(false);
      }
    };

    const handleGpsError = (err?: GeolocationPositionError) => {
      setGpsLoading(false);
      setGpsStatusType('error');
      setGpsMessage(
        err?.code === 1
          ? tr(
              language,
              'GPS পারমিশন ব্লক করা হয়েছে। ব্রাউজারের লোকেশন পারমিশন Allow করে আবার চেষ্টা করুন।',
              'GPS permission denied. Please allow location access in your browser and try again.',
              'GPS अनुमति अस्वीकृत हुई। कृपया ब्राउज़र में लोकेशन अनुमति दें और पुनः प्रयास करें।'
            )
          : tr(
              language,
              'GPS লোকেশন পাওয়া যায়নি। অনুগ্রহ করে লোকেশন অন করুন অথবা PIN কোড লিখুন।',
              'Could not fetch GPS location. Please turn on device location or enter PIN code manually.',
              'GPS लोकेशन नहीं मिल सकी। कृपया डिवाइस लोकेशन ऑन करें या नीचे PIN कोड लिखें।'
            )
      );
    };

    navigator.geolocation.getCurrentPosition(
      resolvePosition,
      (err) => {
        if (err && err.code !== 1) {
          navigator.geolocation.getCurrentPosition(
            resolvePosition,
            handleGpsError,
            { enableHighAccuracy: false, timeout: 12000, maximumAge: 300000 }
          );
          return;
        }
        handleGpsError(err);
      },
      { enableHighAccuracy: true, timeout: 8000, maximumAge: 60000 }
    );
  };

  const getHubLabel = (cat: HubCategory): string => {
    if (cat === 'food') return t(language, 'foodHub');
    if (cat === 'ride') return t(language, 'rideHub');
    if (cat === 'booking') return t(language, 'bookingHub');
    if (cat === 'streaming') return t(language, 'streamingHub');
    if (cat === 'medicine') return t(language, 'medicineHub');
    return t(language, 'deliveryHub');
  };

  const orderedHubCategories: HubCategory[] = medicineEnabled
    ? ['delivery', 'food', 'ride', 'booking', 'streaming', 'medicine']
    : ['delivery', 'food', 'ride', 'booking', 'streaming'];

  const inferDeliveryCategory = (qText: string, cat: string): HubCategory => {
    const q = qText.toLowerCase();
    const rideKeywords = [
      'ride', 'cab', 'taxi', 'bike', 'auto', 'rapido', 'uber', 'ubbar', 'ola',
      'indrive', 'namma', 'yatri', 'blusmart', 'রাইড', 'বাইক', 'ক্যাব', 'অটো', 'ট্যাক্সি',
      'राइड', 'कैब', 'टैक्सी', 'बाइक', 'ऑटो',
    ];
    if (rideKeywords.some((k) => q.includes(k))) {
      return 'ride';
    }
    const bookingKeywords = [
      'booking', 'book', 'train', 'bus', 'flight', 'hotel', 'room', 'ticket', 'pnr',
      'irctc', 'confirmtkt', 'confirm ticket', 'goibibo', 'redbus', 'red bus',
      'abhibus', 'makemytrip', 'make my trip', 'oyo', 'ixigo', 'railyatri',
      'cleartrip', 'easemytrip', 'yatra', 'agoda', 'bookmyshow', 'book my show',
      'বুকিং', 'ট্রেন', 'বাস', 'ফ্লাইট', 'হোটেল', 'টিকিট', 'রুম',
      'बुकिंग', 'ट्रेन', 'बस', 'फ्लाइट', 'होटल', 'टिकट',
    ];
    if (bookingKeywords.some((k) => q.includes(k))) {
      return 'booking';
    }
    const streamingKeywords = [
      'stream', 'streaming', 'ott', 'series', 'movie', 'music', 'song', 'podcast',
      'hotstar', 'jiohotstar', 'netflix', 'prime video', 'primevideo', 'sonyliv',
      'zee5', 'hoichoi', 'addatimes', 'klikk', 'mx player', 'mxplayer', 'youtube',
      'jiotv', 'spotify', 'jiosaavn', 'gaana', 'গান', 'সিনেমা', 'মুভি', 'ওয়েব সিরিজ',
      'वीडियो', 'गाना', 'फिल्म', 'म्यूजिक',
    ];
    if (streamingKeywords.some((k) => q.includes(k))) {
      return 'streaming';
    }
    if (medicineEnabled) {
      const medKeywords = [
        'medicine', 'med', 'tablet', 'capsule', 'syrup', 'paracetamol', 'dolo',
        'crocin', 'vitamin', 'antibiotic', 'fever', 'cough', 'drop', 'ointment',
        'insulin', 'sugar', 'pharmacy', 'drug', 'truemeds', '1mg', 'pharmeasy',
        'apollo', 'ওষুধ', 'ট্যাবলেট', 'সিরাপ', 'कफ', 'दवा', 'दवाई',
      ];
      if (cat === 'pharmacy' || cat === 'clinic' || medKeywords.some((k) => q.includes(k))) {
        return 'medicine';
      }
    }
    const foodKeywords = [
      'food', 'pizza', 'burger', 'biryani', 'chicken', 'sweet', 'rosogolla',
      'mithai', 'cake', 'snack', 'noodles', 'tea', 'coffee', 'meal', 'thali',
      'খাবার', 'মিষ্টি', 'রসগোল্লা', 'বিরিয়ানি', 'खाना',
    ];
    if (cat === 'food' || foodKeywords.some((k) => q.includes(k))) {
      return 'food';
    }
    return 'delivery';
  };

  const suggestedHubCategory = inferDeliveryCategory(searchQuery, selectedCategory);
  const activeFallbackHub = fallbackHubOverride ?? suggestedHubCategory;
  const visibleDeliveryApps = medicineEnabled
    ? deliveryApps
    : deliveryApps.filter((a) => a.category !== 'medicine');
  const visibleCategories = CATEGORY_ITEMS.filter((c) => medicineEnabled || !c.medical);
  const fallbackHubApps = visibleDeliveryApps.filter((a) => a.category === activeFallbackHub);
  const otherMatchingPins = matchingPinsForQuery.filter((p) => p.pinCode !== activePin);

  const filteredHubApps = visibleDeliveryApps.filter((a) => a.category === hubTab);
  const hubLocalShops =
    medicineEnabled && hubTab === 'medicine'
      ? shops.filter((s) => s.category === 'pharmacy')
      : hubTab === 'food'
        ? shops.filter((s) => s.category === 'food')
        : [];

  const getCategoryLabel = (cat: ShopCategory): string => {
    if (cat === 'grocery') return t(language, 'grocery');
    if (cat === 'pharmacy') return t(language, 'pharmacy');
    if (cat === 'clinic') return t(language, 'clinic');
    if (cat === 'coaching') return t(language, 'coaching');
    if (cat === 'food') return t(language, 'food');
    if (cat === 'electronics') return t(language, 'electronics');
    if (cat === 'sports') return t(language, 'sports');
    return t(language, 'allLocal');
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-6 space-y-8">
      {/* Auto Area & PIN + Search Bar Band */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 sm:p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0 flex-1">
            <div className="w-10 h-10 rounded-xl bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-400 flex items-center justify-center shrink-0">
              <MapPin className="w-5 h-5" />
            </div>
            <div className="min-w-0 flex-1">
              <p className="text-xs text-slate-500 dark:text-slate-400 font-medium">{t(language, 'activeArea')}</p>
              <p className="text-sm sm:text-base font-bold text-slate-900 dark:text-slate-100 truncate">
                {activeArea ||
                  tr(
                    language,
                    'PIN কোড সেট করুন বা GPS দিন',
                    'Set PIN Code or Allow GPS',
                    'PIN कोड सेट करें या GPS अनुमति दें'
                  )}{' '}
                {activePin ? <span className="font-mono text-blue-700 dark:text-blue-400 tabular-nums">· {activePin}</span> : null}
              </p>
            </div>
          </div>

          <div className="flex flex-col sm:flex-row sm:flex-wrap items-stretch sm:items-center gap-2 w-full sm:w-auto max-w-full min-w-0">
            <button
              type="button"
              onClick={handleGpsDetect}
              disabled={gpsLoading}
              title={t(language, 'gpsAutoDetect')}
              className="w-full sm:w-auto min-w-0 max-w-full justify-center px-3.5 py-2.5 sm:py-2 text-xs font-semibold text-emerald-800 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/50 hover:bg-emerald-100 dark:hover:bg-emerald-900/60 border border-emerald-200 dark:border-emerald-800 rounded-lg transition-colors flex items-center gap-1.5 whitespace-normal text-center leading-snug shadow-xs cursor-pointer"
            >
              <Crosshair className={`w-3.5 h-3.5 shrink-0 ${gpsLoading ? 'animate-spin' : 'text-emerald-700 dark:text-emerald-400'}`} />
              <span className="min-w-0 break-words">
                {gpsLoading ? t(language, 'gpsDetecting') : t(language, 'gpsAutoDetect')}
              </span>
            </button>
            <button
              type="button"
              onClick={() => {
                setCustomPinInput(activePin);
                setPinModalOpen((v) => !v);
              }}
              className="w-full sm:w-auto min-w-0 max-w-full justify-center px-3.5 py-2.5 sm:py-2 text-xs font-semibold text-blue-700 dark:text-blue-300 bg-blue-50 dark:bg-blue-950/60 hover:bg-blue-100 dark:hover:bg-blue-900/60 border border-blue-200/70 dark:border-blue-800 rounded-lg transition-colors whitespace-normal text-center leading-snug cursor-pointer"
            >
              {t(language, 'changePin')}
            </button>
          </div>
        </div>

        {gpsMessage && !pinModalOpen && (
          <div
            className={`p-2.5 rounded-xl text-xs font-medium flex items-start gap-2 ${
              gpsStatusType === 'success'
                ? 'bg-emerald-100 dark:bg-emerald-950/60 text-emerald-900 dark:text-emerald-200 border border-emerald-300 dark:border-emerald-800'
                : gpsStatusType === 'error'
                  ? 'bg-red-50 dark:bg-red-950/50 text-red-800 dark:text-red-300 border border-red-200 dark:border-red-900'
                  : 'bg-blue-50 dark:bg-blue-950/50 text-blue-900 dark:text-blue-200 border border-blue-200 dark:border-blue-900'
            }`}
          >
            {gpsStatusType === 'success' ? (
              <CheckCircle2 className="w-4 h-4 text-emerald-700 dark:text-emerald-400 shrink-0 mt-0.5" />
            ) : (
              <AlertCircle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
            )}
            <span className="min-w-0 break-words">{gpsMessage}</span>
          </div>
        )}

        {pinModalOpen && (
          <div className="pt-3 border-t border-slate-100 dark:border-slate-800 space-y-4">
            {/* GPS Auto-Detect Option */}
            <div className="p-3.5 bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800 rounded-xl space-y-2">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="min-w-0 flex-1">
                  <p className="text-xs font-bold text-emerald-950 dark:text-emerald-200 flex items-center gap-1.5">
                    <Crosshair className="w-4 h-4 text-emerald-700 dark:text-emerald-400 shrink-0" />
                    {tr(
                      language,
                      'GPS লোকেশন পারমিশন দিন — স্বয়ংক্রিয়ভাবে PIN কোড সেট করুন',
                      'Allow GPS Permission — Auto-Detect Real Area PIN',
                      'GPS अनुमति दें — अपने-आप एरिया PIN सेट करें'
                    )}
                  </p>
                  <p className="text-[11px] text-emerald-800 dark:text-emerald-300 mt-0.5">
                    {tr(
                      language,
                      'ব্রাউজারে লোকেশন পারমিশন দিলেই GPS আপনার বর্তমান এলাকার আসল PIN কোড নিজে থেকেই সেট করে দেবে।',
                      'Allow browser GPS permission and your area PIN code will be detected and set automatically.',
                      'ब्राउज़र में लोकेशन अनुमति देते ही आपका एरिया PIN कोड अपने-आप सेट हो जाएगा।'
                    )}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={handleGpsDetect}
                  disabled={gpsLoading}
                  className="px-4 py-2 text-xs font-bold text-white bg-emerald-700 hover:bg-emerald-800 dark:bg-emerald-600 dark:hover:bg-emerald-500 disabled:opacity-50 rounded-lg transition-colors shrink-0 flex items-center justify-center gap-1.5 shadow-xs whitespace-nowrap cursor-pointer"
                >
                  <Crosshair className={`w-3.5 h-3.5 ${gpsLoading ? 'animate-spin' : ''}`} />
                  {gpsLoading
                    ? tr(language, 'খোঁজা হচ্ছে...', 'Detecting...', 'खोजा जा रहा है...')
                    : tr(language, 'GPS পারমিশন দিন', 'Allow GPS', 'GPS अनुमति दें')}
                </button>
              </div>
              {gpsMessage && (
                <div
                  className={`p-2 rounded-lg text-xs font-medium flex items-center gap-2 ${
                    gpsStatusType === 'success'
                      ? 'bg-emerald-100 dark:bg-emerald-950/60 text-emerald-900 dark:text-emerald-200 border border-emerald-300 dark:border-emerald-800'
                      : gpsStatusType === 'error'
                        ? 'bg-red-50 dark:bg-red-950/50 text-red-800 dark:text-red-300 border border-red-200 dark:border-red-900'
                        : 'bg-blue-50 dark:bg-blue-950/50 text-blue-900 dark:text-blue-200 border border-blue-200 dark:border-blue-900'
                  }`}
                >
                  {gpsStatusType === 'success' ? (
                    <CheckCircle2 className="w-4 h-4 text-emerald-700 dark:text-emerald-400 shrink-0" />
                  ) : (
                    <AlertCircle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
                  )}
                  <span>{gpsMessage}</span>
                </div>
              )}
            </div>

            <div className="space-y-2">
              <p className="text-xs font-bold text-slate-700 dark:text-slate-300">
                {t(language, 'recentSearchedPins')} ({availablePins.length}):
              </p>
              {availablePins.length > 0 ? (
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                  {availablePins.map((p) => (
                    <button
                      key={p.pinCode}
                      type="button"
                      onClick={() => {
                        onChangePin(p.pinCode, p.areaName);
                        setPinModalOpen(false);
                      }}
                      className={`p-3 text-xs font-medium rounded-xl border transition-colors text-center cursor-pointer ${
                        activePin === p.pinCode
                          ? 'bg-blue-700 border-blue-700 text-white shadow-sm'
                          : 'bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700'
                      }`}
                    >
                      <span className="font-mono font-bold block text-sm tabular-nums">{p.pinCode}</span>
                      <span className="text-[11px] opacity-90 truncate block mt-0.5">{p.areaName}</span>
                    </button>
                  ))}
                </div>
              ) : (
                <p className="text-xs text-slate-500 dark:text-slate-400 py-1 italic bg-slate-50 dark:bg-slate-800/70 rounded-lg p-3 border border-slate-100 dark:border-slate-800">
                  {tr(
                    language,
                    'কোনো সাম্প্রতিক সার্চ করা PIN কোড নেই। ওপরের GPS বোতাম চাপুন অথবা নিচে নতুন PIN কোড লিখে সার্চ করুন।',
                    'No recent searched PIN codes yet. Click the GPS button above or type a new PIN code below.',
                    'कोई हालिया खोजा गया PIN कोड नहीं है। ऊपर GPS बटन दबाएं या नीचे नया PIN कोड लिखें।'
                  )}
                </p>
              )}
            </div>

            <form onSubmit={handleApplyPin} className="flex items-center gap-2 w-full sm:max-w-sm pt-1">
              <input
                type="text"
                maxLength={6}
                value={customPinInput}
                onChange={(e) => setCustomPinInput(e.target.value.replace(/\D/g, '').slice(0, 6))}
                placeholder={tr(language, '৬ সংখ্যার PIN কোড', '6-digit PIN code', '6-अंकों का PIN कोड')}
                className="min-w-0 flex-1 px-3 py-2 text-xs font-mono bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded-lg focus:outline-none focus:border-blue-700 dark:focus:border-blue-500"
              />
              <button
                type="submit"
                className="px-4 py-2 text-xs font-semibold text-white bg-slate-900 dark:bg-blue-600 rounded-lg hover:bg-slate-800 dark:hover:bg-blue-500 whitespace-nowrap shrink-0 cursor-pointer"
              >
                {tr(language, 'প্রয়োগ করুন', 'Apply', 'लागू करें')}
              </button>
            </form>
          </div>
        )}

        {/* Product Search Bar */}
        <div className="relative">
          <Search className="w-4 h-4 text-slate-400 dark:text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => onSearchChange(e.target.value)}
            placeholder={
              medicineEnabled
                ? tr(
                    language,
                    'প্রোডাক্ট, ওষুধ বা দোকান খুঁজুন...',
                    'Search products, medicine, food or shops...',
                    'प्रोडक्ट, दवा या दुकान खोजें...'
                  )
                : t(language, 'searchPlaceholder')
            }
            className="w-full pl-10 pr-4 py-3 text-sm bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 border border-slate-200 dark:border-slate-700 rounded-xl focus:bg-white dark:focus:bg-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-700/20 focus:border-blue-700 dark:focus:border-blue-500 transition-colors"
          />
        </div>
      </section>

      {/* Auto-Sliding Highlight Offers Carousel */}
      {offers.length > 0 && !searchQuery && (
        <section className="space-y-3">
          <div className="flex items-end justify-between gap-4">
            <div>
              <h2 className="text-xl font-bold text-slate-900 dark:text-slate-100">{t(language, 'highlightOffersTitle')}</h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">{t(language, 'highlightOffersSub')}</p>
            </div>
            {offers.length > 1 && (
              <span className="text-xs font-mono font-semibold text-slate-500 dark:text-slate-400 tabular-nums shrink-0">
                {safeOfferIndex + 1} / {offers.length}
              </span>
            )}
          </div>

          <div
            className="relative bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden group"
            onMouseEnter={() => setCarouselPaused(true)}
            onMouseLeave={() => setCarouselPaused(false)}
            onTouchStart={(e) => {
              setCarouselPaused(true);
              touchStartX.current = e.touches[0]?.clientX ?? null;
            }}
            onTouchEnd={(e) => {
              const startX = touchStartX.current;
              const endX = e.changedTouches[0]?.clientX ?? null;
              if (startX !== null && endX !== null && offers.length > 1) {
                const delta = endX - startX;
                if (delta < -40) {
                  setActiveOfferIndex((prev) => (prev + 1) % offers.length);
                } else if (delta > 40) {
                  setActiveOfferIndex((prev) => (prev - 1 + offers.length) % offers.length);
                }
              }
              touchStartX.current = null;
              setCarouselPaused(false);
            }}
          >
            <div
              className="flex transition-transform duration-500 ease-out"
              style={{ transform: `translateX(-${safeOfferIndex * 100}%)` }}
            >
              {offers.map((offer) => (
                <div
                  key={offer.id}
                  onClick={() => onOpenShop(offer.shopId)}
                  className="w-full shrink-0 cursor-pointer"
                >
                  <div className="relative h-64 sm:h-72 md:h-80 bg-slate-900 overflow-hidden">
                    {offer.mediaType === 'video' ? (
                      <div className="w-full h-full relative">
                        <video
                          src={offer.mediaUrl}
                          muted={!videoUnmuted}
                          loop={offers.length === 1}
                          autoPlay
                          playsInline
                          preload="metadata"
                          onEnded={() => {
                            if (offers.length > 1) {
                              setActiveOfferIndex((prev) => (prev + 1) % offers.length);
                            }
                          }}
                          onClick={(e) => {
                            e.stopPropagation();
                            setVideoUnmuted((prev) => !prev);
                          }}
                          className="w-full h-full object-cover cursor-pointer"
                        />
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setVideoUnmuted((prev) => !prev);
                          }}
                          className="absolute top-3 right-3 px-3 py-1.5 rounded-lg bg-slate-900/90 text-white text-[11px] sm:text-xs font-bold inline-flex items-center gap-1.5 shadow-md hover:bg-slate-800 transition-colors z-10 cursor-pointer"
                        >
                          {videoUnmuted ? <Volume2 className="w-3.5 h-3.5 text-amber-300" /> : <VolumeX className="w-3.5 h-3.5 text-slate-300" />}
                          {videoUnmuted
                            ? tr(language, 'অডিও চালু', 'SOUND ON', 'आवाज़ चालू')
                            : tr(language, 'সাউন্ড বাজান', 'TAP FOR SOUND', 'आवाज़ चलाएं')}
                        </button>
                      </div>
                    ) : (
                      <img
                        src={offer.mediaUrl || FALLBACK_PRODUCT_IMG}
                        alt={pickLocalized(offer.titleI18n, offer.title, language)}
                        referrerPolicy="no-referrer"
                        decoding="async"
                        onError={(e) => {
                          (e.currentTarget as HTMLImageElement).src = FALLBACK_PRODUCT_IMG;
                        }}
                        className="w-full h-full object-cover group-hover:scale-[1.015] transition-transform duration-500"
                      />
                    )}
                    <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/35 to-transparent" />
                    <div className="absolute bottom-9 left-4 right-4 sm:left-8 sm:right-8 text-white flex flex-col sm:flex-row sm:items-end justify-between gap-2.5 sm:gap-3">
                      <div className="min-w-0 max-w-2xl space-y-1">
                        <p className="text-xs sm:text-sm text-amber-300 font-semibold truncate">
                          {pickLocalized(offer.shopNameI18n, offer.shopName, language)} · PIN {offer.pinCode}
                        </p>
                        <h3 className="text-base sm:text-2xl font-extrabold leading-tight line-clamp-1">
                          {pickLocalized(offer.titleI18n, offer.title, language)}
                        </h3>
                        <p className="text-xs sm:text-sm text-slate-200 line-clamp-2">
                          {pickLocalized(offer.offerTextI18n, offer.offerText, language)}
                        </p>
                      </div>
                      <span className="inline-flex items-center gap-1.5 self-start sm:self-end px-3.5 sm:px-4 py-2 rounded-xl bg-white text-slate-900 text-xs font-bold hover:bg-blue-50 transition-colors shrink-0 shadow-sm">
                        {t(language, 'viewOfferShop')}
                        <ChevronRight className="w-4 h-4" />
                      </span>
                    </div>
                  </div>
                </div>
              ))}
            </div>

            {offers.length > 1 && (
              <>
                <button
                  type="button"
                  aria-label={tr(language, 'আগের অফার', 'Previous offer', 'पिछला ऑफ़र')}
                  onClick={(e) => {
                    e.stopPropagation();
                    setActiveOfferIndex((prev) => (prev - 1 + offers.length) % offers.length);
                  }}
                  className="hidden sm:flex items-center justify-center w-9 h-14 bg-white/90 hover:bg-white text-slate-800 rounded-r-xl shadow-md absolute left-0 top-1/2 -translate-y-1/2 transition-opacity cursor-pointer"
                >
                  <ChevronLeft className="w-5 h-5" />
                </button>
                <button
                  type="button"
                  aria-label={tr(language, 'পরবর্তী অফার', 'Next offer', 'अगला ऑफ़र')}
                  onClick={(e) => {
                    e.stopPropagation();
                    setActiveOfferIndex((prev) => (prev + 1) % offers.length);
                  }}
                  className="hidden sm:flex items-center justify-center w-9 h-14 bg-white/90 hover:bg-white text-slate-800 rounded-l-xl shadow-md absolute right-0 top-1/2 -translate-y-1/2 transition-opacity cursor-pointer"
                >
                  <ChevronRight className="w-5 h-5" />
                </button>

                <div className="absolute bottom-2.5 left-1/2 -translate-x-1/2 flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-black/45 backdrop-blur-xs">
                  {offers.map((offer, idx) => (
                    <button
                      key={offer.id}
                      type="button"
                      aria-label={`Slide ${idx + 1}`}
                      onClick={(e) => {
                        e.stopPropagation();
                        setActiveOfferIndex(idx);
                      }}
                      className={`h-1.5 rounded-sm transition-all duration-300 cursor-pointer ${
                        idx === safeOfferIndex ? 'w-6 bg-white' : 'w-2 bg-white/50 hover:bg-white/80'
                      }`}
                    />
                  ))}
                </div>
              </>
            )}
          </div>
        </section>
      )}

      {/* Local Category Filter Strip + Delivery App Hub */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-7 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 space-y-4">
          <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">{t(language, 'categoriesTitle')}</h2>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
            {visibleCategories.map((cat) => {
              const Icon = cat.icon;
              const active = selectedCategory === cat.id;
              return (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => onSelectCategory(cat.id)}
                  className={`flex items-center gap-2.5 px-3 py-2.5 rounded-xl border text-left transition-colors cursor-pointer ${
                    active
                      ? 'bg-blue-700 border-blue-700 text-white'
                      : 'bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700'
                  }`}
                >
                  <Icon className="w-4 h-4 shrink-0" />
                  <span className="text-xs font-semibold truncate">{t(language, cat.key)}</span>
                </button>
              );
            })}
          </div>
        </div>

        <div className="lg:col-span-5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 sm:p-5 space-y-3.5">
          {/* Row 1: Delivery & Food; Row 2: Ride & Booking; Row 3: Streaming (before Medicine) & Medicine */}
          <div className="space-y-1.5 p-1.5 bg-slate-100 dark:bg-slate-800 rounded-xl">
            <div className="grid grid-cols-2 gap-1.5">
              {(['delivery', 'food'] as const).map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setHubTab(cat)}
                  className={`py-2 px-2 text-[11px] sm:text-xs font-semibold rounded-lg transition-colors flex items-center justify-center gap-1.5 min-w-0 cursor-pointer ${
                    hubTab === cat
                      ? 'bg-white dark:bg-slate-900 text-blue-700 dark:text-blue-400 shadow-xs'
                      : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  {cat === 'delivery' ? (
                    <ShoppingBag className="w-3.5 h-3.5 shrink-0" />
                  ) : (
                    <Utensils className="w-3.5 h-3.5 shrink-0" />
                  )}
                  <span className="truncate">{getHubLabel(cat)}</span>
                </button>
              ))}
            </div>
            <div className="grid grid-cols-2 gap-1.5">
              {(['ride', 'booking'] as const).map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setHubTab(cat)}
                  className={`py-2 px-2 text-[11px] sm:text-xs font-semibold rounded-lg transition-colors flex items-center justify-center gap-1.5 min-w-0 cursor-pointer ${
                    hubTab === cat
                      ? 'bg-white dark:bg-slate-900 text-blue-700 dark:text-blue-400 shadow-xs'
                      : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  {cat === 'ride' ? (
                    <Car className="w-3.5 h-3.5 shrink-0" />
                  ) : (
                    <Ticket className="w-3.5 h-3.5 shrink-0" />
                  )}
                  <span className="truncate">{getHubLabel(cat)}</span>
                </button>
              ))}
            </div>
            <div className={`grid ${medicineEnabled ? 'grid-cols-2' : 'grid-cols-1'} gap-1.5`}>
              <button
                type="button"
                onClick={() => setHubTab('streaming')}
                className={`py-2 px-2 text-[11px] sm:text-xs font-semibold rounded-lg transition-colors flex items-center justify-center gap-1.5 min-w-0 cursor-pointer ${
                  hubTab === 'streaming'
                    ? 'bg-white dark:bg-slate-900 text-purple-700 dark:text-purple-400 shadow-xs'
                    : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                <Tv className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate">{getHubLabel('streaming')}</span>
              </button>
              {medicineEnabled && (
                <button
                  type="button"
                  onClick={() => setHubTab('medicine')}
                  className={`py-2 px-2 text-[11px] sm:text-xs font-semibold rounded-lg transition-colors flex items-center justify-center gap-1.5 min-w-0 cursor-pointer ${
                    hubTab === 'medicine'
                      ? 'bg-white dark:bg-slate-900 text-teal-700 dark:text-teal-400 shadow-xs'
                      : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  <Pill className="w-3.5 h-3.5 shrink-0" />
                  <span className="truncate">{getHubLabel('medicine')}</span>
                </button>
              )}
            </div>
          </div>

          {hubTab === 'streaming' && activeStreamPasses.length > 0 && (
            <div className="space-y-2 pb-2 border-b border-slate-100 dark:border-slate-800">
              <div className="flex items-center justify-between gap-2">
                <p className="text-[11px] font-extrabold uppercase tracking-wider text-purple-700 dark:text-purple-400 flex items-center gap-1">
                  <Play className="w-3 h-3 fill-current" />
                  <span>
                    {tr(
                      language,
                      'App Owner স্পেশাল লাইভ ও পাস স্ট্রিম',
                      'App Owner Special Live & Pass Streams',
                      'App Owner स्पेशल लाइव और पास स्ट्रीम'
                    )}
                  </span>
                </p>
                {onOpenActivePlan && (
                  <button
                    type="button"
                    onClick={onOpenActivePlan}
                    className="text-[11px] font-bold text-purple-700 dark:text-purple-300 hover:underline cursor-pointer"
                  >
                    {tr(language, 'Active Plan দেখুন →', 'View Active Plan →', 'Active Plan देखें →')}
                  </button>
                )}
              </div>
              <div className="grid grid-cols-1 gap-2">
                {activeStreamPasses.map((sp) => {
                  const sub = streamSubMap.get(sp.id);
                  const isExpired = sub?.expiresAt ? Date.parse(sub.expiresAt) < Date.now() : false;
                  const isFree =
                    sp.passPrice === 0 &&
                    sp.price7Days === undefined &&
                    sp.priceMonthly === undefined &&
                    sp.priceYearly === undefined &&
                    !sp.isAllAccess &&
                    sp.packType !== 'all_access';
                  const hasVipAccess = streamSubs.some(
                    (s) =>
                      (s.isAllAccess || s.passId === 'all_access') &&
                      s.status === 'active' &&
                      s.passPaid &&
                      (!s.expiresAt || Date.parse(s.expiresAt) > Date.now())
                  );
                  const isPaidActive = Boolean(hasVipAccess || (sub && sub.status === 'active' && sub.passPaid && !isExpired));
                  const isUnlocked = isFree || hasVipAccess || Boolean(sub?.unlockedInApp);
                  const minPackPrice = Math.min(
                    ...[sp.passPrice, sp.price7Days, sp.priceMonthly, sp.priceYearly].filter(
                      (p): p is number => typeof p === 'number' && p > 0
                    )
                  );

                  return (
                    <button
                      key={sp.id}
                      type="button"
                      onClick={() => setSelectedStreamPassId(sp.id)}
                      className="w-full text-left p-3 rounded-xl border border-purple-200 dark:border-purple-800/80 bg-gradient-to-r from-purple-950 via-slate-900 to-indigo-950 text-white hover:border-purple-400 transition-colors flex items-center justify-between gap-2.5 cursor-pointer"
                    >
                      <div className="min-w-0 flex-1 space-y-0.5">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="px-1.5 py-0.5 text-[10px] font-black uppercase rounded bg-white/15 text-amber-300">
                            {sp.badgeText || (isFree ? 'FREE LIVE' : sp.isAllAccess ? 'ALL-ACCESS VIP' : 'STREAM PASS')}
                          </span>
                          {isFree ? (
                            <span className="px-1.5 py-0.5 text-[10px] font-bold rounded bg-emerald-600 text-white">
                              {tr(language, 'ফ্রি দেখুন', 'Watch Free', 'फ्री देखें')}
                            </span>
                          ) : hasVipAccess ? (
                            <span className="inline-flex items-center gap-1 px-1.5 py-0.5 text-[10px] font-black rounded bg-amber-400 text-slate-950">
                              👑 VIP UNLOCKED
                            </span>
                          ) : isUnlocked ? (
                            <span className="inline-flex items-center gap-1 px-1.5 py-0.5 text-[10px] font-bold rounded bg-emerald-600 text-white">
                              <Unlock className="w-2.5 h-2.5" />
                              {tr(language, 'আনলক করা আছে', 'Unlocked', 'अनलॉक')}
                            </span>
                          ) : sub?.status === 'pending' ? (
                            <span className="inline-flex items-center gap-1 px-1.5 py-0.5 text-[10px] font-bold rounded bg-orange-500 text-white">
                              <Lock className="w-2.5 h-2.5" />
                              {tr(language, 'UTR যাচাই বাকি', 'Pending UTR', 'UTR बाकी')}
                            </span>
                          ) : isPaidActive ? (
                            <span className="inline-flex items-center gap-1 px-1.5 py-0.5 text-[10px] font-bold rounded bg-amber-500 text-slate-950">
                              <KeyRound className="w-2.5 h-2.5" />
                              {tr(language, 'কোড রেডি — আনলক করুন', 'Code Ready — Unlock', 'कोड तैयार')}
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 px-1.5 py-0.5 text-[10px] font-bold rounded bg-purple-600 text-white font-mono">
                              <Lock className="w-2.5 h-2.5" />
                              {minPackPrice && minPackPrice < Infinity ? `₹${minPackPrice}+` : `₹${sp.passPrice}`}
                            </span>
                          )}
                        </div>
                        <p className="text-xs font-extrabold truncate">{sp.title}</p>
                        {sp.description && (
                          <p className="text-[11px] text-slate-300 truncate">{sp.description}</p>
                        )}
                      </div>
                      <Play className="w-4 h-4 text-amber-300 fill-current shrink-0" />
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 max-h-[340px] overflow-y-auto pr-0.5">
            {filteredHubApps.map((appLink) => (
              <a
                key={appLink.id}
                href={appLink.url}
                target="_blank"
                rel="noopener noreferrer"
                className="p-3 rounded-xl border border-slate-200 dark:border-slate-700 hover:border-blue-300 dark:hover:border-blue-500 bg-slate-50 dark:bg-slate-800/80 hover:bg-white dark:hover:bg-slate-800 transition-colors flex items-center justify-between gap-2 min-w-0"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5 min-w-0">
                    <span
                      className="w-2 h-2 rounded-full shrink-0"
                      style={{ backgroundColor: appLink.accentColor || '#1d4ed8' }}
                    />
                    <p className="text-xs font-bold text-slate-900 dark:text-slate-100 truncate">{appLink.name}</p>
                  </div>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate mt-0.5">{appLink.description}</p>
                </div>
                <ExternalLink className="w-3.5 h-3.5 text-slate-400 dark:text-slate-500 shrink-0" />
              </a>
            ))}
          </div>

          {hubLocalShops.length > 0 && (
            <div className="pt-2 border-t border-slate-100 dark:border-slate-800 space-y-1.5">
              <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                {hubTab === 'medicine' ? t(language, 'pharmacy') : t(language, 'food')} ({activePin})
              </p>
              <div className="flex flex-wrap gap-2">
                {hubLocalShops.map((ls) => (
                  <button
                    key={ls.id}
                    type="button"
                    onClick={() => onOpenShop(ls.id)}
                    className="px-2.5 py-1 text-xs font-semibold text-blue-700 dark:text-blue-300 bg-blue-50 dark:bg-blue-950/60 hover:bg-blue-100 dark:hover:bg-blue-900/60 rounded-lg transition-colors cursor-pointer"
                  >
                    {pickLocalized(ls.nameI18n, ls.name, language)} →
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      </section>

      {/* Matching Products & Shops within Active PIN Code */}
      <section className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-lg sm:text-xl font-bold text-slate-900 dark:text-slate-100 break-words">
            {searchQuery
              ? `${t(language, 'matchingShopsTitle')} (${shops.length} ${tr(language, 'টি দোকান', 'shops', 'दुकानें')} · ${sortedProducts.length} ${tr(language, 'টি প্রোডাক্ট', 'items', 'प्रोडक्ट')})`
              : `${t(language, 'allShopsInPin')} ${activePin || tr(language, 'সব এলাকা', 'All Areas', 'सभी क्षेत्र')} (${shops.length})`}
          </h2>

          {/* Flipkart-style Sort & In-Stock Toolbar */}
          {products.length > 0 && (
            <div className="flex flex-wrap items-center gap-2">
              <div className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-xs">
                <ArrowUpDown className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                <select
                  aria-label={tr(language, 'প্রোডাক্ট সাজান', 'Sort products', 'प्रोडक्ट क्रमबद्ध करें')}
                  value={sortMode}
                  onChange={(e) => setSortMode(e.target.value as SortMode)}
                  className="bg-transparent text-xs font-semibold text-slate-700 dark:text-slate-200 focus:outline-none cursor-pointer"
                >
                  <option value="featured">{tr(language, 'জনপ্রিয় (Featured)', 'Featured', 'लोकप्रिय')}</option>
                  <option value="price_asc">{tr(language, 'দাম: কম থেকে বেশি', 'Price: Low → High', 'कीमत: कम से ज्यादा')}</option>
                  <option value="price_desc">{tr(language, 'দাম: বেশি থেকে কম', 'Price: High → Low', 'कीमत: ज्यादा से कम')}</option>
                  <option value="top_rated">{tr(language, 'সেরা রেটিং (Top Rated)', 'Top Rated', 'टॉप रेटेड')}</option>
                </select>
              </div>
              <button
                type="button"
                onClick={() => setInStockOnly((v) => !v)}
                className={`px-3 py-1.5 rounded-xl border text-xs font-semibold transition-colors cursor-pointer ${
                  inStockOnly
                    ? 'bg-emerald-700 border-emerald-700 text-white'
                    : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800'
                }`}
              >
                {tr(language, 'শুধু স্টকে থাকা', 'In Stock Only', 'केवल स्टॉक में')}
              </button>
            </div>
          )}
        </div>

        {loading ? (
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-10 text-center text-sm text-slate-500 dark:text-slate-400">
            {tr(language, 'লোড হচ্ছে...', 'Loading...', 'लोड हो रहा है...')}
          </div>
        ) : shops.length === 0 && products.length === 0 ? (
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 sm:p-8 space-y-6">
            <div className="text-center space-y-2 max-w-2xl mx-auto">
              <p className="text-base font-bold text-slate-900 dark:text-slate-100">
                {searchQuery.trim()
                  ? tr(
                      language,
                      `"${searchQuery}" আপনার PIN কোডে (${activePin}) পাওয়া যায়নি`,
                      `"${searchQuery}" is not available in PIN ${activePin}`,
                      `"${searchQuery}" आपके PIN कोड (${activePin}) में उपलब्ध नहीं है`
                    )
                  : selectedCategory !== 'all'
                    ? tr(
                        language,
                        `PIN ${activePin}-এ এই ক্যাটাগরির (${getCategoryLabel(selectedCategory as ShopCategory)}) কোনো দোকান এখনো যুক্ত হয়নি`,
                        `No ${getCategoryLabel(selectedCategory as ShopCategory)} shops found in PIN ${activePin}`,
                        `PIN ${activePin} में ${getCategoryLabel(selectedCategory as ShopCategory)} की कोई दुकान नहीं मिली`
                      )
                    : tr(
                        language,
                        `PIN ${activePin}-এ কোনো দোকান পাওয়া যায়নি`,
                        `No shops found in PIN ${activePin}`,
                        `PIN ${activePin} में कोई दुकान नहीं मिली`
                      )}
              </p>
              <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-400">
                {tr(
                  language,
                  'আপনি অন্য PIN কোডে সুইচ করে দেখতে পারেন অথবা নিচের উপযুক্ত অনলাইন ডেলিভারি অ্যাপ থেকে অর্ডার করতে পারেন।',
                  'Switch to another PIN code below or go directly to the matching delivery app.',
                  'कृपया किसी अन्य PIN कोड पर स्विच करें या नीचे दिए गए संबंधित डिलीवरी ऐप से ऑर्डर करें।'
                )}
              </p>
            </div>

            <div className="bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 rounded-xl p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs font-bold text-slate-800 dark:text-slate-200">
                  {otherMatchingPins.length > 0
                    ? tr(
                        language,
                        '১) এই প্রোডাক্ট/দোকান যে অন্য PIN কোডে পাওয়া যাচ্ছে, সেখানে সুইচ করুন:',
                        `1) Switch to a PIN code where "${searchQuery || getCategoryLabel(selectedCategory as ShopCategory)}" is available:`,
                        `1) उस PIN कोड पर स्विच करें जहाँ "${searchQuery || getCategoryLabel(selectedCategory as ShopCategory)}" उपलब्ध है:`
                      )
                    : tr(
                        language,
                        '১) আলাদা PIN কোডে সুইচ করুন:',
                        '1) Switch to another PIN code:',
                        '1) किसी अन्य PIN कोड पर स्विच करें:'
                      )}
                </p>
                <div className="flex items-center gap-2">
                  {selectedCategory !== 'all' && (
                    <button
                      type="button"
                      onClick={() => onSelectCategory('all')}
                      className="px-2.5 py-1 text-xs font-semibold text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-600 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-700 cursor-pointer"
                    >
                      {t(language, 'allLocal')}
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      setPinModalOpen(true);
                      window.scrollTo({ top: 0, behavior: 'smooth' });
                    }}
                    className="px-2.5 py-1 text-xs font-semibold text-blue-700 dark:text-blue-300 bg-white dark:bg-slate-800 border border-blue-200 dark:border-blue-800 rounded-lg hover:bg-blue-50 dark:hover:bg-blue-950/60 cursor-pointer"
                  >
                    {t(language, 'changePin')}
                  </button>
                </div>
              </div>
              {(() => {
                const otherRecentPins = availablePins.filter((p) => p.pinCode !== activePin);
                const displayPins =
                  searchQuery.trim().length > 0 && otherMatchingPins.length > 0
                    ? otherMatchingPins
                    : otherRecentPins;

                if (displayPins.length > 0) {
                  return (
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                      {displayPins.map((p) => (
                        <button
                          key={p.pinCode}
                          type="button"
                          onClick={() => onChangePin(p.pinCode, p.areaName)}
                          className={`p-3 text-xs font-medium rounded-xl border transition-colors text-center cursor-pointer ${
                            activePin === p.pinCode
                              ? 'bg-blue-700 border-blue-700 text-white shadow-sm'
                              : otherMatchingPins.length > 0
                                ? 'bg-blue-50 dark:bg-blue-950/50 border-blue-200 dark:border-blue-800 text-blue-900 dark:text-blue-200 hover:bg-blue-100 dark:hover:bg-blue-900/60'
                                : 'bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700'
                          }`}
                        >
                          <span className="font-mono font-bold block text-sm tabular-nums">{p.pinCode}</span>
                          <span className="text-[11px] opacity-90 truncate block mt-0.5">{p.areaName}</span>
                        </button>
                      ))}
                    </div>
                  );
                }

                return (
                  <div className="p-3.5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl flex flex-col sm:flex-row items-center justify-between gap-3 text-center sm:text-left">
                    <p className="text-xs text-slate-600 dark:text-slate-300">
                      {tr(
                        language,
                        'অন্য কোনো সাম্প্রতিক সার্চ করা PIN কোড নেই। GPS লোকেশন পারমিশন দিন অথবা ওপরের এলাকা/PIN বদলান থেকে নতুন PIN লিখুন।',
                        'No other recent searched PIN codes. Allow GPS permission or change PIN above.',
                        'कोई अन्य हालिया PIN कोड नहीं है। GPS अनुमति दें या ऊपर से नया PIN बदलें।'
                      )}
                    </p>
                    <button
                      type="button"
                      onClick={handleGpsDetect}
                      disabled={gpsLoading}
                      className="w-full sm:w-auto max-w-full px-3.5 py-2 rounded-lg text-xs font-bold text-emerald-800 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/50 hover:bg-emerald-100 dark:hover:bg-emerald-900/60 border border-emerald-200 dark:border-emerald-800 flex items-center justify-center gap-1.5 shrink-0 whitespace-normal text-center shadow-xs cursor-pointer"
                    >
                      <Crosshair className={`w-3.5 h-3.5 shrink-0 ${gpsLoading ? 'animate-spin' : 'text-emerald-700 dark:text-emerald-400'}`} />
                      {tr(language, 'GPS দিয়ে PIN নিন', 'Detect GPS PIN', 'GPS से PIN प्राप्त करें')}
                    </button>
                  </div>
                );
              })()}
            </div>

            <div className="bg-blue-50/70 dark:bg-blue-950/30 border border-blue-200 dark:border-blue-900 rounded-xl p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs font-bold text-slate-900 dark:text-slate-100">
                  {tr(
                    language,
                    `২) অথবা "${getHubLabel(activeFallbackHub)}"-এ সরাসরি যান:`,
                    `2) Or go directly to ${getHubLabel(activeFallbackHub)}:`,
                    `2) या सीधे "${getHubLabel(activeFallbackHub)}" से खोलें:`
                  )}
                </p>
                <div className="flex flex-wrap items-center gap-1 bg-white dark:bg-slate-900 p-1 rounded-lg border border-blue-200 dark:border-blue-800 w-full sm:w-auto">
                  {orderedHubCategories.map((tabKey) => (
                    <button
                      key={tabKey}
                      type="button"
                      onClick={() => {
                        setFallbackHubOverride(tabKey);
                        setHubTab(tabKey);
                      }}
                      className={`flex-1 sm:flex-initial px-2.5 py-1.5 text-[11px] font-semibold rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                        activeFallbackHub === tabKey
                          ? 'bg-blue-700 text-white'
                          : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                      }`}
                    >
                      {getHubLabel(tabKey)}
                    </button>
                  ))}
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
                {fallbackHubApps.map((appLink) => (
                  <a
                    key={appLink.id}
                    href={appLink.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="p-3 rounded-xl border border-blue-200 dark:border-blue-800 bg-white dark:bg-slate-900 hover:border-blue-400 dark:hover:border-blue-500 transition-colors flex items-center justify-between gap-2"
                  >
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-slate-900 dark:text-slate-100 truncate">{appLink.name}</p>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">{appLink.description}</p>
                    </div>
                    <ExternalLink className="w-3.5 h-3.5 text-blue-700 dark:text-blue-400 shrink-0" />
                  </a>
                ))}
              </div>
            </div>
          </div>
        ) : (
          <>
            {searchQuery && shops.length > 0 && (
              <div className="space-y-3">
                <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">
                  {tr(
                    language,
                    `"${searchQuery}" যেসব দোকানে পাওয়া যাচ্ছে (${shops.length})`,
                    `Shops with "${searchQuery}" (${shops.length})`,
                    `वे दुकानें जहाँ "${searchQuery}" उपलब्ध है (${shops.length})`
                  )}
                </h3>
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                  {shops.map((shop) => {
                    const matchedInShop = sortedProducts.filter((p) => p.shopId === shop.id);
                    return (
                      <div
                        key={shop.id}
                        onClick={() => onOpenShop(shop.id, matchedInShop[0]?.id)}
                        className="cursor-pointer bg-white dark:bg-slate-900 border border-blue-200 dark:border-blue-900 rounded-2xl p-5 hover:border-blue-400 dark:hover:border-blue-600 transition-colors space-y-2.5"
                      >
                        <div className="flex items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
                          <span>{getCategoryLabel(shop.category)}</span>
                          <span className={shop.isOpen ? 'text-emerald-700 dark:text-emerald-400 font-semibold' : 'text-red-600 dark:text-red-400 font-semibold'}>
                            {shop.isOpen ? t(language, 'openNow') : t(language, 'closedNow')}
                          </span>
                        </div>
                        <h4 className="text-base font-bold text-slate-900 dark:text-slate-100">
                          {pickLocalized(shop.nameI18n, shop.name, language)}
                        </h4>
                        <p className="text-xs text-slate-600 dark:text-slate-400 line-clamp-2">
                          {pickLocalized(shop.addressI18n, shop.address, language)}
                        </p>
                        {matchedInShop.length > 0 && (
                          <div className="pt-1 flex flex-wrap gap-1.5">
                            {matchedInShop.slice(0, 3).map((mp) => (
                              <span
                                key={mp.id}
                                className="px-2 py-0.5 text-[11px] font-semibold bg-blue-50 dark:bg-blue-950/60 text-blue-800 dark:text-blue-300 rounded-md tabular-nums"
                              >
                                {pickLocalized(mp.nameI18n, mp.name, language)} · ₹{mp.price}
                              </span>
                            ))}
                          </div>
                        )}
                        <div className="pt-2 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between text-xs">
                          <span className="text-slate-600 dark:text-slate-400 tabular-nums">
                            {shop.hasHomeDelivery
                              ? `${t(language, 'homeDeliveryYes')} · ₹${shop.deliveryCharge}`
                              : t(language, 'homeDeliveryNo')}
                          </span>
                          <span className="font-semibold text-blue-700 dark:text-blue-400">{t(language, 'viewOfferShop')} →</span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Product Grid with Ratings, Quick View Modal, & Cart Counts */}
            {sortedProducts.length > 0 && (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
                {sortedProducts.map((prod) => {
                  const inCartCount = cartQtyMap.get(prod.id) || 0;
                  const openDetailOrShop = () =>
                    onOpenProduct ? onOpenProduct(prod) : onOpenShop(prod.shopId, prod.id);
                  return (
                    <div
                      key={prod.id}
                      className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden flex flex-col justify-between hover:border-slate-300 dark:hover:border-slate-700 transition-colors"
                    >
                      <div>
                        <div
                          onClick={openDetailOrShop}
                          className="cursor-pointer h-44 bg-slate-100 dark:bg-slate-800 relative overflow-hidden"
                        >
                          <img
                            src={prod.imageUrl || FALLBACK_PRODUCT_IMG}
                            alt={pickLocalized(prod.nameI18n, prod.name, language)}
                            loading="lazy"
                            decoding="async"
                            referrerPolicy="no-referrer"
                            onError={(e) => {
                              (e.currentTarget as HTMLImageElement).src = FALLBACK_PRODUCT_IMG;
                            }}
                            className="w-full h-full object-cover"
                          />
                          {prod.avgRating !== undefined && (prod.reviewCount || 0) > 0 && (
                            <span className="absolute bottom-2 left-2 inline-flex items-center gap-1 px-2 py-0.5 rounded bg-emerald-700/95 text-white text-[11px] font-bold tabular-nums shadow-sm">
                              <span>{prod.avgRating}</span>
                              <Star className="w-3 h-3 fill-current" />
                              <span className="opacity-85">({prod.reviewCount})</span>
                            </span>
                          )}
                        </div>

                        <div className="p-4 space-y-2">
                          <div className="flex items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
                            <span
                              onClick={() => onOpenShop(prod.shopId)}
                              className="truncate font-medium text-slate-700 dark:text-slate-300 hover:underline cursor-pointer"
                            >
                              {pickLocalized(prod.shopNameI18n, prod.shopName, language)}
                            </span>
                            <span className="shrink-0">
                              {prod.shopIsOpen ? (
                                <span className="text-emerald-700 dark:text-emerald-400 font-semibold">{t(language, 'openNow')}</span>
                              ) : (
                                <span className="text-red-600 dark:text-red-400 font-semibold">{t(language, 'closedNow')}</span>
                              )}
                            </span>
                          </div>

                          <h3
                            onClick={openDetailOrShop}
                            className="cursor-pointer text-base font-bold text-slate-900 dark:text-slate-100 hover:text-blue-700 dark:hover:text-blue-400 line-clamp-1"
                          >
                            {pickLocalized(prod.nameI18n, prod.name, language)}
                          </h3>

                          <div className="flex items-baseline gap-2.5">
                            <span className="text-lg font-bold text-slate-900 dark:text-slate-100 font-mono tabular-nums">
                              ₹{prod.price}
                            </span>
                            {prod.mrp > prod.price && (
                              <span className="text-xs text-slate-400 dark:text-slate-500 line-through font-mono tabular-nums">
                                ₹{prod.mrp}
                              </span>
                            )}
                            {prod.discountLabel && (
                              <span className="text-xs font-semibold text-amber-700 dark:text-amber-400">
                                {prod.discountLabel}
                              </span>
                            )}
                          </div>

                          <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-500 dark:text-slate-400 pt-1">
                            <span className={prod.inStock ? 'text-emerald-700 dark:text-emerald-400 font-medium' : 'text-red-600 dark:text-red-400 font-medium'}>
                              {prod.inStock ? t(language, 'inStock') : t(language, 'outOfStock')}
                            </span>
                            <span aria-hidden="true">·</span>
                            <span className="truncate tabular-nums">
                              {prod.shopHasHomeDelivery
                                ? `${t(language, 'homeDeliveryYes')} (₹${prod.shopDeliveryCharge})`
                                : t(language, 'homeDeliveryNo')}
                            </span>
                            <span aria-hidden="true">·</span>
                            <span className={prod.returnable !== false && prod.returnWindowHours > 0 ? 'text-teal-700 dark:text-teal-400 font-medium' : 'text-slate-500 dark:text-slate-400'}>
                              {prod.returnable !== false && prod.returnWindowHours > 0
                                ? formatWindowLabel(prod.returnWindowHours, language)
                                : tr(language, 'রিটার্ন নেই', 'No Return', 'रिटर्न नहीं')}
                            </span>
                          </div>
                        </div>
                      </div>

                      <div className="px-4 pb-4 pt-2 border-t border-slate-100 dark:border-slate-800 flex flex-wrap sm:flex-nowrap items-center gap-2">
                        <button
                          type="button"
                          onClick={() => onOpenShop(prod.shopId, prod.id)}
                          className="flex-1 min-w-0 py-2 px-3 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 dark:bg-blue-600 dark:hover:bg-blue-500 rounded-lg transition-colors whitespace-nowrap truncate cursor-pointer"
                        >
                          {t(language, 'orderNow')}
                        </button>
                        <button
                          type="button"
                          disabled={!prod.inStock}
                          onClick={() => onAddToCart(prod.id)}
                          className="py-2 px-3 text-xs font-semibold text-slate-800 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 disabled:opacity-40 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer tabular-nums"
                        >
                          {inCartCount > 0 ? `${t(language, 'addToCart')} (${inCartCount})` : t(language, 'addToCart')}
                        </button>
                        <button
                          type="button"
                          onClick={() => onToggleSave('product', prod.id)}
                          aria-label={t(language, 'saveItem')}
                          className={`p-2 rounded-lg border transition-colors shrink-0 cursor-pointer ${
                            savedIds.has(`product:${prod.id}`)
                              ? 'bg-red-50 dark:bg-red-950/50 border-red-200 dark:border-red-900 text-red-600 dark:text-red-400'
                              : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-400 dark:text-slate-500 hover:text-slate-700 dark:hover:text-slate-200'
                          }`}
                        >
                          <Heart className="w-4 h-4 fill-current" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            {/* Shops Directory in Active PIN */}
            {!searchQuery && (
              <div className="pt-4 space-y-3">
                <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">
                  {t(language, 'allShopsInPin')} {activePin}
                </h3>
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                  {shops.map((shop) => (
                    <div
                      key={shop.id}
                      onClick={() => onOpenShop(shop.id)}
                      className="cursor-pointer bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 hover:border-blue-300 dark:hover:border-blue-600 transition-colors space-y-2.5"
                    >
                      <div className="flex items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
                        <span>{getCategoryLabel(shop.category)}</span>
                        <span className={shop.isOpen ? 'text-emerald-700 dark:text-emerald-400 font-semibold' : 'text-red-600 dark:text-red-400 font-semibold'}>
                          {shop.isOpen ? t(language, 'openNow') : t(language, 'closedNow')}
                        </span>
                      </div>
                      <h4 className="text-base font-bold text-slate-900 dark:text-slate-100">
                        {pickLocalized(shop.nameI18n, shop.name, language)}
                      </h4>
                      <p className="text-xs text-slate-600 dark:text-slate-400 line-clamp-2">
                        {pickLocalized(shop.addressI18n, shop.address, language)}
                      </p>
                      <div className="pt-2 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between text-xs">
                        <span className="text-slate-600 dark:text-slate-400 tabular-nums">
                          {shop.hasHomeDelivery
                            ? `${t(language, 'homeDeliveryYes')} · ₹${shop.deliveryCharge}`
                            : t(language, 'homeDeliveryNo')}
                        </span>
                        <span className="font-semibold text-blue-700 dark:text-blue-400">{t(language, 'viewOfferShop')} →</span>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </>
        )}
      </section>

      {config && user && (
        <StreamPassModal
          pass={selectedStreamPass}
          subscription={selectedStreamPass ? streamSubMap.get(selectedStreamPass.id) : undefined}
          allPasses={streamPasses}
          allSubscriptions={streamSubs}
          config={config}
          user={user}
          coupons={coupons}
          language={language}
          onClose={() => setSelectedStreamPassId(null)}
          onOpenActivePlan={onOpenActivePlan}
          onSwitchPass={(id) => setSelectedStreamPassId(id)}
        />
      )}
    </div>
  );
};

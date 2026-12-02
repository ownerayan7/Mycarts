import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { APIProvider } from '@vis.gl/react-google-maps';
import { onAuthStateChanged, onIdTokenChanged, type User as FirebaseUser } from 'firebase/auth';
import { auth, isAdminEmail, testConnection } from './firebaseConfig';
import { reverseGeocodeCoords } from './api';
import {
  DEFAULT_APP_CONFIG,
  addToCartFirestore,
  buildProductsWithShop,
  fetchOrProvisionUserProfile,
  hasCompleteDeliveryProfile,
  markPaymentNotificationReadFirestore,
  signOutAccount,
  subscribeAppConfig,
  subscribeMarketplace,
  subscribeUserCollections,
  subscribeUserPaymentNotifications,
  toggleSavedItemFirestore,
  updateMyProfile,
} from './services/firestoreDb';
import { pickLocalized, t, tr } from './i18n';
import { isValidLanguage } from './locales/indianLanguages';
import { LanguageBar } from './components/LanguageBar';
import type {
  AppConfig,
  CartItem,
  Coupon,
  DeliveryAppLink,
  HighlightOffer,
  Language,
  Order,
  PaymentNotification,
  Product,
  ProductWithShop,
  Review,
  RoleInvite,
  SavedItem,
  Shop,
  StreamPass,
  StreamPassSecret,
  StreamPassSubscription,
  SupportOfficer,
  ThemeMode,
  UserProfile,
} from './types';
import { AuthScreen } from './components/AuthScreen';
import { HomeScreen } from './components/HomeScreen';
import { SingleShopPage } from './components/SingleShopPage';
import { ProductDetailModal } from './components/ProductDetailModal';
import { SettingsView, type SettingsTab } from './components/SettingsView';
import { ShopOwnerPanel } from './components/ShopOwnerPanel';
import { EmployeePanel } from './components/EmployeePanel';
import { AppOwnerPanel } from './components/AppOwnerPanel';
import { AppUpdateBanner, AppUpdateHeaderButton } from './components/AppUpdateBanner';
import { AppFooter } from './components/AppFooter';
import { OfflineIndicator, PWAInstallButton } from './components/PWAControls';
import {
  Home,
  LogOut,
  Menu,
  Package,
  ShoppingCart,
  Store,
  User as UserIcon,
  X,
} from 'lucide-react';

type ActiveView = 'home' | 'shop' | 'settings' | 'shop_owner' | 'employee' | 'app_owner';

const LANGUAGE_STORAGE_KEY = 'velo_language';
const THEME_STORAGE_KEY = 'velo_theme';

function isPlaceholderHqLocation(pin: string, area: string): boolean {
  const p = (pin || '').trim();
  const a = (area || '').trim();
  return (
    a === 'Headquarters' ||
    a === 'Velo HQ' ||
    a === 'App Headquarter' ||
    (p === '700001' && (a === 'Headquarters' || a === 'BBD Bagh / Dharmatala' || a === 'Velo HQ'))
  );
}

export default function App() {
  const [theme, setTheme] = useState<ThemeMode>(() => {
    try {
      const saved = localStorage.getItem(THEME_STORAGE_KEY);
      if (saved === 'dark' || saved === 'light') return saved;
    } catch {
      // ignore
    }
    return 'light';
  });

  useEffect(() => {
    if (typeof document !== 'undefined') {
      document.documentElement.classList.toggle('dark', theme === 'dark');
    }
    try {
      localStorage.setItem(THEME_STORAGE_KEY, theme);
    } catch {
      // ignore
    }
  }, [theme]);

  const handleThemeChange = useCallback((nextTheme: ThemeMode) => {
    setTheme(nextTheme);
  }, []);

  const [language, setLanguage] = useState<Language>(() => {
    try {
      const saved = localStorage.getItem(LANGUAGE_STORAGE_KEY);
      if (isValidLanguage(saved)) return saved;
    } catch {
      // ignore
    }
    return 'bn';
  });

  useEffect(() => {
    if (typeof document !== 'undefined') {
      document.documentElement.lang = language;
    }
  }, [language]);

  const handleLanguageChange = useCallback((nextLang: Language) => {
    setLanguage(nextLang);
    try {
      localStorage.setItem(LANGUAGE_STORAGE_KEY, nextLang);
    } catch {
      // ignore
    }
  }, []);

  const [firebaseUser, setFirebaseUser] = useState<FirebaseUser | null>(null);
  const [firebaseEmailVerified, setFirebaseEmailVerified] = useState<boolean>(false);
  const [user, setUser] = useState<UserProfile | null>(null);
  const [pendingInvite, setPendingInvite] = useState<RoleInvite | null>(null);
  const [restoringSession, setRestoringSession] = useState<boolean>(true);
  const [configLoaded, setConfigLoaded] = useState<boolean>(false);
  const [config, setConfig] = useState<AppConfig>(DEFAULT_APP_CONFIG);

  const handleLanguageChangeWithSync = useCallback(
    (nextLang: Language) => {
      handleLanguageChange(nextLang);
      setUser((prev) => (prev ? { ...prev, language: nextLang } : prev));
      if (user?.id) {
        updateMyProfile(user.id, { language: nextLang }).catch(() => {});
      }
    },
    [handleLanguageChange, user?.id]
  );

  // Google Maps Demo Key Quota Exceeded state
  const [mapsQuotaExceeded, setMapsQuotaExceeded] = useState(false);

  // Navigation State
  const [view, setView] = useState<ActiveView>('home');
  const [ownerPanelUnlockedUid, setOwnerPanelUnlockedUid] = useState<string>('');
  const [shopPanelUnlockedUid, setShopPanelUnlockedUid] = useState<string>('');
  const [employeePanelUnlockedUid, setEmployeePanelUnlockedUid] = useState<string>('');
  const [pendingShopViewAfterProfile, setPendingShopViewAfterProfile] = useState<boolean>(false);
  const [selectedShopId, setSelectedShopId] = useState<string>('');
  const [highlightProductId, setHighlightProductId] = useState<string | undefined>(undefined);
  const [initialCouponCode, setInitialCouponCode] = useState<string | undefined>(undefined);
  const [selectedModalProduct, setSelectedModalProduct] = useState<ProductWithShop | null>(null);
  const [settingsTab, setSettingsTab] = useState<SettingsTab>('history');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  // Active PIN & Area
  const [activePin, setActivePin] = useState<string>(() => {
    try {
      const pin = localStorage.getItem('velo_active_pin') || '';
      const area = localStorage.getItem('velo_active_area') || '';
      if (isPlaceholderHqLocation(pin, area)) {
        localStorage.removeItem('velo_active_pin');
        localStorage.removeItem('velo_active_area');
        return '';
      }
      return pin;
    } catch {
      return '';
    }
  });
  const [activeArea, setActiveArea] = useState<string>(() => {
    try {
      const pin = localStorage.getItem('velo_active_pin') || '';
      const area = localStorage.getItem('velo_active_area') || '';
      if (isPlaceholderHqLocation(pin, area)) return '';
      return area;
    } catch {
      return '';
    }
  });
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [selectedCategory, setSelectedCategory] = useState<string>('all');

  // Live Firestore Marketplace Collections
  const [allShops, setAllShops] = useState<Shop[]>([]);
  const [allProducts, setAllProducts] = useState<Product[]>([]);
  const [allOffers, setAllOffers] = useState<HighlightOffer[]>([]);
  const [deliveryApps, setDeliveryApps] = useState<DeliveryAppLink[]>([]);
  const [allReviews, setAllReviews] = useState<Review[]>([]);
  const [allCoupons, setAllCoupons] = useState<Coupon[]>([]);
  const [streamPasses, setStreamPasses] = useState<StreamPass[]>([]);
  const [searchedPins, setSearchedPins] = useState<Array<{ pinCode: string; areaName: string }>>([]);
  const [supportOfficers, setSupportOfficers] = useState<SupportOfficer[]>([]);
  const [marketLoading, setMarketLoading] = useState<boolean>(true);

  // Live User Collections
  const [cartRaw, setCartRaw] = useState<
    Array<{ id: string; productId: string; shopId: string; quantity: number }>
  >([]);
  const [savedRaw, setSavedRaw] = useState<
    Array<{ id: string; itemType: 'product' | 'shop'; itemId: string; shopId: string; createdAt: string }>
  >([]);
  const [myOrders, setMyOrders] = useState<Order[]>([]);
  const [shopOrders, setShopOrders] = useState<Order[]>([]);
  const [allOrders, setAllOrders] = useState<Order[]>([]);
  const [myStreamSubs, setMyStreamSubs] = useState<StreamPassSubscription[]>([]);
  const [allStreamSubs, setAllStreamSubs] = useState<StreamPassSubscription[]>([]);
  const [allStreamSecrets, setAllStreamSecrets] = useState<StreamPassSecret[]>([]);
  const [paymentNotifications, setPaymentNotifications] = useState<PaymentNotification[]>([]);

  // Google Maps auth failure hook
  useEffect(() => {
    (window as any).gm_authFailure = () => {
      setMapsQuotaExceeded(true);
    };
    return () => {
      delete (window as any).gm_authFailure;
    };
  }, []);

  // Verify Firestore connectivity & subscribe to permanent App Config
  useEffect(() => {
    void testConnection();
    const unsubConfig = subscribeAppConfig((liveCfg) => {
      setConfig(liveCfg);
      setConfigLoaded(true);
    });
    const fallbackTimer = window.setTimeout(() => {
      setConfigLoaded(true);
    }, 2500);
    return () => {
      unsubConfig();
      window.clearTimeout(fallbackTimer);
    };
  }, []);

  // Firebase Auth listener — permanent cross-reload & cross-update session
  useEffect(() => {
    const unsubToken = onIdTokenChanged(auth, (fbUser) => {
      setFirebaseEmailVerified(Boolean(fbUser?.emailVerified));
      if (fbUser) {
        setFirebaseUser(fbUser);
      }
    });
    const unsubAuth = onAuthStateChanged(auth, async (fbUser) => {
      if (!fbUser) {
        setFirebaseUser(null);
        setFirebaseEmailVerified(false);
        setUser(null);
        setPendingInvite(null);
        setOwnerPanelUnlockedUid('');
        setShopPanelUnlockedUid('');
        setEmployeePanelUnlockedUid('');
        setPendingShopViewAfterProfile(false);
        setCartRaw([]);
        setSavedRaw([]);
        setMyOrders([]);
        setShopOrders([]);
        setAllOrders([]);
        setMyStreamSubs([]);
        setAllStreamSubs([]);
        setAllStreamSecrets([]);
        setPaymentNotifications([]);
        setRestoringSession(false);
        return;
      }

      setFirebaseUser(fbUser);
      setFirebaseEmailVerified(Boolean(fbUser.emailVerified));
      try {
        const { user: profile, pendingInvite: invite } = await fetchOrProvisionUserProfile(
          fbUser,
          language
        );
        if (profile) {
          setUser(profile);
          setPendingInvite(null);
          let hasStoredPin = false;
          try {
            const existingPin = localStorage.getItem('velo_active_pin') || '';
            const existingArea = localStorage.getItem('velo_active_area') || '';
            hasStoredPin = Boolean(existingPin && !isPlaceholderHqLocation(existingPin, existingArea));
          } catch {
            // ignore
          }
          if (
            !hasStoredPin &&
            profile.pinCode &&
            !isPlaceholderHqLocation(profile.pinCode, profile.areaName)
          ) {
            const aName = profile.areaName || `PIN ${profile.pinCode}`;
            setActivePin(profile.pinCode);
            setActiveArea(aName);
            try {
              localStorage.setItem('velo_active_pin', profile.pinCode);
              localStorage.setItem('velo_active_area', aName);
            } catch {
              // ignore
            }
          }
          let hasStoredLang = false;
          try {
            const savedLang = localStorage.getItem(LANGUAGE_STORAGE_KEY);
            hasStoredLang = isValidLanguage(savedLang);
          } catch {
            // ignore
          }
          if (!hasStoredLang && profile.language && isValidLanguage(profile.language)) {
            handleLanguageChange(profile.language);
          }
        } else {
          setUser(null);
          setPendingInvite(invite);
        }
      } catch (err) {
        console.warn('Auth profile fetch failed:', err);
      } finally {
        setRestoringSession(false);
      }
    });
    return () => {
      unsubAuth();
      unsubToken();
    };
  }, [handleLanguageChange]);

  const isAdmin = useMemo(
    () =>
      Boolean(
        firebaseUser && firebaseEmailVerified && isAdminEmail(firebaseUser.email || user?.email)
      ),
    [firebaseUser, firebaseEmailVerified, user?.email]
  );

  const isOwnerEmailUnverified = useMemo(
    () =>
      Boolean(
        firebaseUser && !firebaseEmailVerified && isAdminEmail(firebaseUser.email || user?.email)
      ),
    [firebaseUser, firebaseEmailVerified, user?.email]
  );

  const canAccessOwnerEntry = isAdmin || isOwnerEmailUnverified;

  const isAppOwner = useMemo(
    () =>
      Boolean(
        canAccessOwnerEntry ||
        user?.role === 'app_owner' ||
        isAdminEmail(user?.email || firebaseUser?.email)
      ),
    [canAccessOwnerEntry, user?.role, user?.email, firebaseUser?.email]
  );

  useEffect(() => {
    if (isAppOwner && settingsTab === 'active_plan') {
      setSettingsTab('history');
    }
  }, [isAppOwner, settingsTab]);

  const needsProfileCompletion = useMemo(() => {
    if (!firebaseUser || !user) return true;
    if (canAccessOwnerEntry) return false;
    if (user.role === 'employee' && Boolean(user.name && user.pinCode)) return false;
    return !hasCompleteDeliveryProfile(user);
  }, [firebaseUser, user, canAccessOwnerEntry]);

  // Subscribe to Marketplace + User Collections when signed in
  useEffect(() => {
    if (!firebaseUser || !user || needsProfileCompletion) return;

    setMarketLoading(true);
    const unsubMarket = subscribeMarketplace({
      onShops: (list) => {
        setAllShops(list);
        setMarketLoading(false);
      },
      onProducts: setAllProducts,
      onOffers: setAllOffers,
      onDeliveryApps: setDeliveryApps,
      onReviews: setAllReviews,
      onCoupons: setAllCoupons,
      onStreamPasses: setStreamPasses,
      onSearchedPins: setSearchedPins,
      onSupportOfficers: setSupportOfficers,
    });

    const unsubUser = subscribeUserCollections(user.id, isAdmin, {
      onCartRaw: setCartRaw,
      onSavedRaw: setSavedRaw,
      onMyOrders: setMyOrders,
      onShopOrders: setShopOrders,
      onAllOrders: setAllOrders,
      onMyStreamSubs: setMyStreamSubs,
      onAllStreamSubs: setAllStreamSubs,
      onAllStreamSecrets: setAllStreamSecrets,
    });

    const unsubPaymentNotifs = subscribeUserPaymentNotifications(user.id, setPaymentNotifications);

    return () => {
      unsubMarket();
      unsubUser();
      unsubPaymentNotifs();
    };
  }, [firebaseUser, user, needsProfileCompletion, isAdmin]);

  // Disable medicine category filter if turned off by App Owner
  useEffect(() => {
    if (
      config.medicineEnabled === false &&
      (selectedCategory === 'pharmacy' || selectedCategory === 'clinic')
    ) {
      setSelectedCategory('all');
    }
  }, [config.medicineEnabled, selectedCategory]);

  // Sync browser page title
  useEffect(() => {
    const brand =
      config.appName && config.appName !== 'Mcart' && config.appName !== 'Acarts'
        ? config.appName
        : 'Mycarts';
    const localizedTagline =
      pickLocalized(config.heroTaglineI18n, config.heroTagline, language) || t(language, 'tagline');
    document.title = `${brand} — ${localizedTagline}`;
  }, [config.appName, config.heroTagline, config.heroTaglineI18n, language]);

  // Automatic GPS PIN detection on initial open if no PIN is currently active
  useEffect(() => {
    if (!activePin && typeof navigator !== 'undefined' && navigator.geolocation) {
      navigator.geolocation.getCurrentPosition(
        async (pos) => {
          try {
            const res = await reverseGeocodeCoords(pos.coords.latitude, pos.coords.longitude);
            if (res.pinCode && res.pinCode.length === 6) {
              const detectedArea = res.areaName || `PIN ${res.pinCode}`;
              setActivePin(res.pinCode);
              setActiveArea(detectedArea);
              try {
                localStorage.setItem('velo_active_pin', res.pinCode);
                localStorage.setItem('velo_active_area', detectedArea);
              } catch {
                // ignore
              }
            }
          } catch {
            // ignore geocoding fallback
          }
        },
        () => {},
        { enableHighAccuracy: true, timeout: 8000 }
      );
    }
  }, [activePin]);

  const handleAuthenticated = useCallback(
    (loggedUser: UserProfile) => {
      setUser(loggedUser);
      setPendingInvite(null);
      if (
        loggedUser.pinCode &&
        !isPlaceholderHqLocation(loggedUser.pinCode, loggedUser.areaName)
      ) {
        const aName = loggedUser.areaName || `PIN ${loggedUser.pinCode}`;
        setActivePin(loggedUser.pinCode);
        setActiveArea(aName);
        try {
          localStorage.setItem('velo_active_pin', loggedUser.pinCode);
          localStorage.setItem('velo_active_area', aName);
        } catch {
          // ignore
        }
      }
      if (loggedUser.language) {
        handleLanguageChange(loggedUser.language);
      }
      if (pendingShopViewAfterProfile) {
        setShopPanelUnlockedUid(loggedUser.id);
        setPendingShopViewAfterProfile(false);
        setView('shop_owner');
      } else {
        setView('home');
      }
    },
    [handleLanguageChange, pendingShopViewAfterProfile]
  );

  const handleLogout = async () => {
    try {
      await signOutAccount();
    } catch {
      // ignore
    }
    setFirebaseUser(null);
    setFirebaseEmailVerified(false);
    setUser(null);
    setPendingInvite(null);
    setOwnerPanelUnlockedUid('');
    setShopPanelUnlockedUid('');
    setEmployeePanelUnlockedUid('');
    setPendingShopViewAfterProfile(false);
    setCartRaw([]);
    setSavedRaw([]);
    setMyOrders([]);
    setShopOrders([]);
    setAllOrders([]);
    setMyStreamSubs([]);
    setAllStreamSubs([]);
    setAllStreamSecrets([]);
    setPaymentNotifications([]);
    setView('home');
  };

  // Derived Enriched Products & Filtered Marketplace Lists
  const medicineEnabled = config.medicineEnabled !== false;

  const allProductsWithShop = useMemo(
    () => buildProductsWithShop(allProducts, allShops, allReviews),
    [allProducts, allShops, allReviews]
  );

  const availablePins = useMemo(() => {
    const map = new Map<string, string>();
    for (const s of allShops) {
      if (
        s.approvalStatus === 'approved' &&
        s.pinCode &&
        !isPlaceholderHqLocation(s.pinCode, s.areaName)
      ) {
        map.set(s.pinCode, s.areaName || `PIN ${s.pinCode}`);
      }
    }
    for (const p of searchedPins) {
      if (p.pinCode && !map.has(p.pinCode) && !isPlaceholderHqLocation(p.pinCode, p.areaName)) {
        map.set(p.pinCode, p.areaName || `PIN ${p.pinCode}`);
      }
    }
    return Array.from(map.entries()).map(([pinCode, areaName]) => ({ pinCode, areaName }));
  }, [allShops, searchedPins]);

  const approvedShops = useMemo(
    () =>
      allShops.filter(
        (s) =>
          s.approvalStatus === 'approved' &&
          (medicineEnabled || (s.category !== 'pharmacy' && s.category !== 'clinic'))
      ),
    [allShops, medicineEnabled]
  );

  const normalizedQuery = searchQuery.trim().toLowerCase();

  const filteredShops = useMemo(() => {
    return approvedShops.filter((s) => {
      if (activePin && s.pinCode !== activePin) return false;
      if (selectedCategory !== 'all' && s.category !== selectedCategory) return false;
      if (!normalizedQuery) return true;
      const inShop =
        s.name.toLowerCase().includes(normalizedQuery) ||
        s.areaName.toLowerCase().includes(normalizedQuery) ||
        s.category.toLowerCase().includes(normalizedQuery) ||
        s.pinCode.includes(normalizedQuery) ||
        Object.values(s.nameI18n || {}).some((v) =>
          String(v || '').toLowerCase().includes(normalizedQuery)
        );
      if (inShop) return true;
      return allProducts.some(
        (p) =>
          p.shopId === s.id &&
          (p.name.toLowerCase().includes(normalizedQuery) ||
            p.category.toLowerCase().includes(normalizedQuery))
      );
    });
  }, [approvedShops, activePin, selectedCategory, normalizedQuery, allProducts]);

  const filteredProducts = useMemo(() => {
    return allProductsWithShop.filter((p) => {
      if (!medicineEnabled && (p.shopCategory === 'pharmacy' || p.shopCategory === 'clinic')) {
        return false;
      }
      if (activePin && p.shopPinCode !== activePin) return false;
      if (selectedCategory !== 'all' && p.shopCategory !== selectedCategory) return false;
      if (!normalizedQuery) return true;
      return (
        p.name.toLowerCase().includes(normalizedQuery) ||
        p.description.toLowerCase().includes(normalizedQuery) ||
        p.category.toLowerCase().includes(normalizedQuery) ||
        p.shopName.toLowerCase().includes(normalizedQuery) ||
        p.shopPinCode.includes(normalizedQuery) ||
        Object.values(p.nameI18n || {}).some((v) =>
          String(v || '').toLowerCase().includes(normalizedQuery)
        )
      );
    });
  }, [allProductsWithShop, medicineEnabled, activePin, selectedCategory, normalizedQuery]);

  const filteredOffers = useMemo(() => {
    return allOffers.filter((o) => {
      if (o.status !== 'active') return false;
      if (!medicineEnabled && (o.shopCategory === 'pharmacy' || o.shopCategory === 'clinic')) {
        return false;
      }
      if (activePin && o.pinCode !== activePin) return false;
      if (selectedCategory !== 'all' && o.shopCategory !== selectedCategory) return false;
      if (!normalizedQuery) return true;
      const locTitle = pickLocalized(o.titleI18n, o.title, language).toLowerCase();
      const locOfferText = pickLocalized(o.offerTextI18n, o.offerText, language).toLowerCase();
      const locShopName = pickLocalized(o.shopNameI18n, o.shopName, language).toLowerCase();
      return (
        locTitle.includes(normalizedQuery) ||
        locOfferText.includes(normalizedQuery) ||
        locShopName.includes(normalizedQuery) ||
        o.title.toLowerCase().includes(normalizedQuery) ||
        o.offerText.toLowerCase().includes(normalizedQuery) ||
        o.shopName.toLowerCase().includes(normalizedQuery)
      );
    });
  }, [allOffers, medicineEnabled, activePin, selectedCategory, normalizedQuery, language]);

  const matchingPinsForQuery = useMemo(() => {
    if (!normalizedQuery || !activePin) return [];
    const matched = new Map<string, string>();
    for (const s of approvedShops) {
      if (s.pinCode === activePin) continue;
      const shopMatch =
        s.name.toLowerCase().includes(normalizedQuery) ||
        s.areaName.toLowerCase().includes(normalizedQuery) ||
        s.category.toLowerCase().includes(normalizedQuery);
      const prodMatch = allProducts.some(
        (p) =>
          p.shopId === s.id &&
          (p.name.toLowerCase().includes(normalizedQuery) ||
            p.category.toLowerCase().includes(normalizedQuery))
      );
      if (shopMatch || prodMatch) {
        matched.set(s.pinCode, s.areaName || `PIN ${s.pinCode}`);
      }
    }
    return Array.from(matched.entries()).map(([pinCode, areaName]) => ({ pinCode, areaName }));
  }, [normalizedQuery, activePin, approvedShops, allProducts]);

  // Derived CartItem[] and SavedItem[] joined with live shops & products
  const productMap = useMemo(() => new Map(allProducts.map((p) => [p.id, p])), [allProducts]);
  const shopMap = useMemo(() => new Map(allShops.map((s) => [s.id, s])), [allShops]);

  const cartItems: CartItem[] = useMemo(() => {
    const out: CartItem[] = [];
    for (const row of cartRaw) {
      const prod = productMap.get(row.productId);
      const sh = shopMap.get(row.shopId);
      if (!prod || !sh) continue;
      out.push({
        id: row.id,
        productId: prod.id,
        shopId: sh.id,
        shopName: pickLocalized(sh.nameI18n, sh.name, language),
        productName: pickLocalized(prod.nameI18n, prod.name, language),
        price: prod.price,
        mrp: prod.mrp,
        inStock: prod.inStock,
        imageUrl: prod.imageUrl,
        quantity: row.quantity,
      });
    }
    return out;
  }, [cartRaw, productMap, shopMap, language]);

  const savedItems: SavedItem[] = useMemo(() => {
    const out: SavedItem[] = [];
    for (const row of savedRaw) {
      if (row.itemType === 'product') {
        const prod = productMap.get(row.itemId);
        const sh = shopMap.get(row.shopId);
        if (!prod || !sh) continue;
        out.push({
          id: row.id,
          itemType: 'product',
          itemId: prod.id,
          title: pickLocalized(prod.nameI18n, prod.name, language),
          subtitle: pickLocalized(sh.nameI18n, sh.name, language),
          price: prod.price,
          imageUrl: prod.imageUrl,
          shopId: sh.id,
          createdAt: row.createdAt,
        });
      } else {
        const sh = shopMap.get(row.itemId);
        if (!sh) continue;
        out.push({
          id: row.id,
          itemType: 'shop',
          itemId: sh.id,
          title: pickLocalized(sh.nameI18n, sh.name, language),
          subtitle: `${sh.areaName} · PIN ${sh.pinCode}`,
          shopId: sh.id,
          createdAt: row.createdAt,
        });
      }
    }
    return out.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }, [savedRaw, productMap, shopMap, language]);

  const savedIds = useMemo(() => {
    const set = new Set<string>();
    for (const s of savedRaw) {
      set.add(`${s.itemType}:${s.itemId}`);
    }
    return set;
  }, [savedRaw]);

  const handleOpenShop = useCallback((shopId: string, productId?: string, couponCode?: string) => {
    setSelectedModalProduct(null);
    setSelectedShopId(shopId);
    setHighlightProductId(productId);
    setInitialCouponCode(couponCode);
    setView('shop');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  const handleAddToCart = useCallback(
    async (productId: string, qty = 1) => {
      if (!user) return;
      const prod = productMap.get(productId);
      if (!prod) return;
      await addToCartFirestore(user.id, prod, qty);
    },
    [user, productMap]
  );

  const handleToggleSave = useCallback(
    async (itemType: 'product' | 'shop', itemId: string, explicitShopId?: string) => {
      if (!user) return;
      let targetShopId = explicitShopId || '';
      if (!targetShopId) {
        if (itemType === 'shop') targetShopId = itemId;
        else targetShopId = productMap.get(itemId)?.shopId || '';
      }
      if (!targetShopId) return;
      await toggleSavedItemFirestore(user.id, itemType, itemId, targetShopId);
    },
    [user, productMap]
  );

  const activeShop = useMemo(
    () => (selectedShopId ? shopMap.get(selectedShopId) : undefined),
    [selectedShopId, shopMap]
  );
  const activeShopProducts = useMemo(
    () => allProductsWithShop.filter((p) => p.shopId === selectedShopId),
    [allProductsWithShop, selectedShopId]
  );
  const activeShopOffers = useMemo(
    () => allOffers.filter((o) => o.shopId === selectedShopId && o.status === 'active'),
    [allOffers, selectedShopId]
  );
  const activeShopCoupons = useMemo(
    () =>
      allCoupons.filter(
        (c) => c.isActive && (c.shopId === selectedShopId || c.shopId === 'ALL')
      ),
    [allCoupons, selectedShopId]
  );
  const activeShopReviews = useMemo(
    () => allReviews.filter((r) => r.shopId === selectedShopId),
    [allReviews, selectedShopId]
  );

  const cartCount = cartItems.reduce((sum, i) => sum + i.quantity, 0);
  const mapsApiKey = import.meta.env.VITE_GOOGLE_MAPS_API_KEY || '';
  const hasOwnShop = useMemo(
    () => Boolean(user && allShops.some((s) => s.ownerUserId === user.id)),
    [user, allShops]
  );
  useEffect(() => {
    if (view === 'app_owner' && !canAccessOwnerEntry) {
      setView('home');
    }
  }, [view, canAccessOwnerEntry]);

  const appContent = (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 flex flex-col overflow-x-clip transition-colors">
      {mapsQuotaExceeded && (
        <div className="bg-amber-50 dark:bg-amber-950/60 border-b border-amber-200 dark:border-amber-800 text-amber-900 dark:text-amber-200 px-4 py-2 text-xs md:text-sm text-center z-50">
          <span>
            {tr(
              language,
              'Google Maps Platform কোটা শেষ হয়েছে। আপনি App Owner হলে অ্যাকাউন্ট আপডেট করতে ',
              'Google Maps Platform quota reached. If you are the app owner, visit ',
              'Google Maps Platform कोटा समाप्त हो गया है। यदि आप App Owner हैं, तो अकाउंट अपडेट करने के लिए '
            )}
            <a
              href="https://developers.google.com/maps/ai/ai-studio?utm_campaign=gmp_mcp_codeassist_v1_aistudio#quota_exceeded_errors"
              target="_blank"
              rel="noopener noreferrer"
              className="underline font-semibold text-amber-950 dark:text-amber-100 hover:text-amber-800"
            >
              maps developer site
            </a>
            {tr(
              language,
              '-এ নির্দেশনা দেখুন।',
              ' for instructions to update your account.',
              ' पर निर्देश देखें।'
            )}
          </span>
        </div>
      )}

      {restoringSession || !configLoaded ? (
        <div className="min-h-screen flex items-center justify-center bg-slate-50 dark:bg-slate-950 text-sm font-semibold text-slate-600 dark:text-slate-300">
          {tr(
            language,
            `${config.appName && config.appName !== 'Mcart' && config.appName !== 'Acarts' ? config.appName : 'Mycarts'} লোড হচ্ছে...`,
            `Loading ${config.appName && config.appName !== 'Mcart' && config.appName !== 'Acarts' ? config.appName : 'Mycarts'}...`,
            `${config.appName && config.appName !== 'Mcart' && config.appName !== 'Acarts' ? config.appName : 'Mycarts'} लोड हो रहा है...`
          )}
        </div>
      ) : needsProfileCompletion ? (
        <>
          <OfflineIndicator language={language} />
          <AuthScreen
            language={language}
            theme={theme}
            config={config}
            firebaseUser={firebaseUser}
            pendingInvite={pendingInvite}
            onLanguageChange={handleLanguageChangeWithSync}
            onThemeChange={handleThemeChange}
            onAuthenticated={handleAuthenticated}
          />
        </>
      ) : (
        <>
          {/* Sticky 3-Zone Top Navigation Bar + Pan-India Language Strip */}
          <header className="bg-white/95 dark:bg-slate-900/95 backdrop-blur-md border-b border-slate-200 dark:border-slate-800 sticky top-0 z-40 w-full shadow-xs">
            <div className="max-w-7xl mx-auto px-3 sm:px-6 py-2.5 sm:py-3 flex items-center justify-between gap-2 sm:gap-6">
              {/* Zone 1: Brand Wordmark + App Icon */}
              <button
                type="button"
                onClick={() => {
                  setView('home');
                  setMobileMenuOpen(false);
                }}
                className="inline-flex items-center gap-2 sm:gap-2.5 text-base sm:text-lg font-extrabold tracking-tight text-blue-700 dark:text-blue-400 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <span className="w-8 h-8 rounded-lg overflow-hidden border border-slate-200 dark:border-slate-700 shrink-0 bg-white">
                  <img
                    src="/assets/aistudio/1795871860516_43a050f6.png"
                    alt={`${config.appName && config.appName !== 'Mcart' && config.appName !== 'Acarts' ? config.appName : 'Mycarts'} Icon`}
                    className="w-full h-full object-cover"
                  />
                </span>
                <span>{config.appName && config.appName !== 'Mcart' && config.appName !== 'Acarts' ? config.appName : 'Mycarts'}</span>
              </button>

              {/* Zone 2: Desktop Single-Line Navigation Links */}
              <nav className="hidden md:flex items-center gap-3.5 lg:gap-5 text-xs lg:text-sm font-semibold text-slate-600 dark:text-slate-300">
                <button
                  type="button"
                  onClick={() => setView('home')}
                  className={`hover:text-slate-900 dark:hover:text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    view === 'home' ? 'text-blue-700 dark:text-blue-400 underline underline-offset-4' : ''
                  }`}
                >
                  {t(language, 'backToHome')}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setSettingsTab('history');
                    setView('settings');
                  }}
                  className={`hover:text-slate-900 dark:hover:text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    view === 'settings' && settingsTab === 'history'
                      ? 'text-blue-700 dark:text-blue-400 underline underline-offset-4'
                      : ''
                  }`}
                >
                  {t(language, 'paymentHistory')}
                </button>
                <button
                  type="button"
                  onClick={() => setView('shop_owner')}
                  className={`hover:text-slate-900 dark:hover:text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    view === 'shop_owner'
                      ? 'text-blue-700 dark:text-blue-400 underline underline-offset-4'
                      : ''
                  }`}
                >
                  {t(language, 'shopOwnerMenu')}
                </button>
                <button
                  type="button"
                  onClick={() => setView('employee')}
                  className={`hover:text-slate-900 dark:hover:text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    view === 'employee'
                      ? 'text-blue-700 dark:text-blue-400 underline underline-offset-4'
                      : ''
                  }`}
                >
                  {t(language, 'employeeMenu')}
                </button>
                {canAccessOwnerEntry && (
                  <button
                    type="button"
                    onClick={() => setView('app_owner')}
                    className={`hover:text-slate-900 dark:hover:text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      view === 'app_owner'
                        ? 'text-blue-700 dark:text-blue-400 underline underline-offset-4'
                        : ''
                    }`}
                  >
                    {t(language, 'appOwnerMenu')}
                  </button>
                )}
                {!isAppOwner && (
                  <button
                    type="button"
                    onClick={() => {
                      setSettingsTab('active_plan');
                      setView('settings');
                    }}
                    className={`hover:text-slate-900 dark:hover:text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      view === 'settings' && settingsTab === 'active_plan'
                        ? 'text-purple-700 dark:text-purple-400 underline underline-offset-4'
                        : ''
                    }`}
                  >
                    {tr(language, 'অ্যাক্টিভ প্ল্যান', 'Active Plan', 'एक्टिव प्लान')}
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    setSettingsTab('profile');
                    setView('settings');
                  }}
                  className={`hover:text-slate-900 dark:hover:text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    view === 'settings' && settingsTab !== 'history' && settingsTab !== 'active_plan'
                      ? 'text-blue-700 dark:text-blue-400 underline underline-offset-4'
                      : ''
                  }`}
                >
                  {t(language, 'settings')}
                </button>
              </nav>

              {/* Zone 3: Update + Install + Cart + Logout / Mobile Menu */}
              <div className="flex items-center gap-2 shrink-0">
                <AppUpdateHeaderButton language={language} variant="header" />
                <PWAInstallButton language={language} variant="header" />
                <button
                  type="button"
                  onClick={() => {
                    setSettingsTab('cart_saved');
                    setView('settings');
                    setMobileMenuOpen(false);
                  }}
                  className="inline-flex items-center gap-1.5 px-3 sm:px-3.5 py-2 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg transition-colors whitespace-nowrap shrink-0 min-h-[38px] sm:min-h-0 cursor-pointer tabular-nums"
                >
                  <ShoppingCart className="w-3.5 h-3.5" />
                  <span>
                    {t(language, 'cart')} ({cartCount})
                  </span>
                </button>
                <button
                  type="button"
                  onClick={handleLogout}
                  aria-label={t(language, 'logout')}
                  title={t(language, 'logout')}
                  className="hidden sm:inline-flex items-center justify-center p-2 text-slate-600 dark:text-slate-300 hover:text-red-600 dark:hover:text-red-400 rounded-lg border border-slate-200 dark:border-slate-700 cursor-pointer"
                >
                  <LogOut className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => setMobileMenuOpen((v) => !v)}
                  aria-label={tr(language, 'মেনু', 'Menu', 'मेनू')}
                  className="md:hidden p-2 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 rounded-lg min-w-[38px] min-h-[38px] flex items-center justify-center cursor-pointer"
                >
                  {mobileMenuOpen ? <X className="w-4 h-4" /> : <Menu className="w-4 h-4" />}
                </button>
              </div>
            </div>

            {/* Mobile Drawer Menu */}
            {mobileMenuOpen && (
              <div className="md:hidden border-t border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-4 py-3 space-y-1 max-h-[calc(100dvh-60px)] overflow-y-auto shadow-lg">
                <button
                  type="button"
                  onClick={() => {
                    setView('home');
                    setMobileMenuOpen(false);
                  }}
                  className="block w-full text-left px-3 py-2 text-sm font-semibold text-slate-800 dark:text-slate-100 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800"
                >
                  {t(language, 'backToHome')}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setSettingsTab('history');
                    setView('settings');
                    setMobileMenuOpen(false);
                  }}
                  className="block w-full text-left px-3 py-2 text-sm font-semibold text-slate-800 dark:text-slate-100 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800"
                >
                  {t(language, 'paymentHistory')}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setView('shop_owner');
                    setMobileMenuOpen(false);
                  }}
                  className="block w-full text-left px-3 py-2 text-sm font-semibold text-slate-800 dark:text-slate-100 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800"
                >
                  {t(language, 'shopOwnerMenu')}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setView('employee');
                    setMobileMenuOpen(false);
                  }}
                  className="block w-full text-left px-3 py-2 text-sm font-semibold text-slate-800 dark:text-slate-100 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800"
                >
                  {t(language, 'employeeMenu')}
                </button>
                {canAccessOwnerEntry && (
                  <button
                    type="button"
                    onClick={() => {
                      setView('app_owner');
                      setMobileMenuOpen(false);
                    }}
                    className="block w-full text-left px-3 py-2 text-sm font-semibold text-slate-800 dark:text-slate-100 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800"
                  >
                    {t(language, 'appOwnerMenu')}
                  </button>
                )}
                {!isAppOwner && (
                  <button
                    type="button"
                    onClick={() => {
                      setSettingsTab('active_plan');
                      setView('settings');
                      setMobileMenuOpen(false);
                    }}
                    className="block w-full text-left px-3 py-2 text-sm font-semibold text-purple-700 dark:text-purple-300 rounded-lg hover:bg-purple-50 dark:hover:bg-purple-950/40"
                  >
                    {tr(language, 'অ্যাক্টিভ প্ল্যান (Active Plan)', 'Active Plan & Stream Codes', 'एक्टिव प्लान (Active Plan)')}
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    setSettingsTab('profile');
                    setView('settings');
                    setMobileMenuOpen(false);
                  }}
                  className="block w-full text-left px-3 py-2 text-sm font-semibold text-slate-800 dark:text-slate-100 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800"
                >
                  {t(language, 'settings')}
                </button>
                <AppUpdateHeaderButton language={language} variant="menu" />
                <PWAInstallButton language={language} variant="menu" />
                <button
                  type="button"
                  onClick={() => {
                    handleLogout();
                    setMobileMenuOpen(false);
                  }}
                  className="block w-full text-left px-3 py-2 text-sm font-semibold text-red-600 dark:text-red-400 rounded-lg hover:bg-red-50 dark:hover:bg-red-950/50"
                >
                  {t(language, 'logout')}
                </button>
              </div>
            )}

            {/* Pan-India Scrollable Language Bar inside App (2 languages visible at a time, all scrollable together) */}
            <div className="border-t border-slate-100 dark:border-slate-800/80 bg-slate-50/80 dark:bg-slate-900/60">
              <div className="max-w-7xl mx-auto px-3 sm:px-6 py-1.5 flex items-center justify-center sm:justify-between gap-2">
                <span className="hidden sm:inline text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                  {tr(language, 'ভাষা পরিবর্তন করুন (স্লাইড করে দেখুন)', 'Select Language (Scroll all 24)', 'भाषा चुनें (सभी 24 स्क्रॉल करें)')}
                </span>
                <LanguageBar
                  language={language}
                  onChange={handleLanguageChangeWithSync}
                  variant="compact"
                  className="bg-transparent dark:bg-transparent border-0 p-0"
                />
              </div>
            </div>
          </header>

          <OfflineIndicator language={language} />

          <main className="flex-1 pb-16 md:pb-0">
            {view === 'home' && (
              <HomeScreen
                language={language}
                medicineEnabled={medicineEnabled}
                activePin={activePin}
                activeArea={activeArea}
                availablePins={availablePins}
                matchingPinsForQuery={matchingPinsForQuery}
                onChangePin={(pin, area) => {
                  setActivePin(pin);
                  setActiveArea(area);
                  try {
                    localStorage.setItem('velo_active_pin', pin);
                    localStorage.setItem('velo_active_area', area);
                  } catch {
                    // ignore
                  }
                }}
                searchQuery={searchQuery}
                onSearchChange={setSearchQuery}
                selectedCategory={selectedCategory}
                onSelectCategory={setSelectedCategory}
                offers={filteredOffers}
                shops={filteredShops}
                products={filteredProducts}
                deliveryApps={deliveryApps}
                streamPasses={streamPasses}
                streamSubs={myStreamSubs}
                config={config}
                user={user!}
                coupons={allCoupons}
                onOpenActivePlan={
                  !isAppOwner
                    ? () => {
                        setSettingsTab('active_plan');
                        setView('settings');
                        window.scrollTo({ top: 0, behavior: 'smooth' });
                      }
                    : undefined
                }
                cartItems={cartItems}
                loading={marketLoading}
                onOpenShop={handleOpenShop}
                onOpenProduct={(prod) => setSelectedModalProduct(prod)}
                onAddToCart={(pid) => handleAddToCart(pid, 1)}
                onToggleSave={(itemType, itemId) => handleToggleSave(itemType, itemId)}
                savedIds={savedIds}
              />
            )}

            {view === 'shop' && selectedShopId && (
              <SingleShopPage
                shopId={selectedShopId}
                shop={activeShop}
                products={activeShopProducts}
                offers={activeShopOffers}
                coupons={activeShopCoupons}
                couponsEnabled={config.couponsEnabled !== false}
                reviews={activeShopReviews}
                cartItems={cartItems}
                orders={myOrders}
                highlightProductId={highlightProductId}
                initialCouponCode={initialCouponCode}
                activePin={activePin}
                activeArea={activeArea}
                language={language}
                user={user!}
                savedIds={savedIds}
                onToggleSave={(itemType, itemId) => handleToggleSave(itemType, itemId, selectedShopId)}
                onAddToCart={handleAddToCart}
                onOpenProduct={(prod) => setSelectedModalProduct(prod)}
                onBack={() => setView('home')}
                onOrderCreated={() => {
                  // Firestore real-time listener updates myOrders & cartRaw automatically
                }}
              />
            )}

            {view === 'settings' && (
              <SettingsView
                key={settingsTab}
                initialTab={settingsTab}
                language={language}
                onLanguageChange={handleLanguageChangeWithSync}
                theme={theme}
                onThemeChange={handleThemeChange}
                user={user!}
                onUserUpdated={(updated) => {
                  setUser(updated);
                  if (
                    updated.pinCode &&
                    !isPlaceholderHqLocation(updated.pinCode, updated.areaName)
                  ) {
                    const aName = updated.areaName || `PIN ${updated.pinCode}`;
                    setActivePin(updated.pinCode);
                    setActiveArea(aName);
                    try {
                      localStorage.setItem('velo_active_pin', updated.pinCode);
                      localStorage.setItem('velo_active_area', aName);
                    } catch {
                      // ignore
                    }
                  }
                  if (updated.language) {
                    handleLanguageChange(updated.language);
                  }
                }}
                orders={myOrders}
                cartItems={cartItems}
                savedItems={savedItems}
                supportOfficers={supportOfficers}
                reviews={allReviews}
                streamPasses={streamPasses}
                streamSubs={myStreamSubs}
                config={config}
                coupons={allCoupons}
                shops={allShops}
                paymentNotifications={paymentNotifications}
                onMarkNotificationRead={(id) => void markPaymentNotificationReadFirestore(id)}
                onToggleSave={(itemType, itemId, shopId) =>
                  handleToggleSave(itemType, itemId, shopId)
                }
                onOpenShop={handleOpenShop}
              />
            )}

            {view === 'shop_owner' && (
              <ShopOwnerPanel
                language={language}
                user={user!}
                config={config}
                shops={allShops}
                products={allProducts}
                offers={allOffers}
                orders={isAdmin ? allOrders : shopOrders}
                coupons={allCoupons}
                supportOfficers={supportOfficers}
                unlocked={Boolean(user && shopPanelUnlockedUid === user.id)}
                onUnlockChange={(next, verifiedUid) =>
                  setShopPanelUnlockedUid(next ? verifiedUid || user?.id || '' : '')
                }
                onPrepareShopRegister={() => setPendingShopViewAfterProfile(true)}
                onRegisteredUser={(profile) => {
                  setUser(profile);
                  setPendingInvite(null);
                  setPendingShopViewAfterProfile(false);
                  setShopPanelUnlockedUid(profile.id);
                }}
                onBack={() => setView('home')}
              />
            )}

            {view === 'employee' && (
              <EmployeePanel
                language={language}
                user={user!}
                medicineEnabled={medicineEnabled}
                shops={allShops}
                offers={allOffers}
                deliveryApps={deliveryApps}
                unlocked={Boolean(user && employeePanelUnlockedUid === user.id)}
                onUnlockChange={(next, verifiedUid) =>
                  setEmployeePanelUnlockedUid(next ? verifiedUid || user?.id || '' : '')
                }
                onUserProfileSynced={(updatedProfile) => {
                  setUser(updatedProfile);
                  setPendingInvite(null);
                }}
                onBack={() => setView('home')}
              />
            )}

            {view === 'app_owner' && (
              <AppOwnerPanel
                language={language}
                user={user!}
                config={config}
                shops={allShops}
                offers={allOffers}
                deliveryApps={deliveryApps}
                coupons={allCoupons}
                orders={allOrders}
                supportOfficers={supportOfficers}
                streamPasses={streamPasses}
                streamPassSecrets={allStreamSecrets}
                streamPassSubs={allStreamSubs}
                unlocked={Boolean(user && ownerPanelUnlockedUid === user.id)}
                onUnlockChange={(next, verifiedUid) =>
                  setOwnerPanelUnlockedUid(next ? verifiedUid || user?.id || '' : '')
                }
                onBack={() => setView('home')}
              />
            )}
          </main>

          <AppFooter language={language} hasMobileBottomNav />

          {/* Flipkart-style Sticky Mobile Bottom Navigation Bar */}
          <nav
            aria-label={tr(language, 'মোবাইল নেভিগেশন', 'Mobile Navigation', 'मोबाइल नेविगेशन')}
            className="md:hidden fixed bottom-0 inset-x-0 z-40 h-14 bg-white/95 dark:bg-slate-900/95 backdrop-blur-md border-t border-slate-200 dark:border-slate-800 grid grid-cols-5 shadow-[0_-4px_16px_rgba(15,23,42,0.06)]"
          >
            <button
              type="button"
              onClick={() => setView('home')}
              className={`flex flex-col items-center justify-center gap-0.5 text-[11px] font-semibold cursor-pointer ${
                view === 'home'
                  ? 'text-blue-700 dark:text-blue-400'
                  : 'text-slate-500 dark:text-slate-400'
              }`}
            >
              <Home className="w-4 h-4" />
              <span className="truncate max-w-[60px]">
                {tr(language, 'হোম', 'Home', 'होम')}
              </span>
            </button>

            <button
              type="button"
              onClick={() => {
                setSettingsTab('history');
                setView('settings');
              }}
              className={`flex flex-col items-center justify-center gap-0.5 text-[11px] font-semibold cursor-pointer ${
                view === 'settings' && settingsTab === 'history'
                  ? 'text-blue-700 dark:text-blue-400'
                  : 'text-slate-500 dark:text-slate-400'
              }`}
            >
              <Package className="w-4 h-4" />
              <span className="truncate max-w-[60px]">
                {tr(language, 'অর্ডার', 'Orders', 'ऑर्डर')}
              </span>
            </button>

            <button
              type="button"
              onClick={() => {
                setSettingsTab('cart_saved');
                setView('settings');
              }}
              className={`relative flex flex-col items-center justify-center gap-0.5 text-[11px] font-semibold cursor-pointer ${
                view === 'settings' && settingsTab === 'cart_saved'
                  ? 'text-blue-700 dark:text-blue-400'
                  : 'text-slate-500 dark:text-slate-400'
              }`}
            >
              <div className="relative">
                <ShoppingCart className="w-4 h-4" />
                {cartCount > 0 && (
                  <span className="absolute -top-1.5 -right-2.5 min-w-[16px] h-4 px-1 rounded-sm bg-amber-500 text-slate-950 text-[10px] font-extrabold leading-4 text-center tabular-nums">
                    {cartCount > 99 ? '99+' : cartCount}
                  </span>
                )}
              </div>
              <span className="truncate max-w-[60px]">{t(language, 'cart')}</span>
            </button>

            <button
              type="button"
              onClick={() => setView(canAccessOwnerEntry ? 'app_owner' : 'shop_owner')}
              className={`flex flex-col items-center justify-center gap-0.5 text-[11px] font-semibold cursor-pointer ${
                view === 'shop_owner' || view === 'app_owner'
                  ? 'text-blue-700 dark:text-blue-400'
                  : 'text-slate-500 dark:text-slate-400'
              }`}
            >
              <Store className="w-4 h-4" />
              <span className="truncate max-w-[64px]">
                {canAccessOwnerEntry
                  ? tr(language, 'অ্যাডমিন', 'Admin', 'एडमिन')
                  : hasOwnShop
                    ? tr(language, 'আমার দোকান', 'My Shop', 'मेरी दुकान')
                    : tr(language, 'বিক্রি করুন', 'Sell', 'बेचें')}
              </span>
            </button>

            <button
              type="button"
              onClick={() => {
                setSettingsTab('profile');
                setView('settings');
              }}
              className={`flex flex-col items-center justify-center gap-0.5 text-[11px] font-semibold cursor-pointer ${
                view === 'settings' && settingsTab !== 'history' && settingsTab !== 'cart_saved'
                  ? 'text-blue-700 dark:text-blue-400'
                  : 'text-slate-500 dark:text-slate-400'
              }`}
            >
              <UserIcon className="w-4 h-4" />
              <span className="truncate max-w-[60px]">
                {tr(language, 'অ্যাকাউন্ট', 'Account', 'अकाउंट')}
              </span>
            </button>
          </nav>

          {/* Product Quick Detail Modal */}
          <ProductDetailModal
            product={selectedModalProduct}
            shop={selectedModalProduct ? shopMap.get(selectedModalProduct.shopId) : undefined}
            coupons={allCoupons}
            couponsEnabled={config.couponsEnabled !== false}
            reviews={allReviews}
            language={language}
            isSaved={
              selectedModalProduct
                ? savedIds.has(`product:${selectedModalProduct.id}`)
                : false
            }
            onClose={() => setSelectedModalProduct(null)}
            onAddToCart={(pid, qty) => handleAddToCart(pid, qty || 1)}
            onToggleSave={(itemType, itemId) =>
              handleToggleSave(itemType, itemId, selectedModalProduct?.shopId)
            }
            onOpenShop={(shopId, productId, couponCode) => {
              setSelectedModalProduct(null);
              handleOpenShop(shopId, productId, couponCode);
            }}
          />
        </>
      )}

      {!restoringSession && configLoaded && <AppUpdateBanner language={language} />}
    </div>
  );

  if (mapsApiKey) {
    const mapsLang = ['bn', 'hi', 'ta', 'te', 'mr', 'gu', 'kn', 'ml', 'pa', 'or', 'as', 'ur', 'ne'].includes(
      language
    )
      ? language
      : 'en';
    return (
      <APIProvider
        apiKey={mapsApiKey}
        libraries={['marker']}
        language={mapsLang}
        region="IN"
      >
        {appContent}
      </APIProvider>
    );
  }

  return appContent;
}

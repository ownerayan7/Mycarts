import { apiRequest } from '../api';
import { auth } from '../firebaseConfig';

declare global {
  interface Window {
    Razorpay?: new (options: RazorpayOptions) => {
      open: () => void;
      on?: (event: string, cb: (resp: any) => void) => void;
    };
  }
}

export interface RazorpaySuccessResponse {
  razorpay_payment_id: string;
  razorpay_order_id?: string;
  razorpay_signature?: string;
}

export interface RazorpayOptions {
  key: string;
  amount: number;
  currency?: string;
  name: string;
  description?: string;
  order_id?: string;
  image?: string;
  prefill?: {
    name?: string;
    email?: string;
    contact?: string;
  };
  notes?: Record<string, string>;
  theme?: {
    color?: string;
  };
  handler: (response: RazorpaySuccessResponse) => void;
  modal?: {
    ondismiss?: () => void;
    escape?: boolean;
    backdropclose?: boolean;
  };
}

let razorpayLoadPromise: Promise<void> | null = null;

async function getFirebaseIdTokenHeader(): Promise<Record<string, string>> {
  try {
    const token = await auth.currentUser?.getIdToken();
    return token ? { Authorization: `Bearer ${token}` } : {};
  } catch {
    return {};
  }
}

export function loadRazorpayScript(): Promise<void> {
  if (typeof window === 'undefined') {
    return Promise.reject(new Error('Razorpay Checkout can only run in a browser.'));
  }
  if (window.Razorpay) return Promise.resolve();
  if (razorpayLoadPromise) return razorpayLoadPromise;

  razorpayLoadPromise = new Promise<void>((resolve, reject) => {
    const existing = document.querySelector<HTMLScriptElement>(
      'script[src="https://checkout.razorpay.com/v1/checkout.js"]'
    );
    if (existing) {
      if (window.Razorpay) {
        resolve();
        return;
      }
      existing.addEventListener('load', () => resolve(), { once: true });
      existing.addEventListener(
        'error',
        () => {
          razorpayLoadPromise = null;
          reject(new Error('Failed to load Razorpay Checkout script.'));
        },
        { once: true }
      );
      return;
    }

    const script = document.createElement('script');
    script.src = 'https://checkout.razorpay.com/v1/checkout.js';
    script.async = true;
    script.onload = () => {
      if (window.Razorpay) resolve();
      else {
        razorpayLoadPromise = null;
        reject(new Error('Razorpay SDK initialized without Razorpay constructor.'));
      }
    };
    script.onerror = () => {
      razorpayLoadPromise = null;
      reject(new Error('Could not connect to Razorpay Checkout. Please check your internet connection.'));
    };
    document.head.appendChild(script);
  });

  return razorpayLoadPromise;
}

export async function verifyServerRazorpaySignature(params: {
  scope?: 'app_owner' | 'shop';
  shopId?: string;
  keyId: string;
  orderId?: string;
  paymentId: string;
  signature?: string;
}): Promise<{ ok: boolean; verified: boolean }> {
  return apiRequest('/api/payments/razorpay/verify-signature', {
    method: 'POST',
    body: JSON.stringify(params),
  });
}

export async function openRazorpayCheckout(params: {
  keyId: string;
  amountRupees: number;
  description: string;
  orderId?: string | null;
  scope?: 'app_owner' | 'shop';
  shopId?: string;
  prefillName?: string;
  prefillEmail?: string;
  prefillContact?: string;
  notes?: Record<string, string>;
  onSuccess: (response: RazorpaySuccessResponse) => void;
  onDismiss?: () => void;
  onFailure?: (message: string) => void;
}): Promise<void> {
  const key = (params.keyId || '').trim();
  if (!key || !/^rzp_(test|live)_[A-Za-z0-9]+$/.test(key)) {
    throw new Error('Valid Razorpay Key ID (rzp_test_... or rzp_live_...) is not configured.');
  }
  if (key.startsWith('rzp_live_') && !params.orderId) {
    throw new Error(
      'Razorpay Live Checkout requires a verified Order ID. Please ensure Razorpay Key Secret is configured.'
    );
  }
  const amountPaise = Math.round(Number(params.amountRupees) * 100);
  if (!Number.isFinite(amountPaise) || amountPaise < 100) {
    throw new Error('Payment amount must be at least ₹1 for Razorpay Checkout.');
  }

  await loadRazorpayScript();
  if (!window.Razorpay) {
    throw new Error('Razorpay Checkout is unavailable. Please try again.');
  }

  const sanitizedContact = (params.prefillContact || '').replace(/\D/g, '').slice(-10);

  const rzp = new window.Razorpay({
    key,
    amount: amountPaise,
    currency: 'INR',
    name: 'Mycarts',
    description: (params.description || 'Mycarts Payment').trim().slice(0, 255),
    ...(params.orderId ? { order_id: params.orderId } : {}),
    prefill: {
      ...(params.prefillName ? { name: params.prefillName } : {}),
      ...(params.prefillEmail ? { email: params.prefillEmail } : {}),
      ...(sanitizedContact.length === 10 ? { contact: sanitizedContact } : {}),
    },
    ...(params.notes ? { notes: params.notes } : {}),
    theme: { color: '#1d4ed8' },
    handler: async (response: RazorpaySuccessResponse) => {
      if (response.razorpay_order_id && response.razorpay_signature) {
        try {
          await verifyServerRazorpaySignature({
            scope: params.scope,
            shopId: params.shopId,
            keyId: key,
            orderId: response.razorpay_order_id,
            paymentId: response.razorpay_payment_id,
            signature: response.razorpay_signature,
          });
        } catch (err: any) {
          params.onFailure?.(err?.message || 'Razorpay signature verification failed.');
          return;
        }
      }
      params.onSuccess(response);
    },
    modal: {
      ondismiss: () => params.onDismiss?.(),
    },
  });

  if (typeof rzp.on === 'function' && params.onFailure) {
    rzp.on('payment.failed', (resp: any) => {
      const msg =
        resp?.error?.description ||
        resp?.error?.reason ||
        'Razorpay payment failed. Please try again.';
      params.onFailure?.(msg);
    });
  }

  rzp.open();
}

export async function createServerRazorpayOrder(params: {
  scope?: 'app_owner' | 'shop';
  shopId?: string;
  keyId?: string;
  keySecret?: string;
  amountRupees: number;
  receipt?: string;
}): Promise<{ orderId: string | null; keyId?: string; signatureMode: 'verified' | 'client_only' }> {
  const res = await apiRequest<{
    orderId: string | null;
    keyId?: string;
    signatureMode: 'verified' | 'client_only';
  }>('/api/payments/razorpay/create-order', {
    method: 'POST',
    body: JSON.stringify(params),
  });
  return {
    orderId: res.orderId || null,
    keyId: res.keyId,
    signatureMode: res.signatureMode === 'verified' ? 'verified' : 'client_only',
  };
}

export async function testRazorpayCredentials(params: {
  scope?: 'app_owner' | 'shop';
  shopId?: string;
  keyId: string;
  keySecret?: string;
}): Promise<{
  ok: boolean;
  mode: 'live' | 'test';
  secretConfigured?: boolean;
  methods: { upi: boolean; gpay: boolean; card: boolean; netbanking: boolean };
}> {
  return apiRequest('/api/payments/razorpay/test-credentials', {
    method: 'POST',
    body: JSON.stringify(params),
  });
}

export async function configureServerRazorpay(params: {
  scope: 'app_owner' | 'shop';
  shopId?: string;
  keyId: string;
  keySecret: string;
  verifyNow?: boolean;
}): Promise<{ ok: boolean; mode: 'live' | 'test'; secretConfigured: boolean; updatedAt: string }> {
  const authHeaders = await getFirebaseIdTokenHeader();
  return apiRequest('/api/payments/razorpay/configure-server', {
    method: 'POST',
    headers: authHeaders,
    body: JSON.stringify(params),
  });
}

export async function fetchServerGatewayStatus(shopId?: string): Promise<{
  ok: boolean;
  keyId: string;
  liveMode: boolean;
  appOwnerSecretConfigured: boolean;
  envSecretConfigured: boolean;
  shopSecretConfigured: boolean;
  updatedAt: string | null;
}> {
  const qs = shopId ? `?shopId=${encodeURIComponent(shopId)}` : '';
  return apiRequest(`/api/payments/razorpay/status${qs}`);
}

export async function getServerEmailStatus(): Promise<{
  ok: boolean;
  configured: boolean;
  provider: 'resend' | 'smtp' | 'none';
  hasSmtp?: boolean;
  senderEmail: string | null;
  hasResendKey?: boolean;
  resendKeyMasked?: string | null;
  needsResendKey?: boolean;
}> {
  return apiRequest('/api/notifications/email-status');
}

export async function configureServerEmail(params: {
  smtpUser: string;
  resendKey?: string;
  emailFrom?: string;
}): Promise<{
  ok: boolean;
  configured: boolean;
  provider: 'resend' | 'smtp' | 'none';
  hasSmtp?: boolean;
  senderEmail: string;
  hasResendKey?: boolean;
  resendKeyMasked?: string | null;
  needsResendKey?: boolean;
}> {
  const authHeaders = await getFirebaseIdTokenHeader();
  return apiRequest('/api/notifications/configure-email', {
    method: 'POST',
    headers: authHeaders,
    body: JSON.stringify(params),
  });
}

export async function sendTestServerEmail(to?: string): Promise<{
  ok: boolean;
  emailSent: boolean;
  provider: 'resend' | 'smtp' | 'none';
  reason?: string;
  recipient?: string;
}> {
  const authHeaders = await getFirebaseIdTokenHeader();
  return apiRequest('/api/notifications/test-email', {
    method: 'POST',
    headers: authHeaders,
    body: JSON.stringify({ to }),
  });
}

export interface RazorpayKeyMethodsStatus {
  checked: boolean;
  upiEnabled: boolean;
  gpayEnabled: boolean;
  cardEnabled: boolean;
}

export async function fetchRazorpayKeyStatus(keyId: string): Promise<RazorpayKeyMethodsStatus> {
  const key = (keyId || '').trim();
  if (!/^rzp_(test|live)_[A-Za-z0-9]+$/.test(key)) {
    return { checked: false, upiEnabled: false, gpayEnabled: false, cardEnabled: false };
  }
  try {
    const res = await fetch(`https://api.razorpay.com/v1/methods?key_id=${encodeURIComponent(key)}`);
    if (!res.ok) {
      return { checked: false, upiEnabled: false, gpayEnabled: false, cardEnabled: false };
    }
    const data = await res.json();
    return {
      checked: true,
      upiEnabled: Boolean(data?.upi),
      gpayEnabled: Boolean(data?.gpay),
      cardEnabled: Boolean(data?.card),
    };
  } catch {
    return { checked: false, upiEnabled: false, gpayEnabled: false, cardEnabled: false };
  }
}


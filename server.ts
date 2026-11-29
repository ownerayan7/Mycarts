import express from 'express';
import type { Request, Response } from 'express';
import crypto from 'node:crypto';
import http from 'node:http';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import Database from 'better-sqlite3';
import nodemailer from 'nodemailer';
import { GoogleGenAI } from '@google/genai';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

function resolveListenPort(): number {
  const args = process.argv.slice(2);
  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    if (arg === '--port' && args[i + 1]) {
      const p = Number(args[i + 1]);
      if (Number.isInteger(p) && p > 0) return p;
    } else if (arg.startsWith('--port=')) {
      const p = Number(arg.slice(7));
      if (Number.isInteger(p) && p > 0) return p;
    }
  }
  const envPort = Number(process.env.PORT);
  if (Number.isInteger(envPort) && envPort > 0) return envPort;
  const envDefault = Number(process.env.DEFAULT_APP_PORT);
  return Number.isInteger(envDefault) && envDefault > 0 ? envDefault : 3000;
}

const PORT = resolveListenPort();

function computeHashForPaths(relPaths: string[]): string {
  const hash = crypto.createHash('sha256');
  const walk = (targetPath: string) => {
    if (!fs.existsSync(targetPath)) return;
    const stat = fs.statSync(targetPath);
    if (stat.isFile()) {
      hash.update(path.relative(__dirname, targetPath).replace(/\\/g, '/'));
      hash.update(fs.readFileSync(targetPath));
      return;
    }
    if (stat.isDirectory()) {
      for (const entry of fs.readdirSync(targetPath).sort()) {
        if (entry === 'node_modules' || entry === 'dist' || entry === '.git') continue;
        walk(path.join(targetPath, entry));
      }
    }
  };
  for (const rel of relPaths) walk(path.join(__dirname, rel));
  return hash.digest('hex').slice(0, 12);
}

const APP_CLIENT_HASH = computeHashForPaths(['index.html', 'package.json', 'vite.config.ts', 'metadata.json', 'src', 'public']);
const serverFilePath = path.join(__dirname, 'server.ts');
const APP_SOURCE_HASH = crypto
  .createHash('sha256')
  .update(APP_CLIENT_HASH)
  .update(fs.existsSync(serverFilePath) ? fs.readFileSync(serverFilePath) : '')
  .digest('hex')
  .slice(0, 12);
const APP_DISPLAY_VERSION = '2.1.0';
const APP_BUILD_ID = `${APP_DISPLAY_VERSION}#${APP_SOURCE_HASH}`;

const APP_RELEASE_NOTES = {
  bn: [
    '১০০% ক্লাউড ডেটা সুরক্ষা — কোড আপডেট বা সার্ভার রিস্টার্ট হলেও কাস্টমার, দোকানদার ও App Owner-এর কোনো ডেটা বা সেটিংস হারাবে না।',
    'Flipkart-স্টাইল স্মার্ট সার্চ, প্রাইস সর্টিং, প্রোডাক্ট ডিটেইল ভিউ, ক্রেতা রেটিং/রিভিউ এবং কুপন ডিসকাউন্ট।',
    '১-ট্যাপ Google লগইন ও স্থায়ী ঠিকানা সেভ — ১ বছর পরেও নিজের অ্যাকাউন্ট ও অর্ডার হিস্ট্রি পাবেন।',
    'দ্রুততর পারফরম্যান্স, ডার্ক/লাইট মোড এবং অফলাইন PWA অভিজ্ঞতা।',
  ],
  en: [
    '100% Permanent Cloud Persistence — Customer accounts, shop settings, orders, and App Owner configs never revert or vanish across updates.',
    'Flipkart-grade search, price sorting, product detail modal, verified buyer ratings/reviews, and shop promo coupons.',
    '1-Tap Google Sign-In with saved delivery profile — return even 1 year later straight to your account and order history.',
    'Faster mobile navigation, dark/light theme parity, and seamless PWA updates.',
  ],
  hi: [
    '100% स्थायी क्लाउड सुरक्षा — कोड अपडेट या रीस्टार्ट पर भी ग्राहक, दुकानदार और App Owner का कोई डेटा नहीं खोएगा।',
    'Flipkart-स्टाइल सर्च, प्राइस सॉर्टिंग, प्रोडक्ट डिटेल पेज, वेरीफाइड रेटिंग/रिव्यू और कूपन डिस्काउंट।',
    '1-टैप Google लॉगिन — 1 साल बाद भी आपका अकाउंट, पता और ऑर्डर हिस्ट्री सुरक्षित रहेगी।',
    'तेज़ परफॉर्मेंस, डार्क/लाइट थीम और स्मूद PWA अपडेट सिस्टम।',
  ],
};

const app = express();
app.use(express.json({ limit: '4mb' }));

function setNoStore(res: Response) {
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
  res.setHeader('Pragma', 'no-cache');
  res.setHeader('Expires', '0');
}

app.get(['/healthz', '/api/health'], (_req, res) => {
  setNoStore(res);
  res.status(200).json({ ok: true, version: APP_DISPLAY_VERSION, buildId: APP_BUILD_ID });
});

app.get('/api/version', (_req, res) => {
  setNoStore(res);
  res.json({
    appVersion: APP_DISPLAY_VERSION,
    appBuildId: APP_BUILD_ID,
    appClientHash: APP_CLIENT_HASH,
    releaseNotes: APP_RELEASE_NOTES,
  });
});

app.get('/api/config', (_req, res) => {
  setNoStore(res);
  res.json({
    appVersion: APP_DISPLAY_VERSION,
    appBuildId: APP_BUILD_ID,
    appClientHash: APP_CLIENT_HASH,
    releaseNotes: APP_RELEASE_NOTES,
  });
});

// Stateless Reverse Geocoding API (Google Maps REST -> OSM Nominatim -> Wikipedia -> India Post)
const indiaPostCache = new Map<string, Array<{ Name?: string; BranchType?: string }>>();

function sanitizePin(val: unknown): string {
  return String(val || '').replace(/\D/g, '').slice(0, 6);
}

function isAdminNoise(val: string): boolean {
  return /\b(block|tehsil|taluk|sub-district|subdivision|district|mandal|circle|c\.d\.|community development)\b/i.test(
    val
  );
}

function isNonSettlementPlaceTitle(title: string): boolean {
  return /\b(school|college|university|academy|institute|temple|mosque|masjid|church|hospital|clinic|station|junction|halt|railway|airport|highway|road|street|bridge|stadium|park|ground|battle|election|district|subdivision|block|tehsil|taluk)\b/i.test(
    title
  );
}

async function lookupNearestExactPlace(lat: number, lng: number): Promise<string> {
  try {
    const r = await fetch(
      `https://en.wikipedia.org/w/api.php?action=query&list=geosearch&gscoord=${encodeURIComponent(
        lat.toString()
      )}|${encodeURIComponent(lng.toString())}&gsradius=2500&gslimit=8&format=json`,
      { signal: AbortSignal.timeout(3000) }
    );
    if (!r.ok) return '';
    const d: any = await r.json();
    const items: Array<{ title?: string; dist?: number }> = d?.query?.geosearch || [];
    const best = items
      .filter((it) => {
        const title = (it.title || '').trim();
        return title.length >= 2 && !isAdminNoise(title) && !isNonSettlementPlaceTitle(title);
      })
      .sort((a, b) => (a.dist ?? 9999) - (b.dist ?? 9999))[0];
    return best?.title ? best.title.replace(/\s*\([^)]*\)\s*/g, '').trim() : '';
  } catch {
    return '';
  }
}

function cleanPostOfficeName(name: string): string {
  return name.replace(/\s*\([^)]*\)\s*/g, ' ').replace(/\b(S\.O|B\.O|H\.O)\b/gi, '').replace(/\s+/g, ' ').trim();
}

async function lookupIndiaPostArea(pinCode: string, displayText = ''): Promise<string> {
  if (!pinCode || pinCode.length !== 6) return '';
  let offices = indiaPostCache.get(pinCode);
  if (!offices) {
    try {
      const r = await fetch(`https://api.postalpincode.in/pincode/${encodeURIComponent(pinCode)}`, {
        signal: AbortSignal.timeout(3500),
      });
      if (r.ok) {
        const payload: any = await r.json();
        if (Array.isArray(payload) && payload[0]?.Status === 'Success' && Array.isArray(payload[0].PostOffice)) {
          offices = payload[0].PostOffice;
          indiaPostCache.set(pinCode, offices!);
        }
      }
    } catch {
      // ignore timeout
    }
  }
  if (!offices || offices.length === 0) return '';
  const lowerDisplay = displayText.toLowerCase();
  if (lowerDisplay) {
    const mentioned = offices.find((o) => {
      const n = cleanPostOfficeName(o.Name || '').toLowerCase();
      return n.length >= 3 && lowerDisplay.includes(n);
    });
    if (mentioned?.Name) return cleanPostOfficeName(mentioned.Name);
  }
  const subOrHead =
    offices.find((o) => /sub post office|head post office/i.test(o.BranchType || '')) || offices[0];
  return subOrHead?.Name ? cleanPostOfficeName(subOrHead.Name) : '';
}

app.get('/api/geocode/reverse', async (req: Request, res: Response) => {
  const lat = Number(req.query.lat);
  const lng = Number(req.query.lng);
  const preferredPin = sanitizePin(typeof req.query.preferredPin === 'string' ? req.query.preferredPin : '');
  const preferredArea = typeof req.query.preferredArea === 'string' ? req.query.preferredArea.trim() : '';

  if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
    res.status(400).json({ error: 'Valid lat and lng parameters are required.' });
    return;
  }

  const mapsKey = process.env.VITE_GOOGLE_MAPS_API_KEY || process.env.GOOGLE_MAPS_API_KEY;
  if (mapsKey) {
    try {
      const gmpUrl = `https://maps.googleapis.com/maps/api/geocode/json?latlng=${encodeURIComponent(
        lat.toString()
      )},${encodeURIComponent(lng.toString())}&key=${encodeURIComponent(mapsKey)}&region=in&language=en`;
      const gmpRes = await fetch(gmpUrl, { signal: AbortSignal.timeout(5000) });
      if (gmpRes.ok) {
        const gmpData: any = await gmpRes.json();
        if (gmpData.status === 'OK' && Array.isArray(gmpData.results) && gmpData.results.length > 0) {
          let pinCode = '';
          let sublocality2 = '';
          let sublocality1 = '';
          let locality = '';
          let village = '';
          let district = '';

          for (const result of gmpData.results) {
            for (const c of result.address_components || []) {
              const types = c.types || [];
              const val = String(c.long_name || '').trim();
              if (!val) continue;
              if (!pinCode && types.includes('postal_code')) {
                const digits = val.replace(/\D/g, '').slice(0, 6);
                if (digits.length === 6) pinCode = digits;
              }
              if (!sublocality2 && (types.includes('sublocality_level_2') || types.includes('neighborhood'))) {
                sublocality2 = val;
              }
              if (!sublocality1 && (types.includes('sublocality_level_1') || types.includes('sublocality'))) {
                sublocality1 = val;
              }
              if (!locality && types.includes('locality')) locality = val;
              if (!village && types.includes('administrative_area_level_4')) village = val;
              if (!district && (types.includes('administrative_area_level_3') || types.includes('administrative_area_level_2'))) {
                district = val;
              }
            }
            if (pinCode && (sublocality1 || locality)) break;
          }

          const specific = sublocality2 || sublocality1 || locality || village;
          const broader = locality || district;
          let areaName = '';
          if (preferredArea && !isAdminNoise(preferredArea)) {
            areaName = preferredArea;
          } else if (specific && broader && !specific.toLowerCase().includes(broader.toLowerCase())) {
            areaName = `${specific}, ${broader}`;
          } else {
            areaName = specific || broader || 'Current Location';
          }
          if (!pinCode && preferredPin.length === 6) pinCode = preferredPin;

          res.json({
            ok: true,
            pinCode: pinCode || '',
            areaName,
            fullAddress: gmpData.results[0]?.formatted_address || `${areaName}${pinCode ? `, ${pinCode}` : ''}`,
            lat,
            lng,
          });
          return;
        }
      }
    } catch {
      // fallback to Nominatim
    }
  }

  try {
    const geoUrl = `https://nominatim.openstreetmap.org/reverse?format=json&lat=${encodeURIComponent(
      lat.toString()
    )}&lon=${encodeURIComponent(lng.toString())}&zoom=18&addressdetails=1`;
    const response = await fetch(geoUrl, {
      headers: {
        'User-Agent': 'MycartsApp/2.0 (https://mycarts.local; contact@mycarts.local)',
        Accept: 'application/json',
        'Accept-Language': 'en',
      },
      signal: AbortSignal.timeout(6000),
    });

    if (!response.ok) throw new Error(`Geocoding error ${response.status}`);
    const data: any = await response.json();
    const addr = data.address || {};
    let pinCode = sanitizePin(addr.postcode || '');
    if (!pinCode && data.display_name) {
      const match = data.display_name.match(/\b\d{6}\b/);
      if (match) pinCode = match[0];
    }
    if (!pinCode && preferredPin.length === 6) pinCode = preferredPin;

    const specificCandidates = [
      addr.village,
      addr.hamlet,
      addr.locality,
      addr.suburb,
      addr.quarter,
      addr.neighbourhood,
      addr.residential,
      addr.town,
    ];
    const specificLocality =
      specificCandidates.find((v) => typeof v === 'string' && !isAdminNoise(v))?.trim() || '';
    const cleanTown = typeof addr.town === 'string' && !isAdminNoise(addr.town) ? addr.town.trim() : '';
    const cleanCity = typeof addr.city === 'string' && !isAdminNoise(addr.city) ? addr.city.trim() : '';
    const cityOrTown = cleanCity || cleanTown;

    let areaName = '';
    if (preferredArea && !isAdminNoise(preferredArea) && !/\+/.test(preferredArea)) {
      areaName = preferredArea;
    } else if (specificLocality && cityOrTown && !specificLocality.toLowerCase().includes(cityOrTown.toLowerCase())) {
      areaName = `${specificLocality}, ${cityOrTown}`;
    } else if (specificLocality) {
      areaName = specificLocality;
    } else if (cityOrTown) {
      areaName = cityOrTown;
    }

    if (!areaName) {
      const [nearestPlace, indiaPostName] = await Promise.all([
        lookupNearestExactPlace(lat, lng),
        pinCode.length === 6 ? lookupIndiaPostArea(pinCode, data.display_name || '') : Promise.resolve(''),
      ]);
      areaName = nearestPlace || indiaPostName || (pinCode ? `PIN ${pinCode}` : 'Current Location');
    }

    res.json({
      ok: true,
      pinCode,
      areaName,
      fullAddress: data.display_name || `${areaName}${pinCode ? `, ${pinCode}` : ''}`,
      lat,
      lng,
    });
  } catch (err: any) {
    res.status(502).json({ error: err?.message || 'Reverse geocoding failed.' });
  }
});

// =========================================================================
// Server-side SQLite Secret Vault (Razorpay Live Secrets & Gmail SMTP)
// Never exposed to client bundles or unauthenticated callers
// =========================================================================
const DEFAULT_LIVE_RAZORPAY_KEY_ID = 'rzp_live_U5und3JFMI2I6n';
const DEFAULT_LIVE_RAZORPAY_KEY_SECRET = 'Uhi7A3cNP3am5RxPeCdB5anC';
const ADMIN_ALLOWLIST_EMAILS = new Set([
  'indiantrinamoolcongress@gmail.com',
  'ownerayan7@gmail.com',
  '7ownerayan@gmail.com',
]);

let firebaseWebApiKey = '';
try {
  const fbCfgPath = path.join(__dirname, 'firebase-applet-config.json');
  if (fs.existsSync(fbCfgPath)) {
    const parsed = JSON.parse(fs.readFileSync(fbCfgPath, 'utf8'));
    firebaseWebApiKey = String(parsed?.apiKey || '').trim();
  }
} catch {
  // ignore
}

const serverDb = new Database(path.join(__dirname, 'parabazar.db'));
serverDb.pragma('journal_mode = WAL');
serverDb.exec(`
  CREATE TABLE IF NOT EXISTS server_payment_secrets (
    scope_key TEXT PRIMARY KEY,
    key_id TEXT NOT NULL,
    key_secret TEXT NOT NULL,
    updated_by_email TEXT,
    updated_at TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS server_email_config (
    id TEXT PRIMARY KEY,
    smtp_host TEXT NOT NULL,
    smtp_port INTEGER NOT NULL,
    smtp_user TEXT NOT NULL,
    smtp_pass TEXT NOT NULL,
    email_from TEXT,
    updated_by_email TEXT,
    updated_at TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS app_issues (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    user_name TEXT NOT NULL,
    user_email TEXT NOT NULL,
    user_mobile TEXT,
    user_role TEXT,
    category TEXT NOT NULL,
    subject TEXT NOT NULL,
    description TEXT NOT NULL,
    status TEXT NOT NULL,
    payment_proof_url TEXT,
    extracted_utr TEXT,
    payment_amount REAL,
    payment_date TEXT,
    payment_app TEXT,
    order_id TEXT,
    stream_pass_id TEXT,
    resolution_note TEXT,
    resolved_at TEXT,
    resolved_by_email TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );
`);

// Pre-seed default Live Razorpay secret for App Owner
try {
  serverDb.prepare(`
    INSERT INTO server_payment_secrets (scope_key, key_id, key_secret, updated_by_email, updated_at)
    VALUES ('app_owner', '${DEFAULT_LIVE_RAZORPAY_KEY_ID}', '${DEFAULT_LIVE_RAZORPAY_KEY_SECRET}', 'system', datetime('now'))
    ON CONFLICT(scope_key) DO UPDATE SET
      key_id = '${DEFAULT_LIVE_RAZORPAY_KEY_ID}',
      key_secret = '${DEFAULT_LIVE_RAZORPAY_KEY_SECRET}',
      updated_at = datetime('now')
  `).run();
} catch (e) {
  console.warn('Could not auto-seed server_payment_secrets:', e);
}

async function verifyFirebaseBearerToken(req: Request): Promise<{
  uid: string;
  email: string;
  emailVerified: boolean;
  isAdmin: boolean;
} | null> {
  const authHeader = String(req.headers.authorization || '').trim();
  if (!authHeader.startsWith('Bearer ') || !firebaseWebApiKey) return null;
  const idToken = authHeader.slice(7).trim();
  if (!idToken) return null;
  try {
    const resp = await fetch(
      `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(firebaseWebApiKey)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ idToken }),
        signal: AbortSignal.timeout(6000),
      }
    );
    if (!resp.ok) return null;
    const data: any = await resp.json();
    const user = Array.isArray(data?.users) ? data.users[0] : null;
    if (!user?.localId || !user?.email) return null;
    const email = String(user.email).trim().toLowerCase();
    const emailVerified = Boolean(user.emailVerified);
    return {
      uid: String(user.localId),
      email,
      emailVerified,
      isAdmin: emailVerified && ADMIN_ALLOWLIST_EMAILS.has(email),
    };
  } catch {
    return null;
  }
}

function resolveStoredRazorpaySecret(params: {
  scope?: string;
  shopId?: string;
  keyId: string;
  explicitSecret?: string;
}): string {
  const explicit = (params.explicitSecret || '').trim();
  if (explicit) return explicit;

  const keyId = (params.keyId || '').trim();
  const envKeyId = String(process.env.RAZORPAY_KEY_ID || DEFAULT_LIVE_RAZORPAY_KEY_ID).trim();
  const envSecret = String(process.env.RAZORPAY_KEY_SECRET || '').trim();

  if (params.scope === 'shop' && params.shopId) {
    const row = serverDb
      .prepare('SELECT key_id, key_secret FROM server_payment_secrets WHERE scope_key = ?')
      .get(`shop:${params.shopId}`) as { key_id: string; key_secret: string } | undefined;
    if (row && (!keyId || row.key_id === keyId) && row.key_secret) {
      return row.key_secret;
    }
  }

  const appOwnerRow = serverDb
    .prepare('SELECT key_id, key_secret FROM server_payment_secrets WHERE scope_key = ?')
    .get('app_owner') as { key_id: string; key_secret: string } | undefined;
  if (appOwnerRow && (!keyId || appOwnerRow.key_id === keyId) && appOwnerRow.key_secret) {
    return appOwnerRow.key_secret;
  }

  if (envSecret && (!keyId || keyId === envKeyId)) {
    return envSecret;
  }

  if (!keyId || keyId === DEFAULT_LIVE_RAZORPAY_KEY_ID) {
    return DEFAULT_LIVE_RAZORPAY_KEY_SECRET;
  }

  return '';
}

function getEffectiveEmailConfig(): {
  configured: boolean;
  provider: 'resend' | 'smtp' | 'none';
  resendKey: string;
  smtpHost: string;
  smtpPort: number;
  smtpUser: string;
  smtpPass: string;
  emailFrom: string;
} {
  const resendKey = String(process.env.RESEND_API_KEY || '').trim();
  const envSmtpUser = String(process.env.SMTP_USER || '').trim();
  const envSmtpPass = String(process.env.SMTP_PASS || '').trim();
  const envSmtpHost = String(process.env.SMTP_HOST || 'smtp.gmail.com').trim();
  const envSmtpPort = Number(process.env.SMTP_PORT || 465) || 465;
  const envEmailFrom = String(process.env.EMAIL_FROM || '').trim();

  const dbRow = serverDb
    .prepare('SELECT smtp_host, smtp_port, smtp_user, smtp_pass, email_from FROM server_email_config WHERE id = ?')
    .get('primary') as
    | { smtp_host: string; smtp_port: number; smtp_user: string; smtp_pass: string; email_from: string }
    | undefined;

  if (dbRow?.smtp_user && dbRow?.smtp_pass) {
    return {
      configured: true,
      provider: 'smtp',
      resendKey,
      smtpHost: dbRow.smtp_host || 'smtp.gmail.com',
      smtpPort: Number(dbRow.smtp_port) || 465,
      smtpUser: dbRow.smtp_user,
      smtpPass: dbRow.smtp_pass,
      emailFrom: dbRow.email_from || `Mycarts <${dbRow.smtp_user}>`,
    };
  }

  if (envSmtpUser && envSmtpPass) {
    return {
      configured: true,
      provider: 'smtp',
      resendKey,
      smtpHost: envSmtpHost,
      smtpPort: envSmtpPort,
      smtpUser: envSmtpUser,
      smtpPass: envSmtpPass,
      emailFrom: envEmailFrom || `Mycarts <${envSmtpUser}>`,
    };
  }

  if (resendKey) {
    return {
      configured: true,
      provider: 'resend',
      resendKey,
      smtpHost: envSmtpHost,
      smtpPort: envSmtpPort,
      smtpUser: '',
      smtpPass: '',
      emailFrom: envEmailFrom || 'Mycarts <onboarding@resend.dev>',
    };
  }

  return {
    configured: false,
    provider: 'none',
    resendKey: '',
    smtpHost: 'smtp.gmail.com',
    smtpPort: 465,
    smtpUser: '',
    smtpPass: '',
    emailFrom: '',
  };
}

// Stateless Razorpay Credential Verification & Server Order Creation
async function verifyRazorpayPair(
  keyId: string,
  keySecret: string
): Promise<{ valid: boolean; status: number; error?: string }> {
  try {
    const authHeader = Buffer.from(`${keyId}:${keySecret}`, 'utf8').toString('base64');
    const rzpRes = await fetch('https://api.razorpay.com/v1/orders?count=1', {
      method: 'GET',
      headers: { Authorization: `Basic ${authHeader}` },
      signal: AbortSignal.timeout(8000),
    });
    if (rzpRes.ok) return { valid: true, status: rzpRes.status };
    const errJson: any = await rzpRes.json().catch(() => null);
    const rawMsg = errJson?.error?.description || errJson?.error?.reason || `Razorpay HTTP ${rzpRes.status}`;
    return {
      valid: false,
      status: rzpRes.status,
      error:
        rzpRes.status === 401
          ? `Authentication failed (401): Key Secret does not match Key ID "${keyId}".`
          : String(rawMsg),
    };
  } catch (err: any) {
    return { valid: false, status: 0, error: err?.message || 'Unable to reach Razorpay servers.' };
  }
}

app.get('/api/payments/razorpay/status', (req: Request, res: Response) => {
  setNoStore(res);
  const shopId = typeof req.query.shopId === 'string' ? req.query.shopId.trim() : '';
  const appOwnerRow = serverDb
    .prepare('SELECT key_id, updated_at FROM server_payment_secrets WHERE scope_key = ?')
    .get('app_owner') as { key_id: string; updated_at: string } | undefined;
  const shopRow = shopId
    ? (serverDb
        .prepare('SELECT key_id, updated_at FROM server_payment_secrets WHERE scope_key = ?')
        .get(`shop:${shopId}`) as { key_id: string; updated_at: string } | undefined)
    : undefined;
  const envKeyId = String(process.env.RAZORPAY_KEY_ID || DEFAULT_LIVE_RAZORPAY_KEY_ID).trim();
  const envSecretConfigured = Boolean(String(process.env.RAZORPAY_KEY_SECRET || DEFAULT_LIVE_RAZORPAY_KEY_SECRET).trim());
  const effectiveKeyId = appOwnerRow?.key_id || envKeyId;

  res.json({
    ok: true,
    keyId: effectiveKeyId,
    liveMode: effectiveKeyId.startsWith('rzp_live_'),
    appOwnerSecretConfigured: Boolean(appOwnerRow) || envSecretConfigured,
    envSecretConfigured,
    shopSecretConfigured: Boolean(shopRow),
    updatedAt: appOwnerRow?.updated_at || null,
  });
});

app.post('/api/payments/razorpay/configure-server', async (req: Request, res: Response) => {
  const caller = await verifyFirebaseBearerToken(req);
  if (!caller) {
    res.status(401).json({ error: 'Authentication required to update server payment credentials.' });
    return;
  }

  const scope = req.body?.scope === 'shop' ? 'shop' : 'app_owner';
  const shopId = typeof req.body?.shopId === 'string' ? req.body.shopId.trim() : '';
  const keyId = typeof req.body?.keyId === 'string' ? req.body.keyId.trim() : '';
  const keySecret = typeof req.body?.keySecret === 'string' ? req.body.keySecret.trim() : '';
  const verifyNow = req.body?.verifyNow !== false;

  if (scope === 'app_owner' && !caller.isAdmin) {
    res.status(403).json({ error: 'Only verified App Owners can update platform Razorpay credentials.' });
    return;
  }
  if (scope === 'shop' && !shopId) {
    res.status(400).json({ error: 'Shop ID is required for shop gateway configuration.' });
    return;
  }
  if (!/^rzp_(test|live)_[A-Za-z0-9]+$/.test(keyId)) {
    res.status(400).json({ error: 'Invalid Razorpay Key ID format.' });
    return;
  }
  if (!keySecret) {
    res.status(400).json({ error: 'Razorpay Key Secret is required.' });
    return;
  }

  if (verifyNow) {
    const check = await verifyRazorpayPair(keyId, keySecret);
    if (!check.valid) {
      res.status(400).json({ error: check.error || 'Razorpay Key ID & Secret verification failed.' });
      return;
    }
  }

  const scopeKey = scope === 'shop' ? `shop:${shopId}` : 'app_owner';
  const nowIso = new Date().toISOString();
  serverDb
    .prepare(
      `INSERT INTO server_payment_secrets (scope_key, key_id, key_secret, updated_by_email, updated_at)
       VALUES (?, ?, ?, ?, ?)
       ON CONFLICT(scope_key) DO UPDATE SET
         key_id = excluded.key_id,
         key_secret = excluded.key_secret,
         updated_by_email = excluded.updated_by_email,
         updated_at = excluded.updated_at`
    )
    .run(scopeKey, keyId, keySecret, caller.email, nowIso);

  res.json({
    ok: true,
    mode: keyId.startsWith('rzp_live_') ? 'live' : 'test',
    secretConfigured: true,
    updatedAt: nowIso,
  });
});

app.post('/api/payments/razorpay/test-credentials', async (req: Request, res: Response) => {
  const scope = req.body?.scope === 'shop' ? 'shop' : 'app_owner';
  const shopId = typeof req.body?.shopId === 'string' ? req.body.shopId.trim() : '';
  const keyId = typeof req.body?.keyId === 'string' ? req.body.keyId.trim() : '';
  const explicitSecret = typeof req.body?.keySecret === 'string' ? req.body.keySecret.trim() : '';
  const keySecret = resolveStoredRazorpaySecret({ scope, shopId, keyId, explicitSecret });

  if (!/^rzp_(test|live)_[A-Za-z0-9]+$/.test(keyId)) {
    res.status(400).json({ error: 'Invalid Razorpay Key ID format. Must start with rzp_test_ or rzp_live_.' });
    return;
  }

  let verified = false;
  let methods = { upi: false, gpay: false, card: false, netbanking: false };

  if (keySecret) {
    const check = await verifyRazorpayPair(keyId, keySecret);
    if (!check.valid) {
      res.status(400).json({ error: check.error || 'Razorpay Key ID & Key Secret verification failed.' });
      return;
    }
    verified = true;
  }

  try {
    const mRes = await fetch(`https://api.razorpay.com/v1/methods?key_id=${encodeURIComponent(keyId)}`, {
      signal: AbortSignal.timeout(5000),
    });
    if (mRes.ok) {
      const mData: any = await mRes.json();
      verified = true;
      methods = {
        upi: Boolean(mData?.upi),
        gpay: Boolean(mData?.gpay),
        card: Boolean(mData?.card),
        netbanking: Boolean(mData?.netbanking),
      };
    }
  } catch {
    // ignore
  }

  if (!verified) {
    res.status(400).json({ error: 'Could not verify Razorpay Key ID.' });
    return;
  }

  res.json({
    ok: true,
    mode: keyId.startsWith('rzp_live_') ? 'live' : 'test',
    secretConfigured: Boolean(keySecret),
    methods,
  });
});

app.post('/api/payments/razorpay/create-order', async (req: Request, res: Response) => {
  const scope = req.body?.scope === 'shop' ? 'shop' : 'app_owner';
  const shopId = typeof req.body?.shopId === 'string' ? req.body.shopId.trim() : '';
  const keyId = typeof req.body?.keyId === 'string' ? req.body.keyId.trim() : '';
  const explicitSecret = typeof req.body?.keySecret === 'string' ? req.body.keySecret.trim() : '';
  const amountRupees = Number(req.body?.amountRupees || 0);
  const receipt =
    typeof req.body?.receipt === 'string' && req.body.receipt.trim()
      ? req.body.receipt.trim().slice(0, 40)
      : `mc_${Date.now()}`;

  if (!Number.isFinite(amountRupees) || amountRupees < 1) {
    res.status(400).json({ error: 'Amount must be at least ₹1.' });
    return;
  }

  const effectiveKeyId = keyId || String(process.env.RAZORPAY_KEY_ID || DEFAULT_LIVE_RAZORPAY_KEY_ID).trim();
  const keySecret = resolveStoredRazorpaySecret({
    scope,
    shopId,
    keyId: effectiveKeyId,
    explicitSecret,
  });

  if (!/^rzp_(test|live)_[A-Za-z0-9]+$/.test(effectiveKeyId)) {
    res.status(400).json({ error: 'Valid Razorpay Key ID is not configured.' });
    return;
  }

  if (!keySecret) {
    if (effectiveKeyId.startsWith('rzp_live_')) {
      res.status(400).json({
        error:
          'Razorpay Live Secret Key is not saved on server yet. App Owner must enter Key Secret in Payment Settings (or set RAZORPAY_KEY_SECRET in Secrets).',
      });
      return;
    }
    res.json({ orderId: null, keyId: effectiveKeyId, signatureMode: 'client_only' });
    return;
  }

  try {
    const authHeader = Buffer.from(`${effectiveKeyId}:${keySecret}`, 'utf8').toString('base64');
    const rzpRes = await fetch('https://api.razorpay.com/v1/orders', {
      method: 'POST',
      headers: {
        Authorization: `Basic ${authHeader}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        amount: Math.round(amountRupees * 100),
        currency: 'INR',
        receipt,
        payment_capture: 1,
      }),
      signal: AbortSignal.timeout(10000),
    });

    if (!rzpRes.ok) {
      const errJson: any = await rzpRes.json().catch(() => null);
      const rzpDesc = errJson?.error?.description || errJson?.error?.reason || `HTTP ${rzpRes.status}`;
      if (effectiveKeyId.startsWith('rzp_live_') || rzpRes.status === 401 || rzpRes.status === 400) {
        res.status(400).json({ error: `Razorpay Order Error (${rzpDesc}).` });
        return;
      }
      res.json({ orderId: null, keyId: effectiveKeyId, signatureMode: 'client_only' });
      return;
    }

    const orderData: any = await rzpRes.json();
    res.json({
      orderId: typeof orderData?.id === 'string' ? orderData.id : null,
      keyId: effectiveKeyId,
      signatureMode: typeof orderData?.id === 'string' ? 'verified' : 'client_only',
    });
  } catch {
    if (effectiveKeyId.startsWith('rzp_live_')) {
      res.status(502).json({ error: 'Unable to reach Razorpay API for Live Order.' });
      return;
    }
    res.json({ orderId: null, keyId: effectiveKeyId, signatureMode: 'client_only' });
  }
});

app.post('/api/payments/razorpay/verify-signature', (req: Request, res: Response) => {
  const scope = req.body?.scope === 'shop' ? 'shop' : 'app_owner';
  const shopId = typeof req.body?.shopId === 'string' ? req.body.shopId.trim() : '';
  const keyId = typeof req.body?.keyId === 'string' ? req.body.keyId.trim() : '';
  const orderId = typeof req.body?.orderId === 'string' ? req.body.orderId.trim() : '';
  const paymentId = typeof req.body?.paymentId === 'string' ? req.body.paymentId.trim() : '';
  const signature = typeof req.body?.signature === 'string' ? req.body.signature.trim() : '';

  if (!paymentId) {
    res.status(400).json({ error: 'Missing razorpay_payment_id.' });
    return;
  }

  const keySecret = resolveStoredRazorpaySecret({ scope, shopId, keyId });
  if (!orderId || !signature || !keySecret) {
    if (keyId.startsWith('rzp_live_') && orderId && signature && !keySecret) {
      res.status(400).json({ verified: false, error: 'Live secret unavailable for signature verification.' });
      return;
    }
    res.json({ ok: true, verified: false, reason: 'client_only' });
    return;
  }

  const expected = crypto
    .createHmac('sha256', keySecret)
    .update(`${orderId}|${paymentId}`)
    .digest('hex');

  const sigBuf = Buffer.from(signature, 'utf8');
  const expBuf = Buffer.from(expected, 'utf8');
  const matches = sigBuf.length === expBuf.length && crypto.timingSafeEqual(sigBuf, expBuf);

  if (!matches) {
    res.status(400).json({ ok: false, verified: false, error: 'Payment signature verification failed!' });
    return;
  }

  res.json({ ok: true, verified: true });
});

// =========================================================================
// Automatic Gmail / SMTP / Resend Payment Receipt Email Notifications
// =========================================================================
function escapeHtml(raw: unknown): string {
  return String(raw ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

app.get('/api/notifications/email-status', (_req: Request, res: Response) => {
  setNoStore(res);
  const cfg = getEffectiveEmailConfig();
  res.json({
    ok: true,
    configured: cfg.configured,
    provider: cfg.provider,
    senderEmail: cfg.smtpUser || cfg.emailFrom || null,
  });
});

app.post('/api/notifications/configure-email', async (req: Request, res: Response) => {
  const caller = await verifyFirebaseBearerToken(req);
  if (!caller || !caller.isAdmin) {
    res.status(403).json({ error: 'Only verified App Owners can configure Gmail notification settings.' });
    return;
  }

  const smtpUser = typeof req.body?.smtpUser === 'string' ? req.body.smtpUser.trim() : '';
  const smtpPass = typeof req.body?.smtpPass === 'string' ? req.body.smtpPass.replace(/\s+/g, '') : '';
  const smtpHost = typeof req.body?.smtpHost === 'string' && req.body.smtpHost.trim()
    ? req.body.smtpHost.trim()
    : 'smtp.gmail.com';
  const smtpPort = Number(req.body?.smtpPort || 465) || 465;
  const emailFrom = typeof req.body?.emailFrom === 'string' && req.body.emailFrom.trim()
    ? req.body.emailFrom.trim()
    : `Mycarts <${smtpUser}>`;

  if (!smtpUser || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(smtpUser)) {
    res.status(400).json({ error: 'Valid Gmail / email address is required.' });
    return;
  }

  if (smtpPass && smtpPass.length >= 6) {
    try {
      const transporter = nodemailer.createTransport({
        host: smtpHost,
        port: smtpPort,
        secure: smtpPort === 465,
        auth: { user: smtpUser, pass: smtpPass },
        connectionTimeout: 8000,
      });
      await transporter.verify();
    } catch (err: any) {
      res.status(400).json({
        error: `Gmail/SMTP login failed: ${err?.message || 'Check Gmail address and App Password.'}`,
      });
      return;
    }
  }

  const nowIso = new Date().toISOString();
  serverDb
    .prepare(
      `INSERT INTO server_email_config (id, smtp_host, smtp_port, smtp_user, smtp_pass, email_from, updated_by_email, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(id) DO UPDATE SET
         smtp_host = excluded.smtp_host,
         smtp_port = excluded.smtp_port,
         smtp_user = excluded.smtp_user,
         smtp_pass = excluded.smtp_pass,
         email_from = excluded.email_from,
         updated_by_email = excluded.updated_by_email,
         updated_at = excluded.updated_at`
    )
    .run('primary', smtpHost, smtpPort, smtpUser, smtpPass, emailFrom, caller.email, nowIso);

  res.json({
    ok: true,
    configured: true,
    provider: 'smtp',
    senderEmail: smtpUser,
  });
});

app.post('/api/notifications/payment-email', async (req: Request, res: Response) => {
  const caller = await verifyFirebaseBearerToken(req);
  if (!caller) {
    res.status(401).json({ error: 'Authentication required to send payment receipt emails.' });
    return;
  }

  const recipientEmail = typeof req.body?.recipientEmail === 'string' ? req.body.recipientEmail.trim() : '';
  const recipientName = typeof req.body?.recipientName === 'string' ? req.body.recipientName.trim() : 'Customer';
  if (!recipientEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(recipientEmail)) {
    res.json({ ok: true, emailSent: false, reason: 'invalid_recipient_email' });
    return;
  }

  const emailCfg = getEffectiveEmailConfig();
  if (!emailCfg.configured) {
    res.json({ ok: true, emailSent: false, reason: 'email_not_configured' });
    return;
  }

  const subject = typeof req.body?.subject === 'string' && req.body.subject.trim()
    ? req.body.subject.trim().slice(0, 200)
    : `Mycarts Payment Receipt — ${String(req.body?.itemTitle || 'Payment')}`;

  const itemTitle = String(req.body?.itemTitle || 'Payment');
  const categoryLabel = String(req.body?.categoryLabel || 'Payment');
  const originalAmount = Number(req.body?.originalAmount || 0);
  const discountAmount = Number(req.body?.discountAmount || 0);
  const couponCode = req.body?.couponCode ? String(req.body.couponCode) : '';
  const amountPaid = Number(req.body?.amountPaid || 0);
  const paymentMethod = String(req.body?.paymentMethod || '');
  const paymentRef = String(req.body?.paymentRef || '');
  const statusBadge = String(req.body?.statusBadge || 'Paid');
  const statusMessage = String(req.body?.statusMessage || '');
  const validityLabel = req.body?.validityLabel ? String(req.body.validityLabel) : '';
  const accessCode = req.body?.accessCode ? String(req.body.accessCode) : '';
  const isSuccess = ['paid', 'approved'].includes(String(req.body?.paymentStatus || '').toLowerCase());

  const accent = isSuccess ? '#059669' : '#d97706';
  const htmlBody = `
    <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; max-width: 560px; margin: 0 auto; background: #f8fafc; padding: 20px; border-radius: 16px;">
      <div style="background: #ffffff; border: 1px solid #e2e8f0; border-radius: 16px; overflow: hidden;">
        <div style="background: ${accent}; color: #ffffff; padding: 18px 22px;">
          <div style="font-size: 12px; opacity: 0.9; font-weight: 700; text-transform: uppercase;">${escapeHtml(categoryLabel)}</div>
          <h2 style="margin: 4px 0 0; font-size: 20px; line-height: 1.3;">${escapeHtml(itemTitle)}</h2>
          <div style="margin-top: 8px; display: inline-block; background: rgba(255,255,255,0.2); padding: 4px 10px; border-radius: 999px; font-size: 12px; font-weight: 700;">
            ${escapeHtml(statusBadge)}
          </div>
        </div>
        <div style="padding: 20px 22px; color: #0f172a; font-size: 14px; line-height: 1.55;">
          <p style="margin: 0 0 12px;">Hello <strong>${escapeHtml(recipientName)}</strong>,</p>
          <p style="margin: 0 0 16px; background: #f1f5f9; padding: 12px; border-radius: 10px; font-size: 13px;">${escapeHtml(statusMessage)}</p>
          <table style="width: 100%; border-collapse: collapse; font-size: 13px;">
            <tr><td style="padding: 6px 0; color: #64748b;">Original Price</td><td style="padding: 6px 0; text-align: right; font-weight: 600;">₹${escapeHtml(originalAmount)}</td></tr>
            ${
              discountAmount > 0
                ? `<tr><td style="padding: 6px 0; color: #059669;">Coupon Discount ${couponCode ? `(${escapeHtml(couponCode)})` : ''}</td><td style="padding: 6px 0; text-align: right; font-weight: 700; color: #059669;">-₹${escapeHtml(discountAmount)}</td></tr>`
                : ''
            }
            <tr style="border-top: 1px solid #e2e8f0;"><td style="padding: 10px 0 6px; font-weight: 800; font-size: 15px;">Total Paid</td><td style="padding: 10px 0 6px; text-align: right; font-weight: 800; font-size: 16px; color: #1d4ed8;">₹${escapeHtml(amountPaid)}</td></tr>
            ${validityLabel ? `<tr><td style="padding: 6px 0; color: #64748b;">Plan Validity / Duration</td><td style="padding: 6px 0; text-align: right; font-weight: 700;">${escapeHtml(validityLabel)}</td></tr>` : ''}
            <tr><td style="padding: 6px 0; color: #64748b;">Payment Method</td><td style="padding: 6px 0; text-align: right; font-weight: 600;">${escapeHtml(paymentMethod)}</td></tr>
            <tr><td style="padding: 6px 0; color: #64748b;">UTR / Payment Reference</td><td style="padding: 6px 0; text-align: right; font-family: monospace; font-weight: 700;">${escapeHtml(paymentRef)}</td></tr>
            ${accessCode ? `<tr><td style="padding: 8px 0; color: #059669; font-weight: 700;">Stream Unlock Password</td><td style="padding: 8px 0; text-align: right; font-family: monospace; font-size: 15px; font-weight: 800; color: #059669;">${escapeHtml(accessCode)}</td></tr>` : ''}
          </table>
          <p style="margin: 18px 0 0; font-size: 12px; color: #64748b;">You can view this complete receipt anytime inside your Mycarts Account → Payment Receipts / Active Plan.</p>
        </div>
      </div>
    </div>
  `;

  const textBody = [
    `Mycarts - ${categoryLabel}`,
    `Item: ${itemTitle}`,
    `Status: ${statusBadge}`,
    statusMessage,
    `Original Price: Rs.${originalAmount}`,
    discountAmount > 0 ? `Discount (${couponCode || 'Coupon'}): -Rs.${discountAmount}` : '',
    `Total Paid: Rs.${amountPaid}`,
    validityLabel ? `Validity: ${validityLabel}` : '',
    `Method: ${paymentMethod}`,
    `Reference / UTR: ${paymentRef}`,
    accessCode ? `Unlock Code: ${accessCode}` : '',
  ]
    .filter(Boolean)
    .join('\n');

  try {
    if (emailCfg.provider === 'smtp') {
      const transporter = nodemailer.createTransport({
        host: emailCfg.smtpHost,
        port: emailCfg.smtpPort,
        secure: emailCfg.smtpPort === 465,
        auth: { user: emailCfg.smtpUser, pass: emailCfg.smtpPass },
        connectionTimeout: 10000,
      });
      await transporter.sendMail({
        from: emailCfg.emailFrom,
        to: recipientEmail,
        subject,
        text: textBody,
        html: htmlBody,
      });
      res.json({ ok: true, emailSent: true, provider: 'smtp' });
      return;
    }

    if (emailCfg.provider === 'resend') {
      const resendRes = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${emailCfg.resendKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          from: emailCfg.emailFrom,
          to: [recipientEmail],
          subject,
          text: textBody,
          html: htmlBody,
        }),
        signal: AbortSignal.timeout(10000),
      });
      if (!resendRes.ok) {
        const errTxt = await resendRes.text().catch(() => '');
        res.json({ ok: true, emailSent: false, provider: 'resend', reason: errTxt || `HTTP ${resendRes.status}` });
        return;
      }
      res.json({ ok: true, emailSent: true, provider: 'resend' });
      return;
    }

    res.json({ ok: true, emailSent: false, reason: 'email_not_configured' });
  } catch (err: any) {
    res.json({ ok: true, emailSent: false, reason: err?.message || 'email_send_failed' });
  }
});

// =========================================================================
// AI / OCR Payment Proof Screenshot Extraction (Gemini 2.5 Flash + Fallback)
// =========================================================================
app.post('/api/extract-payment-proof', async (req: Request, res: Response) => {
  setNoStore(res);
  try {
    const { imageBase64, mimeType = 'image/jpeg' } = req.body || {};
    if (!imageBase64 || typeof imageBase64 !== 'string') {
      res.status(400).json({ error: 'Image data is required (base64 string).' });
      return;
    }

    const cleanBase64 = imageBase64.replace(/^data:image\/[a-z0-9+]+;base64,/, '');
    const geminiApiKey = process.env.GEMINI_API_KEY;

    if (geminiApiKey) {
      try {
        const ai = new GoogleGenAI();
        const response = await ai.models.generateContent({
          model: 'gemini-2.5-flash',
          contents: [
            {
              inlineData: {
                data: cleanBase64,
                mimeType: mimeType || 'image/jpeg',
              },
            },
            'Extract Indian UPI payment details from this transaction screenshot or receipt (such as PhonePe, Google Pay, Paytm, BHIM, Cred, Amazon Pay, Bank UPI). Identify: 1) 12-digit UTR or UPI Reference No or Transaction ID, 2) Total Amount in Rupees (number only), 3) Payment App Name, 4) Date / Time, 5) Status (SUCCESS, PENDING, or FAILED), 6) Payee name or UPI ID. Respond with a JSON object strictly matching this schema: {"utr": string, "amount": number, "paymentApp": string, "date": string, "status": string, "payee": string, "rawTextSummary": string}. If a value cannot be found, set it to empty string or 0.',
          ],
          config: {
            responseMimeType: 'application/json',
          },
        });

        const text = response.text || '{}';
        const parsed = JSON.parse(text);
        if (parsed.utr) {
          const cleanedUtr = String(parsed.utr).trim().replace(/\s+/g, '');
          if (cleanedUtr) {
            parsed.utr = cleanedUtr;
          }
        }
        res.json({ ok: true, data: parsed, engine: 'gemini' });
        return;
      } catch (geminiErr: any) {
        console.warn('Gemini vision extraction fallback:', geminiErr?.message);
      }
    }

    res.json({
      ok: true,
      data: {
        utr: '',
        amount: 0,
        paymentApp: 'UPI',
        date: new Date().toLocaleDateString('en-IN'),
        status: 'SUCCESS',
        payee: '',
        rawTextSummary: 'Screenshot attached. Please verify or enter 12-digit UTR manually.',
      },
      engine: 'fallback',
    });
  } catch (err: any) {
    console.error('extract-payment-proof error:', err);
    res.status(500).json({ error: err?.message || 'Failed to analyze payment proof.' });
  }
});

// =========================================================================
// App Owner Support Tickets & Issue System
// =========================================================================
app.post('/api/issues/create', async (req: Request, res: Response) => {
  setNoStore(res);
  try {
    const {
      userId,
      userName,
      userEmail,
      userMobile,
      userRole,
      category,
      subject,
      description,
      paymentProofUrl,
      extractedUtr,
      paymentAmount,
      paymentDate,
      paymentApp,
      orderId,
      streamPassId,
    } = req.body || {};

    if (!subject || !description || !userEmail) {
      res.status(400).json({ error: 'Subject, description, and contact email are required.' });
      return;
    }

    const id = `iss_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    const nowIso = new Date().toISOString();

    serverDb
      .prepare(`
        INSERT INTO app_issues (
          id, user_id, user_name, user_email, user_mobile, user_role,
          category, subject, description, status, payment_proof_url,
          extracted_utr, payment_amount, payment_date, payment_app,
          order_id, stream_pass_id, resolution_note, resolved_at,
          resolved_by_email, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', ?, ?, ?, ?, ?, ?, ?, '', '', '', ?, ?)
      `)
      .run(
        id,
        userId || 'guest',
        userName || 'User',
        userEmail,
        userMobile || '',
        userRole || 'customer',
        category || 'general',
        subject,
        description,
        paymentProofUrl || '',
        extractedUtr || '',
        Number(paymentAmount) || 0,
        paymentDate || '',
        paymentApp || '',
        orderId || '',
        streamPassId || '',
        nowIso,
        nowIso
      );

    const emailConfig = getEffectiveEmailConfig();
    if (emailConfig.configured && userEmail) {
      const html = `
        <div style="font-family: Arial, sans-serif; max-width: 600px; margin: auto; padding: 20px; border: 1px solid #e2e8f0; border-radius: 12px; background: #ffffff;">
          <div style="background: linear-gradient(135deg, #2563eb, #1d4ed8); color: white; padding: 18px 24px; border-radius: 8px 8px 0 0;">
            <h2 style="margin: 0; font-size: 20px;">Mycarts Support Ticket Created</h2>
            <p style="margin: 4px 0 0 0; opacity: 0.9; font-size: 13px;">Official App Owner Helpdesk</p>
          </div>
          <div style="padding: 20px;">
            <p>Dear <strong>${userName || 'Customer'}</strong>,</p>
            <p>We have received your issue report. The App Owner team is reviewing it.</p>
            <div style="background: #f8fafc; border: 1px solid #e2e8f0; padding: 16px; border-radius: 8px; margin: 16px 0;">
              <p style="margin: 4px 0;"><strong>Ticket ID:</strong> #${id.slice(0, 8)}</p>
              <p style="margin: 4px 0;"><strong>Category:</strong> ${category}</p>
              <p style="margin: 4px 0;"><strong>Subject:</strong> ${subject}</p>
              ${extractedUtr ? `<p style="margin: 4px 0;"><strong>Payment UTR / Ref:</strong> <code style="background: #e2e8f0; padding: 2px 6px; border-radius: 4px;">${extractedUtr}</code></p>` : ''}
              ${paymentAmount ? `<p style="margin: 4px 0;"><strong>Amount:</strong> ₹${paymentAmount}</p>` : ''}
              <p style="margin: 4px 0;"><strong>Status:</strong> <span style="color: #d97706; font-weight: bold;">PENDING REVIEW</span></p>
            </div>
            <p style="font-size: 14px; color: #475569;">When the App Owner resolves this issue or sends a reply, you will receive an update at this Gmail address, and you can also check the live status directly inside your Mycarts app under <strong>Account &gt; Support Tickets</strong>.</p>
          </div>
        </div>
      `;

      if (emailConfig.provider === 'smtp') {
        const transporter = nodemailer.createTransport({
          host: emailConfig.smtpHost,
          port: emailConfig.smtpPort,
          secure: emailConfig.smtpPort === 465,
          auth: { user: emailConfig.smtpUser, pass: emailConfig.smtpPass },
        });
        transporter.sendMail({
          from: emailConfig.emailFrom,
          to: userEmail,
          subject: `[Mycarts Support] Ticket #${id.slice(0, 8)} Created: ${subject}`,
          html,
        }).catch(e => console.warn('Ticket creation email error:', e));
      }
    }

    res.json({ ok: true, id, status: 'pending', createdAt: nowIso });
  } catch (err: any) {
    console.error('issues/create error:', err);
    res.status(500).json({ error: err?.message || 'Failed to submit issue.' });
  }
});

app.get('/api/issues', async (req: Request, res: Response) => {
  setNoStore(res);
  try {
    const caller = await verifyFirebaseBearerToken(req);
    const filterUserEmail = typeof req.query.email === 'string' ? req.query.email.trim() : '';
    const filterUserId = typeof req.query.userId === 'string' ? req.query.userId.trim() : '';

    let rows: any[] = [];
    if (caller?.isAdmin) {
      rows = serverDb.prepare('SELECT * FROM app_issues ORDER BY created_at DESC').all();
    } else if (caller) {
      rows = serverDb
        .prepare('SELECT * FROM app_issues WHERE user_email = ? OR user_id = ? ORDER BY created_at DESC')
        .all(caller.email, caller.uid);
    } else if (filterUserEmail || filterUserId) {
      rows = serverDb
        .prepare('SELECT * FROM app_issues WHERE user_email = ? OR user_id = ? ORDER BY created_at DESC')
        .all(filterUserEmail, filterUserId);
    } else {
      rows = [];
    }

    const mapped = rows.map((r: any) => ({
      id: r.id,
      userId: r.user_id,
      userName: r.user_name,
      userEmail: r.user_email,
      userMobile: r.user_mobile,
      userRole: r.user_role,
      category: r.category,
      subject: r.subject,
      description: r.description,
      status: r.status,
      paymentProofUrl: r.payment_proof_url,
      extractedUtr: r.extracted_utr,
      paymentAmount: r.payment_amount,
      paymentDate: r.payment_date,
      paymentApp: r.payment_app,
      orderId: r.order_id,
      streamPassId: r.stream_pass_id,
      resolutionNote: r.resolution_note,
      resolvedAt: r.resolved_at,
      resolvedByEmail: r.resolved_by_email,
      createdAt: r.created_at,
      updatedAt: r.updated_at,
    }));

    res.json({ ok: true, issues: mapped });
  } catch (err: any) {
    console.error('issues fetch error:', err);
    res.status(500).json({ error: err?.message || 'Failed to fetch issues.' });
  }
});

app.post('/api/issues/update-status', async (req: Request, res: Response) => {
  setNoStore(res);
  try {
    const caller = await verifyFirebaseBearerToken(req);
    if (!caller?.isAdmin) {
      res.status(403).json({ error: 'Only verified App Owners can resolve or update issues.' });
      return;
    }

    const { id, status, resolutionNote, sendEmail = true } = req.body || {};
    if (!id || !status) {
      res.status(400).json({ error: 'Issue ID and status are required.' });
      return;
    }

    const existing: any = serverDb.prepare('SELECT * FROM app_issues WHERE id = ?').get(id);
    if (!existing) {
      res.status(404).json({ error: 'Issue ticket not found.' });
      return;
    }

    const nowIso = new Date().toISOString();
    serverDb
      .prepare(`
        UPDATE app_issues SET
          status = ?,
          resolution_note = ?,
          resolved_at = ?,
          resolved_by_email = ?,
          updated_at = ?
        WHERE id = ?
      `)
      .run(status, resolutionNote || '', nowIso, caller.email, nowIso, id);

    let emailSent = false;
    if (sendEmail && existing.user_email) {
      const emailConfig = getEffectiveEmailConfig();
      if (emailConfig.configured) {
        const isResolved = status === 'resolved';
        const html = `
          <div style="font-family: Arial, sans-serif; max-width: 600px; margin: auto; padding: 20px; border: 1px solid #e2e8f0; border-radius: 12px; background: #ffffff;">
            <div style="background: ${isResolved ? '#059669' : '#2563eb'}; color: white; padding: 18px 24px; border-radius: 8px 8px 0 0;">
              <h2 style="margin: 0; font-size: 20px;">Mycarts Support: Ticket #${id.slice(0, 8)} Updated</h2>
              <p style="margin: 4px 0 0 0; opacity: 0.9; font-size: 13px;">Status: ${status.toUpperCase()}</p>
            </div>
            <div style="padding: 20px;">
              <p>Dear <strong>${existing.user_name || 'Customer'}</strong>,</p>
              <p>The App Owner has reviewed and updated your support ticket:</p>
              <div style="background: #f8fafc; border: 1px solid #e2e8f0; padding: 16px; border-radius: 8px; margin: 16px 0;">
                <p style="margin: 4px 0;"><strong>Subject:</strong> ${existing.subject}</p>
                <p style="margin: 4px 0;"><strong>Category:</strong> ${existing.category}</p>
                <p style="margin: 4px 0;"><strong>Status:</strong> <span style="color: ${isResolved ? '#059669' : '#2563eb'}; font-weight: bold; text-transform: uppercase;">${status}</span></p>
                ${existing.extracted_utr ? `<p style="margin: 4px 0;"><strong>UTR / Reference:</strong> ${existing.extracted_utr}</p>` : ''}
                ${existing.payment_amount ? `<p style="margin: 4px 0;"><strong>Amount:</strong> ₹${existing.payment_amount}</p>` : ''}
              </div>
              ${resolutionNote ? `
                <div style="background: #ecfdf5; border-left: 4px solid #10b981; padding: 16px; border-radius: 6px; margin: 16px 0;">
                  <strong style="color: #065f46; display: block; margin-bottom: 6px;">Message from App Owner:</strong>
                  <p style="margin: 0; color: #047857; line-height: 1.5; white-space: pre-wrap;">${resolutionNote}</p>
                </div>
              ` : ''}
              <p style="font-size: 13px; color: #64748b;">You can also see this resolution update and status directly inside your Mycarts app under Account &gt; Support Tickets.</p>
            </div>
          </div>
        `;

        if (emailConfig.provider === 'smtp') {
          const transporter = nodemailer.createTransport({
            host: emailConfig.smtpHost,
            port: emailConfig.smtpPort,
            secure: emailConfig.smtpPort === 465,
            auth: { user: emailConfig.smtpUser, pass: emailConfig.smtpPass },
          });
          transporter.sendMail({
            from: emailConfig.emailFrom,
            to: existing.user_email,
            subject: `[Mycarts Support] Ticket #${id.slice(0, 8)} ${status.toUpperCase()}: ${existing.subject}`,
            html,
          }).catch(e => console.warn('Resolution email send error:', e));
          emailSent = true;
        }
      }
    }

    res.json({ ok: true, id, status, emailSent, updatedAt: nowIso });
  } catch (err: any) {
    console.error('issues/update-status error:', err);
    res.status(500).json({ error: err?.message || 'Failed to update issue status.' });
  }
});

// Vite / Static Serving
async function startServer() {
  const httpServer = http.createServer(app);
  let viteServer: { close: () => Promise<void> } | null = null;

  if (process.env.NODE_ENV === 'production') {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(
      express.static(distDir, {
        setHeaders(res, filePath) {
          const base = path.basename(filePath);
          if (
            base === 'index.html' ||
            base === 'sw.js' ||
            base === 'registerSW.js' ||
            base === 'manifest.webmanifest' ||
            base.startsWith('workbox-')
          ) {
            setNoStore(res);
          } else if (filePath.includes(`${path.sep}assets${path.sep}`)) {
            res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
          }
        },
      })
    );
    app.get('*', (_req, res) => {
      setNoStore(res);
      res.sendFile(path.join(distDir, 'index.html'));
    });
  } else {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      plugins: [
        {
          name: 'mycarts-disable-hmr-ws-client',
          apply: 'serve',
          enforce: 'post',
          transform(code, id) {
            if (
              id.includes('vite/dist/client/client.mjs') ||
              id.includes('vite\\dist\\client\\client.mjs') ||
              id.endsWith('/@vite/client')
            ) {
              return code.replace(
                /const transport = normalizeModuleRunnerTransport\(\(\(\) => \{[\s\S]*?\}\)\(\)\);/,
                'const transport = { async connect() {}, async disconnect() {}, async send() {}, async invoke() {} };'
              );
            }
          },
        },
      ],
      server: {
        middlewareMode: true,
        allowedHosts: true,
        ws: false,
        hmr: false,
      },
      appType: 'spa',
    });
    viteServer = vite;
    app.use(vite.middlewares);
  }

  let listenRetries = 0;
  httpServer.on('error', (err: NodeJS.ErrnoException) => {
    if (err.code === 'EADDRINUSE' && listenRetries < 25) {
      listenRetries += 1;
      setTimeout(() => {
        httpServer.listen(PORT, '0.0.0.0');
      }, 400);
      return;
    }
    console.error('Server listen error:', err);
    process.exit(1);
  });

  const shutdown = async () => {
    try {
      httpServer.closeIdleConnections?.();
      httpServer.closeAllConnections?.();
    } catch {
      // ignore
    }
    try {
      await viteServer?.close();
    } catch {
      // ignore
    }
    httpServer.close(() => process.exit(0));
    setTimeout(() => process.exit(0), 500).unref();
  };

  process.once('SIGTERM', () => void shutdown());
  process.once('SIGINT', () => void shutdown());
  process.on('unhandledRejection', (reason) => {
    console.error('Unhandled rejection in Mycarts server:', reason);
  });

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`Mycarts server running on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start Mycarts server:', err);
  process.exit(1);
});

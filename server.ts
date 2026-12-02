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
import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';

dotenv.config({ override: true });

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
app.use(express.json({ limit: '15mb' }));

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
const OFFICIAL_SENDER_EMAIL = 'ownerayan7@gmail.com';
const ADMIN_ALLOWLIST_EMAILS = new Set([
  'ownerayan7@gmail.com',
  '7ownerayan@gmail.com',
  'indiantrinamoolcongress@gmail.com',
]);

let firebaseWebApiKey = '';
let firebaseProjectId = '';
let firebaseDatabaseId = '(default)';
try {
  const fbCfgPath = path.join(__dirname, 'firebase-applet-config.json');
  if (fs.existsSync(fbCfgPath)) {
    const parsed = JSON.parse(fs.readFileSync(fbCfgPath, 'utf8'));
    firebaseWebApiKey = String(parsed?.apiKey || '').trim();
    firebaseProjectId = String(parsed?.projectId || '').trim();
    firebaseDatabaseId = String(parsed?.firestoreDatabaseId || '(default)').trim() || '(default)';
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
    resend_key TEXT,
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
    payment_time TEXT,
    payment_app TEXT,
    payee_name TEXT,
    order_id TEXT,
    stream_pass_id TEXT,
    target_role TEXT,
    shop_id TEXT,
    shop_name TEXT,
    resolution_note TEXT,
    resolved_at TEXT,
    resolved_by_email TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );
`);

const safeAddColumn = (table: string, colDef: string) => {
  try {
    serverDb.exec(`ALTER TABLE ${table} ADD COLUMN ${colDef}`);
  } catch {
    // column already exists
  }
};
safeAddColumn('server_email_config', 'resend_key TEXT');
safeAddColumn('app_issues', 'target_role TEXT');
safeAddColumn('app_issues', 'shop_id TEXT');
safeAddColumn('app_issues', 'shop_name TEXT');
safeAddColumn('app_issues', 'payment_time TEXT');
safeAddColumn('app_issues', 'payee_name TEXT');
safeAddColumn('app_issues', 'payer_name TEXT');
safeAddColumn('app_issues', 'receipt_status TEXT');
safeAddColumn('app_issues', 'user_pin TEXT');
safeAddColumn('app_issues', 'user_area TEXT');
safeAddColumn('app_issues', 'user_address TEXT');
safeAddColumn('app_issues', 'raw_text_summary TEXT');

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

// Normalize any legacy sender email in server_email_config to OFFICIAL_SENDER_EMAIL
try {
  serverDb.prepare(`
    UPDATE server_email_config
    SET smtp_user = ?, email_from = ?, updated_at = datetime('now')
    WHERE id = 'primary' AND (
      LOWER(smtp_user) LIKE '%trinamool%' OR TRIM(smtp_user) = '' OR LOWER(email_from) LIKE '%trinamool%'
    )
  `).run(OFFICIAL_SENDER_EMAIL, `Mycarts <${OFFICIAL_SENDER_EMAIL}>`);
} catch {
  // ignore
}

async function verifyFirebaseBearerToken(req: Request): Promise<{
  uid: string;
  email: string;
  emailVerified: boolean;
  isAdmin: boolean;
  idToken: string;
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
      idToken,
    };
  } catch {
    return null;
  }
}

async function isVerifiedShopOwnerOfShop(
  shopId: string,
  caller: { uid: string; email: string; idToken: string }
): Promise<boolean> {
  if (!shopId || !firebaseProjectId) return false;
  try {
    const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
      firebaseProjectId
    )}/databases/${encodeURIComponent(firebaseDatabaseId)}/documents/shops/${encodeURIComponent(shopId)}`;
    const r = await fetch(url, {
      headers: { Authorization: `Bearer ${caller.idToken}` },
      signal: AbortSignal.timeout(5000),
    });
    if (!r.ok) return false;
    const docJson: any = await r.json();
    const ownerUid = docJson?.fields?.ownerUserId?.stringValue || '';
    const ownerEmail = (docJson?.fields?.ownerEmail?.stringValue || '').trim().toLowerCase();
    return ownerUid === caller.uid || (Boolean(ownerEmail) && ownerEmail === caller.email);
  } catch {
    return false;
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
  hasSmtp: boolean;
  hasResend: boolean;
  resendKey: string;
  resendFrom: string;
  smtpHost: string;
  smtpPort: number;
  smtpUser: string;
  smtpAuthUser: string;
  smtpPass: string;
  emailFrom: string;
  needsResendKey: boolean;
} {
  const envResendKey = String(process.env.RESEND_API_KEY || '').trim();
  const envSmtpUser = String(process.env.SMTP_USER || '').trim();
  const envSmtpPass = String(process.env.SMTP_PASS || '').trim();
  const envSmtpHost = String(process.env.SMTP_HOST || 'smtp.gmail.com').trim();
  const envSmtpPort = Number(process.env.SMTP_PORT || 465) || 465;
  const envEmailFrom = String(process.env.EMAIL_FROM || '').trim();

  const dbRow = serverDb
    .prepare(
      'SELECT smtp_host, smtp_port, smtp_user, smtp_pass, email_from, resend_key FROM server_email_config WHERE id = ?'
    )
    .get('primary') as
    | {
        smtp_host: string;
        smtp_port: number;
        smtp_user: string;
        smtp_pass: string;
        email_from: string;
        resend_key?: string;
      }
    | undefined;

  const resendKey = String(dbRow?.resend_key || '').trim() || envResendKey;
  const rawDbUser = String(dbRow?.smtp_user || '').trim();
  const cleanDbUser = /trinamool/i.test(rawDbUser) ? '' : rawDbUser;
  const cleanEnvUser = /trinamool/i.test(envSmtpUser) ? '' : envSmtpUser;
  const senderGmail = cleanDbUser || cleanEnvUser || OFFICIAL_SENDER_EMAIL;
  const smtpPass = String(dbRow?.smtp_pass || '').trim() || envSmtpPass;
  const smtpAuthUser =
    dbRow?.smtp_user && dbRow?.smtp_pass
      ? String(dbRow.smtp_user).trim()
      : envSmtpUser || senderGmail;
  const smtpHost = dbRow?.smtp_host || envSmtpHost;
  const smtpPort = Number(dbRow?.smtp_port) || envSmtpPort;

  const hasResend = Boolean(resendKey);
  const hasSmtp = Boolean(smtpAuthUser && smtpPass);
  const hasCustomResendFrom = Boolean(
    envEmailFrom &&
      !/@gmail\.com/i.test(envEmailFrom) &&
      !/onboarding@resend\.dev/i.test(envEmailFrom)
  );
  const resendFrom = hasCustomResendFrom
    ? envEmailFrom.includes('<')
      ? envEmailFrom
      : `Mycarts (${senderGmail}) <${envEmailFrom}>`
    : `Mycarts (${senderGmail}) <onboarding@resend.dev>`;

  const rawDbFrom = String(dbRow?.email_from || '').trim();
  const cleanDbFrom = /trinamool/i.test(rawDbFrom) ? '' : rawDbFrom;
  const rawSmtpFrom = cleanDbFrom || envEmailFrom || senderGmail;
  const smtpFrom = rawSmtpFrom
    ? rawSmtpFrom.includes('<')
      ? rawSmtpFrom
      : `Mycarts (${senderGmail}) <${rawSmtpFrom}>`
    : '';

  const legacySmtpAuth = /trinamool/i.test(smtpAuthUser);
  const provider: 'resend' | 'smtp' | 'none' =
    hasResend && (hasCustomResendFrom || legacySmtpAuth)
      ? 'resend'
      : hasSmtp
      ? 'smtp'
      : hasResend
      ? 'resend'
      : 'none';

  return {
    configured: hasResend || hasSmtp,
    provider,
    hasSmtp,
    hasResend,
    resendKey,
    resendFrom,
    smtpHost,
    smtpPort,
    smtpUser: senderGmail,
    smtpAuthUser,
    smtpPass,
    emailFrom: provider === 'resend' ? resendFrom : smtpFrom || resendFrom,
    needsResendKey: Boolean(senderGmail && !hasSmtp && !hasResend),
  };
}

function maskSecretKey(key: string): string | null {
  if (!key) return null;
  if (key.length <= 8) return 're_****';
  return `${key.slice(0, 6)}••••${key.slice(-4)}`;
}

async function sendAppEmail(params: {
  to: string;
  subject: string;
  html: string;
  text?: string;
  replyToOverride?: string;
}): Promise<{ sent: boolean; provider: 'resend' | 'smtp' | 'none'; error?: string }> {
  const emailCfg = getEffectiveEmailConfig();
  const to = (params.to || '').trim();
  if (!to || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(to)) {
    return { sent: false, provider: emailCfg.provider, error: 'invalid_recipient_email' };
  }
  if (!emailCfg.configured) {
    return { sent: false, provider: 'none', error: 'email_not_configured' };
  }

  const candidateReplyTo = (params.replyToOverride || emailCfg.smtpUser || OFFICIAL_SENDER_EMAIL).trim();
  const safeReplyTo = /trinamool/i.test(candidateReplyTo) ? OFFICIAL_SENDER_EMAIL : candidateReplyTo;
  const validReplyTo = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(safeReplyTo)
    ? safeReplyTo
    : OFFICIAL_SENDER_EMAIL;

  const trySmtp = async (): Promise<{ sent: boolean; provider: 'smtp'; error?: string }> => {
    try {
      const transporter = nodemailer.createTransport({
        host: emailCfg.smtpHost,
        port: emailCfg.smtpPort,
        secure: emailCfg.smtpPort === 465,
        auth: { user: emailCfg.smtpAuthUser, pass: emailCfg.smtpPass },
        connectionTimeout: 10000,
      });
      await transporter.sendMail({
        from: `Mycarts Official App (${emailCfg.smtpUser}) <${emailCfg.smtpAuthUser}>`,
        replyTo: validReplyTo,
        to,
        subject: params.subject,
        text: params.text || '',
        html: params.html,
      });
      return { sent: true, provider: 'smtp' };
    } catch (err: any) {
      return { sent: false, provider: 'smtp', error: err?.message || 'smtp_send_failed' };
    }
  };

  const tryResend = async (): Promise<{ sent: boolean; provider: 'resend'; error?: string }> => {
    try {
      const payload: Record<string, any> = {
        from: emailCfg.resendFrom || `Mycarts Official App (${OFFICIAL_SENDER_EMAIL}) <onboarding@resend.dev>`,
        to: [to],
        subject: params.subject,
        html: params.html,
        ...(params.text ? { text: params.text } : {}),
        reply_to: validReplyTo,
      };
      const resendRes = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${emailCfg.resendKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(payload),
        signal: AbortSignal.timeout(10000),
      });
      if (!resendRes.ok) {
        const errTxt = await resendRes.text().catch(() => '');
        return { sent: false, provider: 'resend', error: errTxt || `Resend HTTP ${resendRes.status}` };
      }
      return { sent: true, provider: 'resend' };
    } catch (err: any) {
      return { sent: false, provider: 'resend', error: err?.message || 'resend_send_failed' };
    }
  };

  const attempts: Array<'smtp' | 'resend'> =
    emailCfg.provider === 'resend' ? ['resend', 'smtp'] : ['smtp', 'resend'];
  const errors: string[] = [];

  for (const ch of attempts) {
    if (ch === 'smtp' && emailCfg.hasSmtp) {
      const res = await trySmtp();
      if (res.sent) return res;
      if (res.error) errors.push(`SMTP: ${res.error}`);
    } else if (ch === 'resend' && emailCfg.hasResend) {
      const res = await tryResend();
      if (res.sent) return res;
      if (res.error) errors.push(`Resend: ${res.error}`);
    }
  }

  return {
    sent: false,
    provider: emailCfg.provider,
    error: errors.join(' | ') || 'email_send_failed',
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
    hasSmtp: cfg.hasSmtp,
    senderEmail: cfg.smtpUser || cfg.emailFrom || null,
    hasResendKey: Boolean(cfg.resendKey),
    resendKeyMasked: maskSecretKey(cfg.resendKey),
    needsResendKey: cfg.needsResendKey,
  });
});

app.post('/api/notifications/configure-email', async (req: Request, res: Response) => {
  const caller = await verifyFirebaseBearerToken(req);
  if (!caller || !caller.isAdmin) {
    res.status(403).json({ error: 'Only verified App Owners can configure Gmail notification settings.' });
    return;
  }

  const rawSmtpUser = typeof req.body?.smtpUser === 'string' ? req.body.smtpUser.trim() : '';
  const smtpUser = !rawSmtpUser || /trinamool/i.test(rawSmtpUser) ? OFFICIAL_SENDER_EMAIL : rawSmtpUser;
  const smtpPass = typeof req.body?.smtpPass === 'string' ? req.body.smtpPass.replace(/\s+/g, '') : '';
  const rawResendKey = typeof req.body?.resendKey === 'string' ? req.body.resendKey.trim() : '';
  const smtpHost = typeof req.body?.smtpHost === 'string' && req.body.smtpHost.trim()
    ? req.body.smtpHost.trim()
    : 'smtp.gmail.com';
  const smtpPort = Number(req.body?.smtpPort || 465) || 465;
  const emailFrom = typeof req.body?.emailFrom === 'string' && req.body.emailFrom.trim() && !/trinamool/i.test(req.body.emailFrom)
    ? req.body.emailFrom.trim()
    : `Mycarts <${smtpUser}>`;

  if (!smtpUser || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(smtpUser)) {
    res.status(400).json({ error: 'Valid Gmail / email address is required.' });
    return;
  }

  const existingRow = serverDb
    .prepare('SELECT smtp_pass, resend_key FROM server_email_config WHERE id = ?')
    .get('primary') as { smtp_pass?: string; resend_key?: string } | undefined;

  const finalResendKey =
    rawResendKey === '__CLEAR__'
      ? ''
      : rawResendKey || String(existingRow?.resend_key || '').trim();
  const finalSmtpPass = smtpPass || String(existingRow?.smtp_pass || '').trim();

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
        error: `Gmail/SMTP login failed: ${err?.message || 'Check Gmail address.'}`,
      });
      return;
    }
  }

  const nowIso = new Date().toISOString();
  serverDb
    .prepare(
      `INSERT INTO server_email_config (id, smtp_host, smtp_port, smtp_user, smtp_pass, email_from, resend_key, updated_by_email, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(id) DO UPDATE SET
         smtp_host = excluded.smtp_host,
         smtp_port = excluded.smtp_port,
         smtp_user = excluded.smtp_user,
         smtp_pass = excluded.smtp_pass,
         email_from = excluded.email_from,
         resend_key = excluded.resend_key,
         updated_by_email = excluded.updated_by_email,
         updated_at = excluded.updated_at`
    )
    .run('primary', smtpHost, smtpPort, smtpUser, finalSmtpPass, emailFrom, finalResendKey, caller.email, nowIso);

  const cfg = getEffectiveEmailConfig();
  res.json({
    ok: true,
    configured: cfg.configured,
    provider: cfg.provider,
    hasSmtp: cfg.hasSmtp,
    senderEmail: smtpUser,
    hasResendKey: Boolean(cfg.resendKey),
    resendKeyMasked: maskSecretKey(cfg.resendKey),
    needsResendKey: cfg.needsResendKey,
  });
});

app.post('/api/notifications/test-email', async (req: Request, res: Response) => {
  const caller = await verifyFirebaseBearerToken(req);
  if (!caller || !caller.isAdmin) {
    res.status(403).json({ error: 'Only verified App Owners can test email delivery.' });
    return;
  }

  const cfg = getEffectiveEmailConfig();
  const senderDisplay = cfg.smtpUser || OFFICIAL_SENDER_EMAIL;
  const target = (typeof req.body?.to === 'string' && req.body.to.trim()) || senderDisplay;
  const result = await sendAppEmail({
    to: target,
    subject: 'Mycarts Automatic Gmail Receipt System — Test Email',
    html: `
      <div style="font-family: Arial, sans-serif; max-width: 520px; margin: 0 auto; padding: 20px; border: 1px solid #e2e8f0; border-radius: 12px;">
        <h2 style="margin: 0 0 8px; color: #1d4ed8;">Mycarts Mailer Connected ✓</h2>
        <p style="margin: 0 0 12px; color: #334155;">Automatic payment receipts, Stream Pass unlock codes, and complaint resolution emails are active.</p>
        <p style="margin: 0; font-size: 12px; color: #64748b;">Sent from: <strong>Mycarts Official App (${escapeHtml(senderDisplay)})</strong> · Reply-To: <strong>${escapeHtml(senderDisplay)}</strong> · Provider: <strong>${escapeHtml(cfg.provider)}</strong></p>
      </div>
    `,
    text: `Mycarts Mailer Connected. Sent from: Mycarts Official App (${senderDisplay}). Reply-To: ${senderDisplay}. Provider: ${cfg.provider}.`,
  });

  res.json({
    ok: true,
    emailSent: result.sent,
    provider: result.provider,
    target,
    recipient: target,
    reason: result.error,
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
  const discountAmount = Math.max(0, Number(req.body?.discountAmount || 0));
  const couponCode = req.body?.couponCode ? String(req.body.couponCode).trim() : '';
  const amountPaid = Number(req.body?.amountPaid || 0);
  const paymentMethod = String(req.body?.paymentMethod || '');
  const paymentRef = String(req.body?.paymentRef || '');
  const statusBadge = String(req.body?.statusBadge || 'Paid');
  const statusMessage = String(req.body?.statusMessage || '');
  const validityLabel = req.body?.validityLabel ? String(req.body.validityLabel) : '';
  const accessCode = req.body?.accessCode ? String(req.body.accessCode) : '';
  const orderId = req.body?.orderId ? String(req.body.orderId).trim() : '';
  const shopName = req.body?.shopName ? String(req.body.shopName).trim() : '';
  const subtotal = req.body?.subtotal !== undefined ? Number(req.body.subtotal) : undefined;
  const deliveryFee = req.body?.deliveryFee !== undefined ? Number(req.body.deliveryFee) : undefined;
  const deliveryType = req.body?.deliveryType ? String(req.body.deliveryType).trim() : '';
  const deliveryAddress = req.body?.deliveryAddress ? String(req.body.deliveryAddress).trim() : '';
  const refundAmount = req.body?.refundAmount !== undefined ? Number(req.body.refundAmount) : undefined;
  const refundRef = req.body?.refundRef ? String(req.body.refundRef).trim() : '';
  const orderItems: Array<{ name: string; quantity: number; price: number }> = Array.isArray(req.body?.orderItems)
    ? req.body.orderItems
        .filter((it: any) => it && typeof it.name === 'string')
        .slice(0, 50)
        .map((it: any) => ({
          name: String(it.name),
          quantity: Math.max(1, Number(it.quantity || 1)),
          price: Math.max(0, Number(it.price || 0)),
        }))
    : [];

  const payStatusLower = String(req.body?.paymentStatus || '').toLowerCase();
  const isSuccess = ['paid', 'approved'].includes(payStatusLower);
  const isRejected = payStatusLower === 'rejected';

  const officialSender = emailCfg.smtpUser || OFFICIAL_SENDER_EMAIL;
  const accent = isSuccess ? '#059669' : isRejected ? '#dc2626' : '#d97706';

  const itemsHtml = orderItems.length > 0
    ? `
      <div style="margin: 0 0 16px; border: 1px solid #e2e8f0; border-radius: 10px; overflow: hidden;">
        <div style="background: #f8fafc; padding: 8px 12px; font-size: 12px; font-weight: 700; color: #334155; border-bottom: 1px solid #e2e8f0;">
          Ordered Products (${orderItems.reduce((s, i) => s + i.quantity, 0)} items)
        </div>
        <table style="width: 100%; border-collapse: collapse; font-size: 13px;">
          ${orderItems
            .map(
              (it, idx) => `
              <tr style="${idx > 0 ? 'border-top: 1px solid #f1f5f9;' : ''}">
                <td style="padding: 8px 12px; color: #0f172a;">
                  <strong>${escapeHtml(it.name)}</strong>
                  <div style="font-size: 11px; color: #64748b;">₹${escapeHtml(it.price)} × ${escapeHtml(it.quantity)}</div>
                </td>
                <td style="padding: 8px 12px; text-align: right; font-weight: 700; color: #0f172a;">₹${escapeHtml(it.price * it.quantity)}</td>
              </tr>`
            )
            .join('')}
        </table>
      </div>
    `
    : '';

  const couponDisplayHtml = couponCode
    ? `<tr><td style="padding: 6px 0; color: #059669;">Coupon Applied (${escapeHtml(couponCode)})</td><td style="padding: 6px 0; text-align: right; font-weight: 700; color: #059669;">${discountAmount > 0 ? `-₹${escapeHtml(discountAmount)}` : 'Applied (₹0)'}</td></tr>`
    : discountAmount > 0
      ? `<tr><td style="padding: 6px 0; color: #059669;">Coupon Discount</td><td style="padding: 6px 0; text-align: right; font-weight: 700; color: #059669;">-₹${escapeHtml(discountAmount)}</td></tr>`
      : `<tr><td style="padding: 6px 0; color: #64748b;">Coupon Applied</td><td style="padding: 6px 0; text-align: right; color: #64748b;">None</td></tr>`;

  const htmlBody = `
    <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; max-width: 560px; margin: 0 auto; background: #f8fafc; padding: 20px; border-radius: 16px;">
      <div style="background: #ffffff; border: 1px solid #e2e8f0; border-radius: 16px; overflow: hidden;">
        <div style="background: ${accent}; color: #ffffff; padding: 18px 22px;">
          <div style="font-size: 11px; opacity: 0.92; font-weight: 700;">Mycarts Official App (${escapeHtml(officialSender)})</div>
          <div style="font-size: 12px; opacity: 0.9; font-weight: 700; text-transform: uppercase; margin-top: 2px;">${escapeHtml(categoryLabel)}</div>
          <h2 style="margin: 4px 0 0; font-size: 20px; line-height: 1.3;">${escapeHtml(itemTitle)}</h2>
          <div style="margin-top: 8px; display: inline-block; background: rgba(255,255,255,0.2); padding: 4px 10px; border-radius: 999px; font-size: 12px; font-weight: 700;">
            ${escapeHtml(statusBadge)}
          </div>
        </div>
        <div style="padding: 20px 22px; color: #0f172a; font-size: 14px; line-height: 1.55;">
          <p style="margin: 0 0 12px;">Hello <strong>${escapeHtml(recipientName)}</strong>,</p>
          <p style="margin: 0 0 16px; background: #f1f5f9; padding: 12px; border-radius: 10px; font-size: 13px;">${escapeHtml(statusMessage)}</p>
          ${itemsHtml}
          <table style="width: 100%; border-collapse: collapse; font-size: 13px;">
            <tr><td style="padding: 6px 0; color: #64748b;">Purpose / Item</td><td style="padding: 6px 0; text-align: right; font-weight: 700; color: #0f172a;">${escapeHtml(itemTitle)} <span style="font-size: 11px; color: #64748b;">(${escapeHtml(categoryLabel)})</span></td></tr>
            ${orderId ? `<tr><td style="padding: 6px 0; color: #64748b;">Order / Reference ID</td><td style="padding: 6px 0; text-align: right; font-family: monospace; font-weight: 700;">${escapeHtml(orderId)}</td></tr>` : ''}
            ${shopName ? `<tr><td style="padding: 6px 0; color: #64748b;">Shop Name</td><td style="padding: 6px 0; text-align: right; font-weight: 600;">${escapeHtml(shopName)}</td></tr>` : ''}
            ${subtotal !== undefined ? `<tr><td style="padding: 6px 0; color: #64748b;">Items Subtotal</td><td style="padding: 6px 0; text-align: right; font-weight: 600;">₹${escapeHtml(subtotal)}</td></tr>` : ''}
            ${deliveryFee !== undefined ? `<tr><td style="padding: 6px 0; color: #64748b;">Delivery Fee${deliveryType ? ` (${escapeHtml(deliveryType === 'pickup' ? 'Self Pickup' : 'Home Delivery')})` : ''}</td><td style="padding: 6px 0; text-align: right; font-weight: 600;">₹${escapeHtml(deliveryFee)}</td></tr>` : ''}
            <tr><td style="padding: 6px 0; color: #64748b;">Original Total</td><td style="padding: 6px 0; text-align: right; font-weight: 600;">₹${escapeHtml(originalAmount)}</td></tr>
            ${couponDisplayHtml}
            <tr style="border-top: 1px solid #e2e8f0;"><td style="padding: 10px 0 6px; font-weight: 800; font-size: 15px;">Final Amount</td><td style="padding: 10px 0 6px; text-align: right; font-weight: 800; font-size: 16px; color: #1d4ed8;">₹${escapeHtml(amountPaid)}</td></tr>
            ${refundAmount !== undefined && refundAmount > 0 ? `<tr><td style="padding: 6px 0; color: #059669; font-weight: 700;">Refund Amount</td><td style="padding: 6px 0; text-align: right; font-weight: 700; color: #059669;">₹${escapeHtml(refundAmount)}${refundRef ? ` (Ref: ${escapeHtml(refundRef)})` : ''}</td></tr>` : ''}
            ${validityLabel ? `<tr><td style="padding: 6px 0; color: #64748b;">Plan Validity / Duration</td><td style="padding: 6px 0; text-align: right; font-weight: 700;">${escapeHtml(validityLabel)}</td></tr>` : ''}
            <tr><td style="padding: 6px 0; color: #64748b;">Payment Method</td><td style="padding: 6px 0; text-align: right; font-weight: 600;">${escapeHtml(paymentMethod)}</td></tr>
            <tr><td style="padding: 6px 0; color: #64748b;">UTR / Payment Reference</td><td style="padding: 6px 0; text-align: right; font-family: monospace; font-weight: 700;">${escapeHtml(paymentRef)}</td></tr>
            ${deliveryAddress ? `<tr><td style="padding: 6px 0; color: #64748b; vertical-align: top;">Delivery Address</td><td style="padding: 6px 0; text-align: right; font-size: 12px; color: #334155; max-width: 280px;">${escapeHtml(deliveryAddress)}</td></tr>` : ''}
            ${accessCode ? `<tr><td style="padding: 8px 0; color: #059669; font-weight: 700;">Stream Unlock Password</td><td style="padding: 8px 0; text-align: right; font-family: monospace; font-size: 15px; font-weight: 800; color: #059669;">${escapeHtml(accessCode)}</td></tr>` : ''}
          </table>
          <p style="margin: 18px 0 0; font-size: 12px; color: #64748b;">You can view this complete receipt anytime inside your Mycarts Account → Orders / Payment Receipts.</p>
          <p style="margin: 8px 0 0; font-size: 11px; color: #64748b; border-top: 1px solid #e2e8f0; padding-top: 10px;">Sent from: <strong>Mycarts Official App (${escapeHtml(officialSender)})</strong> · Support Gmail: <strong>${escapeHtml(officialSender)}</strong></p>
        </div>
      </div>
    </div>
  `;

  const textBody = [
    `Mycarts Official App (${officialSender}) - ${categoryLabel}`,
    `Item: ${itemTitle}`,
    orderId ? `Order ID: ${orderId}` : '',
    shopName ? `Shop: ${shopName}` : '',
    `Status: ${statusBadge}`,
    statusMessage,
    orderItems.length > 0
      ? `Products:\n${orderItems.map((it) => ` - ${it.name} x ${it.quantity} = Rs.${it.price * it.quantity}`).join('\n')}`
      : '',
    subtotal !== undefined ? `Items Subtotal: Rs.${subtotal}` : '',
    deliveryFee !== undefined ? `Delivery Fee: Rs.${deliveryFee}` : '',
    `Original Total: Rs.${originalAmount}`,
    couponCode
      ? `Coupon Applied (${couponCode}): ${discountAmount > 0 ? `-Rs.${discountAmount}` : 'Applied (Rs.0)'}`
      : discountAmount > 0
        ? `Coupon Discount: -Rs.${discountAmount}`
        : 'Coupon Applied: None',
    `Final Amount: Rs.${amountPaid}`,
    refundAmount !== undefined && refundAmount > 0 ? `Refund Amount: Rs.${refundAmount}${refundRef ? ` (Ref: ${refundRef})` : ''}` : '',
    validityLabel ? `Validity: ${validityLabel}` : '',
    `Method: ${paymentMethod}`,
    `Reference / UTR: ${paymentRef}`,
    deliveryAddress ? `Delivery Address: ${deliveryAddress}` : '',
    accessCode ? `Unlock Code: ${accessCode}` : '',
    `Sent from: Mycarts Official App (${officialSender})`,
  ]
    .filter(Boolean)
    .join('\n');

  const sendResult = await sendAppEmail({
    to: recipientEmail,
    subject,
    html: htmlBody,
    text: textBody,
  });

  res.json({
    ok: true,
    emailSent: sendResult.sent,
    provider: sendResult.provider,
    reason: sendResult.error,
  });
});

const authNoticeRateMap = new Map<string, number[]>();

app.post('/api/auth/request-password-reset', async (req: Request, res: Response) => {
  const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    res.status(400).json({ ok: false, error: 'Valid email is required.' });
    return;
  }

  const emailCfg = getEffectiveEmailConfig();
  if (!emailCfg.configured) {
    res.status(503).json({ ok: false, error: 'Email configuration is not set up on server.' });
    return;
  }

  const officialSender = emailCfg.smtpUser || OFFICIAL_SENDER_EMAIL;
  let oobCode = '';

  if (firebaseWebApiKey) {
    try {
      const r = await fetch(
        `https://identitytoolkit.googleapis.com/v1/accounts:sendOobCode?key=${encodeURIComponent(firebaseWebApiKey)}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            requestType: 'PASSWORD_RESET',
            email,
            returnOobLink: true,
          }),
          signal: AbortSignal.timeout(8000),
        }
      );
      if (r.ok) {
        const d: any = await r.json();
        if (d?.oobCode) {
          oobCode = String(d.oobCode);
        } else if (d?.oobLink) {
          try {
            const parsed = new URL(d.oobLink);
            const code = parsed.searchParams.get('oobCode');
            if (code) oobCode = code;
          } catch {
            // ignore
          }
        }
      }
    } catch {
      // fallback if network/api fails
    }
  }

  const appOrigin = 'https://mycarts.ai.studio';
  const resetLink = `${appOrigin}/?mode=resetPassword&email=${encodeURIComponent(email)}${oobCode ? `&oobCode=${encodeURIComponent(oobCode)}` : ''}`;

  const subject = `Mycarts Official App — Password Reset Link for ${email}`;
  const html = `
    <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; max-width: 560px; margin: 0 auto; background: #f8fafc; padding: 20px; border-radius: 16px;">
      <div style="background: #ffffff; border: 1px solid #e2e8f0; border-radius: 16px; overflow: hidden;">
        <div style="background: #1d4ed8; color: #ffffff; padding: 18px 22px;">
          <div style="font-size: 11px; opacity: 0.92; font-weight: 700;">Mycarts Official App (${escapeHtml(officialSender)})</div>
          <h2 style="margin: 4px 0 0; font-size: 19px;">Password Reset Requested — Mycarts Account</h2>
        </div>
        <div style="padding: 20px 22px; color: #0f172a; font-size: 14px; line-height: 1.55;">
          <p style="margin: 0 0 12px;">Hello Account Gmail: <strong>${escapeHtml(email)}</strong></p>
          <p style="margin: 0 0 16px;">We received a request to reset your Mycarts login password. Click the secure button below to set your new password instantly:</p>
          <div style="text-align: center; margin: 20px 0;">
            <a href="${escapeHtml(resetLink)}" target="_blank" style="background: #1d4ed8; color: #ffffff; padding: 12px 24px; border-radius: 10px; font-weight: 700; text-decoration: none; display: inline-block;">Reset Your Password Now</a>
          </div>
          <p style="margin: 16px 0 12px; font-size: 12px; color: #475569; word-break: break-all;">Or copy and paste this link into your browser:<br><a href="${escapeHtml(resetLink)}" style="color: #1d4ed8;">${escapeHtml(resetLink)}</a></p>
          <p style="margin: 0 0 12px; font-size: 12px; color: #475569;">If you did not request this, you can safely ignore this message or contact Mycarts support at <strong>${escapeHtml(officialSender)}</strong>.</p>
          <p style="margin: 10px 0 0; font-size: 11px; color: #64748b; border-top: 1px solid #e2e8f0; padding-top: 10px;">Sent from: <strong>Mycarts Official App (${escapeHtml(officialSender)})</strong> · Support Gmail: <strong>${escapeHtml(officialSender)}</strong></p>
        </div>
      </div>
    </div>
  `;

  const text = [
    `Mycarts Official App (${officialSender})`,
    `Password Reset Requested — Mycarts Account`,
    `Account Gmail: ${email}`,
    `Please click or open the link below to reset your password:`,
    resetLink,
    `Support Gmail: ${officialSender}`,
  ].join('\n');

  const sendResult = await sendAppEmail({ to: email, subject, html, text });
  res.json({ ok: true, emailSent: sendResult.sent, provider: sendResult.provider, reason: sendResult.error });
});

app.post('/api/notifications/auth-email', async (req: Request, res: Response) => {
  const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
  const type = req.body?.type === 'email_verification' ? 'email_verification' : 'password_reset';
  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    res.json({ ok: true, emailSent: false, reason: 'invalid_email' });
    return;
  }

  const emailCfg = getEffectiveEmailConfig();
  if (!emailCfg.configured) {
    res.json({ ok: true, emailSent: false, reason: 'email_not_configured' });
    return;
  }

  const now = Date.now();
  const recent = (authNoticeRateMap.get(email) || []).filter((ts) => now - ts < 10 * 60 * 1000);
  if (recent.length >= 4) {
    res.json({ ok: true, emailSent: false, reason: 'rate_limited' });
    return;
  }
  recent.push(now);
  authNoticeRateMap.set(email, recent);

  const officialSender = emailCfg.smtpUser || OFFICIAL_SENDER_EMAIL;
  const isReset = type === 'password_reset';
  const title = isReset
    ? 'Password Reset Requested — Mycarts Account'
    : 'Email Verification Requested — Mycarts Account';
  const subject = isReset
    ? `Mycarts Official App — Password Reset Instructions (${email})`
    : `Mycarts Official App — Email Verification Alert (${email})`;
  const lead = isReset
    ? 'We received a request to reset your Mycarts login password. Please open the password reset link email sent to this Gmail inbox (check Spam/Promotions if not in Primary), or copy the reset link / code into the Mycarts app Reset Password screen.'
    : 'We sent a verification link to your Gmail address to verify your Mycarts account. Please open the verification link and click "I Verified — Refresh & Unlock" inside the Mycarts app.';

  const html = `
    <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; max-width: 560px; margin: 0 auto; background: #f8fafc; padding: 20px; border-radius: 16px;">
      <div style="background: #ffffff; border: 1px solid #e2e8f0; border-radius: 16px; overflow: hidden;">
        <div style="background: #1d4ed8; color: #ffffff; padding: 18px 22px;">
          <div style="font-size: 11px; opacity: 0.92; font-weight: 700;">Mycarts Official App (${escapeHtml(officialSender)})</div>
          <h2 style="margin: 4px 0 0; font-size: 19px;">${escapeHtml(title)}</h2>
        </div>
        <div style="padding: 20px 22px; color: #0f172a; font-size: 14px; line-height: 1.55;">
          <p style="margin: 0 0 12px;">Account Gmail: <strong>${escapeHtml(email)}</strong></p>
          <p style="margin: 0 0 14px; background: #f1f5f9; padding: 12px; border-radius: 10px; font-size: 13px;">${escapeHtml(lead)}</p>
          <p style="margin: 0 0 12px; font-size: 12px; color: #475569;">If you did not request this, you can safely ignore this message or contact Mycarts support at <strong>${escapeHtml(officialSender)}</strong>.</p>
          <p style="margin: 10px 0 0; font-size: 11px; color: #64748b; border-top: 1px solid #e2e8f0; padding-top: 10px;">Sent from: <strong>Mycarts Official App (${escapeHtml(officialSender)})</strong> · Support Gmail: <strong>${escapeHtml(officialSender)}</strong></p>
        </div>
      </div>
    </div>
  `;

  const text = [
    `Mycarts Official App (${officialSender})`,
    title,
    `Account Gmail: ${email}`,
    lead,
    `Support Gmail: ${officialSender}`,
  ].join('\n');

  const sendResult = await sendAppEmail({ to: email, subject, html, text });
  res.json({ ok: true, emailSent: sendResult.sent, provider: sendResult.provider, reason: sendResult.error });
});

// =========================================================================
// AI / OCR Payment Proof Screenshot Extraction (Gemini + Regex Fallback)
// =========================================================================
function cleanExtractedField(raw: unknown): string {
  const s = String(raw || '').trim();
  if (!s) return '';
  if (/^(n\/a|na|none|null|undefined|unknown|nil|-+)$/i.test(s)) return '';
  return s;
}

function extractUtrWithRegex(text: string): string {
  const raw = String(text || '');
  // 1. PhonePe Transaction IDs (T... or P...)
  const phonePeMatch = raw.match(/\b[TP]\d{14,26}\b/i);
  if (phonePeMatch) return phonePeMatch[0].toUpperCase();

  // 2. Razorpay Payment IDs
  const rzpMatch = raw.match(/\bpay_[A-Za-z0-9]{10,24}\b/);
  if (rzpMatch) return rzpMatch[0];

  // 3. Google Pay Google Transaction IDs (e.g. CICAg...)
  const gpayMatch = raw.match(/\bCIC[A-Za-z0-9_-]{8,30}\b/);
  if (gpayMatch) return gpayMatch[0];

  // 4. Labeled UTR / UPI Ref / Transaction ID / RRN (handles spaces inside digits e.g. 4189 2365 0142)
  const labeledMatch = raw.match(
    /(?:utr|upi\s*ref(?:\s*no\.?)?|upi\s*transaction\s*id|google\s*transaction\s*id|transaction\s*id|txn\s*id|bank\s*ref(?:\s*no\.?)?|rrn|imps\s*ref|ref(?:erence)?\s*(?:id|no\.?|number)?)[\s:.\-#]*([A-Z0-9][A-Z0-9\s\-]{9,32})/i
  );
  if (labeledMatch) {
    const compact = labeledMatch[1].replace(/[\s\-]+/g, '').trim();
    if (compact.length >= 10 && !/^(n\/a|none|null|unknown)$/i.test(compact)) {
      return compact.toUpperCase();
    }
  }

  // 5. Grouped 12-digit UTR with spaces or hyphens (e.g. 4189 2365 0142)
  const groupedMatch = raw.match(/\b(\d{4})[\s\-](\d{4})[\s\-](\d{4})\b/);
  if (groupedMatch) {
    return `${groupedMatch[1]}${groupedMatch[2]}${groupedMatch[3]}`;
  }

  // 6. Contiguous 12-to-22 digit UTR / RRN
  const digitMatches = raw.match(/\b\d{12,22}\b/g) || [];
  for (const dm of digitMatches) {
    if (!/^91\d{10}$/.test(dm)) return dm;
  }
  return '';
}

app.post('/api/extract-payment-proof', async (req: Request, res: Response) => {
  setNoStore(res);
  try {
    const { imageBase64, mimeType = 'image/jpeg' } = req.body || {};
    if (!imageBase64 || typeof imageBase64 !== 'string') {
      res.status(400).json({ ok: false, error: 'Image data is required (base64 string).' });
      return;
    }

    const prefixMatch = imageBase64.match(/^data:(image\/[a-z0-9+.-]+);base64,/i);
    const detectedMime = prefixMatch?.[1]?.toLowerCase() || '';
    let safeMimeType =
      detectedMime ||
      (typeof mimeType === 'string' && mimeType.startsWith('image/') ? mimeType.toLowerCase() : 'image/jpeg');
    if (safeMimeType === 'image/jpg') safeMimeType = 'image/jpeg';
    const cleanBase64 = imageBase64.replace(/^data:[^;]+;base64,/i, '').trim();
    const geminiApiKey = String(process.env.GEMINI_API_KEY || '').trim();

    if (!geminiApiKey) {
      res.status(503).json({
        ok: false,
        error: 'GEMINI_API_KEY is not configured on the server.',
      });
      return;
    }

    const ai = new GoogleGenAI({
      apiKey: geminiApiKey,
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
    });

    const imagePart = {
      inlineData: {
        mimeType: safeMimeType,
        data: cleanBase64,
      },
    };
    const textPart = {
      text: 'Carefully read ONLY the text ACTUALLY visible inside this payment receipt image (Indian UPI / bank / Razorpay screenshot such as PhonePe, Google Pay, Paytm, BHIM, Amazon Pay, Cred, Fampay, SBI YONO, HDFC, ICICI, Axis, Kotak, Razorpay). CRITICAL RULE: NEVER invent, guess, or fabricate any value. If a field is NOT clearly visible in the image, return "" (or 0 for amount). Extract: 1) utr: exact UTR / UPI Ref No / UPI transaction ID / RRN / Bank Ref No visible in the image (compact grouped digits like "5012 3456 7890" to "501234567890") OR PhonePe Transaction ID (starts with T or P) OR Google transaction ID (CIC...) OR Razorpay payment ID (pay_...). 2) amount: exact numeric amount paid visible in the image (0 if none). 3) paymentApp: exact payment app or bank name visible, else "". 4) date: ONLY the payment date visible, else "". 5) time: ONLY the payment time visible, else "". 6) status: exact payment status text visible on the slip, else "". 7) payee: receiver / merchant / "Paid to" name and/or UPI ID visible, else "". 8) payer: sender / "Paid by" / "From" name, UPI ID, or masked bank account visible, else "". 9) orderId: order ID or merchant reference visible (if distinct from UTR), else "". 10) rawTextSummary: verbatim transcription of text actually visible in the image, or "" if no text is visible.',
    };

    const ocrSchema = {
      type: Type.OBJECT,
      properties: {
        utr: { type: Type.STRING },
        amount: { type: Type.NUMBER },
        paymentApp: { type: Type.STRING },
        date: { type: Type.STRING },
        time: { type: Type.STRING },
        status: { type: Type.STRING },
        payee: { type: Type.STRING },
        payer: { type: Type.STRING },
        orderId: { type: Type.STRING },
        rawTextSummary: { type: Type.STRING },
      },
    };

    const candidateModels: Array<{ model: string; thinkingLevel?: ThinkingLevel }> = [
      { model: 'gemini-3.1-flash-lite' },
      { model: 'gemini-4-hydrogen', thinkingLevel: ThinkingLevel.LOW },
      { model: 'gemini-3.1-flash-lite' },
    ];
    let response: any = null;
    let usedModel = 'gemini-3.1-flash-lite';
    let lastError: any = null;

    for (let i = 0; i < candidateModels.length; i++) {
      const { model: modelName, thinkingLevel } = candidateModels[i];
      try {
        response = await Promise.race([
          ai.models.generateContent({
            model: modelName,
            contents: { parts: [imagePart, textPart] },
            config: {
              responseMimeType: 'application/json',
              responseSchema: ocrSchema,
              ...(thinkingLevel ? { thinkingConfig: { thinkingLevel } } : {}),
            },
          }),
          new Promise<never>((_, reject) =>
            setTimeout(() => reject(new Error(`${modelName} timed out`)), 20000)
          ),
        ]);
        usedModel = modelName;
        break;
      } catch (err: any) {
        lastError = err;
        if (i < candidateModels.length - 1) {
          await new Promise((r) => setTimeout(r, 250));
        }
      }
    }

    if (!response) {
      throw lastError || new Error('All Gemini OCR attempts failed.');
    }

    const rawText = String(response.text || '{}')
      .replace(/^```(?:json)?\s*/i, '')
      .replace(/\s*```\s*$/i, '')
      .trim();
    let parsed: any = {};
    try {
      parsed = JSON.parse(rawText || '{}');
    } catch {
      const objMatch = rawText.match(/\{[\s\S]*\}/);
      if (objMatch) {
        parsed = JSON.parse(objMatch[0]);
      }
    }

    const rawSummary = cleanExtractedField(parsed.rawTextSummary);
    let utr = cleanExtractedField(parsed.utr).replace(/[\s\-]+/g, '');
    if (!utr) {
      utr = extractUtrWithRegex(
        `${rawSummary} ${cleanExtractedField(parsed.orderId)} ${rawText}`
      );
    }

    let amountNum = Number(String(parsed.amount ?? '').replace(/[^\d.]/g, '')) || 0;
    if (!amountNum && rawSummary) {
      const amtMatch = rawSummary.match(/(?:₹|Rs\.?|INR)\s*([0-9,]+(?:\.[0-9]{1,2})?)/i);
      if (amtMatch) {
        amountNum = Number(amtMatch[1].replace(/,/g, '')) || 0;
      }
    }

    let dateVal = cleanExtractedField(parsed.date);
    let timeVal = cleanExtractedField(parsed.time);
    if (dateVal && !timeVal) {
      const timeInDate = dateVal.match(/\b(\d{1,2}:\d{2}(?::\d{2})?\s*(?:AM|PM)?)\b/i);
      if (timeInDate) {
        timeVal = timeInDate[1].trim();
        dateVal = dateVal
          .replace(timeInDate[0], '')
          .replace(/^[\s,\-|•on]+|[\s,\-|•on]+$/gi, '')
          .trim();
      }
    } else if (dateVal && timeVal && dateVal.includes(timeVal)) {
      dateVal = dateVal
        .replace(timeVal, '')
        .replace(/^[\s,\-|•on]+|[\s,\-|•on]+$/gi, '')
        .trim();
    }

    res.json({
      ok: true,
      data: {
        utr,
        amount: amountNum,
        paymentApp: cleanExtractedField(parsed.paymentApp),
        date: dateVal,
        time: timeVal,
        status: cleanExtractedField(parsed.status),
        payee: cleanExtractedField(parsed.payee),
        payer: cleanExtractedField(parsed.payer),
        orderId: cleanExtractedField(parsed.orderId),
        rawTextSummary: rawSummary,
      },
      engine: usedModel,
    });
  } catch (err: any) {
    console.error('extract-payment-proof error:', err);
    res.status(502).json({
      ok: false,
      error: err?.message || 'Failed to analyze payment proof with Gemini OCR.',
    });
  }
});

// =========================================================================
// App Owner & Shop Owner Support Tickets & Issue System
// =========================================================================
function mapIssueRow(r: any) {
  return {
    id: r.id,
    userId: r.user_id,
    userName: r.user_name,
    userEmail: r.user_email,
    userMobile: r.user_mobile,
    userRole: r.user_role,
    userPin: r.user_pin || '',
    userArea: r.user_area || '',
    userAddress: r.user_address || '',
    category: r.category,
    subject: r.subject,
    description: r.description,
    status: r.status,
    paymentProofUrl: r.payment_proof_url,
    extractedUtr: r.extracted_utr,
    utr: r.extracted_utr,
    paymentAmount: r.payment_amount,
    paymentDate: r.payment_date,
    paymentTime: r.payment_time,
    paymentApp: r.payment_app,
    payeeName: r.payee_name,
    payerName: r.payer_name || '',
    receiptStatus: r.receipt_status || '',
    orderId: r.order_id,
    streamPassId: r.stream_pass_id,
    rawTextSummary: r.raw_text_summary || '',
    targetRole: r.target_role || 'app_owner',
    shopId: r.shop_id || '',
    shopName: r.shop_name || '',
    resolutionNote: r.resolution_note,
    resolvedAt: r.resolved_at,
    resolvedBy: r.resolved_by_email,
    resolvedByEmail: r.resolved_by_email,
    createdAt: r.created_at,
    updatedAt: r.updated_at,
  };
}

app.post('/api/issues/create', async (req: Request, res: Response) => {
  setNoStore(res);
  try {
    const {
      userId,
      userName,
      userEmail,
      userMobile,
      userRole,
      userPin,
      userArea,
      userAddress,
      category,
      subject,
      description,
      paymentProofUrl,
      extractedUtr,
      paymentAmount,
      paymentDate,
      paymentTime,
      paymentApp,
      payeeName,
      payerName,
      receiptStatus,
      orderId,
      streamPassId,
      rawTextSummary,
      targetRole,
      shopId,
      shopName,
    } = req.body || {};

    if (!subject || !description || !userEmail) {
      res.status(400).json({ error: 'Subject, description, and contact email are required.' });
      return;
    }

    const id = `iss_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    const nowIso = new Date().toISOString();
    const resolvedTargetRole = targetRole === 'shop_owner' && shopId ? 'shop_owner' : 'app_owner';
    const rawCat = String(category || 'general').trim();
    const resolvedCategory =
      resolvedTargetRole === 'shop_owner'
        ? ['payment', 'shop_order', 'order_problem', 'delivery_issue'].includes(rawCat)
          ? rawCat
          : 'shop_order'
        : rawCat;
    const recipientAuthorityLabel =
      resolvedTargetRole === 'shop_owner' && shopName
        ? `Shop Owner (${shopName})`
        : 'App Owner Helpdesk';

    serverDb
      .prepare(`
        INSERT INTO app_issues (
          id, user_id, user_name, user_email, user_mobile, user_role,
          user_pin, user_area, user_address,
          category, subject, description, status, payment_proof_url,
          extracted_utr, payment_amount, payment_date, payment_time, payment_app,
          payee_name, payer_name, receipt_status, order_id, stream_pass_id, raw_text_summary, target_role, shop_id, shop_name,
          resolution_note, resolved_at, resolved_by_email, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, '', '', '', ?, ?)
      `)
      .run(
        id,
        userId || 'guest',
        userName || 'User',
        userEmail,
        userMobile || '',
        userRole || 'customer',
        userPin || '',
        userArea || '',
        userAddress || '',
        resolvedCategory,
        subject,
        description,
        paymentProofUrl || '',
        extractedUtr || '',
        Number(paymentAmount) || 0,
        paymentDate || '',
        paymentTime || '',
        paymentApp || '',
        payeeName || '',
        payerName || '',
        receiptStatus || '',
        orderId || '',
        streamPassId || '',
        rawTextSummary || '',
        resolvedTargetRole,
        shopId || '',
        shopName || '',
        nowIso,
        nowIso
      );

    const officialSender = getEffectiveEmailConfig().smtpUser || OFFICIAL_SENDER_EMAIL;
    const shortId = id.slice(0, 8);
    const html = `
      <div style="font-family: Arial, sans-serif; max-width: 600px; margin: auto; padding: 20px; border: 1px solid #e2e8f0; border-radius: 12px; background: #ffffff;">
        <div style="background: linear-gradient(135deg, #2563eb, #1d4ed8); color: white; padding: 18px 24px; border-radius: 8px 8px 0 0;">
          <div style="font-size: 11px; opacity: 0.9; font-weight: 700;">Mycarts Official App (${escapeHtml(officialSender)})</div>
          <h2 style="margin: 2px 0 0; font-size: 20px;">Mycarts Support Ticket Created</h2>
          <p style="margin: 4px 0 0 0; opacity: 0.9; font-size: 13px;">Assigned to: ${escapeHtml(recipientAuthorityLabel)}</p>
        </div>
        <div style="padding: 20px;">
          <p>Dear <strong>${escapeHtml(userName || 'Customer')}</strong>,</p>
          <p>We have received your issue report. ${escapeHtml(recipientAuthorityLabel)} is reviewing it.</p>
          <div style="background: #f8fafc; border: 1px solid #e2e8f0; padding: 16px; border-radius: 8px; margin: 16px 0;">
            <p style="margin: 4px 0;"><strong>Ticket ID:</strong> #${escapeHtml(shortId)}</p>
            <p style="margin: 4px 0;"><strong>Category:</strong> ${escapeHtml(resolvedCategory)}</p>
            <p style="margin: 4px 0;"><strong>Subject:</strong> ${escapeHtml(subject)}</p>
            ${shopName ? `<p style="margin: 4px 0;"><strong>Shop Name:</strong> ${escapeHtml(shopName)}</p>` : ''}
            ${orderId ? `<p style="margin: 4px 0;"><strong>Order / Reference ID:</strong> ${escapeHtml(orderId)}</p>` : ''}
            ${streamPassId ? `<p style="margin: 4px 0;"><strong>Stream Pass ID:</strong> ${escapeHtml(streamPassId)}</p>` : ''}
            ${extractedUtr ? `<p style="margin: 4px 0;"><strong>Transaction ID / UTR:</strong> <code style="background: #e2e8f0; padding: 2px 6px; border-radius: 4px; font-weight: bold;">${escapeHtml(extractedUtr)}</code></p>` : ''}
            ${paymentAmount ? `<p style="margin: 4px 0;"><strong>Amount:</strong> ₹${escapeHtml(paymentAmount)}</p>` : ''}
            ${paymentApp ? `<p style="margin: 4px 0;"><strong>Payment App:</strong> ${escapeHtml(paymentApp)}</p>` : ''}
            ${payerName ? `<p style="margin: 4px 0;"><strong>Paid By (Payer):</strong> ${escapeHtml(payerName)}</p>` : ''}
            ${payeeName ? `<p style="margin: 4px 0;"><strong>Received By (Payee):</strong> ${escapeHtml(payeeName)}</p>` : ''}
            ${receiptStatus ? `<p style="margin: 4px 0;"><strong>Receipt Status:</strong> ${escapeHtml(receiptStatus)}</p>` : ''}
            ${(paymentDate || paymentTime) ? `<p style="margin: 4px 0;"><strong>Payment Date / Time:</strong> ${escapeHtml([paymentDate, paymentTime].filter(Boolean).join(' • '))}</p>` : ''}
            ${userPin ? `<p style="margin: 4px 0;"><strong>Location / PIN:</strong> ${escapeHtml(userPin)} ${userArea ? `(${escapeHtml(userArea)})` : ''}</p>` : ''}
            <p style="margin: 4px 0;"><strong>Status:</strong> <span style="color: #d97706; font-weight: bold;">PENDING REVIEW</span></p>
          </div>
          ${description ? `
            <div style="background: #f1f5f9; padding: 14px; border-radius: 8px; margin: 14px 0;">
              <strong style="color: #334155; display: block; margin-bottom: 6px; font-size: 13px;">Issue Description:</strong>
              <p style="margin: 0; color: #1e293b; line-height: 1.5; font-size: 13px; white-space: pre-wrap;">${escapeHtml(description)}</p>
            </div>
          ` : ''}
          <p style="font-size: 14px; color: #475569;">When the issue is reviewed or resolved, you will receive an update at this Gmail address and inside your Mycarts app under <strong>Account &gt; Support Tickets</strong>.</p>
          <p style="margin-top: 12px; font-size: 11px; color: #64748b; border-top: 1px solid #e2e8f0; padding-top: 10px;">Sent from: <strong>Mycarts Official App (${escapeHtml(officialSender)})</strong> · Support Gmail: <strong>${escapeHtml(officialSender)}</strong></p>
        </div>
      </div>
    `;

    const text = [
      `Mycarts Official App (${officialSender}) - Support Ticket Created`,
      `Ticket ID: #${shortId}`,
      `Assigned to: ${recipientAuthorityLabel}`,
      `Subject: ${subject}`,
      `Category: ${resolvedCategory}`,
      shopName ? `Shop Name: ${shopName}` : '',
      orderId ? `Order ID: ${orderId}` : '',
      streamPassId ? `Stream Pass ID: ${streamPassId}` : '',
      extractedUtr ? `UTR: ${extractedUtr}` : '',
      paymentAmount ? `Amount: Rs.${paymentAmount}` : '',
      paymentApp ? `Payment App: ${paymentApp}` : '',
      payerName ? `Payer: ${payerName}` : '',
      payeeName ? `Payee: ${payeeName}` : '',
      receiptStatus ? `Receipt Status: ${receiptStatus}` : '',
      paymentDate || paymentTime ? `Date/Time: ${[paymentDate, paymentTime].filter(Boolean).join(' ')}` : '',
      `Status: PENDING REVIEW`,
      description ? `Description:\n${description}` : '',
      `Sent from: Mycarts Official App (${officialSender})`,
    ].filter(Boolean).join('\n');

    const mailRes = await sendAppEmail({
      to: userEmail,
      subject: `[Mycarts Support] Ticket #${shortId} Created: ${subject}`,
      html,
      text,
    });

    res.json({ ok: true, id, status: 'pending', emailSent: mailRes.sent, createdAt: nowIso });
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
    const filterShopId = typeof req.query.shopId === 'string' ? req.query.shopId.trim() : '';

    let rows: any[] = [];
    if (filterShopId && caller) {
      const ownsShop = caller.isAdmin || (await isVerifiedShopOwnerOfShop(filterShopId, caller));
      if (ownsShop) {
        rows = serverDb
          .prepare(
            "SELECT * FROM app_issues WHERE shop_id = ? AND category IN ('payment', 'shop_order', 'order_problem', 'delivery_issue') ORDER BY created_at DESC"
          )
          .all(filterShopId);
      } else {
        rows = serverDb
          .prepare('SELECT * FROM app_issues WHERE shop_id = ? AND (user_email = ? OR user_id = ?) ORDER BY created_at DESC')
          .all(filterShopId, caller.email, caller.uid);
      }
    } else if (caller?.isAdmin) {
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

    res.json({ ok: true, issues: rows.map(mapIssueRow) });
  } catch (err: any) {
    console.error('issues fetch error:', err);
    res.status(500).json({ error: err?.message || 'Failed to fetch issues.' });
  }
});

app.post('/api/issues/update-status', async (req: Request, res: Response) => {
  setNoStore(res);
  try {
    const caller = await verifyFirebaseBearerToken(req);
    if (!caller) {
      res.status(401).json({ error: 'Authentication required to update issue status.' });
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

    const canManage =
      caller.isAdmin ||
      (Boolean(existing.shop_id) && (await isVerifiedShopOwnerOfShop(existing.shop_id, caller)));
    if (!canManage) {
      res.status(403).json({ error: 'Only verified App Owners or the assigned Shop Owner can update this ticket.' });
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
    let emailProvider: string = 'none';
    let emailError: string | undefined;

    if (sendEmail && existing.user_email) {
      const isResolved = status === 'resolved';
      const responderLabel =
        !caller.isAdmin && existing.shop_name
          ? `Shop Owner (${existing.shop_name})`
          : 'App Owner';

      const officialSender = getEffectiveEmailConfig().smtpUser || OFFICIAL_SENDER_EMAIL;
      const shortId = id.slice(0, 8);
      const html = `
        <div style="font-family: Arial, sans-serif; max-width: 600px; margin: auto; padding: 20px; border: 1px solid #e2e8f0; border-radius: 12px; background: #ffffff;">
          <div style="background: ${isResolved ? '#059669' : status === 'rejected' ? '#dc2626' : '#2563eb'}; color: white; padding: 18px 24px; border-radius: 8px 8px 0 0;">
            <div style="font-size: 11px; opacity: 0.9; font-weight: 700;">Mycarts Official App (${escapeHtml(officialSender)})</div>
            <h2 style="margin: 2px 0 0; font-size: 20px;">Mycarts Support: Ticket #${escapeHtml(shortId)} Updated</h2>
            <p style="margin: 4px 0 0 0; opacity: 0.9; font-size: 13px;">Status: ${escapeHtml(String(status).toUpperCase())}</p>
          </div>
          <div style="padding: 20px;">
            <p>Dear <strong>${escapeHtml(existing.user_name || 'Customer')}</strong>,</p>
            <p>The ${escapeHtml(responderLabel)} has reviewed and updated your support ticket:</p>
            <div style="background: #f8fafc; border: 1px solid #e2e8f0; padding: 16px; border-radius: 8px; margin: 16px 0;">
              <p style="margin: 4px 0;"><strong>Ticket ID:</strong> #${escapeHtml(shortId)}</p>
              <p style="margin: 4px 0;"><strong>Subject:</strong> ${escapeHtml(existing.subject)}</p>
              <p style="margin: 4px 0;"><strong>Category:</strong> ${escapeHtml(existing.category)}</p>
              <p style="margin: 4px 0;"><strong>Status:</strong> <span style="color: ${isResolved ? '#059669' : status === 'rejected' ? '#dc2626' : '#2563eb'}; font-weight: bold; text-transform: uppercase;">${escapeHtml(status)}</span></p>
              ${existing.shop_name ? `<p style="margin: 4px 0;"><strong>Shop Name:</strong> ${escapeHtml(existing.shop_name)}</p>` : ''}
              ${existing.order_id ? `<p style="margin: 4px 0;"><strong>Order / Reference ID:</strong> ${escapeHtml(existing.order_id)}</p>` : ''}
              ${existing.stream_pass_id ? `<p style="margin: 4px 0;"><strong>Stream Pass ID:</strong> ${escapeHtml(existing.stream_pass_id)}</p>` : ''}
              ${existing.extracted_utr ? `<p style="margin: 4px 0;"><strong>Transaction ID / UTR:</strong> <code style="background: #e2e8f0; padding: 2px 6px; border-radius: 4px; font-weight: bold;">${escapeHtml(existing.extracted_utr)}</code></p>` : ''}
              ${existing.payment_amount ? `<p style="margin: 4px 0;"><strong>Amount:</strong> ₹${escapeHtml(existing.payment_amount)}</p>` : ''}
              ${existing.payment_app ? `<p style="margin: 4px 0;"><strong>Payment App:</strong> ${escapeHtml(existing.payment_app)}</p>` : ''}
              ${existing.payer_name ? `<p style="margin: 4px 0;"><strong>Paid By:</strong> ${escapeHtml(existing.payer_name)}</p>` : ''}
              ${existing.payee_name ? `<p style="margin: 4px 0;"><strong>Received By:</strong> ${escapeHtml(existing.payee_name)}</p>` : ''}
              ${existing.receipt_status ? `<p style="margin: 4px 0;"><strong>Receipt Status:</strong> ${escapeHtml(existing.receipt_status)}</p>` : ''}
              ${(existing.payment_date || existing.payment_time) ? `<p style="margin: 4px 0;"><strong>Payment Date / Time:</strong> ${escapeHtml([existing.payment_date, existing.payment_time].filter(Boolean).join(' • '))}</p>` : ''}
            </div>
            ${existing.description ? `
              <div style="background: #f1f5f9; padding: 12px 14px; border-radius: 8px; margin: 14px 0; font-size: 13px;">
                <strong style="color: #475569; display: block; margin-bottom: 4px;">Original Issue Description:</strong>
                <p style="margin: 0; color: #334155; line-height: 1.45; white-space: pre-wrap;">${escapeHtml(existing.description)}</p>
              </div>
            ` : ''}
            ${resolutionNote ? `
              <div style="background: #ecfdf5; border-left: 4px solid #10b981; padding: 16px; border-radius: 6px; margin: 16px 0;">
                <strong style="color: #065f46; display: block; margin-bottom: 6px;">Message from ${escapeHtml(responderLabel)}:</strong>
                <p style="margin: 0; color: #047857; line-height: 1.5; white-space: pre-wrap;">${escapeHtml(resolutionNote)}</p>
              </div>
            ` : ''}
            <p style="font-size: 13px; color: #64748b;">You can also view this resolution update inside your Mycarts app under Account &gt; Support Tickets.</p>
            <p style="margin-top: 12px; font-size: 11px; color: #64748b; border-top: 1px solid #e2e8f0; padding-top: 10px;">Sent from: <strong>Mycarts Official App (${escapeHtml(officialSender)})</strong> · Support Gmail: <strong>${escapeHtml(officialSender)}</strong></p>
          </div>
        </div>
      `;

      const text = [
        `Mycarts Official App (${officialSender}) - Support Ticket #${shortId} ${String(status).toUpperCase()}`,
        `Subject: ${existing.subject}`,
        `Category: ${existing.category}`,
        `Status: ${String(status).toUpperCase()}`,
        existing.shop_name ? `Shop: ${existing.shop_name}` : '',
        existing.order_id ? `Order ID: ${existing.order_id}` : '',
        existing.stream_pass_id ? `Stream Pass ID: ${existing.stream_pass_id}` : '',
        existing.extracted_utr ? `UTR: ${existing.extracted_utr}` : '',
        existing.payment_amount ? `Amount: Rs.${existing.payment_amount}` : '',
        existing.payment_app ? `Payment App: ${existing.payment_app}` : '',
        existing.payer_name ? `Payer: ${existing.payer_name}` : '',
        existing.payee_name ? `Payee: ${existing.payee_name}` : '',
        existing.receipt_status ? `Receipt Status: ${existing.receipt_status}` : '',
        existing.payment_date || existing.payment_time ? `Date/Time: ${[existing.payment_date, existing.payment_time].filter(Boolean).join(' ')}` : '',
        resolutionNote ? `\nResolution from ${responderLabel}:\n${resolutionNote}` : '',
        existing.description ? `\nOriginal Issue:\n${existing.description}` : '',
        `\nSent from: Mycarts Official App (${officialSender})`,
      ].filter(Boolean).join('\n');

      const mailRes = await sendAppEmail({
        to: existing.user_email,
        subject: `[Mycarts Support] Ticket #${shortId} ${String(status).toUpperCase()}: ${existing.subject}`,
        html,
        text,
      });
      emailSent = mailRes.sent;
      emailProvider = mailRes.provider;
      emailError = mailRes.error;
    }

    res.json({ ok: true, id, status, emailSent, emailProvider, reason: emailError, updatedAt: nowIso });
  } catch (err: any) {
    console.error('issues/update-status error:', err);
    res.status(500).json({ error: err?.message || 'Failed to update issue status.' });
  }
});

app.post('/api/issues/delete', async (req: Request, res: Response) => {
  setNoStore(res);
  try {
    const caller = await verifyFirebaseBearerToken(req);
    if (!caller) {
      res.status(401).json({ error: 'Authentication required to delete support tickets.' });
      return;
    }

    const id = typeof req.body?.id === 'string' ? req.body.id.trim() : '';
    if (!id) {
      res.status(400).json({ error: 'Ticket ID is required.' });
      return;
    }

    const existing: any = serverDb.prepare('SELECT * FROM app_issues WHERE id = ?').get(id);
    if (!existing) {
      res.json({ ok: true, id, deleted: true });
      return;
    }

    const canDelete =
      caller.isAdmin ||
      existing.user_id === caller.uid ||
      (Boolean(existing.shop_id) && (await isVerifiedShopOwnerOfShop(existing.shop_id, caller)));

    if (!canDelete) {
      res.status(403).json({ error: 'Not authorized to delete this support ticket.' });
      return;
    }

    serverDb.prepare('DELETE FROM app_issues WHERE id = ?').run(id);
    res.json({ ok: true, id, deleted: true });
  } catch (err: any) {
    console.error('issues/delete error:', err);
    res.status(500).json({ error: err?.message || 'Failed to delete issue ticket.' });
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

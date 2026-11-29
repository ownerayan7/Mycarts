const TOKEN_STORAGE_KEY = 'velo_session_token';
const CACHE_PREFIX = 'velo_cache_v1:';
const memoryCache = new Map<string, string>();

export class ApiError extends Error {
  status?: number;
  isOffline?: boolean;
  constructor(message: string, status?: number, isOffline = false) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.isOffline = isOffline;
  }
}

function readStoredToken(): string | null {
  try {
    return typeof window !== 'undefined' ? window.localStorage.getItem(TOKEN_STORAGE_KEY) : null;
  } catch {
    return null;
  }
}

let authToken: string | null = readStoredToken();

export function setAuthToken(token: string | null): void {
  authToken = token;
  try {
    if (typeof window !== 'undefined') {
      if (token) {
        window.localStorage.setItem(TOKEN_STORAGE_KEY, token);
      } else {
        window.localStorage.removeItem(TOKEN_STORAGE_KEY);
      }
    }
  } catch {
    // Ignore storage quota / privacy mode errors
  }
}

export function getAuthToken(): string | null {
  return authToken;
}

function getCacheKey(path: string): string {
  const tokenTag = authToken ? authToken.slice(0, 8) : 'anon';
  return `${CACHE_PREFIX}${tokenTag}:${path}`;
}

export function readCachedResponse<T = any>(path: string): T | null {
  const key = getCacheKey(path);
  const mem = memoryCache.get(key);
  if (mem) {
    try {
      return JSON.parse(mem) as T;
    } catch {
      // ignore
    }
  }
  try {
    if (typeof window !== 'undefined') {
      const raw = window.localStorage.getItem(key);
      if (raw) {
        memoryCache.set(key, raw);
        return JSON.parse(raw) as T;
      }
    }
  } catch {
    // ignore storage errors
  }
  return null;
}

function writeCachedResponse(path: string, data: unknown): void {
  try {
    const serialized = JSON.stringify(data);
    if (serialized.length > 512 * 1024) return;
    const key = getCacheKey(path);
    memoryCache.set(key, serialized);
    if (typeof window !== 'undefined') {
      try {
        window.localStorage.setItem(key, serialized);
      } catch {
        // Evict older cache entries if localStorage quota is tight
        const keysToRemove: string[] = [];
        for (let i = 0; i < window.localStorage.length; i++) {
          const k = window.localStorage.key(i);
          if (k && k.startsWith(CACHE_PREFIX)) keysToRemove.push(k);
        }
        for (const k of keysToRemove.slice(0, Math.ceil(keysToRemove.length / 2))) {
          window.localStorage.removeItem(k);
        }
        try {
          window.localStorage.setItem(key, serialized);
        } catch {
          // ignore
        }
      }
    }
  } catch {
    // ignore serialization error
  }
}

const PUBLIC_CONFIG_KEY = 'mcart_public_config_v1';

export function saveLatestPublicConfig<
  T extends { configUpdatedAt?: string; configRevision?: number }
>(cfg: T, force = false): void {
  try {
    if (typeof window !== 'undefined') {
      if (!force) {
        const prevRaw = window.localStorage.getItem(PUBLIC_CONFIG_KEY);
        if (prevRaw) {
          try {
            const prev = JSON.parse(prevRaw) as {
              configUpdatedAt?: string;
              configRevision?: number;
            };
            if (
              typeof prev?.configRevision === 'number' &&
              typeof cfg?.configRevision === 'number' &&
              cfg.configRevision < prev.configRevision
            ) {
              return;
            }
            if (
              prev?.configUpdatedAt &&
              cfg?.configUpdatedAt &&
              cfg.configUpdatedAt < prev.configUpdatedAt
            ) {
              return;
            }
          } catch {
            // ignore
          }
        }
      }
      window.localStorage.setItem(PUBLIC_CONFIG_KEY, JSON.stringify(cfg));
    }
  } catch {
    // ignore storage errors
  }
}

export function clearLatestPublicConfig(): void {
  try {
    if (typeof window !== 'undefined') {
      window.localStorage.removeItem(PUBLIC_CONFIG_KEY);
    }
  } catch {
    // ignore
  }
}

export function loadLatestPublicConfig<T>(): T | null {
  try {
    if (typeof window !== 'undefined') {
      const raw = window.localStorage.getItem(PUBLIC_CONFIG_KEY);
      if (raw) return JSON.parse(raw) as T;
    }
  } catch {
    // ignore parse errors
  }
  return null;
}

export function invalidateApiCache(pathPrefix?: string): void {
  const tokenTag = authToken ? authToken.slice(0, 8) : 'anon';
  const matchPrefix = pathPrefix ? `${CACHE_PREFIX}${tokenTag}:${pathPrefix}` : CACHE_PREFIX;
  for (const key of Array.from(memoryCache.keys())) {
    if (!pathPrefix || key.startsWith(matchPrefix)) {
      memoryCache.delete(key);
    }
  }
  try {
    if (typeof window !== 'undefined') {
      const toDelete: string[] = [];
      for (let i = 0; i < window.localStorage.length; i++) {
        const k = window.localStorage.key(i);
        if (k && k.startsWith(matchPrefix)) {
          toDelete.push(k);
        }
      }
      for (const k of toDelete) {
        window.localStorage.removeItem(k);
      }
      if ('caches' in window) {
        void window.caches.delete('mcart-api-cache').catch(() => {});
      }
    }
  } catch {
    // ignore storage errors
  }
}

function isOfflineFallbackAllowed(path: string): boolean {
  if (typeof navigator === 'undefined' || navigator.onLine !== false) return false;
  return path.startsWith('/api/marketplace') || path.startsWith('/api/shops/');
}

export async function apiRequest<T = any>(
  path: string,
  options: RequestInit = {}
): Promise<T> {
  const method = (options.method || 'GET').toUpperCase();
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...((options.headers as Record<string, string>) || {}),
  };
  if (authToken) {
    headers['Authorization'] = `Bearer ${authToken}`;
  }

  try {
    const res = await fetch(path, {
      ...options,
      method,
      headers,
      cache: 'no-store',
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new ApiError(data.error || `Request failed (${res.status})`, res.status, false);
    }
    if (method === 'GET') {
      if (isOfflineFallbackAllowed(path) || path.startsWith('/api/marketplace') || path.startsWith('/api/shops/')) {
        writeCachedResponse(path, data);
      }
    } else {
      invalidateApiCache();
    }
    return data as T;
  } catch (err: any) {
    if (err instanceof ApiError && err.status !== undefined && err.status < 500) {
      throw err;
    }
    if (method === 'GET' && isOfflineFallbackAllowed(path)) {
      const cached = readCachedResponse<T>(path);
      if (cached !== null) {
        return cached;
      }
    }
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      throw new ApiError(
        'আপনি এখন অফলাইনে আছেন। নতুন পরিবর্তন করতে ইন্টারনেট সংযোগ চালু করুন।',
        undefined,
        true
      );
    }
    if (err instanceof ApiError) throw err;
    throw new ApiError(err?.message || 'Network request failed', undefined, true);
  }
}

export async function uploadMediaFile(
  file: File,
  prefix = 'media'
): Promise<{ url: string; mediaType: 'image' | 'video' }> {
  const isVid =
    file.type.startsWith('video/') || /\.(mp4|webm|mov|m4v|3gp|mkv)$/i.test(file.name);
  const contentType = file.type || (isVid ? 'video/mp4' : 'image/png');
  const headers: Record<string, string> = {
    'Content-Type': contentType,
    'x-file-name': encodeURIComponent(file.name || 'upload'),
    'x-media-prefix': prefix,
  };
  if (authToken) {
    headers['Authorization'] = `Bearer ${authToken}`;
  }
  const res = await fetch('/api/upload-media', {
    method: 'POST',
    headers,
    body: file,
    cache: 'no-store',
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data.url) {
    throw new ApiError(data.error || 'Media upload failed', res.status);
  }
  invalidateApiCache();
  return { url: data.url, mediaType: data.mediaType === 'video' ? 'video' : 'image' };
}

export async function reverseGeocodeCoords(
  lat: number,
  lng: number,
  options: { record?: boolean; preferredPin?: string; preferredArea?: string } = {}
): Promise<{
  ok: boolean;
  pinCode: string;
  areaName: string;
  fullAddress: string;
  lat: number;
  lng: number;
}> {
  const params = new URLSearchParams({
    lat: String(lat),
    lng: String(lng),
  });
  if (options.record) params.set('record', '1');
  if (options.preferredPin) params.set('preferredPin', options.preferredPin);
  if (options.preferredArea) params.set('preferredArea', options.preferredArea);

  const res = await apiRequest<{
    ok: boolean;
    pinCode: string;
    areaName: string;
    fullAddress: string;
    lat: number;
    lng: number;
  }>(`/api/geocode/reverse?${params.toString()}`);

  return res;
}


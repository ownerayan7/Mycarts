import { reverseGeocodeCoords } from '../api';

export interface DetectedLocationResult {
  lat: number;
  lng: number;
  pinCode: string;
  areaName: string;
  fullAddress: string;
}

export class GpsDetectError extends Error {
  code: 'UNSUPPORTED' | 'PERMISSION_DENIED' | 'UNAVAILABLE';
  constructor(code: 'UNSUPPORTED' | 'PERMISSION_DENIED' | 'UNAVAILABLE', message: string) {
    super(message);
    this.code = code;
  }
}

export function getReliableCurrentCoords(): Promise<{ lat: number; lng: number }> {
  return new Promise((resolve, reject) => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      reject(
        new GpsDetectError(
          'UNSUPPORTED',
          'GPS geolocation is not supported on this device/browser.'
        )
      );
      return;
    }

    const onError = (err?: GeolocationPositionError) => {
      if (err && err.code === 1) {
        reject(
          new GpsDetectError(
            'PERMISSION_DENIED',
            'GPS permission denied. Please allow location access in your browser.'
          )
        );
      } else {
        reject(new GpsDetectError('UNAVAILABLE', 'Could not determine GPS location.'));
      }
    };

    navigator.geolocation.getCurrentPosition(
      (pos) =>
        resolve({
          lat: Number(pos.coords.latitude.toFixed(6)),
          lng: Number(pos.coords.longitude.toFixed(6)),
        }),
      (err) => {
        if (err && err.code !== 1) {
          navigator.geolocation.getCurrentPosition(
            (pos2) =>
              resolve({
                lat: Number(pos2.coords.latitude.toFixed(6)),
                lng: Number(pos2.coords.longitude.toFixed(6)),
              }),
            onError,
            { enableHighAccuracy: false, timeout: 12000, maximumAge: 300000 }
          );
          return;
        }
        onError(err);
      },
      { enableHighAccuracy: true, timeout: 8000, maximumAge: 60000 }
    );
  });
}

async function clientNominatimFallback(
  lat: number,
  lng: number
): Promise<DetectedLocationResult> {
  try {
    const url = `https://nominatim.openstreetmap.org/reverse?format=json&lat=${encodeURIComponent(
      String(lat)
    )}&lon=${encodeURIComponent(String(lng))}&zoom=18&addressdetails=1`;
    const res = await fetch(url, {
      headers: { Accept: 'application/json', 'Accept-Language': 'en' },
      signal: AbortSignal.timeout(6000),
    });
    if (!res.ok) throw new Error(`Nominatim ${res.status}`);
    const data: any = await res.json();
    const addr = data?.address || {};
    let pinCode = String(addr.postcode || '')
      .replace(/\D/g, '')
      .slice(0, 6);
    if (pinCode.length !== 6 && typeof data?.display_name === 'string') {
      const m = data.display_name.match(/\b\d{6}\b/);
      if (m) pinCode = m[0];
    }
    if (pinCode.length !== 6) pinCode = '';
    const areaCandidates = [
      addr.village,
      addr.hamlet,
      addr.locality,
      addr.suburb,
      addr.quarter,
      addr.neighbourhood,
      addr.town,
      addr.city,
      addr.county,
      addr.state_district,
    ];
    const areaName =
      areaCandidates.find((v) => typeof v === 'string' && v.trim().length > 0)?.trim() ||
      (pinCode ? `PIN ${pinCode}` : '');
    const fullAddress =
      typeof data?.display_name === 'string' && data.display_name.trim()
        ? data.display_name.trim()
        : areaName
        ? `${areaName}${pinCode ? `, ${pinCode}` : ''}`
        : '';
    return { lat, lng, pinCode, areaName, fullAddress };
  } catch {
    return { lat, lng, pinCode: '', areaName: '', fullAddress: '' };
  }
}

export async function resolveAddressFromCoords(
  lat: number,
  lng: number,
  options: { record?: boolean } = {}
): Promise<DetectedLocationResult> {
  const safeLat = Number(lat.toFixed(6));
  const safeLng = Number(lng.toFixed(6));
  try {
    const res = await reverseGeocodeCoords(safeLat, safeLng, {
      record: options.record ?? false,
    });
    const pinCode = String(res.pinCode || '')
      .replace(/\D/g, '')
      .slice(0, 6);
    const areaName = String(res.areaName || '').trim();
    const fullAddress = String(res.fullAddress || '').trim();
    if (pinCode.length === 6 && areaName && fullAddress) {
      return { lat: safeLat, lng: safeLng, pinCode, areaName, fullAddress };
    }
    const fallback = await clientNominatimFallback(safeLat, safeLng);
    return {
      lat: safeLat,
      lng: safeLng,
      pinCode: pinCode.length === 6 ? pinCode : fallback.pinCode,
      areaName: areaName || fallback.areaName,
      fullAddress: fullAddress || fallback.fullAddress,
    };
  } catch {
    return clientNominatimFallback(safeLat, safeLng);
  }
}

export async function detectLocationAndAddress(): Promise<DetectedLocationResult> {
  const coords = await getReliableCurrentCoords();
  return resolveAddressFromCoords(coords.lat, coords.lng, { record: false });
}

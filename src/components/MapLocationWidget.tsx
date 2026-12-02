import React, { useState } from 'react';
import {
  Map as GoogleMap,
  AdvancedMarker,
  Pin,
  useApiLoadingStatus,
  APILoadingStatus,
} from '@vis.gl/react-google-maps';
import type { MapMouseEvent } from '@vis.gl/react-google-maps';
import { MapPin, Navigation, Crosshair, Loader2 } from 'lucide-react';
import type { Language } from '../types';
import { tr } from '../i18n';
import {
  getReliableCurrentCoords,
  GpsDetectError,
  resolveAddressFromCoords,
  type DetectedLocationResult,
} from '../utils/gpsLocation';

interface MapLocationWidgetProps {
  lat: number;
  lng: number;
  language?: Language;
  title?: string;
  address?: string;
  interactive?: boolean;
  onChange?: (coords: { lat: number; lng: number }) => void;
  onLocationDetected?: (location: DetectedLocationResult) => void;
  heightClass?: string;
  directionsLabel?: string;
  gpsButtonLabel?: string;
  pinHint?: string;
}

export const MapLocationWidget: React.FC<MapLocationWidgetProps> = ({
  lat,
  lng,
  language = 'en',
  title,
  address,
  interactive = false,
  onChange,
  onLocationDetected,
  heightClass = 'h-64',
  directionsLabel,
  gpsButtonLabel,
  pinHint,
}) => {
  const [gpsDetecting, setGpsDetecting] = useState(false);
  const [gpsFeedback, setGpsFeedback] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  const resolvedTitle = title ?? tr(language, 'লোকেশন পিন', 'Location Pin', 'लोकेशन पिन');
  const resolvedDirectionsLabel =
    directionsLabel ?? tr(language, 'ডিরেকশন দেখুন', 'Get Directions', 'डायरेक्शन देखें');
  const resolvedGpsLabel =
    gpsButtonLabel ?? tr(language, 'বর্তমান GPS নিন', 'Use Current GPS', 'वर्तमान GPS लें');
  const resolvedPinHint =
    pinHint ??
    tr(
      language,
      'ম্যাপের যেকোনো জায়গায় ক্লিক করে পিন সরান',
      'Click anywhere on the map to move pin',
      'मैप पर कहीं भी क्लिक करके पिन बदलें'
    );
  const status = useApiLoadingStatus();
  const hasApiKey = Boolean(import.meta.env.VITE_GOOGLE_MAPS_API_KEY);
  const safeLat = Number.isFinite(lat) ? lat : 22.5726;
  const safeLng = Number.isFinite(lng) ? lng : 88.3639;

  const resolveAndNotify = async (targetLat: number, targetLng: number) => {
    if (!onLocationDetected) return;
    setGpsDetecting(true);
    setGpsFeedback(null);
    try {
      const detected = await resolveAddressFromCoords(targetLat, targetLng, { record: false });
      onLocationDetected(detected);
      if (detected.pinCode || detected.areaName) {
        setGpsFeedback({
          type: 'success',
          text: tr(
            language,
            `অটো-ফিল: ${detected.areaName || ''}${detected.pinCode ? ` (PIN ${detected.pinCode})` : ''}`.trim(),
            `Auto-filled: ${detected.areaName || ''}${detected.pinCode ? ` (PIN ${detected.pinCode})` : ''}`.trim(),
            `ऑटो-फिल: ${detected.areaName || ''}${detected.pinCode ? ` (PIN ${detected.pinCode})` : ''}`.trim()
          ),
        });
      }
    } catch {
      // Keep coords even if reverse geocoding fails
    } finally {
      setGpsDetecting(false);
    }
  };

  const handleMapClick = (ev: MapMouseEvent) => {
    if (!interactive || !onChange) return;
    const latLng = ev.detail?.latLng;
    if (latLng) {
      const next = {
        lat: Number(latLng.lat.toFixed(6)),
        lng: Number(latLng.lng.toFixed(6)),
      };
      onChange(next);
      void resolveAndNotify(next.lat, next.lng);
    }
  };

  const handleUseGps = async () => {
    if (!interactive || (!onChange && !onLocationDetected) || gpsDetecting) return;
    setGpsDetecting(true);
    setGpsFeedback(null);
    try {
      const next = await getReliableCurrentCoords();
      onChange?.(next);
      if (onLocationDetected) {
        const detected = await resolveAddressFromCoords(next.lat, next.lng, { record: false });
        onLocationDetected(detected);
        setGpsFeedback({
          type: 'success',
          text:
            detected.pinCode || detected.areaName
              ? tr(
                  language,
                  `লোকেশন পাওয়া গেছে: ${detected.areaName || ''}${detected.pinCode ? ` (PIN ${detected.pinCode})` : ''}`.trim(),
                  `Location detected: ${detected.areaName || ''}${detected.pinCode ? ` (PIN ${detected.pinCode})` : ''}`.trim(),
                  `लोकेशन मिल गई: ${detected.areaName || ''}${detected.pinCode ? ` (PIN ${detected.pinCode})` : ''}`.trim()
                )
              : tr(language, 'GPS লোকেশন সেট হয়েছে ✓', 'GPS coordinates updated ✓', 'GPS लोकेशन सेट हो गई ✓'),
        });
      } else {
        setGpsFeedback({
          type: 'success',
          text: tr(language, 'GPS লোকেশন সেট হয়েছে ✓', 'GPS coordinates updated ✓', 'GPS लोकेशन सेट हो गई ✓'),
        });
      }
    } catch (err: any) {
      if (err instanceof GpsDetectError && err.code === 'PERMISSION_DENIED') {
        setGpsFeedback({
          type: 'error',
          text: tr(
            language,
            'ব্রাউজারে GPS পারমিশন Allow করে আবার চেষ্টা করুন।',
            'Please allow browser location permission and try again.',
            'कृपया ब्राउज़र में लोकेशन अनुमति दें और पुनः प्रयास करें।'
          ),
        });
      } else {
        setGpsFeedback({
          type: 'error',
          text: tr(
            language,
            'GPS লোকেশন পাওয়া যায়নি। ফোনের Location চালু করুন বা হাতে লিখুন।',
            'Could not detect GPS location. Enable device location or enter manually.',
            'GPS लोकेशन नहीं मिल सकी। लोकेशन ऑन करें या मैन्युअल लिखें।'
          ),
        });
      }
    } finally {
      setGpsDetecting(false);
    }
  };

  const mapFailed =
    !hasApiKey ||
    status === APILoadingStatus.FAILED ||
    status === APILoadingStatus.AUTH_FAILURE;

  const directionsUrl = `https://www.google.com/maps/dir/?api=1&destination=${safeLat},${safeLng}`;

  return (
    <div className="border border-slate-200 dark:border-slate-700 rounded-xl overflow-hidden bg-white dark:bg-slate-900">
      {!mapFailed ? (
        <div className={`w-full ${heightClass} relative bg-slate-100 dark:bg-slate-800`}>
          <GoogleMap
            mapId="DEMO_MAP_ID"
            center={{ lat: safeLat, lng: safeLng }}
            defaultZoom={15}
            gestureHandling="greedy"
            disableDefaultUI={false}
            onClick={handleMapClick}
            internalUsageAttributionIds={['gmp_mcp_codeassist_v1_aistudio']}
            style={{ width: '100%', height: '100%' }}
          >
            <AdvancedMarker position={{ lat: safeLat, lng: safeLng }} title={resolvedTitle}>
              <Pin background="#1D4ED8" borderColor="#1E3A8A" glyphColor="#FFFFFF" />
            </AdvancedMarker>
          </GoogleMap>
        </div>
      ) : (
        <div
          className={`w-full ${heightClass} flex flex-col items-center justify-center bg-slate-50 dark:bg-slate-800/70 p-6 text-center`}
        >
          <MapPin className="w-8 h-8 text-blue-700 dark:text-blue-400 mb-2" />
          <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">{resolvedTitle}</p>
          {address && (
            <p className="text-xs text-slate-600 dark:text-slate-300 mt-1 max-w-md">{address}</p>
          )}
          <p className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400 mt-2">
            {safeLat.toFixed(5)}, {safeLng.toFixed(5)}
          </p>
        </div>
      )}

      <div className="px-4 py-3 bg-slate-50 dark:bg-slate-800/80 border-t border-slate-200 dark:border-slate-700 flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0 flex-1">
          {address && (
            <p className="text-xs font-medium text-slate-800 dark:text-slate-200 truncate">
              {address}
            </p>
          )}
          <p className="text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums mt-0.5">
            {interactive ? `${resolvedPinHint} · ` : ''}
            {safeLat.toFixed(5)}, {safeLng.toFixed(5)}
          </p>
          {gpsFeedback && (
            <p
              className={`text-[11px] font-semibold mt-1 ${
                gpsFeedback.type === 'success'
                  ? 'text-emerald-700 dark:text-emerald-400'
                  : 'text-rose-600 dark:text-rose-400'
              }`}
            >
              {gpsFeedback.text}
            </p>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0 w-full sm:w-auto justify-end">
          {interactive && (
            <button
              type="button"
              disabled={gpsDetecting}
              onClick={() => void handleUseGps()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-800 dark:text-slate-200 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors whitespace-nowrap cursor-pointer disabled:opacity-60"
            >
              {gpsDetecting ? (
                <Loader2 className="w-3.5 h-3.5 text-blue-700 dark:text-blue-400 animate-spin" />
              ) : (
                <Crosshair className="w-3.5 h-3.5 text-blue-700 dark:text-blue-400" />
              )}
              <span>
                {gpsDetecting
                  ? tr(language, 'খোঁজা হচ্ছে...', 'Detecting...', 'खोजा जा रहा है...')
                  : resolvedGpsLabel}
              </span>
            </button>
          )}
          <a
            href={directionsUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-blue-700 rounded-lg hover:bg-blue-800 transition-colors whitespace-nowrap"
          >
            <Navigation className="w-3.5 h-3.5" />
            {resolvedDirectionsLabel}
          </a>
        </div>
      </div>
    </div>
  );
};

import React from 'react';
import {
  Map as GoogleMap,
  AdvancedMarker,
  Pin,
  useApiLoadingStatus,
  APILoadingStatus,
} from '@vis.gl/react-google-maps';
import type { MapMouseEvent } from '@vis.gl/react-google-maps';
import { MapPin, Navigation, Crosshair } from 'lucide-react';
import type { Language } from '../types';
import { tr } from '../i18n';

interface MapLocationWidgetProps {
  lat: number;
  lng: number;
  language?: Language;
  title?: string;
  address?: string;
  interactive?: boolean;
  onChange?: (coords: { lat: number; lng: number }) => void;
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
  heightClass = 'h-64',
  directionsLabel,
  gpsButtonLabel,
  pinHint,
}) => {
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

  const handleMapClick = (ev: MapMouseEvent) => {
    if (!interactive || !onChange) return;
    const latLng = ev.detail?.latLng;
    if (latLng) {
      onChange({
        lat: Number(latLng.lat.toFixed(6)),
        lng: Number(latLng.lng.toFixed(6)),
      });
    }
  };

  const handleUseGps = () => {
    if (!interactive || !onChange || !navigator.geolocation) return;
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        onChange({
          lat: Number(pos.coords.latitude.toFixed(6)),
          lng: Number(pos.coords.longitude.toFixed(6)),
        });
      },
      () => {
        // Silently keep current pin if permission denied
      },
      { enableHighAccuracy: true, timeout: 6000 }
    );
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
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0 w-full sm:w-auto justify-end">
          {interactive && (
            <button
              type="button"
              onClick={handleUseGps}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-800 dark:text-slate-200 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors whitespace-nowrap"
            >
              <Crosshair className="w-3.5 h-3.5 text-blue-700 dark:text-blue-400" />
              {resolvedGpsLabel}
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

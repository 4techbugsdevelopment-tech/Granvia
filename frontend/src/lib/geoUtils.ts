import type { LatLng } from '../components/map/types';

/** Haversine distance in kilometres between two lat/lng points */
export function distanceKm(a: LatLng, b: LatLng): number {
  const R = 6371;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return R * 2 * Math.asin(Math.sqrt(h));
}

function toRad(deg: number) {
  return (deg * Math.PI) / 180;
}

/** In-memory cache so we never geocode the same address string twice per session */
const _geocodeCache = new Map<string, LatLng | null>();

/**
 * Geocode a free-text address using Nominatim (OpenStreetMap, no API key).
 * Returns LatLng on success, null if the address cannot be resolved.
 * Results are cached in memory for the lifetime of the page.
 */
export async function geocodeAddress(address: string): Promise<LatLng | null> {
  const key = address.trim().toLowerCase();
  if (!key) return null;
  if (_geocodeCache.has(key)) return _geocodeCache.get(key)!;

  try {
    const url =
      `https://nominatim.openstreetmap.org/search` +
      `?q=${encodeURIComponent(address)}` +
      `&format=json&limit=1&addressdetails=0`;
    const res = await fetch(url, {
      headers: { 'Accept-Language': 'en', 'User-Agent': 'GranviaApp/1.0' },
    });
    if (!res.ok) throw new Error('Nominatim error');
    const json = await res.json();
    if (!json.length) { _geocodeCache.set(key, null); return null; }
    const result: LatLng = { lat: parseFloat(json[0].lat), lng: parseFloat(json[0].lon) };
    _geocodeCache.set(key, result);
    return result;
  } catch {
    _geocodeCache.set(key, null);
    return null;
  }
}

/** Build a single address string from site fields for geocoding */
export function buildSiteAddress(site: {
  address?: string | null;
  city?: string | null;
  state?: string | null;
  pincode?: string | null;
}): string {
  return [site.address, site.city, site.state, site.pincode, 'India']
    .filter(Boolean)
    .join(', ');
}

/**
 * Reverse geocode a lat/lng → address components (Nominatim, no API key).
 * Returns null on error or if nothing is found.
 */
export async function reverseGeocode(lat: number, lng: number): Promise<{
  address: string;
  city: string;
  state: string;
  pincode: string;
} | null> {
  try {
    const url =
      `https://nominatim.openstreetmap.org/reverse` +
      `?lat=${lat}&lon=${lng}&format=json&addressdetails=1`;
    const res = await fetch(url, {
      headers: { 'Accept-Language': 'en', 'User-Agent': 'GranviaApp/1.0' },
    });
    if (!res.ok) return null;
    const json = await res.json();
    const a = json.address ?? {};

    const road    = [a.house_number, a.road].filter(Boolean).join(' ');
    const address = road || a.neighbourhood || a.suburb || a.hamlet || '';
    const city    = a.city || a.town || a.village || a.suburb || a.county || '';
    const state   = a.state || '';
    const pincode = a.postcode || '';

    return { address, city, state, pincode };
  } catch {
    return null;
  }
}

/** Browser geolocation as a promise — resolves with LatLng or null on error/denial */
type NativeBridgeWindow = Window & {
  __GRANVIA_APK__?: boolean;
  __GRANVIA_APP_VERSION__?: string;
  ReactNativeWebView?: { postMessage: (message: string) => void };
};

export type LocationFailureReason = 'permission_denied' | 'precise_required' | 'services_disabled' | 'timeout' | 'unavailable' | 'unsupported' | 'cancelled';
export type LocationFix = LatLng & {
  accuracyMeters: number | null;
  acquiredAt: string;
  permissionPrecision: 'precise' | 'approximate' | 'unavailable';
  mocked: boolean | null;
  source: 'native_expo' | 'browser_geolocation';
  acquisitionDurationMs: number;
  appVersion: string | null;
};
export type CurrentPositionResult = { position: LocationFix | null; error: LocationFailureReason | null };
export type LocationAcquisitionOptions = {
  maxAccuracyMeters?: number;
  timeoutMs?: number;
  maxAgeMs?: number;
  signal?: AbortSignal;
  onReading?: (fix: LocationFix) => void;
};

let activeAcquisition: Promise<CurrentPositionResult> | null = null;

/** Obtain a fresh fix in the native Android shell; WebView geolocation is unreliable on some builds. */
function requestNativePosition(options: LocationAcquisitionOptions = {}): Promise<CurrentPositionResult | null> {
  const nativeWindow = window as NativeBridgeWindow;
  if (!nativeWindow.__GRANVIA_APK__ || !nativeWindow.ReactNativeWebView) {
    return Promise.resolve(null);
  }

  return new Promise(resolve => {
    const onResult = (event: Event) => {
      window.clearTimeout(timeoutId);
      window.removeEventListener('granvia-current-position', onResult);
      const detail = (event as CustomEvent<CurrentPositionResult>).detail;
      resolve(detail?.position || detail?.error ? detail : { position: null, error: 'unavailable' });
    };

    const timeoutId = window.setTimeout(() => {
      window.removeEventListener('granvia-current-position', onResult);
      resolve(null);
    }, Math.max(10_000, Number(options.timeoutMs ?? 30_000) + 5_000));

    window.addEventListener('granvia-current-position', onResult);
    nativeWindow.ReactNativeWebView!.postMessage(JSON.stringify({
      type: 'GRANVIA_REQUEST_CURRENT_POSITION',
      maxAccuracyMeters: options.maxAccuracyMeters ?? 50,
      timeoutMs: options.timeoutMs ?? 30_000,
      maxAgeMs: options.maxAgeMs ?? 30_000,
    }));
  });
}

/** Ask the Android shell to prompt the user and open Location Services settings. */
export function requestNativeLocationSettings(): Promise<boolean> {
  const nativeWindow = window as NativeBridgeWindow;
  if (!nativeWindow.__GRANVIA_APK__ || !nativeWindow.ReactNativeWebView) return Promise.resolve(false);

  return new Promise(resolve => {
    const onResult = (event: Event) => {
      window.clearTimeout(timeoutId);
      window.removeEventListener('granvia-location-settings-return', onResult);
      resolve((event as CustomEvent<{ retry?: boolean }>).detail?.retry === true);
    };
    const timeoutId = window.setTimeout(() => {
      window.removeEventListener('granvia-location-settings-return', onResult);
      resolve(false);
    }, 120000);
    window.addEventListener('granvia-location-settings-return', onResult);
    nativeWindow.ReactNativeWebView!.postMessage(JSON.stringify({ type: 'GRANVIA_OPEN_LOCATION_SETTINGS' }));
  });
}

export function requestNativeAppSettings(): Promise<boolean> {
  const nativeWindow = window as NativeBridgeWindow;
  if (!nativeWindow.__GRANVIA_APK__ || !nativeWindow.ReactNativeWebView) return Promise.resolve(false);
  return new Promise(resolve => {
    const onResult = (event: Event) => {
      window.clearTimeout(timeoutId);
      window.removeEventListener('granvia-location-settings-return', onResult);
      resolve((event as CustomEvent<{ retry?: boolean }>).detail?.retry === true);
    };
    const timeoutId = window.setTimeout(() => {
      window.removeEventListener('granvia-location-settings-return', onResult);
      resolve(false);
    }, 120000);
    window.addEventListener('granvia-location-settings-return', onResult);
    nativeWindow.ReactNativeWebView!.postMessage(JSON.stringify({ type: 'GRANVIA_OPEN_APP_SETTINGS' }));
  });
}

function browserAcquisition(options: LocationAcquisitionOptions): Promise<CurrentPositionResult> {
  if (!navigator.geolocation) return Promise.resolve({ position: null, error: 'unsupported' });
  const startedAt = Date.now();
  const timeoutMs = Math.min(120_000, Math.max(5_000, Number(options.timeoutMs ?? 30_000)));
  const maxAgeMs = Math.min(300_000, Math.max(5_000, Number(options.maxAgeMs ?? 30_000)));
  const maxAccuracy = Math.max(5, Number(options.maxAccuracyMeters ?? 50));
  return new Promise(resolve => {
    let best: LocationFix | null = null;
    let completed = false;
    let watchId: number | null = null;
    let timer: number | null = null;
    const finish = (position: LocationFix | null, error: LocationFailureReason | null) => {
      if (completed) return;
      completed = true;
      if (watchId != null) navigator.geolocation.clearWatch(watchId);
      if (timer != null) window.clearTimeout(timer);
      options.signal?.removeEventListener('abort', abort);
      resolve({ position, error });
    };
    const abort = () => finish(null, 'cancelled');
    if (options.signal?.aborted) return abort();
    options.signal?.addEventListener('abort', abort, { once: true });
    timer = window.setTimeout(() => finish(best, best ? null : 'timeout'), timeoutMs);
    watchId = navigator.geolocation.watchPosition(
      pos => {
        const acquiredAtMs = Number(pos.timestamp);
        if (!Number.isFinite(acquiredAtMs) || Date.now() - acquiredAtMs > maxAgeMs || acquiredAtMs > Date.now() + 10_000) return;
        const accuracy = Number.isFinite(pos.coords.accuracy) ? pos.coords.accuracy : null;
        const fix: LocationFix = {
          lat: pos.coords.latitude,
          lng: pos.coords.longitude,
          accuracyMeters: accuracy,
          acquiredAt: new Date(acquiredAtMs).toISOString(),
          permissionPrecision: 'unavailable',
          mocked: null,
          source: 'browser_geolocation',
          acquisitionDurationMs: Date.now() - startedAt,
          appVersion: null,
        };
        if (!Number.isFinite(fix.lat) || !Number.isFinite(fix.lng)) return;
        if (!best || (accuracy != null && (best.accuracyMeters == null || accuracy < best.accuracyMeters))) best = fix;
        options.onReading?.(fix);
        if (accuracy != null && accuracy <= maxAccuracy) finish(fix, null);
      },
      error => {
        const reason: LocationFailureReason = error.code === error.PERMISSION_DENIED
          ? 'permission_denied'
          : error.code === error.TIMEOUT
            ? 'timeout'
            : error.code === error.POSITION_UNAVAILABLE
              ? 'services_disabled'
              : 'unavailable';
        if (!best || reason === 'permission_denied') finish(best, best ? null : reason);
      },
      { enableHighAccuracy: true, timeout: timeoutMs, maximumAge: 0 },
    );
  });
}

export async function acquireHighAccuracyPosition(options: LocationAcquisitionOptions = {}): Promise<CurrentPositionResult> {
  if (activeAcquisition) return activeAcquisition;
  activeAcquisition = (async () => {
    const native = await requestNativePosition(options);
    if (native) return native;
    return browserAcquisition(options);
  })();
  try {
    return await activeAcquisition;
  } finally {
    activeAcquisition = null;
  }
}

export async function getCurrentPositionResult(): Promise<CurrentPositionResult> {
  const native = await requestNativePosition({ maxAccuracyMeters: 100, timeoutMs: 15_000, maxAgeMs: 30_000 });
  if (native?.position) return native;
  if (native?.error === 'permission_denied') return native;
  if (native?.error === 'precise_required') return native;
  if (native?.error === 'services_disabled') {
    const retry = await requestNativeLocationSettings();
    if (retry) return (await requestNativePosition({ maxAccuracyMeters: 100, timeoutMs: 15_000 })) ?? { position: null, error: 'unavailable' };
    return native;
  }
  if (native) return native;

  const first = await browserAcquisition({ maxAccuracyMeters: 100, timeoutMs: 15_000, maxAgeMs: 30_000 });
  if (first.position || (first.error !== 'services_disabled' && first.error !== 'timeout')) return first;

  // A packaged Android WebView reports POSITION_UNAVAILABLE when the device's
  // location service is switched off. Open settings, then retry after return.
  const retry = await requestNativeLocationSettings();
  return retry ? browserAcquisition({ maxAccuracyMeters: 100, timeoutMs: 15_000, maxAgeMs: 30_000 }) : first;
}

export async function getCurrentPosition(): Promise<LatLng | null> {
  return (await getCurrentPositionResult()).position;
}

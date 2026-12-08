import { reverseGeocode as reverseWithNominatim } from '../lib/geoUtils';
import {
  reverseGeocodeWithGoogle,
  searchAddressesWithGoogle,
  type AddressSuggestion,
} from '../components/map/google/googleGeocoding';

export type ResolvedLocationName = {
  address: string;
  city: string;
  state: string;
  pincode: string;
  locality?: string;
  subdistrict?: string;
  district?: string;
  provider: 'google' | 'nominatim';
};

function withTimeout<T>(promise: Promise<T>, timeoutMs: number): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = window.setTimeout(() => reject(new Error('Geocoding timed out.')), timeoutMs);
    promise.then(value => { window.clearTimeout(timer); resolve(value); }, error => { window.clearTimeout(timer); reject(error); });
  });
}

export async function searchSiteAddresses(query: string): Promise<AddressSuggestion[]> {
  return withTimeout(searchAddressesWithGoogle(query), 8_000);
}

/** Address text is advisory only; attendance eligibility always uses coordinates. */
export async function resolveLocationName(lat: number, lng: number, timeoutMs = 2_500): Promise<ResolvedLocationName | null> {
  try {
    const google = await withTimeout(reverseGeocodeWithGoogle(lat, lng), timeoutMs);
    if (google) return { ...google, provider: 'google' };
  } catch {
    // Use the configured free fallback when Google is unavailable.
  }
  try {
    const fallback = await withTimeout(reverseWithNominatim(lat, lng), timeoutMs);
    return fallback ? { ...fallback, provider: 'nominatim' } : null;
  } catch {
    return null;
  }
}

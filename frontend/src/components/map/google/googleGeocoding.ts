import type { LatLng } from '../types';
import { loadGoogleMaps } from './googleMapsLoader';

type SiteAddressResult = {
  address: string;
  city: string;
  state: string;
  pincode: string;
  locality?: string;
  subdistrict?: string;
  district?: string;
};

export type AddressSuggestion = SiteAddressResult & {
  formattedAddress: string;
  placeId: string;
  position: LatLng;
};

function componentValue(components: any[], type: string) {
  return components.find(component => component.types?.includes(type))?.long_name ?? '';
}

function buildAddressLine(components: any[]) {
  const streetNumber = componentValue(components, 'street_number');
  const route = componentValue(components, 'route');
  const premise = componentValue(components, 'premise');
  const sublocality =
    componentValue(components, 'sublocality_level_1') ||
    componentValue(components, 'sublocality');

  return [premise, streetNumber, route, sublocality].filter(Boolean).join(', ');
}

export async function geocodeAddressWithGoogle(address: string): Promise<LatLng | null> {
  const query = address.trim();
  if (!query) return null;

  const maps = await loadGoogleMaps();
  const geocoder = new maps.Geocoder();
  const response = await geocoder.geocode({ address: query, region: 'IN' });
  const location = response.results?.[0]?.geometry?.location;
  return location ? { lat: location.lat(), lng: location.lng() } : null;
}

function suggestionFromResult(result: any): AddressSuggestion | null {
  const location = result.geometry?.location;
  if (!location) return null;
  const components = result.address_components ?? [];
  const locality = componentValue(components, 'locality')
    || componentValue(components, 'sublocality_level_1')
    || componentValue(components, 'village');
  const subdistrict = componentValue(components, 'administrative_area_level_3');
  const district = componentValue(components, 'administrative_area_level_2');
  return {
    formattedAddress: result.formatted_address ?? '',
    placeId: result.place_id ?? '',
    position: { lat: location.lat(), lng: location.lng() },
    address: buildAddressLine(components) || result.formatted_address || '',
    city: locality || subdistrict || district,
    state: componentValue(components, 'administrative_area_level_1'),
    pincode: componentValue(components, 'postal_code'),
    locality,
    subdistrict,
    district,
  };
}

export async function searchAddressesWithGoogle(address: string): Promise<AddressSuggestion[]> {
  const query = address.trim();
  if (!query) return [];
  const maps = await loadGoogleMaps();
  const response = await new maps.Geocoder().geocode({ address: query, region: 'IN', componentRestrictions: { country: 'IN' } });
  return (response.results ?? []).map(suggestionFromResult).filter(Boolean).slice(0, 5) as AddressSuggestion[];
}

export async function reverseGeocodeWithGoogle(lat: number, lng: number): Promise<SiteAddressResult | null> {
  const maps = await loadGoogleMaps();
  const geocoder = new maps.Geocoder();
  const response = await geocoder.geocode({ location: { lat, lng } });
  const result = response.results?.[0];
  if (!result) return null;

  const suggestion = suggestionFromResult(result);
  if (!suggestion) return null;
  const components = result.address_components ?? [];
  const city =
    componentValue(components, 'locality') ||
    componentValue(components, 'administrative_area_level_3') ||
    componentValue(components, 'postal_town');

  return {
    address: suggestion.address,
    city,
    state: componentValue(components, 'administrative_area_level_1'),
    pincode: componentValue(components, 'postal_code'),
    locality: suggestion.locality,
    subdistrict: suggestion.subdistrict,
    district: suggestion.district,
  };
}

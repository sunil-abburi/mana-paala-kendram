import * as Location from 'expo-location';
import { validatePincode } from './validation';

export interface AddressSuggestion {
  id: string;
  title: string;
  street: string;
  pincode: string;
  lat: number;
  lng: number;
}

export interface DetectedLocationResult {
  ok: boolean;
  lat?: number;
  lng?: number;
  street?: string;
  pincode?: string;
  error?: string;
}

const PILOT_SUGGESTIONS: AddressSuggestion[] = [
  {
    id: 'pilot-522408-muppalla',
    title: 'Muppalla Main Rd, Palnadu, AP 522408',
    street: 'Muppalla Main Rd, Muppalla',
    pincode: '522408',
    lat: 16.2981,
    lng: 80.0114,
  },
  {
    id: 'pilot-522408-turkapalem',
    title: 'Turkapalem, Muppalla Mandal, AP 522408',
    street: 'Turkapalem Road, Muppalla',
    pincode: '522408',
    lat: 16.3022,
    lng: 80.0168,
  },
  {
    id: 'pilot-522408-madala',
    title: 'Madala, Muppalla Mandal, AP 522408',
    street: 'Madala Main Road',
    pincode: '522408',
    lat: 16.3065,
    lng: 80.0079,
  },
  {
    id: 'pilot-522601-narasaraopet',
    title: 'Narasaraopet Town, Palnadu, AP 522601',
    street: 'Narasaraopet Main Bazar',
    pincode: '522601',
    lat: 16.2367,
    lng: 80.0472,
  },
  {
    id: 'pilot-522601-arundalpet',
    title: 'Arundalpet, Narasaraopet, AP 522601',
    street: 'Arundalpet, Narasaraopet',
    pincode: '522601',
    lat: 16.2348,
    lng: 80.0492,
  },
  {
    id: 'pilot-522601-prakashnagar',
    title: 'Prakashnagar, Narasaraopet, AP 522601',
    street: 'Prakashnagar, Narasaraopet',
    pincode: '522601',
    lat: 16.2411,
    lng: 80.0531,
  },
];

export async function detectCurrentAddress(): Promise<DetectedLocationResult> {
  try {
    const perm = await Location.requestForegroundPermissionsAsync();
    if (perm.status !== 'granted') {
      return { ok: false, error: 'Location permission denied. You can search or type manually.' };
    }

    const pos = await Location.getCurrentPositionAsync({
      accuracy: Location.Accuracy.Balanced,
    });
    const lat = Number(pos.coords.latitude.toFixed(6));
    const lng = Number(pos.coords.longitude.toFixed(6));

    let street = '';
    let pincode = '';

    try {
      const geo = await Location.reverseGeocodeAsync({ latitude: lat, longitude: lng });
      const first = geo?.[0];
      if (first) {
        const parts = [first.name, first.street, first.district, first.city || first.subregion]
          .filter(Boolean)
          .filter((v, idx, arr) => arr.indexOf(v) === idx);
        street = parts.slice(0, 3).join(', ');
        if (first.postalCode && validatePincode(first.postalCode)) {
          pincode = first.postalCode.trim();
        }
      }
    } catch {
      // Fallback to OSM Nominatim reverse geocoding below
    }

    if (!street || !pincode) {
      try {
        const url = `https://nominatim.openstreetmap.org/reverse?format=json&lat=${lat}&lon=${lng}&addressdetails=1`;
        const resp = await fetch(url, {
          headers: { 'User-Agent': 'ManaPaalaKendram/1.0' },
        });
        const data = (await resp.json()) as {
          display_name?: string;
          address?: {
            road?: string;
            suburb?: string;
            village?: string;
            town?: string;
            city?: string;
            postcode?: string;
          };
        };
        if (data?.address) {
          const a = data.address;
          if (!street) {
            street = [a.road, a.suburb || a.village || a.town || a.city]
              .filter(Boolean)
              .join(', ');
          }
          if (!pincode && a.postcode && validatePincode(a.postcode)) {
            pincode = a.postcode.trim();
          }
        }
        if (!street && data?.display_name) {
          street = data.display_name.split(',').slice(0, 3).join(', ').trim();
        }
      } catch {
        // Return coordinates cleanly even if offline
      }
    }

    return { ok: true, lat, lng, street, pincode };
  } catch (e) {
    return {
      ok: false,
      error: e instanceof Error ? e.message : 'Unable to detect GPS right now.',
    };
  }
}

export async function searchAddressSuggestions(query: string): Promise<AddressSuggestion[]> {
  const q = query.trim().toLowerCase();
  if (q.length < 2) return [];

  const localMatches = PILOT_SUGGESTIONS.filter(
    (s) => s.title.toLowerCase().includes(q) || s.pincode.includes(q)
  );

  try {
    const url = `https://nominatim.openstreetmap.org/search?format=json&addressdetails=1&countrycodes=in&limit=5&q=${encodeURIComponent(
      query.trim()
    )}`;
    const resp = await fetch(url, {
      headers: { 'User-Agent': 'ManaPaalaKendram/1.0' },
    });
    const rows = (await resp.json()) as Array<{
      place_id?: number;
      display_name?: string;
      lat?: string;
      lon?: string;
      address?: {
        road?: string;
        suburb?: string;
        village?: string;
        town?: string;
        city?: string;
        postcode?: string;
      };
    }>;

    const remote: AddressSuggestion[] = (rows ?? [])
      .filter((r) => r.lat && r.lon && r.display_name)
      .map((r, idx) => {
        const a = r.address ?? {};
        const shortStreet =
          [a.road, a.suburb || a.village || a.town || a.city].filter(Boolean).join(', ') ||
          r.display_name!.split(',').slice(0, 2).join(', ').trim();
        const pin = a.postcode && validatePincode(a.postcode) ? a.postcode.trim() : '';
        return {
          id: `osm-${r.place_id ?? idx}`,
          title: r.display_name!.split(',').slice(0, 4).join(', ').trim(),
          street: shortStreet,
          pincode: pin,
          lat: Number(Number(r.lat).toFixed(6)),
          lng: Number(Number(r.lon).toFixed(6)),
        };
      });

    const combined = [...localMatches];
    for (const item of remote) {
      if (!combined.some((c) => c.title.toLowerCase() === item.title.toLowerCase())) {
        combined.push(item);
      }
    }
    return combined.slice(0, 6);
  } catch {
    return localMatches;
  }
}

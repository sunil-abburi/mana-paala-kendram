import { validatePincode } from './validation';

export interface PincodeInfo {
  valid: boolean;
  pincode: string;
  areaLabel: string;
  district: string;
  state: string;
  source: 'local-pilot' | 'indiapost-api' | 'format-only';
}

const KNOWN_PILOT_PINS: Record<string, { areaLabel: string; district: string; state: string }> = {
  '522408': {
    areaLabel: 'Muppalla / Turkapalem / Madala',
    district: 'Palnadu (Guntur)',
    state: 'Andhra Pradesh',
  },
  '522601': {
    areaLabel: 'Narasaraopet / Arundalpet / Prakashnagar',
    district: 'Palnadu (Guntur)',
    state: 'Andhra Pradesh',
  },
};

export async function lookupIndianPincode(pin: string): Promise<PincodeInfo> {
  const clean = pin.trim();
  if (!validatePincode(clean)) {
    return {
      valid: false,
      pincode: clean,
      areaLabel: '',
      district: '',
      state: '',
      source: 'format-only',
    };
  }

  const pilot = KNOWN_PILOT_PINS[clean];
  if (pilot) {
    return {
      valid: true,
      pincode: clean,
      ...pilot,
      source: 'local-pilot',
    };
  }

  try {
    const resp = await fetch(`https://api.postalpincode.in/pincode/${clean}`);
    const data = (await resp.json()) as Array<{
      Status?: string;
      PostOffice?: Array<{ Name?: string; District?: string; State?: string }>;
    }>;
    const first = data?.[0];
    if (first?.Status === 'Success' && first.PostOffice?.length) {
      const po = first.PostOffice[0];
      return {
        valid: true,
        pincode: clean,
        areaLabel: first.PostOffice.slice(0, 3).map((p) => p.Name).filter(Boolean).join(', '),
        district: po.District ?? '',
        state: po.State ?? '',
        source: 'indiapost-api',
      };
    }
    return {
      valid: false,
      pincode: clean,
      areaLabel: '',
      district: '',
      state: '',
      source: 'indiapost-api',
    };
  } catch {
    return {
      valid: true,
      pincode: clean,
      areaLabel: '',
      district: '',
      state: '',
      source: 'format-only',
    };
  }
}

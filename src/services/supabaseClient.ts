import { Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as SecureStore from 'expo-secure-store';
import { createClient, SupabaseClient } from '@supabase/supabase-js';
import { validateOtpCode, validatePassword, validateRequiredEmail } from '../utils/validation';
import {
  CloudConfig,
  DailyOverride,
  DeliveryLog,
  Language,
  PaymentRecord,
  Subscription,
  UserRole,
  UserSession,
  VendorProfile,
} from '../types';

const secureStorageAdapter = {
  getItem: async (key: string) => {
    if (Platform.OS === 'web') return AsyncStorage.getItem(key);
    return SecureStore.getItemAsync(key);
  },
  setItem: async (key: string, value: string) => {
    if (Platform.OS === 'web') return AsyncStorage.setItem(key, value);
    return SecureStore.setItemAsync(key, value);
  },
  removeItem: async (key: string) => {
    if (Platform.OS === 'web') return AsyncStorage.removeItem(key);
    return SecureStore.deleteItemAsync(key);
  },
};

let cachedClientKey = '';
let cachedClient: SupabaseClient | null = null;

export function normalizeSupabaseUrl(raw: string): string {
  return raw
    .trim()
    .replace(/\/+(rest|auth|storage|realtime)\/v1\/*$/i, '')
    .replace(/\/+$/, '');
}

export function isCloudConfigured(cfg: CloudConfig): boolean {
  const cleanUrl = normalizeSupabaseUrl(cfg.supabaseUrl);
  return cleanUrl.startsWith('https://') && cfg.supabaseAnonKey.trim().length > 20;
}

export function getSupabaseClient(cfg: CloudConfig): SupabaseClient | null {
  if (!isCloudConfigured(cfg)) return null;
  const cleanUrl = normalizeSupabaseUrl(cfg.supabaseUrl);
  const cleanKey = cfg.supabaseAnonKey.trim();
  const key = `${cleanUrl}|${cleanKey}`;
  if (cachedClient && cachedClientKey === key) return cachedClient;
  cachedClientKey = key;
  cachedClient = createClient(cleanUrl, cleanKey, {
    auth: {
      storage: secureStorageAdapter,
      autoRefreshToken: true,
      persistSession: true,
      detectSessionInUrl: false,
    },
  });
  return cachedClient;
}

export async function testSupabaseConnection(cfg: CloudConfig): Promise<{ ok: boolean; message: string }> {
  const client = getSupabaseClient(cfg);
  if (!client) {
    return { ok: false, message: 'Add valid EXPO_PUBLIC_SUPABASE_URL and EXPO_PUBLIC_SUPABASE_ANON_KEY in .env' };
  }
  try {
    const { error } = await client.from('vendors').select('id').limit(1);
    if (error) return { ok: false, message: error.message };
    return { ok: true, message: 'Connected cleanly to Supabase PostgreSQL!' };
  } catch (e) {
    return { ok: false, message: e instanceof Error ? e.message : 'Network error' };
  }
}

export async function cloudSignUp(
  cfg: CloudConfig,
  input: {
    role: UserRole;
    name: string;
    phone: string;
    username: string;
    password: string;
    pincode: string;
    recoveryEmail?: string;
    lang: Language;
  }
): Promise<{ ok: boolean; session?: UserSession; errorMessage?: string }> {
  const client = getSupabaseClient(cfg);
  if (!client) return { ok: false, errorMessage: 'Cloud not configured' };

  const cleanPhone = input.phone.trim();
  const cleanEmail = input.recoveryEmail?.trim().toLowerCase() ?? '';
  const authEmail = cleanEmail || `${cleanPhone}@users.manapaalakendram.in`;

  await client.auth.signOut().catch(() => {});

  const { data, error } = await client.auth.signUp({
    email: authEmail,
    password: input.password,
  });

  if (error || !data.user) {
    const rawMsg = error?.message ?? 'Could not create cloud account.';
    if (rawMsg.toLowerCase().includes('already registered')) {
      return {
        ok: false,
        errorMessage:
          input.lang === 'te'
            ? `ఇప్పటికే నమోదైన ఖాతా (${authEmail}). వేరే మొబైల్ నంబర్ & రికవరీ ఇమెయిల్ ఖాళీగా ఉంచి ప్రయత్నించండి, లేదా లాగిన్ అవ్వండి.`
            : `Already registered in Supabase (${authEmail}). Use a different phone AND leave Recovery Email blank (or use a different email), or tap Sign In.`,
      };
    }
    return { ok: false, errorMessage: rawMsg };
  }

  if (!data.session) {
    return {
      ok: false,
      errorMessage:
        'Turn OFF "Confirm email" in Supabase Dashboard -> Authentication -> Providers -> Email so village users can sign up without email.',
    };
  }

  const consentAt = new Date().toISOString();
  const { error: profErr } = await client.from('profiles').upsert(
    {
      id: data.user.id,
      role: input.role,
      full_name: input.name.trim(),
      phone: cleanPhone,
      username: input.username.trim(),
      pincode: input.pincode.trim(),
      recovery_email: cleanEmail || null,
      preferred_lang: input.lang,
      dpdp_consent_at: consentAt,
    },
    { onConflict: 'id' }
  );

  if (profErr) {
    await client.auth.signOut().catch(() => {});
    return { ok: false, errorMessage: profErr.message };
  }

  return {
    ok: true,
    session: {
      id: data.user.id,
      role: input.role,
      name: input.name.trim(),
      phone: cleanPhone,
      username: input.username.trim(),
      pincode: input.pincode.trim(),
      recoveryEmail: cleanEmail || undefined,
      dpdpConsentAt: consentAt,
    },
  };
}

export async function cloudSendPasswordReset(
  cfg: CloudConfig,
  email: string,
  lang: Language = 'en'
): Promise<{ ok: boolean; message: string }> {
  const client = getSupabaseClient(cfg);
  if (!client) return { ok: false, message: 'Cloud not configured.' };
  const cleanEmail = email.trim().toLowerCase();
  if (!validateRequiredEmail(cleanEmail)) {
    return {
      ok: false,
      message:
        lang === 'te'
          ? 'సరైన రికవరీ ఇమెయిల్ చిరునామా నమోదు చేయండి.'
          : 'Enter a valid Recovery Email address.',
    };
  }

  const { data: rpcEmail, error: rpcErr } = await client.rpc('resolve_login_email', {
    p_identifier: cleanEmail,
  });
  if (rpcErr || typeof rpcEmail !== 'string' || rpcEmail.trim().toLowerCase() !== cleanEmail) {
    return {
      ok: false,
      message:
        lang === 'te'
          ? 'ఈ రికవరీ ఇమెయిల్‌తో ఏ ఖాతా నమోదు కాలేదు. ఫోన్-మాత్రమే ఖాతా అయితే sunil.abburi.tech@gmail.com కు మెయిల్ చేయండి.'
          : 'No account is registered with this Recovery Email. Phone-only accounts can contact sunil.abburi.tech@gmail.com.',
    };
  }

  const { error } = await client.auth.resetPasswordForEmail(cleanEmail);
  if (error) return { ok: false, message: error.message };
  return {
    ok: true,
    message:
      lang === 'te'
        ? '6-అంకెల రీసెట్ కోడ్ మీ ఇమెయిల్‌కు పంపబడింది. ఇన్‌బాక్స్ / Spam ఫోల్డర్ చూడండి.'
        : '6-digit reset code sent! Check your Inbox and Spam folder.',
  };
}

export async function cloudVerifyRecoveryAndSetPassword(
  cfg: CloudConfig,
  email: string,
  token: string,
  newPassword: string,
  lang: Language = 'en'
): Promise<{ ok: boolean; message: string }> {
  const client = getSupabaseClient(cfg);
  if (!client) return { ok: false, message: 'Cloud not configured.' };

  const cleanEmail = email.trim().toLowerCase();
  const cleanToken = token.trim();
  if (!validateRequiredEmail(cleanEmail)) {
    return {
      ok: false,
      message: lang === 'te' ? 'సరైన రికవరీ ఇమెయిల్ నమోదు చేయండి.' : 'Enter a valid Recovery Email.',
    };
  }
  if (!validateOtpCode(cleanToken)) {
    return {
      ok: false,
      message: lang === 'te' ? 'ఇమెయిల్‌లో వచ్చిన 6-అంకెల కోడ్ నమోదు చేయండి.' : 'Enter the 6-digit code from your email.',
    };
  }
  if (!validatePassword(newPassword)) {
    return {
      ok: false,
      message: lang === 'te' ? 'కొత్త పాస్‌వర్డ్ కనీసం 6 అక్షరాలు ఉండాలి.' : 'New password must be at least 6 characters.',
    };
  }

  const { data, error } = await client.auth.verifyOtp({
    email: cleanEmail,
    token: cleanToken,
    type: 'recovery',
  });
  if (error || !data.session) {
    return {
      ok: false,
      message: error?.message ?? (lang === 'te' ? 'కోడ్ తప్పు లేదా గడువు ముగిసింది.' : 'Invalid or expired reset code.'),
    };
  }

  const { error: updErr } = await client.auth.updateUser({ password: newPassword });
  await client.auth.signOut().catch(() => {});
  if (updErr) {
    return { ok: false, message: updErr.message };
  }

  return {
    ok: true,
    message:
      lang === 'te'
        ? 'పాస్‌వర్డ్ మార్చబడింది! ఇప్పుడు కొత్త పాస్‌వర్డ్‌తో లాగిన్ అవ్వండి.'
        : 'Password updated! Close this and Sign In with your new password.',
  };
}

export async function cloudSignIn(
  cfg: CloudConfig,
  identifier: string,
  password: string
): Promise<{ ok: boolean; session?: UserSession; errorMessage?: string }> {
  const client = getSupabaseClient(cfg);
  if (!client) return { ok: false, errorMessage: 'Cloud not configured' };

  const clean = identifier.trim();
  let loginEmail = '';

  const { data: rpcEmail, error: rpcErr } = await client.rpc('resolve_login_email', {
    p_identifier: clean,
  });

  if (!rpcErr && typeof rpcEmail === 'string' && rpcEmail.includes('@')) {
    loginEmail = rpcEmail;
  } else if (/^[6-9][0-9]{9}$/.test(clean)) {
    loginEmail = `${clean}@users.manapaalakendram.in`;
  } else {
    return { ok: false, errorMessage: 'Account not found. Check username/mobile or Create Account.' };
  }

  const { data, error } = await client.auth.signInWithPassword({
    email: loginEmail,
    password,
  });

  if (error || !data.user) {
    return { ok: false, errorMessage: error?.message ?? 'Invalid login credentials.' };
  }

  const { data: prof, error: profErr } = await client
    .from('profiles')
    .select('*')
    .eq('id', data.user.id)
    .single();

  if (profErr || !prof) {
    return { ok: false, errorMessage: profErr?.message ?? 'Profile record missing.' };
  }

  return {
    ok: true,
    session: {
      id: String(prof.id),
      role: prof.role as UserRole,
      name: String(prof.full_name),
      phone: String(prof.phone),
      username: String(prof.username),
      pincode: String(prof.pincode),
      recoveryEmail: prof.recovery_email ? String(prof.recovery_email) : undefined,
      dpdpConsentAt: String(prof.dpdp_consent_at),
    },
  };
}

export async function fetchAllCloudState(cfg: CloudConfig): Promise<{
  vendors: VendorProfile[];
  subscriptions: Subscription[];
  overrides: DailyOverride[];
  logs: DeliveryLog[];
  payments: PaymentRecord[];
} | null> {
  const client = getSupabaseClient(cfg);
  if (!client) return null;
  try {
    const [vRes, sRes, oRes, lRes, pRes, contactRes] = await Promise.all([
      client.from('vendors').select('*'),
      client.from('subscriptions').select('*'),
      client.from('daily_overrides').select('*'),
      client.from('delivery_logs').select('*'),
      client.from('monthly_payments').select('*'),
      Promise.resolve(client.rpc('get_my_vendor_contacts')).catch(() => ({ data: [] })),
    ]);

    const vendorPhones = new Map<string, string>();
    if (Array.isArray((contactRes as { data?: unknown })?.data)) {
      for (const row of (contactRes as { data: Array<{ vendor_id?: string; phone?: string }> }).data) {
        if (row.vendor_id && row.phone) {
          vendorPhones.set(String(row.vendor_id), String(row.phone));
        }
      }
    }

    const vendors: VendorProfile[] = (vRes.data ?? []).map((r) => ({
      id: String(r.id),
      ownerUserId: String(r.owner_user_id),
      dairyName: String(r.dairy_name),
      dairyNameTe: String(r.dairy_name_te ?? r.dairy_name),
      ownerName: '',
      phone: vendorPhones.get(String(r.id)) ?? '',
      upiId: String(r.upi_id),
      fssaiNo: r.fssai_no ? String(r.fssai_no) : undefined,
      pincodes: Array.isArray(r.service_pincodes) ? r.service_pincodes.map(String) : [],
      areas: String(r.areas ?? ''),
      areasTe: String(r.areas ?? ''),
      buffaloRate: Number(r.buffalo_rate),
      cowRate: Number(r.cow_rate),
      morningWindow: String(r.morning_window ?? '5:30 AM - 7:30 AM'),
      cutoffHour: Number(r.cutoff_hour ?? 21),
      verified: Boolean(r.verified),
    }));

    const subscriptions: Subscription[] = (sRes.data ?? []).map((r) => ({
      id: String(r.id),
      customerId: String(r.customer_id ?? ''),
      customerName: String(r.customer_name),
      customerPhone: String(r.customer_phone),
      vendorId: String(r.vendor_id),
      milkType: r.milk_type === 'cow' ? 'cow' : 'buffalo',
      dailyLitres: Number(r.daily_litres),
      ratePerLitre: Number(r.rate_per_litre),
      pincode: String(r.pincode),
      street: String(r.street),
      landmark: String(r.landmark),
      doorstepLat: Number(r.doorstep_lat),
      doorstepLng: Number(r.doorstep_lng),
      routeOrder: Number(r.route_order ?? 1),
      active: Boolean(r.active),
    }));

    const overrides: DailyOverride[] = (oRes.data ?? []).map((r) => ({
      id: String(r.id),
      subscriptionId: String(r.subscription_id),
      date: String(r.target_date),
      type: r.override_type === 'extra' ? 'extra' : 'pause',
      extraLitres: Number(r.extra_litres ?? 0),
      createdAt: String(r.created_at),
      synced: true,
    }));

    const logs: DeliveryLog[] = (lRes.data ?? []).map((r) => ({
      id: String(r.id),
      subscriptionId: String(r.subscription_id),
      date: String(r.delivery_date),
      deliveredLitres: Number(r.delivered_litres ?? 0),
      status: r.status === 'skipped' ? 'skipped' : 'delivered',
      markedAt: String(r.marked_at),
      editedAt: r.edited_at ? String(r.edited_at) : undefined,
      synced: true,
    }));

    const payments: PaymentRecord[] = (pRes.data ?? []).map((r) => ({
      id: String(r.id),
      subscriptionId: String(r.subscription_id),
      month: String(r.bill_month),
      amount: Number(r.amount),
      mode: r.mode === 'cash' ? 'cash' : 'upi',
      status: r.status as PaymentRecord['status'],
      referenceNote: r.reference_note ? String(r.reference_note) : undefined,
      updatedAt: String(r.updated_at),
      synced: true,
    }));

    return { vendors, subscriptions, overrides, logs, payments };
  } catch {
    return null;
  }
}

export async function pushVendorToCloud(
  cfg: CloudConfig,
  v: VendorProfile
): Promise<{ id: string | null; error?: string }> {
  const client = getSupabaseClient(cfg);
  if (!client) return { id: null, error: 'Cloud not configured' };
  const payload = {
    owner_user_id: v.ownerUserId,
    dairy_name: v.dairyName,
    dairy_name_te: v.dairyNameTe,
    upi_id: v.upiId,
    fssai_no: v.fssaiNo ?? null,
    service_pincodes: v.pincodes,
    areas: v.areas,
    buffalo_rate: v.buffaloRate,
    cow_rate: v.cowRate,
    morning_window: v.morningWindow,
    cutoff_hour: v.cutoffHour,
    verified: v.verified,
  };
  try {
    const isUuid = /^[0-9a-f-]{36}$/i.test(v.id);
    const query = isUuid
      ? client.from('vendors').update(payload).eq('id', v.id).select('id').single()
      : client.from('vendors').insert(payload).select('id').single();
    const { data, error } = await query;
    if (error || !data) {
      return { id: null, error: error?.message ?? 'Failed to save vendor in cloud.' };
    }
    return { id: String(data.id) };
  } catch (e) {
    return { id: null, error: e instanceof Error ? e.message : 'Network error' };
  }
}

export async function pushSubscriptionToCloud(
  cfg: CloudConfig,
  sub: Subscription
): Promise<{ id: string | null; error?: string }> {
  const client = getSupabaseClient(cfg);
  if (!client) return { id: null, error: 'Cloud not configured' };
  const payload = {
    customer_id: /^[0-9a-f-]{36}$/i.test(sub.customerId) ? sub.customerId : null,
    customer_name: sub.customerName,
    customer_phone: sub.customerPhone,
    vendor_id: sub.vendorId,
    milk_type: sub.milkType,
    daily_litres: sub.dailyLitres,
    rate_per_litre: sub.ratePerLitre,
    pincode: sub.pincode,
    street: sub.street,
    landmark: sub.landmark,
    doorstep_lat: sub.doorstepLat,
    doorstep_lng: sub.doorstepLng,
    route_order: sub.routeOrder,
    active: sub.active,
  };
  try {
    const isUuid = /^[0-9a-f-]{36}$/i.test(sub.id);
    const query = isUuid
      ? client.from('subscriptions').update(payload).eq('id', sub.id).select('id').single()
      : client.from('subscriptions').insert(payload).select('id').single();
    const { data, error } = await query;
    if (error || !data) {
      return { id: null, error: error?.message ?? 'Failed to save subscription in cloud.' };
    }
    return { id: String(data.id) };
  } catch (e) {
    return { id: null, error: e instanceof Error ? e.message : 'Network error' };
  }
}

export async function pushOverrideToCloud(cfg: CloudConfig, ovr: DailyOverride): Promise<boolean> {
  const client = getSupabaseClient(cfg);
  if (!client || !/^[0-9a-f-]{36}$/i.test(ovr.subscriptionId)) return false;
  try {
    const { error } = await client.from('daily_overrides').upsert(
      {
        subscription_id: ovr.subscriptionId,
        target_date: ovr.date,
        override_type: ovr.type,
        extra_litres: ovr.extraLitres,
      },
      { onConflict: 'subscription_id,target_date' }
    );
    return !error;
  } catch {
    return false;
  }
}

export async function deleteOverrideFromCloud(
  cfg: CloudConfig,
  subscriptionId: string,
  dateStr: string
): Promise<boolean> {
  const client = getSupabaseClient(cfg);
  if (!client || !/^[0-9a-f-]{36}$/i.test(subscriptionId)) return false;
  try {
    const { error } = await client
      .from('daily_overrides')
      .delete()
      .eq('subscription_id', subscriptionId)
      .eq('target_date', dateStr);
    return !error;
  } catch {
    return false;
  }
}

export async function pushDeliveryLogToCloud(cfg: CloudConfig, log: DeliveryLog): Promise<boolean> {
  const client = getSupabaseClient(cfg);
  if (!client || !/^[0-9a-f-]{36}$/i.test(log.subscriptionId)) return false;
  try {
    const { error } = await client.from('delivery_logs').upsert(
      {
        subscription_id: log.subscriptionId,
        delivery_date: log.date,
        delivered_litres: log.deliveredLitres,
        status: log.status,
        marked_at: log.markedAt,
        edited_at: log.editedAt ?? null,
      },
      { onConflict: 'subscription_id,delivery_date' }
    );
    return !error;
  } catch {
    return false;
  }
}

export async function pushPaymentToCloud(cfg: CloudConfig, pay: PaymentRecord): Promise<boolean> {
  const client = getSupabaseClient(cfg);
  if (!client || !/^[0-9a-f-]{36}$/i.test(pay.subscriptionId)) return false;
  try {
    const { error } = await client.from('monthly_payments').upsert(
      {
        subscription_id: pay.subscriptionId,
        bill_month: pay.month,
        amount: pay.amount,
        mode: pay.mode,
        status: pay.status,
        reference_note: pay.referenceNote ?? null,
        updated_at: pay.updatedAt,
      },
      { onConflict: 'subscription_id,bill_month' }
    );
    return !error;
  } catch {
    return false;
  }
}

export async function cloudUpdateMyProfile(
  cfg: CloudConfig,
  input: {
    name: string;
    phone: string;
    pincode: string;
    recoveryEmail?: string;
    lang: Language;
  }
): Promise<{ ok: boolean; message: string }> {
  const client = getSupabaseClient(cfg);
  if (!client) return { ok: false, message: 'Cloud not configured.' };
  const cleanEmail = input.recoveryEmail?.trim().toLowerCase() || null;
  try {
    const { error } = await client.rpc('update_my_profile', {
      p_full_name: input.name.trim(),
      p_phone: input.phone.trim(),
      p_pincode: input.pincode.trim(),
      p_recovery_email: cleanEmail,
    });
    if (error) {
      const msg = error.message ?? '';
      if (error.code === 'PGRST202' || msg.includes('Could not find the function')) {
        return {
          ok: false,
          message:
            input.lang === 'te'
              ? 'క్లౌడ్ ప్రొఫైల్ అప్‌డేట్ కోసం దయచేసి Supabase SQL Editor లో తాజా schema.sql ని ఒకసారి రన్ చేయండి.'
              : 'Run the updated supabase/schema.sql once in Supabase SQL Editor to enable cloud profile updates.',
        };
      }
      return { ok: false, message: msg || 'Failed to update profile.' };
    }
    return {
      ok: true,
      message: input.lang === 'te' ? 'మీ ప్రొఫైల్ వివరాలు సేవ్ అయ్యాయి.' : 'Your profile has been updated.',
    };
  } catch (e) {
    return { ok: false, message: e instanceof Error ? e.message : 'Network error' };
  }
}

export async function cloudSignOut(cfg: CloudConfig): Promise<void> {
  const client = getSupabaseClient(cfg);
  if (client) {
    await client.auth.signOut().catch(() => {});
  }
}

export async function cloudDeleteMyAccount(cfg: CloudConfig): Promise<boolean> {
  const client = getSupabaseClient(cfg);
  if (!client) return false;
  try {
    const { data, error } = await client.rpc('delete_my_account');
    return !error && Boolean(data);
  } catch {
    return false;
  }
}

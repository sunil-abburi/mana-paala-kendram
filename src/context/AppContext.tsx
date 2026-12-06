import React, { createContext, useContext, useEffect, useRef, useState } from 'react';
import { Alert, AppState } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  CloudConfig,
  DailyOverride,
  DeliveryLog,
  Language,
  MilkType,
  PaymentRecord,
  RegisteredAccount,
  Subscription,
  UserRole,
  UserSession,
  VendorProfile,
} from '../types';
import {
  EMPTY_ACCOUNTS,
  EMPTY_LOGS,
  EMPTY_PAYMENTS,
  EMPTY_SUBSCRIPTIONS,
  EMPTY_VENDORS,
} from '../data/seedData';
import {
  buildPauseRangeDates,
  canEditDeliveryLog,
  canModifyForDate,
  evaluateSubscriptionCancellation,
  toDateStr,
} from '../utils/rules';
import {
  cloudDeleteMyAccount,
  cloudSendPasswordReset,
  cloudSignIn,
  cloudSignOut,
  cloudSignUp,
  cloudUpdateMyProfile,
  cloudVerifyRecoveryAndSetPassword,
  deleteOverrideFromCloud,
  fetchAllCloudState,
  isCloudConfigured,
  pushDeliveryLogToCloud,
  pushOverrideToCloud,
  pushPaymentToCloud,
  pushSubscriptionToCloud,
  pushVendorToCloud,
} from '../services/supabaseClient';
import { sendLocalAlert } from '../services/notifications';

const STORAGE_KEY = 'mana_paala_kendram_v2_real_state';

interface PersistedState {
  lang: Language;
  accounts: RegisteredAccount[];
  session: UserSession | null;
  vendors: VendorProfile[];
  subscriptions: Subscription[];
  overrides: DailyOverride[];
  logs: DeliveryLog[];
  payments: PaymentRecord[];
  simulateOffline: boolean;
  cloudConfig: CloudConfig;
}

interface AuthResult {
  ok: boolean;
  errorKey?: string;
  customError?: string;
}

interface AppContextValue extends PersistedState {
  loading: boolean;
  setLanguage: (lang: Language) => void;
  registerAccount: (input: {
    role: UserRole;
    name: string;
    phone: string;
    username: string;
    password: string;
    pincode: string;
    recoveryEmail?: string;
  }) => Promise<AuthResult>;
  signInAccount: (identifier: string, password: string) => Promise<AuthResult>;
  requestPasswordReset: (input: {
    email?: string;
    phone?: string;
    username?: string;
    newPassword?: string;
  }) => Promise<{ ok: boolean; message: string }>;
  confirmPasswordResetOtp: (input: {
    email: string;
    code: string;
    newPassword: string;
  }) => Promise<{ ok: boolean; message: string }>;
  updateMyProfile: (input: {
    name: string;
    phone: string;
    pincode: string;
    recoveryEmail?: string;
  }) => Promise<{ ok: boolean; message: string }>;
  logout: () => void;
  deleteAllMyData: () => Promise<boolean>;
  toggleSimulateOffline: () => void;
  syncPendingRecords: () => Promise<void>;
  refreshCloudData: () => Promise<void>;
  getMyVendorProfile: () => VendorProfile | undefined;
  saveVendorProfile: (input: {
    dairyName: string;
    dairyNameTe: string;
    upiId: string;
    fssaiNo?: string;
    pincodes: string[];
    areas: string;
    areasTe: string;
    buffaloRate: number;
    cowRate: number;
    morningWindow: string;
  }) => void;
  addCustomerToRoute: (input: {
    customerName: string;
    customerPhone: string;
    milkType: MilkType;
    dailyLitres: number;
    pincode: string;
    street: string;
    landmark: string;
    doorstepLat: number;
    doorstepLng: number;
  }) => { ok: boolean; error?: string };
  getCustomerSubscription: () => Subscription | undefined;
  requestDailyOverride: (
    subscriptionId: string,
    targetDateStr: string,
    type: 'pause' | 'extra',
    extraLitres?: number
  ) => { ok: boolean; messageKey: string; effectiveDate?: string };
  requestMultiDayPause: (
    subscriptionId: string,
    startDateStr: string,
    daysCount: number
  ) => { ok: boolean; dates: string[]; skippedDates: string[] };
  clearOverrideForDate: (subscriptionId: string, targetDateStr: string) => { ok: boolean; reason?: string };
  deactivateSubscription: (subscriptionId: string) => { ok: boolean; error?: string };
  cancelMySubscription: (subscriptionId: string) => Promise<{
    ok: boolean;
    reason?: string;
    message: string;
    dueAmount?: number;
  }>;
  markDelivery: (
    subscriptionId: string,
    dateStr: string,
    status: 'delivered' | 'skipped',
    litres: number
  ) => { ok: boolean; locked?: boolean };
  updateDoorstepLocation: (
    subscriptionId: string,
    lat: number,
    lng: number,
    street?: string,
    landmark?: string
  ) => void;
  subscribeToVendor: (input: {
    vendorId: string;
    milkType: MilkType;
    dailyLitres: number;
    street: string;
    landmark: string;
    doorstepLat: number;
    doorstepLng: number;
  }) => { ok: boolean; error?: string };
  recordCustomerUpiPaid: (subscriptionId: string, monthPrefix: string, amount: number, refNote?: string) => void;
  confirmVendorPayment: (subscriptionId: string, monthPrefix: string, amount: number, mode: 'upi' | 'cash') => void;
  saveCloudConfig: (cfg: CloudConfig) => void;
}

const AppContext = createContext<AppContextValue | undefined>(undefined);

function getEnvCloudConfig(): CloudConfig {
  return {
    supabaseUrl: process.env.EXPO_PUBLIC_SUPABASE_URL ?? '',
    supabaseAnonKey: process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY ?? '',
  };
}

function getDefaultState(): PersistedState {
  return {
    lang: 'te',
    accounts: EMPTY_ACCOUNTS,
    session: null,
    vendors: EMPTY_VENDORS,
    subscriptions: EMPTY_SUBSCRIPTIONS,
    overrides: [],
    logs: EMPTY_LOGS,
    payments: EMPTY_PAYMENTS,
    simulateOffline: false,
    cloudConfig: getEnvCloudConfig(),
  };
}

export const AppProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [state, setState] = useState<PersistedState>(getDefaultState);
  const [loading, setLoading] = useState(true);
  const stateRef = useRef(state);
  stateRef.current = state;

  const updateState = (updater: (prev: PersistedState) => PersistedState) => {
    setState((prev) => {
      const next = updater(prev);
      stateRef.current = next;
      AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(next)).catch(() => {});
      return next;
    });
  };

  const refreshCloudDataWithConfig = async (cfg: CloudConfig) => {
    if (!isCloudConfigured(cfg)) return;
    const remote = await fetchAllCloudState(cfg);
    if (!remote) return;
    updateState((prev) => {
      const unsyncedLogs = prev.logs.filter((l) => !l.synced);
      const mergedLogs = [
        ...remote.logs.filter(
          (rl) => !unsyncedLogs.some((ul) => ul.subscriptionId === rl.subscriptionId && ul.date === rl.date)
        ),
        ...unsyncedLogs,
      ];
      const unsyncedOverrides = prev.overrides.filter((o) => o.synced === false);
      const mergedOverrides = [
        ...remote.overrides.filter(
          (ro) => !unsyncedOverrides.some((uo) => uo.subscriptionId === ro.subscriptionId && uo.date === ro.date)
        ),
        ...unsyncedOverrides,
      ];
      const unsyncedPayments = prev.payments.filter((p) => p.synced === false);
      const mergedPayments = [
        ...remote.payments.filter(
          (rp) => !unsyncedPayments.some((up) => up.subscriptionId === rp.subscriptionId && up.month === rp.month)
        ),
        ...unsyncedPayments,
      ];
      return {
        ...prev,
        vendors: remote.vendors,
        subscriptions: remote.subscriptions,
        overrides: mergedOverrides,
        logs: mergedLogs,
        payments: mergedPayments,
      };
    });
  };

  useEffect(() => {
    (async () => {
      try {
        const raw = await AsyncStorage.getItem(STORAGE_KEY);
        const envCfg = getEnvCloudConfig();
        let activeCfg = envCfg;
        if (raw) {
          const parsed = JSON.parse(raw) as Partial<PersistedState>;
          activeCfg = isCloudConfigured(envCfg)
            ? envCfg
            : parsed.cloudConfig ?? { supabaseUrl: '', supabaseAnonKey: '' };
          setState((prev) => ({
            ...prev,
            ...parsed,
            accounts: parsed.accounts ?? [],
            vendors: parsed.vendors ?? [],
            subscriptions: parsed.subscriptions ?? [],
            overrides: parsed.overrides ?? [],
            logs: parsed.logs ?? [],
            payments: parsed.payments ?? [],
            cloudConfig: activeCfg,
          }));
        }
        if (isCloudConfigured(activeCfg)) {
          await refreshCloudDataWithConfig(activeCfg);
        }
      } catch {
        // Start clean if storage cannot be parsed
      } finally {
        setLoading(false);
      }
    })();

    const sub = AppState.addEventListener('change', (nextState) => {
      if (nextState === 'active' && stateRef.current.session && isCloudConfigured(stateRef.current.cloudConfig)) {
        refreshCloudDataWithConfig(stateRef.current.cloudConfig).catch(() => {});
      }
    });
    return () => sub.remove();
  }, []);

  const refreshCloudData = async () => {
    await refreshCloudDataWithConfig(state.cloudConfig);
  };

  const setLanguage = (lang: Language) => {
    updateState((prev) => ({ ...prev, lang }));
  };

  const registerAccount: AppContextValue['registerAccount'] = async ({
    role,
    name,
    phone,
    username,
    password,
    pincode,
    recoveryEmail,
  }) => {
    if (isCloudConfigured(state.cloudConfig)) {
      const res = await cloudSignUp(state.cloudConfig, {
        role,
        name,
        phone,
        username,
        password,
        pincode,
        recoveryEmail,
        lang: state.lang,
      });
      if (!res.ok || !res.session) {
        return { ok: false, customError: res.errorMessage ?? 'Signup failed.' };
      }
      updateState((prev) => ({ ...prev, session: res.session! }));
      await refreshCloudDataWithConfig(state.cloudConfig);
      return { ok: true };
    }

    const cleanPhone = phone.trim();
    const cleanUser = username.trim().toLowerCase();
    const duplicate = state.accounts.some(
      (a) => a.phone === cleanPhone || a.username.toLowerCase() === cleanUser
    );
    if (duplicate) {
      return { ok: false, errorKey: 'errDuplicateUser' };
    }

    const nowIso = new Date().toISOString();
    const newAccount: RegisteredAccount = {
      id: `usr-${Date.now()}`,
      role,
      name: name.trim(),
      phone: cleanPhone,
      username: username.trim(),
      password,
      pincode: pincode.trim(),
      recoveryEmail: recoveryEmail?.trim().toLowerCase() || undefined,
      dpdpConsentAt: nowIso,
    };
    const session: UserSession = {
      id: newAccount.id,
      role: newAccount.role,
      name: newAccount.name,
      phone: newAccount.phone,
      username: newAccount.username,
      pincode: newAccount.pincode,
      recoveryEmail: newAccount.recoveryEmail,
      dpdpConsentAt: newAccount.dpdpConsentAt,
    };

    updateState((prev) => ({
      ...prev,
      accounts: [...prev.accounts, newAccount],
      session,
    }));
    return { ok: true };
  };

  const signInAccount: AppContextValue['signInAccount'] = async (identifier, password) => {
    if (isCloudConfigured(state.cloudConfig)) {
      const res = await cloudSignIn(state.cloudConfig, identifier, password);
      if (!res.ok || !res.session) {
        return { ok: false, customError: res.errorMessage ?? 'Sign in failed.' };
      }
      updateState((prev) => ({ ...prev, session: res.session! }));
      await refreshCloudDataWithConfig(state.cloudConfig);
      return { ok: true };
    }

    const cleanId = identifier.trim().toLowerCase();
    const match = state.accounts.find(
      (a) => (a.username.toLowerCase() === cleanId || a.phone === cleanId) && a.password === password
    );
    if (!match) {
      return { ok: false, errorKey: 'errInvalidLogin' };
    }
    const session: UserSession = {
      id: match.id,
      role: match.role,
      name: match.name,
      phone: match.phone,
      username: match.username,
      pincode: match.pincode,
      dpdpConsentAt: match.dpdpConsentAt,
    };
    updateState((prev) => ({ ...prev, session }));
    return { ok: true };
  };

  const requestPasswordReset: AppContextValue['requestPasswordReset'] = async ({
    email,
    phone,
    username,
    newPassword,
  }) => {
    const cleanEmail = email?.trim().toLowerCase() ?? '';
    if (isCloudConfigured(state.cloudConfig)) {
      if (!cleanEmail) {
        return {
          ok: false,
          message:
            state.lang === 'te'
              ? 'క్లౌడ్ రీసెట్ కోసం రికవరీ ఇమెయిల్ నమోదు చేయండి (లేదా SMS OTP వచ్చే వరకు sunil.abburi.tech@gmail.com ను సంప్రదించండి).'
              : 'Enter your Recovery Email to receive a reset link (or contact sunil.abburi.tech@gmail.com if phone-only).',
        };
      }
      const res = await cloudSendPasswordReset(state.cloudConfig, cleanEmail, state.lang);
      return { ok: res.ok, message: res.message };
    }

    const cleanPhone = phone?.trim() ?? '';
    const cleanUser = username?.trim().toLowerCase() ?? '';
    const idx = state.accounts.findIndex(
      (a) => a.phone === cleanPhone && a.username.toLowerCase() === cleanUser
    );
    if (idx === -1) {
      return {
        ok: false,
        message:
          state.lang === 'te'
            ? 'మొబైల్ నంబర్ మరియు యూజర్ నేమ్ సరిపోలలేదు.'
            : 'Phone number and username did not match any local account.',
      };
    }
    if (!newPassword || newPassword.length < 6) {
      return {
        ok: false,
        message: state.lang === 'te' ? 'కనీసం 6 అక్షరాల కొత్త పాస్‌వర్డ్ ఇవ్వండి.' : 'Enter a new password (min 6 chars).',
      };
    }
    updateState((prev) => ({
      ...prev,
      accounts: prev.accounts.map((a, i) => (i === idx ? { ...a, password: newPassword } : a)),
    }));
    return {
      ok: true,
      message: state.lang === 'te' ? 'పాస్‌వర్డ్ మార్చబడింది! ఇప్పుడు లాగిన్ అవ్వండి.' : 'Password updated! You can Sign In now.',
    };
  };

  const confirmPasswordResetOtp: AppContextValue['confirmPasswordResetOtp'] = async ({
    email,
    code,
    newPassword,
  }) => {
    return cloudVerifyRecoveryAndSetPassword(state.cloudConfig, email, code, newPassword, state.lang);
  };

  const updateMyProfile: AppContextValue['updateMyProfile'] = async ({
    name,
    phone,
    pincode,
    recoveryEmail,
  }) => {
    const current = stateRef.current.session;
    if (!current) {
      return { ok: false, message: 'Not signed in.' };
    }
    const cleanName = name.trim();
    const cleanPhone = phone.trim();
    const cleanPin = pincode.trim();
    const cleanEmail = recoveryEmail?.trim().toLowerCase() || undefined;

    if (isCloudConfigured(state.cloudConfig)) {
      const res = await cloudUpdateMyProfile(state.cloudConfig, {
        name: cleanName,
        phone: cleanPhone,
        pincode: cleanPin,
        recoveryEmail: cleanEmail,
        lang: state.lang,
      });
      if (!res.ok) return res;
    } else {
      const duplicate = stateRef.current.accounts.some(
        (a) => a.id !== current.id && a.phone === cleanPhone
      );
      if (duplicate) {
        return {
          ok: false,
          message:
            state.lang === 'te'
              ? 'ఈ మొబైల్ నంబర్ మరొక ఖాతాలో ఇప్పటికే ఉంది.'
              : 'This mobile number is already registered to another account.',
        };
      }
    }

    const prevPhone = current.phone;
    updateState((prev) => ({
      ...prev,
      session: prev.session
        ? {
            ...prev.session,
            name: cleanName,
            phone: cleanPhone,
            pincode: cleanPin,
            recoveryEmail: cleanEmail,
          }
        : null,
      accounts: prev.accounts.map((a) =>
        a.id === current.id
          ? {
              ...a,
              name: cleanName,
              phone: cleanPhone,
              pincode: cleanPin,
              recoveryEmail: cleanEmail,
            }
          : a
      ),
      subscriptions: prev.subscriptions.map((s) =>
        s.customerId === current.id || s.customerPhone === prevPhone
          ? { ...s, customerName: cleanName, customerPhone: cleanPhone }
          : s
      ),
      vendors: prev.vendors.map((v) =>
        v.ownerUserId === current.id ? { ...v, ownerName: cleanName, phone: cleanPhone } : v
      ),
    }));

    return {
      ok: true,
      message: state.lang === 'te' ? 'మీ ప్రొఫైల్ వివరాలు అప్‌డేట్ అయ్యాయి.' : 'Profile & linked records updated.',
    };
  };

  const logout = () => {
    cloudSignOut(state.cloudConfig).catch(() => {});
    updateState((prev) => ({ ...prev, session: null }));
  };

  const deleteAllMyData = async (): Promise<boolean> => {
    if (isCloudConfigured(state.cloudConfig)) {
      const deleted = await cloudDeleteMyAccount(state.cloudConfig);
      if (!deleted) {
        Alert.alert(
          stateRef.current.lang === 'te' ? 'ఖాతా తొలగింపు విఫలమైంది' : 'Delete Failed',
          stateRef.current.lang === 'te'
            ? 'ఇంటర్నెట్ కనెక్షన్ తనిఖీ చేసి మళ్ళీ ప్రయత్నించండి.'
            : 'Could not delete your cloud account right now. Check your internet connection and try again.'
        );
        return false;
      }
    }
    await cloudSignOut(state.cloudConfig);
    const fresh = getDefaultState();
    setState(fresh);
    await AsyncStorage.removeItem(STORAGE_KEY);
    return true;
  };

  const toggleSimulateOffline = () => {
    updateState((prev) => ({ ...prev, simulateOffline: !prev.simulateOffline }));
  };

  const syncPendingRecords = async () => {
    const pendingLogs = stateRef.current.logs.filter((l) => !l.synced);
    const pendingOverrides = stateRef.current.overrides.filter((o) => o.synced === false);
    const pendingPayments = stateRef.current.payments.filter((p) => p.synced === false);
    const cfg = stateRef.current.cloudConfig;
    if (isCloudConfigured(cfg)) {
      const succeededLogKeys = new Set<string>();
      for (const l of pendingLogs) {
        const ok = await pushDeliveryLogToCloud(cfg, l);
        if (ok) succeededLogKeys.add(`${l.subscriptionId}|${l.date}`);
      }
      const succeededOverrideKeys = new Set<string>();
      for (const o of pendingOverrides) {
        const ok = await pushOverrideToCloud(cfg, o);
        if (ok) succeededOverrideKeys.add(`${o.subscriptionId}|${o.date}`);
      }
      const succeededPayKeys = new Set<string>();
      for (const p of pendingPayments) {
        const ok = await pushPaymentToCloud(cfg, p);
        if (ok) succeededPayKeys.add(`${p.subscriptionId}|${p.month}`);
      }
      const allSynced =
        succeededLogKeys.size === pendingLogs.length &&
        succeededOverrideKeys.size === pendingOverrides.length &&
        succeededPayKeys.size === pendingPayments.length;
      updateState((prev) => ({
        ...prev,
        simulateOffline: allSynced ? false : prev.simulateOffline,
        logs: prev.logs.map((l) =>
          !l.synced && succeededLogKeys.has(`${l.subscriptionId}|${l.date}`) ? { ...l, synced: true } : l
        ),
        overrides: prev.overrides.map((o) =>
          o.synced === false && succeededOverrideKeys.has(`${o.subscriptionId}|${o.date}`)
            ? { ...o, synced: true }
            : o
        ),
        payments: prev.payments.map((p) =>
          p.synced === false && succeededPayKeys.has(`${p.subscriptionId}|${p.month}`)
            ? { ...p, synced: true }
            : p
        ),
      }));
      await refreshCloudDataWithConfig(cfg);
      if (!allSynced) {
        Alert.alert(
          stateRef.current.lang === 'te' ? 'సింక్ పూర్తికాలేదు' : 'Partial Sync',
          stateRef.current.lang === 'te'
            ? 'కొన్ని రికార్డులు క్లౌడ్‌కు పంపలేకపోయాము. ఇంటర్నెట్ చూసి మళ్ళీ ప్రయత్నించండి.'
            : 'Some records could not reach the cloud. Check your internet and tap Sync Now again.'
        );
      }
      return;
    }
    updateState((prev) => ({
      ...prev,
      simulateOffline: false,
      logs: prev.logs.map((l) => (l.synced ? l : { ...l, synced: true })),
      overrides: prev.overrides.map((o) => ({ ...o, synced: true })),
      payments: prev.payments.map((p) => ({ ...p, synced: true })),
    }));
  };

  const getMyVendorProfile = () => {
    if (!state.session || state.session.role !== 'vendor') return undefined;
    return state.vendors.find((v) => v.ownerUserId === state.session!.id);
  };

  const saveVendorProfile: AppContextValue['saveVendorProfile'] = (input) => {
    if (!state.session) return;
    const ownerUserId = state.session.id;
    const existing = state.vendors.find((v) => v.ownerUserId === ownerUserId);

    const nextVendor: VendorProfile = existing
      ? {
          ...existing,
          dairyName: input.dairyName.trim(),
          dairyNameTe: input.dairyNameTe.trim() || input.dairyName.trim(),
          upiId: input.upiId.trim(),
          fssaiNo: input.fssaiNo?.trim() || undefined,
          pincodes: input.pincodes,
          areas: input.areas.trim(),
          areasTe: input.areasTe.trim() || input.areas.trim(),
          buffaloRate: input.buffaloRate,
          cowRate: input.cowRate,
          morningWindow: input.morningWindow.trim() || '5:30 AM – 7:30 AM',
        }
      : {
          id: `vnd-${Date.now()}`,
          ownerUserId,
          dairyName: input.dairyName.trim(),
          dairyNameTe: input.dairyNameTe.trim() || input.dairyName.trim(),
          ownerName: state.session.name,
          phone: state.session.phone,
          upiId: input.upiId.trim(),
          fssaiNo: input.fssaiNo?.trim() || undefined,
          pincodes: input.pincodes,
          areas: input.areas.trim(),
          areasTe: input.areasTe.trim() || input.areas.trim(),
          buffaloRate: input.buffaloRate,
          cowRate: input.cowRate,
          morningWindow: input.morningWindow.trim() || '5:30 AM – 7:30 AM',
          cutoffHour: 21,
          verified: true,
        };

    updateState((prev) => ({
      ...prev,
      vendors: existing
        ? prev.vendors.map((v) => (v.id === existing.id ? nextVendor : v))
        : [...prev.vendors, nextVendor],
    }));

    if (isCloudConfigured(state.cloudConfig)) {
      const cfg = state.cloudConfig;
      pushVendorToCloud(cfg, nextVendor).then(({ id: cloudId, error }) => {
        if (error) {
          Alert.alert('Cloud Save Error', error);
          return;
        }
        if (cloudId && cloudId !== nextVendor.id) {
          updateState((prev) => ({
            ...prev,
            vendors: prev.vendors.map((v) => (v.id === nextVendor.id ? { ...v, id: cloudId } : v)),
            subscriptions: prev.subscriptions.map((s) =>
              s.vendorId === nextVendor.id ? { ...s, vendorId: cloudId } : s
            ),
          }));
          const orphanedSubs = stateRef.current.subscriptions.filter((s) => s.vendorId === cloudId);
          orphanedSubs.forEach((s) => {
            pushSubscriptionToCloud(cfg, s).catch(() => {});
          });
        }
      });
    }
  };

  const handleSubscriptionCloudSaved = (cfg: CloudConfig, localId: string, cloudId: string) => {
    if (!cloudId || cloudId === localId) return;
    updateState((prev) => ({
      ...prev,
      subscriptions: prev.subscriptions.map((s) => (s.id === localId ? { ...s, id: cloudId } : s)),
      overrides: prev.overrides.map((o) => (o.subscriptionId === localId ? { ...o, subscriptionId: cloudId } : o)),
      logs: prev.logs.map((l) => (l.subscriptionId === localId ? { ...l, subscriptionId: cloudId } : l)),
      payments: prev.payments.map((p) => (p.subscriptionId === localId ? { ...p, subscriptionId: cloudId } : p)),
    }));
    stateRef.current.overrides
      .filter((o) => o.subscriptionId === cloudId)
      .forEach((o) => pushOverrideToCloud(cfg, o).catch(() => {}));
    stateRef.current.logs
      .filter((l) => l.subscriptionId === cloudId)
      .forEach((l) => pushDeliveryLogToCloud(cfg, l).catch(() => {}));
    stateRef.current.payments
      .filter((p) => p.subscriptionId === cloudId)
      .forEach((p) => pushPaymentToCloud(cfg, p).catch(() => {}));
  };

  const addCustomerToRoute: AppContextValue['addCustomerToRoute'] = (input) => {
    const myVendor = getMyVendorProfile();
    if (!myVendor) return { ok: false, error: 'Save your dairy setup first.' };
    const cleanPhone = input.customerPhone.trim();
    const duplicate = state.subscriptions.some(
      (s) => s.vendorId === myVendor.id && s.active && s.customerPhone === cleanPhone
    );
    if (duplicate) {
      return {
        ok: false,
        error:
          state.lang === 'te'
            ? 'ఈ మొబైల్ నంబర్‌తో కస్టమర్ ఇప్పటికే మీ రూట్‌లో ఉన్నారు.'
            : 'A customer with this mobile number is already active on your route.',
      };
    }
    const rate = input.milkType === 'buffalo' ? myVendor.buffaloRate : myVendor.cowRate;
    const myCount = state.subscriptions.filter((s) => s.vendorId === myVendor.id).length;

    const created: Subscription = {
      id: `sub-${Date.now()}`,
      customerId: `cust-${cleanPhone}`,
      customerName: input.customerName.trim(),
      customerPhone: cleanPhone,
      vendorId: myVendor.id,
      milkType: input.milkType,
      dailyLitres: input.dailyLitres,
      ratePerLitre: rate,
      pincode: input.pincode.trim(),
      street: input.street.trim(),
      landmark: input.landmark.trim(),
      doorstepLat: input.doorstepLat,
      doorstepLng: input.doorstepLng,
      routeOrder: myCount + 1,
      active: true,
    };

    updateState((prev) => ({
      ...prev,
      subscriptions: [...prev.subscriptions, created],
    }));

    if (isCloudConfigured(state.cloudConfig)) {
      const cfg = state.cloudConfig;
      pushSubscriptionToCloud(cfg, created).then(({ id: cloudId, error }) => {
        if (error) {
          Alert.alert('Cloud Save Error', error);
          return;
        }
        if (cloudId && cloudId !== created.id) {
          handleSubscriptionCloudSaved(cfg, created.id, cloudId);
        }
      });
    }
    return { ok: true };
  };

  const getCustomerSubscription = () => {
    if (!state.session || state.session.role !== 'customer') return undefined;
    return state.subscriptions.find(
      (s) => (s.customerId === state.session!.id || s.customerPhone === state.session!.phone) && s.active
    );
  };

  const requestDailyOverride: AppContextValue['requestDailyOverride'] = (
    subscriptionId,
    targetDateStr,
    type,
    extraLitres = 1
  ) => {
    const sub = state.subscriptions.find((s) => s.id === subscriptionId);
    const vendor = state.vendors.find((v) => v.id === sub?.vendorId);
    const check = canModifyForDate(targetDateStr, new Date(), vendor?.cutoffHour ?? 21);

    if (check.reason === 'past_date') {
      return { ok: false, messageKey: 'cutoffPassed' };
    }
    const applyDate = check.allowed ? targetDateStr : check.effectiveDate;
    const cloudMode = isCloudConfigured(state.cloudConfig);
    const nextOverride: DailyOverride = {
      id: `ovr-${subscriptionId}-${applyDate}`,
      subscriptionId,
      date: applyDate,
      type,
      extraLitres: type === 'extra' ? extraLitres : 0,
      createdAt: new Date().toISOString(),
      synced: !state.simulateOffline && !cloudMode,
    };

    updateState((prev) => {
      const filtered = prev.overrides.filter(
        (o) => !(o.subscriptionId === subscriptionId && o.date === applyDate)
      );
      return { ...prev, overrides: [...filtered, nextOverride] };
    });

    if (!state.simulateOffline && cloudMode) {
      const cfg = state.cloudConfig;
      pushOverrideToCloud(cfg, nextOverride)
        .then((ok) => {
          if (!ok) return;
          updateState((prev) => ({
            ...prev,
            overrides: prev.overrides.map((o) =>
              o.subscriptionId === subscriptionId && o.date === applyDate ? { ...o, synced: true } : o
            ),
          }));
        })
        .catch(() => {});
    }

    sendLocalAlert(
      state.lang === 'te' ? 'మన పాల కేంద్రం' : 'Mana Paala Kendram',
      type === 'pause'
        ? state.lang === 'te'
          ? `${applyDate} నాడు పాలు ఆపబడింది.`
          : `Milk paused for ${applyDate}.`
        : state.lang === 'te'
          ? `${applyDate} నాడు +${extraLitres} లీ. అదనపు పాలు బుక్ అయింది.`
          : `+${extraLitres}L extra milk booked for ${applyDate}.`
    ).catch(() => {});

    if (!check.allowed && check.reason === 'cutoff_passed') {
      return { ok: true, messageKey: 'cutoffPassed', effectiveDate: applyDate };
    }
    return { ok: true, messageKey: 'ok', effectiveDate: applyDate };
  };

  const requestMultiDayPause: AppContextValue['requestMultiDayPause'] = (
    subscriptionId,
    startDateStr,
    daysCount
  ) => {
    const sub = state.subscriptions.find((s) => s.id === subscriptionId);
    const vendor = state.vendors.find((v) => v.id === sub?.vendorId);
    const { validDates, skippedDates } = buildPauseRangeDates(
      startDateStr,
      daysCount,
      new Date(),
      vendor?.cutoffHour ?? 21
    );
    if (validDates.length === 0) {
      return { ok: false, dates: [], skippedDates };
    }

    const cloudMode = isCloudConfigured(state.cloudConfig);
    const createdAt = new Date().toISOString();
    const newOverrides: DailyOverride[] = validDates.map((dStr) => ({
      id: `ovr-${subscriptionId}-${dStr}`,
      subscriptionId,
      date: dStr,
      type: 'pause',
      extraLitres: 0,
      createdAt,
      synced: !state.simulateOffline && !cloudMode,
    }));

    const dateSet = new Set(validDates);
    updateState((prev) => ({
      ...prev,
      overrides: [
        ...prev.overrides.filter((o) => !(o.subscriptionId === subscriptionId && dateSet.has(o.date))),
        ...newOverrides,
      ],
    }));

    if (!state.simulateOffline && cloudMode) {
      const cfg = state.cloudConfig;
      newOverrides.forEach((ovr) => {
        pushOverrideToCloud(cfg, ovr)
          .then((ok) => {
            if (!ok) return;
            updateState((prev) => ({
              ...prev,
              overrides: prev.overrides.map((o) =>
                o.subscriptionId === subscriptionId && o.date === ovr.date ? { ...o, synced: true } : o
              ),
            }));
          })
          .catch(() => {});
      });
    }

    sendLocalAlert(
      state.lang === 'te' ? 'మన పాల కేంద్రం' : 'Mana Paala Kendram',
      state.lang === 'te'
        ? `${validDates[0]} నుండి ${validDates[validDates.length - 1]} వరకు (${validDates.length} రోజులు) పాలు ఆపబడింది.`
        : `Milk paused for ${validDates.length} days (${validDates[0]} to ${validDates[validDates.length - 1]}).`
    ).catch(() => {});

    return { ok: true, dates: validDates, skippedDates };
  };

  const clearOverrideForDate: AppContextValue['clearOverrideForDate'] = (subscriptionId, targetDateStr) => {
    const sub = state.subscriptions.find((s) => s.id === subscriptionId);
    const vendor = state.vendors.find((v) => v.id === sub?.vendorId);
    const check = canModifyForDate(targetDateStr, new Date(), vendor?.cutoffHour ?? 21);
    if (!check.allowed) {
      return { ok: false, reason: check.reason };
    }
    updateState((prev) => ({
      ...prev,
      overrides: prev.overrides.filter(
        (o) => !(o.subscriptionId === subscriptionId && o.date === targetDateStr)
      ),
    }));
    if (isCloudConfigured(state.cloudConfig)) {
      deleteOverrideFromCloud(state.cloudConfig, subscriptionId, targetDateStr).catch(() => {});
    }
    return { ok: true };
  };

  const deactivateSubscription: AppContextValue['deactivateSubscription'] = (subscriptionId) => {
    const myVendor = getMyVendorProfile();
    const target = state.subscriptions.find((s) => s.id === subscriptionId);
    if (!myVendor || !target || target.vendorId !== myVendor.id) {
      return { ok: false, error: 'Subscription not found on your route.' };
    }
    const updated: Subscription = { ...target, active: false };
    updateState((prev) => ({
      ...prev,
      subscriptions: prev.subscriptions.map((s) => (s.id === subscriptionId ? updated : s)),
    }));
    if (isCloudConfigured(state.cloudConfig)) {
      pushSubscriptionToCloud(state.cloudConfig, updated).catch(() => {});
    }
    return { ok: true };
  };

  const formatCancellationBlockMessage = (
    eligibility: ReturnType<typeof evaluateSubscriptionCancellation>,
    lang: Language
  ): string => {
    const { reason, dues } = eligibility;
    if (reason === 'unsynced_records') {
      return lang === 'te'
        ? 'ముందుగా ఇంటర్నెట్ ఆన్ చేసి పెండింగ్ సింక్ పూర్తి చేయండి.'
        : 'Sync pending offline records first before cancelling your subscription.';
    }
    if (reason === 'payment_confirming') {
      return lang === 'te'
        ? 'మీరు చేసిన చెల్లింపు వ్యాపారి నిర్ధారణ కోసం పెండింగ్‌లో ఉంది. వ్యాపారి నిర్ధారించిన తర్వాత రద్దు చేయవచ్చు.'
        : 'A payment claim is awaiting vendor confirmation. Ask your vendor to confirm receipt before cancelling.';
    }
    const breakdown = dues.unpaidMonths
      .filter((m) => m.balanceDue > 0)
      .map((m) => `${m.month}: ₹${m.balanceDue}`)
      .join(', ');
    return lang === 'te'
      ? `సబ్‌స్క్రిప్షన్ రద్దు చేయడానికి ముందు బాకీ ₹${dues.totalBalanceDue} (${breakdown}) చెల్లించి వ్యాపారి ద్వారా నిర్ధారించండి.`
      : `Clear unpaid dues of ₹${dues.totalBalanceDue} (${breakdown}) and get vendor confirmation before cancelling.`;
  };

  const cancelMySubscription: AppContextValue['cancelMySubscription'] = async (subscriptionId) => {
    const sessionNow = stateRef.current.session;
    const target = stateRef.current.subscriptions.find((s) => s.id === subscriptionId && s.active);
    if (!sessionNow || !target) {
      return { ok: false, message: 'Active subscription not found.' };
    }
    const isOwner = target.customerId === sessionNow.id || target.customerPhone === sessionNow.phone;
    if (!isOwner) {
      return { ok: false, message: 'Only the subscribed customer can cancel this subscription.' };
    }

    const eligibility = evaluateSubscriptionCancellation(
      target,
      stateRef.current.logs,
      stateRef.current.payments
    );
    if (!eligibility.allowed) {
      return {
        ok: false,
        reason: eligibility.reason,
        dueAmount: eligibility.dues.totalBalanceDue,
        message: formatCancellationBlockMessage(eligibility, stateRef.current.lang),
      };
    }

    const updated: Subscription = { ...target, active: false };
    const cfg = stateRef.current.cloudConfig;
    if (isCloudConfigured(cfg)) {
      const { error } = await pushSubscriptionToCloud(cfg, updated);
      if (error) {
        return { ok: false, message: error };
      }
    }

    const todayStr = toDateStr(new Date());
    const futureOverrides = stateRef.current.overrides.filter(
      (o) => o.subscriptionId === subscriptionId && o.date > todayStr
    );
    if (isCloudConfigured(cfg)) {
      futureOverrides.forEach((o) => {
        deleteOverrideFromCloud(cfg, subscriptionId, o.date).catch(() => {});
      });
    }

    updateState((prev) => ({
      ...prev,
      subscriptions: prev.subscriptions.map((s) => (s.id === subscriptionId ? updated : s)),
      overrides: prev.overrides.filter((o) => !(o.subscriptionId === subscriptionId && o.date > todayStr)),
    }));

    sendLocalAlert(
      stateRef.current.lang === 'te' ? 'సబ్‌స్క్రిప్షన్ రద్దు చేయబడింది' : 'Subscription Cancelled',
      stateRef.current.lang === 'te'
        ? 'భవిష్యత్ డెలివరీలు ఆపబడ్డాయి. పాత లెక్కలు సురక్షితంగా ఉన్నాయి.'
        : 'Future milk deliveries stopped. Past billing records remain archived.'
    ).catch(() => {});

    return {
      ok: true,
      message:
        stateRef.current.lang === 'te'
          ? 'సబ్‌స్క్రిప్షన్ రద్దు చేయబడింది.'
          : 'Your subscription has been cancelled.',
    };
  };

  const markDelivery: AppContextValue['markDelivery'] = (subscriptionId, dateStr, status, litres) => {
    const existing = state.logs.find((l) => l.subscriptionId === subscriptionId && l.date === dateStr);
    const nowIso = new Date().toISOString();

    if (existing && !canEditDeliveryLog(existing.markedAt)) {
      return { ok: false, locked: true };
    }

    const cloudMode = isCloudConfigured(state.cloudConfig);
    const nextLog: DeliveryLog = {
      id: existing?.id ?? `log-${subscriptionId}-${dateStr}`,
      subscriptionId,
      date: dateStr,
      deliveredLitres: status === 'delivered' ? litres : 0,
      status,
      markedAt: existing?.markedAt ?? nowIso,
      editedAt: existing ? nowIso : undefined,
      synced: !state.simulateOffline && !cloudMode,
    };

    updateState((prev) => {
      const others = prev.logs.filter((l) => !(l.subscriptionId === subscriptionId && l.date === dateStr));
      return { ...prev, logs: [...others, nextLog] };
    });

    if (!state.simulateOffline && cloudMode) {
      const cfg = state.cloudConfig;
      pushDeliveryLogToCloud(cfg, nextLog)
        .then((ok) => {
          if (!ok) return;
          updateState((prev) => ({
            ...prev,
            logs: prev.logs.map((l) =>
              l.subscriptionId === subscriptionId && l.date === dateStr ? { ...l, synced: true } : l
            ),
          }));
        })
        .catch(() => {});
    }
    const subForAlert = state.subscriptions.find((s) => s.id === subscriptionId);
    sendLocalAlert(
      state.lang === 'te' ? 'మన పాల కేంద్రం - డెలివరీ' : 'Mana Paala Kendram - Delivery',
      status === 'delivered'
        ? state.lang === 'te'
          ? `${subForAlert?.customerName ?? ''} కు ${litres} లీ. పాలు వేయబడింది.`
          : `Marked ${litres}L delivered to ${subForAlert?.customerName ?? 'customer'}.`
        : state.lang === 'te'
          ? `${subForAlert?.customerName ?? ''} కు ఈ రోజు పాలు రద్దు చేయబడింది.`
          : `Marked skipped for ${subForAlert?.customerName ?? 'customer'}.`
    ).catch(() => {});
    return { ok: true };
  };

  const updateDoorstepLocation: AppContextValue['updateDoorstepLocation'] = (
    subscriptionId,
    lat,
    lng,
    street,
    landmark
  ) => {
    let updatedSub: Subscription | undefined;
    updateState((prev) => ({
      ...prev,
      subscriptions: prev.subscriptions.map((s) => {
        if (s.id !== subscriptionId) return s;
        updatedSub = {
          ...s,
          doorstepLat: lat,
          doorstepLng: lng,
          street: street !== undefined ? street : s.street,
          landmark: landmark !== undefined ? landmark : s.landmark,
        };
        return updatedSub;
      }),
    }));
    if (updatedSub && isCloudConfigured(state.cloudConfig)) {
      pushSubscriptionToCloud(state.cloudConfig, updatedSub).catch(() => {});
    }
  };

  const subscribeToVendor: AppContextValue['subscribeToVendor'] = ({
    vendorId,
    milkType,
    dailyLitres,
    street,
    landmark,
    doorstepLat,
    doorstepLng,
  }) => {
    const vendor = state.vendors.find((v) => v.id === vendorId);
    if (!vendor || !state.session) return { ok: false, error: 'Vendor not found.' };
    const rate = milkType === 'buffalo' ? vendor.buffaloRate : vendor.cowRate;
    const cid = state.session.id;
    const myPhone = state.session.phone;
    const sameVendorExisting = state.subscriptions.find(
      (s) => (s.customerId === cid || s.customerPhone === myPhone) && s.active && s.vendorId === vendorId
    );
    const otherVendorActive = state.subscriptions.filter(
      (s) => (s.customerId === cid || s.customerPhone === myPhone) && s.active && s.vendorId !== vendorId
    );
    for (const oldSub of otherVendorActive) {
      const eligibility = evaluateSubscriptionCancellation(oldSub, state.logs, state.payments);
      if (!eligibility.allowed) {
        return {
          ok: false,
          error: formatCancellationBlockMessage(eligibility, state.lang),
        };
      }
    }
    const vendorSubCount = state.subscriptions.filter((s) => s.vendorId === vendorId).length;

    const nextSub: Subscription = sameVendorExisting
      ? {
          ...sameVendorExisting,
          customerId: cid,
          milkType,
          dailyLitres,
          ratePerLitre: rate,
          street: street.trim(),
          landmark: landmark.trim(),
          doorstepLat,
          doorstepLng,
          active: true,
        }
      : {
          id: `sub-${Date.now()}`,
          customerId: cid,
          customerName: state.session.name,
          customerPhone: state.session.phone,
          vendorId,
          milkType,
          dailyLitres,
          ratePerLitre: rate,
          pincode: state.session.pincode,
          street: street.trim(),
          landmark: landmark.trim(),
          doorstepLat,
          doorstepLng,
          routeOrder: vendorSubCount + 1,
          active: true,
        };

    const deactivatedIds = new Set(otherVendorActive.map((s) => s.id));
    const deactivatedSubs = otherVendorActive.map((s) => ({ ...s, active: false }));

    updateState((prev) => ({
      ...prev,
      subscriptions: [
        ...prev.subscriptions
          .map((s) => (deactivatedIds.has(s.id) ? { ...s, active: false } : s))
          .map((s) => (sameVendorExisting && s.id === sameVendorExisting.id ? nextSub : s)),
        ...(sameVendorExisting ? [] : [nextSub]),
      ],
    }));

    if (isCloudConfigured(state.cloudConfig)) {
      const cfg = state.cloudConfig;
      deactivatedSubs.forEach((oldSub) => {
        pushSubscriptionToCloud(cfg, oldSub).catch(() => {});
      });
      pushSubscriptionToCloud(cfg, nextSub).then(({ id: cloudId, error }) => {
        if (error) {
          Alert.alert('Cloud Save Error', error);
          return;
        }
        if (cloudId && cloudId !== nextSub.id) {
          handleSubscriptionCloudSaved(cfg, nextSub.id, cloudId);
        }
      });
    }
    sendLocalAlert(
      state.lang === 'te' ? 'సబ్‌స్క్రిప్షన్ నిర్ధారించబడింది' : 'Milk Subscription Confirmed',
      state.lang === 'te'
        ? `${vendor.dairyNameTe} - రోజుకు ${dailyLitres} లీ.`
        : `${vendor.dairyName} - ${dailyLitres}L daily.`
    ).catch(() => {});
    return { ok: true };
  };

  const recordCustomerUpiPaid: AppContextValue['recordCustomerUpiPaid'] = (
    subscriptionId,
    monthPrefix,
    amount,
    refNote
  ) => {
    const existingPay = stateRef.current.payments.find(
      (p) => p.subscriptionId === subscriptionId && p.month === monthPrefix
    );
    if (existingPay?.status === 'confirming' || amount <= 0) return;

    const totalClaimed =
      existingPay?.status === 'paid' ? existingPay.amount + amount : amount;

    const cloudMode = isCloudConfigured(state.cloudConfig);
    const nextPay: PaymentRecord = {
      id: `pay-${subscriptionId}-${monthPrefix}`,
      subscriptionId,
      month: monthPrefix,
      amount: totalClaimed,
      mode: 'upi',
      status: 'confirming',
      referenceNote: refNote,
      updatedAt: new Date().toISOString(),
      synced: !state.simulateOffline && !cloudMode,
    };
    updateState((prev) => {
      const others = prev.payments.filter(
        (p) => !(p.subscriptionId === subscriptionId && p.month === monthPrefix)
      );
      return { ...prev, payments: [...others, nextPay] };
    });
    if (!state.simulateOffline && cloudMode) {
      const cfg = state.cloudConfig;
      pushPaymentToCloud(cfg, nextPay)
        .then((ok) => {
          if (!ok) return;
          updateState((prev) => ({
            ...prev,
            payments: prev.payments.map((p) =>
              p.subscriptionId === subscriptionId && p.month === monthPrefix ? { ...p, synced: true } : p
            ),
          }));
        })
        .catch(() => {});
    }
  };

  const confirmVendorPayment: AppContextValue['confirmVendorPayment'] = (
    subscriptionId,
    monthPrefix,
    amount,
    mode
  ) => {
    const existingPay = stateRef.current.payments.find(
      (p) => p.subscriptionId === subscriptionId && p.month === monthPrefix
    );
    const nextAmount = existingPay?.status === 'paid' ? existingPay.amount + amount : amount;
    const cloudMode = isCloudConfigured(state.cloudConfig);
    const nextPay: PaymentRecord = {
      id: `pay-${subscriptionId}-${monthPrefix}`,
      subscriptionId,
      month: monthPrefix,
      amount: nextAmount,
      mode,
      status: 'paid',
      updatedAt: new Date().toISOString(),
      synced: !state.simulateOffline && !cloudMode,
    };
    updateState((prev) => {
      const others = prev.payments.filter(
        (p) => !(p.subscriptionId === subscriptionId && p.month === monthPrefix)
      );
      return { ...prev, payments: [...others, nextPay] };
    });
    if (!state.simulateOffline && cloudMode) {
      const cfg = state.cloudConfig;
      pushPaymentToCloud(cfg, nextPay)
        .then((ok) => {
          if (!ok) return;
          updateState((prev) => ({
            ...prev,
            payments: prev.payments.map((p) =>
              p.subscriptionId === subscriptionId && p.month === monthPrefix ? { ...p, synced: true } : p
            ),
          }));
        })
        .catch(() => {});
    }
  };

  const saveCloudConfig = (cfg: CloudConfig) => {
    updateState((prev) => ({ ...prev, cloudConfig: cfg }));
  };

  return (
    <AppContext.Provider
      value={{
        ...state,
        loading,
        setLanguage,
        registerAccount,
        signInAccount,
        requestPasswordReset,
        confirmPasswordResetOtp,
        updateMyProfile,
        logout,
        deleteAllMyData,
        toggleSimulateOffline,
        syncPendingRecords,
        refreshCloudData,
        getMyVendorProfile,
        saveVendorProfile,
        addCustomerToRoute,
        getCustomerSubscription,
        requestDailyOverride,
        requestMultiDayPause,
        clearOverrideForDate,
        deactivateSubscription,
        cancelMySubscription,
        markDelivery,
        updateDoorstepLocation,
        subscribeToVendor,
        recordCustomerUpiPaid,
        confirmVendorPayment,
        saveCloudConfig,
      }}
    >
      {children}
    </AppContext.Provider>
  );
};

export function useApp() {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp must be used inside AppProvider');
  return ctx;
}

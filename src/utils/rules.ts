import {
  DailyOverride,
  DeliveryLog,
  PaymentRecord,
  Subscription,
  VendorProfile,
} from '../types';

export const PILOT_PINCODES = ['522408', '522601'];

export function toDateStr(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function addDays(base: Date, days: number): Date {
  const copy = new Date(base.getTime());
  copy.setDate(copy.getDate() + days);
  return copy;
}

export function isValidIndianPincode(pin: string): boolean {
  return /^[1-9][0-9]{5}$/.test(pin.trim());
}

/**
 * Governance Rule: Pilot active in 522408 & 522601; other Indian PIN codes
 * unlock public discovery once 3+ verified vendors serve that PIN code.
 */
export function isDiscoveryUnlockedForPincode(pin: string, vendors: VendorProfile[]): boolean {
  const clean = pin.trim();
  if (PILOT_PINCODES.includes(clean)) return true;
  const verifiedCount = vendors.filter((v) => v.verified && v.pincodes.includes(clean)).length;
  return verifiedCount >= 3;
}

/**
 * Governance Rule: 9:00 PM (default cutoffHour=21) cut-off for tomorrow's changes.
 */
export function canModifyForDate(
  targetDateStr: string,
  now: Date = new Date(),
  cutoffHour: number = 21
): { allowed: boolean; effectiveDate: string; reason: 'ok' | 'past_date' | 'cutoff_passed' } {
  const todayStr = toDateStr(now);
  const tomorrowStr = toDateStr(addDays(now, 1));
  const dayAfterStr = toDateStr(addDays(now, 2));

  if (targetDateStr <= todayStr) {
    return { allowed: false, effectiveDate: tomorrowStr, reason: 'past_date' };
  }
  if (targetDateStr === tomorrowStr && now.getHours() >= cutoffHour) {
    return { allowed: false, effectiveDate: dayAfterStr, reason: 'cutoff_passed' };
  }
  return { allowed: true, effectiveDate: targetDateStr, reason: 'ok' };
}

/**
 * Governance Rule: Vendors can edit a delivery log within 24 hours; older entries lock.
 */
export function canEditDeliveryLog(markedAtIso: string, now: Date = new Date()): boolean {
  const markedMs = new Date(markedAtIso).getTime();
  if (Number.isNaN(markedMs)) return false;
  return now.getTime() - markedMs <= 24 * 60 * 60 * 1000;
}

export function getPlannedLitresForDate(
  sub: Subscription,
  overrides: DailyOverride[],
  dateStr: string
): { litres: number; overrideType?: 'pause' | 'extra' } {
  if (!sub.active) return { litres: 0 };
  const match = overrides.find((o) => o.subscriptionId === sub.id && o.date === dateStr);
  if (match?.type === 'pause') return { litres: 0, overrideType: 'pause' };
  if (match?.type === 'extra') {
    return { litres: Number((sub.dailyLitres + match.extraLitres).toFixed(2)), overrideType: 'extra' };
  }
  return { litres: sub.dailyLitres };
}

export function computeMorningDemand(
  subscriptions: Subscription[],
  overrides: DailyOverride[],
  dateStr: string
): { buffaloLitres: number; cowLitres: number; pausedCount: number; extraLitres: number } {
  let buffaloLitres = 0;
  let cowLitres = 0;
  let pausedCount = 0;
  let extraLitres = 0;

  for (const sub of subscriptions) {
    if (!sub.active) continue;
    const plan = getPlannedLitresForDate(sub, overrides, dateStr);
    if (plan.overrideType === 'pause') pausedCount += 1;
    if (plan.overrideType === 'extra') {
      extraLitres += Math.max(0, plan.litres - sub.dailyLitres);
    }
    if (sub.milkType === 'buffalo') buffaloLitres += plan.litres;
    else cowLitres += plan.litres;
  }

  return {
    buffaloLitres: Number(buffaloLitres.toFixed(2)),
    cowLitres: Number(cowLitres.toFixed(2)),
    pausedCount,
    extraLitres: Number(extraLitres.toFixed(2)),
  };
}

export function computeMonthlyBill(
  sub: Subscription,
  logs: DeliveryLog[],
  payments: PaymentRecord[],
  monthPrefix: string
): { totalLitres: number; deliveredDays: number; grossAmount: number; paidAmount: number; balanceDue: number } {
  const monthLogs = logs.filter(
    (l) => l.subscriptionId === sub.id && l.date.startsWith(monthPrefix) && l.status === 'delivered'
  );
  const totalLitres = monthLogs.reduce((acc, l) => acc + l.deliveredLitres, 0);
  const grossAmount = Math.round(totalLitres * sub.ratePerLitre);
  const paidAmount = payments
    .filter((p) => p.subscriptionId === sub.id && p.month === monthPrefix && p.status === 'paid')
    .reduce((acc, p) => acc + p.amount, 0);

  return {
    totalLitres: Number(totalLitres.toFixed(2)),
    deliveredDays: monthLogs.length,
    grossAmount,
    paidAmount,
    balanceDue: Math.max(0, grossAmount - paidAmount),
  };
}

export function buildUpiDeepLink(upiId: string, vendorName: string, amount: number, note: string): string {
  const params = new URLSearchParams({
    pa: upiId,
    pn: vendorName,
    am: String(Math.max(1, Math.round(amount))),
    cu: 'INR',
    tn: note,
  });
  return `upi://pay?${params.toString()}`;
}

export function buildWhatsAppBillUrl(phone10Digits: string, message: string): string {
  const clean = phone10Digits.replace(/\D/g, '');
  const fullPhone = clean.length === 10 ? `91${clean}` : clean;
  return `https://wa.me/${fullPhone}?text=${encodeURIComponent(message)}`;
}

export function buildMapsDirectionsUrl(lat: number, lng: number, label: string): string {
  return `https://www.google.com/maps/search/?api=1&query=${lat},${lng}&query_place_id=${encodeURIComponent(label)}`;
}

/**
 * Resolve exact litres for a vendor route action without falling back on 0L paused days.
 */
export function resolveVendorDeliveryLitres(
  sub: Subscription,
  overrides: DailyOverride[],
  dateStr: string,
  action: 'delivered' | 'skipped' | 'add_half_litre',
  existingLog?: DeliveryLog
): number {
  if (action === 'skipped') return 0;
  const plan = getPlannedLitresForDate(sub, overrides, dateStr);
  if (action === 'delivered') {
    return plan.litres;
  }
  const base = existingLog?.status === 'delivered' ? existingLog.deliveredLitres : plan.litres;
  return Number(Math.min(50, base + 0.5).toFixed(2));
}

/**
 * Clamp/validate parsed litres from voice input to [0.25, 50].
 */
export function parseSafeVoiceLitres(rawLitres: number | undefined, fallback: number): number | null {
  const val = rawLitres === undefined ? fallback : rawLitres;
  if (!Number.isFinite(val) || val < 0.25 || val > 50) return null;
  return Number(val.toFixed(2));
}

export interface CalendarDayDetails {
  dateStr: string;
  badge: 'delivered' | 'extra' | 'paused' | 'none';
  status: 'delivered' | 'extra' | 'paused' | 'skipped' | 'planned' | 'none';
  litres: number;
  amount: number;
  editedAt?: string;
  overrideType?: 'pause' | 'extra';
  extraLitres?: number;
}

/**
 * Compute per-day milk quantity, status, and ₹ amount spent for the Customer Calendar.
 */
export function getCalendarDayDetails(
  sub: Subscription,
  logs: DeliveryLog[],
  overrides: DailyOverride[],
  dateStr: string,
  todayStr: string
): CalendarDayDetails {
  const log = logs.find((l) => l.subscriptionId === sub.id && l.date === dateStr);
  const ovr = overrides.find((o) => o.subscriptionId === sub.id && o.date === dateStr);

  if (log) {
    if (log.status === 'skipped') {
      return {
        dateStr,
        badge: 'paused',
        status: 'skipped',
        litres: 0,
        amount: 0,
        editedAt: log.editedAt,
        overrideType: ovr?.type,
      };
    }
    const isExtra = log.deliveredLitres > sub.dailyLitres || ovr?.type === 'extra';
    return {
      dateStr,
      badge: isExtra ? 'extra' : 'delivered',
      status: isExtra ? 'extra' : 'delivered',
      litres: log.deliveredLitres,
      amount: Math.round(log.deliveredLitres * sub.ratePerLitre),
      editedAt: log.editedAt,
      overrideType: ovr?.type,
    };
  }

  if (ovr?.type === 'pause') {
    return {
      dateStr,
      badge: 'paused',
      status: 'paused',
      litres: 0,
      amount: 0,
      overrideType: 'pause',
    };
  }

  if (ovr?.type === 'extra') {
    const planned = Number((sub.dailyLitres + ovr.extraLitres).toFixed(2));
    return {
      dateStr,
      badge: 'extra',
      status: 'extra',
      litres: planned,
      amount: Math.round(planned * sub.ratePerLitre),
      overrideType: 'extra',
      extraLitres: ovr.extraLitres,
    };
  }

  if (dateStr > todayStr) {
    return {
      dateStr,
      badge: 'none',
      status: 'planned',
      litres: sub.dailyLitres,
      amount: Math.round(sub.dailyLitres * sub.ratePerLitre),
    };
  }

  return {
    dateStr,
    badge: 'none',
    status: 'none',
    litres: 0,
    amount: 0,
  };
}

/**
 * Build valid future dates for a multi-day pause (e.g. 7-day vacation pause) obeying 9 PM cut-off.
 */
export function buildPauseRangeDates(
  startDateStr: string,
  daysCount: number,
  now: Date = new Date(),
  cutoffHour: number = 21
): { validDates: string[]; skippedDates: string[] } {
  const safeDays = Math.max(1, Math.min(30, Math.floor(daysCount)));
  const parts = startDateStr.split('-').map(Number);
  if (parts.length !== 3 || parts.some((n) => !Number.isFinite(n))) {
    return { validDates: [], skippedDates: [] };
  }
  const base = new Date(parts[0], parts[1] - 1, parts[2], 12, 0, 0);
  const validDates: string[] = [];
  const skippedDates: string[] = [];

  for (let i = 0; i < safeDays; i++) {
    const dStr = toDateStr(addDays(base, i));
    const check = canModifyForDate(dStr, now, cutoffHour);
    if (check.allowed) {
      validDates.push(dStr);
    } else {
      skippedDates.push(dStr);
    }
  }
  return { validDates, skippedDates };
}

export interface UnpaidMonthSummary {
  month: string;
  grossAmount: number;
  paidAmount: number;
  balanceDue: number;
  paymentStatus: PaymentRecord['status'];
}

export interface SubscriptionDuesSummary {
  totalGross: number;
  totalPaid: number;
  totalBalanceDue: number;
  hasConfirmingPayment: boolean;
  unpaidMonths: UnpaidMonthSummary[];
}

/**
 * Compute all-time dues across every month for a subscription (prevents walking away from prior-month bills).
 */
export function computeSubscriptionDuesSummary(
  sub: Subscription,
  logs: DeliveryLog[],
  payments: PaymentRecord[]
): SubscriptionDuesSummary {
  const monthSet = new Set<string>();
  for (const l of logs) {
    if (l.subscriptionId === sub.id && l.status === 'delivered') {
      monthSet.add(l.date.slice(0, 7));
    }
  }
  for (const p of payments) {
    if (p.subscriptionId === sub.id) {
      monthSet.add(p.month);
    }
  }

  const months = Array.from(monthSet).sort();
  let totalGross = 0;
  let totalPaid = 0;
  let totalBalanceDue = 0;
  let hasConfirmingPayment = false;
  const unpaidMonths: UnpaidMonthSummary[] = [];

  for (const month of months) {
    const b = computeMonthlyBill(sub, logs, payments, month);
    const pay = payments.find((p) => p.subscriptionId === sub.id && p.month === month);
    const paymentStatus: PaymentRecord['status'] = pay?.status ?? 'pending';
    if (paymentStatus === 'confirming') {
      hasConfirmingPayment = true;
    }
    totalGross += b.grossAmount;
    totalPaid += b.paidAmount;
    totalBalanceDue += b.balanceDue;
    if (b.balanceDue > 0 || paymentStatus === 'confirming') {
      unpaidMonths.push({
        month,
        grossAmount: b.grossAmount,
        paidAmount: b.paidAmount,
        balanceDue: b.balanceDue,
        paymentStatus,
      });
    }
  }

  return {
    totalGross,
    totalPaid,
    totalBalanceDue,
    hasConfirmingPayment,
    unpaidMonths,
  };
}

export interface CancellationEligibility {
  allowed: boolean;
  reason: 'ok' | 'unpaid_dues' | 'payment_confirming' | 'unsynced_records';
  dues: SubscriptionDuesSummary;
}

/**
 * Policy check before a customer cancels a subscription or switches to a different vendor:
 * 1. Zero unpaid dues across all months (balanceDue === 0).
 * 2. No payment stuck in 'confirming' awaiting vendor confirmation.
 * 3. No unsynced local delivery logs / payments pending cloud sync.
 */
export function evaluateSubscriptionCancellation(
  sub: Subscription,
  logs: DeliveryLog[],
  payments: PaymentRecord[]
): CancellationEligibility {
  const dues = computeSubscriptionDuesSummary(sub, logs, payments);
  const hasUnsynced =
    logs.some((l) => l.subscriptionId === sub.id && !l.synced) ||
    payments.some((p) => p.subscriptionId === sub.id && p.synced === false);

  if (hasUnsynced) {
    return { allowed: false, reason: 'unsynced_records', dues };
  }
  if (dues.hasConfirmingPayment) {
    return { allowed: false, reason: 'payment_confirming', dues };
  }
  if (dues.totalBalanceDue > 0) {
    return { allowed: false, reason: 'unpaid_dues', dues };
  }
  return { allowed: true, reason: 'ok', dues };
}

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

import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import {
  buildMapsDirectionsUrl,
  buildPauseRangeDates,
  buildUpiDeepLink,
  buildWhatsAppBillUrl,
  canEditDeliveryLog,
  canModifyForDate,
  computeMonthlyBill,
  computeMorningDemand,
  computeSubscriptionDuesSummary,
  evaluateSubscriptionCancellation,
  getCalendarDayDetails,
  getPlannedLitresForDate,
  isDiscoveryUnlockedForPincode,
  isValidIndianPincode,
  resolveVendorDeliveryLitres,
} from '../src/utils/rules';
import {
  parseAndValidatePincodes,
  validateDailyLitres,
  validateIndianPhone,
  validateMilkRate,
  validateOptionalEmail,
  validateOptionalFssai,
  validateOtpCode,
  validatePassword,
  validatePincode,
  validateRequiredEmail,
  validateRequiredText,
  validateUpiId,
  validateUsername,
} from '../src/utils/validation';
import { parseVoiceCommand } from '../src/utils/voiceAssistant';
import { DailyOverride, DeliveryLog, PaymentRecord, Subscription, VendorProfile } from '../src/types';

const TEST_VENDOR: VendorProfile = {
  id: 'vnd-test',
  ownerUserId: 'usr-v-test',
  dairyName: 'Test Dairy',
  dairyNameTe: 'టెస్ట్ డెయిరీ',
  ownerName: 'Test Owner',
  phone: '6000000001',
  upiId: 'testvendor@upi',
  pincodes: ['522408', '522601'],
  areas: 'Muppalla, Narasaraopet',
  areasTe: 'ముప్పళ్ళ, నరసరావుపేట',
  buffaloRate: 70,
  cowRate: 60,
  morningWindow: '5:30 AM - 7:30 AM',
  cutoffHour: 21,
  verified: true,
};

const TEST_SUBS: Subscription[] = [
  {
    id: 'sub-1',
    customerId: 'cust-1',
    customerName: 'Ramesh Abburi',
    customerPhone: '6000000002',
    vendorId: 'vnd-test',
    milkType: 'buffalo',
    dailyLitres: 1,
    ratePerLitre: 70,
    pincode: '522601',
    street: 'Test Street 1',
    landmark: 'Test Landmark',
    doorstepLat: 16.235,
    doorstepLng: 80.049,
    routeOrder: 1,
    active: true,
  },
  {
    id: 'sub-2',
    customerId: 'cust-2',
    customerName: 'Lakshmi Devi',
    customerPhone: '6000000003',
    vendorId: 'vnd-test',
    milkType: 'cow',
    dailyLitres: 0.5,
    ratePerLitre: 60,
    pincode: '522408',
    street: 'Test Street 2',
    landmark: 'Test Landmark 2',
    doorstepLat: 16.298,
    doorstepLng: 80.011,
    routeOrder: 2,
    active: true,
  },
];

test('1. Input & boundary validations (phone, username, password, UPI, FSSAI, email, OTP, rates, litres)', () => {
  assert.equal(validateRequiredText('A', 2), false);
  assert.equal(validateRequiredText('Ab', 2), true);

  assert.equal(validateIndianPhone('6000000001'), true);
  assert.equal(validateIndianPhone('9876543210'), true);
  assert.equal(validateIndianPhone('5876543210'), false);
  assert.equal(validateIndianPhone('1234567890'), false);
  assert.equal(validateIndianPhone('99999'), false);
  assert.equal(validateIndianPhone('98765abcde'), false);

  assert.equal(validateUsername('raju_522'), true);
  assert.equal(validateUsername('ab'), false);
  assert.equal(validateUsername('bad user!'), false);

  assert.equal(validatePassword('secret1'), true);
  assert.equal(validatePassword('12345'), false);

  assert.equal(validateUpiId('testvendor@upi'), true);
  assert.equal(validateUpiId('sunil.milk@okicici'), true);
  assert.equal(validateUpiId('invalid-upi'), false);

  assert.equal(validateOptionalFssai(''), true);
  assert.equal(validateOptionalFssai('12345678901234'), true);
  assert.equal(validateOptionalFssai('12345'), false);
  assert.equal(validateOptionalFssai('1234567890123a'), false);

  assert.equal(validateOptionalEmail(''), true);
  assert.equal(validateOptionalEmail('user@example.com'), true);
  assert.equal(validateOptionalEmail('bad-email'), false);
  assert.equal(validateRequiredEmail(''), false);
  assert.equal(validateRequiredEmail('sunil.abburi.tech@gmail.com'), true);

  assert.equal(validateOtpCode('123456'), true);
  assert.equal(validateOtpCode('12345'), false);
  assert.equal(validateOtpCode('1234567'), false);
  assert.equal(validateOtpCode('abcdef'), false);

  assert.equal(validateMilkRate('10').valid, true);
  assert.equal(validateMilkRate('500').valid, true);
  assert.equal(validateMilkRate('9').valid, false);
  assert.equal(validateMilkRate('501').valid, false);

  assert.equal(validateDailyLitres('0.25').valid, true);
  assert.equal(validateDailyLitres('50').valid, true);
  assert.equal(validateDailyLitres('0').valid, false);
  assert.equal(validateDailyLitres('55').valid, false);

  assert.equal(validatePincode('522408'), true);
  assert.equal(validatePincode('022408'), false);

  const pins = parseAndValidatePincodes('522408, 522601, 522408');
  assert.equal(pins.valid, true);
  assert.deepEqual(pins.pincodes, ['522408', '522601']);
  assert.equal(parseAndValidatePincodes('522408, 000000').valid, false);
  assert.equal(parseAndValidatePincodes('   ').valid, false);
});

test('2. PIN code discovery unlocking (pilot active vs 3+ verified vendor threshold)', () => {
  assert.equal(isValidIndianPincode('522408'), true);
  assert.equal(isValidIndianPincode('522601'), true);
  assert.equal(isValidIndianPincode('012345'), false);

  assert.equal(isDiscoveryUnlockedForPincode('522408', [TEST_VENDOR]), true);
  assert.equal(isDiscoveryUnlockedForPincode('522601', [TEST_VENDOR]), true);
  assert.equal(isDiscoveryUnlockedForPincode('500001', [TEST_VENDOR]), false);

  // 2 verified + 1 unverified in 500001 must remain locked
  const twoVerifiedOneUnverified: VendorProfile[] = [
    { ...TEST_VENDOR, id: 'v1', pincodes: ['500001'], verified: true },
    { ...TEST_VENDOR, id: 'v2', pincodes: ['500001'], verified: true },
    { ...TEST_VENDOR, id: 'v3', pincodes: ['500001'], verified: false },
  ];
  assert.equal(isDiscoveryUnlockedForPincode('500001', twoVerifiedOneUnverified), false);

  // 3 verified vendors unlock public discovery for 500001
  const threeVerified = [
    ...twoVerifiedOneUnverified.slice(0, 2),
    { ...TEST_VENDOR, id: 'v4', pincodes: ['500001'], verified: true },
  ];
  assert.equal(isDiscoveryUnlockedForPincode('500001', threeVerified), true);
});

test('3. 9:00 PM cut-off rule for bookings, edits, and past dates', () => {
  const before9pm = new Date(2026, 11, 4, 20, 59, 0);
  const exactly9pm = new Date(2026, 11, 4, 21, 0, 0);
  const after9pm = new Date(2026, 11, 4, 21, 15, 0);

  // Today or past dates are always blocked
  const pastCheck = canModifyForDate('2026-12-04', before9pm, 21);
  assert.equal(pastCheck.allowed, false);
  assert.equal(pastCheck.reason, 'past_date');

  // Tomorrow before 9:00 PM is allowed
  const r1 = canModifyForDate('2026-12-05', before9pm, 21);
  assert.equal(r1.allowed, true);
  assert.equal(r1.effectiveDate, '2026-12-05');

  // At 9:00 PM sharp and after 9:00 PM, tomorrow is blocked and rolls to day after
  const rExact = canModifyForDate('2026-12-05', exactly9pm, 21);
  assert.equal(rExact.allowed, false);
  assert.equal(rExact.reason, 'cutoff_passed');
  assert.equal(rExact.effectiveDate, '2026-12-06');

  const r2 = canModifyForDate('2026-12-05', after9pm, 21);
  assert.equal(r2.allowed, false);
  assert.equal(r2.reason, 'cutoff_passed');
  assert.equal(r2.effectiveDate, '2026-12-06');

  // Day after tomorrow remains allowed even after 9 PM
  const r3 = canModifyForDate('2026-12-06', after9pm, 21);
  assert.equal(r3.allowed, true);
  assert.equal(r3.effectiveDate, '2026-12-06');
});

test('4. 24-hour vendor edit audit window (fail-closed on bad timestamps)', () => {
  const now = new Date('2026-12-05T10:00:00.000Z');
  assert.equal(canEditDeliveryLog('2026-12-05T01:00:00.000Z', now), true);
  assert.equal(canEditDeliveryLog('2026-12-04T10:00:00.000Z', now), true); // exactly 24h
  assert.equal(canEditDeliveryLog('2026-12-04T09:59:59.000Z', now), false); // >24h locked
  assert.equal(canEditDeliveryLog('not-a-timestamp', now), false);
});

test('5. Paused-day protection & +0.5L incremental vendor delivery resolution', () => {
  const dateStr = '2026-12-05';
  const pausedOverrides: DailyOverride[] = [
    { id: 'o1', subscriptionId: 'sub-1', date: dateStr, type: 'pause', extraLitres: 0, createdAt: '' },
  ];
  const extraOverrides: DailyOverride[] = [
    { id: 'o2', subscriptionId: 'sub-1', date: dateStr, type: 'extra', extraLitres: 1, createdAt: '' },
  ];

  // Regression guard: paused day (0L) must NEVER fall back to sub.dailyLitres (1L)
  assert.equal(getPlannedLitresForDate(TEST_SUBS[0], pausedOverrides, dateStr).litres, 0);
  assert.equal(resolveVendorDeliveryLitres(TEST_SUBS[0], pausedOverrides, dateStr, 'delivered'), 0);
  assert.equal(resolveVendorDeliveryLitres(TEST_SUBS[0], pausedOverrides, dateStr, 'skipped'), 0);

  // Regular day & +0.5L incremental taps
  assert.equal(resolveVendorDeliveryLitres(TEST_SUBS[0], [], dateStr, 'delivered'), 1);
  assert.equal(resolveVendorDeliveryLitres(TEST_SUBS[0], [], dateStr, 'add_half_litre'), 1.5);
  const existingLog: DeliveryLog = {
    id: 'l1',
    subscriptionId: 'sub-1',
    date: dateStr,
    deliveredLitres: 1.5,
    status: 'delivered',
    markedAt: '',
    synced: true,
  };
  assert.equal(resolveVendorDeliveryLitres(TEST_SUBS[0], [], dateStr, 'add_half_litre', existingLog), 2);

  // Extra milk day (1L + 1L = 2L)
  assert.equal(resolveVendorDeliveryLitres(TEST_SUBS[0], extraOverrides, dateStr, 'delivered'), 2);
  assert.equal(resolveVendorDeliveryLitres(TEST_SUBS[0], extraOverrides, dateStr, 'add_half_litre'), 2.5);
});

test('6. 5 AM morning demand & monthly bill math (paid vs confirming vs skipped vs inactive)', () => {
  const dateStr = '2026-12-05';
  const subsWithInactive: Subscription[] = [
    ...TEST_SUBS,
    { ...TEST_SUBS[0], id: 'sub-inactive', active: false, dailyLitres: 5 },
  ];
  const overrides: DailyOverride[] = [
    { id: 'o1', subscriptionId: 'sub-1', date: dateStr, type: 'extra', extraLitres: 1, createdAt: '' },
    { id: 'o2', subscriptionId: 'sub-2', date: dateStr, type: 'pause', extraLitres: 0, createdAt: '' },
  ];

  const demand = computeMorningDemand(subsWithInactive, overrides, dateStr);
  assert.equal(demand.buffaloLitres, 2);
  assert.equal(demand.cowLitres, 0);
  assert.equal(demand.pausedCount, 1);
  assert.equal(demand.extraLitres, 1);

  const sub = TEST_SUBS[0];
  const logs: DeliveryLog[] = [
    { id: 'l1', subscriptionId: sub.id, date: '2026-12-01', deliveredLitres: 1, status: 'delivered', markedAt: '', synced: true },
    { id: 'l2', subscriptionId: sub.id, date: '2026-12-02', deliveredLitres: 1.5, status: 'delivered', markedAt: '', synced: true },
    { id: 'l3', subscriptionId: sub.id, date: '2026-12-03', deliveredLitres: 2, status: 'skipped', markedAt: '', synced: true },
    { id: 'l4', subscriptionId: sub.id, date: '2026-11-30', deliveredLitres: 3, status: 'delivered', markedAt: '', synced: true },
  ];
  const payments: PaymentRecord[] = [
    { id: 'p1', subscriptionId: sub.id, month: '2026-12', amount: 100, mode: 'upi', status: 'paid', updatedAt: '' },
    // Unconfirmed claim must NOT reduce balanceDue
    { id: 'p2', subscriptionId: sub.id, month: '2026-12', amount: 75, mode: 'upi', status: 'confirming', updatedAt: '' },
  ];
  const bill = computeMonthlyBill(sub, logs, payments, '2026-12');
  assert.equal(bill.totalLitres, 2.5);
  assert.equal(bill.deliveredDays, 2);
  assert.equal(bill.grossAmount, 175);
  assert.equal(bill.paidAmount, 100);
  assert.equal(bill.balanceDue, 75);
});

test('7. Voice Assistant safety: Telugu/English cut-off, no wrong-customer fallback, & quantity bounds', () => {
  const before9pm = new Date(2026, 11, 4, 18, 0, 0);
  const after9pm = new Date(2026, 11, 4, 21, 30, 0);

  // Customer Telugu pause before 9 PM -> confirm proposal
  const tePause = parseVoiceCommand({
    query: 'రేపు పాలు ఆపండి',
    lang: 'te',
    role: 'customer',
    pincode: '522601',
    customerSub: TEST_SUBS[0],
    vendorSubs: TEST_SUBS,
    vendors: [TEST_VENDOR],
    overrides: [],
    logs: [],
    payments: [],
    now: before9pm,
  });
  assert.equal(tePause.proposal?.kind, 'pause_tomorrow');
  assert.equal(tePause.proposal?.date, '2026-12-05');

  // Customer extra after 9 PM -> blockedReason, no proposal
  const afterCutoff = parseVoiceCommand({
    query: 'Add 1L extra tomorrow',
    lang: 'en',
    role: 'customer',
    pincode: '522601',
    customerSub: TEST_SUBS[0],
    vendorSubs: TEST_SUBS,
    vendors: [TEST_VENDOR],
    overrides: [],
    logs: [],
    payments: [],
    now: after9pm,
  });
  assert.equal(afterCutoff.proposal, undefined);
  assert.ok(afterCutoff.blockedReason);

  // Invalid quantity bounds (-2L / 0L / 100L) must be rejected
  const badQty = parseVoiceCommand({
    query: 'Add 100L extra tomorrow',
    lang: 'en',
    role: 'customer',
    pincode: '522601',
    customerSub: TEST_SUBS[0],
    vendorSubs: TEST_SUBS,
    vendors: [TEST_VENDOR],
    overrides: [],
    logs: [],
    payments: [],
    now: before9pm,
  });
  assert.equal(badQty.proposal, undefined);
  assert.ok(badQty.blockedReason);

  // Security/accuracy regression: unmatched customer name must NOT default to vendorSubs[0]
  const wrongCustomer = parseVoiceCommand({
    query: 'Mark 1L delivered to Suresh',
    lang: 'en',
    role: 'vendor',
    pincode: '522601',
    vendorSubs: TEST_SUBS,
    vendors: [TEST_VENDOR],
    overrides: [],
    logs: [],
    payments: [],
    now: before9pm,
  });
  assert.equal(wrongCustomer.proposal, undefined);

  // Matched customer proposes exact customer and quantity
  const matchedCustomer = parseVoiceCommand({
    query: 'Mark 1.5L delivered to Ramesh',
    lang: 'en',
    role: 'vendor',
    pincode: '522601',
    vendorSubs: TEST_SUBS,
    vendors: [TEST_VENDOR],
    overrides: [],
    logs: [],
    payments: [],
    now: before9pm,
  });
  assert.equal(matchedCustomer.proposal?.kind, 'mark_delivered');
  assert.equal(matchedCustomer.proposal?.subscriptionId, 'sub-1');
  assert.equal(matchedCustomer.proposal?.litres, 1.5);
});

test('8. UPI deep link, WhatsApp bill link, and Maps direction URL formatting', () => {
  const upi = buildUpiDeepLink('testvendor@upi', 'Test Dairy', 1860, 'Dec');
  assert.ok(upi.startsWith('upi://pay?'));
  assert.ok(upi.includes('am=1860'));
  assert.ok(upi.includes('cu=INR'));

  const minUpi = buildUpiDeepLink('testvendor@upi', 'Test Dairy', 0, 'Dec');
  assert.ok(minUpi.includes('am=1'));

  const wa = buildWhatsAppBillUrl('9876543210', 'Hello ₹100');
  assert.ok(wa.startsWith('https://wa.me/919876543210?text='));

  const maps = buildMapsDirectionsUrl(16.235, 80.049, 'Ramesh Gate');
  assert.ok(maps.includes('16.235,80.049'));
});

test('9. Security & schema guardrails contract check', () => {
  const rootDir = path.resolve(__dirname, '../..');
  const schemaPath = path.join(rootDir, 'supabase', 'schema.sql');
  const schema = fs.readFileSync(schemaPath, 'utf8');

  // Ensure all 7 tables enforce RLS and critical server-side triggers exist
  for (const tbl of [
    'profiles',
    'vendors',
    'subscriptions',
    'daily_overrides',
    'delivery_logs',
    'monthly_payments',
    'audit_logs',
  ]) {
    assert.ok(schema.includes(`alter table public.${tbl} enable row level security`), `Missing RLS on ${tbl}`);
  }
  assert.ok(schema.includes('trg_enforce_subscription_integrity'), 'Missing subscription rate/vendor trigger');
  assert.ok(schema.includes('trg_enforce_delivery_24h_lock'), 'Missing 24h delivery lock trigger');
  assert.ok(schema.includes('trg_enforce_override_cutoff'), 'Missing 9 PM cut-off trigger');
  assert.ok(schema.includes('update_my_profile'), 'Missing atomic profile update RPC');
  assert.ok(schema.includes('delete_my_account'), 'Missing DPDP delete_my_account RPC');
  assert.ok(schema.includes('get_my_vendor_contacts'), 'Missing subscriber-only vendor contact RPC');
  assert.ok(schema.includes("status <> 'paid'"), 'Missing paid-bill lock in monthly_payments RLS');
  assert.ok(schema.includes('Clear all unpaid milk dues'), 'Missing server-side unpaid dues cancellation lock');

  // Ensure dead fake support email and service_role secret are never present in src/
  const srcFiles: string[] = [];
  const walk = (dir: string) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) walk(full);
      else if (entry.name.endsWith('.ts') || entry.name.endsWith('.tsx')) srcFiles.push(full);
    }
  };
  walk(path.join(rootDir, 'src'));
  for (const f of srcFiles) {
    const content = fs.readFileSync(f, 'utf8');
    assert.equal(content.includes('support@manapaalakendram.in'), false, `Dead support email found in ${f}`);
    assert.equal(content.includes('service_role'), false, `service_role reference found in ${f}`);
  }
});

test('10. Calendar day details (litres & Rs spent) and 1-week / multi-day pause range', () => {
  const sub = TEST_SUBS[0]; // 1L @ Rs 70
  const todayStr = '2026-12-06';
  const logs: DeliveryLog[] = [
    { id: 'l1', subscriptionId: sub.id, date: '2026-12-04', deliveredLitres: 1, status: 'delivered', markedAt: '', synced: true },
    { id: 'l2', subscriptionId: sub.id, date: '2026-12-05', deliveredLitres: 1.5, status: 'delivered', markedAt: '', synced: true },
    { id: 'l3', subscriptionId: sub.id, date: '2026-12-06', deliveredLitres: 0, status: 'skipped', markedAt: '', synced: true },
  ];
  const overrides: DailyOverride[] = [
    { id: 'o1', subscriptionId: sub.id, date: '2026-12-08', type: 'pause', extraLitres: 0, createdAt: '' },
    { id: 'o2', subscriptionId: sub.id, date: '2026-12-09', type: 'extra', extraLitres: 1, createdAt: '' },
  ];

  // Past regular day
  const d4 = getCalendarDayDetails(sub, logs, overrides, '2026-12-04', todayStr);
  assert.equal(d4.status, 'delivered');
  assert.equal(d4.litres, 1);
  assert.equal(d4.amount, 70);

  // Past extra day
  const d5 = getCalendarDayDetails(sub, logs, overrides, '2026-12-05', todayStr);
  assert.equal(d5.status, 'extra');
  assert.equal(d5.litres, 1.5);
  assert.equal(d5.amount, 105);

  // Skipped today
  const d6 = getCalendarDayDetails(sub, logs, overrides, '2026-12-06', todayStr);
  assert.equal(d6.status, 'skipped');
  assert.equal(d6.litres, 0);
  assert.equal(d6.amount, 0);

  // Future paused day
  const d8 = getCalendarDayDetails(sub, logs, overrides, '2026-12-08', todayStr);
  assert.equal(d8.status, 'paused');
  assert.equal(d8.litres, 0);
  assert.equal(d8.amount, 0);

  // Future extra day
  const d9 = getCalendarDayDetails(sub, logs, overrides, '2026-12-09', todayStr);
  assert.equal(d9.status, 'extra');
  assert.equal(d9.litres, 2);
  assert.equal(d9.amount, 140);

  // 1-week (7-day) pause crossing month boundary
  const crossMonth = buildPauseRangeDates('2026-12-28', 7, new Date(2026, 11, 6, 10, 0, 0), 21);
  assert.equal(crossMonth.validDates.length, 7);
  assert.equal(crossMonth.validDates[0], '2026-12-28');
  assert.equal(crossMonth.validDates[6], '2027-01-03');
  assert.equal(crossMonth.skippedDates.length, 0);

  // Starting from tomorrow after 9 PM cut-off skips tomorrow & keeps remaining 6 days
  const after9pmRange = buildPauseRangeDates('2026-12-07', 7, new Date(2026, 11, 6, 21, 30, 0), 21);
  assert.deepEqual(after9pmRange.skippedDates, ['2026-12-07']);
  assert.equal(after9pmRange.validDates.length, 6);
  assert.equal(after9pmRange.validDates[0], '2026-12-08');
});

test('11. Subscription cancellation & vendor-switch policies (all-months dues, confirming, unsynced, settled)', () => {
  const sub = TEST_SUBS[0]; // Rs 70/L
  const novLog: DeliveryLog = {
    id: 'l-nov',
    subscriptionId: sub.id,
    date: '2026-11-28',
    deliveredLitres: 2, // Rs 140
    status: 'delivered',
    markedAt: '',
    synced: true,
  };
  const decLog: DeliveryLog = {
    id: 'l-dec',
    subscriptionId: sub.id,
    date: '2026-12-05',
    deliveredLitres: 1, // Rs 70
    status: 'delivered',
    markedAt: '',
    synced: true,
  };
  const decPaid: PaymentRecord = {
    id: 'p-dec',
    subscriptionId: sub.id,
    month: '2026-12',
    amount: 70,
    mode: 'upi',
    status: 'paid',
    updatedAt: '',
    synced: true,
  };

  // 1. Unpaid prior month (Nov) blocks cancellation even when Dec is paid
  const priorDueCheck = evaluateSubscriptionCancellation(sub, [novLog, decLog], [decPaid]);
  assert.equal(priorDueCheck.allowed, false);
  assert.equal(priorDueCheck.reason, 'unpaid_dues');
  assert.equal(priorDueCheck.dues.totalBalanceDue, 140);
  assert.equal(priorDueCheck.dues.unpaidMonths[0].month, '2026-11');

  // 2. Pending vendor confirmation blocks cancellation
  const novConfirming: PaymentRecord = {
    id: 'p-nov',
    subscriptionId: sub.id,
    month: '2026-11',
    amount: 140,
    mode: 'upi',
    status: 'confirming',
    updatedAt: '',
    synced: true,
  };
  const confirmingCheck = evaluateSubscriptionCancellation(sub, [novLog, decLog], [novConfirming, decPaid]);
  assert.equal(confirmingCheck.allowed, false);
  assert.equal(confirmingCheck.reason, 'payment_confirming');

  // 3. Unsynced offline record blocks cancellation
  const novPaid: PaymentRecord = { ...novConfirming, status: 'paid', synced: true };
  const unsyncedLog: DeliveryLog = { ...decLog, id: 'l-dec-2', date: '2026-12-06', deliveredLitres: 0, status: 'skipped', synced: false };
  const unsyncedCheck = evaluateSubscriptionCancellation(sub, [novLog, decLog, unsyncedLog], [novPaid, decPaid]);
  assert.equal(unsyncedCheck.allowed, false);
  assert.equal(unsyncedCheck.reason, 'unsynced_records');

  // 4. Mid-month additional delivery after partial payment blocks cancellation
  const extraDecLog: DeliveryLog = { ...decLog, id: 'l-dec-3', date: '2026-12-06', deliveredLitres: 1.5, synced: true }; // +Rs 105
  const partialCheck = evaluateSubscriptionCancellation(sub, [novLog, decLog, extraDecLog], [novPaid, decPaid]);
  assert.equal(partialCheck.allowed, false);
  assert.equal(partialCheck.reason, 'unpaid_dues');
  assert.equal(partialCheck.dues.totalBalanceDue, 105);

  // 5. All months fully paid & synced -> cancellation allowed
  const decFullPaid: PaymentRecord = { ...decPaid, amount: 175 };
  const okCheck = evaluateSubscriptionCancellation(sub, [novLog, decLog, extraDecLog], [novPaid, decFullPaid]);
  assert.equal(okCheck.allowed, true);
  assert.equal(okCheck.reason, 'ok');
  assert.equal(okCheck.dues.totalBalanceDue, 0);
});

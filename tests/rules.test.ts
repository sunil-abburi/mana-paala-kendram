import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildUpiDeepLink,
  canEditDeliveryLog,
  canModifyForDate,
  computeMonthlyBill,
  computeMorningDemand,
  isDiscoveryUnlockedForPincode,
  isValidIndianPincode,
} from '../src/utils/rules';
import {
  parseAndValidatePincodes,
  validateDailyLitres,
  validateIndianPhone,
  validateMilkRate,
  validateOptionalEmail,
  validateOptionalFssai,
  validatePassword,
  validateUpiId,
  validateUsername,
} from '../src/utils/validation';
import { parseVoiceCommand } from '../src/utils/voiceAssistant';
import { Subscription, VendorProfile } from '../src/types';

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
    customerName: 'Test Family One',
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
    customerName: 'Test Family Two',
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

test('Input validations for phone, username, password, UPI, FSSAI, rates & litres', () => {
  assert.equal(validateIndianPhone('6000000001'), true);
  assert.equal(validateIndianPhone('1234567890'), false);
  assert.equal(validateIndianPhone('99999'), false);

  assert.equal(validateUsername('raju_522'), true);
  assert.equal(validateUsername('ab'), false);

  assert.equal(validatePassword('secret1'), true);
  assert.equal(validatePassword('123'), false);

  assert.equal(validateUpiId('testvendor@upi'), true);
  assert.equal(validateUpiId('invalid-upi'), false);

  assert.equal(validateOptionalFssai(''), true);
  assert.equal(validateOptionalFssai('12345678901234'), true);
  assert.equal(validateOptionalFssai('12345'), false);

  assert.equal(validateOptionalEmail(''), true);
  assert.equal(validateOptionalEmail('user@example.com'), true);
  assert.equal(validateOptionalEmail('bad-email'), false);

  assert.equal(validateMilkRate('70').valid, true);
  assert.equal(validateMilkRate('5').valid, false);

  assert.equal(validateDailyLitres('1.5').valid, true);
  assert.equal(validateDailyLitres('0').valid, false);

  const pins = parseAndValidatePincodes('522408, 522601');
  assert.equal(pins.valid, true);
  assert.deepEqual(pins.pincodes, ['522408', '522601']);
  assert.equal(parseAndValidatePincodes('522408, 000000').valid, false);
});

test('PIN code validation and pilot discovery unlocking', () => {
  assert.equal(isValidIndianPincode('522408'), true);
  assert.equal(isValidIndianPincode('522601'), true);
  assert.equal(isValidIndianPincode('012345'), false);

  assert.equal(isDiscoveryUnlockedForPincode('522408', [TEST_VENDOR]), true);
  assert.equal(isDiscoveryUnlockedForPincode('522601', [TEST_VENDOR]), true);
  assert.equal(isDiscoveryUnlockedForPincode('500001', [TEST_VENDOR]), false);
});

test('9:00 PM cut-off rule for tomorrow changes', () => {
  const before9pm = new Date(2026, 11, 4, 20, 45, 0);
  const after9pm = new Date(2026, 11, 4, 21, 15, 0);

  const r1 = canModifyForDate('2026-12-05', before9pm, 21);
  assert.equal(r1.allowed, true);
  assert.equal(r1.effectiveDate, '2026-12-05');

  const r2 = canModifyForDate('2026-12-05', after9pm, 21);
  assert.equal(r2.allowed, false);
  assert.equal(r2.reason, 'cutoff_passed');
  assert.equal(r2.effectiveDate, '2026-12-06');
});

test('24-hour vendor edit audit window', () => {
  const now = new Date('2026-12-05T10:00:00.000Z');
  assert.equal(canEditDeliveryLog('2026-12-05T01:00:00.000Z', now), true);
  assert.equal(canEditDeliveryLog('2026-12-04T08:00:00.000Z', now), false);
});

test('5 AM morning demand and monthly bill calculation', () => {
  const dateStr = '2026-12-05';
  const overrides = [
    { id: 'o1', subscriptionId: 'sub-1', date: dateStr, type: 'extra' as const, extraLitres: 1, createdAt: '' },
  ];
  const demand = computeMorningDemand(TEST_SUBS, overrides, dateStr);
  assert.equal(demand.buffaloLitres, 2);
  assert.equal(demand.cowLitres, 0.5);
  assert.equal(demand.extraLitres, 1);

  const sub = TEST_SUBS[0];
  const logs = [
    { id: 'l1', subscriptionId: sub.id, date: '2026-12-01', deliveredLitres: 1, status: 'delivered' as const, markedAt: '', synced: true },
    { id: 'l2', subscriptionId: sub.id, date: '2026-12-02', deliveredLitres: 1.5, status: 'delivered' as const, markedAt: '', synced: true },
  ];
  const payments = [
    { id: 'p1', subscriptionId: sub.id, month: '2026-12', amount: 100, mode: 'upi' as const, status: 'paid' as const, updatedAt: '' },
  ];
  const bill = computeMonthlyBill(sub, logs, payments, '2026-12');
  assert.equal(bill.totalLitres, 2.5);
  assert.equal(bill.grossAmount, 175);
  assert.equal(bill.balanceDue, 75);
});

test('UPI deep link and Telugu Voice Assistant confirm-before-action', () => {
  const upi = buildUpiDeepLink('testvendor@upi', 'Test Dairy', 1860, 'Dec');
  assert.ok(upi.startsWith('upi://pay?'));
  assert.ok(upi.includes('am=1860'));

  const now = new Date(2026, 11, 4, 18, 0, 0);
  const reply = parseVoiceCommand({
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
    now,
  });
  assert.equal(reply.proposal?.kind, 'pause_tomorrow');
  assert.equal(reply.proposal?.date, '2026-12-05');
});

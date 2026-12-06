import React, { useEffect, useState } from 'react';
import {
  Alert,
  Linking,
  Modal,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { TopBar } from '../components/TopBar';
import { LocationPicker } from '../components/LocationPicker';
import { useApp } from '../context/AppContext';
import { t } from '../i18n/translations';
import { COLORS, RADII } from '../theme';
import { MilkType, VendorProfile } from '../types';
import {
  buildUpiDeepLink,
  buildWhatsAppBillUrl,
  computeMonthlyBill,
  computeSubscriptionDuesSummary,
  evaluateSubscriptionCancellation,
  isDiscoveryUnlockedForPincode,
  isValidIndianPincode,
  PILOT_PINCODES,
  toDateStr,
} from '../utils/rules';
import { validateDailyLitres, validateRequiredText } from '../utils/validation';

interface DiscoveryAndBillsScreenProps {
  onOpenSettings: () => void;
}

export const DiscoveryAndBillsScreen: React.FC<DiscoveryAndBillsScreenProps> = ({
  onOpenSettings,
}) => {
  const {
    lang,
    session,
    vendors,
    logs,
    payments,
    getCustomerSubscription,
    subscribeToVendor,
    cancelMySubscription,
    recordCustomerUpiPaid,
    confirmVendorPayment,
    refreshCloudData,
  } = useApp();

  const [pinSearch, setPinSearch] = useState(session?.pincode ?? '522408');
  const [subscribingVendor, setSubscribingVendor] = useState<VendorProfile | null>(null);
  const [buyMilkType, setBuyMilkType] = useState<MilkType>('buffalo');
  const [buyLitres, setBuyLitres] = useState('1');
  const [buyStreet, setBuyStreet] = useState('');
  const [buyLandmark, setBuyLandmark] = useState('');
  const [buyLat, setBuyLat] = useState(16.235);
  const [buyLng, setBuyLng] = useState(80.049);
  const [buyErrors, setBuyErrors] = useState<Record<string, string>>({});
  const [buyAttempted, setBuyAttempted] = useState(false);

  const syncBuyErr = (field: string, isValid: boolean, errKey: string) => {
    setBuyErrors((prev) => {
      if (!buyAttempted && !prev[field]) return prev;
      const next = { ...prev };
      if (isValid) delete next[field];
      else next[field] = errKey;
      return next;
    });
  };

  const cleanPin = pinSearch.trim();
  const validPin = isValidIndianPincode(cleanPin);
  const allVerifiedVendors = vendors.filter((v) => v.verified);
  const matchingVendors = validPin
    ? allVerifiedVendors.filter((v) => v.pincodes.includes(cleanPin))
    : [];
  const otherVendors = allVerifiedVendors.filter((v) => !v.pincodes.includes(cleanPin));
  const discoveryOpen = validPin && (isDiscoveryUnlockedForPincode(cleanPin, vendors) || matchingVendors.length > 0);

  const [refreshing, setRefreshing] = useState(false);

  useEffect(() => {
    refreshCloudData();
  }, []);

  const handleRefresh = async () => {
    setRefreshing(true);
    try {
      await refreshCloudData();
    } finally {
      setRefreshing(false);
    }
  };

  const sub = getCustomerSubscription();
  const activeVendor = vendors.find((v) => v.id === sub?.vendorId);
  const monthPrefix = toDateStr(new Date()).slice(0, 7);
  const bill = sub ? computeMonthlyBill(sub, logs, payments, monthPrefix) : null;
  const duesSummary = sub ? computeSubscriptionDuesSummary(sub, logs, payments) : null;
  const priorUnpaidMonths = duesSummary
    ? duesSummary.unpaidMonths.filter((m) => m.month !== monthPrefix)
    : [];
  const monthPayment = sub
    ? payments.find((p) => p.subscriptionId === sub.id && p.month === monthPrefix)
    : undefined;

  const openSubscribeModal = (v: VendorProfile) => {
    setSubscribingVendor(v);
    setBuyMilkType('buffalo');
    setBuyLitres('1');
    setBuyStreet(sub?.street ?? '');
    setBuyLandmark(sub?.landmark ?? '');
    setBuyErrors({});
    setBuyAttempted(false);
  };

  const handleConfirmSubscribe = () => {
    if (!subscribingVendor) return;
    setBuyAttempted(true);
    const errs: Record<string, string> = {};
    const litCheck = validateDailyLitres(buyLitres);
    if (!litCheck.valid) errs.litres = 'errLitres';
    if (!validateRequiredText(buyStreet, 2)) errs.street = 'errStreet';
    if (!validateRequiredText(buyLandmark, 2)) errs.landmark = 'errStreet';
    setBuyErrors(errs);
    if (Object.keys(errs).length > 0) return;

    const res = subscribeToVendor({
      vendorId: subscribingVendor.id,
      milkType: buyMilkType,
      dailyLitres: litCheck.value,
      street: buyStreet,
      landmark: buyLandmark,
      doorstepLat: buyLat,
      doorstepLng: buyLng,
    });
    if (!res.ok) {
      Alert.alert(t(lang, 'appName'), res.error ?? 'Could not switch vendor.');
      return;
    }
    setSubscribingVendor(null);
    Alert.alert(t(lang, 'appName'), t(lang, 'subscribedBadge'));
  };

  const handleCancelSubscription = () => {
    if (!sub || !activeVendor) return;
    const eligibility = evaluateSubscriptionCancellation(sub, logs, payments);
    if (!eligibility.allowed) {
      const breakdown = eligibility.dues.unpaidMonths
        .filter((m) => m.balanceDue > 0)
        .map((m) => `${m.month}: ₹${m.balanceDue}`)
        .join(', ');
      const blockMsg =
        eligibility.reason === 'unsynced_records'
          ? lang === 'te'
            ? 'ముందుగా ఇంటర్నెట్ ఆన్ చేసి పెండింగ్ సింక్ పూర్తి చేయండి.'
            : 'Please sync pending offline records first before cancelling.'
          : eligibility.reason === 'payment_confirming'
            ? lang === 'te'
              ? 'మీ చెల్లింపు వ్యాపారి నిర్ధారణ కోసం పెండింగ్‌లో ఉంది. వ్యాపారి నిర్ధారించిన తర్వాత రద్దు చేయండి.'
              : 'Your payment claim is waiting for vendor confirmation. Once confirmed, you can cancel.'
            : lang === 'te'
              ? `సబ్‌స్క్రిప్షన్ రద్దు చేయడానికి ముందు బాకీ ₹${eligibility.dues.totalBalanceDue} (${breakdown}) చెల్లించి వ్యాపారి ద్వారా నిర్ధారించండి.`
              : `You have ₹${eligibility.dues.totalBalanceDue} unpaid dues (${breakdown}). Clear dues and get vendor confirmation before cancelling.`;
      Alert.alert(t(lang, 'cancelSubTitle'), blockMsg);
      return;
    }

    Alert.alert(
      t(lang, 'cancelSubTitle'),
      lang === 'te'
        ? `${activeVendor.dairyNameTe} తో మీ సబ్‌స్క్రిప్షన్ రద్దు చేయాలా?\n\n• భవిష్యత్ ఉదయం డెలివరీలు ఆగిపోతాయి\n• రాబోయే పాజ్/అదనపు బుకింగ్‌లు క్లియర్ అవుతాయి\n• పాత బిల్లులు సురక్షితంగా ఉంటాయి`
        : `Cancel your subscription with ${activeVendor.dairyName}?\n\n• Stops all future morning deliveries\n• Clears upcoming pause/extra bookings\n• Past delivery & billing history stays archived`,
      [
        { text: t(lang, 'cancelBtn'), style: 'cancel' },
        {
          text: t(lang, 'cancelSubBtn'),
          style: 'destructive',
          onPress: async () => {
            const res = await cancelMySubscription(sub.id);
            Alert.alert(t(lang, 'appName'), res.message);
          },
        },
      ]
    );
  };

  const handlePayUpi = () => {
    if (!sub || !activeVendor || !bill) return;
    const due = bill.balanceDue || bill.grossAmount;
    if (due <= 0) {
      Alert.alert(t(lang, 'appName'), '₹0 due right now.');
      return;
    }
    const url = buildUpiDeepLink(
      activeVendor.upiId,
      activeVendor.dairyName,
      due,
      `ManaPaalaKendram-${monthPrefix}`
    );
    Linking.openURL(url).catch(() => {
      Alert.alert('UPI', `UPI ID: ${activeVendor.upiId} | Amount: ₹${due}`);
    });
  };

  const handleWhatsAppShare = () => {
    if (!sub || !activeVendor || !bill) return;
    const msg =
      lang === 'te'
        ? `మన పాల కేంద్రం బిల్లు (${monthPrefix}): ${sub.customerName} — ${bill.totalLitres} లీ. = ₹${bill.grossAmount}. UPI: ${activeVendor.upiId}`
        : `Mana Paala Kendram Bill (${monthPrefix}): ${sub.customerName} — ${bill.totalLitres}L = Rs ${bill.grossAmount}. UPI: ${activeVendor.upiId}`;
    if (!activeVendor.phone) {
      Alert.alert(t(lang, 'appName'), msg);
      return;
    }
    Linking.openURL(buildWhatsAppBillUrl(activeVendor.phone, msg)).catch(() => {});
  };

  const selectedRate = subscribingVendor
    ? buyMilkType === 'buffalo'
      ? subscribingVendor.buffaloRate
      : subscribingVendor.cowRate
    : 0;
  const estLitres = Number(buyLitres) || 0;
  const est30Days = Math.round(selectedRate * estLitres * 30);

  return (
    <View style={styles.screen}>
      <TopBar
        title={t(lang, 'nearbyDairy')}
        subtitle="522408 & 522601 Pilot • Pan-India PIN Ready"
        pincode={cleanPin || session?.pincode}
        onOpenSettings={onOpenSettings}
      />

      <ScrollView
        contentContainerStyle={styles.body}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={handleRefresh} colors={[COLORS.green]} />}
      >
        <View style={styles.pinBar}>
          <TextInput
            style={styles.pinInput}
            value={pinSearch}
            onChangeText={setPinSearch}
            keyboardType="number-pad"
            maxLength={6}
            placeholder={t(lang, 'searchPinPlaceholder')}
          />
          {PILOT_PINCODES.map((p) => (
            <TouchableOpacity
              key={p}
              style={[styles.pinChip, cleanPin === p && styles.pinChipActive]}
              onPress={() => setPinSearch(p)}
            >
              <Text style={[styles.pinChipText, cleanPin === p && { color: COLORS.white }]}>{p}</Text>
            </TouchableOpacity>
          ))}
          <TouchableOpacity style={styles.pinChip} onPress={() => refreshCloudData()}>
            <Ionicons name="refresh" size={16} color={COLORS.greenDark} />
          </TouchableOpacity>
        </View>

        {!validPin ? (
          <Text style={styles.infoNote}>{t(lang, 'errPin')}</Text>
        ) : !discoveryOpen || matchingVendors.length === 0 ? (
          <>
            <View style={styles.noticeCard}>
              <Text style={styles.noticeText}>{t(lang, 'discoverySoon')}</Text>
            </View>
            {otherVendors.length > 0 ? (
              <>
                <Text style={[styles.billTitle, { marginTop: 6 }]}>
                  {lang === 'te' ? 'ఇతర పిన్ కోడ్‌లలో ఉన్న పాల వ్యాపారులు:' : 'Other Verified Vendors (Different PINs):'}
                </Text>
                {otherVendors.map((v) => {
                  const isActive = sub?.vendorId === v.id;
                  return (
                    <View key={v.id} style={styles.vendorCard}>
                      <View style={styles.vendorTop}>
                        <View style={{ flex: 1 }}>
                          <Text style={styles.vendorName}>
                            {lang === 'te' ? v.dairyNameTe : v.dairyName}
                          </Text>
                          <Text style={styles.vendorAreas}>
                            PINs: {v.pincodes.join(', ')} • {lang === 'te' ? v.areasTe : v.areas}
                          </Text>
                        </View>
                        <View style={styles.verifiedBadge}>
                          <Ionicons name="checkmark-circle" size={14} color={COLORS.greenDark} />
                          <Text style={styles.verifiedText}>Verified</Text>
                        </View>
                      </View>
                      <Text style={styles.vendorMeta}>
                        {t(lang, 'buffaloMilk')} ₹{v.buffaloRate}/L  •  {t(lang, 'cowMilk')} ₹{v.cowRate}/L  •  {v.morningWindow}
                      </Text>
                      <Text style={styles.fssaiText}>
                        UPI: {v.upiId}{v.fssaiNo ? `  •  FSSAI: ${v.fssaiNo}` : ''}
                      </Text>
                      {session?.role === 'customer' ? (
                        <TouchableOpacity
                          style={[styles.subBtn, isActive && styles.subBtnActive]}
                          onPress={() => openSubscribeModal(v)}
                        >
                          <Text style={[styles.subBtnText, isActive && { color: COLORS.greenDark }]}>
                            {isActive ? t(lang, 'subscribedBadge') : t(lang, 'subscribeBtn')}
                          </Text>
                        </TouchableOpacity>
                      ) : null}
                    </View>
                  );
                })}
              </>
            ) : null}
          </>
        ) : (
          matchingVendors.map((v) => {
            const isActive = sub?.vendorId === v.id;
            return (
              <View key={v.id} style={styles.vendorCard}>
                <View style={styles.vendorTop}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.vendorName}>
                      {lang === 'te' ? v.dairyNameTe : v.dairyName}
                    </Text>
                    <Text style={styles.vendorAreas}>{lang === 'te' ? v.areasTe : v.areas}</Text>
                  </View>
                  <View style={styles.verifiedBadge}>
                    <Ionicons name="checkmark-circle" size={14} color={COLORS.greenDark} />
                    <Text style={styles.verifiedText}>Verified</Text>
                  </View>
                </View>

                <Text style={styles.vendorMeta}>
                  {t(lang, 'buffaloMilk')} ₹{v.buffaloRate}/L  •  {t(lang, 'cowMilk')} ₹{v.cowRate}/L  •  {v.morningWindow}
                </Text>
                <Text style={styles.fssaiText}>
                  UPI: {v.upiId}{v.fssaiNo ? `  •  FSSAI: ${v.fssaiNo}` : ''}
                </Text>

                {session?.role === 'customer' ? (
                  <TouchableOpacity
                    style={[styles.subBtn, isActive && styles.subBtnActive]}
                    onPress={() => openSubscribeModal(v)}
                  >
                    <Text style={[styles.subBtnText, isActive && { color: COLORS.greenDark }]}>
                      {isActive ? t(lang, 'subscribedBadge') : t(lang, 'subscribeBtn')}
                    </Text>
                  </TouchableOpacity>
                ) : null}
              </View>
            );
          })
        )}

        {sub && bill && activeVendor ? (
          <View style={styles.billCard}>
            <Text style={styles.billTitle}>
              {t(lang, 'monthlyBill')} ({monthPrefix})
            </Text>
            <Text style={styles.billBig}>₹{bill.grossAmount}</Text>
            <Text style={styles.billSub}>
              {bill.totalLitres}L ({bill.deliveredDays} days) • UPI: {activeVendor.upiId}
            </Text>
            <Text style={styles.statusLabel}>
              {bill.balanceDue <= 0 && bill.grossAmount > 0
                ? t(lang, 'statusPaid')
                : monthPayment?.status === 'confirming'
                  ? t(lang, 'statusConfirming')
                  : `${t(lang, 'statusPending')}: ₹${bill.balanceDue}`}
            </Text>

            {priorUnpaidMonths.length > 0 ? (
              <View style={styles.priorDueBox}>
                <Text style={styles.priorDueTitle}>
                  {lang === 'te' ? 'పాత నెలల బాకీలు (రద్దు చేయడానికి ముందు చెల్లించండి):' : 'Prior Month Dues (Clear before cancelling):'}
                </Text>
                {priorUnpaidMonths.map((pm) => (
                  <View key={pm.month} style={styles.priorDueRow}>
                    <Text style={styles.priorDueText}>
                      {pm.month}: ₹{pm.balanceDue}{' '}
                      {pm.paymentStatus === 'confirming'
                        ? `(${t(lang, 'statusConfirming')})`
                        : `(${t(lang, 'statusPending')})`}
                    </Text>
                    {pm.paymentStatus !== 'confirming' && pm.balanceDue > 0 ? (
                      <TouchableOpacity
                        style={styles.priorPayChip}
                        onPress={() => recordCustomerUpiPaid(sub.id, pm.month, pm.balanceDue)}
                      >
                        <Text style={styles.priorPayChipText}>{t(lang, 'markPaidBtn')}</Text>
                      </TouchableOpacity>
                    ) : null}
                  </View>
                ))}
              </View>
            ) : null}

            <TouchableOpacity style={styles.upiBtn} onPress={handlePayUpi}>
              <Ionicons name="flash" size={18} color={COLORS.white} />
              <Text style={styles.upiBtnText}>{t(lang, 'payUpiBtn')}</Text>
            </TouchableOpacity>

            <View style={styles.billActions}>
              {bill.balanceDue > 0 ? (
                <TouchableOpacity
                  style={[styles.confirmPayBtn, monthPayment?.status === 'confirming' && { opacity: 0.65 }]}
                  disabled={monthPayment?.status === 'confirming'}
                  onPress={() => recordCustomerUpiPaid(sub.id, monthPrefix, bill.balanceDue)}
                >
                  <Text style={styles.confirmPayText}>
                    {monthPayment?.status === 'confirming' ? t(lang, 'statusConfirming') : t(lang, 'markPaidBtn')}
                  </Text>
                </TouchableOpacity>
              ) : null}

              {session?.role === 'vendor' && bill.balanceDue > 0 ? (
                <TouchableOpacity
                  style={styles.vendorConfirmBtn}
                  onPress={() => confirmVendorPayment(sub.id, monthPrefix, bill.balanceDue, 'upi')}
                >
                  <Text style={styles.confirmPayText}>{t(lang, 'confirmReceivedBtn')}</Text>
                </TouchableOpacity>
              ) : null}
            </View>

            <TouchableOpacity style={styles.waBtn} onPress={handleWhatsAppShare}>
              <Ionicons name="logo-whatsapp" size={18} color={COLORS.white} />
              <Text style={styles.upiBtnText}>{t(lang, 'whatsappBill')}</Text>
            </TouchableOpacity>

            {session?.role === 'customer' ? (
              <TouchableOpacity style={styles.cancelSubBtn} onPress={handleCancelSubscription}>
                <Ionicons name="close-circle-outline" size={16} color={COLORS.red} />
                <Text style={styles.cancelSubText}>
                  {t(lang, 'cancelSubBtn')}
                  {duesSummary && duesSummary.totalBalanceDue > 0 ? ` (Due ₹${duesSummary.totalBalanceDue})` : ''}
                </Text>
              </TouchableOpacity>
            ) : null}
          </View>
        ) : null}
      </ScrollView>

      <Modal
        visible={Boolean(subscribingVendor)}
        animationType="slide"
        onRequestClose={() => setSubscribingVendor(null)}
      >
        <SafeAreaView style={styles.modalSafe} edges={['top', 'bottom']}>
          <View style={styles.modalHeader}>
            <Text style={styles.modalTitle}>{t(lang, 'subscribeModalTitle')}</Text>
            <TouchableOpacity onPress={() => setSubscribingVendor(null)}>
              <Ionicons name="close" size={24} color={COLORS.slate} />
            </TouchableOpacity>
          </View>

          {subscribingVendor ? (
            <ScrollView contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled">
              <View style={styles.vendorCard}>
                <Text style={styles.vendorName}>
                  {lang === 'te' ? subscribingVendor.dairyNameTe : subscribingVendor.dairyName}
                </Text>

                <Text style={styles.label}>{t(lang, 'milkTypeLabel')}</Text>
                <View style={styles.twoCol}>
                  <TouchableOpacity
                    style={[styles.typeChip, buyMilkType === 'buffalo' && styles.typeChipActive]}
                    onPress={() => setBuyMilkType('buffalo')}
                  >
                    <Text style={[styles.typeChipText, buyMilkType === 'buffalo' && { color: COLORS.white }]}>
                      {t(lang, 'buffaloMilk')} (₹{subscribingVendor.buffaloRate}/L)
                    </Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={[styles.typeChip, buyMilkType === 'cow' && styles.typeChipActive]}
                    onPress={() => setBuyMilkType('cow')}
                  >
                    <Text style={[styles.typeChipText, buyMilkType === 'cow' && { color: COLORS.white }]}>
                      {t(lang, 'cowMilk')} (₹{subscribingVendor.cowRate}/L)
                    </Text>
                  </TouchableOpacity>
                </View>

                <Text style={styles.label}>{t(lang, 'dailyLitresLabel')}</Text>
                <TextInput
                  style={styles.input}
                  value={buyLitres}
                  onChangeText={(val) => {
                    setBuyLitres(val);
                    syncBuyErr('litres', validateDailyLitres(val).valid, 'errLitres');
                  }}
                  keyboardType="decimal-pad"
                  placeholder="1"
                />
                {buyErrors.litres ? <Text style={styles.err}>{t(lang, buyErrors.litres)}</Text> : null}

                <LocationPicker
                  lang={lang}
                  street={buyStreet}
                  landmark={buyLandmark}
                  lat={buyLat}
                  lng={buyLng}
                  streetError={buyErrors.street ? t(lang, buyErrors.street) : ''}
                  landmarkError={buyErrors.landmark ? t(lang, buyErrors.landmark) : ''}
                  onChange={(next) => {
                    setBuyStreet(next.street);
                    setBuyLandmark(next.landmark);
                    setBuyLat(next.lat);
                    setBuyLng(next.lng);
                    syncBuyErr('street', validateRequiredText(next.street, 2), 'errStreet');
                    syncBuyErr('landmark', validateRequiredText(next.landmark, 2), 'errStreet');
                  }}
                />

                <View style={styles.estBox}>
                  <Text style={styles.estText}>
                    {t(lang, 'estMonthly')}: ₹{est30Days} ({estLitres}L × ₹{selectedRate} × 30)
                  </Text>
                </View>

                <TouchableOpacity style={styles.confirmSubBtn} onPress={handleConfirmSubscribe}>
                  <Text style={styles.confirmSubText}>{t(lang, 'confirmSubscribeBtn')}</Text>
                </TouchableOpacity>
              </View>
            </ScrollView>
          ) : null}
        </SafeAreaView>
      </Modal>
    </View>
  );
};

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: COLORS.cream },
  body: { padding: 16, paddingBottom: 36, gap: 12 },
  pinBar: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  pinInput: {
    flex: 1,
    backgroundColor: COLORS.white,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: RADII.pill,
    paddingHorizontal: 14,
    paddingVertical: 10,
    fontSize: 14,
    color: COLORS.slate,
  },
  pinChip: {
    backgroundColor: COLORS.white,
    borderWidth: 1,
    borderColor: COLORS.green,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: RADII.pill,
  },
  pinChipActive: { backgroundColor: COLORS.green },
  pinChipText: { fontSize: 12.5, fontWeight: '800', color: COLORS.greenDark },
  infoNote: { color: COLORS.red, fontSize: 13, fontWeight: '600' },
  noticeCard: {
    backgroundColor: COLORS.amberLight,
    borderRadius: RADII.md,
    padding: 14,
    borderWidth: 1,
    borderColor: COLORS.amber,
  },
  noticeText: { color: COLORS.amberDark, fontSize: 13, fontWeight: '700', lineHeight: 19 },
  vendorCard: {
    backgroundColor: COLORS.white,
    borderRadius: RADII.md,
    padding: 15,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  vendorTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', gap: 8 },
  vendorName: { fontSize: 16.5, fontWeight: '800', color: COLORS.slate },
  vendorAreas: { fontSize: 12.5, color: COLORS.muted, marginTop: 2 },
  verifiedBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: COLORS.greenLight,
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: RADII.pill,
  },
  verifiedText: { fontSize: 11.5, fontWeight: '800', color: COLORS.greenDark },
  vendorMeta: { fontSize: 13, fontWeight: '600', color: COLORS.slate, marginTop: 8 },
  fssaiText: { fontSize: 11.5, color: COLORS.muted, marginTop: 3 },
  subBtn: {
    marginTop: 10,
    backgroundColor: COLORS.green,
    paddingVertical: 11,
    borderRadius: RADII.pill,
    alignItems: 'center',
  },
  subBtnActive: { backgroundColor: COLORS.greenLight },
  subBtnText: { color: COLORS.white, fontSize: 14, fontWeight: '800' },
  billCard: {
    backgroundColor: COLORS.white,
    borderRadius: RADII.md,
    padding: 16,
    borderWidth: 1.5,
    borderColor: COLORS.amber,
    alignItems: 'center',
  },
  billTitle: { fontSize: 14, fontWeight: '700', color: COLORS.muted },
  billBig: { fontSize: 32, fontWeight: '800', color: COLORS.slate, marginTop: 2 },
  billSub: { fontSize: 12.5, color: COLORS.muted, marginTop: 4, textAlign: 'center' },
  statusLabel: { fontSize: 13, fontWeight: '800', color: COLORS.greenDark, marginTop: 6 },
  upiBtn: {
    width: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: COLORS.greenDark,
    paddingVertical: 13,
    borderRadius: RADII.pill,
    marginTop: 12,
  },
  upiBtnText: { color: COLORS.white, fontSize: 14.5, fontWeight: '800' },
  billActions: { width: '100%', flexDirection: 'row', gap: 8, marginTop: 8 },
  confirmPayBtn: {
    flex: 1,
    backgroundColor: COLORS.amber,
    paddingVertical: 10,
    borderRadius: RADII.pill,
    alignItems: 'center',
  },
  vendorConfirmBtn: {
    flex: 1,
    backgroundColor: COLORS.green,
    paddingVertical: 10,
    borderRadius: RADII.pill,
    alignItems: 'center',
  },
  confirmPayText: { color: COLORS.white, fontSize: 12.5, fontWeight: '800' },
  waBtn: {
    width: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: COLORS.whatsapp,
    paddingVertical: 12,
    borderRadius: RADII.pill,
    marginTop: 8,
  },
  modalSafe: { flex: 1, backgroundColor: COLORS.cream },
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: 16,
    backgroundColor: COLORS.white,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.border,
  },
  modalTitle: { fontSize: 17, fontWeight: '800', color: COLORS.slate },
  label: { fontSize: 12, fontWeight: '700', color: COLORS.slate, marginTop: 10, marginBottom: 4 },
  input: {
    backgroundColor: COLORS.cream,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: RADII.sm,
    paddingHorizontal: 12,
    paddingVertical: 9,
    fontSize: 14,
    color: COLORS.slate,
  },
  err: { fontSize: 11.5, color: COLORS.red, fontWeight: '600', marginTop: 3 },
  twoCol: { flexDirection: 'row', gap: 10 },
  typeChip: {
    flex: 1,
    borderWidth: 1,
    borderColor: COLORS.green,
    borderRadius: RADII.pill,
    paddingVertical: 9,
    alignItems: 'center',
  },
  typeChipActive: { backgroundColor: COLORS.green },
  typeChipText: { fontSize: 12, fontWeight: '700', color: COLORS.greenDark },
  gpsSmallBtn: {
    marginTop: 12,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: COLORS.greenLight,
    paddingVertical: 10,
    borderRadius: RADII.pill,
  },
  gpsSmallText: { fontSize: 12.5, fontWeight: '700', color: COLORS.greenDark },
  estBox: {
    marginTop: 12,
    backgroundColor: COLORS.amberLight,
    padding: 10,
    borderRadius: RADII.sm,
  },
  estText: { fontSize: 13, fontWeight: '800', color: COLORS.amberDark, textAlign: 'center' },
  confirmSubBtn: {
    marginTop: 14,
    backgroundColor: COLORS.green,
    paddingVertical: 14,
    borderRadius: RADII.pill,
    alignItems: 'center',
  },
  confirmSubText: { color: COLORS.white, fontSize: 15, fontWeight: '800' },
  priorDueBox: {
    width: '100%',
    marginTop: 10,
    backgroundColor: COLORS.amberLight,
    borderRadius: RADII.sm,
    padding: 10,
    borderWidth: 1,
    borderColor: COLORS.amber,
    gap: 6,
  },
  priorDueTitle: { fontSize: 12, fontWeight: '800', color: COLORS.amberDark },
  priorDueRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  priorDueText: { flex: 1, fontSize: 12.5, fontWeight: '700', color: COLORS.slate },
  priorPayChip: {
    backgroundColor: COLORS.amber,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: RADII.pill,
  },
  priorPayChipText: { color: COLORS.white, fontSize: 11.5, fontWeight: '800' },
  cancelSubBtn: {
    width: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    marginTop: 10,
    paddingVertical: 10,
    borderRadius: RADII.pill,
    borderWidth: 1,
    borderColor: COLORS.red,
    backgroundColor: COLORS.white,
  },
  cancelSubText: { color: COLORS.red, fontSize: 13.5, fontWeight: '800' },
});

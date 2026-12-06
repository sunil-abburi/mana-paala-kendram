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
  };

  const handleConfirmSubscribe = () => {
    if (!subscribingVendor) return;
    const errs: Record<string, string> = {};
    const litCheck = validateDailyLitres(buyLitres);
    if (!litCheck.valid) errs.litres = t(lang, 'errLitres');
    if (!validateRequiredText(buyStreet, 2)) errs.street = t(lang, 'errStreet');
    if (!validateRequiredText(buyLandmark, 2)) errs.landmark = t(lang, 'errStreet');
    setBuyErrors(errs);
    if (Object.keys(errs).length > 0) return;

    subscribeToVendor({
      vendorId: subscribingVendor.id,
      milkType: buyMilkType,
      dailyLitres: litCheck.value,
      street: buyStreet,
      landmark: buyLandmark,
      doorstepLat: buyLat,
      doorstepLng: buyLng,
    });
    setSubscribingVendor(null);
    Alert.alert(t(lang, 'appName'), t(lang, 'subscribedBadge'));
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
              {monthPayment?.status === 'paid'
                ? t(lang, 'statusPaid')
                : monthPayment?.status === 'confirming'
                  ? t(lang, 'statusConfirming')
                  : `${t(lang, 'statusPending')}: ₹${bill.balanceDue}`}
            </Text>

            <TouchableOpacity style={styles.upiBtn} onPress={handlePayUpi}>
              <Ionicons name="flash" size={18} color={COLORS.white} />
              <Text style={styles.upiBtnText}>{t(lang, 'payUpiBtn')}</Text>
            </TouchableOpacity>

            <View style={styles.billActions}>
              {monthPayment?.status !== 'paid' && bill.grossAmount > 0 ? (
                <TouchableOpacity
                  style={[styles.confirmPayBtn, monthPayment?.status === 'confirming' && { opacity: 0.65 }]}
                  disabled={monthPayment?.status === 'confirming'}
                  onPress={() => recordCustomerUpiPaid(sub.id, monthPrefix, bill.balanceDue || bill.grossAmount)}
                >
                  <Text style={styles.confirmPayText}>
                    {monthPayment?.status === 'confirming' ? t(lang, 'statusConfirming') : t(lang, 'markPaidBtn')}
                  </Text>
                </TouchableOpacity>
              ) : null}

              {session?.role === 'vendor' && monthPayment?.status !== 'paid' && bill.grossAmount > 0 ? (
                <TouchableOpacity
                  style={styles.vendorConfirmBtn}
                  onPress={() =>
                    confirmVendorPayment(sub.id, monthPrefix, bill.balanceDue || bill.grossAmount, 'upi')
                  }
                >
                  <Text style={styles.confirmPayText}>{t(lang, 'confirmReceivedBtn')}</Text>
                </TouchableOpacity>
              ) : null}
            </View>

            <TouchableOpacity style={styles.waBtn} onPress={handleWhatsAppShare}>
              <Ionicons name="logo-whatsapp" size={18} color={COLORS.white} />
              <Text style={styles.upiBtnText}>{t(lang, 'whatsappBill')}</Text>
            </TouchableOpacity>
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
                  onChangeText={setBuyLitres}
                  keyboardType="decimal-pad"
                  placeholder="1"
                />
                {buyErrors.litres ? <Text style={styles.err}>{buyErrors.litres}</Text> : null}

                <LocationPicker
                  lang={lang}
                  street={buyStreet}
                  landmark={buyLandmark}
                  lat={buyLat}
                  lng={buyLng}
                  streetError={buyErrors.street}
                  landmarkError={buyErrors.landmark}
                  onChange={(next) => {
                    setBuyStreet(next.street);
                    setBuyLandmark(next.landmark);
                    setBuyLat(next.lat);
                    setBuyLng(next.lng);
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
});

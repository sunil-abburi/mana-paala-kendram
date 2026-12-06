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
import { MilkType } from '../types';
import {
  buildMapsDirectionsUrl,
  buildWhatsAppBillUrl,
  canEditDeliveryLog,
  computeMonthlyBill,
  computeMorningDemand,
  computeSubscriptionDuesSummary,
  getPlannedLitresForDate,
  resolveVendorDeliveryLitres,
  toDateStr,
} from '../utils/rules';
import {
  parseAndValidatePincodes,
  validateDailyLitres,
  validateIndianPhone,
  validateMilkRate,
  validateOptionalFssai,
  validatePincode,
  validateRequiredText,
  validateUpiId,
} from '../utils/validation';

interface VendorRouteScreenProps {
  onOpenSettings: () => void;
}

export const VendorRouteScreen: React.FC<VendorRouteScreenProps> = ({ onOpenSettings }) => {
  const {
    lang,
    session,
    subscriptions,
    overrides,
    logs,
    payments,
    simulateOffline,
    toggleSimulateOffline,
    syncPendingRecords,
    getMyVendorProfile,
    saveVendorProfile,
    addCustomerToRoute,
    deactivateSubscription,
    markDelivery,
    confirmVendorPayment,
    refreshCloudData,
  } = useApp();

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

  const myVendor = getMyVendorProfile();

  // Onboarding setup fields when vendor is brand new
  const [dairyName, setDairyName] = useState('');
  const [dairyNameTe, setDairyNameTe] = useState('');
  const [pincodesRaw, setPincodesRaw] = useState(session?.pincode ?? '');
  const [areas, setAreas] = useState('');
  const [buffaloRate, setBuffaloRate] = useState('');
  const [cowRate, setCowRate] = useState('');
  const [upiId, setUpiId] = useState('');
  const [fssaiNo, setFssaiNo] = useState('');
  const [morningWindow, setMorningWindow] = useState('5:30 AM – 7:30 AM');
  const [setupErrors, setSetupErrors] = useState<Record<string, string>>({});
  const [setupAttempted, setSetupAttempted] = useState(false);

  // Add Customer modal state
  const [showAddCustomer, setShowAddCustomer] = useState(false);
  const [custName, setCustName] = useState('');
  const [custPhone, setCustPhone] = useState('');
  const [custMilkType, setCustMilkType] = useState<MilkType>('buffalo');
  const [custLitres, setCustLitres] = useState('1');
  const [custPin, setCustPin] = useState(session?.pincode ?? '');
  const [custStreet, setCustStreet] = useState('');
  const [custLandmark, setCustLandmark] = useState('');
  const [custLat, setCustLat] = useState(16.235);
  const [custLng, setCustLng] = useState(80.049);
  const [custErrors, setCustErrors] = useState<Record<string, string>>({});
  const [custAttempted, setCustAttempted] = useState(false);

  const syncErr = (
    setter: React.Dispatch<React.SetStateAction<Record<string, string>>>,
    attempted: boolean,
    field: string,
    isValid: boolean,
    errKey: string
  ) => {
    setter((prev) => {
      if (!attempted && !prev[field]) return prev;
      const next = { ...prev };
      if (isValid) delete next[field];
      else next[field] = errKey;
      return next;
    });
  };

  const handleSaveDairySetup = () => {
    setSetupAttempted(true);
    const errs: Record<string, string> = {};
    if (!validateRequiredText(dairyName, 2)) errs.dairyName = 'errDairyName';
    const pinRes = parseAndValidatePincodes(pincodesRaw);
    if (!pinRes.valid) errs.pincodes = 'errPincodes';
    if (!validateRequiredText(areas, 3)) errs.areas = 'errStreet';
    const bRate = validateMilkRate(buffaloRate);
    if (!bRate.valid) errs.buffaloRate = 'errRate';
    const cRate = validateMilkRate(cowRate);
    if (!cRate.valid) errs.cowRate = 'errRate';
    if (!validateUpiId(upiId)) errs.upiId = 'errUpi';
    if (!validateOptionalFssai(fssaiNo)) errs.fssaiNo = 'errFssai';

    setSetupErrors(errs);
    if (Object.keys(errs).length > 0) return;

    saveVendorProfile({
      dairyName,
      dairyNameTe,
      upiId,
      fssaiNo,
      pincodes: pinRes.pincodes,
      areas,
      areasTe: areas,
      buffaloRate: bRate.value,
      cowRate: cRate.value,
      morningWindow,
    });
  };

  const handleAddCustomer = () => {
    setCustAttempted(true);
    const errs: Record<string, string> = {};
    if (!validateRequiredText(custName, 2)) errs.name = 'errName';
    if (!validateIndianPhone(custPhone)) errs.phone = 'errPhone';
    const litCheck = validateDailyLitres(custLitres);
    if (!litCheck.valid) errs.litres = 'errLitres';
    if (!validatePincode(custPin)) errs.pin = 'errPin';
    if (!validateRequiredText(custStreet, 2)) errs.street = 'errStreet';
    if (!validateRequiredText(custLandmark, 2)) errs.landmark = 'errStreet';

    setCustErrors(errs);
    if (Object.keys(errs).length > 0) return;

    const res = addCustomerToRoute({
      customerName: custName,
      customerPhone: custPhone,
      milkType: custMilkType,
      dailyLitres: litCheck.value,
      pincode: custPin,
      street: custStreet,
      landmark: custLandmark,
      doorstepLat: custLat,
      doorstepLng: custLng,
    });
    if (!res.ok) {
      setCustErrors({ phone: res.error ?? 'Could not add customer.' });
      return;
    }
    setCustName('');
    setCustPhone('');
    setCustLitres('1');
    setCustStreet('');
    setCustLandmark('');
    setCustErrors({});
    setCustAttempted(false);
    setShowAddCustomer(false);
  };

  if (!myVendor) {
    return (
      <View style={styles.screen}>
        <TopBar
          title={session?.name ?? t(lang, 'iamVendor')}
          subtitle={t(lang, 'setupDairyTitle')}
          pincode={session?.pincode}
          onOpenSettings={onOpenSettings}
        />
        <ScrollView contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled">
          <View style={styles.setupCard}>
            <Text style={styles.setupTitle}>{t(lang, 'setupDairyTitle')}</Text>
            <Text style={styles.setupSub}>{t(lang, 'setupDairyBody')}</Text>

            <Text style={styles.label}>{t(lang, 'dairyNameLabel')}</Text>
            <TextInput
              style={styles.input}
              value={dairyName}
              onChangeText={(val) => {
                setDairyName(val);
                syncErr(setSetupErrors, setupAttempted, 'dairyName', validateRequiredText(val, 2), 'errDairyName');
              }}
              placeholder="e.g. Sri Lakshmi Dairy"
            />
            {setupErrors.dairyName ? <Text style={styles.err}>{t(lang, setupErrors.dairyName)}</Text> : null}

            <Text style={styles.label}>{t(lang, 'dairyNameTeLabel')}</Text>
            <TextInput style={styles.input} value={dairyNameTe} onChangeText={setDairyNameTe} placeholder="ఉదా: శ్రీ లక్ష్మి డెయిరీ" />

            <Text style={styles.label}>{t(lang, 'servicePinsLabel')}</Text>
            <TextInput
              style={styles.input}
              value={pincodesRaw}
              onChangeText={(val) => {
                setPincodesRaw(val);
                syncErr(setSetupErrors, setupAttempted, 'pincodes', parseAndValidatePincodes(val).valid, 'errPincodes');
              }}
              placeholder="522408, 522601"
            />
            {setupErrors.pincodes ? <Text style={styles.err}>{t(lang, setupErrors.pincodes)}</Text> : null}

            <Text style={styles.label}>{t(lang, 'areasLabel')}</Text>
            <TextInput
              style={styles.input}
              value={areas}
              onChangeText={(val) => {
                setAreas(val);
                syncErr(setSetupErrors, setupAttempted, 'areas', validateRequiredText(val, 3), 'errStreet');
              }}
              placeholder="Muppalla Main Rd, Narasaraopet"
            />
            {setupErrors.areas ? <Text style={styles.err}>{t(lang, setupErrors.areas)}</Text> : null}

            <View style={styles.twoCol}>
              <View style={{ flex: 1 }}>
                <Text style={styles.label}>{t(lang, 'buffaloRateLabel')}</Text>
                <TextInput
                  style={styles.input}
                  value={buffaloRate}
                  onChangeText={(val) => {
                    setBuffaloRate(val);
                    syncErr(setSetupErrors, setupAttempted, 'buffaloRate', validateMilkRate(val).valid, 'errRate');
                  }}
                  keyboardType="numeric"
                  placeholder="70"
                />
                {setupErrors.buffaloRate ? <Text style={styles.err}>{t(lang, setupErrors.buffaloRate)}</Text> : null}
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.label}>{t(lang, 'cowRateLabel')}</Text>
                <TextInput
                  style={styles.input}
                  value={cowRate}
                  onChangeText={(val) => {
                    setCowRate(val);
                    syncErr(setSetupErrors, setupAttempted, 'cowRate', validateMilkRate(val).valid, 'errRate');
                  }}
                  keyboardType="numeric"
                  placeholder="60"
                />
                {setupErrors.cowRate ? <Text style={styles.err}>{t(lang, setupErrors.cowRate)}</Text> : null}
              </View>
            </View>

            <Text style={styles.label}>{t(lang, 'upiIdLabel')}</Text>
            <TextInput
              style={styles.input}
              value={upiId}
              onChangeText={(val) => {
                setUpiId(val);
                syncErr(setSetupErrors, setupAttempted, 'upiId', validateUpiId(val), 'errUpi');
              }}
              autoCapitalize="none"
              placeholder="yourname@bank"
            />
            {setupErrors.upiId ? <Text style={styles.err}>{t(lang, setupErrors.upiId)}</Text> : null}

            <Text style={styles.label}>{t(lang, 'fssaiLabel')}</Text>
            <TextInput
              style={styles.input}
              value={fssaiNo}
              onChangeText={(val) => {
                setFssaiNo(val);
                syncErr(setSetupErrors, setupAttempted, 'fssaiNo', validateOptionalFssai(val), 'errFssai');
              }}
              keyboardType="number-pad"
              maxLength={14}
              placeholder="14-digit FSSAI (optional)"
            />
            {setupErrors.fssaiNo ? <Text style={styles.err}>{t(lang, setupErrors.fssaiNo)}</Text> : null}

            <Text style={styles.label}>{t(lang, 'morningWindowLabel')}</Text>
            <TextInput style={styles.input} value={morningWindow} onChangeText={setMorningWindow} />

            <TouchableOpacity style={styles.primaryBtn} onPress={handleSaveDairySetup}>
              <Text style={styles.primaryBtnText}>{t(lang, 'saveDairyBtn')}</Text>
            </TouchableOpacity>
          </View>
        </ScrollView>
      </View>
    );
  }

  const todayStr = toDateStr(new Date());
  const monthPrefix = todayStr.slice(0, 7);
  const routeSubs = subscriptions
    .filter((s) => s.active && s.vendorId === myVendor.id)
    .sort((a, b) => a.routeOrder - b.routeOrder);
  const demand = computeMorningDemand(routeSubs, overrides, todayStr);
  const pendingCount =
    logs.filter((l) => !l.synced).length +
    overrides.filter((o) => o.synced === false).length +
    payments.filter((p) => p.synced === false).length;

  const handleMark = (subId: string, status: 'delivered' | 'skipped', litres: number) => {
    const res = markDelivery(subId, todayStr, status, litres);
    if (!res.ok && res.locked) {
      Alert.alert(t(lang, 'appName'), t(lang, 'editLocked'));
    }
  };

  const handleOpenMap = (lat: number, lng: number, label: string) => {
    Linking.openURL(buildMapsDirectionsUrl(lat, lng, label)).catch(() => {});
  };

  const handleShareWhatsApp = (subId: string, name: string, phone: string) => {
    const sub = routeSubs.find((s) => s.id === subId);
    if (!sub) return;
    const bill = computeMonthlyBill(sub, logs, payments, monthPrefix);
    const msg =
      lang === 'te'
        ? `నమస్కారం ${name}, ${monthPrefix} నెల పాల బిల్లు: మొత్తం ${bill.totalLitres} లీ. (${bill.deliveredDays} రోజులు) = ₹${bill.grossAmount}. UPI: ${myVendor.upiId}. - ${myVendor.dairyNameTe}`
        : `Hello ${name}, your ${monthPrefix} milk bill: ${bill.totalLitres}L (${bill.deliveredDays} days) = Rs ${bill.grossAmount}. UPI: ${myVendor.upiId}. - ${myVendor.dairyName}`;
    Linking.openURL(buildWhatsAppBillUrl(phone, msg)).catch(() => {});
  };

  const handleRemoveCustomer = (subId: string, name: string) => {
    Alert.alert(
      lang === 'te' ? 'రూట్ నుండి తొలగించాలా?' : 'Remove Customer from Route?',
      lang === 'te'
        ? `${name} ను ఉదయం రూట్ నుండి తీసివేస్తారు. పాత బిల్లులు మరియు డెలివరీ లెక్కలు సురక్షితంగా ఉంటాయి.`
        : `Remove ${name} from your 5 AM route? Past bills and delivery history remain preserved.`,
      [
        { text: t(lang, 'cancelBtn'), style: 'cancel' },
        {
          text: t(lang, 'removeCustomerBtn'),
          style: 'destructive',
          onPress: () => {
            deactivateSubscription(subId);
          },
        },
      ]
    );
  };

  return (
    <View style={styles.screen}>
      <TopBar
        title={lang === 'te' ? myVendor.dairyNameTe : myVendor.dairyName}
        subtitle={`Buffalo ₹${myVendor.buffaloRate}/L • Cow ₹${myVendor.cowRate}/L • UPI: ${myVendor.upiId}`}
        pincode={myVendor.pincodes[0]}
        onOpenSettings={onOpenSettings}
      />

      <ScrollView
        contentContainerStyle={styles.body}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={handleRefresh} colors={[COLORS.green]} />}
      >
        <View style={styles.offlineBar}>
          <TouchableOpacity
            style={[styles.offlineChip, simulateOffline ? styles.offlineOn : styles.offlineReady]}
            onPress={toggleSimulateOffline}
          >
            <Ionicons
              name={simulateOffline ? 'cloud-offline' : 'cloud-done'}
              size={15}
              color={COLORS.white}
            />
            <Text style={styles.offlineChipText}>
              {simulateOffline ? t(lang, 'offlineSimOn') : t(lang, 'offlineReady')}
            </Text>
          </TouchableOpacity>

          <TouchableOpacity style={styles.addCustBtn} onPress={() => setShowAddCustomer(true)}>
            <Text style={styles.addCustBtnText}>{t(lang, 'addCustomerBtn')}</Text>
          </TouchableOpacity>
        </View>

        {pendingCount > 0 ? (
          <TouchableOpacity style={styles.syncBtn} onPress={syncPendingRecords}>
            <Text style={styles.syncBtnText}>
              {t(lang, 'pendingSync')}: {pendingCount} • {t(lang, 'syncNow')}
            </Text>
          </TouchableOpacity>
        ) : null}

        <View style={styles.demandCard}>
          <Text style={styles.demandLabel}>{t(lang, 'todayNeeded')}</Text>
          <Text style={styles.demandValues}>
            {demand.buffaloLitres}L {t(lang, 'buffaloMilk')}  |  {demand.cowLitres}L {t(lang, 'cowMilk')}
          </Text>
          <Text style={styles.demandMeta}>
            {t(lang, 'paused')}: {demand.pausedCount}  •  {t(lang, 'extra')}: +{demand.extraLitres}L
          </Text>
        </View>

        {routeSubs.length === 0 ? (
          <View style={styles.emptyCard}>
            <Text style={styles.emptyTitle}>{t(lang, 'freshVendorRouteTitle')}</Text>
            <Text style={styles.emptyBody}>{t(lang, 'freshVendorRouteBody')}</Text>
          </View>
        ) : (
          routeSubs.map((sub) => {
            const plan = getPlannedLitresForDate(sub, overrides, todayStr);
            const todayLog = logs.find((l) => l.subscriptionId === sub.id && l.date === todayStr);
            const locked = todayLog ? !canEditDeliveryLog(todayLog.markedAt) : false;
            const isPausedToday = plan.overrideType === 'pause' && plan.litres === 0;
            const custBill = computeMonthlyBill(sub, logs, payments, monthPrefix);
            const custDues = computeSubscriptionDuesSummary(sub, logs, payments);
            const custPay = payments.find((p) => p.subscriptionId === sub.id && p.month === monthPrefix);
            const priorUnpaid = custDues.unpaidMonths.filter((m) => m.month !== monthPrefix);

            return (
              <View key={sub.id} style={styles.houseCard}>
                <View style={styles.houseTop}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.houseName}>
                      #{sub.routeOrder} {sub.customerName} — {plan.litres}L{' '}
                      {sub.milkType === 'buffalo' ? t(lang, 'buffaloMilk') : t(lang, 'cowMilk')}
                    </Text>
                    <Text style={styles.houseAddress}>
                      {sub.street} ({sub.pincode}) • ₹{sub.ratePerLitre}/L
                    </Text>
                    <Text style={styles.houseLandmark}>{sub.landmark}</Text>
                  </View>

                  {todayLog ? (
                    <View
                      style={[
                        styles.statusPill,
                        { backgroundColor: todayLog.status === 'delivered' ? COLORS.greenLight : COLORS.redLight },
                      ]}
                    >
                      <Text
                        style={{
                          fontSize: 11.5,
                          fontWeight: '800',
                          color: todayLog.status === 'delivered' ? COLORS.greenDark : COLORS.red,
                        }}
                      >
                        {todayLog.status === 'delivered' ? `${todayLog.deliveredLitres}L ✓` : t(lang, 'skipped')}
                        {!todayLog.synced ? ' (Offline)' : ''}
                      </Text>
                    </View>
                  ) : null}
                </View>

                {todayLog?.editedAt ? (
                  <Text style={styles.auditText}>
                    {t(lang, 'editedTag')}: {new Date(todayLog.editedAt).toLocaleTimeString()}
                  </Text>
                ) : null}

                <View style={styles.btnRow}>
                  <TouchableOpacity
                    style={[styles.deliveredBtn, (locked || isPausedToday) && { opacity: 0.45 }]}
                    disabled={locked || isPausedToday}
                    onPress={() =>
                      handleMark(
                        sub.id,
                        'delivered',
                        resolveVendorDeliveryLitres(sub, overrides, todayStr, 'delivered', todayLog)
                      )
                    }
                  >
                    <Text style={styles.deliveredText}>
                      {isPausedToday ? (lang === 'te' ? 'ఆపారు (0L)' : 'Paused (0L)') : t(lang, 'markDelivered')}
                    </Text>
                  </TouchableOpacity>

                  <TouchableOpacity
                    style={[styles.amberBtn, locked && { opacity: 0.45 }]}
                    disabled={locked}
                    onPress={() => handleMark(sub.id, 'skipped', 0)}
                  >
                    <Text style={styles.amberBtnText}>{t(lang, 'skipped')}</Text>
                  </TouchableOpacity>

                  <TouchableOpacity
                    style={[styles.amberBtn, (locked || isPausedToday) && { opacity: 0.45 }]}
                    disabled={locked || isPausedToday}
                    onPress={() =>
                      handleMark(
                        sub.id,
                        'delivered',
                        resolveVendorDeliveryLitres(sub, overrides, todayStr, 'add_half_litre', todayLog)
                      )
                    }
                  >
                    <Text style={styles.amberBtnText}>+0.5L</Text>
                  </TouchableOpacity>
                </View>

                <View style={styles.secondaryRow}>
                  <TouchableOpacity
                    style={styles.outlineBtn}
                    onPress={() => handleOpenMap(sub.doorstepLat, sub.doorstepLng, sub.customerName)}
                  >
                    <Ionicons name="map" size={16} color={COLORS.greenDark} />
                    <Text style={styles.outlineBtnText}>{t(lang, 'openMap')}</Text>
                  </TouchableOpacity>

                  <TouchableOpacity
                    style={styles.waBtn}
                    onPress={() => handleShareWhatsApp(sub.id, sub.customerName, sub.customerPhone)}
                  >
                    <Ionicons name="logo-whatsapp" size={16} color={COLORS.white} />
                    <Text style={styles.waBtnText}>{t(lang, 'whatsappBill')}</Text>
                  </TouchableOpacity>

                  <TouchableOpacity
                    style={styles.removeBtn}
                    onPress={() => handleRemoveCustomer(sub.id, sub.customerName)}
                  >
                    <Ionicons name="trash-outline" size={16} color={COLORS.red} />
                  </TouchableOpacity>
                </View>

                {custBill.grossAmount > 0 ? (
                  <View style={styles.billMiniRow}>
                    <Text style={styles.billMiniText}>
                      {monthPrefix}: ₹{custBill.grossAmount} (
                      {custBill.balanceDue <= 0
                        ? t(lang, 'statusPaid')
                        : custPay?.status === 'confirming'
                          ? t(lang, 'statusConfirming')
                          : `${t(lang, 'statusPending')}: ₹${custBill.balanceDue}`}
                      )
                    </Text>
                    {custBill.balanceDue > 0 ? (
                      <TouchableOpacity
                        style={styles.confirmCashBtn}
                        onPress={() =>
                          confirmVendorPayment(
                            sub.id,
                            monthPrefix,
                            custBill.balanceDue,
                            custPay?.mode ?? 'cash'
                          )
                        }
                      >
                        <Text style={styles.confirmCashText}>{t(lang, 'confirmReceivedBtn')}</Text>
                      </TouchableOpacity>
                    ) : null}
                  </View>
                ) : null}

                {priorUnpaid.map((pm) => (
                  <View key={pm.month} style={styles.billMiniRow}>
                    <Text style={[styles.billMiniText, { color: COLORS.amberDark }]}>
                      {pm.month}: {t(lang, 'statusPending')} ₹{pm.balanceDue}
                      {pm.paymentStatus === 'confirming' ? ` (${t(lang, 'statusConfirming')})` : ''}
                    </Text>
                    {pm.balanceDue > 0 ? (
                      <TouchableOpacity
                        style={styles.confirmCashBtn}
                        onPress={() => confirmVendorPayment(sub.id, pm.month, pm.balanceDue, 'cash')}
                      >
                        <Text style={styles.confirmCashText}>{t(lang, 'confirmReceivedBtn')}</Text>
                      </TouchableOpacity>
                    ) : null}
                  </View>
                ))}
              </View>
            );
          })
        )}
      </ScrollView>

      <Modal visible={showAddCustomer} animationType="slide" onRequestClose={() => setShowAddCustomer(false)}>
        <SafeAreaView style={styles.modalSafe} edges={['top', 'bottom']}>
          <View style={styles.modalHeader}>
            <Text style={styles.modalTitle}>{t(lang, 'addCustomerBtn')}</Text>
            <TouchableOpacity onPress={() => setShowAddCustomer(false)}>
              <Ionicons name="close" size={24} color={COLORS.slate} />
            </TouchableOpacity>
          </View>
          <ScrollView contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled">
            <View style={styles.setupCard}>
              <Text style={styles.label}>{t(lang, 'customerNameLabel')}</Text>
              <TextInput
                style={styles.input}
                value={custName}
                onChangeText={(val) => {
                  setCustName(val);
                  syncErr(setCustErrors, custAttempted, 'name', validateRequiredText(val, 2), 'errName');
                }}
                placeholder="Customer name"
              />
              {custErrors.name ? <Text style={styles.err}>{t(lang, custErrors.name)}</Text> : null}

              <Text style={styles.label}>{t(lang, 'phoneLabel')}</Text>
              <TextInput
                style={styles.input}
                value={custPhone}
                onChangeText={(val) => {
                  setCustPhone(val);
                  syncErr(setCustErrors, custAttempted, 'phone', validateIndianPhone(val), 'errPhone');
                }}
                keyboardType="phone-pad"
                maxLength={10}
                placeholder="10-digit mobile"
              />
              {custErrors.phone ? <Text style={styles.err}>{t(lang, custErrors.phone)}</Text> : null}

              <Text style={styles.label}>{t(lang, 'milkTypeLabel')}</Text>
              <View style={styles.twoCol}>
                <TouchableOpacity
                  style={[styles.typeChip, custMilkType === 'buffalo' && styles.typeChipActive]}
                  onPress={() => setCustMilkType('buffalo')}
                >
                  <Text style={[styles.typeChipText, custMilkType === 'buffalo' && { color: COLORS.white }]}>
                    {t(lang, 'buffaloMilk')} (₹{myVendor.buffaloRate}/L)
                  </Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={[styles.typeChip, custMilkType === 'cow' && styles.typeChipActive]}
                  onPress={() => setCustMilkType('cow')}
                >
                  <Text style={[styles.typeChipText, custMilkType === 'cow' && { color: COLORS.white }]}>
                    {t(lang, 'cowMilk')} (₹{myVendor.cowRate}/L)
                  </Text>
                </TouchableOpacity>
              </View>

              <Text style={styles.label}>{t(lang, 'dailyLitresLabel')}</Text>
              <TextInput
                style={styles.input}
                value={custLitres}
                onChangeText={(val) => {
                  setCustLitres(val);
                  syncErr(setCustErrors, custAttempted, 'litres', validateDailyLitres(val).valid, 'errLitres');
                }}
                keyboardType="decimal-pad"
                placeholder="1"
              />
              {custErrors.litres ? <Text style={styles.err}>{t(lang, custErrors.litres)}</Text> : null}

              <LocationPicker
                lang={lang}
                street={custStreet}
                landmark={custLandmark}
                pincode={custPin}
                showPincode
                lat={custLat}
                lng={custLng}
                streetError={custErrors.street ? t(lang, custErrors.street) : ''}
                landmarkError={custErrors.landmark ? t(lang, custErrors.landmark) : ''}
                pincodeError={custErrors.pin ? t(lang, custErrors.pin) : ''}
                onChange={(next) => {
                  setCustStreet(next.street);
                  setCustLandmark(next.landmark);
                  if (next.pincode !== undefined) {
                    setCustPin(next.pincode);
                    syncErr(setCustErrors, custAttempted, 'pin', validatePincode(next.pincode), 'errPin');
                  }
                  setCustLat(next.lat);
                  setCustLng(next.lng);
                  syncErr(setCustErrors, custAttempted, 'street', validateRequiredText(next.street, 2), 'errStreet');
                  syncErr(setCustErrors, custAttempted, 'landmark', validateRequiredText(next.landmark, 2), 'errStreet');
                }}
              />

              <TouchableOpacity style={styles.primaryBtn} onPress={handleAddCustomer}>
                <Text style={styles.primaryBtnText}>{t(lang, 'saveCustomerBtn')}</Text>
              </TouchableOpacity>
            </View>
          </ScrollView>
        </SafeAreaView>
      </Modal>
    </View>
  );
};

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: COLORS.cream },
  body: { padding: 16, paddingBottom: 32, gap: 12 },
  setupCard: {
    backgroundColor: COLORS.white,
    borderRadius: RADII.md,
    padding: 16,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  setupTitle: { fontSize: 17, fontWeight: '800', color: COLORS.slate },
  setupSub: { fontSize: 12.5, color: COLORS.muted, marginTop: 4, marginBottom: 8, lineHeight: 18 },
  label: { fontSize: 12, fontWeight: '700', color: COLORS.slate, marginTop: 9, marginBottom: 4 },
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
  primaryBtn: {
    marginTop: 14,
    backgroundColor: COLORS.green,
    paddingVertical: 14,
    borderRadius: RADII.pill,
    alignItems: 'center',
  },
  primaryBtnText: { color: COLORS.white, fontSize: 15, fontWeight: '800' },
  offlineBar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  offlineChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: RADII.pill,
  },
  offlineReady: { backgroundColor: COLORS.green },
  offlineOn: { backgroundColor: COLORS.amberDark },
  offlineChipText: { color: COLORS.white, fontSize: 12, fontWeight: '700' },
  addCustBtn: {
    backgroundColor: COLORS.amber,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: RADII.pill,
  },
  addCustBtnText: { color: COLORS.white, fontSize: 13, fontWeight: '800' },
  syncBtn: {
    backgroundColor: COLORS.amber,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: RADII.pill,
    alignSelf: 'flex-start',
  },
  syncBtnText: { color: COLORS.white, fontSize: 12, fontWeight: '800' },
  demandCard: { backgroundColor: COLORS.green, borderRadius: RADII.md, padding: 16 },
  demandLabel: { color: COLORS.greenLight, fontSize: 12.5, fontWeight: '700' },
  demandValues: { color: COLORS.white, fontSize: 20, fontWeight: '800', marginTop: 4 },
  demandMeta: { color: COLORS.amberLight, fontSize: 12.5, fontWeight: '600', marginTop: 4 },
  emptyCard: {
    backgroundColor: COLORS.white,
    borderRadius: RADII.md,
    padding: 18,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  emptyTitle: { fontSize: 16, fontWeight: '800', color: COLORS.slate },
  emptyBody: { fontSize: 13, color: COLORS.muted, marginTop: 6, lineHeight: 19 },
  houseCard: {
    backgroundColor: COLORS.white,
    borderRadius: RADII.md,
    padding: 14,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  houseTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', gap: 8 },
  houseName: { fontSize: 15.5, fontWeight: '800', color: COLORS.slate },
  houseAddress: { fontSize: 12.5, color: COLORS.muted, marginTop: 2 },
  houseLandmark: { fontSize: 12.5, color: COLORS.greenDark, fontWeight: '600', marginTop: 2 },
  statusPill: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: RADII.pill },
  auditText: { fontSize: 11, color: COLORS.muted, marginTop: 4 },
  btnRow: { flexDirection: 'row', gap: 8, marginTop: 12 },
  deliveredBtn: {
    flex: 2,
    backgroundColor: COLORS.green,
    paddingVertical: 11,
    borderRadius: RADII.pill,
    alignItems: 'center',
  },
  deliveredText: { color: COLORS.white, fontSize: 14.5, fontWeight: '800' },
  amberBtn: {
    flex: 1,
    backgroundColor: COLORS.amber,
    paddingVertical: 11,
    borderRadius: RADII.pill,
    alignItems: 'center',
  },
  amberBtnText: { color: COLORS.white, fontSize: 13.5, fontWeight: '800' },
  secondaryRow: { flexDirection: 'row', gap: 8, marginTop: 10 },
  outlineBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    borderWidth: 1,
    borderColor: COLORS.green,
    borderRadius: RADII.pill,
    paddingVertical: 8,
  },
  outlineBtnText: { color: COLORS.greenDark, fontSize: 13, fontWeight: '700' },
  waBtn: {
    flex: 1.4,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: COLORS.whatsapp,
    borderRadius: RADII.pill,
    paddingVertical: 8,
  },
  waBtnText: { color: COLORS.white, fontSize: 13, fontWeight: '700' },
  removeBtn: {
    borderWidth: 1,
    borderColor: COLORS.red,
    borderRadius: RADII.pill,
    paddingHorizontal: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  billMiniRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    marginTop: 10,
    paddingTop: 8,
    borderTopWidth: 1,
    borderTopColor: '#F1F5F9',
  },
  billMiniText: { flex: 1, fontSize: 12, fontWeight: '700', color: COLORS.slate },
  confirmCashBtn: {
    backgroundColor: COLORS.greenLight,
    borderWidth: 1,
    borderColor: COLORS.green,
    borderRadius: RADII.pill,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  confirmCashText: { fontSize: 11.5, fontWeight: '800', color: COLORS.greenDark },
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
});

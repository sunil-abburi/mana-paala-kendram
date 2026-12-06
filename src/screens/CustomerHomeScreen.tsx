import React, { useEffect, useState } from 'react';
import {
  Alert,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { TopBar } from '../components/TopBar';
import { LocationPicker } from '../components/LocationPicker';
import { useApp } from '../context/AppContext';
import { t } from '../i18n/translations';
import { COLORS, RADII } from '../theme';
import {
  addDays,
  canModifyForDate,
  computeMonthlyBill,
  getCalendarDayDetails,
  toDateStr,
} from '../utils/rules';
import { validateRequiredText } from '../utils/validation';

interface CustomerHomeScreenProps {
  onOpenSettings: () => void;
  onGoVendors: () => void;
}

export const CustomerHomeScreen: React.FC<CustomerHomeScreenProps> = ({
  onOpenSettings,
  onGoVendors,
}) => {
  const {
    lang,
    session,
    vendors,
    overrides,
    logs,
    payments,
    getCustomerSubscription,
    requestDailyOverride,
    requestMultiDayPause,
    clearOverrideForDate,
    updateDoorstepLocation,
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

  const sub = getCustomerSubscription();
  const [streetInput, setStreetInput] = useState(sub?.street ?? '');
  const [landmarkInput, setLandmarkInput] = useState(sub?.landmark ?? '');
  const [latInput, setLatInput] = useState(sub?.doorstepLat ?? 16.235);
  const [lngInput, setLngInput] = useState(sub?.doorstepLng ?? 80.049);
  const [streetErr, setStreetErr] = useState('');
  const [landmarkErr, setLandmarkErr] = useState('');

  useEffect(() => {
    if (sub) {
      setStreetInput(sub.street);
      setLandmarkInput(sub.landmark);
      setLatInput(sub.doorstepLat);
      setLngInput(sub.doorstepLng);
    }
  }, [sub?.id]);

  const now = new Date();
  const todayStr = toDateStr(now);
  const tomorrowStr = toDateStr(addDays(now, 1));
  const [calendarMonth, setCalendarMonth] = useState<Date>(() => new Date(now.getFullYear(), now.getMonth(), 1));
  const [selectedDate, setSelectedDate] = useState<string>(todayStr);
  const monthPrefix = `${calendarMonth.getFullYear()}-${String(calendarMonth.getMonth() + 1).padStart(2, '0')}`;

  if (!sub) {
    return (
      <View style={styles.screen}>
        <TopBar
          title={`${t(lang, 'goodMorning')}, ${session?.name ?? ''}`}
          pincode={session?.pincode}
          onOpenSettings={onOpenSettings}
        />
        <ScrollView
          contentContainerStyle={styles.body}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={handleRefresh} colors={[COLORS.green]} />}
        >
          <View style={styles.freshCard}>
            <View style={styles.freshIcon}>
              <Ionicons name="storefront" size={30} color={COLORS.green} />
            </View>
            <Text style={styles.freshTitle}>{t(lang, 'freshCustomerTitle')}</Text>
            <Text style={styles.freshBody}>{t(lang, 'freshCustomerBody')}</Text>
            <TouchableOpacity style={styles.goVendorsBtn} onPress={onGoVendors}>
              <Text style={styles.goVendorsText}>{t(lang, 'goVendorsBtn')}</Text>
            </TouchableOpacity>
          </View>
        </ScrollView>
      </View>
    );
  }

  const vendor = vendors.find((v) => v.id === sub.vendorId);
  const bill = computeMonthlyBill(sub, logs, payments, monthPrefix);
  const tomorrowGate = canModifyForDate(tomorrowStr, now, vendor?.cutoffHour ?? 21);
  const activeBookTargetStr = tomorrowGate.allowed ? tomorrowStr : tomorrowGate.effectiveDate;
  const activeTargetOverride = overrides.find((o) => o.subscriptionId === sub.id && o.date === activeBookTargetStr);
  const upcomingOverrides = overrides
    .filter((o) => o.subscriptionId === sub.id && o.date > todayStr)
    .sort((a, b) => a.date.localeCompare(b.date));

  const year = calendarMonth.getFullYear();
  const month = calendarMonth.getMonth();
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const dayCells = Array.from({ length: daysInMonth }, (_, idx) => {
    const dayNum = idx + 1;
    const dStr = `${monthPrefix}-${String(dayNum).padStart(2, '0')}`;
    const details = getCalendarDayDetails(sub, logs, overrides, dStr, todayStr);
    return { dayNum, dStr, ...details };
  });

  const selectedDetails = getCalendarDayDetails(sub, logs, overrides, selectedDate, todayStr);
  const selectedGate = canModifyForDate(selectedDate, now, vendor?.cutoffHour ?? 21);

  const shiftCalendarMonth = (delta: number) => {
    const next = new Date(year, month + delta, 1);
    setCalendarMonth(next);
    const nextPrefix = `${next.getFullYear()}-${String(next.getMonth() + 1).padStart(2, '0')}`;
    setSelectedDate(nextPrefix === todayStr.slice(0, 7) ? todayStr : `${nextPrefix}-01`);
  };

  const handlePauseWeekFromSelected = () => {
    Alert.alert(
      lang === 'te' ? '1 వారం పాలు ఆపాలా?' : 'Pause Milk for 1 Week?',
      lang === 'te'
        ? `${selectedDate} నుండి వరుసగా 7 రోజులు పాలు ఆపబడతాయి.`
        : `Pause deliveries for 7 days starting ${selectedDate}?`,
      [
        { text: t(lang, 'cancelBtn'), style: 'cancel' },
        {
          text: t(lang, 'confirmBtn'),
          onPress: () => {
            const res = requestMultiDayPause(sub.id, selectedDate, 7);
            if (!res.ok) {
              Alert.alert(t(lang, 'appName'), t(lang, 'cutoffPassed'));
              return;
            }
            Alert.alert(
              t(lang, 'appName'),
              lang === 'te'
                ? `${res.dates[0]} నుండి ${res.dates[res.dates.length - 1]} వరకు (${res.dates.length} రోజులు) పాలు ఆపబడింది.`
                : `Paused ${res.dates.length} days (${res.dates[0]} to ${res.dates[res.dates.length - 1]}).`
            );
          },
        },
      ]
    );
  };

  const handleCancelOverride = (targetDate: string) => {
    const res = clearOverrideForDate(sub.id, targetDate);
    if (!res.ok) {
      Alert.alert(t(lang, 'appName'), t(lang, 'cutoffPassed'));
    }
  };

  const handlePauseToggle = () => {
    if (activeTargetOverride?.type === 'pause') {
      handleCancelOverride(activeBookTargetStr);
      return;
    }
    const res = requestDailyOverride(sub.id, tomorrowStr, 'pause');
    if (res.messageKey === 'cutoffPassed') {
      Alert.alert(t(lang, 'appName'), `${t(lang, 'cutoffPassed')} (${res.effectiveDate})`);
    }
  };

  const handleExtraTomorrow = () => {
    if (activeTargetOverride?.type === 'extra') {
      handleCancelOverride(activeBookTargetStr);
      return;
    }
    const res = requestDailyOverride(sub.id, tomorrowStr, 'extra', 1);
    if (res.messageKey === 'cutoffPassed') {
      Alert.alert(t(lang, 'appName'), `${t(lang, 'cutoffPassed')} (${res.effectiveDate})`);
    } else {
      Alert.alert(
        t(lang, 'appName'),
        lang === 'te' ? `రేపు (${res.effectiveDate}) +1 లీ. అదనపు పాలు బుక్ అయింది.` : `+1L Extra Milk booked for ${res.effectiveDate}.`
      );
    }
  };

  const handleSaveDoorstepGps = () => {
    const st = streetInput.trim() || sub.street;
    const lm = landmarkInput.trim() || sub.landmark;
    let bad = false;
    if (!validateRequiredText(st, 2)) {
      setStreetErr('errStreet');
      bad = true;
    } else setStreetErr('');
    if (!validateRequiredText(lm, 2)) {
      setLandmarkErr('errStreet');
      bad = true;
    } else setLandmarkErr('');
    if (bad) return;

    updateDoorstepLocation(sub.id, latInput, lngInput, st, lm);
    Alert.alert(t(lang, 'appName'), t(lang, 'gpsSaved'));
  };

  return (
    <View style={styles.screen}>
      <TopBar
        title={`${t(lang, 'goodMorning')}, ${session?.name ?? sub.customerName}`}
        subtitle={lang === 'te' ? vendor?.dairyNameTe : vendor?.dairyName}
        pincode={sub.pincode}
        onOpenSettings={onOpenSettings}
      />

      <ScrollView
        contentContainerStyle={styles.body}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={handleRefresh} colors={[COLORS.green]} />}
      >
        <View style={styles.calendarCard}>
          <View style={styles.calHeaderRow}>
            <TouchableOpacity style={styles.calNavBtn} onPress={() => shiftCalendarMonth(-1)}>
              <Ionicons name="chevron-back" size={18} color={COLORS.greenDark} />
            </TouchableOpacity>
            <Text style={styles.cardHeading}>{monthPrefix}</Text>
            <TouchableOpacity style={styles.calNavBtn} onPress={() => shiftCalendarMonth(1)}>
              <Ionicons name="chevron-forward" size={18} color={COLORS.greenDark} />
            </TouchableOpacity>
          </View>
          <Text style={styles.calHint}>
            {lang === 'te'
              ? 'రోజు ఖర్చు చూడటానికి లేదా భవిష్యత్ తేదీలను మార్చడానికి తేదీని నొక్కండి'
              : 'Tap any date for litres & ₹ spent, or tap a future date to pause / add extra'}
          </Text>

          <View style={styles.dayDetailBox}>
            <Text style={styles.dayDetailTitle}>
              {selectedDetails.dateStr}
              {selectedDetails.dateStr === todayStr ? (lang === 'te' ? ' (ఈ రోజు)' : ' (Today)') : ''}
            </Text>
            <Text style={styles.dayDetailText}>
              {selectedDetails.status === 'delivered'
                ? lang === 'te'
                  ? `వేసిన పాలు: ${selectedDetails.litres} లీ. • ఖర్చు: ₹${selectedDetails.amount}`
                  : `Delivered: ${selectedDetails.litres}L • Spent: ₹${selectedDetails.amount}`
                : selectedDetails.status === 'extra'
                  ? selectedDetails.dateStr > todayStr
                    ? lang === 'te'
                      ? `బుక్ చేసిన అదనపు ప్లాన్: ${selectedDetails.litres} లీ. (అంచనా ₹${selectedDetails.amount})`
                      : `Booked Extra Plan: ${selectedDetails.litres}L (Est. ₹${selectedDetails.amount})`
                    : lang === 'te'
                      ? `వేసిన పాలు (అదనంతో): ${selectedDetails.litres} లీ. • ఖర్చు: ₹${selectedDetails.amount}`
                      : `Delivered (with Extra): ${selectedDetails.litres}L • Spent: ₹${selectedDetails.amount}`
                  : selectedDetails.status === 'paused' || selectedDetails.status === 'skipped'
                    ? lang === 'te'
                      ? 'పాలు ఆపబడింది / రద్దు • 0 లీ. • ₹0'
                      : 'Paused / Skipped • 0L • ₹0'
                    : selectedDetails.status === 'planned'
                      ? lang === 'te'
                        ? `సాధారణ ప్లాన్: ${selectedDetails.litres} లీ. (₹${selectedDetails.amount})`
                        : `Regular Plan: ${selectedDetails.litres}L (₹${selectedDetails.amount})`
                      : lang === 'te'
                        ? 'ఈ రోజుకు డెలివరీ నమోదు కాలేదు (₹0)'
                        : 'No delivery recorded for this date (₹0)'}
            </Text>

            {selectedDetails.dateStr > todayStr ? (
              selectedGate.allowed ? (
                <View style={styles.dayActionsWrap}>
                  <View style={styles.dayActionRow}>
                    <TouchableOpacity
                      style={[
                        styles.dayMiniBtn,
                        selectedDetails.overrideType === 'pause' ? styles.dayMiniCancel : styles.dayMiniPause,
                      ]}
                      onPress={() => {
                        if (selectedDetails.overrideType === 'pause') {
                          handleCancelOverride(selectedDetails.dateStr);
                        } else {
                          requestDailyOverride(sub.id, selectedDetails.dateStr, 'pause');
                        }
                      }}
                    >
                      <Text style={styles.dayMiniText}>
                        {selectedDetails.overrideType === 'pause'
                          ? lang === 'te'
                            ? 'ఆపడం రద్దు'
                            : 'Undo Pause'
                          : lang === 'te'
                            ? 'ఈ రోజు ఆపు'
                            : 'Pause Day'}
                      </Text>
                    </TouchableOpacity>

                    {selectedDetails.overrideType === 'extra' ? (
                      <TouchableOpacity
                        style={[styles.dayMiniBtn, styles.dayMiniCancel]}
                        onPress={() => handleCancelOverride(selectedDetails.dateStr)}
                      >
                        <Text style={styles.dayMiniText}>
                          {lang === 'te' ? 'అదనం రద్దు' : 'Cancel Extra'}
                        </Text>
                      </TouchableOpacity>
                    ) : (
                      [0.5, 1, 2].map((ext) => (
                        <TouchableOpacity
                          key={ext}
                          style={[styles.dayMiniBtn, styles.dayMiniExtra]}
                          onPress={() => requestDailyOverride(sub.id, selectedDetails.dateStr, 'extra', ext)}
                        >
                          <Text style={styles.dayMiniText}>+{ext}L</Text>
                        </TouchableOpacity>
                      ))
                    )}
                  </View>

                  <TouchableOpacity style={styles.weekPauseBtn} onPress={handlePauseWeekFromSelected}>
                    <Ionicons name="calendar-outline" size={16} color={COLORS.red} />
                    <Text style={styles.weekPauseText}>
                      {lang === 'te'
                        ? `${selectedDetails.dateStr} నుండి 1 వారం (7 రోజులు) ఆపు`
                        : `Pause 1 Week (7 Days from ${selectedDetails.dateStr})`}
                    </Text>
                  </TouchableOpacity>
                </View>
              ) : (
                <Text style={styles.lockedChipText}>
                  {lang === 'te' ? 'రాత్రి 9 గం. గడువు దాటింది (మార్చలేము)' : 'Locked (Past 9:00 PM cut-off)'}
                </Text>
              )
            ) : null}
          </View>

          <View style={styles.grid}>
            {dayCells.map((cell) => {
              const isSelected = cell.dStr === selectedDate;
              const subTxt =
                cell.status === 'delivered' || cell.status === 'extra'
                  ? `${cell.litres}L`
                  : cell.status === 'paused' || cell.status === 'skipped'
                    ? '0L'
                    : '';
              return (
                <TouchableOpacity
                  key={cell.dStr}
                  style={[
                    styles.dayCell,
                    cell.badge === 'delivered' && styles.dayDelivered,
                    cell.badge === 'extra' && styles.dayExtra,
                    cell.badge === 'paused' && styles.dayPaused,
                    cell.dStr === todayStr && styles.dayTodayBorder,
                    isSelected && styles.daySelectedBorder,
                  ]}
                  onPress={() => setSelectedDate(cell.dStr)}
                >
                  <Text
                    style={[
                      styles.dayNum,
                      (cell.badge === 'delivered' || cell.badge === 'paused') && { color: COLORS.white },
                    ]}
                  >
                    {cell.dayNum}
                  </Text>
                  {subTxt ? (
                    <Text
                      style={[
                        styles.dayLitreSub,
                        (cell.badge === 'delivered' || cell.badge === 'paused') && { color: COLORS.white },
                      ]}
                    >
                      {subTxt}
                    </Text>
                  ) : null}
                </TouchableOpacity>
              );
            })}
          </View>

          <View style={styles.legendRow}>
            <View style={styles.legendItem}>
              <View style={[styles.dot, { backgroundColor: COLORS.green }]} />
              <Text style={styles.legendText}>{t(lang, 'delivered')}</Text>
            </View>
            <View style={styles.legendItem}>
              <View style={[styles.dot, { backgroundColor: COLORS.amber }]} />
              <Text style={styles.legendText}>{t(lang, 'extra')}</Text>
            </View>
            <View style={styles.legendItem}>
              <View style={[styles.dot, { backgroundColor: COLORS.red }]} />
              <Text style={styles.legendText}>{t(lang, 'paused')}</Text>
            </View>
          </View>
        </View>

        <View style={styles.summaryCard}>
          <View style={styles.milkBadge}>
            <Ionicons name="water" size={26} color={COLORS.green} />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={styles.billLabel}>
              {t(lang, 'monthlyBill')} ({monthPrefix} • {bill.deliveredDays}d • {bill.totalLitres}L)
            </Text>
            <Text style={styles.billAmount}>
              ₹{bill.grossAmount}{' '}
              <Text style={{ fontSize: 14, fontWeight: '700', color: bill.balanceDue > 0 ? COLORS.amberDark : COLORS.green }}>
                ({bill.balanceDue > 0 ? `Due ₹${bill.balanceDue}` : 'Paid'})
              </Text>
            </Text>
            <Text style={styles.planMeta}>
              {t(lang, 'dailyPlan')}: {sub.dailyLitres}
              {t(lang, 'litresShort')} {sub.milkType === 'buffalo' ? t(lang, 'buffaloMilk') : t(lang, 'cowMilk')} • ₹{sub.ratePerLitre}/L
            </Text>
          </View>
        </View>

        {upcomingOverrides.length > 0 ? (
          <View style={styles.upcomingCard}>
            <Text style={styles.upcomingTitle}>
              {lang === 'te' ? 'రాబోయే బుకింగ్ మార్పులు' : 'Upcoming Scheduled Changes'}
            </Text>
            {upcomingOverrides.map((ovr) => {
              const canUndo = canModifyForDate(ovr.date, now, vendor?.cutoffHour ?? 21).allowed;
              return (
                <View key={ovr.date} style={styles.upcomingRow}>
                  <Text style={styles.upcomingText}>
                    {ovr.date}:{' '}
                    {ovr.type === 'pause'
                      ? lang === 'te'
                        ? 'పాలు ఆపబడింది (0L)'
                        : 'Paused (0L)'
                      : lang === 'te'
                        ? `+${ovr.extraLitres} లీ. అదనం`
                        : `+${ovr.extraLitres}L Extra`}
                    {ovr.synced === false ? ' (Pending Sync)' : ''}
                  </Text>
                  {canUndo ? (
                    <TouchableOpacity style={styles.undoChip} onPress={() => handleCancelOverride(ovr.date)}>
                      <Text style={styles.undoChipText}>{t(lang, 'cancelBtn')}</Text>
                    </TouchableOpacity>
                  ) : (
                    <Text style={styles.lockedChipText}>{lang === 'te' ? 'లాక్ (9 PM)' : 'Locked'}</Text>
                  )}
                </View>
              );
            })}
          </View>
        ) : null}

        <TouchableOpacity
          style={[styles.pauseBtn, activeTargetOverride?.type === 'pause' && styles.undoPauseBtn]}
          onPress={handlePauseToggle}
        >
          <Ionicons name="pause-circle" size={22} color={COLORS.white} />
          <Text style={styles.actionBtnText}>
            {activeTargetOverride?.type === 'pause'
              ? `${t(lang, 'pausedTomorrow')} (${activeBookTargetStr})`
              : tomorrowGate.allowed
                ? t(lang, 'pauseTomorrow')
                : lang === 'te'
                  ? `ఎల్లుండి (${activeBookTargetStr}) పాలు ఆపండి`
                  : `Pause Day After (${activeBookTargetStr})`}
          </Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={[styles.extraBtn, activeTargetOverride?.type === 'extra' && styles.undoPauseBtn]}
          onPress={handleExtraTomorrow}
        >
          <Ionicons name="add-circle" size={22} color={COLORS.white} />
          <Text style={styles.actionBtnText}>
            {activeTargetOverride?.type === 'extra'
              ? lang === 'te'
                ? `${activeBookTargetStr} అదనపు పాలు రద్దు చేయండి`
                : `Cancel +1L Extra (${activeBookTargetStr})`
              : tomorrowGate.allowed
                ? t(lang, 'extraTomorrow')
                : lang === 'te'
                  ? `ఎల్లుండి (${activeBookTargetStr}) +1 లీ. అదనం`
                  : `+1L Extra Day After (${activeBookTargetStr})`}
          </Text>
        </TouchableOpacity>

        <View style={styles.gpsCard}>
          <Text style={styles.cardHeading}>{t(lang, 'doorstepTitle')}</Text>
          <LocationPicker
            lang={lang}
            street={streetInput}
            landmark={landmarkInput}
            lat={latInput}
            lng={lngInput}
            streetError={streetErr ? t(lang, streetErr) : ''}
            landmarkError={landmarkErr ? t(lang, landmarkErr) : ''}
            onChange={(next) => {
              setStreetInput(next.street);
              setLandmarkInput(next.landmark);
              setLatInput(next.lat);
              setLngInput(next.lng);
              if (streetErr) {
                setStreetErr(validateRequiredText(next.street, 2) ? '' : 'errStreet');
              }
              if (landmarkErr) {
                setLandmarkErr(validateRequiredText(next.landmark, 2) ? '' : 'errStreet');
              }
            }}
          />
          <TouchableOpacity style={styles.gpsBtn} onPress={handleSaveDoorstepGps}>
            <Ionicons name="checkmark-circle" size={18} color={COLORS.greenDark} />
            <Text style={styles.gpsBtnText}>{t(lang, 'saveGpsBtn')}</Text>
          </TouchableOpacity>
        </View>
      </ScrollView>
    </View>
  );
};

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: COLORS.cream },
  body: { padding: 16, paddingBottom: 32, gap: 14 },
  freshCard: {
    backgroundColor: COLORS.white,
    borderRadius: RADII.md,
    padding: 20,
    borderWidth: 1,
    borderColor: COLORS.border,
    alignItems: 'center',
  },
  freshIcon: {
    width: 60,
    height: 60,
    borderRadius: 30,
    backgroundColor: COLORS.greenLight,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 12,
  },
  freshTitle: { fontSize: 18, fontWeight: '800', color: COLORS.slate, textAlign: 'center' },
  freshBody: { fontSize: 13.5, color: COLORS.muted, lineHeight: 20, marginTop: 10 },
  goVendorsBtn: {
    marginTop: 16,
    width: '100%',
    backgroundColor: COLORS.green,
    paddingVertical: 14,
    borderRadius: RADII.pill,
    alignItems: 'center',
  },
  goVendorsText: { color: COLORS.white, fontSize: 15, fontWeight: '800' },
  summaryCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    backgroundColor: COLORS.white,
    borderRadius: RADII.md,
    padding: 16,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  milkBadge: {
    width: 52,
    height: 52,
    borderRadius: 16,
    backgroundColor: COLORS.greenLight,
    alignItems: 'center',
    justifyContent: 'center',
  },
  billLabel: { fontSize: 12.5, fontWeight: '700', color: COLORS.muted },
  billAmount: { fontSize: 28, fontWeight: '800', color: COLORS.slate },
  planMeta: { fontSize: 13, color: COLORS.green, fontWeight: '600', marginTop: 2 },
  calendarCard: {
    backgroundColor: COLORS.white,
    borderRadius: RADII.md,
    padding: 16,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  cardHeading: { fontSize: 15, fontWeight: '800', color: COLORS.slate, marginBottom: 10 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  dayCell: {
    width: 42,
    height: 44,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: COLORS.cream,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  dayDelivered: { backgroundColor: COLORS.green, borderColor: COLORS.green },
  dayExtra: { backgroundColor: COLORS.amber, borderColor: COLORS.amber },
  dayPaused: { backgroundColor: COLORS.red, borderColor: COLORS.red },
  dayTodayBorder: { borderWidth: 2, borderColor: COLORS.slate },
  daySelectedBorder: { borderWidth: 2.5, borderColor: COLORS.greenDark },
  dayNum: { fontSize: 13, fontWeight: '800', color: COLORS.slate, lineHeight: 15 },
  dayLitreSub: { fontSize: 9.5, fontWeight: '700', color: COLORS.slate, lineHeight: 11 },
  calHeaderRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 4 },
  calNavBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: COLORS.greenLight,
    alignItems: 'center',
    justifyContent: 'center',
  },
  calHint: { fontSize: 11.5, color: COLORS.muted, marginBottom: 8 },
  dayDetailBox: {
    marginBottom: 12,
    padding: 12,
    borderRadius: RADII.sm,
    backgroundColor: COLORS.cream,
    borderWidth: 1,
    borderColor: COLORS.border,
    gap: 6,
  },
  dayDetailTitle: { fontSize: 13.5, fontWeight: '800', color: COLORS.slate },
  dayDetailText: { fontSize: 13, fontWeight: '700', color: COLORS.greenDark },
  dayActionsWrap: { gap: 8, marginTop: 4 },
  dayActionRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  dayMiniBtn: { paddingHorizontal: 11, paddingVertical: 7, borderRadius: RADII.pill },
  dayMiniPause: { backgroundColor: COLORS.amber },
  dayMiniExtra: { backgroundColor: COLORS.green },
  dayMiniCancel: { backgroundColor: COLORS.red },
  dayMiniText: { color: COLORS.white, fontSize: 12, fontWeight: '800' },
  weekPauseBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: COLORS.white,
    borderWidth: 1,
    borderColor: COLORS.red,
    borderRadius: RADII.pill,
    paddingVertical: 8,
  },
  weekPauseText: { color: COLORS.red, fontSize: 12.5, fontWeight: '800' },
  legendRow: {
    flexDirection: 'row',
    justifyContent: 'space-around',
    marginTop: 14,
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: COLORS.border,
  },
  legendItem: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  dot: { width: 10, height: 10, borderRadius: 5 },
  legendText: { fontSize: 12, fontWeight: '600', color: COLORS.muted },
  pauseBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: COLORS.amber,
    paddingVertical: 15,
    borderRadius: RADII.pill,
  },
  undoPauseBtn: { backgroundColor: COLORS.red },
  extraBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: COLORS.green,
    paddingVertical: 15,
    borderRadius: RADII.pill,
  },
  actionBtnText: { color: COLORS.white, fontSize: 15.5, fontWeight: '800' },
  gpsCard: {
    backgroundColor: COLORS.white,
    borderRadius: RADII.md,
    padding: 16,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  gpsCoords: { fontSize: 12.5, color: COLORS.muted, marginBottom: 10 },
  landmarkLabel: { fontSize: 12, fontWeight: '700', color: COLORS.slate, marginBottom: 4 },
  input: {
    backgroundColor: COLORS.cream,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: RADII.sm,
    paddingHorizontal: 12,
    paddingVertical: 9,
    fontSize: 14,
    color: COLORS.slate,
    marginBottom: 6,
  },
  errText: { color: COLORS.red, fontSize: 11.5, fontWeight: '600', marginBottom: 6 },
  gpsBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: COLORS.greenLight,
    paddingVertical: 12,
    borderRadius: RADII.pill,
    marginTop: 4,
  },
  gpsBtnText: { color: COLORS.greenDark, fontSize: 14, fontWeight: '800' },
  upcomingCard: {
    backgroundColor: COLORS.amberLight,
    borderRadius: RADII.md,
    padding: 12,
    borderWidth: 1,
    borderColor: COLORS.amber,
    gap: 8,
  },
  upcomingTitle: { fontSize: 13, fontWeight: '800', color: COLORS.amberDark },
  upcomingRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  upcomingText: { flex: 1, fontSize: 13, fontWeight: '700', color: COLORS.slate },
  undoChip: {
    backgroundColor: COLORS.white,
    borderWidth: 1,
    borderColor: COLORS.red,
    borderRadius: RADII.pill,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  undoChipText: { fontSize: 12, fontWeight: '800', color: COLORS.red },
  lockedChipText: { fontSize: 11.5, fontWeight: '700', color: COLORS.muted },
});

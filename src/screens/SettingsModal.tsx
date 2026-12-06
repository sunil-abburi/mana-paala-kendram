import React, { useEffect, useState } from 'react';
import {
  Alert,
  Modal,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useApp } from '../context/AppContext';
import { t } from '../i18n/translations';
import { COLORS, RADII } from '../theme';
import {
  parseAndValidatePincodes,
  validateIndianPhone,
  validateMilkRate,
  validateOptionalEmail,
  validateOptionalFssai,
  validatePincode,
  validateRequiredText,
  validateUpiId,
} from '../utils/validation';

interface SettingsModalProps {
  visible: boolean;
  onClose: () => void;
}

export const SettingsModal: React.FC<SettingsModalProps> = ({ visible, onClose }) => {
  const {
    lang,
    setLanguage,
    session,
    getMyVendorProfile,
    saveVendorProfile,
    updateMyProfile,
    logout,
    deleteAllMyData,
  } = useApp();

  const myVendor = getMyVendorProfile();
  const [profName, setProfName] = useState('');
  const [profPhone, setProfPhone] = useState('');
  const [profPin, setProfPin] = useState('');
  const [profEmail, setProfEmail] = useState('');
  const [profErrors, setProfErrors] = useState<Record<string, string>>({});
  const [profAttempted, setProfAttempted] = useState(false);
  const [savingProfile, setSavingProfile] = useState(false);

  const [dairyName, setDairyName] = useState('');
  const [dairyNameTe, setDairyNameTe] = useState('');
  const [pincodesRaw, setPincodesRaw] = useState('');
  const [areas, setAreas] = useState('');
  const [buffaloRate, setBuffaloRate] = useState('');
  const [cowRate, setCowRate] = useState('');
  const [upiId, setUpiId] = useState('');
  const [fssaiNo, setFssaiNo] = useState('');
  const [morningWindow, setMorningWindow] = useState('');
  const [vendorErrors, setVendorErrors] = useState<Record<string, string>>({});
  const [vendorAttempted, setVendorAttempted] = useState(false);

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

  useEffect(() => {
    if (visible && session) {
      setProfName(session.name);
      setProfPhone(session.phone);
      setProfPin(session.pincode);
      setProfEmail(session.recoveryEmail ?? '');
      setProfErrors({});
    }
    if (visible && myVendor) {
      setDairyName(myVendor.dairyName);
      setDairyNameTe(myVendor.dairyNameTe);
      setPincodesRaw(myVendor.pincodes.join(', '));
      setAreas(myVendor.areas);
      setBuffaloRate(String(myVendor.buffaloRate));
      setCowRate(String(myVendor.cowRate));
      setUpiId(myVendor.upiId);
      setFssaiNo(myVendor.fssaiNo ?? '');
      setMorningWindow(myVendor.morningWindow);
      setVendorErrors({});
      setVendorAttempted(false);
    }
    if (visible && session) {
      setProfAttempted(false);
    }
  }, [visible, session, myVendor]);

  const handleSaveProfile = async () => {
    setProfAttempted(true);
    const errs: Record<string, string> = {};
    if (!validateRequiredText(profName, 2)) errs.name = 'errName';
    if (!validateIndianPhone(profPhone)) errs.phone = 'errPhone';
    if (!validatePincode(profPin)) errs.pincode = 'errPin';
    if (!validateOptionalEmail(profEmail)) errs.recoveryEmail = 'errEmail';

    setProfErrors(errs);
    if (Object.keys(errs).length > 0) return;

    setSavingProfile(true);
    try {
      const res = await updateMyProfile({
        name: profName,
        phone: profPhone,
        pincode: profPin,
        recoveryEmail: profEmail,
      });
      Alert.alert(t(lang, 'appName'), res.message);
    } finally {
      setSavingProfile(false);
    }
  };

  const handleSaveVendorSettings = () => {
    setVendorAttempted(true);
    const errs: Record<string, string> = {};
    if (!validateRequiredText(dairyName, 2)) errs.dairyName = 'errDairyName';
    const pinCheck = parseAndValidatePincodes(pincodesRaw);
    if (!pinCheck.valid) errs.pincodes = 'errPincodes';
    if (!validateRequiredText(areas, 3)) errs.areas = 'errStreet';
    const bRate = validateMilkRate(buffaloRate);
    if (!bRate.valid) errs.buffaloRate = 'errRate';
    const cRate = validateMilkRate(cowRate);
    if (!cRate.valid) errs.cowRate = 'errRate';
    if (!validateUpiId(upiId)) errs.upiId = 'errUpi';
    if (!validateOptionalFssai(fssaiNo)) errs.fssaiNo = 'errFssai';

    setVendorErrors(errs);
    if (Object.keys(errs).length > 0) return;

    saveVendorProfile({
      dairyName,
      dairyNameTe,
      upiId,
      fssaiNo,
      pincodes: pinCheck.pincodes,
      areas,
      areasTe: areas,
      buffaloRate: bRate.value,
      cowRate: cRate.value,
      morningWindow: morningWindow || '5:30 AM – 7:30 AM',
    });
    Alert.alert(t(lang, 'appName'), lang === 'te' ? 'ధరలు & UPI వివరాలు సేవ్ అయ్యాయి.' : 'Dairy rates & UPI ID saved.');
  };

  const handleDeleteAll = () => {
    Alert.alert(
      t(lang, 'deleteAccount'),
      lang === 'te'
        ? 'మీ ఖాతా, కస్టమర్లు మరియు లోకల్ డేటా మొత్తం తొలగించబడుతుంది. కొనసాగాలా?'
        : 'This clears all accounts, vendors, routes, and local records on this device. Continue?',
      [
        { text: t(lang, 'cancelBtn'), style: 'cancel' },
        {
          text: t(lang, 'confirmBtn'),
          style: 'destructive',
          onPress: async () => {
            const ok = await deleteAllMyData();
            if (ok) onClose();
          },
        },
      ]
    );
  };

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
      <SafeAreaView style={styles.safe} edges={['top', 'bottom']}>
        <View style={styles.modalHeader}>
          <Text style={styles.modalTitle}>{t(lang, 'settingsTitle')}</Text>
          <TouchableOpacity onPress={onClose} style={styles.closeBtn}>
            <Ionicons name="close" size={22} color={COLORS.slate} />
          </TouchableOpacity>
        </View>

        <ScrollView contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled">
          {session ? (
            <View style={styles.card}>
              <Text style={styles.cardTitle}>{session.name}</Text>
              <Text style={styles.cardMeta}>
                @{session.username} • {session.phone} • PIN {session.pincode} ({session.role.toUpperCase()})
              </Text>
              <View style={styles.langRow}>
                <TouchableOpacity
                  style={[styles.langBtn, lang === 'te' && styles.langBtnActive]}
                  onPress={() => setLanguage('te')}
                >
                  <Text style={[styles.langText, lang === 'te' && { color: COLORS.white }]}>తెలుగు</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={[styles.langBtn, lang === 'en' && styles.langBtnActive]}
                  onPress={() => setLanguage('en')}
                >
                  <Text style={[styles.langText, lang === 'en' && { color: COLORS.white }]}>English</Text>
                </TouchableOpacity>
              </View>
            </View>
          ) : null}

          {session ? (
            <View style={styles.card}>
              <Text style={styles.cardTitle}>{t(lang, 'profileTitle')}</Text>
              <Text style={styles.cardMeta}>
                @{session.username} • {session.role.toUpperCase()}
              </Text>

              <Text style={styles.label}>{t(lang, 'fullNameLabel')}</Text>
              <TextInput
                style={styles.input}
                value={profName}
                onChangeText={(val) => {
                  setProfName(val);
                  syncErr(setProfErrors, profAttempted, 'name', validateRequiredText(val, 2), 'errName');
                }}
                placeholder="Full Name"
              />
              {profErrors.name ? <Text style={styles.err}>{t(lang, profErrors.name)}</Text> : null}

              <Text style={styles.label}>{t(lang, 'phoneLabel')}</Text>
              <TextInput
                style={styles.input}
                value={profPhone}
                onChangeText={(val) => {
                  setProfPhone(val);
                  syncErr(setProfErrors, profAttempted, 'phone', validateIndianPhone(val), 'errPhone');
                }}
                keyboardType="phone-pad"
                maxLength={10}
                placeholder="10-digit mobile"
              />
              {profErrors.phone ? <Text style={styles.err}>{t(lang, profErrors.phone)}</Text> : null}

              <Text style={styles.label}>{t(lang, 'pincodeLabel')}</Text>
              <TextInput
                style={styles.input}
                value={profPin}
                onChangeText={(val) => {
                  setProfPin(val);
                  syncErr(setProfErrors, profAttempted, 'pincode', validatePincode(val), 'errPin');
                }}
                keyboardType="number-pad"
                maxLength={6}
                placeholder="6-digit PIN"
              />
              {profErrors.pincode ? <Text style={styles.err}>{t(lang, profErrors.pincode)}</Text> : null}

              <Text style={styles.label}>{t(lang, 'recoveryEmailLabel')}</Text>
              <TextInput
                style={styles.input}
                value={profEmail}
                onChangeText={(val) => {
                  setProfEmail(val);
                  syncErr(setProfErrors, profAttempted, 'recoveryEmail', validateOptionalEmail(val), 'errEmail');
                }}
                keyboardType="email-address"
                autoCapitalize="none"
                placeholder="optional@email.com"
              />
              {profErrors.recoveryEmail ? <Text style={styles.err}>{t(lang, profErrors.recoveryEmail)}</Text> : null}

              <TouchableOpacity style={styles.primaryBtn} onPress={handleSaveProfile} disabled={savingProfile}>
                <Text style={styles.primaryBtnText}>
                  {savingProfile ? '...' : t(lang, 'saveProfileBtn')}
                </Text>
              </TouchableOpacity>
            </View>
          ) : null}

          {session?.role === 'vendor' ? (
            <View style={styles.card}>
              <Text style={styles.cardTitle}>{t(lang, 'setupDairyTitle')}</Text>
              <Text style={styles.noteText}>{t(lang, 'rateNotice')}</Text>

              <Text style={styles.label}>{t(lang, 'dairyNameLabel')}</Text>
              <TextInput
                style={styles.input}
                value={dairyName}
                onChangeText={(val) => {
                  setDairyName(val);
                  syncErr(setVendorErrors, vendorAttempted, 'dairyName', validateRequiredText(val, 2), 'errDairyName');
                }}
                placeholder="Sri Lakshmi Dairy"
              />
              {vendorErrors.dairyName ? <Text style={styles.err}>{t(lang, vendorErrors.dairyName)}</Text> : null}

              <Text style={styles.label}>{t(lang, 'dairyNameTeLabel')}</Text>
              <TextInput style={styles.input} value={dairyNameTe} onChangeText={setDairyNameTe} placeholder="శ్రీ లక్ష్మి డెయిరీ" />

              <Text style={styles.label}>{t(lang, 'servicePinsLabel')}</Text>
              <TextInput
                style={styles.input}
                value={pincodesRaw}
                onChangeText={(val) => {
                  setPincodesRaw(val);
                  syncErr(setVendorErrors, vendorAttempted, 'pincodes', parseAndValidatePincodes(val).valid, 'errPincodes');
                }}
                placeholder="522408, 522601"
              />
              {vendorErrors.pincodes ? <Text style={styles.err}>{t(lang, vendorErrors.pincodes)}</Text> : null}

              <Text style={styles.label}>{t(lang, 'areasLabel')}</Text>
              <TextInput
                style={styles.input}
                value={areas}
                onChangeText={(val) => {
                  setAreas(val);
                  syncErr(setVendorErrors, vendorAttempted, 'areas', validateRequiredText(val, 3), 'errStreet');
                }}
                placeholder="Muppalla, Narasaraopet"
              />
              {vendorErrors.areas ? <Text style={styles.err}>{t(lang, vendorErrors.areas)}</Text> : null}

              <View style={styles.twoCol}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.label}>{t(lang, 'buffaloRateLabel')}</Text>
                  <TextInput
                    style={styles.input}
                    value={buffaloRate}
                    onChangeText={(val) => {
                      setBuffaloRate(val);
                      syncErr(setVendorErrors, vendorAttempted, 'buffaloRate', validateMilkRate(val).valid, 'errRate');
                    }}
                    keyboardType="numeric"
                    placeholder="70"
                  />
                  {vendorErrors.buffaloRate ? <Text style={styles.err}>{t(lang, vendorErrors.buffaloRate)}</Text> : null}
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.label}>{t(lang, 'cowRateLabel')}</Text>
                  <TextInput
                    style={styles.input}
                    value={cowRate}
                    onChangeText={(val) => {
                      setCowRate(val);
                      syncErr(setVendorErrors, vendorAttempted, 'cowRate', validateMilkRate(val).valid, 'errRate');
                    }}
                    keyboardType="numeric"
                    placeholder="60"
                  />
                  {vendorErrors.cowRate ? <Text style={styles.err}>{t(lang, vendorErrors.cowRate)}</Text> : null}
                </View>
              </View>

              <Text style={styles.label}>{t(lang, 'upiIdLabel')}</Text>
              <TextInput
                style={styles.input}
                value={upiId}
                onChangeText={(val) => {
                  setUpiId(val);
                  syncErr(setVendorErrors, vendorAttempted, 'upiId', validateUpiId(val), 'errUpi');
                }}
                autoCapitalize="none"
                placeholder="yourname@bank"
              />
              {vendorErrors.upiId ? <Text style={styles.err}>{t(lang, vendorErrors.upiId)}</Text> : null}

              <Text style={styles.label}>{t(lang, 'fssaiLabel')}</Text>
              <TextInput
                style={styles.input}
                value={fssaiNo}
                onChangeText={(val) => {
                  setFssaiNo(val);
                  syncErr(setVendorErrors, vendorAttempted, 'fssaiNo', validateOptionalFssai(val), 'errFssai');
                }}
                keyboardType="number-pad"
                maxLength={14}
                placeholder="14-digit FSSAI (optional)"
              />
              {vendorErrors.fssaiNo ? <Text style={styles.err}>{t(lang, vendorErrors.fssaiNo)}</Text> : null}

              <Text style={styles.label}>{t(lang, 'morningWindowLabel')}</Text>
              <TextInput style={styles.input} value={morningWindow} onChangeText={setMorningWindow} placeholder="5:30 AM – 7:30 AM" />

              <TouchableOpacity style={styles.primaryBtn} onPress={handleSaveVendorSettings}>
                <Text style={styles.primaryBtnText}>{t(lang, 'saveDairyBtn')}</Text>
              </TouchableOpacity>
            </View>
          ) : null}

          <View style={[styles.card, { backgroundColor: COLORS.greenLight }]}>
            <Text style={styles.cardTitle}>{t(lang, 'legalTitle')}</Text>
            <Text style={styles.legalText}>
              • Mana Paala Kendram (మన పాల కేంద్రం) is a digital ledger & discovery tool; milk quality, pricing & FSSAI compliance belong to each independent vendor.{'\n'}
              • Payments go directly between family & vendor via Cash or vendor UPI (₹0 commission).{'\n'}
              • DPDP Act 2023: Only minimal data is collected; doorstep GPS is private to your active vendor.{'\n'}
              • Support & Grievance Officer: sunil.abburi.tech@gmail.com{'\n'}
              • © 2026 Mana Paala Kendram. All Rights Reserved.
            </Text>

            {session ? (
              <>
                <TouchableOpacity
                  style={styles.switchBtn}
                  onPress={() => {
                    logout();
                    onClose();
                  }}
                >
                  <Text style={styles.switchBtnText}>{t(lang, 'switchRole')}</Text>
                </TouchableOpacity>

                <TouchableOpacity style={styles.deleteBtn} onPress={handleDeleteAll}>
                  <Text style={styles.deleteBtnText}>{t(lang, 'deleteAccount')}</Text>
                </TouchableOpacity>
              </>
            ) : null}
          </View>
        </ScrollView>
      </SafeAreaView>
    </Modal>
  );
};

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: COLORS.cream },
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 18,
    paddingVertical: 14,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.border,
    backgroundColor: COLORS.white,
  },
  modalTitle: { fontSize: 18, fontWeight: '800', color: COLORS.slate },
  closeBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: COLORS.cream,
    alignItems: 'center',
    justifyContent: 'center',
  },
  body: { padding: 16, paddingBottom: 40, gap: 14 },
  card: {
    backgroundColor: COLORS.white,
    borderRadius: RADII.md,
    padding: 16,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  cardTitle: { fontSize: 16, fontWeight: '800', color: COLORS.slate },
  cardMeta: { fontSize: 12.5, color: COLORS.muted, marginTop: 4 },
  noteText: { fontSize: 12, color: COLORS.muted, marginTop: 4, marginBottom: 8, lineHeight: 17 },
  langRow: { flexDirection: 'row', gap: 10, marginTop: 12 },
  langBtn: {
    flex: 1,
    paddingVertical: 10,
    borderRadius: RADII.pill,
    borderWidth: 1,
    borderColor: COLORS.green,
    alignItems: 'center',
  },
  langBtnActive: { backgroundColor: COLORS.green },
  langText: { fontSize: 14, fontWeight: '700', color: COLORS.greenDark },
  label: { fontSize: 12, fontWeight: '700', color: COLORS.slate, marginTop: 8, marginBottom: 4 },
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
  twoCol: { flexDirection: 'row', gap: 10 },
  err: { fontSize: 11.5, color: COLORS.red, fontWeight: '600', marginTop: 3 },
  primaryBtn: {
    marginTop: 14,
    backgroundColor: COLORS.green,
    paddingVertical: 13,
    borderRadius: RADII.pill,
    alignItems: 'center',
  },
  primaryBtnText: { color: COLORS.white, fontSize: 14.5, fontWeight: '800' },
  outlineBtn: {
    marginTop: 10,
    borderWidth: 1,
    borderColor: COLORS.green,
    paddingVertical: 10,
    borderRadius: RADII.pill,
    alignItems: 'center',
  },
  outlineBtnText: { color: COLORS.greenDark, fontSize: 13.5, fontWeight: '700' },
  legalText: { fontSize: 12, color: COLORS.muted, lineHeight: 18, marginTop: 6 },
  switchBtn: {
    marginTop: 12,
    backgroundColor: COLORS.white,
    borderWidth: 1,
    borderColor: COLORS.green,
    paddingVertical: 11,
    borderRadius: RADII.pill,
    alignItems: 'center',
  },
  switchBtnText: { color: COLORS.greenDark, fontSize: 14, fontWeight: '800' },
  deleteBtn: { marginTop: 10, paddingVertical: 8, alignItems: 'center' },
  deleteBtnText: { color: COLORS.red, fontSize: 12.5, fontWeight: '700' },
});

import React, { useEffect, useState } from 'react';
import {
  Alert,
  Image,
  KeyboardAvoidingView,
  Modal,
  Platform,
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
import { UserRole } from '../types';
import {
  validateIndianPhone,
  validateOptionalEmail,
  validatePassword,
  validatePincode,
  validateRequiredText,
  validateUsername,
} from '../utils/validation';
import { lookupIndianPincode } from '../utils/pincodeLookup';
import { detectCurrentAddress } from '../utils/locationService';
import { isCloudConfigured } from '../services/supabaseClient';

export const WelcomeScreen: React.FC = () => {
  const {
    lang,
    setLanguage,
    accounts,
    cloudConfig,
    registerAccount,
    signInAccount,
    requestPasswordReset,
    confirmPasswordResetOtp,
  } = useApp();

  const [authMode, setAuthMode] = useState<'register' | 'signin'>(
    accounts.length > 0 ? 'signin' : 'register'
  );
  const [selectedRole, setSelectedRole] = useState<UserRole>('customer');
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [pincode, setPincode] = useState('');
  const [recoveryEmail, setRecoveryEmail] = useState('');
  const [consentAccepted, setConsentAccepted] = useState(false); // Unchecked by default per DPDP Act

  const [signInId, setSignInId] = useState('');
  const [signInPass, setSignInPass] = useState('');
  const [pinLookupLabel, setPinLookupLabel] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [registerAttempted, setRegisterAttempted] = useState(false);
  const [signInAttempted, setSignInAttempted] = useState(false);

  const syncFieldError = (attempted: boolean, field: string, isValid: boolean, errKey: string) => {
    setErrors((prev) => {
      if (!attempted && !prev[field]) return prev;
      const next = { ...prev };
      delete next.form;
      if (isValid) {
        delete next[field];
      } else {
        next[field] = errKey;
      }
      return next;
    });
  };

  // Forgot Password modal state
  const [forgotOpen, setForgotOpen] = useState(false);
  const [resetEmail, setResetEmail] = useState('');
  const [resetPhone, setResetPhone] = useState('');
  const [resetUser, setResetUser] = useState('');
  const [resetNewPass, setResetNewPass] = useState('');
  const [resetCode, setResetCode] = useState('');
  const [resetCloudNewPass, setResetCloudNewPass] = useState('');
  const [resetSent, setResetSent] = useState(false);
  const [resetOk, setResetOk] = useState(false);
  const [resetBusy, setResetBusy] = useState(false);
  const [resetMsg, setResetMsg] = useState('');

  useEffect(() => {
    let active = true;
    if (pincode.trim().length !== 6) {
      setPinLookupLabel('');
      return;
    }
    lookupIndianPincode(pincode).then((info) => {
      if (!active) return;
      if (!info.valid) {
        setPinLookupLabel(lang === 'te' ? '✕ చెల్లని పిన్ కోడ్' : '✕ Invalid Indian PIN code');
      } else if (info.areaLabel) {
        setPinLookupLabel(`✓ ${info.areaLabel}, ${info.district}`);
      } else {
        setPinLookupLabel('✓ Valid 6-digit PIN format');
      }
    });
    return () => {
      active = false;
    };
  }, [pincode, lang]);

  const handleRegister = async () => {
    setRegisterAttempted(true);
    const errs: Record<string, string> = {};
    if (!validateRequiredText(name, 2)) errs.name = 'errName';
    if (!validateIndianPhone(phone)) errs.phone = 'errPhone';
    if (!validateUsername(username)) errs.username = 'errUsername';
    if (!validatePassword(password)) errs.password = 'errPassword';
    if (password !== confirmPassword) errs.confirmPassword = 'errConfirmPassword';
    if (!validatePincode(pincode)) errs.pincode = 'errPin';
    if (!validateOptionalEmail(recoveryEmail)) errs.recoveryEmail = 'errEmail';
    if (!consentAccepted) errs.consent = 'errConsent';

    setErrors(errs);
    if (Object.keys(errs).length > 0) return;

    setSubmitting(true);
    try {
      const res = await registerAccount({
        role: selectedRole,
        name,
        phone,
        username,
        password,
        pincode,
        recoveryEmail,
      });
      if (!res.ok) {
        setErrors({ form: res.customError ?? res.errorKey ?? 'Signup failed' });
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleSignIn = async () => {
    setSignInAttempted(true);
    const errs: Record<string, string> = {};
    if (!validateRequiredText(signInId, 4)) errs.signInId = 'errUsername';
    if (!validatePassword(signInPass)) errs.signInPass = 'errPassword';
    setErrors(errs);
    if (Object.keys(errs).length > 0) return;

    setSubmitting(true);
    try {
      const res = await signInAccount(signInId, signInPass);
      if (!res.ok) {
        setErrors({ form: res.customError ?? res.errorKey ?? 'Sign in failed' });
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <KeyboardAvoidingView
      style={{ flex: 1, backgroundColor: COLORS.cream }}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <ScrollView contentContainerStyle={styles.container} keyboardShouldPersistTaps="handled">
        <View style={styles.heroCard}>
          <Image
            source={require('../../assets/icon.png')}
            style={styles.logo}
            resizeMode="contain"
          />
          <Text style={styles.title}>{t(lang, 'appName')}</Text>
          <Text style={styles.subtitle}>{t(lang, 'appSubtitle')}</Text>
        </View>

        <Text style={styles.sectionLabel}>{t(lang, 'chooseLang')}</Text>
        <View style={styles.langRow}>
          <TouchableOpacity
            style={[styles.langBtn, lang === 'te' && styles.langBtnActive]}
            onPress={() => {
              setLanguage('te');
              setErrors((prev) => {
                const { form: _ignored, ...rest } = prev;
                return rest;
              });
            }}
          >
            <Ionicons
              name={lang === 'te' ? 'checkmark-circle' : 'ellipse-outline'}
              size={20}
              color={lang === 'te' ? COLORS.white : COLORS.green}
            />
            <Text style={[styles.langBtnText, lang === 'te' && styles.langBtnTextActive]}>
              {t(lang, 'telugu')}
            </Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={[styles.langBtn, lang === 'en' && styles.langBtnActive]}
            onPress={() => {
              setLanguage('en');
              setErrors((prev) => {
                const { form: _ignored, ...rest } = prev;
                return rest;
              });
            }}
          >
            <Ionicons
              name={lang === 'en' ? 'checkmark-circle' : 'ellipse-outline'}
              size={20}
              color={lang === 'en' ? COLORS.white : COLORS.green}
            />
            <Text style={[styles.langBtnText, lang === 'en' && styles.langBtnTextActive]}>
              {t(lang, 'english')}
            </Text>
          </TouchableOpacity>
        </View>

        <View style={styles.modeTabs}>
          <TouchableOpacity
            style={[styles.modeTab, authMode === 'register' && styles.modeTabActive]}
            onPress={() => {
              setAuthMode('register');
              setRegisterAttempted(false);
              setErrors({});
            }}
          >
            <Text style={[styles.modeTabText, authMode === 'register' && styles.modeTabTextActive]}>
              {t(lang, 'createAccountTab')}
            </Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={[styles.modeTab, authMode === 'signin' && styles.modeTabActive]}
            onPress={() => {
              setAuthMode('signin');
              setSignInAttempted(false);
              setErrors({});
            }}
          >
            <Text style={[styles.modeTabText, authMode === 'signin' && styles.modeTabTextActive]}>
              {t(lang, 'signInTab')}
            </Text>
          </TouchableOpacity>
        </View>

        {authMode === 'register' ? (
          <>
            <TouchableOpacity
              style={[styles.roleCard, selectedRole === 'customer' && styles.roleCardActive]}
              onPress={() => setSelectedRole('customer')}
            >
              <View style={[styles.roleIconWrap, { backgroundColor: COLORS.amberLight }]}>
                <Ionicons name="home" size={24} color={COLORS.greenDark} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.roleTitle}>{t(lang, 'iamCustomer')}</Text>
                <Text style={styles.roleSub}>{t(lang, 'customerSub')}</Text>
              </View>
              <Ionicons
                name={selectedRole === 'customer' ? 'radio-button-on' : 'radio-button-off'}
                size={22}
                color={COLORS.green}
              />
            </TouchableOpacity>

            <TouchableOpacity
              style={[styles.roleCard, selectedRole === 'vendor' && styles.roleCardActive]}
              onPress={() => setSelectedRole('vendor')}
            >
              <View style={[styles.roleIconWrap, { backgroundColor: COLORS.greenLight }]}>
                <Ionicons name="bicycle" size={24} color={COLORS.greenDark} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.roleTitle}>{t(lang, 'iamVendor')}</Text>
                <Text style={styles.roleSub}>{t(lang, 'vendorSub')}</Text>
              </View>
              <Ionicons
                name={selectedRole === 'vendor' ? 'radio-button-on' : 'radio-button-off'}
                size={22}
                color={COLORS.green}
              />
            </TouchableOpacity>

            <View style={styles.formCard}>
              {errors.form ? <Text style={styles.formErr}>{t(lang, errors.form)}</Text> : null}

              <Text style={styles.inputLabel}>{t(lang, 'fullNameLabel')}</Text>
              <TextInput
                style={[styles.input, errors.name ? styles.inputErr : null]}
                value={name}
                onChangeText={(val) => {
                  setName(val);
                  syncFieldError(registerAttempted, 'name', validateRequiredText(val, 2), 'errName');
                }}
                placeholder="Enter your full name"
                placeholderTextColor="#94A3B8"
              />
              {errors.name ? <Text style={styles.errText}>{t(lang, errors.name)}</Text> : null}

              <Text style={styles.inputLabel}>{t(lang, 'phoneLabel')}</Text>
              <TextInput
                style={[styles.input, errors.phone ? styles.inputErr : null]}
                value={phone}
                onChangeText={(val) => {
                  setPhone(val);
                  syncFieldError(registerAttempted, 'phone', validateIndianPhone(val), 'errPhone');
                }}
                keyboardType="phone-pad"
                maxLength={10}
                placeholder="10-digit mobile number"
                placeholderTextColor="#94A3B8"
              />
              {errors.phone ? <Text style={styles.errText}>{t(lang, errors.phone)}</Text> : null}

              <Text style={styles.inputLabel}>{t(lang, 'usernameLabel')}</Text>
              <TextInput
                style={[styles.input, errors.username ? styles.inputErr : null]}
                value={username}
                onChangeText={(val) => {
                  setUsername(val);
                  syncFieldError(registerAttempted, 'username', validateUsername(val), 'errUsername');
                }}
                autoCapitalize="none"
                placeholder="min 4 chars (letters/numbers)"
                placeholderTextColor="#94A3B8"
              />
              {errors.username ? <Text style={styles.errText}>{t(lang, errors.username)}</Text> : null}

              <Text style={styles.inputLabel}>{t(lang, 'passwordLabel')}</Text>
              <TextInput
                style={[styles.input, errors.password ? styles.inputErr : null]}
                value={password}
                onChangeText={(val) => {
                  setPassword(val);
                  syncFieldError(registerAttempted, 'password', validatePassword(val), 'errPassword');
                  if (registerAttempted || errors.confirmPassword) {
                    syncFieldError(registerAttempted, 'confirmPassword', val === confirmPassword, 'errConfirmPassword');
                  }
                }}
                secureTextEntry
                placeholder="min 6 characters"
                placeholderTextColor="#94A3B8"
              />
              {errors.password ? <Text style={styles.errText}>{t(lang, errors.password)}</Text> : null}

              <Text style={styles.inputLabel}>{t(lang, 'confirmPasswordLabel')}</Text>
              <TextInput
                style={[styles.input, errors.confirmPassword ? styles.inputErr : null]}
                value={confirmPassword}
                onChangeText={(val) => {
                  setConfirmPassword(val);
                  syncFieldError(registerAttempted, 'confirmPassword', password === val, 'errConfirmPassword');
                }}
                secureTextEntry
                placeholder="re-enter password"
                placeholderTextColor="#94A3B8"
              />
              {errors.confirmPassword ? <Text style={styles.errText}>{t(lang, errors.confirmPassword)}</Text> : null}

              <Text style={styles.inputLabel}>{t(lang, 'pincodeLabel')}</Text>
              <View style={styles.pinInputRow}>
                <TextInput
                  style={[styles.input, { flex: 1 }, errors.pincode ? styles.inputErr : null]}
                  value={pincode}
                  onChangeText={(val) => {
                    setPincode(val);
                    syncFieldError(registerAttempted, 'pincode', validatePincode(val), 'errPin');
                  }}
                  keyboardType="number-pad"
                  maxLength={6}
                  placeholder="522408 or 522601"
                  placeholderTextColor="#94A3B8"
                />
                <TouchableOpacity
                  style={styles.detectPinBtn}
                  onPress={async () => {
                    const res = await detectCurrentAddress();
                    if (res.ok && res.pincode) {
                      setPincode(res.pincode);
                      syncFieldError(registerAttempted, 'pincode', validatePincode(res.pincode), 'errPin');
                    } else {
                      Alert.alert(t(lang, 'appName'), res.error ?? t(lang, 'errPin'));
                    }
                  }}
                >
                  <Ionicons name="locate" size={16} color={COLORS.greenDark} />
                  <Text style={styles.detectPinText}>{t(lang, 'detectPinBtn')}</Text>
                </TouchableOpacity>
              </View>
              {errors.pincode ? <Text style={styles.errText}>{t(lang, errors.pincode)}</Text> : null}
              {pinLookupLabel ? (
                <Text
                  style={[
                    styles.errText,
                    { color: pinLookupLabel.startsWith('✓') ? COLORS.greenDark : COLORS.red },
                  ]}
                >
                  {pinLookupLabel}
                </Text>
              ) : null}

              <Text style={styles.inputLabel}>{t(lang, 'recoveryEmailLabel')}</Text>
              <TextInput
                style={[styles.input, errors.recoveryEmail ? styles.inputErr : null]}
                value={recoveryEmail}
                onChangeText={(val) => {
                  setRecoveryEmail(val);
                  syncFieldError(registerAttempted, 'recoveryEmail', validateOptionalEmail(val), 'errEmail');
                }}
                keyboardType="email-address"
                autoCapitalize="none"
                placeholder="optional@email.com"
                placeholderTextColor="#94A3B8"
              />
              {errors.recoveryEmail ? <Text style={styles.errText}>{t(lang, errors.recoveryEmail)}</Text> : null}

              <TouchableOpacity
                style={styles.consentRow}
                onPress={() => {
                  const nextVal = !consentAccepted;
                  setConsentAccepted(nextVal);
                  syncFieldError(registerAttempted, 'consent', nextVal, 'errConsent');
                }}
                accessibilityRole="checkbox"
              >
                <Ionicons
                  name={consentAccepted ? 'checkbox' : 'square-outline'}
                  size={22}
                  color={consentAccepted ? COLORS.green : COLORS.muted}
                />
                <Text style={styles.consentText}>{t(lang, 'consentText')}</Text>
              </TouchableOpacity>
              {errors.consent ? <Text style={styles.errText}>{t(lang, errors.consent)}</Text> : null}

              <TouchableOpacity style={styles.primaryBtn} onPress={handleRegister} disabled={submitting}>
                <Text style={styles.primaryBtnText}>
                  {submitting ? '...' : t(lang, 'createAccountBtn')}
                </Text>
              </TouchableOpacity>

              <Text style={[styles.errText, { color: COLORS.muted, textAlign: 'center', marginTop: 10 }]}>
                {isCloudConfigured(cloudConfig) ? 'Cloud: Supabase Connected' : 'Mode: Local Device'}
              </Text>
            </View>
          </>
        ) : (
          <View style={styles.formCard}>
            {errors.form ? <Text style={styles.formErr}>{t(lang, errors.form)}</Text> : null}

            <Text style={styles.inputLabel}>{t(lang, 'signInIdentifier')}</Text>
            <TextInput
              style={[styles.input, errors.signInId ? styles.inputErr : null]}
              value={signInId}
              onChangeText={(val) => {
                setSignInId(val);
                syncFieldError(signInAttempted, 'signInId', validateRequiredText(val, 4), 'errUsername');
              }}
              autoCapitalize="none"
              placeholder="username or 10-digit phone"
              placeholderTextColor="#94A3B8"
            />
            {errors.signInId ? <Text style={styles.errText}>{t(lang, errors.signInId)}</Text> : null}

            <Text style={styles.inputLabel}>{t(lang, 'passwordLabel')}</Text>
            <TextInput
              style={[styles.input, errors.signInPass ? styles.inputErr : null]}
              value={signInPass}
              onChangeText={(val) => {
                setSignInPass(val);
                syncFieldError(signInAttempted, 'signInPass', validatePassword(val), 'errPassword');
              }}
              secureTextEntry
              placeholder="••••••"
              placeholderTextColor="#94A3B8"
            />
            {errors.signInPass ? <Text style={styles.errText}>{t(lang, errors.signInPass)}</Text> : null}

            <TouchableOpacity style={[styles.primaryBtn, { marginTop: 16 }]} onPress={handleSignIn} disabled={submitting}>
              <Text style={styles.primaryBtnText}>
                {submitting ? '...' : t(lang, 'signInBtn')}
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.forgotLinkBtn}
              onPress={() => {
                setResetMsg('');
                setResetOk(false);
                setResetSent(false);
                setResetCode('');
                setResetCloudNewPass('');
                setForgotOpen(true);
              }}
            >
              <Text style={styles.forgotLinkText}>{t(lang, 'forgotLink')}</Text>
            </TouchableOpacity>
          </View>
        )}
      </ScrollView>

      <Modal visible={forgotOpen} animationType="slide" onRequestClose={() => setForgotOpen(false)}>
        <SafeAreaView style={{ flex: 1, backgroundColor: COLORS.cream }} edges={['top', 'bottom']}>
          <View style={styles.modalHeader}>
            <Text style={styles.modalTitle}>{t(lang, 'forgotTitle')}</Text>
            <TouchableOpacity onPress={() => setForgotOpen(false)}>
              <Ionicons name="close" size={24} color={COLORS.slate} />
            </TouchableOpacity>
          </View>
          <ScrollView contentContainerStyle={styles.container} keyboardShouldPersistTaps="handled">
            <View style={styles.formCard}>
              <Text style={styles.consentText}>{t(lang, 'forgotTip')}</Text>
              {isCloudConfigured(cloudConfig) ? (
                <>
                  <Text style={styles.inputLabel}>{t(lang, 'recoveryEmailLabel')}</Text>
                  <TextInput
                    style={styles.input}
                    value={resetEmail}
                    onChangeText={setResetEmail}
                    keyboardType="email-address"
                    autoCapitalize="none"
                    placeholder={t(lang, 'resetEmailPlaceholder')}
                  />
                  <TouchableOpacity
                    style={styles.primaryBtn}
                    disabled={resetBusy}
                    onPress={async () => {
                      setResetBusy(true);
                      try {
                        const res = await requestPasswordReset({ email: resetEmail });
                        setResetOk(res.ok);
                        setResetSent(res.ok);
                        setResetMsg(res.message);
                      } finally {
                        setResetBusy(false);
                      }
                    }}
                  >
                    <Text style={styles.primaryBtnText}>{resetBusy ? '...' : t(lang, 'sendResetBtn')}</Text>
                  </TouchableOpacity>
                  {resetSent ? (
                    <>
                      <Text style={[styles.inputLabel, { marginTop: 14 }]}>{t(lang, 'resetCodeLabel')}</Text>
                      <TextInput
                        style={styles.input}
                        value={resetCode}
                        onChangeText={setResetCode}
                        keyboardType="number-pad"
                        maxLength={6}
                        placeholder="6-digit code"
                      />
                      <Text style={styles.inputLabel}>{t(lang, 'resetNewPassLabel')}</Text>
                      <TextInput
                        style={styles.input}
                        value={resetCloudNewPass}
                        onChangeText={setResetCloudNewPass}
                        secureTextEntry
                        placeholder="min 6 characters"
                      />
                      <TouchableOpacity
                        style={styles.primaryBtn}
                        disabled={resetBusy}
                        onPress={async () => {
                          setResetBusy(true);
                          try {
                            const res = await confirmPasswordResetOtp({
                              email: resetEmail,
                              code: resetCode,
                              newPassword: resetCloudNewPass,
                            });
                            setResetOk(res.ok);
                            setResetMsg(res.message);
                            if (res.ok) {
                              setResetSent(false);
                              setResetCode('');
                              setResetCloudNewPass('');
                            }
                          } finally {
                            setResetBusy(false);
                          }
                        }}
                      >
                        <Text style={styles.primaryBtnText}>{resetBusy ? '...' : t(lang, 'verifyResetBtn')}</Text>
                      </TouchableOpacity>
                    </>
                  ) : null}
                </>
              ) : (
                <>
                  <Text style={styles.inputLabel}>{t(lang, 'phoneLabel')}</Text>
                  <TextInput
                    style={styles.input}
                    value={resetPhone}
                    onChangeText={setResetPhone}
                    keyboardType="phone-pad"
                    maxLength={10}
                    placeholder="10-digit mobile"
                  />
                  <Text style={styles.inputLabel}>{t(lang, 'usernameLabel')}</Text>
                  <TextInput
                    style={styles.input}
                    value={resetUser}
                    onChangeText={setResetUser}
                    autoCapitalize="none"
                    placeholder="username"
                  />
                  <Text style={styles.inputLabel}>{t(lang, 'passwordLabel')}</Text>
                  <TextInput
                    style={styles.input}
                    value={resetNewPass}
                    onChangeText={setResetNewPass}
                    secureTextEntry
                    placeholder="New password (min 6 chars)"
                  />
                  <TouchableOpacity
                    style={styles.primaryBtn}
                    disabled={resetBusy}
                    onPress={async () => {
                      setResetBusy(true);
                      try {
                        const res = await requestPasswordReset({
                          phone: resetPhone,
                          username: resetUser,
                          newPassword: resetNewPass,
                        });
                        setResetOk(res.ok);
                        setResetMsg(res.message);
                      } finally {
                        setResetBusy(false);
                      }
                    }}
                  >
                    <Text style={styles.primaryBtnText}>{resetBusy ? '...' : t(lang, 'sendResetBtn')}</Text>
                  </TouchableOpacity>
                </>
              )}
              {resetMsg ? (
                <Text style={[styles.errText, { color: resetOk ? COLORS.greenDark : COLORS.red, marginTop: 10 }]}>
                  {resetMsg}
                </Text>
              ) : null}
            </View>
          </ScrollView>
        </SafeAreaView>
      </Modal>
    </KeyboardAvoidingView>
  );
};

const styles = StyleSheet.create({
  container: { padding: 20, paddingBottom: 40 },
  heroCard: { alignItems: 'center', marginTop: 4, marginBottom: 14 },
  logo: { width: 84, height: 84, borderRadius: 22, marginBottom: 8 },
  title: { fontSize: 25, fontWeight: '800', color: COLORS.slate, textAlign: 'center' },
  subtitle: { fontSize: 13, color: COLORS.green, fontWeight: '600', marginTop: 3, textAlign: 'center' },
  sectionLabel: { fontSize: 12.5, fontWeight: '700', color: COLORS.muted, marginBottom: 8 },
  langRow: { flexDirection: 'row', gap: 10, marginBottom: 14 },
  langBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 11,
    borderRadius: RADII.pill,
    borderWidth: 1.5,
    borderColor: COLORS.border,
    backgroundColor: COLORS.white,
  },
  langBtnActive: { backgroundColor: COLORS.green, borderColor: COLORS.green },
  langBtnText: { fontSize: 15, fontWeight: '700', color: COLORS.slate },
  langBtnTextActive: { color: COLORS.white },
  modeTabs: {
    flexDirection: 'row',
    backgroundColor: '#E2E8F0',
    borderRadius: RADII.pill,
    padding: 4,
    marginBottom: 14,
  },
  modeTab: { flex: 1, paddingVertical: 10, borderRadius: RADII.pill, alignItems: 'center' },
  modeTabActive: { backgroundColor: COLORS.white },
  modeTabText: { fontSize: 14, fontWeight: '700', color: COLORS.muted },
  modeTabTextActive: { color: COLORS.greenDark },
  roleCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: COLORS.white,
    borderRadius: RADII.md,
    padding: 13,
    borderWidth: 1.5,
    borderColor: COLORS.border,
    marginBottom: 10,
  },
  roleCardActive: { borderColor: COLORS.green, backgroundColor: COLORS.greenLight },
  roleIconWrap: { width: 44, height: 44, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  roleTitle: { fontSize: 15.5, fontWeight: '800', color: COLORS.slate },
  roleSub: { fontSize: 12, color: COLORS.muted, marginTop: 2 },
  formCard: {
    backgroundColor: COLORS.white,
    borderRadius: RADII.md,
    padding: 16,
    borderWidth: 1,
    borderColor: COLORS.border,
    marginTop: 4,
  },
  inputLabel: { fontSize: 12.5, fontWeight: '700', color: COLORS.slate, marginBottom: 4, marginTop: 9 },
  input: {
    backgroundColor: COLORS.cream,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: RADII.sm,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14.5,
    color: COLORS.slate,
  },
  inputErr: { borderColor: COLORS.red },
  errText: { color: COLORS.red, fontSize: 11.5, fontWeight: '600', marginTop: 3 },
  formErr: {
    backgroundColor: COLORS.redLight,
    color: COLORS.red,
    padding: 10,
    borderRadius: RADII.sm,
    fontSize: 12.5,
    fontWeight: '700',
    marginBottom: 8,
  },
  consentRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 10, marginTop: 14, marginBottom: 6 },
  consentText: { flex: 1, fontSize: 12, color: COLORS.muted, lineHeight: 17 },
  primaryBtn: {
    marginTop: 10,
    backgroundColor: COLORS.green,
    paddingVertical: 14,
    borderRadius: RADII.pill,
    alignItems: 'center',
  },
  primaryBtnText: { color: COLORS.white, fontSize: 15.5, fontWeight: '800' },
  pinInputRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  detectPinBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: COLORS.greenLight,
    borderWidth: 1,
    borderColor: COLORS.green,
    paddingHorizontal: 12,
    paddingVertical: 11,
    borderRadius: RADII.sm,
  },
  detectPinText: { fontSize: 12.5, fontWeight: '800', color: COLORS.greenDark },
  forgotLinkBtn: { marginTop: 14, alignItems: 'center' },
  forgotLinkText: { color: COLORS.greenDark, fontSize: 13.5, fontWeight: '700' },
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
});

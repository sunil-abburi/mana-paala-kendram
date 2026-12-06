import React, { useEffect, useState } from 'react';
import {
  Alert,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import * as Speech from 'expo-speech';
import { Ionicons } from '@expo/vector-icons';
import { TopBar } from '../components/TopBar';
import { useApp } from '../context/AppContext';
import { t } from '../i18n/translations';
import { COLORS, RADII } from '../theme';
import { VoiceAssistantReply } from '../types';
import { parseVoiceCommand } from '../utils/voiceAssistant';

interface VoiceAssistantScreenProps {
  onOpenSettings: () => void;
}

export const VoiceAssistantScreen: React.FC<VoiceAssistantScreenProps> = ({ onOpenSettings }) => {
  const {
    lang,
    session,
    vendors,
    subscriptions,
    overrides,
    logs,
    payments,
    getCustomerSubscription,
    getMyVendorProfile,
    requestDailyOverride,
    markDelivery,
  } = useApp();

  const [query, setQuery] = useState('');
  const [reply, setReply] = useState<VoiceAssistantReply | null>(null);
  const [teluguVoice, setTeluguVoice] = useState<Speech.Voice | null>(null);
  const [voicesChecked, setVoicesChecked] = useState(false);

  const role = session?.role ?? 'customer';
  const customerSub = getCustomerSubscription();
  const myVendor = getMyVendorProfile();
  const myVendorSubs = myVendor
    ? subscriptions.filter((s) => s.active && s.vendorId === myVendor.id)
    : [];

  useEffect(() => {
    let mounted = true;
    (async () => {
      try {
        const voices = await Speech.getAvailableVoicesAsync();
        const foundTe =
          voices.find((v) => v.language?.toLowerCase().startsWith('te-in')) ??
          voices.find((v) => v.language?.toLowerCase().startsWith('te')) ??
          null;
        if (mounted) {
          setTeluguVoice(foundTe);
          setVoicesChecked(true);
        }
      } catch {
        if (mounted) setVoicesChecked(true);
      }
    })();
    return () => {
      mounted = false;
    };
  }, []);

  const quickCommands =
    role === 'customer'
      ? lang === 'te'
        ? ['ఈ నెల బిల్లు ఎంత?', 'రేపు పాలు ఆపండి', 'రేపు 1 లీ. అదనపు పాలు కావాలి', '522408 లో గేదె పాలు ఎవరు ఇస్తారు?']
        : ['What is my bill this month?', 'Pause tomorrow milk', 'Add 1L extra tomorrow', 'Find buffalo milk in 522408']
      : lang === 'te'
        ? [
            'ఈ రోజు మొత్తం ఎన్ని లీటర్లు కావాలి?',
            ...(myVendorSubs[0] ? [`${myVendorSubs[0].customerName} కు 1 లీటర్ వేసాను`] : []),
            '522601 లో పాల కేంద్రాలు',
          ]
        : [
            'Today total milk needed?',
            ...(myVendorSubs[0] ? [`Mark 1L delivered to ${myVendorSubs[0].customerName}`] : []),
            'Show vendors in 522601',
          ];

  const speakText = (text: string) => {
    try {
      Speech.stop();
      if (lang === 'te') {
        if (teluguVoice) {
          Speech.speak(text, {
            language: teluguVoice.language || 'te-IN',
            voice: teluguVoice.identifier,
            rate: 0.92,
          });
        } else {
          // Attempt te-IN anyway in case platform TTS downloads dynamically, while banner warns user
          Speech.speak(text, { language: 'te-IN', rate: 0.92 });
        }
      } else {
        Speech.speak(text, { language: 'en-IN', rate: 0.95 });
      }
    } catch {
      // Speech unsupported on current platform
    }
  };

  const runVoiceQuery = (textInput?: string) => {
    const q = (textInput ?? query).trim();
    if (!q) return;
    setQuery(q);
    const res = parseVoiceCommand({
      query: q,
      lang,
      role,
      pincode: session?.pincode ?? '522601',
      customerSub,
      vendorSubs: myVendorSubs,
      vendors,
      overrides,
      logs,
      payments,
    });
    setReply(res);
    speakText(res.spokenText);
  };

  const handleConfirmProposal = () => {
    if (!reply?.proposal) return;
    const p = reply.proposal;
    if (p.kind === 'pause_tomorrow') {
      const res = requestDailyOverride(p.subscriptionId, p.date, 'pause');
      Alert.alert(
        t(lang, 'appName'),
        !res.ok
          ? t(lang, 'cutoffPassed')
          : res.messageKey === 'cutoffPassed'
            ? `${t(lang, 'cutoffPassed')} (${res.effectiveDate})`
            : p.title
      );
    } else if (p.kind === 'extra_tomorrow') {
      const res = requestDailyOverride(p.subscriptionId, p.date, 'extra', p.litres ?? 1);
      Alert.alert(
        t(lang, 'appName'),
        !res.ok
          ? t(lang, 'cutoffPassed')
          : res.messageKey === 'cutoffPassed'
            ? `${t(lang, 'cutoffPassed')} (${res.effectiveDate})`
            : p.title
      );
    } else if (p.kind === 'mark_delivered') {
      const res = markDelivery(p.subscriptionId, p.date, 'delivered', p.litres ?? 1);
      Alert.alert(t(lang, 'appName'), !res.ok && res.locked ? t(lang, 'editLocked') : p.title);
    }
    setReply((prev) => (prev ? { ...prev, proposal: undefined } : null));
  };

  return (
    <View style={styles.screen}>
      <TopBar
        title={t(lang, 'voiceTitle')}
        subtitle={t(lang, 'voiceSubtitle')}
        pincode={session?.pincode}
        onOpenSettings={onOpenSettings}
      />

      <ScrollView contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled">
        {voicesChecked && lang === 'te' && !teluguVoice ? (
          <View style={styles.ttsWarnCard}>
            <Ionicons name="volume-mute" size={20} color={COLORS.amberDark} />
            <Text style={styles.ttsWarnText}>{t(lang, 'teluguVoiceMissing')}</Text>
          </View>
        ) : null}

        <View style={styles.micHero}>
          <TouchableOpacity
            style={styles.micOuter}
            onPress={() => runVoiceQuery(quickCommands[0])}
          >
            <View style={styles.micInner}>
              <Ionicons name="mic" size={34} color={COLORS.white} />
            </View>
          </TouchableOpacity>
          <Text style={styles.micHint}>{t(lang, 'tapSpeakHint')}</Text>
        </View>

        <View style={styles.chipsWrap}>
          {quickCommands.map((cmd) => (
            <TouchableOpacity
              key={cmd}
              style={styles.chip}
              onPress={() => runVoiceQuery(cmd)}
            >
              <Text style={styles.chipText}>{cmd}</Text>
            </TouchableOpacity>
          ))}
        </View>

        <View style={styles.inputRow}>
          <TextInput
            style={styles.input}
            value={query}
            onChangeText={setQuery}
            placeholder={t(lang, 'askPlaceholder')}
            placeholderTextColor="#94A3B8"
            onSubmitEditing={() => runVoiceQuery()}
          />
          <TouchableOpacity style={styles.sendBtn} onPress={() => runVoiceQuery()}>
            <Text style={styles.sendBtnText}>{t(lang, 'sendVoice')}</Text>
          </TouchableOpacity>
        </View>

        {reply ? (
          <View style={[styles.replyCard, reply.blockedReason ? styles.replyBlocked : null]}>
            <View style={styles.replyHeader}>
              <Text style={styles.replyTitle}>{reply.cardTitle}</Text>
              <TouchableOpacity
                style={styles.speakBtn}
                onPress={() => speakText(reply.spokenText)}
              >
                <Ionicons name="volume-high" size={16} color={COLORS.greenDark} />
                <Text style={styles.speakBtnText}>{t(lang, 'speakReply')}</Text>
              </TouchableOpacity>
            </View>
            <Text style={styles.replyBody}>{reply.cardBody}</Text>

            {reply.proposal ? (
              <View style={styles.confirmBox}>
                <Text style={styles.confirmTitle}>{t(lang, 'confirmAction')}</Text>
                <Text style={styles.confirmSub}>{reply.proposal.title}</Text>
                <View style={styles.confirmActions}>
                  <TouchableOpacity style={styles.confirmBtn} onPress={handleConfirmProposal}>
                    <Text style={styles.confirmBtnText}>{t(lang, 'confirmBtn')}</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={styles.cancelBtn}
                    onPress={() => setReply((prev) => (prev ? { ...prev, proposal: undefined } : null))}
                  >
                    <Text style={styles.cancelBtnText}>{t(lang, 'cancelBtn')}</Text>
                  </TouchableOpacity>
                </View>
              </View>
            ) : null}
          </View>
        ) : null}
      </ScrollView>
    </View>
  );
};

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: COLORS.cream },
  body: { padding: 16, paddingBottom: 32, gap: 14 },
  ttsWarnCard: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
    backgroundColor: COLORS.amberLight,
    borderWidth: 1,
    borderColor: COLORS.amber,
    borderRadius: RADII.md,
    padding: 12,
  },
  ttsWarnText: { flex: 1, fontSize: 12.5, color: COLORS.amberDark, fontWeight: '600', lineHeight: 18 },
  micHero: { alignItems: 'center', marginTop: 6 },
  micOuter: {
    width: 96,
    height: 96,
    borderRadius: 48,
    backgroundColor: COLORS.greenLight,
    borderWidth: 3,
    borderColor: COLORS.amberLight,
    alignItems: 'center',
    justifyContent: 'center',
  },
  micInner: {
    width: 72,
    height: 72,
    borderRadius: 36,
    backgroundColor: COLORS.green,
    alignItems: 'center',
    justifyContent: 'center',
  },
  micHint: { fontSize: 13, fontWeight: '700', color: COLORS.muted, marginTop: 10, textAlign: 'center' },
  chipsWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: {
    backgroundColor: COLORS.white,
    borderWidth: 1,
    borderColor: COLORS.green,
    borderRadius: RADII.pill,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  chipText: { fontSize: 12.5, fontWeight: '700', color: COLORS.greenDark },
  inputRow: { flexDirection: 'row', gap: 8 },
  input: {
    flex: 1,
    backgroundColor: COLORS.white,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: RADII.pill,
    paddingHorizontal: 14,
    paddingVertical: 11,
    fontSize: 14,
    color: COLORS.slate,
  },
  sendBtn: {
    backgroundColor: COLORS.green,
    paddingHorizontal: 18,
    borderRadius: RADII.pill,
    justifyContent: 'center',
  },
  sendBtnText: { color: COLORS.white, fontSize: 14, fontWeight: '800' },
  replyCard: {
    backgroundColor: COLORS.white,
    borderRadius: RADII.md,
    padding: 16,
    borderWidth: 1.5,
    borderColor: COLORS.green,
  },
  replyBlocked: { borderColor: COLORS.amber },
  replyHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 },
  replyTitle: { fontSize: 16, fontWeight: '800', color: COLORS.slate, flex: 1 },
  speakBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: COLORS.greenLight,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: RADII.pill,
  },
  speakBtnText: { fontSize: 12, fontWeight: '700', color: COLORS.greenDark },
  replyBody: { fontSize: 14, color: COLORS.muted, lineHeight: 20 },
  confirmBox: {
    marginTop: 14,
    backgroundColor: COLORS.cream,
    borderRadius: RADII.sm,
    padding: 12,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  confirmTitle: { fontSize: 13, fontWeight: '800', color: COLORS.greenDark },
  confirmSub: { fontSize: 14.5, fontWeight: '700', color: COLORS.slate, marginTop: 4 },
  confirmActions: { flexDirection: 'row', gap: 10, marginTop: 12 },
  confirmBtn: {
    flex: 1,
    backgroundColor: COLORS.green,
    paddingVertical: 11,
    borderRadius: RADII.pill,
    alignItems: 'center',
  },
  confirmBtnText: { color: COLORS.white, fontSize: 14, fontWeight: '800' },
  cancelBtn: {
    flex: 1,
    backgroundColor: '#E2E8F0',
    paddingVertical: 11,
    borderRadius: RADII.pill,
    alignItems: 'center',
  },
  cancelBtnText: { color: COLORS.slate, fontSize: 14, fontWeight: '700' },
});

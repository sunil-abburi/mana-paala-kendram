import React from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useApp } from '../context/AppContext';
import { COLORS, RADII } from '../theme';
import { t } from '../i18n/translations';

interface TopBarProps {
  title: string;
  subtitle?: string;
  pincode?: string;
  onOpenSettings?: () => void;
}

export const TopBar: React.FC<TopBarProps> = ({ title, subtitle, pincode, onOpenSettings }) => {
  const { lang, setLanguage } = useApp();

  return (
    <View style={styles.header}>
      <View style={styles.topRow}>
        <View style={styles.brandRow}>
          <Ionicons name="water" size={18} color={COLORS.amberLight} />
          <Text style={styles.brandText} numberOfLines={1}>
            {t(lang, 'appName')}
          </Text>
        </View>

        <View style={styles.rightActions}>
          <TouchableOpacity
            accessibilityRole="button"
            onPress={() => setLanguage(lang === 'te' ? 'en' : 'te')}
            style={styles.langPill}
          >
            <Text style={styles.langText}>{lang === 'te' ? 'తెలుగు / EN' : 'EN / తెలుగు'}</Text>
          </TouchableOpacity>

          {onOpenSettings ? (
            <TouchableOpacity
              accessibilityRole="button"
              accessibilityLabel="Settings"
              onPress={onOpenSettings}
              style={styles.settingsBtn}
            >
              <Ionicons name="settings-outline" size={20} color={COLORS.white} />
            </TouchableOpacity>
          ) : null}
        </View>
      </View>

      <View style={styles.bottomRow}>
        <View style={styles.titleCol}>
          <Text style={styles.title}>{title}</Text>
          {subtitle ? (
            <Text style={styles.subtitle} numberOfLines={2}>
              {subtitle}
            </Text>
          ) : null}
        </View>
        {pincode ? (
          <View style={styles.pinBadge}>
            <Ionicons name="location" size={12} color={COLORS.white} />
            <Text style={styles.pinText}>{pincode}</Text>
          </View>
        ) : null}
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  header: {
    backgroundColor: COLORS.green,
    paddingHorizontal: 16,
    paddingTop: 12,
    paddingBottom: 16,
    borderBottomLeftRadius: RADII.lg,
    borderBottomRightRadius: RADII.lg,
  },
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    marginBottom: 10,
  },
  brandRow: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  brandText: {
    color: COLORS.greenLight,
    fontSize: 13,
    fontWeight: '700',
    flexShrink: 1,
  },
  rightActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    flexShrink: 0,
  },
  langPill: {
    backgroundColor: 'rgba(255,255,255,0.16)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.5)',
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: RADII.pill,
  },
  langText: {
    color: COLORS.white,
    fontSize: 12,
    fontWeight: '700',
  },
  settingsBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: COLORS.greenDark,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.28)',
  },
  bottomRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  titleCol: {
    flex: 1,
    minWidth: 0,
  },
  title: {
    color: COLORS.white,
    fontSize: 19,
    lineHeight: 25,
    fontWeight: '800',
  },
  subtitle: {
    color: COLORS.greenLight,
    fontSize: 12.5,
    lineHeight: 17,
    marginTop: 2,
  },
  pinBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: COLORS.greenDark,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: RADII.pill,
    flexShrink: 0,
  },
  pinText: {
    color: COLORS.white,
    fontSize: 12,
    fontWeight: '700',
  },
});

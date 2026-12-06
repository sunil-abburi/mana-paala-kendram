import React, { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Alert, Platform, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import * as Updates from 'expo-updates';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { AppProvider, useApp } from './src/context/AppContext';
import { t } from './src/i18n/translations';
import { COLORS } from './src/theme';
import { WelcomeScreen } from './src/screens/WelcomeScreen';
import { CustomerHomeScreen } from './src/screens/CustomerHomeScreen';
import { VendorRouteScreen } from './src/screens/VendorRouteScreen';
import { VoiceAssistantScreen } from './src/screens/VoiceAssistantScreen';
import { DiscoveryAndBillsScreen } from './src/screens/DiscoveryAndBillsScreen';
import { SettingsModal } from './src/screens/SettingsModal';
import { initNotifications } from './src/services/notifications';

type TabKey = 'main' | 'voice' | 'discovery';

const MainShell: React.FC = () => {
  const { loading, session, lang } = useApp();
  const [tab, setTab] = useState<TabKey>('main');
  const [settingsOpen, setSettingsOpen] = useState(false);
  const langRef = useRef(lang);
  langRef.current = lang;
  const updateCheckedRef = useRef(false);

  useEffect(() => {
    initNotifications();
  }, []);

  useEffect(() => {
    if (loading || updateCheckedRef.current) return;
    updateCheckedRef.current = true;
    if (!__DEV__ && Platform.OS !== 'web' && Updates.isEnabled) {
      (async () => {
        try {
          const check = await Updates.checkForUpdateAsync();
          if (!check.isAvailable) return;
          const fetched = await Updates.fetchUpdateAsync();
          if (!fetched.isNew) return;
          const activeLang = langRef.current;
          Alert.alert(
            activeLang === 'te' ? 'కొత్త అప్‌డేట్ అందుబాటులో ఉంది' : 'Update Available',
            activeLang === 'te'
              ? 'తాజా వెర్షన్ డౌన్‌లోడ్ అయింది. ఇప్పుడే అప్‌డేట్ చేయడానికి రీస్టార్ట్ చేయండి.'
              : 'A newer version of Mana Paala Kendram is ready. Restart now to apply it.',
            [
              { text: activeLang === 'te' ? 'తర్వాత' : 'Later', style: 'cancel' },
              {
                text: activeLang === 'te' ? 'ఇప్పుడే రీస్టార్ట్' : 'Restart Now',
                onPress: () => {
                  Updates.reloadAsync().catch(() => {});
                },
              },
            ]
          );
        } catch {
          // Offline launches or temporary update server errors must never disrupt usage
        }
      })();
    }
  }, [loading]);

  if (loading) {
    return (
      <View style={styles.loader}>
        <ActivityIndicator size="large" color={COLORS.green} />
      </View>
    );
  }

  if (!session) {
    return <WelcomeScreen />;
  }

  const isVendor = session.role === 'vendor';

  return (
    <View style={{ flex: 1, backgroundColor: COLORS.cream }}>
      <View style={{ flex: 1 }}>
        {tab === 'main' ? (
          isVendor ? (
            <VendorRouteScreen onOpenSettings={() => setSettingsOpen(true)} />
          ) : (
            <CustomerHomeScreen
              onOpenSettings={() => setSettingsOpen(true)}
              onGoVendors={() => setTab('discovery')}
            />
          )
        ) : tab === 'voice' ? (
          <VoiceAssistantScreen onOpenSettings={() => setSettingsOpen(true)} />
        ) : (
          <DiscoveryAndBillsScreen onOpenSettings={() => setSettingsOpen(true)} />
        )}
      </View>

      <View style={styles.tabBar}>
        <TouchableOpacity style={styles.tabItem} onPress={() => setTab('main')}>
          <Ionicons
            name={isVendor ? 'bicycle' : 'home'}
            size={22}
            color={tab === 'main' ? COLORS.green : COLORS.muted}
          />
          <Text style={[styles.tabLabel, tab === 'main' && styles.tabLabelActive]}>
            {isVendor ? t(lang, 'tabRoute') : t(lang, 'tabHome')}
          </Text>
        </TouchableOpacity>

        <TouchableOpacity style={styles.tabItem} onPress={() => setTab('voice')}>
          <Ionicons
            name="mic"
            size={22}
            color={tab === 'voice' ? COLORS.green : COLORS.muted}
          />
          <Text style={[styles.tabLabel, tab === 'voice' && styles.tabLabelActive]}>
            {t(lang, 'tabVoice')}
          </Text>
        </TouchableOpacity>

        <TouchableOpacity style={styles.tabItem} onPress={() => setTab('discovery')}>
          <Ionicons
            name="storefront"
            size={22}
            color={tab === 'discovery' ? COLORS.green : COLORS.muted}
          />
          <Text style={[styles.tabLabel, tab === 'discovery' && styles.tabLabelActive]}>
            {t(lang, 'tabBills')}
          </Text>
        </TouchableOpacity>
      </View>

      <SettingsModal visible={settingsOpen} onClose={() => setSettingsOpen(false)} />
    </View>
  );
};

export default function App() {
  return (
    <SafeAreaProvider>
      <AppProvider>
        <SafeAreaView style={styles.safe} edges={['top', 'bottom']}>
          <StatusBar style="dark" />
          <MainShell />
        </SafeAreaView>
      </AppProvider>
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: COLORS.cream },
  loader: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: COLORS.cream },
  tabBar: {
    flexDirection: 'row',
    backgroundColor: COLORS.white,
    borderTopWidth: 1,
    borderTopColor: COLORS.border,
    paddingVertical: 8,
  },
  tabItem: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 3 },
  tabLabel: { fontSize: 11.5, fontWeight: '700', color: COLORS.muted },
  tabLabelActive: { color: COLORS.green },
});

import React, { useEffect, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { StatusBar } from 'expo-status-bar';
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

  useEffect(() => {
    initNotifications();
  }, []);

  if (loading) {
    return (
      <View style={styles.loader}>
        <ActivityIndicator size="large" color={COLORS.green} />
      </View>
    );
  }

  if (!session) {
    return (
      <>
        <WelcomeScreen onOpenSettings={() => setSettingsOpen(true)} />
        <SettingsModal visible={settingsOpen} onClose={() => setSettingsOpen(false)} />
      </>
    );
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

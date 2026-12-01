import { useEffect, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { useDashboard } from './src/useDashboard';
import { DEFAULT_SETTINGS, loadSettings, saveSettings } from './src/settings';
import DevicesScreen from './src/screens/DevicesScreen';
import SolarScreen from './src/screens/SolarScreen';
import RobotScreen from './src/screens/RobotScreen';
import SettingsScreen from './src/screens/SettingsScreen';
import { colors } from './src/theme';

const TABS = [
  { key: 'devices', label: 'Devices', icon: '▦' },
  { key: 'solar', label: 'Solar', icon: '☀' },
  { key: 'robot', label: 'Robot', icon: '◉' },
  { key: 'settings', label: 'Settings', icon: '⚙' },
];

export default function App() {
  const [settings, setSettings] = useState(DEFAULT_SETTINGS);
  const [loaded, setLoaded] = useState(false);
  const [tab, setTab] = useState('devices');
  const { state, connected, error, sendCommand, testConnection } = useDashboard(settings.serverUrl, settings.apiKey);

  useEffect(() => {
    loadSettings().then((s) => {
      setSettings(s);
      setLoaded(true);
      if (!s.serverUrl) setTab('settings');           // first launch: ask for the server address
    });
  }, []);

  const onSave = async (s) => {
    await saveSettings(s);
    setSettings(s);
  };

  const props = { state, connected, error, sendCommand };
  let screen = null;
  if (loaded) {
    if (tab === 'devices') screen = <DevicesScreen {...props} onOpen={setTab} />;
    if (tab === 'solar') screen = <SolarScreen {...props} />;
    if (tab === 'robot') screen = <RobotScreen {...props} />;
    if (tab === 'settings') {
      screen = <SettingsScreen settings={settings} onSave={onSave} connected={connected} testConnection={testConnection} />;
    }
  }

  return (
    <SafeAreaProvider>
      <SafeAreaView style={{ flex: 1, backgroundColor: colors.bg }} edges={['top', 'left', 'right']}>
        <StatusBar style="dark" />
        <View style={{ flex: 1 }}>{screen}</View>
      </SafeAreaView>
      <SafeAreaView edges={['bottom']} style={{ backgroundColor: '#fff', borderTopWidth: 1, borderTopColor: colors.border }}>
        <View style={{ flexDirection: 'row' }}>
          {TABS.map((t) => {
            const active = t.key === tab;
            return (
              <Pressable
                key={t.key}
                accessibilityRole="tab"
                accessibilityState={{ selected: active }}
                onPress={() => setTab(t.key)}
                style={{ flex: 1, alignItems: 'center', paddingVertical: 8 }}
              >
                <Text style={{ fontSize: 20, color: active ? colors.primary : colors.muted }}>{t.icon}</Text>
                <Text style={{ fontSize: 12, fontWeight: active ? '700' : '500', color: active ? colors.primary : colors.muted }}>
                  {t.label}
                </Text>
              </Pressable>
            );
          })}
        </View>
      </SafeAreaView>
    </SafeAreaProvider>
  );
}

// Remembers the server address and API key on the phone.
import AsyncStorage from '@react-native-async-storage/async-storage';

const KEY = 'iot-dashboard-settings';
export const DEFAULT_SETTINGS = { serverUrl: '', apiKey: '' };

export async function loadSettings() {
  try {
    const raw = await AsyncStorage.getItem(KEY);
    return raw ? { ...DEFAULT_SETTINGS, ...JSON.parse(raw) } : DEFAULT_SETTINGS;
  } catch {
    return DEFAULT_SETTINGS;
  }
}

export async function saveSettings(settings) {
  await AsyncStorage.setItem(KEY, JSON.stringify(settings));
}

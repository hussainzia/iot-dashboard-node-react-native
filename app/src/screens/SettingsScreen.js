import { useEffect, useState } from 'react';
import { ScrollView, Text, TextInput, View } from 'react-native';
import { Button, StatusDot } from '../components';
import { normalizeServerUrl } from '../logic';
import { colors, ui } from '../theme';

export default function SettingsScreen({ settings, onSave, connected, testConnection }) {
  const [url, setUrl] = useState(settings.serverUrl);
  const [key, setKey] = useState(settings.apiKey);
  const [result, setResult] = useState('');

  useEffect(() => { setUrl(settings.serverUrl); setKey(settings.apiKey); }, [settings]);

  const save = async () => {
    const serverUrl = normalizeServerUrl(url);
    setUrl(serverUrl);
    await onSave({ serverUrl, apiKey: key.trim() });
    setResult('Saved. Connecting…');
  };

  const test = async () => {
    try {
      const h = await testConnection();
      setResult(`Server OK · ${h.devices} device(s)`);
    } catch (e) {
      setResult(`Failed: ${e.message}`);
    }
  };

  return (
    <ScrollView contentContainerStyle={ui.screen} keyboardShouldPersistTaps="handled">
      <Text style={ui.title}>Settings</Text>
      <View style={ui.row}>
        <StatusDot online={connected} />
        <Text style={ui.subtitle}>{connected ? 'Connected' : 'Not connected'}</Text>
      </View>

      <View style={ui.card}>
        <Text style={ui.label}>Server address</Text>
        <TextInput
          style={ui.input}
          value={url}
          onChangeText={setUrl}
          placeholder="192.168.1.20:4000"
          placeholderTextColor={colors.muted}
          autoCapitalize="none"
          autoCorrect={false}
          keyboardType="url"
        />
        <Text style={ui.label}>API key (optional)</Text>
        <TextInput
          style={ui.input}
          value={key}
          onChangeText={setKey}
          placeholder="only if the server sets API_KEY"
          placeholderTextColor={colors.muted}
          autoCapitalize="none"
          autoCorrect={false}
          secureTextEntry
        />
        <View style={ui.row}>
          <Button title="Save" style={{ flex: 1 }} onPress={save} />
          <Button title="Test" style={{ flex: 1 }} color={colors.muted} onPress={test} disabled={!settings.serverUrl} />
        </View>
        {result ? <Text style={ui.subtitle}>{result}</Text> : null}
      </View>

      <View style={ui.card}>
        <Text style={ui.cardTitle}>How to connect</Text>
        <Text style={ui.subtitle}>1. On your computer, run the server: cd server, then npm start.</Text>
        <Text style={ui.subtitle}>2. It prints an address such as http://192.168.1.20:4000. Type it above.</Text>
        <Text style={ui.subtitle}>3. Phone and computer must be on the same Wi-Fi network.</Text>
        <Text style={ui.subtitle}>4. No hardware yet? Run npm run simulate to create demo devices.</Text>
      </View>
    </ScrollView>
  );
}

import { ScrollView, Text, View } from 'react-native';
import { Button, EmptyState, LineChart, Stat, StatusDot } from '../components';
import { firstOfType, sunOffset } from '../logic';
import { colors, ui } from '../theme';

function LdrGrid({ l }) {
  const cells = [['TL', l.tl], ['TR', l.tr], ['BL', l.bl], ['BR', l.br]];
  const max = Math.max(1, ...cells.map(([, v]) => v || 0));
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', width: 150, gap: 6 }}>
      {cells.map(([name, v]) => {
        const a = (v || 0) / max;
        return (
          <View
            key={name}
            style={{
              width: 72, height: 52, borderRadius: 8, alignItems: 'center', justifyContent: 'center',
              backgroundColor: `rgba(245, 158, 11, ${0.15 + 0.75 * a})`,
            }}
          >
            <Text style={{ fontWeight: '700', color: colors.text }}>{name}</Text>
            <Text style={{ color: colors.text, fontSize: 12 }}>{v ?? '–'}</Text>
          </View>
        );
      })}
    </View>
  );
}

export default function SolarScreen({ state, sendCommand }) {
  const dev = firstOfType(state, 'solar-tracker');
  if (!dev) {
    return (
      <ScrollView contentContainerStyle={ui.screen}>
        <Text style={ui.title}>Solar tracker</Text>
        <EmptyState title="No solar tracker" text="Run the serial bridge with the tracker plugged in, or start the simulator." />
      </ScrollView>
    );
  }
  const l = dev.latest || {};
  const history = state.history[dev.id] || [];
  const off = sunOffset(l);

  return (
    <ScrollView contentContainerStyle={ui.screen}>
      <Text style={ui.title}>Solar tracker</Text>
      <View style={ui.row}>
        <StatusDot online={dev.online} />
        <Text style={ui.subtitle}>
          {dev.name} · {l.parked ? 'parked (Track sun to resume)' : l.night ? 'parked for the night' : 'tracking the sun'}
        </Text>
      </View>

      <View style={ui.card}>
        <Text style={ui.label}>Panel voltage</Text>
        <Text style={[ui.value, { fontSize: 40, color: l.night ? colors.muted : colors.solar }]}>
          {l.voltage != null ? l.voltage.toFixed(2) : '–'}
          <Text style={{ fontSize: 20, color: colors.muted }}> V</Text>
        </Text>
        <LineChart values={history.map((p) => p.voltage)} color={colors.solar} unit="V" />
      </View>

      <View style={ui.card}>
        <Text style={ui.cardTitle}>Position</Text>
        <View style={ui.row}>
          <Stat label="Pan" value={l.pan} unit="°" />
          <Stat label="Tilt" value={l.tilt} unit="°" />
          <Stat label="Mode" value={l.parked ? 'Parked' : l.night ? 'Night' : 'Tracking'} />
        </View>
      </View>

      <View style={ui.card}>
        <Text style={ui.cardTitle}>Light sensors</Text>
        <View style={[ui.row, { alignItems: 'flex-start', gap: 16 }]}>
          <LdrGrid l={l} />
          <View style={{ flex: 1, gap: 6 }}>
            <Text style={ui.subtitle}>Up / down balance: {off.vertical > 0 ? '+' : ''}{off.vertical} %</Text>
            <Text style={ui.subtitle}>Left / right balance: {off.horizontal > 0 ? '+' : ''}{off.horizontal} %</Text>
            <Text style={ui.subtitle}>Values near 0 % mean the panel faces the sun.</Text>
          </View>
        </View>
      </View>

      <View style={ui.row}>
        <Button title="Track sun" style={{ flex: 1 }} onPress={() => sendCommand(dev.id, 'auto')} />
        <Button title="Park flat" style={{ flex: 1 }} color={colors.muted} onPress={() => sendCommand(dev.id, 'park')} />
      </View>
    </ScrollView>
  );
}

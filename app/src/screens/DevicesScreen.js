import { Pressable, ScrollView, Text, View } from 'react-native';
import { EmptyState, StatusDot } from '../components';
import { timeAgo } from '../logic';
import { colors, ui } from '../theme';

const TYPE_INFO = {
  'solar-tracker': { label: 'Solar tracker', tab: 'solar', color: colors.solar },
  'robot-car': { label: 'Robot car', tab: 'robot', color: colors.primary },
  generic: { label: 'Device', tab: null, color: colors.muted },
};

function headline(d) {
  const l = d.latest || {};
  if (d.type === 'solar-tracker' && l.voltage != null) return `${l.voltage.toFixed(2)} V${l.night ? ' · night' : ''}`;
  if (d.type === 'robot-car' && l.state) return `${l.state} · ${l.battery ?? '–'} % battery`;
  return `${Object.keys(l).filter((k) => k !== 't').length} values`;
}

export default function DevicesScreen({ state, connected, error, onOpen }) {
  const devices = Object.values(state.devices).sort((a, b) => a.name.localeCompare(b.name));
  const online = devices.filter((d) => d.online).length;
  return (
    <ScrollView contentContainerStyle={ui.screen}>
      <Text style={ui.title}>Devices</Text>
      <View style={ui.row}>
        <StatusDot online={connected} />
        <Text style={ui.subtitle}>
          {connected ? `Server connected · ${online} of ${devices.length} online` : 'Not connected to the server'}
        </Text>
      </View>
      {error ? <Text style={ui.error}>{error}</Text> : null}

      {devices.length === 0 ? (
        <EmptyState
          title="No devices yet"
          text={connected
            ? 'Start the simulator (npm run simulate) or connect a real device.'
            : 'Set the server address in Settings.'}
        />
      ) : null}

      {devices.map((d) => {
        const info = TYPE_INFO[d.type] || TYPE_INFO.generic;
        return (
          <Pressable
            key={d.id}
            accessibilityRole="button"
            onPress={() => info.tab && onOpen(info.tab)}
            style={({ pressed }) => [ui.card, { opacity: pressed ? 0.8 : 1, borderLeftWidth: 4, borderLeftColor: info.color }]}
          >
            <View style={[ui.row, { justifyContent: 'space-between' }]}>
              <Text style={ui.cardTitle}>{d.name}</Text>
              <View style={ui.row}>
                <StatusDot online={d.online} />
                <Text style={ui.subtitle}>{d.online ? 'online' : 'offline'}</Text>
              </View>
            </View>
            <Text style={ui.subtitle}>{info.label} · last seen {timeAgo(d.lastSeen)}</Text>
            <Text style={[ui.value, { fontSize: 18 }]}>{headline(d)}</Text>
          </Pressable>
        );
      })}
    </ScrollView>
  );
}

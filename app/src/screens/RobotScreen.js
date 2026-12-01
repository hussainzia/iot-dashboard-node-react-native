import { useEffect, useRef } from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';
import { Button, EmptyState, LineChart, Stat, StatusDot } from '../components';
import { firstOfType } from '../logic';
import { colors, ui } from '../theme';

// Hold a direction button to drive; release to stop. The command repeats while
// held so the robot keeps moving, and stops by itself if the phone disconnects.
function DriveButton({ label, command, onDrive, onStop }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={command}
      onPressIn={() => onDrive(command)}
      onPressOut={onStop}
      style={({ pressed }) => ({
        width: 78, height: 78, borderRadius: 18, alignItems: 'center', justifyContent: 'center',
        backgroundColor: pressed ? colors.primaryDark : colors.primary,
      })}
    >
      <Text style={{ color: '#fff', fontSize: 28, fontWeight: '700' }}>{label}</Text>
    </Pressable>
  );
}

export default function RobotScreen({ state, sendCommand }) {
  const dev = firstOfType(state, 'robot-car');
  const repeat = useRef(null);

  useEffect(() => () => clearInterval(repeat.current), []);

  if (!dev) {
    return (
      <ScrollView contentContainerStyle={ui.screen}>
        <Text style={ui.title}>Robot car</Text>
        <EmptyState title="No robot car" text="Start the simulator, or run the robot client on the Raspberry Pi." />
      </ScrollView>
    );
  }

  const l = dev.latest || {};
  const history = state.history[dev.id] || [];

  const drive = (command) => {
    clearInterval(repeat.current);
    sendCommand(dev.id, command);
    repeat.current = setInterval(() => sendCommand(dev.id, command), 400);
  };
  const stop = () => {
    clearInterval(repeat.current);
    sendCommand(dev.id, 'stop');
  };
  const setSpeed = (v) => sendCommand(dev.id, 'speed', { value: Math.max(0, Math.min(100, v)) });

  return (
    <ScrollView contentContainerStyle={ui.screen}>
      <Text style={ui.title}>Robot car</Text>
      <View style={ui.row}>
        <StatusDot online={dev.online} />
        <Text style={ui.subtitle}>{dev.name} · {l.mode || 'manual'} mode</Text>
      </View>

      <View style={ui.card}>
        <View style={ui.row}>
          <Stat label="State" value={l.state} />
          <Stat label="Obstacle" value={l.distance} unit="cm" color={l.distance != null && l.distance < 20 ? colors.danger : undefined} />
        </View>
        <View style={ui.row}>
          <Stat label="Battery" value={l.battery} unit="%" color={l.battery != null && l.battery < 20 ? colors.danger : undefined} />
          <Stat label="Speed" value={l.speed} unit="%" />
        </View>
      </View>

      <View style={[ui.card, { alignItems: 'center' }]}>
        <Text style={ui.cardTitle}>Drive (hold a button)</Text>
        <DriveButton label="▲" command="forward" onDrive={drive} onStop={stop} />
        <View style={[ui.row, { gap: 12 }]}>
          <DriveButton label="◀" command="left" onDrive={drive} onStop={stop} />
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="stop"
            onPress={stop}
            style={{ width: 78, height: 78, borderRadius: 39, backgroundColor: colors.danger, alignItems: 'center', justifyContent: 'center' }}
          >
            <Text style={{ color: '#fff', fontWeight: '800' }}>STOP</Text>
          </Pressable>
          <DriveButton label="▶" command="right" onDrive={drive} onStop={stop} />
        </View>
        <DriveButton label="▼" command="backward" onDrive={drive} onStop={stop} />
      </View>

      <View style={ui.card}>
        <Text style={ui.cardTitle}>Speed {l.speed ?? '–'} %</Text>
        <View style={ui.row}>
          <Button title="– 10" style={{ flex: 1 }} color={colors.muted} onPress={() => setSpeed((l.speed ?? 60) - 10)} />
          <Button title="+ 10" style={{ flex: 1 }} onPress={() => setSpeed((l.speed ?? 60) + 10)} />
        </View>
        <Text style={ui.cardTitle}>Mode</Text>
        <View style={ui.row}>
          {['manual', 'follow', 'avoid'].map((m) => (
            <Button
              key={m}
              title={m}
              style={{ flex: 1 }}
              color={l.mode === m ? colors.primary : colors.muted}
              onPress={() => sendCommand(dev.id, 'mode', { value: m })}
            />
          ))}
        </View>
      </View>

      <View style={ui.card}>
        <Text style={ui.cardTitle}>Obstacle distance (cm)</Text>
        <LineChart values={history.map((p) => p.distance)} unit="cm" />
      </View>
    </ScrollView>
  );
}

import { Pressable, Text, View } from 'react-native';
import Svg, { Line, Polyline, Text as SvgText } from 'react-native-svg';
import { chartPoints } from './logic';
import { colors, ui } from './theme';

export function StatusDot({ online }) {
  return (
    <View
      accessibilityLabel={online ? 'online' : 'offline'}
      style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: online ? colors.success : colors.muted }}
    />
  );
}

export function Stat({ label, value, unit, color }) {
  return (
    <View style={{ flex: 1, minWidth: 90 }}>
      <Text style={ui.label}>{label}</Text>
      <Text style={[ui.value, color ? { color } : null]}>
        {value ?? '–'}
        {unit && value != null ? <Text style={{ fontSize: 14, color: colors.muted }}> {unit}</Text> : null}
      </Text>
    </View>
  );
}

export function Button({ title, onPress, color = colors.primary, style, disabled }) {
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      disabled={disabled}
      style={({ pressed }) => [ui.button, { backgroundColor: color, opacity: disabled ? 0.4 : pressed ? 0.75 : 1 }, style]}
    >
      <Text style={ui.buttonText}>{title}</Text>
    </Pressable>
  );
}

export function LineChart({ values, width = 320, height = 140, color = colors.primary, unit = '' }) {
  const { points, min, max } = chartPoints(values, width, height, 6);
  return (
    <View>
      <Svg width="100%" height={height} viewBox={`0 0 ${width} ${height}`} preserveAspectRatio="none">
        {[0.25, 0.5, 0.75].map((f) => (
          <Line key={f} x1="0" x2={width} y1={height * f} y2={height * f} stroke={colors.border} strokeWidth="1" />
        ))}
        {points ? <Polyline points={points} fill="none" stroke={color} strokeWidth="2.5" strokeLinejoin="round" /> : null}
        {!points ? (
          <SvgText x={width / 2} y={height / 2} fill={colors.muted} fontSize="13" textAnchor="middle">
            Waiting for data…
          </SvgText>
        ) : null}
      </Svg>
      {points ? (
        <View style={[ui.row, { justifyContent: 'space-between' }]}>
          <Text style={ui.subtitle}>min {min.toFixed(2)} {unit}</Text>
          <Text style={ui.subtitle}>max {max.toFixed(2)} {unit}</Text>
        </View>
      ) : null}
    </View>
  );
}

export function EmptyState({ title, text }) {
  return (
    <View style={[ui.card, { alignItems: 'center', paddingVertical: 28 }]}>
      <Text style={ui.cardTitle}>{title}</Text>
      <Text style={[ui.subtitle, { textAlign: 'center' }]}>{text}</Text>
    </View>
  );
}

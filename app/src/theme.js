import { StyleSheet } from 'react-native';

export const colors = {
  bg: '#f3f5f8',
  card: '#ffffff',
  text: '#1c2430',
  muted: '#6b7685',
  border: '#e2e6ec',
  primary: '#2563eb',
  primaryDark: '#1d4ed8',
  success: '#16a34a',
  danger: '#dc2626',
  warning: '#f59e0b',
  solar: '#f59e0b',
};

export const ui = StyleSheet.create({
  screen: { padding: 16, paddingBottom: 32, gap: 12 },
  title: { fontSize: 24, fontWeight: '700', color: colors.text },
  subtitle: { fontSize: 14, color: colors.muted },
  card: {
    backgroundColor: colors.card, borderRadius: 14, padding: 16,
    borderWidth: 1, borderColor: colors.border, gap: 8,
  },
  cardTitle: { fontSize: 15, fontWeight: '600', color: colors.text },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  label: { fontSize: 12, color: colors.muted, textTransform: 'uppercase', letterSpacing: 0.5 },
  value: { fontSize: 20, fontWeight: '700', color: colors.text },
  button: {
    backgroundColor: colors.primary, borderRadius: 10, paddingVertical: 12, paddingHorizontal: 16, alignItems: 'center',
  },
  buttonText: { color: '#fff', fontWeight: '600', fontSize: 15 },
  input: {
    borderWidth: 1, borderColor: colors.border, borderRadius: 10, padding: 12, fontSize: 16,
    backgroundColor: '#fff', color: colors.text,
  },
  error: { color: colors.danger, fontSize: 13 },
});

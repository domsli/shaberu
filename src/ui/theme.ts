import { StyleSheet } from 'react-native';

export const colors = {
  background: '#ffffff',
  surface: '#f4f4f6',
  text: '#16161a',
  muted: '#6b6b76',
  border: '#e2e2e8',
  accent: '#c2410c',
  accentText: '#ffffff',
  danger: '#b91c1c',
  mined: '#15803d',
};

export const common = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  padded: { padding: 16, gap: 12 },
  heading: { fontSize: 17, fontWeight: '600', color: colors.text },
  body: { fontSize: 15, color: colors.text, lineHeight: 21 },
  muted: { fontSize: 13, color: colors.muted },
  button: {
    backgroundColor: colors.accent,
    borderRadius: 10,
    paddingVertical: 12,
    paddingHorizontal: 16,
    alignItems: 'center',
  },
  buttonText: { color: colors.accentText, fontSize: 16, fontWeight: '600' },
  secondaryButton: {
    borderRadius: 10,
    paddingVertical: 12,
    paddingHorizontal: 16,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: colors.border,
  },
  secondaryButtonText: { color: colors.text, fontSize: 16 },
  separator: { height: StyleSheet.hairlineWidth, backgroundColor: colors.border },
});

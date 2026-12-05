import type { ReactNode } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, TextInput, View, type TextInputProps } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

export const color = {
  text: '#172721', muted: '#51655c', brand: '#125b43', dark: '#123d30', green: '#dff4e6',
  paper: '#f5f7f1', white: '#ffffff', border: '#dbe4db', warning: '#8b510a', amber: '#fff1d4',
  danger: '#9c332c', blush: '#fceae7', blue: '#294f83', sky: '#e8f0fd',
};

export function Page({ label, title, subtitle, children, footerSafe = false }: {
  label: string; title: string; subtitle?: string; children: ReactNode; footerSafe?: boolean;
}) {
  return <SafeAreaView style={styles.page} edges={footerSafe ? ['top', 'bottom'] : ['top']}>
    <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.scroll}>
      <View style={styles.content}>
        <View style={styles.heading}>
          <Text style={styles.eyebrow}>{label.toUpperCase()}</Text>
          <Text accessibilityRole="header" style={styles.title}>{title}</Text>
          {subtitle ? <Body>{subtitle}</Body> : null}
        </View>
        {children}
      </View>
    </ScrollView>
  </SafeAreaView>;
}

export function Card({ children }: { children: ReactNode }) { return <View style={styles.card}>{children}</View>; }
export function SectionTitle({ children }: { children: ReactNode }) {
  return <Text accessibilityRole="header" style={styles.section}>{children}</Text>;
}
export function Body({ children }: { children: ReactNode }) { return <Text style={styles.body}>{children}</Text>; }
export function Row({ children }: { children: ReactNode }) { return <View style={styles.row}>{children}</View>; }

const tones = {
  neutral: [color.paper, color.muted], success: [color.green, color.dark],
  warning: [color.amber, color.warning], error: [color.blush, color.danger], info: [color.sky, color.blue],
} as const;
export type Tone = keyof typeof tones;

export function Notice({ children, tone = 'neutral' }: { children: ReactNode; tone?: Tone }) {
  const [backgroundColor, textColor] = tones[tone];
  return <View accessibilityLiveRegion="polite" style={[styles.notice, { backgroundColor }]}>
    <Text style={[styles.body, { color: textColor }]}>{children}</Text>
  </View>;
}

export function Chip({ label, tone = 'neutral' }: { label: string; tone?: Tone }) {
  const [backgroundColor, textColor] = tones[tone];
  return <View style={[styles.chip, { backgroundColor }]}><Text style={[styles.chipText, { color: textColor }]}>{label}</Text></View>;
}

export function Button({ label, onPress, busy, disabled, variant = 'primary', testID }: {
  label: string; onPress: () => void; busy?: boolean; disabled?: boolean;
  variant?: 'primary' | 'secondary' | 'danger'; testID?: string;
}) {
  const secondary = variant !== 'primary';
  const foreground = variant === 'danger' ? color.danger : secondary ? color.brand : color.white;
  return <Pressable accessibilityRole="button" accessibilityState={{ disabled: !!disabled || !!busy, busy: !!busy }}
    testID={testID} disabled={disabled || busy} onPress={onPress}
    style={({ pressed }) => [styles.button, secondary && styles.secondary, (pressed || disabled || busy) && styles.faded]}>
    {busy ? <ActivityIndicator color={foreground} /> : null}
    <Text style={[styles.buttonText, { color: foreground }]}>{label}</Text>
  </Pressable>;
}

export function Field({ label, hint, warning, ...input }: TextInputProps & { label: string; hint?: string; warning?: boolean }) {
  return <View style={styles.field}>
    <Text style={styles.label}>{label}</Text>
    <TextInput {...input} accessibilityLabel={input.accessibilityLabel ?? label} placeholderTextColor={color.muted}
      style={[styles.input, input.multiline && styles.multiline, warning && styles.warningInput, input.style]} />
    {hint ? <Text style={[styles.hint, warning && { color: color.warning }]}>{hint}</Text> : null}
  </View>;
}

export function Loading({ label = 'Loading…' }: { label?: string }) {
  return <View style={styles.loading} accessibilityLiveRegion="polite"><ActivityIndicator color={color.brand} /><Body>{label}</Body></View>;
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: color.paper },
  scroll: { alignItems: 'center', paddingHorizontal: 20, paddingTop: 26, paddingBottom: 36 },
  content: { width: '100%', maxWidth: 580, gap: 15 },
  heading: { gap: 8, marginBottom: 6 },
  eyebrow: { color: color.brand, fontSize: 12, fontWeight: '800', letterSpacing: 2 },
  title: { color: color.text, fontSize: 35, lineHeight: 40, fontWeight: '800', letterSpacing: -1.4 },
  section: { color: color.text, fontSize: 17, fontWeight: '800' },
  body: { color: color.muted, fontSize: 15, lineHeight: 22 },
  row: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8 },
  card: { backgroundColor: color.white, borderColor: color.border, borderWidth: 1, borderRadius: 19, padding: 16, gap: 12 },
  notice: { borderRadius: 12, paddingHorizontal: 13, paddingVertical: 10 },
  chip: { alignSelf: 'flex-start', borderRadius: 20, paddingVertical: 5, paddingHorizontal: 10 },
  chipText: { fontWeight: '700', fontSize: 12 },
  button: { minHeight: 46, borderRadius: 12, backgroundColor: color.brand, alignItems: 'center', justifyContent: 'center',
    paddingHorizontal: 15, paddingVertical: 10, flexDirection: 'row', gap: 8 },
  secondary: { backgroundColor: color.white, borderColor: color.border, borderWidth: 1 },
  faded: { opacity: 0.6 },
  buttonText: { fontSize: 15, fontWeight: '800', textAlign: 'center' },
  field: { gap: 6 },
  label: { color: color.text, fontSize: 14, fontWeight: '700' },
  input: { minHeight: 46, borderWidth: 1, borderColor: color.border, borderRadius: 11, backgroundColor: color.white,
    color: color.text, paddingHorizontal: 12, paddingVertical: 10, fontSize: 16 },
  multiline: { minHeight: 130, textAlignVertical: 'top' },
  warningInput: { backgroundColor: color.amber, borderColor: '#d9ac61' },
  hint: { color: color.muted, fontSize: 12, lineHeight: 17 },
  loading: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 15 },
});

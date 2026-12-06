import Feather from '@expo/vector-icons/Feather';
import type { ComponentProps, ReactNode } from 'react';
import { ActivityIndicator, Image, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View, type TextInputProps } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

export const color = {
  text: '#142238', muted: '#526277', brand: '#09634f', dark: '#101e32', green: '#daf5ea', mint: '#a4efcf',
  paper: '#f4f7fb', white: '#ffffff', border: '#dce4ed', warning: '#815009', amber: '#fff3d8',
  danger: '#a22b42', blush: '#fff0f3', blue: '#315483', sky: '#edf3ff',
};
export type IconName = ComponentProps<typeof Feather>['name'];
export function Icon({ name, size = 19, tint = color.brand }: { name: IconName; size?: number; tint?: string }) {
  return <Feather name={name} size={size} color={tint} aria-hidden />;
}

export function Page({ label, title, subtitle, children, footerSafe = false, hero = false }: {
  label: string; title: string; subtitle?: string; children: ReactNode; footerSafe?: boolean; hero?: boolean;
}) {
  return <SafeAreaView style={styles.page} edges={footerSafe ? ['top', 'bottom'] : ['top']}>
    <ScrollView keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag"
      automaticallyAdjustKeyboardInsets={Platform.OS === 'ios'} contentContainerStyle={styles.scroll}>
      <View style={styles.content}>
        <View style={[styles.heading, hero && styles.hero]}>
          <View style={styles.brandRow}>
            <Image source={require('../assets/flowy-wordmark.png')} resizeMode="contain" style={[styles.brandLogo, hero && styles.whiteLogo]}
              accessible accessibilityRole="image" accessibilityLabel="Flowy" />
            <Text style={[styles.eyebrow, hero && styles.heroSubtitle]}>{label.toUpperCase()}</Text></View>
          <Text accessibilityRole="header" style={[styles.title, hero && styles.heroBrand]}>{title}</Text>
          {subtitle ? <Text style={[styles.body, hero && styles.heroSubtitle]}>{subtitle}</Text> : null}
        </View>
        {children}
      </View>
    </ScrollView>
  </SafeAreaView>;
}

export function Card({ children, emphasized = false }: { children: ReactNode; emphasized?: boolean }) {
  return <View style={[styles.card, emphasized && styles.emphasized]}>{children}</View>;
}
export function SectionTitle({ children }: { children: ReactNode }) {
  return <Text accessibilityRole="header" style={styles.section}>{children}</Text>;
}
export function Body({ children }: { children: ReactNode }) { return <Text style={styles.body}>{children}</Text>; }
export function Row({ children }: { children: ReactNode }) { return <View style={styles.row}>{children}</View>; }

const tones = {
  neutral: [color.paper, color.muted], success: [color.green, color.brand],
  warning: [color.amber, color.warning], error: [color.blush, color.danger], info: [color.sky, color.blue],
} as const;
const toneIcons = { neutral: 'info', success: 'check-circle', warning: 'alert-triangle', error: 'alert-circle', info: 'info' } as const;
export type Tone = keyof typeof tones;

export function IconBadge({ name, tone = 'info' }: { name: IconName; tone?: Tone }) {
  const [backgroundColor, tint] = tones[tone];
  return <View style={[styles.iconBadge, { backgroundColor }]}><Icon name={name} tint={tint} /></View>;
}

export function Notice({ children, tone = 'neutral' }: { children: ReactNode; tone?: Tone }) {
  const [backgroundColor, textColor] = tones[tone];
  return <View accessibilityRole={tone === 'error' ? 'alert' : undefined} accessibilityLiveRegion="polite" style={[styles.notice, { backgroundColor }]}>
    <Icon name={toneIcons[tone]} tint={textColor} size={17} />
    <Text style={[styles.body, styles.fill, { color: textColor }]}>{children}</Text>
  </View>;
}

export function Chip({ label, tone = 'neutral' }: { label: string; tone?: Tone }) {
  const [backgroundColor, textColor] = tones[tone];
  return <View style={[styles.chip, { backgroundColor }]}><Text style={[styles.chipText, { color: textColor }]}>{label}</Text></View>;
}

export function Button({ label, onPress, busy, disabled, variant = 'primary', testID, icon }: {
  label: string; onPress: () => void; busy?: boolean; disabled?: boolean;
  variant?: 'primary' | 'secondary' | 'danger'; testID?: string; icon?: IconName;
}) {
  const secondary = variant !== 'primary';
  const foreground = variant === 'danger' ? color.danger : secondary ? color.text : color.white;
  return <Pressable accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ disabled: !!disabled || !!busy, busy: !!busy }}
    testID={testID} disabled={disabled || busy} onPress={onPress}
    style={({ pressed }) => [styles.button, secondary && styles.secondary, variant === 'danger' && styles.danger,
      (pressed || disabled || busy) && styles.faded]}>
    {busy ? <ActivityIndicator color={foreground} /> : icon ? <Icon name={icon} tint={foreground} size={17} /> : null}
    <Text style={[styles.buttonText, { color: foreground }]}>{label}</Text>
  </Pressable>;
}

export function ActionTile({ label, detail, icon, onPress, disabled }: {
  label: string; detail: string; icon: IconName; onPress: () => void; disabled?: boolean;
}) {
  return <Pressable accessibilityRole="button" accessibilityLabel={label} accessibilityHint={detail}
    accessibilityState={{ disabled: !!disabled }} disabled={disabled} onPress={onPress}
    style={({ pressed }) => [styles.tile, (pressed || disabled) && styles.faded]}>
    <IconBadge name={icon} /><View style={styles.fill}><Text style={styles.tileLabel}>{label}</Text><Text style={styles.hint}>{detail}</Text></View>
    <Icon name="chevron-right" tint={color.muted} size={17} />
  </Pressable>;
}

export function EmptyState({ icon = 'inbox', title, children }: { icon?: IconName; title: string; children: ReactNode }) {
  return <Card><View style={styles.empty}><IconBadge name={icon} /><SectionTitle>{title}</SectionTitle><Body>{children}</Body></View></Card>;
}

export function Field({ label, hint, warning, ...input }: TextInputProps & { label: string; hint?: string; warning?: boolean }) {
  return <View style={styles.field}>
    <Text style={styles.label}>{label}</Text>
    <TextInput {...input} accessibilityLabel={input.accessibilityLabel ?? label} accessibilityHint={hint}
      selectionColor={color.brand} placeholderTextColor={color.muted}
      style={[styles.input, input.multiline && styles.multiline, warning && styles.warningInput, input.style]} />
    {hint ? <Text style={[styles.hint, warning && { color: color.warning }]}>{hint}</Text> : null}
  </View>;
}

export function Loading({ label = 'Loading…' }: { label?: string }) {
  return <View style={styles.loading} accessibilityLiveRegion="polite"><ActivityIndicator color={color.brand} /><Body>{label}</Body></View>;
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: color.paper },
  scroll: { alignItems: 'center', paddingHorizontal: 16, paddingTop: 20, paddingBottom: 28 },
  content: { width: '100%', maxWidth: 620, gap: 14 },
  heading: { gap: 9, paddingVertical: 4, marginBottom: 2 },
  hero: { paddingHorizontal: 22, paddingVertical: 20, borderRadius: 22, backgroundColor: color.dark, gap: 12 },
  heroBrand: { color: color.white },
  heroSubtitle: { color: '#c9daeb' },
  brandRow: { flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 5 },
  brandLogo: { width: 83, height: 32 },
  whiteLogo: { tintColor: color.white },
  eyebrow: { color: color.brand, fontSize: 10, fontWeight: '800', letterSpacing: 1.05, flexShrink: 1 },
  title: { color: color.text, fontSize: 34, fontWeight: '800', letterSpacing: -1.4 },
  section: { color: color.text, fontSize: 17, fontWeight: '800' },
  body: { color: color.muted, fontSize: 15, lineHeight: 22 },
  row: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8 },
  card: { backgroundColor: color.white, borderColor: color.border, borderWidth: 1, borderRadius: 18, padding: 15, gap: 12 },
  emphasized: { borderColor: '#a5cfbe' },
  iconBadge: { width: 38, height: 38, borderRadius: 11, alignItems: 'center', justifyContent: 'center' },
  notice: { flexDirection: 'row', alignItems: 'flex-start', gap: 8, borderRadius: 11, paddingHorizontal: 12, paddingVertical: 11 },
  fill: { flex: 1, minWidth: 0 },
  chip: { alignSelf: 'flex-start', maxWidth: '100%', borderRadius: 20, paddingVertical: 5, paddingHorizontal: 10 },
  chipText: { fontWeight: '700', fontSize: 12 },
  button: { minHeight: 48, borderRadius: 11, backgroundColor: color.brand, alignItems: 'center', justifyContent: 'center',
    paddingHorizontal: 13, paddingVertical: 10, flexDirection: 'row', gap: 8 },
  secondary: { backgroundColor: color.white, borderColor: color.border, borderWidth: 1 },
  danger: { backgroundColor: color.blush, borderColor: '#f0cbd4' },
  faded: { opacity: 0.64 },
  buttonText: { fontSize: 15, fontWeight: '700', textAlign: 'center', flexShrink: 1 },
  tile: { minHeight: 58, flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: color.white,
    borderColor: color.border, borderWidth: 1, borderRadius: 13, padding: 10 },
  tileLabel: { color: color.text, fontSize: 15, fontWeight: '700', marginBottom: 3 },
  empty: { gap: 8, alignItems: 'flex-start', paddingVertical: 5 },
  field: { gap: 6 },
  label: { color: color.text, fontSize: 14, fontWeight: '700' },
  input: { minHeight: 48, borderWidth: 1, borderColor: '#cdd8e6', borderRadius: 10, backgroundColor: color.white,
    color: color.text, paddingHorizontal: 12, paddingVertical: 10, fontSize: 16 },
  multiline: { minHeight: 136, textAlignVertical: 'top' },
  warningInput: { backgroundColor: color.amber, borderColor: '#c28e41' },
  hint: { color: color.muted, fontSize: 13, lineHeight: 18 },
  loading: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 15 },
});

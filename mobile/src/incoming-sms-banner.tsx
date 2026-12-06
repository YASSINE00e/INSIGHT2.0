import { useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Animated, Easing, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Button, color, Icon, IconBadge, Notice } from './ui';

export function IncomingSmsBanner({ message, onDismiss, onReview, reviewing, error }: {
  message: string; onDismiss: () => void; onReview: () => void; reviewing: boolean; error: string;
}) {
  const insets = useSafeAreaInsets();
  const progress = useRef(new Animated.Value(0)).current;
  const [reducedMotion, setReducedMotion] = useState<boolean | null>(null);
  const [closing, setClosing] = useState(false);

  useEffect(() => {
    let active = true;
    const update = (value: boolean) => { if (active) setReducedMotion(value); };
    const listener = AccessibilityInfo.addEventListener('reduceMotionChanged', update);
    void AccessibilityInfo.isReduceMotionEnabled().then(update, () => update(false));
    return () => { active = false; listener.remove(); };
  }, []);

  useEffect(() => {
    if (reducedMotion === null) return;
    const animation = Animated.timing(progress, {
      toValue: closing ? 0 : 1,
      duration: reducedMotion ? 0 : closing ? 170 : 240,
      easing: closing ? Easing.in(Easing.cubic) : Easing.out(Easing.cubic),
      useNativeDriver: Platform.OS !== 'web',
    });
    animation.start(({ finished }) => { if (finished && closing) onDismiss(); });
    return () => animation.stop();
  }, [closing, onDismiss, progress, reducedMotion]);

  useEffect(() => {
    const timer = setTimeout(() => setClosing(true), 8000);
    return () => clearTimeout(timer);
  }, []);

  if (reducedMotion === null) return null;
  return <View pointerEvents="box-none" style={[styles.overlay, { top: insets.top + 8 }]}>
    <Animated.View testID="incoming-sms-banner" style={[styles.banner, {
      opacity: progress,
      transform: [{ translateY: reducedMotion ? 0 : progress.interpolate({ inputRange: [0, 1], outputRange: [-95, 0] }) }],
    }]}>
      <View style={styles.header}>
        <IconBadge name="message-square" tone="success" />
        <View style={styles.headerText}>
          <Text style={styles.title}>New bank SMS</Text>
          <Text style={styles.subtitle}>Simulation · Now</Text>
        </View>
        <Pressable accessibilityRole="button" accessibilityLabel="Dismiss SMS notification"
          onPress={() => setClosing(true)} style={styles.close}>
          <Icon name="x" size={19} tint={color.muted} />
        </Pressable>
      </View>
      <ScrollView style={styles.messageScroll} keyboardShouldPersistTaps="handled" nestedScrollEnabled>
        <Text accessibilityLiveRegion="polite" style={styles.message}>{message}</Text>
      </ScrollView>
      {error ? <Notice tone="error">{error}</Notice> : null}
      <Button label="Review entry" icon="arrow-right" busy={reviewing} onPress={onReview} />
    </Animated.View>
  </View>;
}

const styles = StyleSheet.create({
  overlay: { position: 'absolute', left: 12, right: 12, zIndex: 10, alignItems: 'center' },
  banner: { width: '100%', maxWidth: 560, gap: 7, padding: 12, borderRadius: 16, backgroundColor: color.white,
    borderWidth: 1, borderColor: '#afdcca', elevation: 6,
    shadowColor: color.dark, shadowOpacity: .16, shadowRadius: 12, shadowOffset: { width: 0, height: 5 } },
  header: { flexDirection: 'row', alignItems: 'center', gap: 9 },
  headerText: { flex: 1, minWidth: 0 },
  title: { fontSize: 15, fontWeight: '800', color: color.text },
  subtitle: { fontSize: 12, color: color.muted, marginTop: 2 },
  close: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  messageScroll: { maxHeight: 132 },
  message: { fontSize: 14, lineHeight: 21, color: color.text },
});

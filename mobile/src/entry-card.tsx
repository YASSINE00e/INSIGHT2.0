import { useRouter } from 'expo-router';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { amountLabel, statusStyle, type Transaction } from './domain';
import { Body, Chip, Icon, IconBadge, Notice, Row, color } from './ui';

export function EntryCard({ entry, showComment = false }: { entry: Transaction; showComment?: boolean }) {
  const router = useRouter();
  const [status, tone] = statusStyle[entry.status];
  return <Pressable accessibilityRole="button" accessibilityLabel={`Review ${entry.merchant || 'untitled transaction'}`}
    accessibilityHint={`${amountLabel(entry)}. ${status}.`}
    onPress={() => router.push({ pathname: '/entry/[id]', params: { id: entry.id } })}
    style={({ pressed }) => [styles.card, pressed && { opacity: 0.7 }]}>
    <View style={styles.top}>
      <IconBadge name={entry.source === 'sms' ? 'message-square' : 'file-text'} />
      <View style={styles.merchant}><Text style={styles.title}>{entry.merchant || 'Merchant needed'}</Text>
        <Body>{entry.date || 'Date needed'} · {entry.source === 'sms' ? 'Bank SMS' : 'Receipt'}</Body></View>
      <Icon name="chevron-right" tint={color.muted} size={18} />
    </View>
    <View style={styles.footer}><Text style={styles.amount}>{amountLabel(entry)}</Text><Row><Chip label={status} tone={tone} />
      {entry.duplicateOf ? <Chip label="Possible duplicate" tone="warning" /> : null}</Row></View>
    {showComment && entry.accountantComment ? <Notice tone="warning">{entry.accountantComment}</Notice> : null}
  </Pressable>;
}

const styles = StyleSheet.create({
  card: { backgroundColor: color.white, borderRadius: 19, borderColor: color.border, borderWidth: 1, padding: 16, gap: 8 },
  top: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  footer: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: 8, borderTopWidth: 1, borderColor: color.border, paddingTop: 9 },
  title: { color: color.text, fontSize: 16, fontWeight: '800' },
  merchant: { flex: 1, minWidth: 0 },
  amount: { color: color.text, fontSize: 17, fontWeight: '800', fontVariant: ['tabular-nums'] },
});

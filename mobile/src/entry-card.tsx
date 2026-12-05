import { useRouter } from 'expo-router';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { amountLabel, statusStyle, type Transaction } from './domain';
import { Body, Chip, Notice, Row, color } from './ui';

export function EntryCard({ entry, showComment = false }: { entry: Transaction; showComment?: boolean }) {
  const router = useRouter();
  const [status, tone] = statusStyle[entry.status];
  return <Pressable accessibilityRole="button" accessibilityLabel={`Review ${entry.merchant || 'untitled transaction'}`}
    onPress={() => router.push({ pathname: '/entry/[id]', params: { id: entry.id } })}
    style={({ pressed }) => [styles.card, pressed && { opacity: 0.7 }]}>
    <View style={styles.top}>
      <Text style={[styles.title, styles.merchant]}>{entry.merchant || 'Merchant needed'}</Text>
      <Text style={styles.title}>{amountLabel(entry)}</Text>
    </View>
    <Body>{entry.date || 'Date needed'} · {entry.source === 'sms' ? 'Bank SMS' : 'Receipt'}{entry.category ? ` · ${entry.category}` : ''}</Body>
    <Row><Chip label={status} tone={tone} />{entry.duplicateOf ? <Chip label="Possible duplicate" tone="warning" /> : null}</Row>
    {showComment && entry.accountantComment ? <Notice tone="warning">{entry.accountantComment}</Notice> : null}
  </Pressable>;
}

const styles = StyleSheet.create({
  card: { backgroundColor: color.white, borderRadius: 19, borderColor: color.border, borderWidth: 1, padding: 16, gap: 8 },
  top: { flexDirection: 'row', alignItems: 'flex-start', gap: 12 },
  title: { color: color.text, fontSize: 16, fontWeight: '800' },
  merchant: { flex: 1 },
});

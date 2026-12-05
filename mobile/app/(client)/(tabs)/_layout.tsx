import { Tabs } from 'expo-router';
import { StyleSheet, Text } from 'react-native';
import { color } from '@/ui';

const tabs: Record<string, { label: string; mark: string }> = {
  inbox: { label: 'Inbox', mark: '▤' }, upload: { label: 'Upload', mark: '+' },
  sms: { label: 'SMS', mark: '···' }, feedback: { label: 'Feedback', mark: '!' },
  summaries: { label: 'Summaries', mark: '≡' },
};

export default function ClientTabs() {
  return <Tabs screenOptions={({ route }) => ({
    headerShown: false, title: tabs[route.name]?.label || route.name,
    tabBarActiveTintColor: color.brand, tabBarInactiveTintColor: color.muted,
    tabBarStyle: { backgroundColor: color.white, borderTopColor: color.border },
    tabBarLabelStyle: { fontWeight: '700', fontSize: 11 },
    tabBarIcon: ({ color: tint }) => <Text aria-hidden style={[styles.mark, { color: tint }]}>{tabs[route.name]?.mark}</Text>,
  })}>
    <Tabs.Screen name="inbox" />
    <Tabs.Screen name="upload" />
    <Tabs.Screen name="sms" />
    <Tabs.Screen name="feedback" />
    <Tabs.Screen name="summaries" />
  </Tabs>;
}

const styles = StyleSheet.create({ mark: { fontWeight: '800', fontSize: 23, lineHeight: 24 } });

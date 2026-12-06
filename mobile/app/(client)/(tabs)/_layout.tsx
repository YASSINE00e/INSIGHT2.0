import { Tabs } from 'expo-router';
import { StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Icon, color, type IconName } from '@/ui';

const tabs: Record<string, { label: string; icon: IconName }> = {
  inbox: { label: 'Inbox', icon: 'inbox' }, upload: { label: 'Upload', icon: 'camera' },
  sms: { label: 'SMS', icon: 'message-square' }, feedback: { label: 'Feedback', icon: 'flag' },
  summaries: { label: 'Summaries', icon: 'file-text' },
};

export default function ClientTabs() {
  const insets = useSafeAreaInsets();
  return <Tabs screenOptions={({ route }) => ({
    headerShown: false, title: tabs[route.name]?.label || route.name,
    tabBarActiveTintColor: color.brand, tabBarInactiveTintColor: color.muted,
    tabBarStyle: { height: 62 + insets.bottom, backgroundColor: color.white, borderTopColor: color.border },
    tabBarItemStyle: { minHeight: 48 },
    tabBarLabelStyle: { fontWeight: '700', fontSize: 11, marginBottom: 3 },
    tabBarIcon: ({ focused }) => <View style={[styles.mark, focused && styles.selected]}>
      <Icon name={tabs[route.name]?.icon ?? 'circle'} size={19} tint={focused ? color.brand : color.muted} /></View>,
  })}>
    <Tabs.Screen name="inbox" />
    <Tabs.Screen name="upload" />
    <Tabs.Screen name="sms" />
    <Tabs.Screen name="feedback" />
    <Tabs.Screen name="summaries" />
  </Tabs>;
}

const styles = StyleSheet.create({
  mark: { width: 33, height: 26, borderRadius: 9, alignItems: 'center', justifyContent: 'center' },
  selected: { backgroundColor: color.green },
});

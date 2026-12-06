import AsyncStorage from '@react-native-async-storage/async-storage';
import Constants from 'expo-constants';
import * as Device from 'expo-device';
import * as Notifications from 'expo-notifications';
import type { User } from 'firebase/auth';
import { Platform } from 'react-native';
import { bindPushDevice, removePushDevice } from './api';

const storageKey = (uid: string) => `insight.push.${uid}`;
export const devicePushSupported = Device.isDevice;

Notifications.setNotificationHandler({
  handleNotification: async () => ({ shouldShowBanner: true, shouldShowList: true, shouldPlaySound: false, shouldSetBadge: false }),
});

export async function devicePushEnabled(uid: string) { return !!await AsyncStorage.getItem(storageKey(uid)); }

export async function enableDevicePush(user: User) {
  if (!devicePushSupported) throw new Error('Enable push on a physical device with the INSIGHT development build.');
  const projectId = process.env.EXPO_PUBLIC_EAS_PROJECT_ID || Constants.easConfig?.projectId || Constants.expoConfig?.extra?.eas?.projectId;
  if (!projectId) throw new Error('An EAS project ID is required to register this device.');
  if (Platform.OS === 'android') await Notifications.setNotificationChannelAsync('accounting', {
    name: 'Accounting updates', importance: Notifications.AndroidImportance.DEFAULT,
  });
  const permission = await Notifications.getPermissionsAsync();
  if (!permission.granted && !(await Notifications.requestPermissionsAsync()).granted) {
    throw new Error('Device notifications are disabled. Change notification access in Settings and retry.');
  }
  const token = (await Notifications.getExpoPushTokenAsync({ projectId })).data;
  const oldToken = await AsyncStorage.getItem(storageKey(user.uid));
  await bindPushDevice(user, token);
  await AsyncStorage.setItem(storageKey(user.uid), token);
  if (oldToken && oldToken !== token) await removePushDevice(user, oldToken).catch(() => {});
}

export async function disableDevicePush(user: User) {
  const key = storageKey(user.uid);
  const token = await AsyncStorage.getItem(key);
  if (token) {
    await removePushDevice(user, token);
    await AsyncStorage.removeItem(key);
  }
}

export function listenForPushOpen(onOpen: (id: string) => void) {
  let active = true;
  const seen = new Set<string>();
  function handle(response: Notifications.NotificationResponse | null) {
    if (!response || !active) return;
    const id = response.notification.request.content.data?.eventId;
    if (typeof id !== 'string' || !/^[A-Za-z0-9_-]{1,128}$/.test(id) || seen.has(id)) return;
    seen.add(id);
    onOpen(id);
    void Notifications.clearLastNotificationResponseAsync().catch(() => {});
  }
  const subscription = Notifications.addNotificationResponseReceivedListener(handle);
  void Notifications.getLastNotificationResponseAsync().then(handle).catch(() => {});
  return () => { active = false; subscription.remove(); };
}

import AsyncStorage from '@react-native-async-storage/async-storage';
import Constants, { ExecutionEnvironment } from 'expo-constants';
import * as Device from 'expo-device';
import type { NotificationResponse } from 'expo-notifications';
import type { User } from 'firebase/auth';
import { Platform } from 'react-native';
import { bindPushDevice, removePushDevice } from './api';

const storageKey = (uid: string) => `insight.push.${uid}`;
const isExpoGo = Constants.executionEnvironment === ExecutionEnvironment.StoreClient;
export const devicePushSupported = Device.isDevice && !isExpoGo;

export async function devicePushEnabled(uid: string) { return devicePushSupported && !!await AsyncStorage.getItem(storageKey(uid)); }

export async function enableDevicePush(user: User) {
  if (!devicePushSupported) throw new Error('Enable push on a physical device with the Flowy development build.');
  const projectId = process.env.EXPO_PUBLIC_EAS_PROJECT_ID || Constants.easConfig?.projectId || Constants.expoConfig?.extra?.eas?.projectId;
  if (!projectId) throw new Error('An EAS project ID is required to register this device.');
  const Notifications = await import('expo-notifications');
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
  if (isExpoGo) return;
  const key = storageKey(user.uid);
  const token = await AsyncStorage.getItem(key);
  if (token) {
    await removePushDevice(user, token);
    await AsyncStorage.removeItem(key);
  }
}

export function listenForPushOpen(onOpen: (id: string) => void) {
  if (isExpoGo) return () => {};

  let active = true;
  let removeListener: (() => void) | undefined;
  const seen = new Set<string>();
  void import('expo-notifications').then(Notifications => {
    if (!active) return;
    Notifications.setNotificationHandler({
      handleNotification: async () => ({ shouldShowBanner: true, shouldShowList: true, shouldPlaySound: false, shouldSetBadge: false }),
    });
    function handle(response: NotificationResponse | null) {
      if (!response || !active) return;
      const id = response.notification.request.content.data?.eventId;
      if (typeof id !== 'string' || !/^[A-Za-z0-9_-]{1,128}$/.test(id) || seen.has(id)) return;
      seen.add(id);
      onOpen(id);
      void Notifications.clearLastNotificationResponseAsync().catch(() => {});
    }
    const subscription = Notifications.addNotificationResponseReceivedListener(handle);
    removeListener = () => subscription.remove();
    return Notifications.getLastNotificationResponseAsync().then(handle);
  }).catch(() => {});
  return () => { active = false; removeListener?.(); };
}

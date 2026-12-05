import { requireOptionalNativeModule } from 'expo';
import type { User } from 'firebase/auth';
import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { AppState, PermissionsAndroid, Platform } from 'react-native';
import { ApiError, captureSms, errorMessage } from './api';

interface SmsModule {
  settings(uid: string): Promise<string[]>;
  configure(uid: string, senders: string[]): Promise<void>;
  pending(uid: string): Promise<{ id: string; text: string }[]>;
  acknowledge(uid: string, id: string): Promise<void>;
}

const native = Platform.OS === 'android' ? requireOptionalNativeModule<SmsModule>('InsightSms') : null;

export async function clearAutoCapture(uid: string) { await native?.configure(uid, []); }

type AutoState = { available: boolean; senders: string[]; syncing: boolean; message: string;
  enable: (text: string) => Promise<void>; disable: () => Promise<void> };
const AutoContext = createContext<AutoState | null>(null);

export function SmsAutoProvider({ user, children }: { user: User; children: ReactNode }) {
  const [senders, setSenders] = useState<string[]>([]);
  const [syncing, setSyncing] = useState(false);
  const [message, setMessage] = useState('');
  useEffect(() => {
    let active = true;
    native?.settings(user.uid).then(value => { if (active) setSenders(value); },
      () => { if (active) setMessage('Could not load SMS capture settings.'); });
    return () => { active = false; };
  }, [user.uid]);

  useEffect(() => {
    const module = native;
    if (!module || !senders.length) return;
    let active = true;
    let running = false;
    async function sync() {
      if (!module || running || !active || AppState.currentState !== 'active') return;
      running = true;
      try {
        const pending = await module.pending(user.uid);
        if (pending.length && active) setSyncing(true);
        let imported = 0;
        let unreadable = 0;
        for (const item of pending) {
          if (!active) break;
          try { await captureSms(user, item.text); imported++; }
          catch (error) {
            if (!(error instanceof ApiError) || error.status !== 422) throw error;
            unreadable++;
          }
          await module.acknowledge(user.uid, item.id);
        }
        if (active && unreadable) setMessage('Some bank alerts could not be recognized. Paste those messages manually.');
        else if (active && imported) setMessage(`${imported} new bank ${imported === 1 ? 'alert' : 'alerts'} added to the inbox.`);
      } catch (cause) { if (active) setMessage(`Auto-capture paused: ${errorMessage(cause)} Pending alerts will retry.`); }
      finally { running = false; if (active) setSyncing(false); }
    }
    void sync();
    const subscription = AppState.addEventListener('change', value => { if (value === 'active') void sync(); });
    const timer = setInterval(() => void sync(), 5000);
    return () => { active = false; subscription.remove(); clearInterval(timer); };
  }, [user, senders]);

  async function enable(text: string) {
    if (!native) return;
    const values = [...new Set(text.split(/[,\n]/).map(value => value.trim().toUpperCase()).filter(Boolean))];
    if (!values.length || values.length > 12 || values.some(value => !/^[+A-Z0-9._ -]{1,32}$/.test(value))) {
      throw new Error('Enter 1–12 exact bank sender names or phone numbers, separated by commas.');
    }
    const permission = await PermissionsAndroid.request(PermissionsAndroid.PERMISSIONS.RECEIVE_SMS);
    if (permission !== PermissionsAndroid.RESULTS.GRANTED) throw new Error('SMS permission was denied. You can still paste bank alerts.');
    await native.configure(user.uid, values);
    setSenders(values);
    setMessage('Automatic capture is on for the selected senders.');
  }

  async function disable() {
    await clearAutoCapture(user.uid);
    setSenders([]);
    setSyncing(false);
    setMessage('Automatic capture is off. You can still paste SMS text.');
  }

  return <AutoContext.Provider value={{ available: !!native, senders, syncing, message, enable, disable }}>{children}</AutoContext.Provider>;
}

export function useSmsAuto() { return useContext(AutoContext); }

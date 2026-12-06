import type { User } from 'firebase/auth';

export const devicePushSupported = false;
export async function devicePushEnabled(_uid: string) { return false; }
export async function enableDevicePush(_user: User): Promise<void> { throw new Error('Device push requires a native development build.'); }
export async function disableDevicePush(_user: User): Promise<void> {}
export function listenForPushOpen(_onOpen: (id: string) => void) { return () => {}; }

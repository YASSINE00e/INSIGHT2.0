import { AESEncryptionKey, aesEncryptAsync, getRandomBytesAsync } from 'expo-crypto';
import type { User } from 'firebase/auth';
import { ApiError, deliveryKey, submitEnvelope, type Envelope } from './api';
import type { Transaction } from './domain';
import { toFields } from './review';

function utf8(value: string) {
  // Hermes-compatible UTF-8 encoding, including non-ASCII merchant names.
  const bytes = encodeURIComponent(value).replace(/%([A-F0-9]{2})/g, (_, code) => String.fromCharCode(Number.parseInt(code, 16)));
  return Uint8Array.from(bytes, char => char.charCodeAt(0));
}

export async function deliverConfirmed(user: User, entry: Transaction) {
  const context = await deliveryKey(user, entry.id);
  if (context.clientId !== user.uid || entry.clientId !== user.uid) throw new ApiError('This delivery does not belong to your account.');
  let envelope: Envelope;
  try {
    const key = await AESEncryptionKey.import(context.key, 'base64');
    if (key.size !== 256) throw new Error('Unexpected link key size');
    const binding = ['insight.submission.v1', context.clientId, context.accountantId, entry.id, context.revision, context.keyVersion];
    const sealed = await aesEncryptAsync(utf8(JSON.stringify({ ...toFields(entry), source: entry.source, confidence: entry.confidence })), key, {
      nonce: { bytes: await getRandomBytesAsync(12) }, tagLength: 16, additionalData: utf8(JSON.stringify(binding)),
    });
    envelope = { accountantId: context.accountantId, revision: context.revision, keyVersion: context.keyVersion, shareSource: true,
      nonce: await sealed.iv('base64'), ciphertext: await sealed.ciphertext({ encoding: 'base64', includeTag: true }) };
  } catch {
    throw new ApiError('Could not encrypt this entry. Use the development build or the localhost preview, then retry secure delivery.');
  }
  return submitEnvelope(user, entry.id, envelope);
}

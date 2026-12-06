import { currencyCodes, type ReviewFields } from './types';

export interface SealedFields {
  clientId: string; accountantId: string; entryId: string; revision: number; keyVersion: string; nonce: string; ciphertext: string;
}

function bytes(value: string) { return Uint8Array.from(atob(value), char => char.charCodeAt(0)); }

export async function importLinkKey(base64: string): Promise<CryptoKey> {
  const raw = bytes(base64);
  if (raw.length !== 32 || !globalThis.crypto?.subtle) throw new Error('AES-256 requires a 32-byte key and a secure browser context.');
  return crypto.subtle.importKey('raw', raw, 'AES-GCM', false, ['decrypt']);
}

export function validReviewFields(value: unknown): ReviewFields | null {
  if (!value || typeof value !== 'object') return null;
  const fields = value as Partial<ReviewFields>;
  if (!fields.currency || !currencyCodes.includes(fields.currency) || typeof fields.amount !== 'string'
    || typeof fields.date !== 'string' || typeof fields.merchant !== 'string'
    || (fields.time !== null && typeof fields.time !== 'string')
    || !['food', 'transport', 'utilities', 'supplies', 'other'].includes(fields.category ?? '')
    || (fields.source !== 'sms' && fields.source !== 'upload')
    || (fields.direction !== 'expense' && fields.direction !== 'income')) return null;
  const scores = fields.confidence;
  if (!scores || typeof scores !== 'object' || Array.isArray(scores)
    || Object.values(scores).some(score => typeof score !== 'number' || !Number.isFinite(score) || score < 0 || score > 1)) return null;
  return fields as ReviewFields;
}

export async function openSubmission(key: CryptoKey, sealed: SealedFields): Promise<ReviewFields> {
  const iv = bytes(sealed.nonce);
  if (iv.length !== 12) throw new Error('Unexpected submission nonce size.');
  const binding = ['insight.submission.v1', sealed.clientId, sealed.accountantId, sealed.entryId, sealed.revision, sealed.keyVersion];
  const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv, tagLength: 128,
    additionalData: new TextEncoder().encode(JSON.stringify(binding)) }, key, bytes(sealed.ciphertext));
  const fields = validReviewFields(JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(plain)));
  if (!fields) throw new Error('Encrypted details are invalid.');
  return fields;
}

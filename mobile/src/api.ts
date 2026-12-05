import type { User } from 'firebase/auth';
import { Platform } from 'react-native';
import type { EntryFields, Transaction } from './domain';
import { apiBase, demoMode } from './firebase';

export class ApiError extends Error {
  constructor(message: string, readonly status?: number) { super(message); }
}

async function request<T>(user: User, path: string, init: RequestInit): Promise<T> {
  if (!apiBase || (!demoMode && !apiBase.startsWith('https://'))) throw new ApiError('A secure API URL is required.');
  const token = await user.getIdToken().catch(() => { throw new ApiError('Could not refresh sign-in. Check your connection.'); });
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 135_000);
  try {
    const response = await fetch(`${apiBase}${path}`, {
      ...init, signal: controller.signal, headers: { ...init.headers, Authorization: `Bearer ${token}` },
    });
    if (response.status === 204) return undefined as T;
    const payload = await response.json().catch(() => null);
    if (!response.ok) {
      const detail = payload?.detail;
      const validation = Array.isArray(detail) ? detail[0]?.msg : null;
      throw new ApiError(typeof detail === 'string' ? detail : validation || `Request failed (${response.status}).`, response.status);
    }
    if (!payload) throw new ApiError('Unexpected API response. Please retry.');
    return payload as T;
  } catch (cause) {
    if (cause instanceof ApiError) throw cause;
    throw new ApiError(controller.signal.aborted ? 'This request timed out. Check the inbox before retrying.'
      : 'Could not reach the capture API. Check your connection and try again.');
  } finally { clearTimeout(timer); }
}

function json(method: 'POST' | 'PATCH', payload: unknown): RequestInit {
  return { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) };
}

export function captureSms(user: User, text: string) {
  return request<{ transaction: Transaction; warnings: string[] }>(user, '/sms/parse', json('POST', { text }));
}

export interface ReceiptFile {
  uri: string; name: string; type: string; size?: number; file?: File;
}

export async function processReceipt(user: User, receipt: ReceiptFile) {
  const form = new FormData();
  if (Platform.OS === 'web') {
    const file = receipt.file ?? await fetch(receipt.uri).then(result => result.blob());
    if (!file) throw new ApiError('Could not read the selected file. Choose it again.');
    form.append('file', file, receipt.name);
  } else {
    // React Native's FormData bridge accepts a URI descriptor instead of a browser Blob.
    form.append('file', { uri: receipt.uri, name: receipt.name, type: receipt.type } as unknown as Blob);
  }
  return request<{ document: { processingStatus: 'complete' | 'failed' }; transactions: Transaction[]; warnings: string[] }>(
    user, '/documents/process', { method: 'POST', body: form },
  );
}

export type ReviewAction = 'save' | 'confirm' | 'reject';

export function updateEntry(user: User, id: string, action: ReviewAction, fields?: EntryFields) {
  return request<Transaction>(user, `/transactions/${encodeURIComponent(id)}`, json('PATCH', { action, fields }));
}

export function acknowledgeSummary(user: User, id: string) {
  return request<void>(user, `/summaries/${encodeURIComponent(id)}/read`, { method: 'POST' });
}

export function errorMessage(error: unknown) {
  return error instanceof ApiError ? error.message : 'Something went wrong. Please try again.';
}

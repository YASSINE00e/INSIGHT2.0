import type { User } from 'firebase/auth';
import { apiBase, demoMode } from './firebase';
import type { Aggregate, Client, FlagReason, Period, PublishedSummary, ReviewStatus, SummaryDraft } from './types';

export class ApiError extends Error {
  constructor(message: string, readonly status?: number) { super(message); }
}

async function request(user: User, path: string, body?: unknown, signal?: AbortSignal): Promise<Response> {
  if (!apiBase || (!demoMode && !apiBase.startsWith('https://'))) throw new ApiError('Configure an HTTPS API URL.');
  try {
    const token = await user.getIdToken();
    const response = await fetch(`${apiBase}${path}`, {
      method: body === undefined ? 'GET' : 'POST',
      headers: { Authorization: `Bearer ${token}`, ...(body === undefined ? {} : { 'Content-Type': 'application/json' }) },
      body: body === undefined ? undefined : JSON.stringify(body),
      cache: 'no-store',
      signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(25000)]) : AbortSignal.timeout(25000),
    });
    if (!response.ok) {
      const payload = await response.json().catch(() => null);
      const detail = payload?.detail;
      const message = typeof detail === 'string' ? detail : Array.isArray(detail) ? detail[0]?.msg : null;
      throw new ApiError(message || `Request failed (${response.status}).`, response.status);
    }
    return response;
  } catch (error) {
    if (error instanceof ApiError) throw error;
    throw new ApiError('Could not reach the accounting API. Check your connection and try again.');
  }
}

async function call<T>(user: User, path: string, body?: unknown, signal?: AbortSignal): Promise<T> {
  const response = await request(user, path, body, signal);
  const payload = await response.json().catch(() => null);
  if (!payload) throw new ApiError('The API returned an unexpected response.');
  return payload as T;
}

export const getClients = (user: User, signal?: AbortSignal) => call<Client[]>(user, '/accountant/clients', undefined, signal);

export function sendDemoSms(user: User, clientId: string, text: string) {
  return call<{ entryId: string }>(user, `/demo/clients/${encodeURIComponent(clientId)}/sms`, { text });
}

export function getLinkKey(user: User, clientId: string, version: string, signal: AbortSignal) {
  return call<{ keyVersion: string; key: string }>(user,
    `/accountant/clients/${encodeURIComponent(clientId)}/keys/${encodeURIComponent(version)}`, undefined, signal);
}

export type Decision = { action: 'approve'; expectedRevision: number }
  | { action: 'flag'; expectedRevision: number; reason: FlagReason; comment: string };

export function decide(user: User, clientId: string, entryId: string, decision: Decision) {
  return call<{ status: ReviewStatus }>(user,
    `/accountant/clients/${encodeURIComponent(clientId)}/submissions/${encodeURIComponent(entryId)}/decision`, decision);
}

export type ReviewSource = { kind: 'sms'; text: string } | { kind: 'document'; file: Blob; filename: string; image: boolean };

const extensions = new Map([['application/pdf', 'pdf'], ['image/jpeg', 'jpg'], ['image/png', 'png'], ['image/webp', 'webp']]);

export async function getReviewSource(user: User, clientId: string, entryId: string, revision: number, signal: AbortSignal): Promise<ReviewSource> {
  const path = `/accountant/clients/${encodeURIComponent(clientId)}/submissions/${encodeURIComponent(entryId)}/source?revision=${revision}`;
  const response = await request(user, path, undefined, signal);
  const mime = response.headers.get('content-type')?.split(';')[0] ?? '';
  if (mime === 'application/json') {
    const source = await response.json().catch(() => null);
    if (source?.kind === 'sms' && typeof source.text === 'string') return { kind: 'sms', text: source.text };
  }
  const extension = extensions.get(mime);
  if (extension) return { kind: 'document', file: await response.blob(), filename: `original-receipt.${extension}`, image: mime.startsWith('image/') };
  throw new ApiError('The original source could not be read.');
}

export function generateDraft(user: User, clientId: string, period: Period, aggregates: Aggregate[]) {
  return call<SummaryDraft>(user, '/summaries/draft', { clientId, period, aggregates });
}

export function publishSummary(user: User, clientId: string, period: Period, text: string, feedback: string) {
  return call<PublishedSummary>(user, '/summaries', { clientId, period, text, feedback });
}

export function errorText(error: unknown) {
  return error instanceof ApiError ? error.message : 'Something went wrong. Please try again.';
}

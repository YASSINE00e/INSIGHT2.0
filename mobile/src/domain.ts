export const currencies = ['TND', 'EUR', 'USD'] as const;
export const categories = ['food', 'transport', 'utilities', 'supplies', 'other'] as const;
export const directions = ['expense', 'income'] as const;
export type Currency = typeof currencies[number];
export type Category = typeof categories[number];
export type Direction = typeof directions[number];
export type Status = 'pending_client' | 'confirmed' | 'sent' | 'approved' | 'flagged' | 'rejected';

export interface EntryFields {
  date: string | null;
  time: string | null;
  merchant: string | null;
  amount: string | null;
  currency: Currency | null;
  direction: Direction | null;
  category: Category | null;
}

export interface Transaction extends EntryFields {
  id: string;
  clientId: string;
  source: 'sms' | 'upload';
  rawSource: { kind: 'sms'; text: string } | { kind: 'upload'; documentId: string };
  confidence: Record<keyof EntryFields, number>;
  status: Status;
  accountantComment: string | null;
  duplicateOf: string | null;
}

export interface Summary {
  id: string;
  clientId: string;
  accountantId: string;
  period: { startDate: string; endDate: string };
  text: string;
  feedback: string;
  readAt: unknown | null;
  createdAt: unknown;
}

export interface NotificationEvent {
  id: string;
  recipientId: string;
  kind: 'transaction_flagged' | 'summary_published' | 'sms_received';
  entityId: string;
  createdAt: unknown;
  readAt: unknown | null;
}

export const statusStyle = {
  pending_client: ['Needs review', 'warning'], confirmed: ['Confirmed', 'info'], sent: ['Sent', 'info'],
  approved: ['Approved', 'success'], flagged: ['Needs correction', 'error'], rejected: ['Rejected', 'neutral'],
} as const;

export function amountLabel(entry: Pick<Transaction, 'amount' | 'currency' | 'direction'>) {
  if (!entry.amount) return 'Amount needed';
  return `${entry.direction === 'income' ? '+' : ''}${entry.amount}${entry.currency ? ` ${entry.currency}` : ''}`;
}

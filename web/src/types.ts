export const currencyCodes = ['TND', 'EUR', 'USD'] as const;
export type Currency = typeof currencyCodes[number];
export type Category = 'food' | 'transport' | 'utilities' | 'supplies' | 'other';
export type ReviewStatus = 'sent' | 'approved' | 'flagged';
export type FlagReason = 'wrong' | 'missing';

export interface Client {
  id: string;
  displayName: string;
  counts: { pending: number; flagged: number; approved: number };
}

export interface ReviewFields {
  source: 'sms' | 'upload';
  date: string;
  time: string | null;
  amount: string;
  currency: Currency;
  merchant: string;
  direction: 'expense' | 'income';
  category: Category;
  confidence: Record<string, number>;
}

export interface ReviewRow {
  id: string;
  status: ReviewStatus;
  revision: number;
  shareSource: boolean;
  accountantComment: string | null;
  flagReason: FlagReason | null;
  createdAt: number;
  updatedAt: number | null;
  fields: ReviewFields | null;
}

export interface Period { startDate: string; endDate: string }

export interface Aggregate {
  currency: Currency;
  approvedCount: number;
  expenseMinor: number;
  incomeMinor: number;
  categories: Partial<Record<Category, number>>;
}

export interface SummaryDraft { text: string; feedback: string; generator: 'llm' | 'template'; warnings: string[] }
export interface PublishedSummary { id: string; text: string; feedback: string; period: Period; createdAt: string }

export const reviewLabels: Record<ReviewStatus, string> = {
  sent: 'Pending review', approved: 'Approved', flagged: 'Flagged',
};

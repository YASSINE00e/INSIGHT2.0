import type { Aggregate, Category, Currency, Period, ReviewRow } from './types';

const scales: Record<Currency, number> = { TND: 3, EUR: 2, USD: 2 };
const limit = 100_000_000_000_000;
const labels: Record<Category, string> = {
  food: 'Food', transport: 'Transport', utilities: 'Utilities', supplies: 'Supplies', other: 'Other',
};
export interface Month { month: string; label: string; income: number; expense: number; net: number }
export interface ChartSlice { name: string; value: number }
export interface CurrencyReport { aggregate: Aggregate; months: Month[]; categories: ChartSlice[]; merchants: ChartSlice[] }

export function formatMinor(value: number, currency: Currency, compact = false) {
  return new Intl.NumberFormat('en', { style: 'currency', currency, currencyDisplay: compact ? 'narrowSymbol' : 'code',
    maximumFractionDigits: scales[currency], minimumFractionDigits: scales[currency] }).format(value / 10 ** scales[currency]);
}

export function axisValue(value: number, currency: Currency) {
  return new Intl.NumberFormat('en', { notation: 'compact', maximumFractionDigits: 1 }).format(value / 10 ** scales[currency]);
}

function validDate(value: string) {
  const date = new Date(`${value}T00:00:00Z`);
  return /^(?!0000)\d{4}-\d{2}-\d{2}$/.test(value) && Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

export function periodError(period: Period): string {
  if (!validDate(period.startDate) || !validDate(period.endDate)) return 'Choose a valid start date and end date.';
  if (period.endDate <= period.startDate) return 'The end date must be after the start date.';
  if (Date.parse(period.endDate) - Date.parse(period.startDate) > 366 * 3 * 86400_000) return 'Choose a period of three years or less.';
  return '';
}

function cents(text: string, currency: Currency) {
  const scale = scales[currency];
  if (!new RegExp(`^[0-9]{1,10}\\.[0-9]{${scale}}$`).test(text)) return null;
  const minor = Number(text.replace('.', ''));
  return minor > 0 ? minor : null;
}

function monthsIn(period: Period): Month[] {
  const cursor = new Date(`${period.startDate.slice(0, 7)}-01T00:00:00Z`);
  const end = Date.parse(period.endDate);
  const fmt = new Intl.DateTimeFormat('en', { month: 'short', year: '2-digit', timeZone: 'UTC' });
  const months: Month[] = [];
  while (cursor.getTime() < end) {
    months.push({ month: cursor.toISOString().slice(0, 7), label: fmt.format(cursor), expense: 0, income: 0, net: 0 });
    cursor.setUTCMonth(cursor.getUTCMonth() + 1);
  }
  return months;
}

export function buildReports(rows: ReviewRow[], period: Period): CurrencyReport[] {
  if (periodError(period)) return [];
  const reports = new Map<Currency, { totals: Aggregate; months: Map<string, Month>; merchants: Map<string, ChartSlice> }>();
  for (const row of rows) {
    const fields = row.fields;
    if (row.status !== 'approved' || !fields || fields.date < period.startDate || fields.date >= period.endDate || !validDate(fields.date)) continue;
    const currency = fields.currency;
    if (!Object.hasOwn(scales, currency)) continue;
    const amount = cents(fields.amount, currency);
    if (!amount) continue;
    if (!reports.has(currency)) reports.set(currency, {
      totals: { currency, approvedCount: 0, expenseMinor: 0, incomeMinor: 0, categories: {} },
      months: new Map(monthsIn(period).map(month => [month.month, month])), merchants: new Map(),
    });
    const report = reports.get(currency)!;
    const month = report.months.get(fields.date.slice(0, 7))!;
    report.totals.approvedCount++;
    if (fields.direction === 'income') { report.totals.incomeMinor += amount; month.income += amount; }
    else {
      report.totals.expenseMinor += amount; month.expense += amount;
      const category = Object.hasOwn(labels, fields.category) ? fields.category : 'other';
      report.totals.categories[category] = (report.totals.categories[category] ?? 0) + amount;
      const merchantKey = fields.merchant.trim().replace(/\s+/g, ' ').toLocaleLowerCase();
      const merchant = report.merchants.get(merchantKey);
      if (merchant) merchant.value += amount;
      else report.merchants.set(merchantKey, { name: fields.merchant, value: amount });
    }
    if (Math.max(report.totals.incomeMinor, report.totals.expenseMinor) > limit) throw new Error('This period is too large. Choose a shorter date range.');
    month.net = month.income - month.expense;
  }
  const byValue = (a: ChartSlice, b: ChartSlice) => b.value - a.value || a.name.localeCompare(b.name);
  return [...reports.values()].map(({ totals, months, merchants }) => ({
    aggregate: totals, months: [...months.values()],
    categories: Object.entries(totals.categories).map(([category, value]) => ({ name: labels[category as Category], value })).sort(byValue),
    merchants: [...merchants.values()].sort(byValue).slice(0, 6),
  })).sort((a, b) => a.aggregate.currency.localeCompare(b.aggregate.currency));
}

import { currencies, type Currency, type EntryFields, type Transaction } from './domain';

export function toFields(entry: Transaction): EntryFields {
  return { date: entry.date, time: entry.time, amount: entry.amount, currency: entry.currency,
    merchant: entry.merchant, category: entry.category, direction: entry.direction };
}

export function normalizeFields(fields: EntryFields, confirm: boolean) {
  const value: EntryFields = { ...fields, date: fields.date?.trim() || null, time: fields.time?.trim() || null,
    merchant: fields.merchant?.trim().replace(/\s+/g, ' ') || null, amount: fields.amount?.trim() || null };
  const errors: Partial<Record<keyof EntryFields, string>> = {};
  if (value.date) {
    const date = new Date(`${value.date}T00:00:00Z`);
    if (!/^(?!0000)\d{4}-\d{2}-\d{2}$/.test(value.date) || Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== value.date) {
      errors.date = 'Enter a real date as YYYY-MM-DD.';
    }
  }
  if (value.time) {
    if (!/^([01]\d|2[0-3]):[0-5]\d(?::[0-5]\d)?$/.test(value.time)) errors.time = 'Use 24-hour time as HH:MM.';
    else if (value.time.length === 5) value.time += ':00';
  }
  if (value.amount) {
    const amount = value.amount.replace(',', '.');
    const scale = value.currency === 'TND' || !value.currency ? 3 : 2;
    const [whole, decimals = ''] = amount.split('.');
    if (!/^\d{1,10}(?:\.\d{1,3})?$/.test(amount) || !/[1-9]/.test(amount) || decimals.length > scale) {
      errors.amount = `Enter a positive amount with up to ${scale} decimal places and no thousands separators.`;
    } else value.amount = value.currency ? `${whole}.${decimals.padEnd(scale, '0')}` : amount;
  }
  if (value.currency && !currencies.includes(value.currency as Currency)) errors.currency = 'Select a supported currency.';
  if (confirm) {
    for (const key of ['date', 'merchant', 'amount', 'currency', 'direction', 'category'] as const) {
      if (!value[key] && !errors[key]) errors[key] = 'This field is required to confirm.';
    }
  }
  return { value, errors };
}

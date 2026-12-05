import assert from 'node:assert/strict';
import test from 'node:test';
import { buildReports, periodError } from '../src/analytics.ts';

const period = { startDate: '2026-10-01', endDate: '2027-02-01' };

function row(id, overrides = {}, status = 'approved') {
  return { id, status, revision: 1, createdAt: 0, flagReason: null, accountantComment: null,
    fields: { source: 'sms', date: '2026-10-04', time: null, amount: '12.125', currency: 'TND',
      merchant: 'Jasmin Café', direction: 'expense', category: 'food', confidence: {}, ...overrides } };
}

test('reports isolate currency, exclude pending and flagged entries, and use an exclusive end date', () => {
  const [eur, tnd] = buildReports([
    row('one'), row('two', { amount: '0.875', merchant: 'JASMIN  CAFÉ' }),
    row('income', { direction: 'income', amount: '60.000', date: '2026-12-01' }),
    row('other-currency', { amount: '12.50', currency: 'EUR' }),
    row('queued', { amount: '40.000' }, 'sent'), row('returned', { amount: '49.000' }, 'flagged'),
    row('out-of-period', { date: period.endDate }), row('invalid-date', { date: '2026-11-31' }),
  ], period);
  assert.deepEqual(tnd.aggregate, { currency: 'TND', approvedCount: 3, expenseMinor: 13000, incomeMinor: 60000, categories: { food: 13000 } });
  assert.deepEqual(eur.aggregate, { currency: 'EUR', approvedCount: 1, expenseMinor: 1250, incomeMinor: 0, categories: { food: 1250 } });
  assert.deepEqual(tnd.merchants, [{ name: 'Jasmin Café', value: 13000 }]);
  assert.deepEqual(tnd.months.map(({ month, net }) => [month, net]), [['2026-10', -13000], ['2026-11', 0], ['2026-12', 60000], ['2027-01', 0]]);
});

test('invalid ranges and inaccessible or malformed amounts cannot enter a draft aggregate', () => {
  assert.match(periodError({ startDate: '2026-11-31', endDate: '2026-12-01' }), /valid/);
  assert.match(periodError({ startDate: '2026-11-01', endDate: '2026-11-01' }), /after/);
  assert.deepEqual(buildReports([{ ...row('sealed'), fields: null }, row('precision', { amount: '12.125', currency: 'USD' })], period), []);
});

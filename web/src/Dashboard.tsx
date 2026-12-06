import { ArrowDownLeft, ArrowUpRight, CircleCheck, WalletCards } from 'lucide-react';
import { useId, useState, type ReactNode } from 'react';
import { Area, AreaChart, Bar, BarChart, CartesianGrid, Cell, ComposedChart, Legend, Line,
  Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { axisValue, formatMinor, periodError, type CurrencyReport } from './analytics';
import { FeedState, useWorkspace } from './ClientWorkspace';
import { PeriodInputs, useReports } from './reportControls';
import type { Currency } from './types';
import { Empty, Notice } from './ui';
import './reports.css';

const palette = ['#10735c', '#3b64ae', '#9a5e26', '#764b9a', '#366f84'];

export default function Dashboard() {
  const { period, setPeriod, rows } = useWorkspace();
  const { reports, reportError } = useReports();
  const [preferred, setPreferred] = useState<Currency>('TND');
  const active = reports.find(report => report.aggregate.currency === preferred) ?? reports[0];

  return <div className="form-stack">
    <section className="panel form-stack">
      <div className="section-head"><div><h2>Approved activity</h2><p className="muted">Charts use approved entries only. Each currency is shown separately.</p></div>
        {active ? <span className="pill pill--approved">{active.aggregate.currency} report</span> : null}</div>
      <div className="report-controls"><PeriodInputs period={period} setPeriod={setPeriod} />
        {active ? <label>Chart currency<select value={active.aggregate.currency} onChange={event => setPreferred(event.target.value as Currency)}>
          {reports.map(report => <option key={report.aggregate.currency}>{report.aggregate.currency}</option>)}
        </select></label> : null}
      </div>
      {reportError && !periodError(period) ? <Notice tone="warning">{reportError}</Notice> : null}
    </section>
    <FeedState />
    {active ? <Report report={active} /> : rows && !reportError ? <section className="panel">
      <Empty title="No approved activity in this period">Try a wider range or approve an entry in the review queue.</Empty>
    </section> : null}
  </div>;
}

function Report({ report }: { report: CurrencyReport }) {
  const { aggregate, months, categories, merchants } = report;
  const currency = aggregate.currency;
  const money = (value: number) => formatMinor(value, currency);
  const tick = (value: number) => axisValue(value, currency);
  const formatter = (value: unknown) => money(Number(value ?? 0));
  const gradient = useId();
  const net = aggregate.incomeMinor - aggregate.expenseMinor;

  return <>
    <dl className="metric-grid">
      <Metric label="Spending" value={money(aggregate.expenseMinor)} testId="metric-spending" icon={<ArrowUpRight size={18} />} tone="warning" />
      <Metric label="Income" value={money(aggregate.incomeMinor)} testId="metric-income" icon={<ArrowDownLeft size={18} />} tone="success" />
      <Metric label="Net cash flow" value={money(net)} testId="metric-net" icon={<WalletCards size={18} />} tone={net < 0 ? 'error' : 'info'} />
      <Metric label="Approved entries" value={String(aggregate.approvedCount)} testId="metric-approved" icon={<CircleCheck size={18} />} tone="success" />
    </dl>
    <div className="charts-grid">
      <Chart title="Spending by category">
        {categories.length ? <>
          <div className="chart-body chart-body--donut"><ResponsiveContainer width="100%" height="100%" minWidth={0}>
            <PieChart><Pie data={categories} dataKey="value" nameKey="name" innerRadius="46%" outerRadius="77%" paddingAngle={3} isAnimationActive={false}>
              {categories.map((row, index) => <Cell key={row.name} fill={palette[index % palette.length]} />)}
            </Pie><Tooltip formatter={formatter} /></PieChart>
          </ResponsiveContainer></div>
          <ul className="category-key" aria-label="Spending totals by category">{categories.map((row, index) => <li key={row.name}>
            <span className="legend-dot" style={{ backgroundColor: palette[index % palette.length] }} /> <span>{row.name}</span>
            <strong>{money(row.value)}</strong></li>)}</ul></>
          : <Empty title="No spending categories">Only income was approved in this period.</Empty>}
      </Chart>
      <Chart title="Monthly spending trend"><div className="chart-body"><ResponsiveContainer width="100%" height="100%" minWidth={0}>
        <AreaChart data={months} margin={{ left: 0, top: 16, right: 12 }}>
          <defs><linearGradient id={gradient} x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="#4ea479" stopOpacity={.35} />
            <stop offset="100%" stopColor="#4ea479" stopOpacity={.04} /></linearGradient></defs>
          <CartesianGrid vertical={false} stroke="#e4ebe4" /><XAxis dataKey="label" tickLine={false} axisLine={false} />
          <YAxis width={52} tickFormatter={tick} tickLine={false} axisLine={false} /><Tooltip formatter={formatter} />
          <Area type="monotone" dataKey="expense" name="Spending" fill={`url(#${gradient})`} stroke="#10735c" strokeWidth={3} isAnimationActive={false} />
        </AreaChart>
      </ResponsiveContainer></div></Chart>
      <Chart title="Top merchants">
        {merchants.length ? <div className="chart-body"><ResponsiveContainer width="100%" height="100%" minWidth={0}>
          <BarChart layout="vertical" data={merchants} margin={{ top: 16, left: 8, right: 16 }}>
            <CartesianGrid horizontal={false} stroke="#e4ebe4" /><XAxis type="number" tickFormatter={tick} tickLine={false} axisLine={false} />
            <YAxis type="category" dataKey="name" width={112} tickLine={false} axisLine={false} />
            <Tooltip formatter={formatter} /><Bar dataKey="value" name="Spending" fill="#5487a9" radius={[0, 6, 6, 0]} maxBarSize={30} isAnimationActive={false} />
          </BarChart>
        </ResponsiveContainer></div> : <Empty title="No merchant spending">Top merchants are ranked by approved expenses.</Empty>}
      </Chart>
      <Chart title="Cash flow"><div className="chart-body"><ResponsiveContainer width="100%" height="100%" minWidth={0}>
        <ComposedChart data={months} margin={{ top: 16, left: 0, right: 12 }}>
          <CartesianGrid vertical={false} stroke="#e4ebe4" /><XAxis dataKey="label" tickLine={false} axisLine={false} />
          <YAxis width={55} tickFormatter={tick} domain={['auto', 'auto']} tickLine={false} axisLine={false} />
          <Tooltip formatter={formatter} /><Legend /><Bar dataKey="income" name="Income" fill="#2c865e" radius={[5, 5, 0, 0]} isAnimationActive={false} />
          <Bar dataKey="expense" name="Spending" fill="#cf9459" radius={[5, 5, 0, 0]} isAnimationActive={false} />
          <Line dataKey="net" name="Net" stroke="#35567e" strokeWidth={2} isAnimationActive={false} />
        </ComposedChart>
      </ResponsiveContainer></div></Chart>
    </div>
    <details className="panel report-details">
      <summary>View monthly figures as a table</summary>
      <div className="table-wrap"><table className="review-table">
        <caption className="sr-only">Income, spending and net cash flow by month in {currency}</caption>
        <thead><tr><th scope="col">Month</th><th scope="col">Income</th><th scope="col">Spending</th><th scope="col">Net</th></tr></thead>
        <tbody>{months.map(month => <tr key={month.month}><th scope="row">{month.label}</th>
          <td className="numeric">{money(month.income)}</td><td className="numeric">{money(month.expense)}</td><td className="numeric">{money(month.net)}</td></tr>)}</tbody>
      </table></div>
      {merchants.length ? <ul className="report-inputs" aria-label="Top merchants by spending">
        {merchants.map(merchant => <li key={merchant.name}><strong>{merchant.name}</strong><span>{money(merchant.value)}</span></li>)}</ul> : null}
    </details>
  </>;
}

function Metric({ label, value, testId, icon, tone }: { label: string; value: string; testId: string; icon: ReactNode; tone: string }) {
  return <div className="panel metric"><span aria-hidden="true" className={`stat-icon notice--${tone}`}>{icon}</span><dt>{label}</dt><dd data-testid={testId}>{value}</dd></div>;
}

function Chart({ title, children }: { title: string; children: ReactNode }) {
  return <section className="panel chart-card" aria-label={title}><h3>{title}</h3>{children}</section>;
}

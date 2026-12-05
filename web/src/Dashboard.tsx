import { useState, type ReactNode } from 'react';
import { Area, AreaChart, Bar, BarChart, CartesianGrid, Cell, ComposedChart, Legend, Line,
  Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { axisValue, formatMinor, periodError, type CurrencyReport } from './analytics';
import { FeedState, useWorkspace } from './ClientWorkspace';
import { PeriodInputs, useReports } from './reportControls';
import type { Currency } from './types';
import { Empty, Notice } from './ui';
import './reports.css';

const palette = ['#287b57', '#587ba6', '#b77735', '#83629c', '#4a9292'];

export default function Dashboard() {
  const { period, setPeriod, rows } = useWorkspace();
  const { reports, reportError } = useReports();
  const [preferred, setPreferred] = useState<Currency>('TND');
  const active = reports.find(report => report.aggregate.currency === preferred) ?? reports[0];

  return <div className="form-stack">
    <section className="panel form-stack">
      <section><h2>Approved activity</h2><p className="muted">Charts use approved entries only. Each currency is shown separately.</p></section>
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

  return <>
    <dl className="metric-grid">
      <Metric label="Spending" value={money(aggregate.expenseMinor)} testId="metric-spending" />
      <Metric label="Income" value={money(aggregate.incomeMinor)} testId="metric-income" />
      <Metric label="Net cash flow" value={money(aggregate.incomeMinor - aggregate.expenseMinor)} testId="metric-net" />
      <Metric label="Approved entries" value={String(aggregate.approvedCount)} testId="metric-approved" />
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
          <defs><linearGradient id="expense-shade" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="#4ea479" stopOpacity={.35} />
            <stop offset="100%" stopColor="#4ea479" stopOpacity={.04} /></linearGradient></defs>
          <CartesianGrid vertical={false} stroke="#e4ebe4" /><XAxis dataKey="label" tickLine={false} axisLine={false} />
          <YAxis width={52} tickFormatter={tick} tickLine={false} axisLine={false} /><Tooltip formatter={formatter} />
          <Area type="monotone" dataKey="expense" name="Spending" fill="url(#expense-shade)" stroke="#287b57" strokeWidth={3} isAnimationActive={false} />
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
  </>;
}

function Metric({ label, value, testId }: { label: string; value: string; testId: string }) {
  return <div className="panel metric"><dt>{label}</dt><dd data-testid={testId}>{value}</dd></div>;
}

function Chart({ title, children }: { title: string; children: ReactNode }) {
  return <section className="panel chart-card" aria-label={title}><h3>{title}</h3>{children}</section>;
}

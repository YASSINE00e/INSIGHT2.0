import { useMemo } from 'react';
import { buildReports, periodError } from './analytics';
import { useWorkspace } from './ClientWorkspace';
import type { Period } from './types';
import { Notice } from './ui';

export function useReports() {
  const { rows, period } = useWorkspace();
  return useMemo(() => {
    const error = periodError(period);
    if (error || !rows) return { reports: [], reportError: error };
    try { return { reports: buildReports(rows, period), reportError: '' }; }
    catch (cause) { return { reports: [], reportError: cause instanceof Error ? cause.message : 'Could not calculate this report.' }; }
  }, [period, rows]);
}

export function PeriodInputs({ period, setPeriod, disabled = false }: { period: Period; setPeriod: (period: Period) => void; disabled?: boolean }) {
  const error = periodError(period);
  return <>
    <div className="period-inputs">
      <label>Start date<input required type="date" value={period.startDate} disabled={disabled} onChange={event => setPeriod({ ...period, startDate: event.target.value })} /></label>
      <label>End date (exclusive)<input required type="date" value={period.endDate} disabled={disabled} onChange={event => setPeriod({ ...period, endDate: event.target.value })} /></label>
    </div>
    {error ? <Notice tone="warning">{error}</Notice> : null}
  </>;
}

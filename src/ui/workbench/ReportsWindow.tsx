import { useId } from 'react';
import type { WindowProblem } from '../../domain/reports/window-validation';
export type ReportsWindowValue = { from: string; to: string; timeZone: string };
export function initialReportsWindow(): ReportsWindowValue { const to = Math.ceil(Date.now() / 60000) * 60000; return { from: new Date(to - 7 * 86400000).toISOString().slice(0, 16), to: new Date(to).toISOString().slice(0, 16), timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC' }; }
export function reportWindowNumbers(value: ReportsWindowValue) { return { from: Date.parse(`${value.from}Z`), to: Date.parse(`${value.to}Z`), timeZone: value.timeZone }; }
export function ReportsWindow({ value, onChange, disabled = false, withTimeZone = true, problem }: { value: ReportsWindowValue; onChange: (value: ReportsWindowValue) => void; disabled?: boolean; withTimeZone?: boolean; problem?: WindowProblem }) {
  const timeZoneId = useId(), errorId = useId();
  return <><label className="form-field">Window start (UTC)<input required type="datetime-local" aria-label="Window start (UTC)" value={value.from} aria-invalid={problem?.field === 'from' || undefined} aria-describedby={problem?.field === 'from' ? errorId : undefined} disabled={disabled} onChange={event => onChange({ ...value, from: event.target.value })} />{problem?.field === 'from' && <span id={errorId} role="alert">{problem.message}</span>}</label><label className="form-field">Window end (UTC)<input required type="datetime-local" aria-label="Window end (UTC)" value={value.to} aria-invalid={problem?.field === 'to' || undefined} aria-describedby={problem?.field === 'to' ? errorId : undefined} disabled={disabled} onChange={event => onChange({ ...value, to: event.target.value })} />{problem?.field === 'to' && <span id={errorId} role="alert">{problem.message}</span>}</label>{withTimeZone && <label className="form-field">Report time zone<input required list={timeZoneId} value={value.timeZone} disabled={disabled} onChange={event => onChange({ ...value, timeZone: event.target.value })} /><datalist id={timeZoneId}>{['UTC', 'Australia/Brisbane', 'Australia/Sydney', 'Europe/London', 'America/New_York', 'America/Los_Angeles', 'Asia/Tokyo'].map(zone => <option key={zone} value={zone} />)}</datalist></label>}</>;
}
// Elapsed hours stay comparable across short and long calendar days.
export function reportsDuration(value: number | null | undefined) {
  if (value == null) return 'Unavailable';
  if (value === 0) return '0 sec';
  if (value < 1000) return `${value} ms`;
  const hours = Math.floor(value / 3600000), minutes = Math.floor(value / 60000) % 60, seconds = (value % 60000) / 1000;
  return [hours && `${hours} hr`, minutes && `${minutes} min`, seconds && `${seconds} sec`].filter(Boolean).join(' ');
}

import { date } from './dates';

// Keep the exact UTC instant available even when two receipts share a minute.
export function EventTime({ value, precise = false }: { value?: number | null; precise?: boolean }) {
 if (value == null) return <>unknown</>;
 const iso = new Date(value).toISOString();
 return <time dateTime={iso} title={iso}>{date(value, 'UTC', precise ? 'millisecond' : 'minute')}</time>;
}

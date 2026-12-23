/** A moment: Unix milliseconds, or ISO 8601 with its zone. A local time without one could be a day out. */
export function instant(value: unknown, name: string): number {
 if (Number.isSafeInteger(value) && value as number >= 0) return value as number;
 const time = typeof value === 'string' && /^\d{4}-\d\d-\d\dT\d\d:\d\d(?::\d\d(?:\.\d+)?)?(?:Z|[+-]\d\d:\d\d)$/.test(value) ? Date.parse(value) : NaN;
 if (Number.isSafeInteger(time) && time >= 0) return time;
 throw new Error(`${name} needs a time with its zone, such as 2026-03-01T00:00:00Z or 2026-03-01T00:00:00+10:00`);
}

// A clock supplied by the client is evidence, never an admission timestamp.
// Keep Unix milliseconds in the same range as a four-digit UTC year. In
// particular, do not guess units for a millisecond value sent as seconds.
export function validEventTime(value: unknown): value is number {
 return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 && value < Date.UTC(10000, 0, 1);
}

export function reportedEventTime(timestamp: unknown): number | undefined {
 let ms: number;
 if (typeof timestamp === 'number') {
  // Multiplication can put an exact millisecond just below the integer
  // (1.001 * 1000). Only round if converting back gives the same seconds.
  const scaled = timestamp * 1000, nearest = Math.round(scaled);
  ms = nearest / 1000 === timestamp ? nearest : Math.floor(scaled);
 } else {
  // Require a zone. Date.parse alone also accepts local dates, arbitrary
  // numbers and impossible calendar dates such as February 30.
  if (typeof timestamp !== 'string' || !/^\d{4}-\d\d-\d\dT(?:[01]\d|2[0-3]):\d\d:\d\d(?:\.\d{1,9})?(?:Z|[+-]\d\d:\d\d)$/.test(timestamp)) return;
  const day = timestamp.slice(0, 10);
  ms = Date.parse(timestamp);
  if (!Number.isFinite(ms) || new Date(day).toISOString().slice(0, 10) !== day) return;
 }
 return validEventTime(ms) ? ms : undefined;
}

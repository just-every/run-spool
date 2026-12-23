import type { AlertEnvironment } from './types';

const minute = 60000;
/** Resend keeps an Idempotency-Key for 24 hours: a repeated key and body returns the first acceptance and
 * sends no second mail. No other mail provider here takes such a key, so only its mails are repeated. */
export const repeatable = (env: AlertEnvironment) => env.MAIL_PROVIDER === 'resend';
/** Pauses after each try: the next minute, then growing to four hours, over about eight hours. The job's own limit
 * is ten tries, so one is left for a person. */
export const mailPauses = [1000, 4 * minute, 10 * minute, 20 * minute, 30 * minute, 60 * minute, 120 * minute, 240 * minute];
export const mailTries = mailPauses.length + 1;
/** No automatic try starts later than this after the first, well inside the day the provider keeps the key. */
export const mailWindow = 20 * 60 * minute;
/** A mail that leaves later than this after its alert says so. */
export const lateAfter = 5 * minute;

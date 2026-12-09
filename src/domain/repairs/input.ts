import { scrub } from '../privacy';

// A refused input is the caller's mistake: the routes answer it as JSON 400 with this message.
export class RepairInputError extends Error {}

export const REPAIR_FACTS = ['approved', 'merged', 'deployed', 'exercised'] as const;
export type RepairFact = typeof REPAIR_FACTS[number];
export const CHECK_OUTCOMES = ['passed', 'failed', 'not_run'] as const;

// A recorded link is text the owner can open; Spool never fetches it. Keep only
// an https origin and path so a pasted query or fragment cannot carry a secret.
export function repairLink(value: unknown): string {
 if (typeof value !== 'string' || !value.trim() || value.length > 2048) throw new RepairInputError('Link must be an https URL of at most 2048 characters');
 let url: URL;
 try { url = new URL(value.trim()); } catch { throw new RepairInputError('Link must be an https URL of at most 2048 characters'); }
 if (url.protocol !== 'https:' || !url.hostname) throw new RepairInputError('Link must be an https URL of at most 2048 characters');
 if (url.username || url.password) throw new RepairInputError('Link must not contain credentials');
 const link = url.origin + url.pathname;
 if (scrub(link) !== link) throw new RepairInputError('Link contains sensitive text');
 return link;
}

// Notes are bounded before scrubbing: an oversize note is refused, never cut.
export function boundedText(value: unknown, field: string, max: number, required = false): string {
 if (value === undefined && !required) return '';
 if (typeof value !== 'string' || value.length > max || (required && !value.trim())) throw new RepairInputError(`${field} must be ${required ? '1' : '0'} to ${max} characters`);
 return scrub(value.trim());
}

export function checkInput(body: any) {
 if (!CHECK_OUTCOMES.includes(body?.outcome)) throw new RepairInputError('Check outcome must be passed, failed or not_run');
 return { name: boundedText(body.name, 'Check name', 80, true), outcome: body.outcome as string, note: boundedText(body.note, 'Check note', 300) };
}

export function revision(value: unknown): number {
 if (!Number.isSafeInteger(value) || (value as number) < 1) throw new RepairInputError('Repair revision required');
 return value as number;
}

// The caps the repair routes and columns hold, by door route. The agent door refuses a longer value
// before any native call and names the field and limit, so an agent is told instead of failing blind.
export const REPAIR_TEXT_LIMITS: Record<string, Record<string, [label: string, max: number]>> = {
 repairs: { link: ['Link', 2048], note: ['Note', 1000] },
 'repair-check': { name: ['Check name', 80], note: ['Check note', 300] },
 'repair-fact': { note: ['Exercise note', 1000] },
};
export function overRepairLimit(route: string, args: Record<string, unknown>): { field: string; limit: number; message: string } | null {
 for (const [field, [label, limit]] of Object.entries(REPAIR_TEXT_LIMITS[route] ?? {})) {
  const value = args[field];
  if (typeof value === 'string' && value.length > limit) return { field, limit, message: `${label} must be ${field === 'name' ? '1' : '0'} to ${limit} characters` };
 }
 return null;
}

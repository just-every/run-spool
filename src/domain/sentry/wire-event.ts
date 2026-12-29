import { hash, type Envelope, type Frame } from '../privacy';
import { absentDist } from '../releases/build';
import { sanitizeSentry } from './evidence';
import type { SentryEvidence } from './evidence-types';
import { innermostFirst } from './frame-order';

/** The 32 hex digits Sentry names an event by. An event from Sentry's SDK keeps its own;
 * another capture's id becomes the same one each time it is read. */
export async function wireEventId(project: string, id: string): Promise<string> {
 const plain = id.replaceAll('-', '').toLowerCase();
 return /^[a-f0-9]{32}$/.test(plain) ? plain : (await hash(`${project}:${id}`)).slice(0, 32);
}

const defined = (value: Record<string, unknown>) => Object.fromEntries(Object.entries(value).filter(([, field]) => field !== undefined));

/** Tags Spool reads off the event's own fields. Sentry reads them off again. */
function ownTags(sentry: SentryEvidence) {
 const derived = sanitizeSentry({ ...sentry, tags: undefined }).tags!;
 return Object.fromEntries(Object.entries(sentry.tags ?? {}).filter(([key, value]) => derived[key] !== value));
}

/** What Sentry's SDK sent, with the parts Spool kept back under the names the SDK gives them. */
function fromSentry({ version: _version, truncation: _truncation, grouping: _grouping, reportedAt: _reportedAt, _meta, exceptions, threads, breadcrumbs, ...kept }: SentryEvidence, tags: Record<string, string>) {
 return {
  ...kept, tags,
  ...exceptions.length ? { exception: { values: exceptions } } : {},
  ...threads?.length ? { threads: { values: threads } } : {},
  ...breadcrumbs?.length ? { breadcrumbs: { values: breadcrumbs } } : {},
 };
}

/** The same for an error Spool's own SDK sent. Sentry counts columns from one and lists the throwing frame last. */
function fromNative(event: Envelope) {
 const frames = innermostFirst(event.frames).map((frame: Frame) => defined({ filename: frame.file, abs_path: frame.file, function: frame.function, lineno: frame.line, colno: frame.column === null ? undefined : frame.column + 1 }));
 const maps = new Map(event.frames.flatMap(frame => frame.debugId ? [[frame.file, frame.debugId]] : []));
 return {
  platform: event.language ?? 'javascript', level: 'error',
  exception: { values: [{ type: event.type, value: event.message, stacktrace: { frames } }] },
  ...event.breadcrumbs.length ? { breadcrumbs: { values: event.breadcrumbs.map(message => ({ message })) } } : {},
  ...maps.size ? { debug_meta: { images: [...maps].map(([code_file, debug_id]) => ({ type: 'sourcemap', code_file, debug_id })) } } : {},
  // How many errors at this place the SDK counted instead of sending.
  ...event.dropped === undefined ? {} : { extra: { dropped: event.dropped } },
 };
}

/** One stored error as the event payload Sentry's intake takes. `issue` is what people call the issue here. */
export function wireEvent(event: Envelope, stored: { eventId: string; received: number; issue: string }) {
 return {
  event_id: stored.eventId,
  // The export row distinguishes a client timestamp from the v1 receipt fallback.
  timestamp: (event.sentry?.reportedAt ?? stored.received) / 1000,
  ...event.sentry ? fromSentry(event.sentry, { ...ownTags(event.sentry), 'spool.issue': stored.issue }) : { ...fromNative(event), tags: { 'spool.issue': stored.issue } },
  environment: event.environment,
  ...event.release ? { release: event.release } : {},
  ...event.build === absentDist ? {} : { dist: event.build },
 };
}

import { createHash } from 'node:crypto';
import { sha256 } from '../../modules/import-kit/src/provenance/identity.ts';
import { scrub, type Envelope } from '../privacy.ts';
import { convertSentry } from '../sentry/convert.ts';
import type { SentryEvidence } from '../sentry/evidence-types.ts';
import { earlierBases, sentryGroupingInfo } from '../sentry/grouping.ts';
import { sourceMapFile } from '../source-map-path.ts';

// How a live error is recognised as one the earlier tracker already held. A key is a hash:
//  i: the native issue the same event groups into here (the exact live basis), and the ones it
//     grouped into in earlier releases: imports and issues from then name those
//  p: the same place in the source: exception types, the in-app functions and
//     the text of the failing line, without line numbers, so it survives a release
//  c: the same for a source-mapped frame, whose function name depends on the reader:
//     exception types, in-app files, and the failing line with its two neighbours
//  f: Sentry's hash of a fingerprint the SDK set
export const knownKeyLimit = 20;
export const knownKeyPattern = /^(?:i:[a-f0-9]{64}|[pcf]:[a-f0-9]{32})$/;
export interface PlaceFrame { file: string; function: string; line?: string }

const plainFile = (value: string) => sourceMapFile(value.replace(/^[a-z][a-z0-9+.-]*:\/\/[^/]*\//i, '')).replace(/^\/+/, '');
const plainFunction = (value = '') => /^(?:\?|<anonymous>|anonymous)$/.test(value) ? '' : value.replace(/^(?:async|new) /, '').split('.').at(-1)!;
export const vendored = (path: string) => /(?:^|\/)(?:node_modules|site-packages|dist-packages)\//.test(path);

/** `frames` holds the in-app frames, innermost first. Without the failing line's
 * text nothing separates a new error in a known function from the known one. */
export function placeKey(types: (string | undefined)[], frames: PlaceFrame[]): string[] {
  const line = frames[0]?.line?.trim();
  if (!line || line.includes('{snip}')) return [];
  return ['p:' + sha256(JSON.stringify([types.map(type => type ?? ''), frames.slice(0, 5).map(frame => [plainFile(frame.file), plainFunction(frame.function)]), line])).slice(0, 32)];
}
/** `files` holds the in-app files, innermost first; `lines` the failing line between its neighbours. */
export function contextKey(types: (string | undefined)[], files: string[], lines: string[]): string[] {
  const text = lines.map(line => scrub(line).trim());
  if (!files.length || text.length !== 3 || !text[1] || text.some(line => line.includes('{snip}'))) return [];
  return ['c:' + sha256(JSON.stringify([types.map(type => type ?? ''), files.slice(0, 5).map(plainFile), text])).slice(0, 32)];
}
/** The in-app frames an SDK (or Sentry's processed stack) names directly. */
export const sentryPlace = (sentry: SentryEvidence): PlaceFrame[] => [...sentry.exceptions.at(-1)?.stacktrace?.frames ?? []].reverse()
  .filter(frame => frame.in_app !== false && !vendored(frame.abs_path ?? frame.filename ?? ''))
  .map(frame => ({ file: frame.filename ?? frame.abs_path ?? '', function: frame.function ?? '', line: frame.context_line }));
export const exceptionTypes = (sentry: SentryEvidence) => sentry.exceptions.map(exception => exception.type);
/** Sentry hashes the joined values of a fingerprint that keeps no default part. */
export const fingerprintKey = (values: string[]) => 'f:' + createHash('md5').update(values.join('')).digest('hex');

/** Sentry's event detail back in the form the SDK sent it. */
function wire(detail: any, processed: boolean) {
  const entry = (type: string) => detail.entries.find((row: any) => row?.type === type)?.data;
  const frames = (stack: any) => ({ frames: stack.frames.map((frame: any) => ({
    filename: frame.filename, abs_path: frame.absPath, module: frame.module, package: frame.package, function: frame.function,
    symbol: frame.symbol, instruction_addr: frame.instructionAddr, lineno: frame.lineNo, colno: frame.colNo, in_app: frame.inApp,
    context_line: frame.context?.find?.((row: any) => row?.[0] === frame.lineNo)?.[1] })) });
  const exceptions = (entry('exception')?.values ?? []).map((value: any) => {
    const stack = processed ? value.stacktrace ?? value.rawStacktrace : value.rawStacktrace ?? value.stacktrace;
    return { type: value.type, value: value.value, mechanism: value.mechanism, ...Array.isArray(stack?.frames) ? { stacktrace: frames(stack) } : {} };
  });
  const message = entry('message');
  return { event_id: detail.eventID, platform: detail.platform || undefined,
    ...exceptions.length ? { exception: { values: exceptions } } : { message: message?.message ?? message?.formatted ?? detail.message } };
}
/** The source lines Sentry shows at the failing frame, when it had a map to read them from. */
function shownContext(detail: any, types: (string | undefined)[]): string[] {
  const value = detail.entries.find((row: any) => row?.type === 'exception')?.data?.values?.at(-1);
  if (!Array.isArray(value?.stacktrace?.frames) || !Array.isArray(value?.rawStacktrace?.frames)) return [];
  const frames = value.stacktrace.frames.filter((frame: any) => frame?.inApp !== false && !vendored(frame?.absPath ?? frame?.filename ?? '')).reverse(), top = frames[0];
  const line = (at: number) => { const text = top?.context?.find?.((row: any) => row?.[0] === top.lineNo + at)?.[1]; return typeof text === 'string' ? text : ''; };
  return contextKey(types, frames.map((frame: any) => frame.filename ?? frame.absPath ?? ''), [line(-1), line(0), line(1)]);
}
const basisKey = (project: string, basis: string) => 'i:' + sha256(project + ':' + sha256(basis));
const earlierKeys = (project: string, sentry: SentryEvidence) => earlierBases(sentry).map(basis => basisKey(project, basis));
/** Today's group and the one with the line numbers, which tells two errors of one function apart. */
export const nativeKeys = (project: string, sentry: SentryEvidence) => [basisKey(project, sentryGroupingInfo(sentry).basis), ...earlierKeys(project, sentry).slice(-1)];
/** Every key one exported event gives its issue. */
export function exportedKeys(project: string, detail: any): string[] {
  const shape = (processed: boolean) => convertSentry(wire(detail, processed), undefined, undefined, undefined, true).sentry!;
  const sent = shape(false), shown = shape(true);
  return [...nativeKeys(project, sent), ...placeKey(exceptionTypes(shown), sentryPlace(shown)), ...shownContext(detail, exceptionTypes(shown)),
    ...(Array.isArray(detail.fingerprints) ? detail.fingerprints : []).filter((value: unknown) => typeof value === 'string' && /^[a-f0-9]{32}$/.test(value)).map((value: string) => 'f:' + value)];
}
/** The keys of a live event: the groups it forms, today's first, and then the others, the best first. `mapped` is where
 * its source map puts it, when one was held. A fingerprint the SDK set separates errors on purpose, so its place never
 * speaks for it. A fingerprint rule of this project is only where people here file the error: the earlier tracker knew
 * it by its place. */
export function liveKeys(project: string, event: Envelope, mapped?: { files: string[]; lines: string[] }): { groups: string[]; others: string[]; ruled: boolean } {
  const sentry = event.sentry!, info = sentryGroupingInfo(sentry), custom = info.variant === 'custom fingerprint', ruled = custom && info.projectFingerprintRule !== null;
  const place = () => mapped ? contextKey(exceptionTypes(sentry), mapped.files, mapped.lines) : placeKey(exceptionTypes(sentry), sentryPlace(sentry));
  const set = custom && !info.fingerprint!.some(value => /^\{\{\s*default\s*\}\}$/.test(value)) ? [fingerprintKey(info.fingerprint!)] : [];
  return { groups: [basisKey(project, info.basis), ...earlierKeys(project, sentry)], others: [...set, ...!custom || ruled ? place() : []], ruled };
}

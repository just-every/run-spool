import type { ToolDefinition } from '../../modules/agent-door/index.ts';

type Row = Record<string, unknown>;

// Unix milliseconds from September 2001 up to the year 2100. The counts,
// revisions, positions and sizes Spool returns stay far below this range.
const isTime = (value: unknown): value is number => Number.isSafeInteger(value) && Number(value) >= 1e12 && Number(value) < 4102444800000;
export const isoTime = (value: unknown) => isTime(value) ? new Date(value).toISOString() : '';

// What an app captured is evidence: it stays exactly as received, and a number
// inside it means whatever the app meant by it.
const captured = new Set(['event', 'frames', 'variants', 'tags', 'contexts', 'extra']);
// Answers that carry a stored record as JSON text.
const jsonText = new Set(['deployments', 'cli_deploys', 'explanation']);
const parsed = (text: string): unknown => { try { return JSON.parse(text); } catch { return null; } };

/** Every time keeps its number and gains its ISO form in UTC beside it:
 * `received` is followed by `received_iso`. */
export function withReadableTimes<T>(value: T): T {
 if (Array.isArray(value)) return value.map(withReadableTimes) as T;
 if (!value || typeof value !== 'object') return value;
 return Object.fromEntries(Object.entries(value).flatMap(([key, item]) => {
  if (isTime(item)) return [[key, item], [key + '_iso', isoTime(item)]];
  if (captured.has(key)) return [[key, item]];
  // What a caller submitted comes back unchanged, so it can be sent again.
  // The window of a grouping proposal is therefore repeated beside it.
  if (key === 'input') {
   const window = ((typeof item === 'string' ? parsed(item) : item) as Row | null)?.window;
   return window ? [[key, item], ['input_window', withReadableTimes(window)]] : [[key, item]];
  }
  if (jsonText.has(key) && typeof item === 'string') {
   const record = parsed(item);
   return [[key, record ? JSON.stringify(withReadableTimes(record)) : item]];
  }
  return [[key, withReadableTimes(item)]];
 })) as T;
}

/** The one place that dates the answers of Spool's tools. It wraps the call
 * itself, so a saved answer is dated once and repeats byte for byte. */
export function readableTimes(tool: ToolDefinition): ToolDefinition {
 const {run, effectPolicy} = tool;
 const dated = async (answer: ReturnType<ToolDefinition['run']>) => {
  const value = await answer;
  return {...value, result: withReadableTimes(value.result)};
 };
 return {...tool,
  run: (args, ctx) => dated(run(args, ctx)),
  ...(effectPolicy ? {effectPolicy: {...effectPolicy, execute: (args, ctx, fence) => dated(effectPolicy.execute(args, ctx, fence))}} : {}),
 };
}

import { bundles, debugIds } from './releases.mjs';
import { column } from './errors.mjs';
const digits = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
const vlq = value => { let n = value < 0 ? (-value << 1) | 1 : value << 1, out = ''; do { const d = n & 31; n >>>= 5; out += digits[n ? d | 32 : d]; } while (n); return out; };
/** The source map a build uploads: every known place of the project in that release, with its source text. */
export function sourceMap(project, age, errors) {
  const own = errors.filter(row => row.project === project), moved = age === 'today' ? 9 : 0, sources = new Map(), spots = [];
  const put = (spot, line, col) => { if (!sources.has(spot.file)) sources.set(spot.file, new Map()); sources.get(spot.file).set(line, spot); spots.push({ file: spot.file, line, col }); };
  for (const row of own) put(row, row.line + moved, column(age, row.n, false));
  put(own[0].caller, own[0].caller.line, column(age, 0, true));
  const names = [...sources.keys()], content = names.map(file => {
    const lines = sources.get(file), out = [];
    // The enclosing function opens on the line above, so the failing line reads as Sentry shows it.
    for (let at = 1; at <= Math.max(...lines.keys()) + 1; at++) out.push(lines.has(at) ? '    ' + lines.get(at).text : lines.has(at + 1) ? `function ${lines.get(at + 1).name}(state, action, next, door, deposit) {` : lines.has(at - 1) ? '}' : '');
    return out.join('\n');
  });
  let col = 0, src = 0, line = 0, from = 0;
  const mappings = spots.sort((a, b) => a.col - b.col).map(spot => {
    const text = content[names.indexOf(spot.file)].split('\n')[spot.line - 1], at = text.length - text.trimStart().length, index = names.indexOf(spot.file);
    const segment = vlq(spot.col - 1 - col) + vlq(index - src) + vlq(spot.line - 1 - line) + vlq(at - from); col = spot.col - 1; src = index; line = spot.line - 1; from = at; return segment;
  }).join(',');
  return { version: 3, file: bundles[project][age].split('/').at(-1), sources: names.map(name => `webpack:///./${name}`), sourcesContent: content, names: [], mappings };
}
/** The debug image an SDK sends beside a frame, so the map is found by its id. */
export const debugMeta = (project, age) => ({ debug_meta: { images: [{ type: 'sourcemap', code_file: bundles[project][age], debug_id: debugIds[age] }] } });

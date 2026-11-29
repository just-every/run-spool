const rules = new Set(['password', 'token', 'strip-fields', ...['password', 'anything', 'bearer'].flatMap(name => [
  `@${name}`, ...['filter', 'hash', 'mask', 'remove', 'replace'].map(action => `@${name}:${action}`),
])]);
const replacements = new Set(['[Filtered]', '[password]', 'Bearer [token]']);

/** In a Relay annotation the empty key holds the note. Remove only known
 * protocol literals from remark tuples and redaction chunks. Original values,
 * custom rules and arbitrary chunk text must still reach credential discovery,
 * even though the annotation itself won't be exported. */
export function prepareSentryScrubNotes(tree) {
  if (!tree || typeof tree !== 'object') return;
  for (const [key, note] of Object.entries(tree)) {
    if (key !== '') {
      prepareSentryScrubNotes(note);
      continue;
    }
    if (Array.isArray(note?.rem)) for (const remark of note.rem) {
      if (Array.isArray(remark) && rules.has(remark[0]) && typeof remark[1] === 'string' && /^[axsmpe]$/.test(remark[1])) remark[0] = null;
    }
    if (Array.isArray(note?.chunks)) for (const chunk of note.chunks) {
      if (chunk?.type !== 'redaction') continue;
      delete chunk.type;
      if (rules.has(chunk.rule_id)) delete chunk.rule_id;
      if (replacements.has(chunk.text)) delete chunk.text;
    }
  }
}

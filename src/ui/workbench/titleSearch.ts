import type { ClipboardEvent } from 'react';

// Turn a pasted issue title into fields the search already understands. The
// server's query language stays as it is, so saved views, dashboards and
// backups hold nothing an earlier Spool would refuse.
const limit = 1000, most = 8;
const title = /^([^\s:"]+(?:::[^\s:"]+)*):\s+(\S[^]*)$/;
const field = /^(?:!?has|priority|review|text|release|environment|message|stack|function|after|before|error\.[a-z]+|user\..+)$/;
const terms = (query: string) => query.match(/(?:[^\s"]|"[^"]*")+/g) ?? [];
const isFilter = (term: string) => /^[^":]+:[^]/.test(term) && field.test(term.slice(0, term.indexOf(':')));

// One value if the query language can hold the text exactly. A line break, or a
// space inside the message's own quotes, splits it: every part must then match.
function parts(message: string) {
  return message.replace(/…$/, '').split(/[\r\n]+/).map(line => line.trim()).filter(Boolean).flatMap(line =>
    terms(`"${line}"`)[0] === `"${line}"` ? [line] : line.split('"').map(part => part.trim()).filter(Boolean)).slice(0, most);
}

/** `GateError: Feed gate stuck` becomes `error.type:GateError message:"Feed gate stuck"`. Anything else is null. */
export function titleQuery(pasted: string, room = limit): string | null {
  const text = pasted.trim(), [, type, message] = title.exec(/^"[^]*"$/.test(text) ? text.slice(1, -1).trim() : text) ?? [];
  if (!type || !message || field.test(type)) return null;
  const found = [`error.type:${type}`];
  for (const part of parts(message)) {
    const left = room - found.join(' ').length - ' message:""'.length;
    if (part.length <= left) { found.push(`message:"${part}"`); continue; }
    // A message too long to send still matches by its beginning.
    const start = part.slice(0, Math.max(0, left)).split('"')[0].replace(/[\uD800-\uDBFF]$/, '').trim();
    if (start) found.push(`message:"${start}"`);
    break;
  }
  return found.length > 1 ? found.join(' ') : null;
}

/** A title typed or dropped among ordinary filters. Filters before and after it stay as they are. */
export function titleSuggestion(search: string): string | null {
  const before: string[] = [], after: string[] = [];
  let text = search.trim(), term: string | undefined;
  while ((term = /^((?:[^\s"]|"[^"]*")+)\s/.exec(text)?.[1]) && isFilter(term)) { before.push(term); text = text.slice(term.length).trim(); }
  while ((term = /\s((?:[^\s"]|"[^"]*")+)$/.exec(text)?.[1]) && isFilter(term)) { after.unshift(term); text = text.slice(0, -term.length).trim(); }
  const found = titleQuery(text, limit - [...before, ...after].join(' ').length - 2);
  return found && [...before, found, ...after].join(' ');
}

/** The same title as loose words. They also find imported issues without events, and messages whose spacing differs. */
export function titleWords(search: string): string | null {
  const all = terms(search), value = (term: string) => term.slice(term.indexOf(':') + 1).replace(/^"|"$/g, '');
  if (!all.some(term => term.startsWith('error.type:')) || !all.some(term => term.startsWith('message:'))) return null;
  const words = all.filter(term => /^(?:error\.type|message):/.test(term)).flatMap(term => value(term).split(/[\s"]+/)).filter(Boolean);
  return [...new Set(words)].slice(0, most).map(word => word.includes(':') ? `text:${word}` : word)
    .concat(all.filter(term => !/^(?:error\.type|message):/.test(term))).join(' ');
}

/** Replace a pasted title in the box, where it can be read and changed. Any other paste is left to the browser. */
export function pasteTitle(event: ClipboardEvent<HTMLInputElement>, search: string, change: (query: string) => void) {
  const box = event.currentTarget, text = event.clipboardData.getData('text');
  const before = search.slice(0, box.selectionStart ?? search.length), after = search.slice(box.selectionEnd ?? search.length);
  // Inside a word or a quoted value the paste belongs to what is there, and a
  // plain lowercase name (`room: Loft`) is more likely a mistyped filter.
  if (/\S$/.test(before) || /^\S/.test(after) || before.split('"').length % 2 === 0 || /^\s*"?[a-z][a-z0-9_-]*:\s/.test(text)) return;
  const query = titleQuery(text, limit - before.trim().length - after.trim().length - 2);
  if (!query) return;
  event.preventDefault();
  change([before.trim(), query, after.trim()].filter(Boolean).join(' '));
}

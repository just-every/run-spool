import { readFileSync, writeFileSync } from 'node:fs';
import { hash, json, physicalEntry, safe } from './files.mjs';

export const projectManifest = 'rer-project.json';

export function projectHashProblems(bytes, readBytes) {
 if (bytes === undefined) return [];
 let project;
 try { project = JSON.parse(bytes); }
 catch { return [`Correct the invalid JSON in ${projectManifest}.`]; }
 if (!project || typeof project !== 'object' || Array.isArray(project)) return [`Declare a JSON object in ${projectManifest}.`];

 const problems = [], hashes = new Map();
 for (const { value, key, field } of declarations(project)) {
   const declaringKey = `${projectManifest} ${key ? key + '.' : ''}${field}`;
   const path = value.path, declared = value[field];
   let actual;
   try {
    safe(path);
    if (!hashes.has(path)) hashes.set(path, hash(readBytes(path)));
    actual = hashes.get(path);
   } catch {
    problems.push(`${declaringKey} names ${JSON.stringify(path)}. Correct the path or restore the named file as a readable regular file in the project tree.`);
    continue;
   }
   const digest = typeof declared === 'string' && (field === 'digest' ? declared.replace(/^sha256:/i, '') : declared);
   if (!digest || !/^[a-f0-9]{64}$/i.test(digest)) {
    problems.push(`${declaringKey} for ${JSON.stringify(path)} must declare its SHA-256. File SHA-256 is ${actual}.`);
   } else if (digest.toLowerCase() !== actual) {
    problems.push(`${declaringKey} for ${JSON.stringify(path)} declares ${declared}. File SHA-256 is ${actual}. Update the declaration to match the file, or restore the file if you meant to roll it back.`);
   }
 }
 return problems;
}

// Every object that names a file by `path` and declares its `sha256` or `digest`.
function* declarations(project) {
 const pending = [{ key: '', value: project }];
 for (const { key, value } of pending) {
  for (const [name, child] of Object.entries(value)) {
   if (!child || typeof child !== 'object') continue;
   const childKey = Array.isArray(value) ? `[${name}]`
    : /^[a-zA-Z_$][\w$]*$/.test(name) ? `${key ? '.' : ''}${name}` : `[${JSON.stringify(name)}]`;
   pending.push({ key: key + childKey, value: child });
  }
  if (!Object.hasOwn(value, 'path')) continue;
  for (const field of ['sha256', 'digest']) if (Object.hasOwn(value, field)) yield { value, key, field };
 }
}

function checkoutReader(root) {
 return (path, optional = false) => {
  const entry = physicalEntry(root, path);
  if (entry.absent && optional) return undefined;
  if (!entry.target) throw Error('Expected a regular file in the checkout');
  return readFileSync(entry.target);
 };
}

// Rewrite every stale `path` + `sha256`/`digest` declaration in rer-project.json to the file's
// current SHA-256 and return what changed. A declaration that cannot be read is an error:
// there is no file to hash. Returns the original bytes so a failed lock can put them back.
export function refreshProjectHashes(root) {
 const readBytes = checkoutReader(root);
 let bytes;
 try { bytes = readBytes(projectManifest, true); }
 catch { throw Error(`Restore ${projectManifest} as a readable regular file in the project tree.`); }
 if (bytes === undefined) return { changed: [], original: undefined };
 let project;
 try { project = JSON.parse(bytes); }
 catch { throw Error(`Correct the invalid JSON in ${projectManifest}.`); }
 if (!project || typeof project !== 'object' || Array.isArray(project)) throw Error(`Declare a JSON object in ${projectManifest}.`);
 const changed = [];
 for (const { value, key, field } of declarations(project)) {
  const declaration = `${projectManifest} ${key ? key + '.' : ''}${field}`, declared = value[field];
  let actual;
  try { safe(value.path); actual = hash(readBytes(value.path)); }
  catch { throw Error(`${declaration} names ${JSON.stringify(value.path)}. Correct the path or restore the named file as a readable regular file in the project tree.`); }
  const prefix = field === 'digest' && typeof declared === 'string' ? declared.match(/^sha256:/i)?.[0] ?? '' : '';
  const digest = typeof declared === 'string' ? declared.slice(prefix.length) : '';
  if (digest.toLowerCase() === actual) continue;
  value[field] = prefix + actual;
  changed.push({ declaration, path: value.path, before: declared ?? null, after: prefix + actual });
 }
 if (!changed.length) return { changed, original: bytes };
 // Keep the file's own layout when each stale value appears once; otherwise write the standard layout.
 let text = bytes.toString('utf8');
 const unique = changed.every(({ before }) => typeof before === 'string' && text.split(JSON.stringify(before)).length === 2);
 if (unique) for (const { before, after } of changed) text = text.replace(JSON.stringify(before), JSON.stringify(after));
 writeFileSync(`${root}/${projectManifest}`, unique ? text : json(project));
 return { changed, original: bytes };
}

export function checkoutProjectHashProblems(root) {
 const readBytes = checkoutReader(root);
 let bytes;
 try { bytes = readBytes(projectManifest, true); }
 catch { return [`Restore ${projectManifest} as a readable regular file in the project tree.`]; }
 return projectHashProblems(bytes, readBytes);
}

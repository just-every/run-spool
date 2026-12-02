#!/usr/bin/env node
// Brand literals: each place a seed writes its own product name or default
// colour on a surface an installation's people see (the signed-in shell,
// sign-in, mail, documents and the Lobby), instead of reading the one branding
// source, src/branding.json (name, primaryColor, wording). A report, never a
// gate on a seed: `lock` and `refresh-base` print it; Base runs it with --fail
// on its own foundation template.
//
//   node scripts/edition-authoring/brand-literals.mjs [checkout] [--json] [--fail]
import fs from 'node:fs';
import path from 'node:path';
import {pathToFileURL} from 'node:url';

const SOURCE = /\.(?:[cm]?[jt]sx?|css|html?|sql|webmanifest)$/;
// The run site and the seed's sample data are the seed's own pages, not the installation's.
const SKIP_DIRS = new Set(['node_modules', 'dist', '.seed', '.rer-home', 'site', 'demo', 'base', 'modules', 'foundation']);
const read = (file) => { try { return fs.readFileSync(file, 'utf8'); } catch { return undefined; } };
const readJson = (file) => { try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return undefined; } };
const escapeRegExp = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** The seed's own name(s) and default colour(s): seed.json, setup's defaults, and the committed branding while it still holds them. */
export function seedBrand(root) {
  const seed = readJson(path.join(root, 'seed.json')) ?? {};
  const fields = readJson(path.join(root, 'rer-setup.json'))?.fields ?? [];
  const field = (name) => fields.find((entry) => entry?.name === name)?.default;
  const branding = readJson(path.join(root, 'src/branding.json')) ?? {};
  // A lowercase id ("pane") is matched as the name people read ("Pane").
  const names = new Set([seed.name, field('APP_NAME')].filter((name) => typeof name === 'string' && name.trim().length > 1)
    .map((name) => name.trim()).map((name) => name === name.toLowerCase() ? name[0].toUpperCase() + name.slice(1) : name));
  const accents = new Set([field('PRIMARY_COLOR'), names.has(branding.name) ? branding.primaryColor : undefined]
    .filter((colour) => typeof colour === 'string' && /^#[0-9a-f]{6}$/i.test(colour)).map((colour) => colour.toLowerCase()));
  return {names: [...names], accents: [...accents], branding};
}

// Files Base delivers (base-copies.json) are Base's to fix, not the seed's.
function baseCopies(root) {
  const record = readJson(path.join(root, 'base-copies.json'));
  return new Set((record?.copies ?? []).flatMap((copy) => Object.keys(copy.files ?? {})));
}

function walk(root, dir, out) {
  for (const entry of fs.readdirSync(path.join(root, dir), {withFileTypes: true})) {
    const relative = dir ? `${dir}/${entry.name}` : entry.name;
    if (entry.isDirectory()) { if (!SKIP_DIRS.has(entry.name) && !entry.name.startsWith('.')) walk(root, relative, out); }
    else if (entry.isFile() && SOURCE.test(entry.name) && !/^demo[-.]/.test(entry.name)) out.push(relative);
  }
  return out;
}

// Comments and import specifiers say nothing to a person; the seed's own
// identity fields (product, tagline, runSite) credit the seed on purpose.
function visible(line, file) {
  let text = line.replace(/^\s*(?:\/\/|#!).*$/, '').replace(/\bconsole\.(?:log|info|warn|error|debug)\([^)]*\)/g, '').replace(/\s\/\/\s.*$/, '').replace(/^\s*(?:import|export)\b.*\bfrom\s+['"][^'"]*['"];?/, '');
  if (/(^|\/)identity\.ts$/.test(file)) text = text.replace(/\b(?:product|tagline|runSite)\s*:\s*(?:'[^']*'|"[^"]*"|`[^`]*`)/g, '');
  return text;
}

/** Every finding in a checkout: {file, line, kind, text}. kind: name, accent, theme-accent, no-wording. */
export function brandLiterals(root) {
  const {names, accents, branding} = seedBrand(root);
  const skip = baseCopies(root);
  // Not a code name: a type (`s: Glove`, `as Glove`, `type Glove`), a component (`<Blotter`) or part of an identifier or path.
  const nameRe = names.length ? new RegExp(`(?<![\\w$/.<-])(?<!:\\s*)(?<!\\b(?:as|type|interface|class|extends|implements|typeof|keyof)\\s+)(?:${names.map(escapeRegExp).join('|')})(?![\\w$<])`) : null;
  const accentRe = accents.length ? new RegExp(`(?:${accents.map(escapeRegExp).join('|')})(?![0-9a-f])`, 'i') : null;
  const files = ['src', 'public'].filter((dir) => fs.existsSync(path.join(root, dir))).flatMap((dir) => walk(root, dir, []))
    .filter((file) => !skip.has(file) && file !== 'src/branding.json' && !/\.d\.m?ts$/.test(file) && !/routeTree\.gen\.ts$/.test(file));
  const findings = [];
  for (const file of files.sort()) {
    // Block comments (kept as blank lines, so line numbers hold) say nothing to a person.
    const lines = (read(path.join(root, file)) ?? '').replace(/\/\*[\s\S]*?\*\/|<!--[\s\S]*?-->/g, (comment) => comment.replace(/[^\n]/g, ' ')).split('\n');
    const original = read(path.join(root, file))?.split('\n') ?? [];
    lines.forEach((raw, index) => {
      const text = visible(raw, file), at = {file, line: index + 1, text: original[index].trim().slice(0, 160)};
      if (nameRe?.test(text)) findings.push({...at, kind: 'name'});
      // A theme's other palette tokens (text, link, focus...) may share the colour; only the accent is setup's.
      if (accentRe?.test(text) && !/--rer-(?!accent)[a-z-]+\s*:/.test(text)) findings.push({...at, kind: 'accent'});
      // A stylesheet that declares the accent, or colours Base's frame buttons itself, hides setup's colour.
      if (/\.css$/.test(file) && (/--rer-accent\s*:/.test(text) || (/rer-themed[^{]*(?:\bbutton|\.action|\.btn)\b[^{]*\{[^}]*\bbackground(?:-color)?\s*:(?!\s*(?:transparent|none|inherit)\b)(?![^;}]*var\(--rer-accent)/.test(text)))) findings.push({...at, kind: 'theme-accent'});
    });
  }
  if (fs.existsSync(path.join(root, 'src/branding.json')) && !(branding.wording && typeof branding.wording === 'object')) {
    findings.push({file: 'src/branding.json', line: 1, kind: 'no-wording', text: 'no wording: the Lobby, sign-in and mail lines have no setting'});
  }
  return {names, accents, findings};
}

const MEANING = {
  name: 'the seed\'s own name as a literal; read the name from src/branding.json',
  accent: 'the seed\'s default colour as a literal; use var(--rer-accent), which the shell sets from src/branding.json',
  'theme-accent': 'a stylesheet sets the accent itself (declares --rer-accent or colours Base\'s buttons); drop it or use var(--rer-accent) so setup\'s colour applies',
  'no-wording': 'add "wording": {"lobby", "signIn", "mail"} to src/branding.json',
};

export function brandReport(root) {
  const {names, accents, findings} = brandLiterals(root);
  const kinds = [...new Set(findings.map((finding) => finding.kind))];
  return [`Brand literals (${names.join(', ') || 'no seed name'}; ${accents.join(', ') || 'no default colour'}): ${findings.length}`,
    ...kinds.map((kind) => `  ${kind}: ${MEANING[kind]}`),
    ...findings.map((finding) => `  ${finding.file}:${finding.line} ${finding.kind} ${finding.text}`)].join('\n');
}

// For lock and refresh-base: print the list, never fail the command.
export function printBrandReport(root) {
  try { if (fs.existsSync(path.join(root, 'src'))) console.error(brandReport(root)); }
  catch (error) { console.error(`Brand literals not checked: ${error.message}`); }
}

if (process.argv[1] && pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url) {
  const args = process.argv.slice(2), root = path.resolve(args.find((arg) => !arg.startsWith('--')) ?? '.');
  const result = brandLiterals(root);
  console.log(args.includes('--json') ? JSON.stringify(result, null, 2) : brandReport(root));
  if (args.includes('--fail') && result.findings.length) process.exitCode = 1;
}

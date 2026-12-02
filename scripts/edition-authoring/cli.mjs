#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import {release, verifyReceipt} from './release.mjs';
import {changes, extract, compare} from './updates.mjs';
import {manifest} from './manifest.mjs';
import {snapshot, source, merge} from './sources.mjs';
import {options, adaptCopy, recordCopy, refreshCopies, verifyCopies, isMigrationPath, MIGRATION_IGNORE_GUIDE} from './base-copies.mjs';
import {json, tracked, untracked, writeTree, fresh} from './files.mjs';

import {resolveSources} from './lock.mjs';
import {adoptEdition} from './adopt.mjs';
import {checkoutProjectHashProblems, refreshProjectHashes, projectManifest} from './project-hashes.mjs';
import {printBrandReport} from './brand-literals.mjs';

const root = process.cwd();
const resolve = (retain = false, diagnostics = false) => resolveSources(root, retain, diagnostics);
const RELOCK = 'Run the edition source lock command (node scripts/edition-authoring/cli.mjs lock, or pnpm run source:lock where declared): it takes new files and refreshes rer-project.json digests and the lock in one run. Commit sources.lock.json with every file it lists.';
function check() {
  const hashProblems = checkoutProjectHashProblems(root);
  if (hashProblems.length) throw Error(hashProblems.join('\n') + '\n' + RELOCK);
  const expected = JSON.parse(fs.readFileSync(path.join(root, 'sources.lock.json'), 'utf8'));
  const actual = resolve();
  if (json(expected) !== json(actual)) {
    const {files, metadata} = changes(expected, actual), shown = files.slice(0, 10).map(f => `  ${f.change} ${f.path}`);
    const more = files.length > shown.length ? [`  ... and ${files.length - shown.length} more`] : [];
    throw Error(['Stale lock or source/tool integrity mismatch against sources.lock.json:',
      ...shown, ...more, ...(metadata.length ? [`  lock metadata differs: ${metadata.map(m => m.path).join(', ')}`] : []), RELOCK].join('\n'));
  }
  return actual;
}
// The one re-lock: refresh every digest this tool owns (rer-project.json declarations, then the
// lock, which takes new non-ignored files) in one run and report what changed.
function relock() {
  const lockPath = path.join(root, 'sources.lock.json');
  const before = fs.existsSync(lockPath) ? JSON.parse(fs.readFileSync(lockPath, 'utf8')) : null;
  const included = untracked(root).filter(name => !name.startsWith('.edition/') && name !== 'sources.lock.json');
  const {changed: digests, original} = refreshProjectHashes(root);
  let lock;
  try { lock = resolve(true); }
  catch (error) {
    if (digests.length) fs.writeFileSync(path.join(root, projectManifest), original);
    throw error;
  }
  fs.writeFileSync(lockPath, json(lock));
  const delta = before ? changes(before, lock) : {files: [], metadata: []};
  const names = kind => delta.files.filter(f => f.change === kind).map(f => f.path);
  const [added, modified, removed] = ['added', 'modified', 'removed'].map(names);
  const summary = before
    ? `sources.lock.json refreshed: ${added.length} added, ${modified.length} modified, ${removed.length} removed of ${Object.keys(lock.files).length} files` +
      (digests.length ? `; ${digests.map(d => d.declaration).join(', ')} refreshed` : '')
    : `sources.lock.json created for ${Object.keys(lock.files).length} files`;
  return {locked: lock.edition, summary,
    ...(before ? {added, modified, removed} : {}),
    untrackedIncluded: included, projectDigestsRefreshed: digests,
    ...(delta.metadata.length ? {metadataChanged: delta.metadata.map(m => m.path)} : {}),
    next: 'Commit sources.lock.json together with the changes above' + (included.length ? ' and the untracked files listed in untrackedIncluded (git add -A)' : '') + '; then run the source check.'};
}
function materialize(destination) {
  const output = fresh(destination, root);
  const recipe = manifest(root);
  const files = tracked(root);
  for (const component of recipe.components) {
    if (component.source.kind === 'git') merge(files, component.source.destination, source(root, component.source, true));
  }
  fs.mkdirSync(output, {recursive: true});
  writeTree(output, files);
  return {output, development: true};
}
function promote(id) {
  const recipe = manifest(root);
  const component = recipe.components.find(c => c.id === id);
  if (!component || component.source.kind !== 'git') throw Error('Select a Git component');
  const selected = component.source;
  const destinationExisted = fs.existsSync(path.join(root, selected.destination));
  const files = source(root, selected, true);
  snapshot(root, selected, true);
  merge(tracked(root), selected.destination, files);
  const retained = Object.fromEntries(Object.entries(files).map(([name, value]) => [selected.destination + '/' + name, value]));
  writeTree(root, retained);
  component.source = {
    kind: 'local', paths: destinationExisted ? Object.keys(retained) : [selected.destination],
    origin: {
      repository: selected.repository, ...(selected.projection ? {projection: selected.projection} : {revision: selected.revision}), path: selected.path || '.',
      ...(selected.paths ? {paths: selected.paths} : {}),
    },
  };
  fs.writeFileSync(path.join(root, 'edition.json'), json(recipe));
  return {promoted: id, destination: selected.destination, next: 'git add the retained source and recipe, then lock and commit'};
}

try {
  const args = process.argv.slice(2);
  // Package scripts may forward their argument separator after the command.
  if (args[1] === '--') args.splice(1, 1);
  const [command, argument, candidate, current] = args;
  let result;
  if (command === 'adopt') result = adoptEdition(root);
  else if (command === 'inspect') result = manifest(root);
  else if (command === 'lock') { result = relock(); printBrandReport(root); }
  else if (command === 'check') { const lock = check(); result = {ok: true, edition: lock.edition, files: Object.keys(lock.files).length}; }
  else if (command === 'materialize' && argument) result = materialize(argument);
  else if (command === 'promote' && argument) result = promote(argument);
  else if (command === 'release' && argument) result = release(root, argument, check);
  else if (command === 'receipt' && argument) result = verifyReceipt(root, argument, check);
  else if (command === 'changes') result = changes(JSON.parse(fs.readFileSync(path.join(root, 'sources.lock.json'))), resolve(false, true));
  else if (command === 'extract' && argument && candidate) result = extract(root, argument, candidate);
  else if (command === 'compare' && argument && candidate) result = compare(root, argument, candidate, current);
  else if (command === 'verify-base') {
    result = verifyCopies(root, options(args.slice(1), 0));
    if (!result.ok) process.exitCode = 1;
    for (const {path} of result.unrecordedCopies.filter(copy => isMigrationPath(copy.path))) {
      console.error(`${path} matches Base and is outside the recorded copies. If this is an applied, seed-owned migration, preserve its filename and bytes and add its exact path to the ignore array in ${result.record}. See ${MIGRATION_IGNORE_GUIDE}.`);
    }
  } else if (command === 'record-base') result = recordCopy(root, options(args.slice(1), 3));
  else if (command === 'adapt-base') result = adaptCopy(root, options(args.slice(1), 1));
  else if (command === 'refresh-base') { result = refreshCopies(root, options(args.slice(1), 1)); printBrandReport(root); }
  else throw Error('Usage: cli.mjs adopt|inspect|lock|check|receipt <sidecar-json>|changes|extract <id|parent> <new-output>|compare <id|parent> <candidate-checkout> [current-parent-checkout]|materialize <new-output>|promote <id>|release <new-local-git-repository>|verify-base [--record <file>] [--base <checkout>] [--offline]|record-base <path> <origin-path> <revision>|--ref <revision> [--record <file>] [--base <checkout>|--base-archive <directory>|--from-api|--offline --base <checkout>]|adapt-base <file> [--record <file>]|refresh-base <revision>|--ref <revision> [--record <file>] [--base <checkout>|--base-archive <directory>|--from-api]');
  console.log(json(result));
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}

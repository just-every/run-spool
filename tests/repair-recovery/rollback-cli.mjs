import assert from 'node:assert/strict';
import { archiveProjection } from '../archive.mjs';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { execFileSync } from 'node:child_process';
import { commandCheckout } from '../command-runner.mjs';

// Use the released checkout's own CLI in an empty disposable copy. Never
// import into the checkout whose Worker was supplied by the caller.
export async function journalProof(released, {old, mixed, expired, latest}) {
 // commandCheckout takes its isolated copy from the current working directory.
 const here = process.cwd();
 let checkout;
 try {
  process.chdir(resolve(released, '../../..'));
  checkout = await commandCheckout();
 } finally { process.chdir(here); }
 try {
  const { command, root } = checkout;
  const head = execFileSync('git', ['rev-parse','HEAD'], {cwd: root, encoding:'utf8'}).trim();
  assert.equal(head, 'b2dde0af32c81e758d8f6b4b9a819798a108d7c3');
  await command(['install']);
  await mkdir(resolve(root,'exports'), {mode:0o700,recursive:true});
  for (const [name, copy] of Object.entries({old, mixed, expired, latest})) {
   await writeFile(resolve(root,'exports',name), copy.text, {mode:0o600});
  }
  for (const [name, reason] of [['expired','erased_row'],['latest','erasure_epoch']]) {
   const refused = await command(['import','--target','local','--input','exports/old','--journal','exports/'+name,'--yes'],null);
   assert.equal(refused.code,4);
   assert.ok(refused.output.includes('Archive operation refused ('+reason+')'));
  }
  const invalid = await command(['import','--target','local','--input','exports/mixed','--yes'],null);
  assert.equal(invalid.code,1);
  assert.ok(invalid.output.includes('Archive operation refused (Invalid repair archive)'));
  // Positive control at the pre-deletion checkpoint. The newer journal
  // carries no later erasure here. It cannot add the newer repair or claims.
  assert.equal(mixed.manifest.epoch,old.manifest.epoch);
  await command(['import','--target','local','--input','exports/old','--journal','exports/mixed','--yes']);
  await command(['export','--output','exports/again']);
  const restored = await archiveProjection(new Response(await readFile(resolve(root,'exports/again'))));
  for (const table of ['repairs','repair_checks','events']) assert.deepEqual(restored.data[table],old.data[table]);
  console.log('Released CLI: expired and erased backups fenced, old backup with a pre-deletion journal restores only the old work.');
 } finally {
  assert.deepEqual(await checkout.close(), {children:'stopped',directory:'removed'});
 }
}

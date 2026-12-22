#!/usr/bin/env node
import { mkdir, writeFile, copyFile } from 'node:fs/promises';
import { join } from 'node:path';
import { capture, projectDetails, notes } from './fixtures/sentry-working-company/capture.mjs';
import { defaultNow } from './fixtures/sentry-working-company/people.mjs';
import { exportCapture } from './sentry-export.mjs';

/** Write the invented company's files, exactly the ones its agent would collect: DIRECTORY [ISO time of the move]. */
const [directory, at] = process.argv.slice(2), now = at ? Date.parse(at) : defaultNow;
if (!directory || !Number.isSafeInteger(now)) throw new Error('Usage: node scripts/sentry-working-company.mjs DIRECTORY [MOVE_TIME]');
await mkdir(directory, { recursive: true });
const organization = capture(now), files = { 'capture.json': organization, 'project-settings.json': projectDetails(), 'issue-notes.json': notes(now) };
for (const [name, value] of Object.entries(files)) await writeFile(join(directory, name), JSON.stringify(value) + '\n', { mode: 0o600 });
const here = new URL('./fixtures/sentry-working-company/', import.meta.url);
for (const name of ['habits.md', 'documentation.json']) await copyFile(new URL(name, here), join(directory, name));
const { receipt } = exportCapture(organization);
console.log(JSON.stringify({ directory, records: receipt.inventory.length, captureBytes: receipt.sourceBytes, redactions: receipt.redactions.length }));

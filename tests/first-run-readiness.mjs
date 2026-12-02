// Exercise the pinned CLI's setup writer and production preflight entirely on disk.
import assert from 'node:assert/strict';
import { copyFile, mkdir, mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { applyCompany } from '@runeditrun/rer/internal/cli/company-setup.mjs';
import { readCompany } from '@runeditrun/rer/internal/cli/company.mjs';
import { seedDefaults } from '@runeditrun/rer/internal/cli/seed-defaults.mjs';

const root = await mkdtemp(join(tmpdir(), 'spool-company-'));
try {
 await mkdir(join(root, 'src'));
 for (const file of ['seed.json', 'src/branding.json', 'src/first-run.json']) {
  await copyFile(new URL('../' + file, import.meta.url), join(root, file));
 }
 const manifest = JSON.parse(await readFile(new URL('../rer-setup.json', import.meta.url), 'utf8'));
 const answers = JSON.parse(await readFile(new URL('../docs/retained-verification/first-run/answers.json', import.meta.url), 'utf8'));
 const company = { given: readCompany(answers.company), fieldApplied: [] };
 await applyCompany({ root, setupManifest: manifest, company }, answers, { step() {} });
 const {content} = JSON.parse(await readFile(join(root, 'src/first-run.json'), 'utf8'));
 assert.equal(new URL(content.website).hostname, 'copper-finch.example.com');
 const missing = await seedDefaults(root, manifest, answers);
 assert.deepEqual(missing.map(field => field.name), [], 'A website-named first project satisfies the company setup requirement');
} finally {
 await rm(root, { recursive: true, force: true });
}

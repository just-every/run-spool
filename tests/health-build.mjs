import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { loadConfigFromFile } from 'vite';

export async function assertHealthBuildCommit(reported) {
  const root = new URL('../', import.meta.url);
  const git = (cwd, args) => execFileSync('git', args, { cwd, encoding: 'utf8', env: { PATH: process.env.PATH, HOME: process.env.HOME } }).trim();
  const expected = existsSync(new URL('.git', root)) ? git(root, ['rev-parse', '--verify', 'HEAD']) : null;
  assert.equal(reported, expected, 'signed-out health identifies the emitted Worker commit');

  // Git hooks can launch builds of another checkout with their own GIT_DIR still set.
  const caller = await mkdtemp(join(tmpdir(), 'spool-build-caller-'));
  const previous = process.env.GIT_DIR;
  try {
    git(caller, ['init', '--quiet']);
    git(caller, ['-c', 'user.name=Fixture', '-c', 'user.email=fixture@example.test', '-c', 'core.hooksPath=/dev/null',
      'commit', '--quiet', '--no-gpg-sign', '--allow-empty', '-m', 'Build caller fixture [skip ci]']);
    process.env.GIT_DIR = join(caller, '.git');
    const { config } = await loadConfigFromFile({ command: 'build', mode: 'production' });
    assert.equal(JSON.parse(config.define.__SPOOL_BUILD_COMMIT__), expected, 'build uses the Spool checkout even inside a Git hook');
  } finally {
    if (previous === undefined) delete process.env.GIT_DIR;
    else process.env.GIT_DIR = previous;
    await rm(caller, { recursive: true, force: true });
  }
}

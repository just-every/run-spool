import assert from 'node:assert/strict';
import {access, mkdtemp, readFile, writeFile} from 'node:fs/promises';
import {dirname, join} from 'node:path';
import {fileURLToPath} from 'node:url';

export async function offlineDeployJourney({root, command}) {
  const operator = await mkdtemp(join(dirname(root), 'operator-'));
  const attempts = join(operator, 'provider-attempts');
  const guard = fileURLToPath(new URL('./command-no-provider.cjs', import.meta.url));
  const env = {
    PATH: process.env.PATH,
    HOME: operator,
    NODE_OPTIONS: '--require=' + JSON.stringify(guard),
    SPOOL_PROVIDER_ATTEMPTS: attempts,
  };
  const invoke = (args, code) => command(['deploy', '--dry-run', '--environment', 'check', ...args], code, {cwd: operator, env});
  const settings = join(root, '.dev.vars');
  const before = await readFile(settings);
  const events = output => output.split('\n').filter(line => line.startsWith('{')).map(line => JSON.parse(line));
  for (const [name, contents] of [
    ['unconfigured', null],
    ['configured', 'MAIL_PROVIDER=sendgrid\nMAIL_FROM=synthetic-spool-1@mail.runeditrun.com\nMAIL_API_KEY=synthetic-dry-run-provider-key\n'],
    ['off', 'MAIL_PROVIDER=none\n'],
  ]) {
    const args = [];
    if (contents) {
      const path = join(operator, name + '.env');
      await writeFile(path, contents, {mode: 0o600});
      args.push('--env-file', path);
    }
    const {output} = await invoke(args, 0);
    const results = events(output).filter(e => e.event === 'result' && e.verb === 'deploy');
    assert.equal(results.length, 1);
    const [result] = results;
    assert.equal(result.dryRun, true);
    assert.equal(result.deployed, false);
    assert.equal(result.providerChecked, false);
    assert.equal(result.plan.worker, 'spool-check');
    assert.ok(result.plan.d1.some(db => db.binding === 'DB' && db.migrations.length > 0));
    const needed = result.neededForRealDeploy;
    assert.ok(needed.some(item => item.startsWith('CLOUDFLARE_ACCOUNT_ID and CLOUDFLARE_API_TOKEN')));
    const mail = needed.filter(item => item.startsWith('production sign-in mail:'));
    if (name === 'unconfigured') assert.ok(mail.some(item => item.includes('MAIL_API_KEY')));
    else assert.equal(mail.length, 0);
  }
  assert.ok(before.equals(await readFile(settings)), 'offline plans preserve local settings byte for byte');
  await assert.rejects(access(attempts), {code: 'ENOENT'});
}

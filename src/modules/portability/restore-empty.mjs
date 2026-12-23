import { statement, quote, insist } from './storage.mjs';
import { catalogue, policy } from './catalogue.mjs';
import { firstRunState } from './first-run-safety.mjs';
import { migrationSeeded } from './restore-safety.mjs';

// Runner preflight before creating a restore job. Finalize repeats its atomic
// empty-table guards; this early read keeps an occupied destination untouched.
export async function requireEmptyTables({ db, policy: input, migrations }) {
 const config = policy(input), cat = await catalogue(db, config);
 await emptyDestination({ db, config, migrations }, cat.tables);
}

export async function emptyDestination({ db, config, migrations }, targets) {
 const firstRun = await firstRunState(db);
 const replaceable = config.replaceableTables, checked = targets.map(t => t.name).filter(name => !replaceable.includes(name));
 const rows = checked.length ? await db.batch(checked.map(name => statement(db, `SELECT 1 FROM ${quote(name)} LIMIT 1`))) : [];
 const filled = checked.filter((_, i) => rows[i].results.length);
 const installer = (await Promise.all(filled.filter(firstRun.has).map(firstRun.seeded))).filter(Boolean);
 const remaining = filled.filter(name => !installer.some(table => table.name === name));
 const seeded = firstRun.restored ? [] : await migrationSeeded(db, remaining, migrations);
 for (const name of remaining) insist(seeded.some(table => table.name === name), 'target_not_empty:' + name, 409);
 return {seeded: [...seeded, ...installer], replaceable, firstRun: firstRun.tables};
}

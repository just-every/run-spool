/** Occurrences a project admits each minute, and how many more it keeps for
 * errors with no occurrence yet and resolved ones that return. The
 * minute_capacity trigger holds both. */
export const minuteBudget = 120;
export const minuteReserve = 20;

export const unseenReserveMigration = '0135_unseen_error_reserve.sql';
export const returningReserveMigration = '0137_returning_error_reserve.sql';
const budget = (limit: string) => `CREATE TRIGGER minute_capacity BEFORE INSERT ON events WHEN NEW.historical=0 AND (SELECT COUNT(*) FROM events WHERE project=NEW.project AND historical=0 AND received>=CAST(NEW.received/60000 AS INTEGER)*60000)>=${limit} BEGIN SELECT RAISE(ABORT,'minute_budget'); END`;
const original = budget('120'), unseenOnly = budget('CASE WHEN (SELECT count FROM issues WHERE id=NEW.issue)=0 THEN 140 ELSE 120 END');
const isBudget = (object: any) => object.name === 'minute_capacity', isKnownIndex = (object: any) => object.name === 'sentry_import_targets_known';

/** Archives list the trigger as it was when they were written. Those older than the reserve have no index of known errors. */
export function beforeReserve(objects: any[], manifest: any) {
 const trigger = manifest.schemaObjects?.find(isBudget)?.sql ?? '';
 const has = (migration: string, form: RegExp): boolean => manifest.migrations?.includes(migration) ?? form.test(trigger);
 if (has(returningReserveMigration, /resolved/)) return objects;
 const unseen = has(unseenReserveMigration, /\bCASE\b/);
 return objects.filter(object => unseen || !isKnownIndex(object)).map(object => isBudget(object) ? {...object, sql: unseen ? unseenOnly : original} : object);
}

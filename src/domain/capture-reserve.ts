/** Occurrences a project admits each minute, and how many more it keeps for
 * errors with no occurrence yet. The minute_capacity trigger holds both. */
export const minuteBudget = 120;
export const unseenReserve = 20;

export const unseenReserveMigration = '0135_unseen_error_reserve.sql';
const original = "CREATE TRIGGER minute_capacity BEFORE INSERT ON events WHEN NEW.historical=0 AND (SELECT COUNT(*) FROM events WHERE project=NEW.project AND historical=0 AND received>=CAST(NEW.received/60000 AS INTEGER)*60000)>=120 BEGIN SELECT RAISE(ABORT,'minute_budget'); END";
const isBudget = (object: any) => object.name === 'minute_capacity', isKnownIndex = (object: any) => object.name === 'sentry_import_targets_known';

/** Archives written before the reserve list the trigger in its earlier form, and no index of known errors. */
export function beforeUnseenReserve(objects: any[], manifest: any) {
 const installed = manifest.migrations?.includes(unseenReserveMigration) ??
  manifest.schemaObjects?.some((object: any) => isBudget(object) && /\bCASE\b/.test(object.sql));
 return installed ? objects : objects.filter(object => !isKnownIndex(object)).map(object => isBudget(object) ? {...object, sql: original} : object);
}

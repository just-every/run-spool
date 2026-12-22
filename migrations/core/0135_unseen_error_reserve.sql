-- A burst of a known error fills the 120 occurrences a project admits each
-- minute. Errors with no occurrence yet get 20 more, so they are not lost in it.
DROP TRIGGER minute_capacity;
CREATE TRIGGER minute_capacity BEFORE INSERT ON events WHEN NEW.historical=0 AND (SELECT COUNT(*) FROM events WHERE project=NEW.project AND historical=0 AND received>=CAST(NEW.received/60000 AS INTEGER)*60000)>=CASE WHEN (SELECT count FROM issues WHERE id=NEW.issue)=0 THEN 140 ELSE 120 END BEGIN SELECT RAISE(ABORT,'minute_budget'); END;
-- A new error asks which imported issue already holds it. This index alone answers
-- that: it carries every imported issue's keys, so no source record is read.
CREATE INDEX sentry_import_targets_known ON sentry_import_targets(kind,json_extract(source,'$.known'),id) WHERE kind='issue';

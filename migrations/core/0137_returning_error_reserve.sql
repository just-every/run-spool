-- A resolved error that returns in a burst of another one shares the 20
-- occurrences kept for errors never seen before.
DROP TRIGGER minute_capacity;
CREATE TRIGGER minute_capacity BEFORE INSERT ON events WHEN NEW.historical=0 AND (SELECT COUNT(*) FROM events WHERE project=NEW.project AND historical=0 AND received>=CAST(NEW.received/60000 AS INTEGER)*60000)>=CASE WHEN EXISTS(SELECT 1 FROM issues WHERE id=NEW.issue AND (count=0 OR state='resolved')) THEN 140 ELSE 120 END BEGIN SELECT RAISE(ABORT,'minute_budget'); END;

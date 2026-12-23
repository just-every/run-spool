-- What Spool would have done with another error tracker's history, kept so its
-- page stays readable. Nothing live reads or counts this table.
CREATE TABLE dry_runs (
 id TEXT PRIMARY KEY,
 project TEXT NOT NULL REFERENCES projects(id),
 created INTEGER NOT NULL,
 report TEXT NOT NULL
);

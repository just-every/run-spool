# Bulk triage

In **Issues**, select individual rows or use **Filters → Select this page**. Under **Bulk action**, choose **Mark reviewed**, **Open** (acknowledge), **Resolve**, **Reopen** or **Ignore**, then **Preview triage**. Inspect the complete selection before applying. Changing filters or pages clears selection. The selection covers at most the displayed 25 rows.

[Mark reviewed](REVIEW-INBOX.md) records review of the latest new or regression alert and leaves issue status unchanged. **No pending review** means applying the selection will leave that row unchanged. **Resolve** offers the [same four reopening rules](triage.md#understand-a-resolution) as a single issue. Check each issue's release in the preview. A late report from an older release can reopen a plain resolution.

`POST /api/projects/:project/bulk-triage` accepts 1 to 100 unique `issues: [{id, revision}]` with `apply: false` for a preview. Review uses `action: "reviewed"`. Status changes use `state` (`open`, `acknowledged`, `resolved` or `suppressed`) and the corresponding resolution or suppression options. Apply sends the same selection and action with `apply: true` and the returned `preview`.

Preview makes no changes. For a status change, Apply checks each selected issue's revision, occurrence aggregate and release watermark before changing any row, then commits all state changes and individual triage audit records in one owner-authorized batch. A stale selection, wrong project or changed owner authority refuses the whole operation. Refresh and select again after a conflict. Read-only, ingest and deploy grants cannot authorize this endpoint.

The existing archive and project/owner erasure custody cover the unchanged issue and triage-audit stores. Assignment and priority are separate from these bulk actions.

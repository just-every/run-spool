# Reports and saved views

Reports live in the workbench’s Reports view; administrators and project maintainers configure dashboards, saved reports and event tables under Settings. A report selects accessible projects or a TEAM-001 project team, explicit UTC window endpoints and an IANA time zone. Daily calendar boundaries follow that zone, including daylight saving. The underlying instant window and totals stay fixed when the zone changes.

## Daily check when new issues are zero

In **Reports**, choose **Current project**. For yesterday in UTC, enter yesterday at 00:00 as the start and today at 00:00 as the end, set the report time zone to UTC and select **Run report**. The start is included and the end is excluded. This read needs no test event or saved view.

Read the intake summary below **New issues**. Accepted errors can recur on existing issues. Check **Distinct regressed issues** too. Report refusals by reason even when Spool also accepted errors. An identical retry is a duplicate. A receipt marked **before this window** contributes nothing to the day's counts.

Hand off the project, UTC endpoints, new and regressed issue counts, accepted count, refusal reasons and counts, last receipt and any gaps. In the JSON export, use `metadata.outcomes` and the single-project `metadata.intake`. Times are Unix milliseconds. `lastReceived` is the latest retained live error before the end. `lastRefusedMinute` is the start of the latest refusal minute in the counter window. Either can be null.

**If interrupted, run each project again for the same closed UTC day.** Keep one row per project and day. Replace the partial row with the complete result, even if its counts fell. Adding the two reads counts the same receipts twice. Check the project list for missing rows. A rolling 24-hour view or the next day's first minute covers a different window.

Check **Users and observed session health** separately. A stored session update can change an earlier day's crash count. A single aggregate can describe many sessions. Zero observed sessions leaves crash-free health unknown, and error receipts alone cannot establish alert delivery.

Keep **unknown** for partial minutes, incomplete history, overlapping retention gaps or truncated results. If the report exceeds a limit, retry in smaller windows. An empty issue list, a capped page or a day without receipts cannot establish app health.

## Coverage and limits

Error totals count retained occurrences, including errors without a release. Named-release rows exclude those errors and disclose their count. SDK-008 supplies the one affected-user definition and unattributed-event count; cross-project totals sum project-scoped identities, without joining people across projects. SDK-005 supplies observed session health, its uncertainty and denominators. SDK sampling before receipt is unknown. Each result carries current retention cutoffs, recorded retention gaps and receipt-minute loss counters; overlapping counter reasons must not be added into one loss estimate.

Backlog reconstructs proven native lifetimes from capture history, triage and commit-resolution audit, and regression alerts. Missing, imported, regrouped or inconsistent history is excluded with issue identifiers and reasons. Acknowledge and repair durations measure the first explicit acknowledgement or resolution of a new/regressed cycle within the window. Review alone is separate. Resolution time does not establish a successful repair. Incomplete cycles are named rather than treated as zero. Ownership shows current team and assignment responsibility, not historical ownership.

Custom dashboards allow 12 widgets and 25 dashboards per organization, with named server refusals at capacity. Count, observed events/minute and affected-user widgets run the existing FIND-001 event predicates on the same occurrence. Grouping supports environment, release, level or a currently retained non-identity tag key. Session widgets query stored session observations by release, environment and dates, with release/environment grouping. Other predicates are explicitly refused because stored sessions have no event association. That association remains an unproved FIND-002 capability.

Event tables reference the existing saved review-query store and validation; they do not fork its grammar. `issue-search?eventTotals=1` adds a matching-occurrence count for reconciliation; default issue aggregates keep their existing shape and whole-issue counts. Previews disclose their 25-row cap. CSV/JSON exports use the saved query and window, refuse more than 10,000 rows or 8 MiB, and refuse incomplete grouped-widget exports. Reports additionally bound the project scope and projected source-row count before reading. All refusals ask for narrower scope; no bound silently truncates an export. CSV formula-like text is inert.

Sharing with a project team or organization role grants access to a definition only. Every read and export intersects current project membership, omits inaccessible widgets and reports only their count. An id with no accessible project is concealed as an unknown id. Shared links select a project the viewer can read, so they do not depend on the author’s project selection. Read-only members may export; billing, ingest, deploy, agent and service credentials confer no reporting access. Exports contain occurrence metadata and identity counts, never raw user values, frames or local variables.

Definitions, edits, sharing, shared reads and exports use AUDIT-001 safe aliases. Private archives include definitions and saved-query references with authors erased and all shares inactive. Restore sends nothing and restores no reporting authority. Figures are recomputed from retained data without event-derived caches. Project erasure removes its widgets/references and sole-project definitions; other project widgets survive. Installation-owner erasure clears authors and redacts supported personal text. Removed members lose access at the next door, with in-flight reporting authority fenced before return.

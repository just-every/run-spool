# Investigating an issue

Choose your project and open **Issues**. On a local copy, look here even if you
received no email. Local Spool sends none.

## Pick the next failure

1. Start with **Filters → Sort → Highest priority**. Within high, medium and low,
   active regressions come first, then active new alerts, then other issues.
   The latest receipt breaks ties. **Most occurrences** helps find volume, and
   **Latest received** helps find recent activity.
2. Choose a query under **Filters → Saved views**, or type
   `environment:production` into **Search issues**. Add `review:pending` to
   find outstanding alert reviews. Remove it to include reviewed issues that
   still need a fix. Clear other filters if a known issue is missing.
3. Open a row. Compare **Regressed in**, **Occurrence shown**, and
   **Issue impact → Release history** before deciding which release is affected.
   Check affected users and missing coverage alongside event volume.

**New** and **Reopened** await acknowledgment. **Open** means acknowledged.
**Resolved** follows a reopening rule. **Ignored** still collects events under
an archive condition. The **New or reopened** filter includes both kinds of
unacknowledged issue. Read-only access leaves the saved view and bulk action
controls hidden. You can still use **Copy search link**.

## Find a title from an earlier shift

Paste `GateError: Feed gate stuck` into **Search issues**. Spool turns it into
a type and message filter. The issue is found even if its row now says
`GateError: Latch travel blocked`, because a row shows only the newest title.
Several rows mean several issues had that message. Add `environment:` or
`release:` to narrow them.

Open the row and paste the same title into **All Events → Search events**.
Choose the event to check its time and release. The page address now names
that event. Copy it to come back to the same one while the event is retained.
To return to the list, use **Filters → Copy search link** or **Save current
view**.

## Check what was seen and reviewed

- **Unseen here** means this browser has yet to load evidence for the active
  new or regression alert. Loading the issue packet marks that alert **Viewed here**,
  including via a direct link. The list and alert feed leave it unseen.
  Browser storage keeps the alert ID across reloads when available. Without
  storage, viewing lasts only in memory. Resolved and ignored issues have no
  active alert badge.
- **Pending review** means the latest new or regression alert still needs
  explicit review, even if the issue has since been resolved or ignored.
  **Alert reviewed** can appear on an unresolved issue that is unseen in this
  browser. A later regression needs fresh review. Ordinary repeats and spikes
  leave the review in place.
- To check a particular issue, search for its short ID with other filters
  cleared. You can also use **Filters → Details → Show pending review**.
  A missing review label alone proves nothing. Spool does not certify who
  inspected a particular occurrence, or whether someone read a repeat that
  arrived after review.

To record a review, select the issue or **Select this page** under **Filters**.
Choose **Bulk action → Mark reviewed**, then **Preview triage**. Check the rows
and choose **Apply** to complete the review. Preview alone changes nothing.
Rows marked **No pending review** will stay unchanged.
If the selection changed, refresh, reselect and preview again. Reviewing leaves
status, assignment and events unchanged. See the [review inbox](REVIEW-INBOX.md).

## Trace a return across releases

Suppose you chose **In current release** for a failure in `r7`. It returned in
`r8`, then an old tab on `r6` reported a different message from the same
function. **Regressed in r8** identifies the return. **Last event release** can
say `r6` and the title can show the new message. An older release reporting
late cannot relabel the alert.

For default native grouping, the exception type and contributing file, function
and line matter. A changed message or release alone can stay in the same group.
Check **Grouping information** and the individual stacks before assuming the
same cause. Custom rules and other event formats can group differently.

In **All Events**, search for `release:r8 environment:production`. All event
conditions must match one occurrence. **Recommended** favors detailed evidence
among the latest 100 matches and can be older than **Latest**. Clear event
filters and choose **Latest** for the newest retained receipt across releases.
Use **Oldest** or **Browse** to compare the original message and build.
If the query has no matches, an occurrence still on screen belongs to the
group but falls outside that search. A failed read leaves the count unknown.
`!has:release` finds events without a release. Registration alone cannot confirm
deployment, and silence cannot confirm a repair.

## Reconcile counts

- **Issues** searches the project's full retained queue, 25 groups per page.
  Status counts and pending reviews cover all matches. Unseen counts and
  **Select this page** concern just the current page. A change of page or
  filter clears the selection.
- **Occurrences** counts all retained events of the matching group, including
  other releases. Use **All Events** with the same filters for matching events.
  `3 · 19 more not sent` means at least 22 failures at that location. Only
  three have individual evidence. The SDK reports skipped repeats on later
  events, so some may never be counted. These numbers cannot tell you how many
  people were affected.
- **Evidence packet** includes up to ten recent events within its byte limit.
  **Alerts → Alert feed** shows up to 100 recent alert records. Several can
  concern one issue. A burst of spikes can push a regression out of the feed
  while the issue keeps its badge.
- The separate `GET /api/projects/:project/issues` list returns up to 100
  groups, or fewer with `limit`. It takes active regressions first, then new
  alerts, then other groups. Its loaded selection does not limit the
  [Issues search](INVESTIGATION.md).

## Return after an interruption

**Filters → Save current view** keeps a query for this project. Select it again
to undo temporary narrowing. **Copy search link** keeps the current filters
and sort, starting on page one. Copy it again after editing. Reload reads the
URL, so a draft filter or page position can be lost. The results reflect current
evidence. A saved view is private, and a link grants no access.

**Copy link** on an issue points to `/projects/<project>/issues/<issue-id>`.
You can also open `/projects/storefront/issues/STOREFRONT-1A3` or search for
the short ID in any case. A merged issue's alias opens the survivor. For a
particular occurrence, keep the address after the event loads, including both
`event` and `occurrence`. The event must still be retained. A link does not keep
an event search, review stamp or selection frozen.

## Understand a resolution

**Resolve** offers four reopening rules. Check which one was used.

- **Resolved · reopens on the next event** is the default in the issue form.
  The next eligible event reopens it, even in an older release or with no release.
- **In current release** uses the latest release observed for this issue,
  falling back to the latest project release if needed. A later release
  reopens it. Same-release repeats stay resolved by default and follow the
  project's recurrence setting.
- **In next release** uses the latest project release when resolved. A failure
  in a release ordered after that boundary reopens the issue.
- **In a named release** reopens on the first occurrence in a previously unseen
  target or in a later release. If the issue already occurred in the target,
  repeats there follow the project's recurrence setting.

With the last three choices, older releases and events without a release count
without reopening the issue. If there is no release yet, **current** and
**next** reopen on the first eligible event with a release. Check the recorded
resolution on the issue. The latest receipt alone cannot tell you the rule.
Native releases use registration order. For
[Sentry releases](SENTRY-RELEASES.md), check the project's ordering rule.
[Commit citations](SHORT-IDS.md) can also resolve an issue in a named release.

## Inspect the source and capture

Mapped stacks put the original file, line and column first. **Generated source**
means no original position was found for that frame. One missing-map message leads
to **Upload map**, with the occurrence's release and known debug ID selected.
Maps must also match the exact build. Adding a map enriches current lookup without
rewriting the event's original receipt. **Details** retains the exact generated
frames, IDs and diagnostics; Escape closes Details and returns keyboard focus.

**Resolved** records your decision. A quiet feed cannot prove that a repair worked
or that every error was captured. The issue's evidence packet excludes credentials
and source contents, but review its remaining free text for personal data before
sharing it.

In **Capture**, the installation snippet includes the absolute address of this
Spool service. Download the helper into your application's bundle, allow that
application's exact browser origin, and use its project key and registered release.
Trigger an error in that application and choose **Check for events**. A new project
shows a waiting state until an event is accepted. Recorded attempts with no
accepted event show that state explicitly; inspect Capture receipts for the
actual reason and available repair action. A retained old issue is not evidence
of recent accepted capture.

Form drafts and selected upload contents stay in memory while moving within the
app. They are cleared by reload, sign-out or session expiry; they are not saved to
the server merely because a form was filled.
Returning to a contextual source-map upload keeps its edited release, debug ID
and selected file. Choosing Upload map on another issue offers to keep the draft
or explicitly replace it; replacement clears the old file. Registering a release
also preserves an edited map draft.

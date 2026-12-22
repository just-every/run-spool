# Move a Sentry organization into Spool

For a direct Errors CSV and the Business agent’s normal import commands, see the [move-in guide](../docs/SENTRY-MOVE-IN.md). Use an authorized offline Sentry Web API capture for detailed organization history and roster. The Business agent can apply it with its own installation credential. The capture adapter, native import, roster admission and rule approval make no requests to Sentry. Historical events bypass live alert evaluation. For a populated installation, take a private backup before starting.

Spool checks the native sign-in rate limit before creating or linking an admitted member’s operator account. The local mail-sink regression in `tests/sentry-import/admission-review.mjs` checks that the member stays pending after HTTP 429 and can sign in once the mailbox budget is available.

## Choose projects for issue and event history

Work in a private directory on this computer. Start with the original, complete
Web API capture. List the organization and project IDs, slugs and display names
locally. Choose by **ID**. A name can occur more than once.

```sh
umask 077
node scripts/sentry-export.mjs "$CAPTURE" --list-projects
# Example IDs only. Repeat --project-id for each additional project.
node scripts/sentry-export.mjs "$CAPTURE" "$WORK/selected" "$WORK/selection.json" \
  --project-id 4100 --project-id 4102
jq '{organization,projects,parts}' "$WORK/selection.json"
```

**Omitting all project flags exports the full organization.** Use a fresh output
directory. Stop on any error. Check the IDs against the organization and project
slugs already used at the destination. Spool keys native projects by those slugs.
Keep the input, listing and receipt local. Inspect the selected files for sensitive
text in messages, tags, stacks and breadcrumbs. Project selection follows record
ownership. It cannot separate applications inside one project or remove mentions
of other applications in a chosen event.

For each event, the selector keeps the last exception and its displayed stack
locations, or the event message when there is no exception. It keeps breadcrumb
labels, times and scalar HTTP and navigation details. Frame locals, message
parameters, extra entries and arbitrary breadcrumb data stay on this computer.
The selector also leaves out issue priority, archive conditions and source text, so issues selected this way are
recognized later only by an identical stack. Use the full capture when known errors must stay known.
If a field needed for history contains a record or names a different project as
its owner, selection can stop before writing any parts.

Only the new `selected/part-*.json` files go to preview or archive. Even dry-run
uploads and retains its file. Use the existing import connection. For example,
with an owner session and **earlier history in this organization**, run the
following for one part at a time in number order. Omit `--catchup` only on the
first part of a first import.

```sh
part="$WORK/selected/part-001.json"
org=$(jq -r .organization.slug "$WORK/selection.json")
node scripts/sentry-import.mjs dry-run --endpoint "$SPOOL" --session-env SPOOL_OWNER_SESSION \
  --file "$part" --catchup > "$part.plan"
jq '{counts,rejected,differences,fingerprint}' "$part.plan"
```

Review the plan before continuing. Earlier rows marked `gone` are retained.
A narrower field set can cause replacements. Stop for conflicts, rejections or
unexpected changes. In particular, an existing shared version with a different
set of native targets can conflict. Keep the same selection across parts.

```sh
plan=$(jq -r .planId "$part.plan")
node scripts/sentry-import.mjs apply --endpoint "$SPOOL" --session-env SPOOL_OWNER_SESSION \
  --organization "$org" --plan "$plan" --fingerprint "$(jq -r .fingerprint "$part.plan")"
node scripts/sentry-import.mjs reconcile --endpoint "$SPOOL" --session-env SPOOL_OWNER_SESSION \
  --organization "$org" --plan "$plan" > "$part.check"
jq -e '.ok == true' "$part.check"
```

The selector keeps captured issues and their available event details, project
parents and referenced releases. Shared versions carry only the project links
needed by those records. Each project needs issues. Missing parents, ambiguous
IDs, incomplete pages or competing builds for one project release require a
corrected capture. The local receipt describes the selection. Mixed response
hashes, cursors, free-form omissions, unrelated fields, viewer subscriptions,
people, keys and settings stay out of the parts. Normal import limits and
permissions still apply. For a whole organization including roster and rules,
use the separate instructions below.

## Detailed organizational capture

1. Capture each organization's project, release, team and member list, each team's member list, each project's issue list with `query=` for all states, and each retained event's detail. Keep complete pagination and use the same source organization throughout. For classic issue alerts collect the project's `rules/` endpoint. Spool also accepts the documented workflow and detector responses. Set the envelope's optional `viewerMemberId` to the **organization membership ID of the authenticated requester** who read those issues. Omit it if unknown. Sentry's `isSubscribed` describes only that requester. Each additional viewer requires their own authorized capture. Do not infer subscriptions from assignments or participants.
2. Run from the Spool checkout and keep source files in a private working directory. On a paired computer, use `--agent-token-env SPOOL_IMPORT_TOKEN` as described in the move-in guide. The fixture at `tests/fixtures/sentry/lantern-api-capture.json` is synthetic and credential-redacted. Use `rer install`, `rer setup` and `rer dev --host localhost` for a local rehearsal. Back up a stopped installation with `rer export --output exports/before-move.rer` before starting dev.
3. Read the dry run's rejected records, differences, field ledger and loader and rule omissions. Resolve unexpected losses before applying the fingerprint. For multipart captures, use the sequence in the [switching guide](../docs/SENTRY-SWITCHING.md). Apply each part and reconcile it before proceeding.
4. For a manually authorized owner-session import, review the role and project scope for each admissible person. Admission is a separate owner decision. On a fresh installation the roster command uses the captured organization name and slug for the native directory. Change a decision to `hold` to leave that person out. Apply checks the displayed identity, role and projects against the current proposal before creating a directory or admitting anyone. Replay the same reviewed roster file after an interruption. A changed version or source revision needs a new review. Keep the private source and restore point through cutover.

```sh
umask 077
node scripts/sentry-export.mjs "$CAPTURE" "$WORK/parts" "$WORK/capture.json"
node scripts/sentry-import.mjs dry-run --endpoint "$SPOOL" --session-env SPOOL_OWNER_SESSION \
  --file "$WORK/parts/part-001.json" > "$WORK/plan.json"
jq '{organization,planId,fingerprint,counts,rejected}' "$WORK/plan.json"
org=$(jq -r .organization "$WORK/plan.json")
plan=$(jq -r .planId "$WORK/plan.json")
fingerprint=$(jq -r .fingerprint "$WORK/plan.json")
node scripts/sentry-import.mjs apply --endpoint "$SPOOL" --session-env SPOOL_OWNER_SESSION \
  --organization "$org" --plan "$plan" --fingerprint "$fingerprint" > "$WORK/apply.json"
node scripts/sentry-import.mjs reconcile --endpoint "$SPOOL" --session-env SPOOL_OWNER_SESSION \
  --organization "$org" --plan "$plan" > "$WORK/reconciliation.json"
jq -e '.ok == true' "$WORK/reconciliation.json"
# After reviewing the proposed rules and destinations for this plan
node scripts/sentry-import.mjs approve-rules --endpoint "$SPOOL" --session-env SPOOL_OWNER_SESSION \
  --organization "$org" --plan "$plan" --fingerprint "$fingerprint"
node scripts/sentry-roster.mjs review "$SPOOL" SPOOL_OWNER_SESSION "$org" "$WORK/roster.json"
jq '.members[] | {sourceId,name,email,state,sourceRole,role,projects,decision}' "$WORK/roster.json"
node scripts/sentry-roster.mjs apply "$SPOOL" SPOOL_OWNER_SESSION "$org" "$WORK/roster.json" > "$WORK/people.json"
jq .counts "$WORK/people.json"
```

## Field and behavior mapping

| Sentry source | Result in Spool |
| --- | --- |
| Organization ID, slug, display name, region and capture window | The journal keeps the envelope. The slug scopes import history. Roster admission uses the display name on a fresh native directory. An existing directory keeps its identity. |
| Team ID, slug, name, date, project references and team members | Owner roster review retains source IDs, names, dates and membership. Team-member roles and project links determine proposed access. The native directory can assign one team to a project. A unique supported name can fill an empty or default assignment. Ambiguous teams remain visible in source review. |
| Member ID, email, display name, organization and team roles, date, pending, expired, user ID, active, suspended and managed flags | Eligible regular, manager and billing members become active native directory members after the owner's admission. A manager's project roles remain limited to exported scopes. Owner and administrator roles require native authority. The existing installation owner stays owner. Inactive, suspended, unavailable, pending and expired source identities are held. The roster address must match a verified address on the active source user. Identity collisions, managed identities, restricted roles, and Sentry’s `idp:role-restricted` and `partnership:restricted` flags require review. Re-plan a v7 proposal before a new admission. No invitation or confirmation is sent. A newly admitted person uses ordinary native sign-in when they later visit. A sign-in request prepares the native identity. Spool binds the reviewed project scopes after native confirmation. Mail-off local development does not deliver email sign-in links. |
| Source sign-in credentials, sessions, SSO membership and verification | No sign-in authority travels in the export. A source verified address can bind the capture viewer's preferences to the same address on an independently authenticated native operator. |
| Project ID, slug, name, creation time and platform | Deterministic native project identity scoped by organization and slug, scrubbed display name, creation instant and platform in the picker. Project access stays native. |
| Client key ID, active flag, rate limits, loader settings and DSN | The owner receipt inventories key settings. The export adapter removes credentials before upload. Spool cannot receive traffic sent to Sentry's hostname. Old DSNs do not authenticate to Spool. Future intake needs an authorized endpoint and a Spool DSN. No key is issued by the move. |
| Classic alert ID, name, conditions, filters, environment, action match, frequency, actions, target, creation date | The source definition becomes a reviewed rule proposal. The owner can approve rules with the same plan fingerprint. Supported settings become native. A missing destination or unsupported condition stays visible. The fixture's four rules are created disabled. Native destination eligibility and the configured notification policy apply at cutover. |
| Release version, creation date, projects and event distribution | Each linked project gets a native release, ordered sequence and build. Several distributions for a single native release are refused. Commit counts remain source history. |
| Issue ID, short ID, title, status, first and last seen, count and affected-user count | The native issue keeps stable identity, localized timestamps as instants and open, resolved or suppressed state. The detail shows Sentry's event and affected-user totals beside copied history. Control characters and long titles are normalized for the 200-character display. The original stays private. |
| Issue priority, substatus and status details | The Sentry priority becomes the issue's chosen priority. An archive with a date, an event count or a user count keeps that condition, and "until escalating" uses the busiest hour in `stats` or the average hour. Count windows (`ignoreWindow`, `ignoreUserWindow`) stay in private source history. "Resolved in release", "in the next release" and by commit decide which later release counts as a regression. |
| The same error arriving here later | One native issue continues the imported one in the state people left it, without a new-issue alert. It is recognized by the group the captured event forms here, by a custom fingerprint, or by the same exception types, files and source text at the failing line. Line numbers may change between releases. When the captured event has no source text, only an identical stack matches. The imported issue leaves the open list and keeps its history. |
| Issue notes and activity | Not in the capture. Copy notes with `spool.issues.comment` as described in the move-in guide. |
| Project privacy settings | `scripts/sentry-privacy.mjs` prepares Spool scrubbing rules from Retrieve a Project and lists what has no equivalent. The owner saves them. |
| Issue assignee, permalink and subscription | The issue shows the scrubbed source assignee and whether it was a team or user. The label does not route work to an unrelated native identity. Permalinks remain source references. An attributed viewer's subscription or explicit mute is effective for a matching active source identity and authenticated Spool operator. An ordinary false preserves the absence of a subscription. A native manual change takes precedence. Undo withdraws the imported preference and private archive restore leaves it inert. |
| Event ID, issue ID, platform, release, environment, tags, time, exceptions and frames | Native historical occurrences preserve group links, timestamps, release and environment. String tag pairs pass through evidence scrubbing. The captured level takes precedence over the native default. User identity tags, including Sentry’s reserved user tag, are excluded. Conflicting tag values or corresponding release, distribution, environment and level fields are rejected. The importer selects the final exception and the located stack Sentry displayed. The native diagnostic column is zero-based. Raw stacks, earlier exceptions and extra frame fields remain private source history. |
| Event user identities, attachment bytes and inaccessible links | Native issue history carries Sentry's aggregate user count. It does not reconstruct personal identities from samples. External links are never fetched. Attachment bytes require a separate source and native storage. Declared omissions travel with the manifest. |

After admission the native directory owns the member. The directory keeps unconfirmed scopes separately until native sign-in. Erasing a project withdraws its pending scopes. The member can still sign in to surviving projects. Removal and role edits remain authoritative. Imported roster edits fence undo and catch-up on affected records. An owner can inspect each held identity and reason in the roster receipt. Settings → Members shows active admissions and the imported roster. The issue detail's Discussion section shows the signed-in person's effective subscription.

## Timed local rehearsal

On 2 December 2026 a fresh mail-off Spool installation imported the fictional Lantern Atlas capture. The owner agent used the public HTTP door. The rehearsal included a private pre-import backup, a complete second pass and Chromium checks. Times are elapsed on one Codex Cloud worker.

| Operation | Minutes |
| --- | ---: |
| Frozen install, including time queued behind another local verification | 17.90 |
| Noninteractive setup and first owner claim | 2.18 |
| Pre-import export | 0.23 |
| Start local dev server | 0.67 |
| Dry run, apply and reconcile | 0.19 |
| Compare records and replay the data import | 0.17 |
| Approve four rules, replay and inspect them | 0.02 |
| Review and admit the directory | 0.03 |
| Replay admissions and check people and project teams | 0.03 |

From starting dev to passing the final browser assertion took 1.76 minutes, including startup, owner-session acquisition and browser navigation. The receipt reconciled 4 projects, 8 releases, 40 issues, 80 events and 56 proposals (48 people, 4 teams and 4 rules), with 5 duplicate rows and 0 rejects. The first directory receipt recorded 43 admissions, the existing owner and 4 held people. Replay found 44 existing members and the same 4 holds. The isolated suite checked 20 issues against source fields. Chromium opened READER-1, READER-2, READER-3, READER-8 and READER-10 and inspected Members, Releases and Alerts. The test also compared mail, invitation, credential, operator, token and project-grant counts before and after the move.

## Field receipt for the fixture

The dry run classified 3,636 scalar values and empty containers. It mapped 266 directly, transformed 2,338, kept 1,028 outside native history and recorded four credential redactions. No record was rejected. The table groups the receipt by source collection and reason. Array indexes appear as `[]`. A null or empty object has its own path. The organization and capture window are envelope metadata, described above.

For the exact record, JSON pointer and reason in your own capture, run this against the private plan.

```sh
jq -c '.sentry.fields[] | {kind,sourceId,location,path,disposition,reason}' "$WORK/plan.json"
```

| Collection | Disposition | Source fields | Reason |
| --- | --- | --- | --- |
| events | transformed | `/dateCreated`, `/entries/[]/data/values/[]/stacktrace/frames/[]/colNo`, `/entries/[]/data/values/[]/stacktrace/frames/[]/filename`, `/entries/[]/data/values/[]/stacktrace/frames/[]/function`, `/entries/[]/data/values/[]/stacktrace/frames/[]/lineNo`, `/entries/[]/data/values/[]/type`, `/entries/[]/data/values/[]/value`, `/entries/[]/type`, `/environment`, `/eventID`, `/groupID`, `/platform`, `/release/version`, `/tags/[]/key`, `/tags/[]/value` | Converted, scrubbed or bounded by the native historical projection. |
| events | unmapped | `/user/id` | Not represented in native history; private source only. |
| issues | mapped | `/count`, `/id`, `/shortId` | Retained as native identity or source provenance. |
| issues | transformed | `/assignedTo/name`, `/assignedTo/type`, `/firstSeen`, `/lastSeen`, `/status`, `/title`, `/userCount` | Converted, scrubbed or bounded by the native historical projection. |
| issues | transformed | `/priority`, and the parts of `/statusDetails` and `/substatus` that decide when an archive or a resolution ends | Converted, scrubbed or bounded by the native historical projection. |
| issues | transformed | `/isSubscribed`, `/subscriptionDetails/disabled` | Viewer-specific preference. Effective only for a matching active source member and signed-in Spool operator; local choices take precedence. |
| issues | unmapped | `/assignedTo`, `/assignedTo/id`, `/permalink`, `/subscriptionDetails`, `/subscriptionDetails/reason` | Not represented in native history; private source only. |
| keys | redacted | `/public` | Credential removed before upload; only an exporter marker remains. |
| keys | unmapped | `/dateCreated`, `/dsn/public`, `/id`, `/isActive`, `/label`, `/name`, `/projectId` | Unsupported source collection; no native target or authority is created. |
| members | mapped | `/id`, `/user/id` | Retained for roster or ownership review. Native membership needs separate owner admission. Source login credentials and ownership rules never activate. |
| members | transformed | `/dateCreated`, `/email`, `/expired`, `/name`, `/orgRole`, `/pending`, `/user/emails/[]/email`, `/user/emails/[]/is_verified`, `/user/isActive`, `/user/isManaged`, `/user/isSuspended` | Retained for roster or ownership review. Native membership needs separate owner admission. Source login credentials and ownership rules never activate. |
| members | unmapped | `/user`, `/user/email`, `/user/emails/[]/email`, `/user/emails/[]/is_verified`, `/user/name` | Not represented in native history; private source only. |
| projects | mapped | `/id`, `/platform`, `/slug` | Retained as native identity or source provenance. |
| projects | transformed | `/dateCreated`, `/name`, `/teams/[]/id`, `/teams/[]/slug` | Converted, scrubbed or bounded by the native historical projection. |
| releases | mapped | `/projects/[]/slug`, `/version` | Retained as native identity or source provenance. |
| releases | transformed | `/dateCreated` | Converted, scrubbed or bounded by the native historical projection. |
| releases | unmapped | `/commitCount` | Not represented in native history; private source only. |
| rules | mapped | `/dateCreated`, `/id`, `/name` | Retained in the private source definition and linked by the rule proposal. |
| rules | transformed | `/actionMatch`, `/conditions/[]/id`, `/environment`, `/filterMatch`, `/frequency` | Converted to the proposed native rule settings. |
| rules | transformed | `/actions/[]/id`, `/actions/[]/targetIdentifier`, `/actions/[]/targetType` | Linked to a destination for approval review. |
| rules | unmapped | `/filters` | Unsupported source collection; no native target or authority is created. |
| team-members | transformed | `/id`, `/teamRole` | Retained for roster or ownership review. Native membership needs separate owner admission. Source login credentials and ownership rules never activate. |
| team-members | unmapped | `/dateCreated`, `/email`, `/expired`, `/name`, `/orgRole`, `/pending`, `/teamSlug`, `/user/email`, `/user/emails/[]/email`, `/user/emails/[]/is_verified`, `/user/id`, `/user/isActive`, `/user/isManaged`, `/user/isSuspended`, `/user/name` | Not represented in native history; private source only. |
| teams | mapped | `/id`, `/name`, `/slug` | Retained for roster or ownership review. Native membership needs separate owner admission. Source login credentials and ownership rules never activate. |
| teams | transformed | `/dateCreated`, `/projects/[]/slug` | Retained for roster or ownership review. Native membership needs separate owner admission. Source login credentials and ownership rules never activate. |

Public response schemas used for the fixture include [organization](https://docs.sentry.io/api/organizations/retrieve-an-organization/), [projects](https://docs.sentry.io/api/organizations/list-an-organizations-projects/), [members](https://docs.sentry.io/api/organizations/list-an-organizations-members/), [teams](https://docs.sentry.io/api/teams/list-an-organizations-teams/), [team members](https://docs.sentry.io/api/teams/list-a-teams-members/), [client keys](https://docs.sentry.io/api/projects/list-a-projects-client-keys/), [alerts](https://docs.sentry.io/api/monitors/fetch-alerts/), [releases](https://docs.sentry.io/api/releases/list-an-organizations-releases/), [issues](https://docs.sentry.io/api/events/retrieve-an-issue/) and [event details](https://docs.sentry.io/api/events/retrieve-an-event-for-a-project/).

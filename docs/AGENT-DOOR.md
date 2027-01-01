# Spool's agent door

Spool serves its triage engineer at `/mcp`. Discovery is `server/discover`, with
canonical OAuth resource metadata at `/.well-known/oauth-protected-resource/mcp`.
The supported protocol versions are `2026-07-28` and `2025-11-25`. March 2025
batching is refused. `/agents` shows company policy, agent activity and decisions;
`/agents/approvals/{id}` shows an exact pending or completed action.

This adoption declares the mandatory tools, policy, pause, audit and idempotency
capabilities, and the optional events capability. `spool.events.list` (scope
`events:read`) reads retained changes that the sponsoring person may see: agent
and native-door record changes, approvals, reviews and policy adoption. Events
about project records also need `spool:evidence`. SDK intake is not an event.
It lists oldest first and checks at most 40 records a call: pass `cursor` as
`after` to read on until no events come back and the cursor stops moving.
Resources, prompts and subscriptions are not offered through MCP: discovery
identifies them as refused, their lists are empty, and calls return
`capability_not_declared`. Multi-sponsor, mail-edge, resource-refresh, timed,
dual-host, queued and native-owner lifecycle families remain unscoped; this
declaration makes no completion claim for them.

A Business access token names a durable Business person, an agent, consent and
scopes. Signed Business settings at `/api/rer/business-settings` bind the owner
and existing native teammates by ID. A token's email never chooses its sponsor. It must match that person's current
native address; a stale address requires a fresh token and cannot rebind identity.
Team invitations and project grants use Spool's native team lifecycle. Roster
sync does not grant project access or turn an existing native member into an
organization administrator. An inactive, removed or unmapped person cannot act.

The company chooses autonomous, review, approval or blocked for each class.
An unanswered, expired or paused policy authorizes no action. There is no product
preset that turns a caller's confirmation or imported text into approval. Native
project roles, current grants, revisions, recipient controls and repository
consent still apply. Approvals bind `revision` and `summary_sha256`; concurrent
native changes can make an otherwise approved action stale.

## Read and report times

Every time that a tool returns as a number is in Unix milliseconds and has its
ISO form in UTC beside it, under the same name with `_iso` added:

```json
{"received": 1797768000000, "received_iso": "2026-12-20T12:00:00.000Z"}
```

Give people the `_iso` value, converted to their time zone if needed. Do not work
a time out from the number. Use the number for arguments such as `from`, `to`
and `at`. An answer that repeats your window in `filters` or `scope` dates it
too. A time that is absent or `null` has no `_iso` field. Times that are text,
such as those in `spool.events.list`, refusals and approvals, are already ISO.

* A grouping proposal returns `input` exactly as it was submitted. Its window
  is repeated with ISO times in `input_window`.
* The CSV of `spool.issues.export` ends with the columns `first_seen_iso` and
  `last_seen_iso`.
* Numbers inside captured evidence, such as an event's contexts and tags, stay
  as the app sent them.
* The direct HTTP reads `/occurrences` and `/feedback-reports` keep their
  version-1 rows, with `received` as a number only. Use
  `spool.occurrences.list` and `spool.feedback.read` for rows with ISO times.
* Repeating a change with its idempotency key returns the saved answer
  unchanged. One saved by an earlier Spool version has no `_iso` fields.

## When a call waits for a person

On MCP `2026-07-28`, Spool first returns `input_required` with a `requestState`.
Clients that can open links also get the approval URL. If the same call repeats
with that state while it waits, Spool returns `approval_required` with the link
and keeps the handle in `_meta["com.runeditrun/approval"]`. This creates no
second request and runs no action. Only a person can approve it.

Clients on `2025-11-25` get `approval_required` with the address of the
approval page on the first call. In an installation linked to a Business the answer also
carries `business_request`. Pass those arguments unchanged to the Business tool
that `next` names, so the owner sees the question at once. Send it once, then
tell the person you work for that it is waiting.

A waiting request outlives an unrelated new policy: Spool weighs the current
policy again when the person says yes. Pause, Stop and a withdrawn consent end the
requests they touch; the agent asks again afterwards. A request that waited for a Business
answer when Spool was updated to this version is refused as `approval_unbound`;
make the call again.

The owner's yes needs proof of who they are. Opening Spool from the linked
Business is that proof, without a mail. Someone who came in by the installation
claim or `rer signin` can read and pause, and is asked to prove it before
deciding.

An alert or paging rule an agent proposed still sends by itself after a person's
yes, until it is turned off.

## Your own agent

The owner opens **Agents → Let your own agent in** (`/agents/keys`), names the
agent and picks what its key may do. The key is shown once. No Business account
is needed.

On a fresh standalone installation, making the first key starts the default
agent policy unless you already saved answers. **Look and work** can use its
tools straight away. The default asks the owner about gated steps and money,
sets no spending allowance and lets other actions run within the key’s access.
Review **What this opens** or save your own answers in **Agents** first.
Later keys share the installation’s policy.

Updating Spool leaves existing keys and saved answers, including every No,
as they were. If there was already an agent key, a project agent key, or prior
agent activity, making another key does not start the defaults. If a key still
shows no tools because answers are missing, open **Agents**, review and save
the policy, then reconnect. A linked Business still controls its policy.
Pause, stopped keys and existing approvals keep their effect.

* **Look** reads evidence: issues, packets, releases and alert rules. It opens no
  tool that writes; a write answers 403.
* **Work** also triages, groups, proposes fixes, and handles releases,
  deployments, alerts and follow-ups. The company policy decides each act, asks a
  person where it says so, and Pause stops it.

Connecting projects, people's access, project keys, stored-data limits and
erasure stay with the owner. An alert that needs a company's recorded consent
refuses an own key too. **Stop** on the same page ends a key at its next request.
A key also ends when its owner loses access or hands the installation over.

## Turn agents' imports off

In an installation linked to a Business, its agents may bring records in under
the company policy. The owner turns that off, and on again, under **Agents**.
Off refuses new imports with `imports_closed`. The progress of an import and its
undo stay open. Pause closes imports too, and `RER_IMPORT_DOOR=off` closes them for
the installation whatever the owner chose. The owner's own importer in Settings
is not affected.

## Connect a company application

After the designated owner has been claimed and Business has bound its sponsor and adopted the company policy, call `spool.projects.connect` through `/mcp` with the `spool:projects` scope and an idempotency key. The installation owner sponsors the access and security changes that issue the first project credential. When setup adds the default new-issue email route to the installation owner, the company's policy for live changes also applies. A company that allows the operation autonomously needs no owner session or per-project confirmation. A company's review, pause and revocation settings also apply.

Supply `workspace`, `projectId`, `name` and `ingestKeySha256`. Generate a random 32-byte ingest key in the application's private configuration and hash its lowercase hex text. Optional fields are `website` (an exact HTTP or HTTPS origin such as `https://checkout.example`), `release` and `build` (defaults `1.0.0` and `local`), and `ownerName` (the initial display name of the existing owner). Spool creates the organization if needed and connects the project, registered build and exact-project ingest grant in one transaction. The result contains `id`, `name`, `created` and `sentry_dsn`: the address for an unmodified Sentry SDK, with `INGEST_KEY` where the key you generated goes. An exact retry returns it again.

A project made with `spool.projects.create` starts with no key. Finish it with one `spool.projects.connect` call: pass the returned `id` as `projectId` and the same `name`. This works for later projects and for imported or restored ones, whose keys are never carried over, and `created` is then `false`. Once a project has any key on record, live or revoked, connect accepts only an exact retry. A different workspace, an unknown second project ID or a conflicting credential is refused, and `next` in the refusal names the way forward.

Under a company policy that decides by effect, creating and connecting a project is work in the company's own tool. Connecting a project that already holds issues but never had a key also moves live errors from the previous tracker, so the company's rule for that change decides.

### Allow another website

`spool.projects.connect` allows the `website` it is given. For a further browser address, such as a staging site, call `spool.projects.allow_origin` with `project` and `website`. It uses the `spool:projects` scope and the company's policy for security changes, and a reviewer can undo it. The website can then send errors and can read nothing. `spool.projects.origins` lists the allowed websites. A person removes one under Settings.

### Add an ingest or deploy key

Call `spool.credentials.create` with `project`, `kind` (`ingest` or `deploy`), `keySha256` and an optional `name`. Generate a random 32-byte key in private configuration and send only the SHA-256 of its lowercase hex text. Spool never sees or returns the key. The tool uses the `spool:projects` scope and the company's policy for access and security changes. The sponsor must be able to manage that project's keys. Repeating the call with the same key changes nothing. A revoked key cannot be added again. Agent keys still need a person in Settings.

### Page the person on call

An error can wake the person on call through the company's Oncall. You need the `oncall` tools of that installation too, a service there with someone on its rota, and the company's policy or a person's yes for steps 2 to 5. Check first whom it would reach with `oncall.policies.read_rota`. No key passes through you, so make none for this: Spool makes it, keeps it and gives you only its fingerprint. After a person approves a step, repeat the same call with the same `idempotency_key`; for a read, send back the `requestState` you were given.

1. Choose a source ID for Oncall, such as `spool-web-app`. Its event address is `https://YOUR-ONCALL/api/ingress/spool-web-app`.
2. Call `spool.alerts.connect_oncall` with `project`, `label`, that address as `endpoint`, and the `service` ID and `environment` that `oncall.services.read` shows. The answer has the destination's `id` and `keySha256`.
3. Call `oncall.integrations.create_source` with that source ID as `id`, the same `service`, `credential: {"sha256": keySha256}` and `revision: 0`. Its answer repeats the event address: check that it is the one you gave Spool.
4. Call `spool.alerts.test` with the destination's `id`. Oncall receives a TEST event that pages nobody and closes at once. When it passes, call `spool.alerts.review_test` with that `id` and the test's `id` as `testId`.
5. Propose a rule to the owner before you turn it on. A good first one is `kinds: ["new_issue", "regression", "reactivation"]` with `conditions: {"minUsers": 3, "environment": "production"}`: new and returning errors, once they hit three people within 24 hours. People are the users your app names in its events; events from Spool's own SDK count browsers. `environment` here is the name your app sends to Spool; without it, errors from staging can page too. Send it to `spool.alerts.preview` with `channel: "webhook"`, `windowMs: 300000` and `threshold: 2`, then to `spool.alerts.create` with the returned `token` as `previewToken`.

One open error is one page. Resolving or ignoring it in Spool closes the alert in Oncall. If Oncall does not take a page, Spool keeps offering it and mails the owner. The project's quiet hours hold pages too. The preview shows them as `quietHours`; ask the owner whether to keep them, and they can change them under **Alerts → Digests and snoozes**.

A person's yes to a rule that is on covers its pages. They go out without another question, also at night while agents are paused, until someone turns the rule off or changes it, or your access is withdrawn. If the company's policy let you turn it on without a person, Pause holds its pages. Spool mails the owner when a page has waited ten minutes.

If the preview refuses because no event names a user, send user IDs from the app first or leave `minUsers` out. [What to expect](ALERT-DELIVERY.md#page-the-person-on-call) has the details.

To turn a rule off, take its `revision` from `spool.alerts.read` and send all of its fields to `spool.alerts.update` with `enabled: false`: `kinds` as a list and `window_ms` as `windowMs`. Leave `conditions` out to keep them as they are.

### From a new project to a checked fix

1. Create or connect the project as above. In the app, use the installation's origin as `endpoint` with the project ID, ingest key, release and build. See [Connect your app](capture.md). An app with a Sentry SDK (Ruby, PHP, Java and others) takes a DSN instead: `spool.projects.list` gives it as `sentry_dsn`, and your ingest key goes in place of `INGEST_KEY`.
2. Add a deploy key. Put it in the build's environment and [upload the source maps](capture.md#3-upload-the-source-maps) before serving the build. The upload also registers the release.
3. After an error arrives, read `spool.packets.read`. `events[0].currentLookup[].original` holds the original file, line, column and function. The answer is short: the newest event in full and a line for each of the nine before it. Pass `detail: "full"` for the evidence of all ten; a project agent key gets that by default. If nothing arrives, `spool.outcomes.read` counts refusals by reason.
4. Assign the issue with `spool.issues.assign` and record the pull request with `spool.repairs.record`.
5. Build and upload the fixed release. Once it is live, use `spool.repairs.record_fact` with `deployed` and its release, and resolve the issue. Use the affected flow in that release, then record `exercised` with what you did.
6. Read `spool.repairs.read`. `observation.verdict` is measured by Spool. A healthy release sends no errors, so capture stays unproven until one event arrives. If `no_capture_from_release` remains, send one deliberate error with `captureException` from the fixed release. It opens its own issue and can alert people. `no_recurrence_after_exercise` means the flow was recorded as used, capture works and the failure has not returned. `recurred` means it came back.

For ordinary setup, use health, the signed owner claim and `spool.projects.list`. Owners use their normal sign-in and land in the workbench. For a local checkout, see [rer setup answers](install.md#set-up-a-company-from-answers).

### Verify intake quietly

When intake proof is required before real traffic, call `spool.projects.verify_intake` on the paired installation's `/mcp` door. Use the existing `spool:projects` scope, the current company policy for the standard class and a project sponsor who can manage its ingest keys. Request the scope through `app.access` for the confirmed installation. Compute `ingestKeySha256` from the actual application key as stored, with no trailing newline. Keep the raw key and access token private.

Send a JSON-RPC `tools/call` with these parameters, using a fresh `idempotency_key` for each new check. Retry a call with the same key and arguments to retrieve its original result.

```json
{
  "name": "spool.projects.verify_intake",
  "arguments": {
    "project": "checkout",
    "release": "1.4.0",
    "build": "web-4",
    "ingestKeySha256": "<64 lowercase hexadecimal characters>",
    "idempotency_key": "<unique request ID>"
  }
}
```

Record `structuredContent.outcome: "verified"` with its project, release, build, `sampleId` and `checkedAt`. The server checks the active project key, native normalization, intake filters and registered release/build against its own synthetic envelope. No issue, occurrence or alert is created. Use the signed-in **Verify intake quietly** action for the same receipt in the workbench. An application posting to `/api/ingest/{project}` always enters ordinary capture and alert admission, including when its payload resembles a setup sample.

### Dry run over the old service's history

Before a company switches, call `spool.projects.dry_run` to see what Spool would
have done with its old error tracker's history. It needs `spool:projects` and a
sponsor who can manage the project.

```json
{
  "name": "spool.projects.dry_run",
  "arguments": {
    "project": "checkout",
    "from": "2026-03-01T00:00:00Z",
    "to": "2026-03-31T00:00:00Z",
    "source": "Sentry",
    "cases": [{
      "id": "CHECKOUT-1A",
      "title": "TypeError: total is undefined",
      "count": 3,
      "alerts": 1,
      "events": [{
        "at": "2026-03-04T19:00:00+10:00",
        "type": "TypeError",
        "message": "total is undefined",
        "frames": [{"file": "src/cart.js", "line": 12, "function": "cartTotal"}]
      }]
    }],
    "idempotency_key": "<unique request ID>"
  }
}
```

Errors in the period that a Sentry import brought into the project are used
without being sent. To add the old service's alert count to one of them, give a
case with its Sentry short id and no events. Send everything else in `cases`,
including checks and slow pages the old service caught (`kind`). Use `unconnected` for
an error from an app or job nobody will connect to this project: replaying it would
show an issue Spool never gets. Every time needs its zone, and an event without a
`level` counts as an error. List frames with the throwing line first.

The call replays the events, oldest first, through the same code that receives
live errors, with the project's current grouping, filters, release rules and
alert rules. This happens in a temporary store that is emptied afterwards.
It sends nothing, and changes no issue, event, count or alert in the project.

The answer has `basis` (always `replay`), `period`, `ran_at`, `cases`,
`headline`, up to six `measures`, up to 12 `examples` with the worst first, up to 100
`others` in short, `not_compared` and `url`. Each case has its `alerts`: when, why and
where to. The page at `url` shows every case to anyone who can open the project.
Spool keeps the ten newest dry runs of a project. Backups leave them out, and
erasing the project removes them.

When Spool split problems the old service kept whole, the answer also has
`grouping_rules`: how many it `split`, how many of those a rule would have
`joined`, `issues_now` and `issues_after` for this history, and a `policy` with
its `revision`. The policy is the project's own rules with the new ones after them.
A rule is proposed only when it takes in every event of its problem and none of
another problem here. The rest are in `not_joined` with the reason (`why`). For
example, a `TypeError` gets no rule on its message, because the language raises it
for faults all over the code. To use the rules, [set them](#set-a-projects-grouping-rules).

`better` compares what the two services did:

- `old`: the old service told someone when Spool would not have, or told them
  sooner, or Spool refused events, or Spool took a known error for a new one
  because its line number moved in code without a function name.
- `new`: Spool told someone where the old service told nobody, or the old service
  told someone about a crawler or a browser extension that Spool leaves out.
- `same`: both kept one problem and told someone equally often. Both can be wrong.
- `null`: the two cannot be ranked, for example when Spool joins problems the old
  service kept apart, or quiet hours held an alert and you gave no `alertTimes`. Read the `note` and ask the owner.

An alert counts when a rule that has a working place to send to picks it up,
once however many people and places it goes to. Count the old service's `alerts` the
same way. Give `alertTimes` when you know them: a rule about how often an error
happens sends when its window ends, which can be later than the old service did.
When a return reached nobody because no rule passes it on, look for `misses_returns`
in `spool.alerts.read`.
An alert that the project's quiet hours hold counts when they end. With `alertTimes`,
a problem the old service told someone about in the night then reads as `old`.

Spool does not watch checks or scheduled jobs, so a case with `kind: "check"`
reads as nobody told. When its `id` or `title` is the monitor slug of a job
whose check-ins this project [passes on to Uptime](CHECK-INS.md), it reads as
not judged: Uptime watches that job's schedule and decides whom to tell.

A Sentry export does not say when Sentry alerted. Work it out from its alert rules
and each issue's first event, `set_regression` and `set_escalating`, and tell the owner
that you did. Leave `alerts` out where you cannot. When Spool joins problems, `with`
names the others. The `examples` are the 12 worst cases, `others` the next 100 without
their notes, and `unlisted` counts the rest: the page has them all.

An export often holds a few events of an error that happened often. Give its full
`count`. When you know when the others happened, give one event with `times`, `until`
and `people`. Do not guess: without them the answer says what a rule about how often
errors happen would need. Spool accepts 120 events a minute in a project, and 20 more
of errors it has not seen, so it refuses most of a flood.

One dry run takes up to 500 cases, 2,000 events and 1 MB. Repeats count towards
the 2,000, except those past Spool's limit in a minute. For more, use shorter
periods. Alert rules on figures for the whole project do not run, and source maps
are not applied.

Give browser errors their `page` and `userAgent` (`request` in Sentry). Without them
the replay cannot say which errors Spool would refuse because the project does not
list their website, or leave out as a crawler's. Give the stack as the browser sent
it, which Sentry keeps as `rawStacktrace`: Spool groups by those file and function
names, and by the line where a built file has shortened the function's name. It never
groups by column, so two faults on one line of a built file become one issue.

Give what people did with a problem in `decisions`, or the replay cannot show an
error that came back after a fix. In a Sentry export, read them from the issue's
`activity`. Only what people did counts: leave out `set_regression` and
`set_escalating`, which are the old service's own answers.

| Sentry activity | `action` |
|---|---|
| `set_resolved` | `resolve` |
| `set_resolved` with `inNextRelease` | `resolve_in_next_release` |
| `set_resolved_in_release` | `resolve_in_current_release` |
| `set_ignored` | `archive` |
| `set_ignored` with `ignoreUntilEscalating` | `archive_until_escalating` |
| `set_ignored` with a time, a count or a number of people | `archive_until` with `until`, `archive_until_count` or `archive_until_users` with `count` |
| `set_unresolved` | `reopen` |

An issue that a script or agent resolves in Spool without a `mode` is resolved in
its current release. If it returns in that release, nobody is told. Use
`resolve_in_current_release` to see that.

## Set a project's grouping rules

With `spool:grouping`, an agent can change which errors count as one problem. The
[rules](GROUPING-RULES.md) are the ones the owner sees in **Settings**.

1. Take `policy` and `revision` from a dry run's `grouping_rules`, or read the
   present ones with `spool.grouping.read_rules` and add to them.
2. Call `spool.grouping.preview_rules` with the whole `policy`. It says how many
   problems the stored errors make now and would make, what joins, what splits, and
   gives examples. Look for different faults that would become one. It changes nothing.
3. Call `spool.grouping.save_rules` with the same `policy`, its `revision` and the
   preview's `token` as `previewToken`. Company policy treats this as a live change:
   it is allowed, or one person approves the whole set after reading the preview.
4. Run `spool.projects.dry_run` again with the same history. It uses the saved rules.

`spool.grouping.undo_rules` puts the set before the present one back. If someone
changed the rules since your preview, saving and undoing are refused with
`revision_conflict` and `current_revision`: read and preview again. Rules decide
about errors that arrive after them. Issues that exist stay as they are.

An agent that may not save can still suggest a rule with `spool.proposals.create`.
A person decides about that one in **Settings**.

## Find an error from a reported reference

Use the application's project and the [reference shown after capture](capture.md#show-an-error-reference).
On the installation's HTTP `/mcp` door, send these `tools/call` parameters with
a current `spool:evidence` grant. Replace the sample UUID with the exact
lowercase `eventId`. No issue ID is needed.

```json
{
  "name": "spool.occurrences.read",
  "arguments": {
    "project": "web-app",
    "eventId": "97e61b73-83a4-4c92-91bf-390ca29c49da"
  }
}
```

Read `structuredContent` as follows.

* `eventId`, `occurrence` and `received` (Unix milliseconds, with `received_iso`
  beside it) identify the retained receipt. Top-level `release` and `build` belong to that capture. A duplicate
  delivery of the same envelope points to the same occurrence.
* `issue.id` is its current group, including any grouping correction.
  `issue.state` is current. `issue.resolution_mode` describes the reopening
  rule and `issue.resolution_release` names the resolution boundary when
  available. A boundary can remain on a reopened issue.
* `issue.regression` gives the active regression's release and build, or
  `null` when there is no active regression alert. For example, an event in
  1.0.0 can belong to an issue that reopened in 1.1.0. A delayed 1.0.0 event
  does not change which release reopened it. Missing or withheld labels are
  `null`.

The UUID is a lookup hint only. It grants no access, identifies no person and
proves no billing or payment outcome. Use the known project only. The same
UUID can occur in another project. Standard read policy, sponsor access,
consent, Pause and Stop still apply. Project agent keys stay project-bound.

This read accepts the native SDK's UUIDv4 format. Missing or malformed input
returns `invalid_arguments`. A filtered, missing, expired or inaccessible
occurrence can return `not_found`. Stop there. Do not search messages, try
other projects or infer what happened from missing evidence. The list tool
ignores undeclared selectors and repeats the ones it used in `filters`. This lookup reads only the currently retained
row, with no fallback to historical receipts. After expiry, reuse of an ID
can identify a different occurrence. Always generate a fresh ID per error.

## Match a problem report and follow its fix

Problem reports can arrive anywhere: a feedback board, a mailbox or a chat.
Spool needs no connection to that place. The agent carries a few facts between
the two tools.

1. If the report includes an error reference, use the lookup above. Otherwise
   call `spool.occurrences.list` with `from` and `to` around the reported time
   (Unix milliseconds, `to` is exclusive), and `release` if known. The same
   window works in `q` as `after:2026-10-05T09:00Z before:2026-10-05T09:15Z`.
2. Check `filters` in the answer first. An argument missing there was ignored,
   and the rows and `total` cover more than you asked for. Follow `next` until
   null before you say how many match.
3. Compare each row's `steps`, `function` and `message` with what the person
   described. One fitting row is good evidence. Several fitting issues, or
   none, means the report is not matched. Ask the person for the time or the
   error reference. Receipt time can trail the failure when a device was
   offline. Widen the receipt window through reconnection. Check the
   occurrence's own release and build. Compare the reported time with
   `reportedAt`, the client's unverified event time in Unix milliseconds.
   A null value leaves it unknown.
4. Put the link to the report and your reason in `spool.issues.comment`. Record
   the occurrence and issue short id beside the report too, because issue
   search does not cover notes. Write times as ISO dates. Long digit runs
   are stored as `[number]`. Leave out names, addresses and message text.
5. Record the change with `spool.repairs.record`, then each fact you have
   evidence for with `spool.repairs.record_fact`. Resolve the issue with
   `resolution: {"mode":"named","release":"2.4.1"}` so a tab on a release
   ordered before the fix cannot reopen it.
6. After release, call `spool.occurrences.list` with `issue`, the fixed
   `release` and `from`. Zero rows means something only if that release is in
   use: repeat the call without `issue`. Read `spool.repairs.read` for the
   observed outcome and `spool.notifications.read` for a return, on each
   round, before you tell anyone it is fixed. Check
   [delayed events](OPERATOR-CORRECTIONS.md#did-the-repair-hold) in
   `observation.evidence.timeConflicts` when present. Reopening follows the
   release rule and alone cannot date the failure.

Many people meet an error without reporting it. `spool.affected.read` counts
them. Spool does not say who they are.

`spool.issues.comment`, `spool.repairs.record` and every read that takes an
`issue` accept a short id such as `CHECKOUT-1A`. Changes that need a revision
use the full `id` returned with it by `spool.issues.read`.

## Supported triage work

### Rank issues in a release window

To decide what to fix first, call `spool.affected.read` through HTTP MCP with
`spool:evidence` for the authorized project. Use the exact release name and
two Unix millisecond timestamps. For the last hour, take `to` once with
`Date.now()` and set `from` to `to - 3600000`. Example `tools/call` parameters
for a fixed hour follow.

```json
{
  "name": "spool.affected.read",
  "arguments": {
    "project": "checkout",
    "release": "1.1.0",
    "from": 1797768000000,
    "to": 1797771600000,
    "sort": "affectedUsers",
    "limit": 25
  }
}
```

Read `structuredContent.scope` back. The window includes receipts at `from`
and excludes those at `to`. Each event must match both the release and the
window. This covers all builds and environments, including retained imports
(counted separately in `historicalEvents`). An older release received late
counts toward its own release in the receipt window.

* `issues` ranks by distinct known users, then events. Try
  `sort: "occurrences"` to put event volume first, especially when identity
  is sparse. Ties use the other measure, latest matching receipt and full
  issue ID, all descending. Optional `status` selects the current issue
  state and defaults to `all`.
* `events` includes `unattributed` occurrences. `affectedUsers` counts
  distinct retained native client IDs or policy-permitted Sentry user keys.
  These identifiers can represent installations or shared accounts.
  A null count means unknown. Report both figures when some events lack
  identity. Use `totals` for the entire query. Adding per-issue counts can
  double-count users.
* Check `coverage` for release registration, project events without a release
  in the interval and possible retention gaps. `projectRemovalCutoff` is
  the greatest project cutoff recorded with actual removals. It cannot
  say which releases lost evidence. A quiet window leaves upstream sampling,
  missing capture and repair success unknown.
* Pass `next` back as `cursor` with the same scope, sort and limit (1–25)
  until null. Pages read current retained data. Restart if capture, grouping,
  policy or retention changes during the read.
* For one result, omit the cursor and add `issue` set to its exact
  `issues[].id`. Keep the release and interval. Read `spool.issues.read`
  with the same project and ID for context and current revision.
  `activeRegression` gives the current reopening release and build, which
  may differ from the window and from `last_release`. Withheld labels are null.

To report on a period with several releases, such as a working week, send
`project`, `from` and `to` without `release`. `totals.affectedUsers` then counts
each known person once across every release and issue, including events that
carry no release. Adding the totals of separate releases counts returning
people again. `scope.release` and `coverage.releaseRegistered` are null for this
read. To drill into one issue, use a release window or the read below.

The original `spool.affected.read` with only project and issue covers all
retained history for that issue. Likewise, filtering `spool.issues.search`
by release selects issues whose counts still cover their full history.

### Work the queue through HTTP MCP

Start with `server/discover` and `tools/list` at `/mcp`. Use the company's
current grant for this installation. `spool:evidence` covers reads and
`spool:issues` covers triage writes. The project-key CLI and stdio aliases
keep their existing evidence and proposal permissions. They cannot assign
work or read the project roster. A person who has read-only project access
cannot sponsor a write.

1. Choose the authorized project from `spool.projects.list`. For a short list
   use `spool.issues.list` with `state: "open"` and a limit up to 100. For the
   whole queue use `spool.issues.search` with `project`, optional `status`,
   `release`, `q` and `sort` (`priority`, `latest` or `occurrences`). Pass
   `next` back as `cursor` with the same filters until it is null. Collect the
   IDs before changing their sort order. Search shows priority and the current
   `assigned_member` ID. A null ID means no eligible native member is linked.
   A legacy label or an imported name alone cannot identify an assignee.
   Each row's `resolution_release` names the recorded fix boundary and
   `regressions` counts how often the issue came back, also after it was
   resolved again. `spool.issues.export` with `format: "json"` returns both for
   every match at once.
2. Read `spool.issues.read` with the project and issue. Use its full `id` for
   writes, and give a person its `url`, which opens the issue on this
   installation. Rows that only refer to an issue call it `issue_url`.
   Use `spool.occurrences.list` for retained builds and
   `spool.occurrences.read` for a reported SDK UUID. A project release can have
   several builds. Keep the occurrence's exact build with its receipt.
   `spool.occurrences.export` returns the errors themselves since a date, for a
   company that [goes back to Sentry](SENTRY-SWITCHING.md#going-back). A
   project's own agent key cannot use it.
3. Use `spool.issues.assignees` with `project`. Choose an exact `members[].id`
   from the returned names and IDs. Send it as `member` to
   `spool.issues.assign` with `project`, `issue`, the current `revision` and
   a fresh `idempotency_key`. Use `member: null` to clear responsibility.
   Assignment neither grants access nor sends a notification.
4. For `spool.issues.set_priority`, send `project`, `issue`, `priority`
   (`high`, `medium` or `low`), `version` copied from the issue's
   `priority_version` and a fresh `idempotency_key`. Read the issue again for
   its new priority and revision. Use `spool.issues.update` with
   `state: "acknowledged"` to acknowledge it. Where offered,
   `spool.issues.discussion` accepts `next` as `cursor` for older activity.
5. Retain the receipt for each change. Retry with the same arguments and
   key. On `revision_conflict`, read the current issue and reconsider the
   change before making a new request. Standard policy covers assignment,
   priority, acknowledgement and ordinary resolution. Review records the
   change for a reviewer. An approval request waits for the designated
   person even if a later policy allows new calls autonomously.

### Check the outcome

Read a sanitized issue, bounded packet, capture-loss/traffic context and native
outcomes. Create an inert split, merge or rule proposal. Submission does not
apply grouping, alter alerts or change capture. The separate grouping preview,
apply and undo actions retain native occurrence and revision fences.
`spool.grouping.read` reads the current native correction catalogue, so a client
can select a current preview instead of assuming an older preview still exists.

To check a reported return, call `spool.issues.read` with `project` and `issue`.
Use the returned ID and revision for `spool.issues.update`. Every new event
raises the revision, so a request that may wait for approval, such as
`state: "suppressed"`, sends `version`, copied from `priority_version`, instead.
To resolve in the
current release, send `state: "resolved"` and `resolution: {"mode":"current"}`
with a fresh idempotency key. Retry the same action with the same key.

A resolve that names no `resolution` means `current`: only an event from a later
release reopens the issue. An app that sends no release never reopens it, so
use `{"mode":"plain"}` there and the next event does. The answer's `resolution`
gives the mode used, its release and, in `reopens`, which events bring the
issue back. The project API answers the same way.

Read the issue again. `resolution_release` names the resolution boundary.
When `attention.kind` is `regression`, `attention.payload.release` identifies
the release and build that reopened it. A delayed event can change
`last_release` afterwards. `count` covers retained occurrences.
`recurrence.olderRelease` and `recurrence.sameRelease` count recorded repeats
while resolved across the issue's history. `recurrence.regressions` counts
regression alerts. These counts can overlap under same-release reopening.
Retries leave the issue unchanged. The 24-hour `duplicate` total in
`spool.outcomes.read` covers the whole project.

Record a JavaScript reproducer for a mapped occurrence and request its bounded,
single-use native runner handoff. Source bytes stay out of ordinary resources.
Only the isolated workerd runner gets the selected modules, with no inherited
production environment, network or filesystem. Queued, unsupported, expired,
not reproduced, reproduced and failed remain distinct. An agent-originated run
retains its sponsor and consent and invokes the shared door again when claimed;
Pause, revocation or native narrowing can stop it before execution. A different
agent or consent cannot take over its queued run. An erasure continues for the
person and agent that started it, under a renewed consent too; what still holds
it is in [PROJECT-ERASURE.md](PROJECT-ERASURE.md). A current person retains
native completion authority.

### Suggest a scrubbing rule

When an error shows private data, call `spool.privacy.propose_rule` with
`project`, `selector`, `pattern` and `method`. It checks the rule against the
project's current policy, counts its matches in the 100 newest occurrences and
returns a `url`. It stores nothing. The owner or a project maintainer opens the
link, previews the rule in Settings and saves it. Call the tool again to see
`saved: true`. Describe the shape of the private value in `regex`; the link
carries that text, so never put the value itself in it. See
[server scrubbing rules](SENTRY-SCRUBBING.md).

### Propose a draft data PR

1. Use `spool.fixes.create` with `spool:fixes`, the project, reproducer,
   confirmed run, repository, base, flow and a new `idempotency_key`. This
   records an inert proposal. Keep its workflow `id`. A retry with the same
   arguments and key returns the original answer.
2. Use `spool.fixes.read` with `spool:evidence`, project, issue and optionally
   workflow `id` for a fresh decision. The first page includes active work,
   `capacity` and up to ten historical workflows. Pass `next` as `cursor` for
   older history. Read `activity`, `nextAction`, `states` and `receipts`.
   After deployment, read [exposure](REPRODUCE-AND-FIX.md#3-who-tried-the-fix-and-what-did-they-report-last)
   separately from `spool.repairs.read`. A `reached` verdict meets the exposure
   criterion only. In `exposure.denominators`, `rollout.share` counts anyone who
   ever reported the fixed release or later in the window. Compare
   `cohort.reachedOnFixedRelease` (affected clients who reported the flow with
   capture) with `cohort.affectedUsers`. Read `latestSessions.all`, `.affected`
   and `.affectedWithCapture` for each group's last session receipts, including
   ties and missing reports. Report `currentUse` as unknown. The operator
   decides whether the evidence supports closure.
3. With both scopes, the preparing Business agent can discover a usable
   `proofReference` and `permission.kind` on the workflow. For `exact`, a
   person approved the saved grant on the issue card, subject to its expiry.
   For `standing`, the installation owner explicitly allowed recurring draft
   data PRs for this agent, sponsor, client and consent on this project,
   repository, base and GitHub App connection. The choice starts off. Only
   the native owner can make or withdraw it. A standing decision leaves the
   one-off approval fields empty. Once recorded, an exact grant governs that
   workflow, including renewal after expiry.
4. Call `spool.fixes.advance` with project, workflow `id` and a fresh
   `idempotency_key`. Supply the non-secret `repository_grant` reference in
   `params._meta["com.runeditrun/native-proof"]`. Missing proof needs a
   native decision. The external action still requires current access,
   provider consent and company policy. Wait for any separate company
   approval. Pause, Stop, loss of authority and withdrawal can prevent a
   pending request from running. Never retry an uncertain write under a
   fresh proposal. Ask the operator to [reconcile the original workflow](REPRODUCE-AND-FIX.md#recover-an-interrupted-step).

The GitHub executor writes only the generated branch and
`.spool/reproducers/{id}.json` data file, then opens one draft. Standing
permission ends there for that proposal. An exact grant covers later reads
of the PR, checks and deployment comparisons. Spool never supplies a code
repair, merges, deploys or invokes GitLab. Named preparation, native permission
use, company approvers and provider receipts are distinct. Live permissions,
proof references and leases stay out of private archives.

A `fix_workflow_budget` refusal means this issue already has ten active
workflows. An expired grant alone frees no slot. A confirmed merge clears
the slot after outstanding provider work is settled. History remains
readable. Recheck capacity after reconciliation before starting new work.

Recognized archives from before agent attribution retain their original schema,
inventory and checksum checks. Restore adds only the historical person-owned
defaults: repairs are recorded by `owner`, and grouping proposals have no agent
preparer. It does not create consent, credentials or permission to resume work.

Both sizes of `spool.packets.read` include the newest three repairs by creation
time. A `repairs_omitted` gap gives the included and available counts. Read
`recordedBy` with `trust`. It describes the original entry only. The `owner`
category includes an authorized administrator, and `agent` identifies an agent
entry. Neither identifies the recorder or sponsor.

Each check has a `reportedBy` value. `facts.reportedBy` gives the reporter of
each currently recorded approval, merge, deployment and exercise. These values
are `person`, `agent` or `unknown`. Older records can use a local audit link
that does not travel with an archive. New reports preserve the category on
restore. Never assume an unknown reporter was the original recorder.

Links, notes, checks and facts are claims. Use `observation` for the measured
outcome and its limits. A restored repair's observation is historical.
`verification` describes current proof for the newest entry. Quiet or lost
telemetry remains inconclusive.

In `spool.repairs.read` and both packet sizes, trust a snapshot event as the
original only when `snapshot.events[].state` is `retained`. That requires
the same event ID and occurrence. `removed_by_retention` means the original
is missing, including after deletion. `legacy_unverified` means an older
snapshot saved only an ID and an event with that ID exists today. It may
be a replacement. Treat it as a gap even if its receipt time precedes or
equals the repair time. Never attach the current payload as historical proof.
The repair read uses the same recorder categories as the packet. See
[returning to 0.7.88 with repair history](../OPERATIONS.md#returning-to-0788-with-repair-history)
before switching builds or restoring an older backup.

`spool.repairs.read` can select a
repair by native ID within its issue and returns its current revision;
`spool.access.read` can similarly select a native member before a narrowed grant
update. Missing selected IDs return `not_found` under the same native authority. Recording an observed deployment
records a native release manifest; it does not perform a deployment or notify a
provider.

The registry also includes native alert, follow-up, member, credential-retirement,
retention and project-erasure operations. Their saved native preview, consent,
visibility, revision and outbox restrictions still apply. Enabling a notification
rule is not evidence that a notice was delivered.

A person's yes to a saved alert rule or overdue-work destination is also the yes
to its messages. Turning one on is therefore *live* and *external*. The approval
names when it sends, the people or addresses, the way and the most it sends. The
yes is kept with that configuration revision and that audience. From then on the
messages are Spool's own work, by mail, Slack, webhook and Oncall alike: they do
not enter the agent door, a daily limit of the policy does not count them, and a
refused mail or page is tried again like any other. They stop when someone turns
the rule off or changes it, when the agent's access is withdrawn or the person it
works for leaves, and when the policy's answer for *external* is *blocked*. They
do not stop when agents are paused or a Business policy has expired: a pause at
midnight must not silence the alert someone counts on. Turn the rule off to end
its messages. When the person who said yes has left, or the messages would go to
someone else, each message asks again. A wider rule asks again and the approved
revision keeps sending until then; a narrower one keeps the yes. A person who
becomes part of a member or team destination later is left out until a person
says yes again. An approval given in Spool 0.7.84 counts as such a yes.

Without such a yes the messages are the agent's work. If the policy lets agents
send outside, they go out by themselves and Pause holds them. If it asks first,
or a project manager chooses **Ask me for each message** on `/agents`, each
message waits for its own approval. That request is made once per policy revision. When it is declined or
expires, the message closes with that reason, and a message older than 25 hours
closes as `alert_too_old`. `/agents` lists every rule an agent saved, what it
sends and why it may not, and takes one yes for each. `spool.alerts.read` and
`spool.followups.read` return the same as `sending`.
 Erasure is irreversible and
uses the native count-only preview and plan hash. Retention is not project
erasure. Native configured schedules and provider receipts must be inspected
separately from the agent's configuration action. Standing alert, follow-up and retention configuration retains its original
native person, agent, consent, operation and configuration revision atomically.
Later worker effects without a person's yes enter the same door through
invoke-only tools. They are
absent from MCP discovery and cannot be called by a client. Current native
permissions, Pause, revocation, Business stop and configuration revision still
fence the final effect. This does not declare the optional queued-lifecycle
conformance family or qualify every native schedule/provider boundary.

For the native email destination TEST, only the active installation owner or a
confirmed active native teammate bound by signed Business settings counts as an
internal recipient. A matching email domain, unconfirmed invitation, destination
label or caller confirmation establishes no Business membership. Removing the
native member or signed binding makes a fresh TEST external again; a previously
held internal TEST is refused if its recipient's binding changes before approval.
Outside saved email recipients retain a known counterparty and recipient count
of one. This bounded classification does not qualify domain or workspace rules,
other notification tools, real provider delivery or paid usage.

## Native erasure and relay custody

`src/domain/agent-door/artifact-map.mjs` inventories every installed agent table
and column. Native project and installation-owner erasure use the released
custody helper in the existing erasure transaction, with the native operation's
ID and requested time. They redact private calls, approvals, reviews, audit,
events and usage facts in place. Ordered, value-free decision chronology and
permitted numeric accounting remain. A peer's unrelated custody stays unchanged.
Native capture/effects share the existing erasure fence; count-only native
erasure management remains resumable. Retired approvals and Undo cannot restore
an erased value or execute their earlier authority.

Replay aliases use the installation's existing `SESSION_SECRET`, outside D1.
The private alias and relay tables never enter native archives or restore. The two
value-free erasure tombstone tables do travel: `agent_door_retired_refs` (retired policy
references and their erasure marker) and `bs_retired` (SHA-256 digests of an erased
person's roster address and Business member id, with their invite number), so a restored
installation cannot list or name an erased person again. Their rows hold no name, address or id.
Completed calls retain their original 30-day replay horizon. Migration
`0099_agent_custody_replay_relay.sql` backfills legacy completed calls from
`created_at`, leaves running/pending calls unexpired, and preserves any earlier
expiry. Admission and native scheduled cleanup purge expired calls and aliases
atomically. In-window replay returns only `subject_erased` and its tombstone;
after that horizon the old key is a new request under current native authority.
The ordinary native portability checkpoint refuses older archive resurrection.
Applied main migrations remain unchanged; recovered, unapplied migrations have
new identities after main's ledger.

Signed `POST /api/rer/agent-decisions` enters the same pre-auth door. Its relay
holds only decision and installation Business IDs; projections come from the
erasure-aware audit. Business-held projections are external custody, retired by
tombstone pulls and the relay's stop, authority and unreachable rules. The relay
is dark until an authorized Business pulls; this adoption initiates no provider
or platform traffic. Durable Business person mappings survive a stop so signed
policy can still narrow authority, while stopped/detached Business tokens,
held calls and native effects are refused. Unclaimed installations pass null
trust and keep the existing native person and project-client boundaries.

## Compatibility and limits

The `spool-agent` CLI and stdio MCP package retain the four historical evidence
aliases and inert proposal submission. Their schemas and effects come from the
shared production registry. A project agent key gets the full packet unless it
asks for `detail: "summary"`, so an older checkout of either keeps working. Existing exact-project API aliases use that same
door. Canonical list results use an `items` array inside an object; compatibility
clients retain their historical responses. Pagination cursors are opaque and
valid only for their original query and order; compatibility aliases preserve
native validation status codes. Raw proposal aliases require an
`Idempotency-Key` header. A project key cannot apply grouping, perform provider work, manage access
or read another project. Dev-minted keys still require the private local gate
and are refused by the deployed entry. A failed Business JWT never falls back
to a project key.

Retry a supported mutation with its original arguments and idempotency key.
A fresh key asks for a new operation; it does not reset a single-use runner
claim, reapply an already applied correction or bypass a destination's send
window. The revoke-only credential tool has a closed target-only schema:
undeclared confirmation, class or grant fields refuse with `invalid_arguments`
before changing a native credential. Send only its declared identifier and the
door's idempotency key.

Native tools contain bounded projections and mark outside text untrusted.
Packets never grant raw identity, source-map bytes, source bytes or credentials.
Private reads are policy decisions. Native person and agent changes retain
events, read through `spool.events.list`; subscriptions are not offered.

Spool exposes no money-moving, payment, merge, deployment or general shell tool.
Provider cost is not money moved. Base provider spend caps are not enforced:
local cap saves are refused and adopted Business caps are marked `not_enforced`.
Native quotas, sandbox restrictions and provider consent remain authoritative.
The registry's capacity limits are request capacities, not a spend guarantee.

`agent-surface.json` is generated from the runtime catalogue and native
journey. Regenerate it with `pnpm agent-surface:generate`; check it with
`pnpm agent-surface:check`. `pnpm test:agent-door` exercises the emitted
production Worker, signed identity/settings, scoped clients, native people,
reviewer Undo and the specialist path. The seed pins the published rer CLI in `package.json`; the door, settings and actor runtime carry matching source recorded at Base `8b925fa5ffaa577df9f2e4ebab6ede8af5155baa`.
Normal `rer verify` runs the installed shared conformance harness. The seed's
existing suite selector can limit local application checks to touched flows;
it does not disable the shared harness or change its failure exit. The existing
CI owner-ui job also runs that installed harness after hosted-output and hydration
checks, preserving its failure exit and the existing shard count.

The verifier declares a disposable GitHub App binding generator and an isolated
provider network edge, plus fresh native projects, captures, sandbox observations,
member targets and exact-project clients for each policy phase. Only the paid
network edge is substituted; native authorization, persistence and consent run
in the real Worker. Provider fixture keys are generated per run and never saved.

The published declaration check accepts the existing owner-account sender binding.
Native audit target checks now follow the cursor beyond the first 200 rows.
The released narrowing probe
now accepts closed-schema injection refusal without changing native revoke
arguments. Native held erasure, tombstones, reviewer Undo and worker custody
have dedicated tests. The Base adoption acknowledgement still lists at most
20 tool names per class (`policy-store.ts`); canonical `tools/list` and the
manifest retain the complete registry. Native runner and source work emits no event
of its own. Neither limitation is a passing optional conformance result. Spend caps remain unenforced.

The refreshed portability runtime includes the optional Worker migration-evidence
adapter. Spool has not declared its build plugin or connected that adapter to its
archive service, so legacy ledgers through the Worker restore route remain
unqualified. The automatic Node library restore and the Worker route are separate
proof boundaries. No Worker legacy-restore acceptance follows from the library
archive regression.

## Installer grants

A manager with a standing Business grant for the installation’s Cloudflare account and `workers:write` can deploy a project-bound specialist. First pair the reported Spool app with Business and verify its active native owner at the serving origin. The catalogue listing is `errors-workbench`. The deployment receipt, serving Worker and pairing must agree on origin, installation and issuer. Preserve the installation’s saved import choice.

Use Spool’s pinned rer 0.2.282 and pass `SPOOL_INSTALLER_PROJECT_ID` through the ordinary deploy’s private environment file. Use the exact native ID of an existing project. The deployment declares `installerJob` as `issue-triage`. The controller records `installerKey.job`, `installerKey.kid` and `installerKey.keyFile` in `.rer/deploy/<environment>.json`. Resolve the filename beside that state file. The private key is mode 0600. The deployed `RER_AGENT_INSTALLER_KEYS` ring and the deployment receipt contain the public half.

From the manager’s private working directory, issue the grant to a private file. Supply the canonical HTTPS origin and the key path resolved from state.

```sh
rer agent-grant issue --origin "$SPOOL_ORIGIN" --key "$INSTALLER_KEY_FILE" \
  --job issue-triage --scope 'spool:evidence spool:issues spool:propose' \
  --agent-id "$SPECIALIST_ID" --agent-name 'Errors specialist' \
  --expires-in 604800 --out "$PRIVATE_GRANT_FILE"
```

This example asks for seven days. Choose the intended lifetime at issuance
(3,600 to 7,776,000 seconds). To rotate, the authorized installer signs a
fresh request for the same agent, job and scopes and stores the new grant
privately. The prior grant is superseded. Its expiry never moves. Under
the effect catalogue, rotation also requires the existing live project
binding and predecessor policy. A read or a retry of the signed request
cannot renew access.

For Business access, read `bearer_max_lifetime_seconds` from the protected
resource metadata. Bearers longer than 15 minutes must be issued over 30
seconds after policy adoption and end on a new policy sequence. Refresh
through Business within the company's consent and expiry choices. A bearer
alone cannot keep an expired or paused policy active.

The grant receipt includes the installation, source commit, release version, agent, native sponsoring owner and project. The project is selected at issuance. The signed request provides the agent identity and the three scopes. An adopted, unexpired signed company policy is required to use the bearer. A local pause, company Stop or revocation takes effect on later calls.

| Scope | What the specialist can do | Policy class |
| --- | --- | --- |
| `spool:evidence` | Discover its project and credential, page through issues, list eligible assignees and inspect proposal and project evidence | Standard |
| `spool:issues` | Assign, set priority, acknowledge or resolve using the native revision or priority version | Standard for these changes. Entering or leaving suppression is live. |
| `spool:propose` | Submit a grouping proposal and its rationale for staff review | Standard |

With that same bearer, call `spool.projects.list` and then `spool.credentials.list` with the returned project ID. The credential lists `projectId`, `scopes`, the Business `issuer`, the native `issuerId`, the release and the expiry. Staff with project configuration access review pending advice under **Settings → Agent grouping proposals**. An owner can withdraw the grant under **Settings → Projects & keys → Details → Revoke key**. Reissuing for the same agent and job supersedes its previous grant. Private archives exclude installer authority.

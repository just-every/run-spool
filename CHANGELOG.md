## 0.7.96 — 2027-01-01

When your agent reads errors, Spool counts today’s use only for rules with a daily limit. The same applies when a worker continues an admitted operation. Every policy rule still applies. New top-level writes and their repeats still count all rules.

In the saved decision and pending request, a missing total means **unmeasured**. You cannot infer zero or recover that snapshot later. These changes do not establish a saving on a hosted installation.

If a reservation from today contains malformed class JSON, a read or admitted continuation with no daily limits can now finish and reserve usage where counting used to fail. A continuation can carry out work. The bad row remains. Calls that still count it, including reads and continuations with a daily limit and top-level writes and repeats, still fail with `execution_failed`.

### When approval is pending

On MCP `2026-07-28`, the first answer is still `input_required`, with a link for clients that support opening it. Repeat the same call with its own `requestState` while it waits and you get `approval_required` with the link and the same approval handle in `_meta["com.runeditrun/approval"]`. The repeat creates no second request and runs no action. Wait for the person to decide. Business clients on `2025-11-25` still get `approval_required` from the first call.

### Updating from 0.7.95

Stop intake, writers, schedules and cleanup. Isolate outbound delivery, drain workers and stop Spool. Keep the complete stopped installation privately, including SQLite WAL files, bindings, settings and installer state. Install signed 0.7.96 with its own lock on the same bindings. No migration is needed. Check key access, policy, pending approvals, release pairs, issues and receipts before resuming. If starting earlier, follow each intervening release’s instructions.

Existing keys without policy answers stay closed even if you make another key. Review and save the answers in **Agents** to open access. Keep saved refusals, Pause, Stop and Business control in place. Verify the release and build your app sends. Registering a pair cannot replay a rejected event.

### Going back

Test signed 0.7.95 with its own lock on an isolated copy of the stopped installation. Keep writers, schedules and outbound delivery off. It counts all rules again, can fail on malformed usage and can ask again on a pending repeat. Changing code cannot recover unmeasured totals or undo completed actions, approvals, keys, policies or registrations. Stop unwanted keys and review policy. Preserve the newest complete state, reconcile changes by ID and fix forward after writes or deletions. Never overwrite newer work, replay deliveries or revive erased data. A portable archive omits private authority and active work.

## 0.7.95 — 2026-12-31

The first browser error can now reach **Issues** with the code from setup. Creating a project in Spool’s project form registers exactly release `1.0.0` and build `local`. Allow your website before sending. If you edit either value, register the matching pair first with **Verify intake quietly** or **Releases**.

On a project with no issues, **Issues** shows recent intake rejections and links to the next step. Existing projects get no registrations on update. Unknown releases and builds are still refused. Register the pair your app actually sends and reproduce the error. Rejected events cannot be replayed.

### Your own agent

On a fresh standalone installation, making the first key starts the default agent policy unless you saved answers first. **Look and work** can use its tools immediately. The default asks the owner about gated steps and money, grants no spending allowance and permits other work within the key’s access. Check **What this opens** before sharing the key. Later keys share the policy.

Updating leaves existing keys, saved answers including No, pending approvals, Pause, Stop and Business control in place. If an existing key sees no tools because answers are missing, review and save the policy in **Agents**, then reconnect. Making another key does not open an existing one.

### Updating from 0.7.94

Stop intake, writers, schedules and cleanup. Isolate outbound delivery, drain workers and stop Spool. Keep the complete stopped installation privately, including SQLite WAL files, bindings, settings and installer state. Install signed 0.7.95 with its own lock on the same bindings. No migration is needed. Check existing key access, policy, release pairs, issues and receipts before resuming. Follow earlier release instructions if starting before 0.7.94.

### Going back

Test signed 0.7.94 with its own lock on an isolated copy of the stopped pre-update installation. Keep writers, schedules and outbound delivery disabled. It can again show waiting after a rejection. Changing code cannot undo keys, policies or registrations. Stop unwanted keys and review the policy in Agents. Preserve the newest complete state, reconcile later changes by ID and fix forward after writes or deletions. Never overwrite newer work, replay deliveries or revive erased data. A portable archive omits private authority and active work.

## 0.7.94 — 2026-12-29

An error saved offline can reach Spool after a repair. If the device dates it before the repair release was registered or after Spool received it, **Repairs** now shows the apparent repeat under **Uncertain timing**. A newly seen release can still reopen the issue. That report alone leaves the repair **Inconclusive**, even after retries. A separate fresh failure on the fixed release or later can establish a recurrence. Exposure uses deployment in the selected environment as its starting point.

### Which event proves the failure?

Follow the event ID from **Repairs**. In **All Events**, compare the release, build, **Client time** and **Received**. The Sentry event timestamp comes from an unverified clock. A bad clock and a delayed upload can look alike. A retry can change the envelope send time. Identical retries keep the first receipt. **Latest**, filters and retention still use receipt time.

Older records without a client timestamp stay unknown. The release rule still applies when the time is missing or invalid, so an old delayed error can still look fresh. In exports, keep the row with the event. A null `reportedAt` means `event.timestamp` uses receipt time. Otherwise `reportedAt` is the client time in milliseconds and the event timestamp is in seconds. Unmatched historical releases keep sequence zero.

### Updating from 0.7.93

Stop intake, writers, schedules and cleanup. Isolate outbound delivery, drain workers and stop Spool. Keep the complete stopped installation privately, including SQLite WAL files, bindings, settings and installer state. Install the complete signed 0.7.94 on the same bindings. There is no new migration. Compare retained event IDs, builds, receipts and repair evidence before resuming. Check earlier release instructions if starting before 0.7.93.

### Going back

Use signed 0.7.93 only on an isolated copy of the stopped pre-update installation with writers, schedules and outbound delivery disabled. It can misread a late report as a new failure. Keep the original and all later state separately. After any write or deletion, preserve the newest complete state, reconcile changes by ID and fix forward. Never restore over newer work, replay deliveries or revive erased data. A portable archive omits private authority and active work and cannot replace a full stopped copy.

## 0.7.93 — 2026-12-29

A **No** or an expired request now ends that attempt to send an agent’s alert email, webhook or follow-up. Changing policy later must not bring it back. Spool keeps the outcome on the queue and drops the temporary link to the question. If it can tell that a decision is missing, it holds the message as `approval_unavailable`. Check the original request and destination history before deciding on any new work. Never replay the old attempt.

### What reached the project?

Call `spool.projects.list` with `{}` and read each project’s `intake.status`. A fresh empty project reports `no_intake`. An empty project older than 24 hours with no surviving evidence reports `unknown`. Check the exact allowed origin in Capture and connect the website’s error relay if needed. Keep the ingest key private. No test event is needed.

### Reading yesterday’s queue

Reports and CSV now count an ignored issue through the time Spool actually reopened it. A deadline alone does not prove it reopened. Check the named exclusions before using a backlog count. Missing or inconsistent history can leave a count incomplete.

### Moving a discussion

An empty installation can restore a 0.7.92 archive containing human and agent comments. Imported authors appear as **Former member** or **Agent**. When the new owner edits an agent comment, the original author stays attached and the edit is credited to the owner. Imported subscriptions stay inactive.

### Updating from 0.7.92

1. **Before retiring any evidence**, stop intake, schedules, cleanup and writes. Drain approval and delivery workers, block outbound traffic and stop the old runtime. Pause alone cannot stop a rule already approved to send. Keep the whole stopped original privately, including SQLite WAL files, bindings, local settings and installer state. Record the current IDs, revisions, waiting questions, decisions, deadlines and delivery outcomes. Keep hosted recovery points and non-database state separately.
2. Install the complete 0.7.93 release with migration `0143_standing_messages.sql` on the same bindings. If interrupted, keep writers stopped and rerun migration installation. Confirm the migration ledger and the `standing_messages_v1` row in `spool_work_gates`. The scheduler can finish an interrupted import once the schema is installed. Keep dispatch isolated while checking queued messages, refusals, expiries and unresolved outcomes.
3. If both the link and the evidence of a question were already lost, Spool cannot reconstruct the decision. Keep affected work stopped. Reconcile before resuming or cleaning up. Check for later changes, deliveries and erasures by ID. Never infer permission from a missing answer or reuse an earlier approval. Independent new work follows the current policy.

### Going back

Keep the stopped original untouched. **Use the complete signed 0.7.92 only on an isolated pre-upgrade copy while the freeze still holds**, with no schedules, writers or outbound delivery. It can reconsider refused messages, change closed days and reject mixed discussions. Do not run it against a migrated store or use it to send.

**After any later write or deletion, preserve the latest complete state and fix forward.** Never rewind the store, replace later work with a backup or bring back erased records. Read back an uncertain write before acting. Portable archives move retained history into an empty installation. They omit private authority and active follow-up, including reminders and timed-ignore execution. Reconcile those separately and respect deletion fences. Local SQL restore alone is unproven.

## 0.7.92 — 2026-12-29

When the last issue on a page leaves a filtered queue, Spool returns to the first page of remaining matches. A copied search stays with the project it came from.

### Hand off a queue

Use **Copy search link** to share the filters, including quoted text. The link starts on page one. Check the project, matching total and number on this page. Opening an issue and choosing **All issues** keeps the search. Switching projects restores each project’s own filters. Back can restore a draft you edited. Reload the copied address to use the original filters again.

If counts become unavailable offline, reconnect and choose **Retry search**. Check which issues remain before acting. A failed search tells you nothing about whether the queue is empty.

### Who tried the fix?

In **Reproduce and fix → Fix branches**, refresh the workflows. Compare the previously affected clients who reported the flow with capture, the clients who ever reported the fix or later and their latest sessions. A late report of the older flow can change the baseline. Spool matches it to a failure received before deployment from the same client, release and build in that environment.

**Exposure criterion met** describes the captured sample. It can happen with only 1 of 6 affected clients represented. All 12 reporting clients could have tried the fix and all 12 could then report an older version. That leaves 12 of 12 ever and 0 of 12 latest on the fix or later. Reports can arrive late or stop. **Current use is unknown. Leave the repair open on this evidence alone.** Check continued use and coverage independently.

Exposure starts at manifest deployment in that environment. **Repairs** and the issue packet check recurrence from release registration across environments. Keep the exact recurring event and its release even when exposure looks quiet. See [how Spool counts reports](https://github.com/just-every/run-spool/blob/v0.7.92/docs/REPRODUCE-AND-FIX.md#3-who-tried-the-fix-and-what-did-they-report-last).

For one decision, read the workflow by ID with `spool.fixes.read`. Each deployed workflow can add substantial database reads. In one local test with 10,000 events and 20,000 exposure rows, the exposure query read 360,025 rows versus 55,018 on 0.7.91. Hosted cost and latency remain unmeasured.

### Updating from 0.7.91

Keep a private backup. Pause writes, record active issue, workflow and repair IDs and revisions, then stop Spool. Run 0.7.92 with the same stores and bindings. Check the queue, saved searches, repair facts, checks and workflow history before resuming. No migration, new setting, SDK or intake change is required. The existing [SDK availability limits](https://github.com/just-every/run-spool/blob/v0.7.92/docs/REPRODUCE-AND-FIX.md) still apply.

### Going back

Pause writes and stop Spool. Run the complete **0.7.91** release over the same stores and bindings. Check the recorded IDs and later work. Return to 0.7.92 the same way. On 0.7.91, reopen each project from its own address, reapply filters and check the first page. A stale filter or empty last page can hide issues. The older exposure view can count unrelated failures, omits latest sessions and can overstate adoption. Keep repairs open until checked independently.

**Do not run 0.7.88 or earlier on stores used by 0.7.89 or later.** After an unclear write, read the repair by ID and check its revision, facts and checks before another write. Leave duplicates uncertain. Never rewind the database or restore an older backup to roll back. That can revive erased people and discard newer work. For separate recovery, use an empty destination and the newest permitted backup after the last deletion. Respect deletion fences. Restored repairs describe history. See [Operations](https://github.com/just-every/run-spool/blob/v0.7.92/OPERATIONS.md#returning-to-0788-with-repair-history).

## 0.7.91 — 2026-12-28

A Sentry error could reopen an issue while **Repairs** still reported a quiet repair. Spool now keeps the original reopening in the repair and the issue packet when a later edit changes the project’s release rule.

### Did the repair hold?

If 1.10.0 registered before 1.9.0, a project using semantic version order can still see 1.10.0 reopen an issue resolved against 1.9.0. Spool checks the exact occurrence, regression and resolution in effect at the time. A later pattern edit or another resolution leaves that evidence intact. Native v1 events continue to use registration order.

A missing release or an uncertain order can leave the verdict **inconclusive**. A plain resolution or a resolution against a different release cannot settle an uncertain comparison. One confirmed recurrence still counts. Check adoption separately in **Releases**. Users still on older versions may never have exercised the repair.

### When new issues are zero

Choose **Reports → Current project**. For yesterday, use midnight UTC to midnight UTC, excluding the end. Check for regressions, accepted repeats, refusals by reason and duplicate retries. An earlier receipt is dated separately. A day without receipts tells you nothing about app health on its own. Check session starts and crashes separately.

On return, replace each partial row with the complete read for that project and UTC day. Adding both reads double-counts activity. Keep gaps and incomplete history marked unknown. The [daily guide](https://github.com/just-every/run-spool/blob/v0.7.91/docs/REPORTS.md) explains what to hand off.

Single-project reports add three fields under `metadata.intake` in JSON and the corresponding rows in CSV. They give the last retained live error before the end, the latest refusal minute in the counter window and the count of historical events in the report window. Allow for these fields in export readers and near the existing size limits. Narrow the window if an export is refused.

### Find an earlier error

Paste `GateError: Feed gate stuck` in **Search issues** or **All Events → Search events**. The box shows `error.type:GateError message:"Feed gate stuck"`. The type matches exactly. The message can match part of a longer message, including an earlier event whose issue title has since changed. Check the event and release before acting. A typed title can be converted with the offered button. Use the filters directly in APIs and report queries.

### Updating from 0.7.90

Make and keep a private backup. Pause writes, stop Spool and put 0.7.91 over the same stores, keeping the Worker and its bindings. Start Spool and compare the same repairs, searches and reports before resuming. There are no migrations, new settings, SDK changes or changes to intake or delivery. These checks used local builds and fictional data. Hosted performance and delivery remain unverified.

### Going back

To return to **0.7.90**, pause writes, record the IDs and revisions of active repairs, stop Spool and run 0.7.90 on the same stores. Check the IDs, facts, checks and saved views. Return to 0.7.91 the same way. The converted searches remain readable in 0.7.90, including in saved views and dashboards. The paste shortcut and intake summary go away. Allow for the missing report fields.

**On 0.7.90 a confirmed Sentry recurrence may look quiet again.** Keep the original regression and its release with the repair. Avoid closing it on that older verdict. Return to 0.7.91 to check it.

**Do not run 0.7.88 or earlier on data used by 0.7.89 or later.** Older versions can fail to read repairs and can save a check despite returning 503. If that happened, stop writes and reopen the same store in 0.7.91. After any unclear answer, read the repair by its saved ID and compare revisions, checks and facts before another write. Leave duplicate checks uncertain.

Never rewind the database or restore an older backup to roll back. That can bring back erased people and discard newer work. For recovery elsewhere, use the newest permitted backup made after the last deletion and an empty destination. Respect deletion fences. Restored repairs describe history. See [Operations](https://github.com/just-every/run-spool/blob/v0.7.91/OPERATIONS.md#returning-to-0788-with-repair-history).

## 0.7.90 — 2026-12-27

The project and team report now keeps apart three things that were easy to mix up: how many different issues there were, how often they changed, and how many of those changes have a time. A new **Export history CSV** button puts the same facts in one table. The two ordinary exports are the same files as in 0.7.89.

**Do not put 0.7.88 or an earlier version back on data that 0.7.89 or later has used.** That warning from 0.7.89 still stands. 0.7.89 itself can go back. See "Going back".

**What the report shows now**

- **Issues and changes.** "Distinct regressed issues: 1" now says "2 regressions" below it. Resolved issues do the same.
- **Response times.** Each new issue starts a cycle, and each regression starts another. The table shows how many cycles have a time, out of how many, and how many are missing. You can open the list of missing ones by issue.
- **Uncertain history stays uncertain.** Issues with missing or inconsistent history have their own count and reason. They are left out of the backlog changes and the times, because Spool cannot tell how many cycles they had.
- **Daily activity** adds the cycles started, a total row, and how long each day was. A day can be 23 or 25 hours when the clocks change.
- **Times are exact.** 240 ms reads "240 ms", not "0 sec". One and a half hours reads "1 hr 30 min", not "1.5 hr".

**What it does not tell you**

- A recorded resolution does not prove that the repair worked.
- A cycle that started before the window can close inside it. It counts as a resolution there, but adds no time.

**Exports**

- **Report CSV and JSON have not changed:** the same fields, the same two CSV columns, the same limits of 10,000 fields for a report and 10,000 rows or 8 MiB for a saved view. Scripts that read them keep working.
- **Export history CSV** is a separate file, `spool-history.csv`, with its own columns. The `record` column says what a row is: the whole window, a day, a timing, a missing time, the backlog or an issue with uncertain history. A saved report with several windows keeps them apart. Do not add its rows together: the window row already contains the days.
- It is made in your browser from the JSON export, so it has the same limits. If the JSON export refuses a report, there is no history file either. In our 30-day test that was above about 1,600 issues that nobody had acknowledged or resolved, as in 0.7.89.
- **A refused export of a report now stays on the page** and says why, so you can choose a shorter window and try again. Before, an error replaced the page. No partial file is saved.

Nothing changes in capture, grouping, alerts, search, agent tools, SDKs or stored data.

**Not tried yet:** this version on a hosted copy or with real customers' data.

### Updating from 0.7.89

Make a private backup and keep it. Preserve the Worker and bindings, and deploy 0.7.90 over the same stores. There is no migration, no new setting and no change to stored data. Saved reports and dashboards stay as they are.

If you come from 0.7.88 or earlier, read "Going back" first: after this update, 0.7.88 must not run on the same data again.

### Going back

**To 0.7.89:** stop Spool, put 0.7.89 back over the same data and start it. Only the report screen and the history file go away. Return to 0.7.90 the same way. On a local copy we went there and back with events, repairs, checks, a saved report and an erased person. Every stored row was the same after each switch, and nothing deleted came back.

**0.7.89 is as far back as you can go from here.** Do not put 0.7.88 or an earlier version back on this data. It cannot read the repairs that 0.7.89 and 0.7.90 save: the repair list and the packet answer 503, and a check sent to such a repair can be saved although the answer is 503.

**Do not go back with an older backup or a database rewind either.** That brings back events and people who were deleted since, and loses later work.

**After an unclear answer, do not send the write again.** An answer of 503 does not prove that nothing was saved. Read the repair by its saved ID and compare its revision, checks and facts first. If two equal checks are there, leave them as uncertain.

**If 0.7.88 already ran on this data:** stop writes and stop it. Keep the same data and open it with 0.7.90. Find each repair by its saved ID and compare it before you send anything again. Do not merge data from two copies.

**If you must recover in another place:** restore the newest backup you may keep, made after the last deletion, into an empty 0.7.90. If a backup is refused because of a later deletion, stop there. Restored repairs are history: they do not prove that anything works today. More in [Operations](https://github.com/just-every/run-spool/blob/v0.7.90/OPERATIONS.md#returning-to-0788-with-repair-history).

## 0.7.89 — 2026-12-27

Agents can now tell a repair somebody reported from a result Spool measured. And the Issues screen shows every regression that still needs a review, apart from what this browser has not opened yet.

**Repairs**

- **Who said it.** A repair, and each check, approval, merge, deployment and test of the flow on it, now says whether a person or an agent reported it. Before, a packet named the owner for every repair, also when an agent had recorded it. Older entries that no longer show their reporter read "unknown".
- **A claim stays a claim.** A passed check or an approval that somebody entered does not prove the repair. Only the observation is measured by Spool.
- **The evidence is the original, or a gap.** A new repair remembers the exact occurrences it was based on. If one is deleted and the same event ID arrives again, the new event no longer counts as the old evidence. Repairs recorded before 0.7.89 saved only the event ID. Where that ID is present they read "unverified", because Spool cannot tell.

**Issues**

- **Pending review** counts all matching issues on every page. **Unseen here** counts only this page in this browser. Each row shows both, so an issue can be reviewed but not opened here, or opened here but still pending.
- **A late report from an older release does not hide the regression.** The issue keeps the release it came back in. The last event release is shown next to it.
- **A failed search no longer looks like an empty queue,** and trying again reads again. A saved view no longer looks selected after you change its filters.
- The guide [Investigating an issue](https://github.com/just-every/run-spool/blob/v0.7.89/docs/triage.md) explains order, counts, reviews and reopening rules.

**Agents**

- `spool.packets.read` and `spool.repairs.read`: `recordedBy` is `owner` or `agent`. `spool.repairs.read` no longer returns the name of the agent and its sponsor.
- New: `checks[].reportedBy` and `facts.reportedBy`, with `person`, `agent` or `unknown`.
- `snapshot.events[].state` can also be `legacy_unverified`. Treat it as a gap. The tools and their arguments are the same.
- An answer of 503 does not prove that a check was not saved. Read the repair again by its saved ID before you send it again. If two equal checks are there, Spool cannot tell which request made which.

**Not tried yet:** this version on a hosted copy or with real customers' data. A review says that the alert was reviewed, not who read which event.

### Updating from 0.7.88

**Read "Going back" first: after this update, 0.7.88 must not run on the same data again.**

Make a private backup and keep it. Preserve the Worker and bindings, and deploy 0.7.89 over the same stores. There is no migration, no new setting and no change to stored data. Agent policy, rules, reviews and saved views stay as they are.

### Going back

**Do not put 0.7.88 or an earlier version back on data that 0.7.89 has used.** It cannot read the new repairs: the repair list and the packet answer 503. A check sent to such a repair can be saved although the answer is 503. It also names the owner for an agent's repair and accepts a returned event ID as the original evidence.

**Do not go back with an older backup or a database rewind either.** That brings back events and people who were deleted since, and loses later work.

To withdraw the new Issues screens, use the build made for it: commit `8a73260bbb97d100ed63b1766231010daf516609` in this repository. It reads and writes the same repair records.

1. Stop writes: people, agents and incoming events. Note the IDs and revisions of repairs that are in progress.
2. Stop Spool. Keep the database and everything beside it as they are.
3. Check out that commit, install and build it, and start it on the same data. A hosted copy keeps the same Worker, bindings and stores. This build still calls itself 0.7.88, so go by the commit, not by the number.
4. Open the same repairs and compare the IDs, revisions, checks and facts. Then allow writes again.

Return to 0.7.89 with the same steps. On a local copy we went there and back with new events, repairs, checks, a review and an erased person in between. Nothing was lost, and nothing deleted came back.

That commit is as far back as you can go. It keeps the new repair records. If you need those withdrawn too, ask the publisher and stay on one of these two builds until then.

**If 0.7.88 already ran on this data:** stop writes and stop it. Keep the same data and open it with 0.7.89. Find each repair by its saved ID and compare its revision, checks and facts before you send anything again. Leave two equal checks as uncertain. Do not merge data from two copies.

**If you must recover in another place:** restore the newest backup you may keep, made after the last deletion, into an empty 0.7.89. If a backup is refused because of a later deletion, stop there. Restored repairs are history: they do not prove that anything works today. More in [Operations](https://github.com/just-every/run-spool/blob/v0.7.89/OPERATIONS.md#returning-to-0788-with-repair-history).

## 0.7.88 — 2026-12-26

An invitation email that has left is not sent a second time because Spool could not save the member. And Spool now says what it knows when a mail service, Slack, a webhook or Oncall gave no answer.

**Invitations**

- **One invitation, one email.** If saving the member fails after the email left, invite the same address again with the role and projects you want. Spool saves the member and sends no second email while the first link works. If that link has expired, was withdrawn, or came from somebody who may no longer invite, a new email goes out.
- **A refused email says so.** The member is saved, and the owner gets the link to send. It works once. This also holds for people brought in from Sentry.
- **No answer is not called sent.** If your mail service did not confirm the email, Spool says it may have arrived, and what to do if it did not.

**Tests of a destination**

- **A test without an answer reads "uncertain", not "failing".** Spool says that it may have arrived and where to look before you test again. This holds for email, Slack, webhooks and Oncall. Only a passing test can turn on a rule, as before.
- **A refused test says that nothing was sent.**
- **"Try again" no longer hides the reason.** If a test or an invitation may have gone out but could not be saved, the screen says that instead of "Spool is unavailable. Try again."

**Agents**

- `spool.alerts.test` can answer with the state `uncertain`. The test may have arrived: ask the people it goes to before you send another. The tools and their arguments are the same.

**What stays as it was**

- The sign-in page and the pages that confirm an address or an ownership transfer answer the same whether your mail service confirmed the email or gave no answer. If the email arrives, its link works.
- A webhook that answers with an error, such as HTTP 504, still reads "failing". The message shows the answer; the receiver may have taken the test.

**Not tried yet:** real mail, a real Slack or Oncall account, and this version on a hosted copy.

### Updating from 0.7.87

Make a backup and keep it, as before every update. Preserve the Worker and bindings, and deploy 0.7.88 over the same stores. There is no migration, no new setting and no change to your data. On a local copy of a 0.7.87 store no row was lost, and backups load in both directions.

- **Your agent policy, approved rules and waiting requests stay valid.** You do not have to save or ask again.
- **An invitation that 0.7.87 mailed but could not save** is recovered the same way: invite the address again.

### Returning to 0.7.87

Restore the 0.7.87 Worker and bindings over the same stores. We checked the update, the way back and the update again on a local store: no row was lost, approved rules kept sending, and the agent policy was accepted at each step. A test that reads "uncertain" keeps that word and can be sent again.

After the return, inviting an address again whose member could not be saved mails a second time.

## 0.7.87 — 2026-12-24

Spool now gets through a busy night on Cloudflare's free plan: digests, alerts and clean-up share one limit, and what does not fit goes out in the next minutes.

**Digests and alerts on a busy night**

- **Every digest goes out.** When many projects share a digest hour, their digests leave over the next minutes, about six a minute. In our test with 160 digests at one hour, all were out within half an hour, each once. If the time matters to you, give projects different hours.
- **One limit for the whole minute.** Cloudflare's free plan allows 50 database calls in one run. Alerts, digests, ended snoozes and archives, deployment notices and clean-up now share them. Work that finds no room goes first in a later run, so nothing waits behind the rest for good.
- **A message your policy counts keeps its receipt.** If your agent's rule sends pages, webhooks, Slack messages or mail under a daily limit, sending and recording now fit in one run. Such a message gets a run of its own, so it can leave a minute or two later, and several leave one after another.
- **If a run is stopped in the middle of a send,** the delivery shows as uncertain. A webhook or Slack message is then not sent again. A page to Oncall is offered again under the same event ID, so Oncall keeps one event; for your daily limit it counts as a second message.
- **Clean-up set by an agent** finishes on the free plan. It waits up to about ten minutes for a quiet run.

**Moving in**

- **One import counts once against a daily limit,** also where your policy lets the agent work without asking or asks for a review afterwards. Sending the same file again counts nothing.

**Clearer words**

- The homepage, the Run page and the guides now say what you need: source maps for the exact line, your own Cloudflare account to catch your customers' errors, a mail provider for alerts by email, and new keys after a restore.
- `rer setup` asks nothing. The guides now say how to give it your address.

**Not tried yet:** this version on a hosted copy, where Cloudflare itself applies the limit; real mail; a real Oncall or Slack account.

### Updating from 0.7.86

Make a backup and keep it, as before every update. Preserve the Worker and bindings, and deploy 0.7.87 over the same stores. There is no migration, no new setting and no change to your data. On a local copy of a 0.7.86 store no row was lost, and backups load in both directions.

- **Your agent policy, approved rules and waiting requests stay valid.** You do not have to save or ask again.
- **Agents:** the tools and their arguments are the same.

### Returning to 0.7.86

Restore the 0.7.86 Worker and bindings over the same stores. We checked the update, the way back and the update again on a local store: no row was lost, approved rules kept sending, and the agent policy was accepted at each step. 0.7.86 loads a backup made by 0.7.87.

After the return, the older limits apply again: with many digests or notices due at once, a minute run can fail on the free plan and leave the rest for later.

## 0.7.86 — 2026-12-24

Spool now tells you when it had to refuse errors, moves a company in from Sentry or Bugsnag with one yes for each reviewed file, and brings a new company's first question to its owner at once.

**You hear what Spool could not keep**

- **Refused errors.** When a project sends faster than its limit or is full, the installation's owner gets one mail a day for that project. It gives the number so far, what caused it and what to do. Nobody else gets it.
- **A project that fills up.** At 8,000 of its 10,000 errors, the owner is told once.
- **Clearer alert mail.** The subject starts with what happened, in which project and which error, so a phone shows it.
- **Needs attention lists only open matters,** newest first. An alert that arrived no longer fills it.

**Moving in from Sentry, Bugsnag or Rollbar**

- **One yes for one reviewed file.** If your policy asks first, your agent asks once per file. The request shows how many errors come, for which projects, who can read them and who gains sign-in. Every step of that import runs under your yes. Another file, or other readers, is asked again.
- **You see how far it is:** still to come, running, complete, or why it stopped.
- **A newer file updates what nobody decided about.** Issues your team resolved, archived or gave a priority here stay as they are, and the preview lists them.
- **Short issue numbers.** New numbers start with the project's name. Numbers already given keep working.
- **Source maps up to 4 MiB,** where Spool stopped at 1 MiB. A larger one is refused with its size and the limit. On Cloudflare's free plan, reading a large map can exceed the time allowed for one request.
- **You can turn imports off and on** under **Agents**. An undo stays possible.

**Your agents**

- **Your first yes needs no mail.** Open Spool from your Business in Run Edit Run and decide there. A call that waits for you now gives the agent the question to bring to your Business.
- **Let your own agent in with a key.** Under **Agents → Let your own agent in** you make a key without a Business account. **Look only** reads. **Look and work** acts under your policy and asks where the policy asks. **Stop** ends a key at once. Projects, access, keys, retention and privacy stay with you. [How it works](docs/WITH-YOUR-AGENT.md).

**Sign-in and the minute run**

- **Sign-in no longer shows which addresses are known.** It answers the same way even if the mail is refused. A new address of your own counts only after you open the link sent to it.
- **Alerts, notices and the daily clean-up stay within the 50 database calls** of Cloudflare's free plan. What does not fit waits for the next minute.

**Not tried yet:** a real Business, real mail, a real Sentry or Bugsnag account, and this update and the way back on a hosted copy.

### Updating from 0.7.85

**Make a backup first and keep it.** After a return to 0.7.85 it is the only kind of backup that version can load.

Preserve the Worker and bindings, and deploy 0.7.86 over the same stores. Five migrations, 0138 to 0142, run by themselves. On a local copy of a 0.7.85 store no row was lost. Refresh tool discovery with `tools/list`.

- **Waiting agent requests must be asked again.** Decide them before the update, or let the agent ask afterwards. From now on **Pause** also ends requests that wait.
- **Issues, rules, settings and numbers stay.** Alert rules you approved keep sending without a new yes, also during a pause.
- **The owner may get new mail:** once a day for a project that refuses errors, and once for a project that is nearly full.
- **Imports are open** if this installation is linked to a Business. Turn them off under **Agents** if you do not want that.
- **An agent call with an argument the tool does not know is refused** and names it.

### Returning to 0.7.85

Restore the 0.7.85 Worker and bindings over the same stores. We checked the update, the way back and the update again on a local store and counted its rows: none was lost, and approved rules kept sending.

While 0.7.85 runs again:

- **Backups:** 0.7.85 cannot load a backup made by 0.7.86, nor a new one it makes of this store. Keep the backup from before the update. 0.7.86 loads all of them.
- **Agents stop within 15 minutes** until you save the agent policy again in your Business. Own agent keys are refused; they work again after you update.
- **A mail about refused errors that still waits** goes out with the subject of a digest.
- **Source maps over 1 MiB** show the place of an error without its source text, and the largest show no place at all.
- **A newer import** again leaves alone every issue somebody touched.

## 0.7.85 — 2026-12-23

An error at night now reaches somebody. Spool sends refused alert mails again, can page the person on call through Oncall, and no longer calls a known error new because its code moved down a line.

**Alerts that arrive**

- **Refused mail is sent again.** When Resend cannot take an alert mail, Spool repeats it over about eight hours. Nobody gets it twice, and a mail that leaves late says so. If it still fails, the installation's owner hears of it once, by mail and through another channel of the project if there is one. **Projects** shows alerts that reached nobody, and your agent reads the same list.
- **A serious error can wake the person on call.** Connect [Oncall](https://github.com/just-every/run-oncall) under **Alerts → Rules**. The proposed rule pages once an error has hit three people. One open error is one page, and resolving it in Spool closes the page. While Oncall is down, Spool keeps offering the page and tells the owner. [How to set it up](docs/ALERT-DELIVERY.md#page-the-person-on-call).
- **Your yes covers a rule.** Once you approve an alert rule your agent made, its mails, messages and pages go out by themselves. You are asked again if the rule would reach someone else or say more.
- **A pause no longer silences an approved rule.** Its mails and pages go on while agents are paused. To end them, turn the rule off or withdraw the agent's access. **Agents** says this beside Pause, and **Alerts** says it beside the rule.
- **Agents can create alert rules** and connect Oncall, under your policy.

**One fault, one issue**

- **Moved code stays the same issue.** For apps with a Sentry SDK, the line number no longer counts. If the SDK sends the text of the failing line, two different faults in one function stay two issues. Without that text they become one, and a new fault there gives no alert of its own.
- **More that changes with a release is left out:** folders such as `builds/3f9c2ab`, and ids and numbers in the message of an error without a stack.
- **Your agent can propose grouping rules.** It shows what would come together and what would split, and saves them after your yes. A dry run proposes rules for problems the old service kept together.
- **Errors in one export.** An agent can read a project's errors page by page, in the form a Sentry SDK sends.

In our test with 38 invented faults over four releases, 0.7.84 made 132 issues and this version makes 48. The four faults left split are all browser code: names a minifier changes in each build, and functions without a name or source text. Those can still be announced as new after a deployment.

**Which mail providers repeat safely**

Only Resend recognizes a repeated mail. With SendGrid, Cloudflare Email Sending or the Run Edit Run relay, Spool repeats only a mail refused for sending too fast. Any other failure ends in **Needs attention**, and the owner is told.

**Not tried yet:** a real Oncall installation, a real refusal by Resend, and this update and the way back on a hosted copy.

### Updating from 0.7.84

**Ask again for two kinds of waiting approvals.** An agent's request to change an alert rule, or a person's access, can no longer be approved after the update if it is still waiting. Decide it before, or let the agent ask again.

Make an archive first and keep it for the way back. Preserve the Worker and bindings, and deploy 0.7.85 over the same stores. There is no migration. The update itself sends nothing and changes no rule or setting. Refresh tool discovery with `tools/list`.

- **Existing issues keep their number, owner, notes and state.** The next error from the same code joins its old issue, also from a new line. An issue's title now follows its newest message.
- **Rules approved on 0.7.84 keep sending**, and now also during a pause. Check **Agents** if you counted on Pause to stop them. A rule an agent saved earlier without that approval asks once, on **Agents**.

### Returning to 0.7.84

Restore the 0.7.84 Worker and bindings over the same stores. Issues, events, rules and settings stay. We checked the update, the way back and the update again on a local store with its rows counted.

While 0.7.84 runs again:

- Errors split by line number again. Issues made that way stay separate after you update again.
- A pause stops approved rules again, and a rule approved on 0.7.85 asks for each message where your policy asks.
- Pages stop: 0.7.84 does not know Oncall. Before you return, turn paging rules off, remove the Oncall connection and close open pages in Oncall. A connection you leave appears as a Slack channel that cannot send.

An archive with an alert rule that fires on the first error in a window does not load into an older version. To load an archive there, use one made before the update.

## 0.7.84 — 2026-12-23

A company can now move to Spool from Rollbar and from Bugsnag, with its own agent doing the work. Alert mail arrives without a second yes, and says what happened and in which app.

**Move in from Rollbar or Bugsnag**

- **Your agent brings the history.** It saves the old service's data as the guide describes, shows you what would come in, imports it under your Business policy, checks the result, and can take it all back. An undo is refused whole if live errors have arrived or people have changed something since. The guides for [Rollbar](docs/ROLLBAR-MIGRATION.md) and [Bugsnag](docs/BUGSNAG-SWITCHING.md) cover running both services for a while and going back.
- **What your team decided in Bugsnag stays decided.** An ignored, snoozed or fixed error keeps that state when it next happens, and does not count as new.
- **Your agent knows the Sentry DSN.** Apps that keep their Sentry SDK need only that address and the key the agent made.
- **Moving in from Sentry got easier too.** Spool now reads issue alerts in the form Sentry writes them today, and projects with several client keys. You review each import once, not once per step.

**Alerts that arrive and are understood**

- **One yes covers a rule.** When you approve an agent's change to an alert rule, its messages go out without asking again. The approval page says so, and shows who gets them and how many errors count as many. A policy block, a pause or a later change of the rule still stops them.
- **Mail names the app and the event.** It gives the project's name, and says “resolved error is back” when a fixed error returns.
- **Fixed errors that come back reach you.** A first project's rule and the one-click email rule now cover returns. For an older rule, **Alerts → Rules** offers **Add returning errors**.
- **Spool says whether a mail was sent.** It shows accepted, waiting, refused, stopped or unknown, for you and for your agent.
- **An agent's change to a rule keeps the filters a person set.**
- **A new release folder no longer makes a known error new.** This is for apps with a Sentry SDK whose deploys put each release in its own folder. A dry run counts such errors the same way.

**A better first start**

- The guide names what a first start downloads, and what a copy on your own computer cannot do. Such a copy sends no email, and **Alerts** says so.
- Resolving an error says beside each choice when it will reopen.
- Members who sign in land on their work, and the sign-in page asks each person for their own address.
- Agents read every time as a date with its zone, beside the number.

**Not tried yet:** a real Rollbar, Bugsnag or Sentry account, real mail delivery, and this update and the way back on a hosted copy. Spool does not try again by itself when the mail service refuses an alert.

### Updating from 0.7.83

**Ask again for some waiting approvals.** If an agent's request to connect an app, add a key, change an alert rule, set a backup destination or change a person's access is still waiting, it can no longer be approved after the update. Decide it before, or let the agent ask again. Alert mails that wait for a yes ask again by themselves within minutes. Other waiting requests stay valid.

Make an archive first and keep it for the way back. Preserve the Worker and bindings, and deploy 0.7.84 over the same stores. There is no migration, and the update itself sends nothing and changes no rule or setting. Refresh tool discovery with `tools/list`. An archive made by 0.7.83 loads into 0.7.84.

- **Rules approved before the update still ask for each message** where your policy asks about sending outside the company. Let the agent save the rule once more and approve it, and they stop asking.
- **Release folders:** a known error from an app that deploys into release folders can be announced as new once more, in its next release. After that it stays one issue. If you had silenced it, silence the new issue too.
- **Older alert rules stay as they are.** Press **Add returning errors** if you want to hear of returns.

### Returning to 0.7.83

Decide the alert mails that wait for a yes first; 0.7.83 cannot ask for them again. Then restore the 0.7.83 Worker and bindings over the same stores. Issues, events, rules, imports and settings stay. We checked the update and the way back on a local store with its rows counted, not on a hosted copy.

While 0.7.83 runs again:

- Each release folder makes its errors new again.
- Every message of a rule that an agent changed asks for its own approval again, where your policy asks.
- An agent cannot continue or undo a Rollbar or Bugsnag import, and a Bugsnag undo can stop half way. Take back an import you do not want to keep before you return.

An archive made after the update may not load into 0.7.83. To load an archive there, use one made before the update.

## 0.7.83 — 2026-12-23

Before a company leaves its old error tracker, it can now see what Spool would have done with the same errors. And Spool now speaks up about errors that used to come back unheard.

**See the switch before you make it**

- **An agent replays the old service's history.** `spool.projects.dry_run` takes up to 500 problems with 2,000 events, and uses the errors a Sentry import already brought in. Spool runs them through its live grouping, filters, release rules and alert rules in a temporary copy. It sends nothing, and changes no issue, count or alert.
- **The answer goes problem by problem:** what each service did, whom it told and when, which did better, and what cannot be compared. It comes with a page the team can open. Spool keeps the ten newest dry runs of a project.
- [The guide](docs/AGENT-DOOR.md#dry-run-over-the-old-services-history) says what to send. Connect the app key and switch on the alert rules first, or the answer says that nobody would be told.

**Errors that return are heard**

- **An ignored error that comes back on its own raises an alert.** When the time, count or other condition you ignored it with has ended, its next event alerts once, as it already did when a person reopened it.
- **A rule for one environment hears of a known error there.** An open error first seen in staging now reaches a new-issue rule for production with its first event in production.
- **Resolving says what will reopen the error.** The answer names the release it was resolved in and which events bring it back. An app that sends no release needs `{"mode":"plain"}`, or the error never reopens.
- **A resolved error that returns during a flood of another is kept.** It shares the 20 extra places a minute that Spool keeps for errors it has never seen. Its repeats in that minute are refused like any others.
- **Quiet hours end.** Alerts they held are sent within minutes of their end. Until now they waited until someone released them. Snoozes and maintenance still hold what they cover.

**Check your rules.** A rule only for new errors still says nothing when an error returns. The rule of a first project and the one-click email rule are of that kind. To hear of returns, tick **Regression** and **Reactivation** on a rule in **Alerts → Rules**. A dry run shows which returns no rule passes on.

**Scheduled jobs are watched by Uptime, not by Spool.** Spool tells nobody that a job failed or did not run. The move-in guide, the check-in settings and the dry run now say so. Before you switch Sentry off, [set up each job and website check in Uptime](docs/SENTRY-MOVE-IN.md#scheduled-jobs-and-uptime-checks), with whom it tells.

**Not tried yet:** a dry run with a real Sentry export, with another service's history, or close to 2,000 events; and this update and the way back on a hosted copy.

### Updating from 0.7.82

**Alerts will go out.** If quiet hours are over, alerts they held in the last 25 hours are sent within minutes of the update, to the company's own alert places: the email addresses, channels and webhooks in its rules. Look at the held alerts in **Alerts** first, and tell the people who will get them. If quiet hours are still running, the alerts go when they end. Older ones stay listed until someone releases them. An active snooze or maintenance still holds what it covers. The update sends nothing else and changes no rule or setting.

Make an archive first and keep it for the way back. Preserve the Worker and bindings, apply `0136_dry_runs.sql` and `0137_returning_error_reserve.sql`, and deploy 0.7.83 over the same stores. The first migration adds one table, the second changes one trigger; no rows change. Refresh tool discovery with `tools/list`. If agent grants name single tools, approve `spool.projects.dry_run` for the agents that should have it. An archive made by 0.7.82 loads into 0.7.83.

### Returning to 0.7.82

Let a running erasure finish first. Then restore the 0.7.82 Worker and bindings over the same stores, keep the migrated database and leave migrations 0136 and 0137 in place. Issues, events, rules and settings stay. We checked this way back by reading the code, not on a hosted copy.

While 0.7.82 runs on the migrated database:

- It refuses to erase a project, because it does not know the new table. Update to 0.7.83 again to erase one.
- Quiet hours hold alerts until someone releases them, as before.
- A resolved error that returns in a full minute is refused again, and dry-run pages do not open. They are kept and open again after the next update.

An archive made after the update loads only into 0.7.83 or later, never into 0.7.82. To load an archive into 0.7.82, use one made before the update.

## 0.7.82 — 2026-12-22

A company can now move in from Sentry without its old errors coming back as new, and an agent can run Spool from [the guide](docs/agents.md) alone.

**Moving in from Sentry**

- **Known errors stay known.** When an error Sentry already held happens again, its issue goes on in the state your team left it: resolved, archived or open. It raises no new-issue alert. A fixed error that comes back shows as a regression. Spool matches it by the group its captured event forms, by a custom fingerprint, or by the same error types, files and source text at the failing line. An error thrown below a known line stays its own issue.
- **Decisions come along:** priority, archive conditions, and the release an issue was resolved in.
- **Imported titles are kept** when scheduled retention removes the events, so an issue from last year is still found by a word or by its Sentry short ID. The owner's own cutoff and an erasure still clear them.
- **Scrubbing settings:** `scripts/sentry-privacy.mjs` turns Sentry's into Spool rules, with a list of what needs a look. The owner reviews and saves them before the first event arrives.
- [The move-in guide](docs/SENTRY-MOVE-IN.md) gives the order, the owner's part, and when Sentry can be switched off.

**For agents**

- [The guide](docs/agents.md) gives the `/mcp` address, both kinds of token, the first calls, and what each refusal means. All 68 tools now say what they do and when to use them.
- **More projects and websites.** An agent can add another project, and allow another website to send errors with `spool.projects.allow_origin`. Your company policy decides whether that is automatic, reviewed, needs approval, or is blocked.
- **Full links.** Every read that names an issue gives the address that opens it.
- **Scrubbing suggestions.** `spool.privacy.propose_rule` checks a rule and returns a link. The tool saves nothing. A person opens the link, previews the rule and saves it.
- **Shorter evidence.** `spool.packets.read` now answers in short form: the newest event in full and one line for each of the nine before it. Pass `detail: "full"` for the evidence of all ten.

**If your tools read `spool.packets.read`:** a tool or script that connects with a business token and uses the older events has to pass `detail: "full"`. Nothing changes for a project agent key: it still gets the full packet, so the command-line client and the stdio server you already run keep working.

**A flood no longer hides a new error.** A project still accepts 120 events a minute. It now accepts up to 20 more, only for errors it has never seen.

**An erasure no longer stops at a kept record without a key.** The database allows such a record, and 0.7.81 took it for a missing one.

**Measured** on a local installation with 20,000 imported issues and 50,000 agent audit entries: the first capture of an error took 16 to 18 of the 1,000 database calls a hosted request may make, and finding its imported issue read one index. We have not timed this on hosted Cloudflare, or tried it with a real Sentry account.

### Updating from 0.7.81

Preserve the Worker and bindings, apply `0135_unseen_error_reserve.sql` and deploy 0.7.82 over the same stores. The migration changes one trigger and adds one index. It changes no rows, and 0.7.81 keeps working after it. Refresh tool discovery with `tools/list`. If agent grants name single tools, approve `spool.projects.origins`, `spool.projects.allow_origin` and `spool.privacy.propose_rule` for the agents that should have them. A company that has already imported from Sentry runs the import once more, with a fresh capture and `--catchup`. That brings the decisions, and Spool then recognises known errors that have not happened here yet. An error that already came back as a new issue stays that issue.

### Returning to 0.7.81

Restore the 0.7.81 Worker and bindings over the same stores and leave migration 0135 in place. All issues and events stay, and an error that already happened here goes on in its issue. While 0.7.81 runs, an imported error that happens for the first time comes in as a new issue with an alert, the imported issues that had been continued show in the list again, and scheduled retention clears an imported title together with its last event. Restore an archive made by 0.7.82 only into 0.7.82.

## 0.7.81 — 2026-12-22

A project erasure now also finishes on an installation with a long agent history, and it no longer keeps the database from everyone else.

**On 0.7.80, do not erase a project before you have this update.** Version 0.7.80 made an erasure finish by itself, but we had measured it only with a short agent history. On an installation with 51,000 agent audit entries the erasure stayed at its first step, and Spool stopped answering for some seconds after most scheduled runs.

- **What went wrong.** Before it deleted anything, the erasure searched the complete agent audit many times, partly inside the step that changes data, and copied the key of every record it keeps. We measured this on a local installation with a similar number of records. That it is what overloaded the hosted database is likely, not proved.
- **The audit is now read in short pages before the step.** The step itself reads only the entries added since, and the calls that had not ended when the audit was read: if one of them ends by naming the project, the step is refused and runs again. Kept records are counted in the first and last step and no longer copied.
- **Measured** on a local installation with 51,413 audit, 51,413 usage, 13,277 history and 3,248 event records, 2,056 of the calls not ended or failed, both versions with the same data:

| | 0.7.80 | 0.7.81 |
| --- | --- | --- |
| Longest step | 13.0 s | 0.11 s |
| Longest single read | 7.9 s | 0.04 s |
| Database rows read | 61.8 million | 2.0 million |
| Database rows written | 361,487 | 3,336 |

- **A failing database is no longer silent.** `stopped` in the receipt and in **Settings** now says when the database failed during a step, or when a step ended without saying why, and when the next try comes. The scheduled run waits 2 minutes after a failure, then 4, 8, 16, 32 and at most 60. **Finish it now** and `spool.privacy.continue` do not wait.
- **A click on Create deploy key is no longer lost** while Settings is still loading. The other key buttons had the same fault.

An erasure that is open today continues with the next scheduled run after this update. You do not need to start it again or change the database. We have not timed this on hosted Cloudflare.

### Updating from 0.7.80

Preserve the Worker and bindings and deploy 0.7.81 over the same stores. There is no migration. An erasure that is still running continues with the next scheduled run; read it with `spool.privacy.continue` or in **Settings**.

### Returning to 0.7.80

Let a running erasure finish first: on an installation with a long agent history 0.7.80 can overload the database. Then restore the 0.7.80 Worker and bindings over the same stores.

## 0.7.80 — 2026-12-22

A project erasure now finishes by itself, and the rest of the installation keeps working while it runs.

**What went wrong.** On hosted Cloudflare one erasure could stay at "deleting" for good. A single step made about 1,900 database calls for a nearly empty project, where a hosted request may make 1,000, so every step ended before it deleted anything. The scheduled run then stopped trying without saying so, and the agent that had started the erasure was told it did not exist. Until it finished, `spool.projects.list` and most other calls were refused for every agent.

- **An erasure that is stuck today finishes after this update.** The scheduled run picks it up within a minute. You do not need to start it again or change the database.
- **How long one takes.** A nearly empty project is gone in one scheduled run, about a minute. A project with 9,900 events took three runs, and one with 10,000 events that are all different errors took nine, so about nine minutes. We measured this on a local installation that enforces the hosted database call limit.
- **Other projects stay open.** `spool.projects.list` marks the project with `erasing_since`. Calls about other projects work as usual. A call about the project being erased is refused, naming the project and since when.
- **The agent that started an erasure can follow it.** `spool.privacy.continue` works after the agent's consent is renewed. Another agent is told the erasure does not exist, now also after it has finished and when a person started it in Settings.
- **You can see what holds an erasure.** A yes given at the start is not asked for again. Pausing agents, revoking the agent or its consent, a policy that now blocks deletion, or a sponsor who is no longer an active owner still holds it. The receipt and **Settings** say which and since when, and an owner can choose **Finish it now**.

Erasing an owner had the same fault and is fixed too. While an owner is being erased, agents can still only manage erasures. Workers Free allows 50 database calls a request, which is too few for any erasure. See [Who finishes it, and what holds it](docs/PROJECT-ERASURE.md#who-finishes-it-and-what-holds-it).

### Updating from 0.7.79

Preserve the Worker and bindings and deploy 0.7.80 over the same stores. There is no migration. An erasure that is still running continues with the next scheduled run; read it with `spool.privacy.continue` or in **Settings**. Refresh tool discovery with `tools/list` to read the new descriptions.

### Returning to 0.7.79

Let a running erasure finish first: 0.7.79 brings the hang back, and with it the refused project list. Then restore the 0.7.79 Worker and bindings over the same stores and refresh tool discovery. If an erasure that a person started is still open and shows what holds it, an owner has to finish it in 0.7.80 before you go back.

## 0.7.79 — 2026-12-22

An agent can now set Spool up by itself, match a customer's report to its error, check the fix and give a correct weekly count of people.

- **Set up without a trip to Settings.** An agent creates a project with `spool.projects.create`, finishes it with one `spool.projects.connect` call, and adds a build key with the new `spool.credentials.create` so errors point at the original source. The agent makes each key itself and sends only its SHA-256. A refused setup call says why and what to do next. Imported and restored projects connect the same way. See [Add an ingest or deploy key](docs/AGENT-DOOR.md#add-an-ingest-or-deploy-key).
- **Match a report to its error.** `spool.occurrences.list` filters by `release`, `from` and `to`. Each row shows the top function and the last steps, and the answer repeats the filters it used. See [Match a problem report and follow its fix](docs/AGENT-DOOR.md#match-a-problem-report-and-follow-its-fix).
- **Check the fix.** Issue search and export show the release each fix was recorded in and how often the error came back. Reads, issue notes and repair records accept the short IDs people quote.
- **Count people once.** `spool.affected.read` with `from` and `to` and no `release` counts each known person once across every release in the period.

**Check earlier answers.** `spool.occurrences.list` used to ignore `release`, `from` and `to`. An earlier answer with those filters covered everything, not only the release or period asked for. Ask again if you relied on one.

**More access for existing agents.** Agents that already hold the `spool:projects` scope can now create ingest and deploy keys, subject to your company's policy. Agent keys still need a person.

**Search matches what agents may see.** Issue search and export could reveal that an issue contained a value withheld from a company agent. They now use only the evidence that agent can read. Agents can no longer use `review:pending` in issue search.

**New projects start without a key.** `spool.projects.create` no longer stores a key that nobody holds.

### Updating from 0.7.78

Preserve the Worker and bindings and deploy 0.7.79 over the same stores. There is no migration and no stored data changes. Refresh tool discovery with `tools/list` to see `spool.credentials.create`. To have a person approve each new key, hold security changes in your company's policy.

### Returning to 0.7.78

Restore the 0.7.78 Worker and bindings over the same stores and refresh tool discovery. Keys an agent added stay valid until you revoke them, so revoke any you do not want in **Settings** or with `spool.credentials.update`. A project an agent created but did not connect has no key, and 0.7.78 cannot finish it through the agent door: add a key in **Settings**. In 0.7.78 `spool.occurrences.list` ignores `release`, `from` and `to` again.

## 0.7.78 — 2026-12-20

An installation owner can let a specific agent open recurring draft data pull requests for a project, connected repository and base branch. Review the agent’s proposal under **Reproduce and fix**. You can still approve just one grant. Each draft needs a confirmed reproduction, current access and company policy approval. Permission covers a generated branch and one reproducer JSON file. It cannot change application code, merge or deploy.

After ten completed fixes, you can propose another on the same issue. Pending, running and uncertain work still counts toward the ten active slots. Check the provider before reconciling an uncertain result in the issue or in **Alerts → Needs attention**.

The generated Managed workflow now calls the supported project builder and uses the Node version selected from the project. Existing copies keep their own workflow.

### Updating an existing installation

Pause writes and preserve the Worker, bindings, stores and migration ledger together. Apply `0134_fix_delegation.sql` before starting this Worker. It grants no permissions. To withdraw future access, use **Settings → Alerts & integrations → Agent draft permissions**. Withdrawal leaves one-off approvals and work already sent in place. Restored archives carry history without live delegation.

### Rollback

Pause agent work, withdraw standing permissions and reconcile outstanding operations before switching to signed v0.7.77. Keep migration 0134, the ledger, receipts and all current stores. The active capacity rule remains in the database. Defer erasure and archive transfers until the newer Worker is back. Do not restore an old snapshot or replay provider actions.

## 0.7.77 — 2026-12-20

Use `spool.affected.read` to rank issues by distinct known users or occurrence count for one project and capture release. Supply `from` and `to` in Unix milliseconds. Spool includes receipts at `from` and excludes those at `to`. A late event counts toward its own release when it arrives. Add a full issue ID to inspect one result.

Totals cover the entire filtered interval and count each known user key once across issues. A null user count means unknown. Check unattributed events and retention coverage before drawing conclusions. Current grouping, state and regression can change between pages.

### Updating an existing installation

No migration, SDK update or new grant is required. Use existing `spool:evidence` access and company policy. Passing only project and issue still returns the issue’s full retained history.

### Rollback

Return to signed v0.7.76 on the same stores. Release interval queries become unavailable. Keep project and event IDs, grants, approvals, action receipts and histories. Do not restore a snapshot or replay events or actions.

## 0.7.76 — 2026-12-20

Use `spool.issues.search` to page through a release queue by status. Find eligible project members with `spool.issues.assignees`, assign or clear responsibility with `spool.issues.assign` and set priority with `spool.issues.set_priority`. Read the issue back and use the SDK event UUID from the original report with `spool.occurrences.read` to compare the original build with a later regression.

This patch updates Vite to 8.2.6, Babel’s semver 6 dependencies to 6.3.2 and the agent SDK’s cross-spawn dependency to 7.1.1.

### Updating an existing installation

No migration or SDK update is required. Use current project rights and company policy. Discovery uses `spool:evidence` and changes require `spool:issues`. Read the latest `revision` for assignment and `priority_version` for priority. Retry only with the same arguments and idempotency key. Leave pending approvals with their designated reviewers.

### Rollback

Return to signed v0.7.75 on the same stores. The new triage tools and queue filters become unavailable. Keep migrations, assignments, priorities, event IDs, history, approvals and action receipts. Do not restore a snapshot or replay events or actions.

## 0.7.75 — 2026-12-20

Use `spool.occurrences.read` with the project and the SDK’s event UUID to find the exact retained occurrence from a support case. The result separates the original release and build from the issue’s current state, resolution boundary and active regression. It omits the error message, stack and user details.

### Updating an existing installation

No migration or SDK update is required. Show the event ID only after an accepted or duplicate capture. Use a current `spool:evidence` grant for that project. The ID grants no access. Filtered or expired events may be unavailable, and unsafe labels are withheld.

### Rollback

Return to signed v0.7.74 on the same stores. Keep all migrations, event IDs, issue history and action receipts. The earlier version lacks the direct lookup. Do not restore a snapshot or replay events.

## 0.7.74 — 2026-12-19

Use `spool.issues.update` to resolve an issue in a chosen release. Then read `spool.issues.read` to compare the resolution release with the build that reopened it. The summary separates older and same-release repeats from regression alerts. A delayed event can change the latest observed release without changing the regression evidence.

### Updating an existing installation

No SDK change or database migration is required. Keep the existing recurrence policy. Use the same idempotency key for a retry and read the current revision before a new action.

### Rollback

Return to signed v0.7.73 on the same stores. Preserve the migration ledger, issue history, event IDs and action receipts. Earlier code lacks these summary counts. Do not replay events or resolutions.

## 0.7.73 — 2026-12-16

You can now choose which Sentry projects to export on your computer before sending issue and event history to Spool. The selected export leaves out other projects’ records, including records embedded in breadcrumb data or stack frame variables. **Without `--project-id`, the exporter still exports the whole organization capture.**

This release keeps the selector from the 0.7.72 prerelease. The SDK compatibility tests now open a fresh connection for each local API check so that a closed connection cannot interrupt the next read. SDK behavior is unchanged.

### Select projects before export

Keep the complete capture in a private directory. Run `node scripts/sentry-export.mjs CAPTURE.json --list-projects` locally. Choose by project ID, then run `node scripts/sentry-export.mjs CAPTURE.json NEW_PARTS RECEIPT.json --project-id ID` with a fresh output directory. Repeat `--project-id ID` for each additional project. Omitting all project flags exports the whole capture.

**Before preview**, check the organization, project IDs, slugs and parts in the receipt against your choices and destination. Inspect the files locally. Selection includes all captured issues in each chosen project. It cannot separate applications sharing a project. Free text in messages, tags, stacks and breadcrumbs can still contain sensitive details or mention other projects.

Keep the capture and receipt local. Send only the new numbered parts in order. Even a dry-run preview uploads and retains the file. Earlier uploads stay unchanged. Review each plan for conflicts, rejections and unexpected replacements before applying it. Reconcile each part before continuing. Use catch-up for every part after the first import, including the first part if the organization already has history.

### Updating from 0.7.71 or the 0.7.72 prerelease

Keep Sentry in place, automatic Open off and manual sign-in in use. No SDK update or new database migration is needed. Keep migrations 0132 and 0133 and the existing browser masking settings. Browser rules still filter future storage only. They do not change what clients send or scrub import files.

### Rollback

Stop exports and settle outstanding imports. Preserve the current data, migration ledger, import checkpoints and erasure records. Return to 0.7.71 with the same settings and migrations. Its exporter lacks project selection. Keep mixed captures local. Rolling back cannot recall uploads or undo applied changes. For an import undo, review each plan in reverse part order and reconcile the result.

## 0.7.72 — 2026-12-16

You can now choose which Sentry projects to export on your computer before sending issue and event history to Spool. The selected export leaves out other projects’ records, including records embedded in breadcrumb data or stack frame variables. **Without `--project-id`, the exporter still exports the whole organization capture.**

### Select projects before export

Keep the complete capture in a private directory. Run `node scripts/sentry-export.mjs CAPTURE.json --list-projects` locally. Choose by project ID, then run `node scripts/sentry-export.mjs CAPTURE.json NEW_PARTS RECEIPT.json --project-id ID` with a fresh output directory. Repeat `--project-id ID` for each additional project. Omitting all project flags exports the whole capture.

**Before preview**, check the organization, project IDs, slugs and parts in the receipt against your choices and destination. Inspect the files locally. Selection includes all captured issues in each chosen project. It cannot separate applications sharing a project. Free text in messages, tags, stacks and breadcrumbs can still contain sensitive details or mention other projects.

Keep the capture and receipt local. Send only the new numbered parts in order. Even a dry-run preview uploads and retains the file. Earlier uploads stay unchanged. Review each plan for conflicts, rejections and unexpected replacements before applying it. Reconcile each part before continuing. Use catch-up for every part after the first import, including the first part if the organization already has history.

### Updating from 0.7.71

Keep Sentry in place, automatic Open off and manual sign-in in use. No SDK update or new database migration is needed. Keep migrations 0132 and 0133 and the existing browser masking settings. Browser rules still filter future storage only. They do not change what clients send or scrub import files.

### Rollback

Stop exports and settle outstanding imports. Preserve the current data, migration ledger, import checkpoints and erasure records. Return to 0.7.71 with the same settings and migrations. Its exporter lacks project selection. Keep mixed captures local. Rolling back cannot recall uploads or undo applied changes. For an import undo, review each plan in reverse part order and reconcile the result.

## 0.7.71 — 2026-12-16

You can now keep IP addresses, user details and selected fields out of new browser error records for one project. The extra protections start off. Existing identity choices stay in effect. New projects still keep the user ID, email, username and IP address supplied by Sentry by default.

Spool also strips queries and fragments from more recognizable URLs in error messages and breadcrumbs, including relative paths. Check free text and encoded data separately. A field name cannot find every copy of a value.

Spool can now accept a short-lived Business Open request for the active owner who claimed the installation. Opening a workspace still requires that same claim at sign-in. A different signed-in account stays signed in. Transferring ownership or erasing the owner gives the successor no automatic access through Business.

### Updating from 0.7.69

Keep automatic Open off and use manual sign-in. Pause writes and save the serving Worker, bindings, database and migration history together. Apply `0132_business_open.sql` and then `0133_business_open_erasure.sql` to the same D1 before updating the Worker. Keep older writers off that database. The migrations add single-use grants and erasure protections. Archives omit grants and a successful restore clears pending grants at the destination. Before enabling Open separately, verify the installation, original claimant, current consent, serving Worker, route and database.

### Browser error capture

In Settings → Privacy & filtering → Server scrubbing rules, select Project. Under Browser error capture, choose **Prevent storing IP addresses**, **Omit user ID, email and username**, or enter field names and selectors in **Browser fields to scrub**. Preview, save and reload to check your choices.

These settings filter future errors at the server. They do not change what clients send. Spool needs browser signals such as Origin, Referer or recognized browser SDK metadata to classify a JavaScript error. A relay that strips them can leave an error unclassified. Earlier events, issue titles, packets and archives can still expose original values. Clearing a rule can expose future values again. Removed values cannot be recovered.

### Rollback

Return Platform to manual sign-in first. Stop issuing grants, settle in-flight requests and let outstanding grants expire, up to 60 seconds after the last issue. Pause writes and preserve a consistent copy of the latest Worker, bindings, data, migration ledger, mailbox and import checkpoints, erasure journals, fences and database sidecars including WAL and SHM.

Before any older reader opens data from this version, use 0.7.71 to clear both browser checkboxes and empty the field list for **each enabled project**. Preview, save and reload each project. Verify that the saved scrubbing policy has no `browserErrors` key. Stop if you cannot verify this. Older readers reject an active browser policy. Check restored archives the same way.

Keep both migrations and compatible readers and writers on the upgraded database. Use 0.7.69 only with its isolated frozen 0.7.69 state. Never replace later data with that copy. To return forward, resume with the matching newer Worker and preserved newer state. Reconcile later writes and erasures and check each project's protections before resuming intake.

## 0.7.70 — Unreleased

Spool can now accept a short-lived Business Open request for the active owner who claimed the installation. Opening a workspace still requires that same claim at sign-in. A different signed-in account stays signed in. Transferring ownership or erasing the owner gives the successor no automatic access through Business.

Keep automatic Open off and use the existing manual sign-in. Preserve a matched copy of the current Worker, bindings, database and migration history. Apply `0132_business_open.sql` and then `0133_business_open_erasure.sql` to the same D1 before updating the Worker. These migrations add local, single-use grants and erasure protections. Archives omit the grants. A successful restore clears pending grants on the destination. Enabling Open requires separate verification of the installation, serving Worker, route and database.

Return Platform to manual sign-in first. Stop issuing grants and allow outstanding grants to expire, up to 60 seconds after the last issue. Pause writes and preserve the latest data, migration ledger, erasure journals, fences and sidecars. Keep both migrations and a compatible Worker on the upgraded database. Use 0.7.69 only with a separate frozen 0.7.69 copy. Resume with the matching newer Worker and preserved newer state. Never replace newer data with the old copy.

## 0.7.69 — 2026-12-12

Spool can now restore an archive to an empty Worker when the source applied key metadata migration 0111 after migrations 0112 and 0113. Restore checks the archive against the destination schema and leaves the destination migration history intact.

Deploy the updated Worker with the existing bindings and D1 database. There are no migrations.

To roll back, redeploy the retained signed 0.7.68 Worker with the same bindings and D1 database. No data restore is needed. That version will again refuse these archives on the Worker.

## 0.7.68 — 2026-12-10

A Business agent can verify intake with the key it used to connect a new Spool project in preview.

Deploy the updated Worker against the existing bindings and D1. There are no migrations.

To put back 0.7.67, redeploy the retained signed 0.7.67 Worker to the same bindings and D1. No data restore is needed.

## 0.7.67 — 2026-12-10

Spool’s Issues page explains what will appear when errors arrive and points the owner or their agent to the project’s connection instructions.

Deploy the updated Worker against the existing bindings and D1. There are no migrations.

To put back 0.7.66, redeploy the retained signed 0.7.66 Worker to the same bindings and D1. No data restore is needed.

## 0.7.66 — 2026-12-10

Spool's hosted pairing guide shows where to read the Business installation ID and how to check it before applying the trust file.

Use the updated guide for future pairings. Existing Workers can keep serving. There are no migrations.

To put back 0.7.65 after deploying 0.7.66, redeploy the retained signed 0.7.65 Worker to the same bindings and D1. No data restore is needed.

## 0.7.65 — 2026-12-10

Spool can verify a project's intake configuration quietly. The first-project and Capture screens offer a synthetic receipt, and paired Business managers can call spool.projects.verify_intake with the existing spool:projects scope.

Update the existing Worker to use the quiet intake check. Preserve its D1, deployment bindings, Business trust and import settings. There are no migrations. Health, signed owner verification and spool.projects.list still cover ordinary company setup.

To put back 0.7.64, redeploy the retained signed 0.7.64 Worker to the same D1 and bindings. No data restore is needed.

## 0.7.64 — 2026-12-10

The operator guide now names Spool's accepted company setup fields and shows how to pair the deployed Worker after checking its environment, installation ID and origin.

This release changes the operator guide. An installed 0.7.63 Worker can keep serving. Use a rer launcher at 0.2.226 or later for trust-only pairing and follow the Worker identity and owner readback steps in docs/HOSTED.md. There are no migrations.

If you deployed 0.7.64 and need to put it back, redeploy the retained signed 0.7.63 Worker to the same bindings and D1. Preserve the environment's trust and import settings. No D1 restore is needed.

## 0.7.63 — 2026-12-10

An agent can read Spool's event log: `spool.events.list` now works through the agent door, and the door publishes its `events:read` scope.

- Spool's agent surface listed `spool.events.list` under `events:read`, but the door did not offer it: the scope was missing from the published scopes and the tool answered `capability_not_declared`. Both are served now (Run Edit Run fault #65).
- The log holds what people and agents changed, approvals, reviews and policy adoption, oldest first. Events about project records also need `spool:evidence`, and an event is shown only while its record can still be read. SDK intake is not an event. A call checks at most 40 records, so it can return fewer than `limit`: pass `cursor` as `after` to read on until no events come back and the cursor stops moving.
- The log stays readable while a project is being erased; an owner erasure still closes it. The installer triage grant is unchanged and does not include it.

Save a private native archive before updating. Use rer 0.2.209 with the existing Worker, bindings and D1, and record the serving Worker version and the immediate pre-upgrade D1 Time Travel bookmark. Preserve the installation's import setting. Version 0.7.63 adds no migration over 0.7.62. From 0.7.59 or earlier, first follow the 0.7.60 update steps, which add `0130_agent_door_effect_head.sql` and `0131_agent_door_receiver_qualification.sql`.

An agent that wants the event log asks for access again with `events:read` and `spool:evidence`; other access is unchanged.

To put back 0.7.62, redeploy the retained signed 0.7.62 Worker to the same D1 and bindings. There is no D1 step: 0.7.63 adds no table or column, and 0.7.62 already records the same events. 0.7.62 no longer serves `spool.events.list`. For a release older than 0.7.62, follow that release's put-back steps. Use 0.7.63 or 0.7.62 for archives and erasure.

## 0.7.62 — 2026-12-10

An agent can write a note on an issue's timeline through Spool's agent door, and Spool's set-up guide for agents says what a Worker on the same Cloudflare account as Spool needs to reach it.

- `spool.issues.comment` adds a note to an issue's timeline: an issue and up to 4,000 characters of text. It is the workbench's own comment, so people see it in the issue's Discussion with the agent named as its author ("<sponsor>'s agent") and the timeline entry marked as an agent's. It needs the `spool:issues` scope that acknowledge and resolve already need, is a standard-class change, and follows the same Pause, approval, replay and audit rules. `spool.issues.discussion`, read-only under `spool:evidence`, returns the issue's comments and timeline. A Business policy that already allows the standard class covers both. The installer triage grant is unchanged and does not include either.
- The agent set-up guides (`docs/capture.md`, `docs/WITH-YOUR-AGENT.md`) now say that a sending Worker on the same Cloudflare account as Spool needs `compatibility_flags = ["global_fetch_strictly_public"]` in its wrangler config, otherwise its events get a 404.
- Repair notes over 1000 characters (check notes over 300) are refused with an error naming the field and limit; put longer text in spool.issues.comment (Kettle fault #15).

Save a private native archive before updating. Use rer 0.2.209 with the existing Worker, bindings and D1, and record the serving Worker version and the immediate pre-upgrade D1 Time Travel bookmark. Preserve the installation's import setting. Version 0.7.62 adds no migration over 0.7.61. From 0.7.59 or earlier, first follow the 0.7.60 update steps, which add `0130_agent_door_effect_head.sql` and `0131_agent_door_receiver_qualification.sql`.

An agent sees the two new tools the next time it lists the door's tools. A grant that carries `spool:issues` can comment, and one that carries `spool:evidence` can read the discussion; reissue nothing.

To put back 0.7.61, redeploy the retained signed 0.7.61 Worker to the same D1 and bindings. There is no D1 step: 0.7.62 adds no table or column and keeps its notes in the issue comments the workbench already stores. 0.7.61 shows an agent's note in the Discussion like any other comment, with its sponsor as author, and the agent door no longer lists the two new tools. For a release older than 0.7.61, follow that release's put-back steps. Use 0.7.62 or 0.7.61 for archives and erasure.

## 0.7.61 — 2026-12-09

Spool certifies an import lineage it has not yet verified in a few requests, and tells the client how far it still has to go.

- The owner's import status, undo and the agent's import door now return a refusal's details, as the Business import routes already did. `import_lineage_verification_pending` carries `details.remaining` (saved layers still to verify), `details.verified` (layers this request verified and kept) and `details.reason`. The Spool CLI, from 0.7.57, repeats the same request while `remaining` falls.
- Each request verifies up to 32 saved layers of a lineage, oldest first, and starts no new layer once it has verified 4,000 records; every verified layer is kept. On local D1 a Sentry lineage of 200 plans written before verification existed (17 detailed parts, then catch-ups) answers its status after seven requests, where 0.7.60 needed 50 and its CLI stopped at the first.

Save a private native archive before updating. Use rer 0.2.209 with the existing Worker, bindings and D1, and record the serving Worker version and the immediate pre-upgrade D1 Time Travel bookmark. Preserve the installation's import setting. Version 0.7.61 adds no migration over 0.7.60. From 0.7.59 or earlier, first follow the 0.7.60 update steps, which add `0130_agent_door_effect_head.sql` and `0131_agent_door_receiver_qualification.sql`.

On its first import status read, an upgraded installation whose Sentry lineage is not yet verified verifies and keeps up to 32 of its layers and answers `409 import_lineage_verification_pending` with `details.remaining`. Repeat the same request until it answers with the status; the Spool CLI does this by itself. Every later read of that lineage is a single request, and a lineage 0.7.60 already verified answers at once.

To put back 0.7.60, redeploy the retained signed 0.7.60 Worker to the same D1 and bindings. There is no D1 step: 0.7.61 adds no table or column and writes only the verification marks 0.7.60 itself writes, so 0.7.60 keeps every layer 0.7.61 verified and continues from there, four layers per request, with refusals that again carry no details. For a release older than 0.7.60, then follow the 0.7.60 put-back steps. Use 0.7.61 or 0.7.60 for archives and erasure on the upgraded schema.

## 0.7.60 — 2026-12-08

Spool now accepts Business agent policy under the second agent class set, `rer-agent-classes/2`, and lets the installation owner delegate a lasting Sentry history import to an agent.

- Under the new policy Spool admits an agent action only for the exact effect it planned. The action is bound to the active native owner who sponsored it, the policy revision in force, and the deployment version serving it. Pause, Stop, revocation, or a changed owner or deployment refuses the action before it writes. When the owner's approval is needed, it applies only to the plan the owner was shown; if the evidence has changed, Spool refuses it. An agent can read the state of its own pending approval.
- The installation records the deployment it is serving, and the Business records that deployment's qualification for each scope. Until both exist, Spool holds a /2 grant instead of guessing: agent tools refuse with `receiver_unqualified`, and the import door answers `deployment_authority_unavailable`. A qualification can be withdrawn but not edited. Erasing the owner withdraws the owner's qualifications and clears their statements.
- Grants issued under the earlier class set keep working while the signed predecessor policy they name is still current. Reissue any bearer that carries no class-set version; Spool does not accept it once the new policy is adopted.
- Delegated Sentry history imports plan, apply, reconcile and undo through the signed Business door. Eligible people enter the native directory. Representable alert definitions are created disabled, with their delivery actions kept in the proposal. Unsupported conditions and held memberships remain available for review. On Apply, Undo and resume, Spool re-reads the incumbent Sentry source and checks its own archive of the uploaded parts. A changed source, edited native records, a withdrawn grant or a lost archive copy holds recovery rather than guessing. See [Sentry move-in](docs/SENTRY-MOVE-IN.md#delegated-history-under-a-lasting-business-policy).
- Removing a project through an agent needs a native owner decision on the exact erasure plan; a changed plan is refused.
- Local development carries a Miniflare receive-loop patch. Production Workers are unaffected.
- The agent door now accepts Business bearers that live up to 24 hours. Stop, a lost owner or sponsor, revoked consent and every policy change still end a day-long bearer on its next request.

Save a private native archive before updating. Use rer 0.2.209 with the existing Worker, bindings and D1. Retain the private deployment state, signer and original branding companion, and record the serving Worker version and the immediate pre-upgrade D1 Time Travel bookmark. Preserve the installation's import setting.

The deployer applies the additive migrations in order: `0130_agent_door_effect_head.sql`, then `0131_agent_door_receiver_qualification.sql`. From 0.7.59 or 0.7.58, those two are all. From 0.7.57, apply `0129_installer_triage_grants.sql` first.

Before updating, let any agent Sentry import begun under 0.7.59 or earlier finish, or undo it. After the update an agent cannot resume or undo such an import: its Apply and Undo answer `original_grant_custody_unavailable` or `approval_mismatch`, and only the owner's own Undo can reverse it.

To let an agent read Sentry history, set the private deployment inputs `SPOOL_SENTRY_READ_TOKEN` (a read-only Sentry credential) and `SPOOL_SENTRY_READ_SOURCE` (a JSON object with `business`, `installation`, `organization`, `organizationId` and `region`, `us` or `de`). Set them in the same deploy as 0.7.60, before the Business records this installation's qualification. `business` is the Business ID and `installation` is this installation's ID. Without them, an agent's Sentry import is unavailable once the Business adopts the new policy: its uploads, plan, apply and undo answer `deployment_authority_unavailable`, including a continuation of an import begun under 0.7.59. Imports the owner runs in the owner's own session are unchanged.

The agent door now accepts Business bearers that live up to 24 hours and advertises that limit as `bearer_max_lifetime_seconds` in its resource metadata. Stop and policy changes still stop a day-long bearer on its next request, so nothing needs reissuing early.

To put back, do these in order. (1) While agents still run, finish or undo each agent Sentry import you want closed, including any left `undoing` or `rolling_back`. Once agents are paused, stopped or unqualified, the agent door refuses every action (`agents_paused`, `deployment_authority_unavailable`), so after step 2 only the owner's own Undo can reverse an import left open, and the older Worker can resume it. (2) Pause agents, let in-flight actions finish, and save the policy revision and audit export. (3) Have the Business apply its signed Stop and withdraw this installation's receiver qualification; a company's manager asks the Business for both. (4) Redeploy the retained signed Worker you recorded before the update to the same D1 and bindings with the forward migration ledger intact: 0.7.59 if you updated from 0.7.59, otherwise the 0.7.58 or 0.7.57 Worker you came from. A Worker older than 0.7.58 also refuses installer grants. (5) Keep the audit history, manager state and signer for forward recovery. The new tables remain in D1; the older Worker does not read them, and agents stay refused on it until the Business delivers a policy it accepts and the owner resumes them. An agent import begun under 0.7.60 cannot be resumed or undone by the agent after the put-back; only the owner's own Undo can reverse it. Use 0.7.60 for archives and erasure on the upgraded schema. Before returning to an earlier release, remove the door's adoption time from the stored policy with `UPDATE agent_door_state SET envelope=json_remove(envelope,'$.adopted_at') WHERE id=1`, or have the Business adopt a new policy sequence straight after the put-back: the earlier Worker refuses a same-sequence renewal of a policy that carries it.

## 0.7.59 — 2026-12-05

Spool’s command journey now builds an offline deployment plan with rer 0.2.199’s isolated controller. The operator supplies the approved target and deployment declarations in a private control directory outside the checkout. The plan reports missing production inputs and supports mail-off installations.

Use rer 0.2.199 with the existing Worker, bindings and D1. For an upgrade from 0.7.57, retain the private deployment state, signer and original branding companion, record the serving Worker version and immediate pre-upgrade D1 Time Travel bookmark, and apply the additive migration `0129_installer_triage_grants.sql`. Preserve the installation’s import setting. Version 0.7.59 adds no migration over 0.7.58.

To put back 0.7.57, pause agents, let in-flight actions finish, and save the policy revision and audit export. Redeploy the retained signed 0.7.57 Worker to the same D1 and bindings with the forward migration ledger intact. The older Worker refuses installer grants. Keep the manager state and signer for forward recovery. Use 0.7.59 for archives and erasure on the upgraded schema.

## 0.7.58 — 2026-12-05

A Business-authorized installer can issue its errors specialist a credential for one existing Spool project. The specialist can read issues, acknowledge and resolve them, and leave grouping proposals for staff to review under **Settings → Agent grouping proposals**. Acknowledgment, resolution and proposals stay inside Spool. Entering or leaving suppression requires a live-class policy decision.

The specialist can inspect its own grant through MCP. Staff can revoke it under **Settings → Project keys**. Grant use requires a current signed company policy and the active native owner who sponsored issuance.

Save a private native archive before updating. Use public rer 0.2.199 with the existing deployment receipt, Worker and D1. The deployer applies the additive migration `migrations/core/0129_installer_triage_grants.sql`. Keep the installation's existing import setting.

For installer custody, first verify the native owner on the Business-paired origin. Set the private deployment input `SPOOL_INSTALLER_PROJECT_ID` to the exact existing project ID. Run the ordinary Business-granted deploy. Keep the resulting `.rer/deploy/<environment>.json` and its sibling private key together. The state records the job, key ID and key filename. Use the signed grant command and scope list in [Spool’s agent door](docs/AGENT-DOOR.md#installer-grants).

Pause agents, let in-flight actions finish, and save the policy revision, audit export, D1 identity and recovery bookmark. Use the retained signed 0.7.57 Worker and its deployment inputs against the same D1. Retain the migration ledger, manager state and private key. Existing issues, triage decisions and proposals remain available. An older Worker refuses installer issuance and bearer access. Use 0.7.58 for subsequent archives and project or owner erasure.

For a return to 0.7.55, undo newer imports newest first. Before resuming agents on that version, verify the earlier release’s listing-policy, daily usage and owner-mail requirements in the [0.7.57 changelog](CHANGELOG.md). On return to 0.7.58, verify the serving source, the signed policy, local pause and the credential listing before resuming.

## 0.7.57 — 2026-12-04

- On a paired installation, a manager can verify the active native owner and read the stored import setting with a signed request to `POST /api/rer/owner-claim-status`.
- Sentry status reads the selected job’s custody and summarizes inherited projects and native bytes in D1. Catch-up apply uses smaller batches, resumes use the existing job, and plan responses reuse the checked snapshot.
- Project erasure clears the retained Sentry CSV and door snapshot. The CLI completes interrupted rollback. The import door can replan from sanitized records after it withdraws a credential-bearing original. Use the 0.7.57 CLI for paged owner and Business import reports.
- Spool 0.7.57 evaluates Business agent policy under its catalogue listing ID (`errors-workbench`). Rules scoped to `spool` still apply. Tool names and granted scopes retain the `spool` namespace, signed policy documents stay intact, and applicable usage under either identity counts toward the UTC-day limit.
- After upgrading or restoring, the owner mail check reports unverified and sends nothing until the owner confirms their mailbox on this installation. Sign in through an emailed link or a linked identity provider that verifies the owner's address. Managed relay and Cloudflare mail use the same check.
- `rer signin --mail` is not available in 0.7.57: the installation answers the request with 404 and sends nothing. To sign in without receiving mail, run `rer signin` from the deploying checkout.

Save a private native archive before updating. Apply the additive migration migrations/core/0128_import_record_verification.sql before starting Spool 0.7.57. Use rer 0.2.194 with the existing installation settings and deployment receipt.

On the first reads after upgrading, Spool verifies large pre-0.7.56 import snapshots a few layers per request. Use the Spool 0.7.57 CLI to retry “verification pending” (import_lineage_verification_pending) responses until verification finishes. The 0.7.56 CLI stops at the first such response.

Before switching Workers, the installation owner uses **Pause agents** on the 0.7.57 Agents page, verifies `paused.local` is `true` in `GET /agents/api/state`, and lets in-flight decisions finish. Record the D1 database identity and recovery bookmark, and save the 0.7.57 audit export and policy revision. Redeploy the retained signed 0.7.56 Worker on the same D1 database. Keep migration `0128_import_record_verification.sql` and its migration ledger in place on 0.7.56 and 0.7.55. Preserve the original signed policy documents, audit history, usage rows and pending approvals. On 0.7.56, confirm **Agents are paused** and check that `paused.local` is `true` in `GET /agents/api/state`.

Older Workers skip `errors-workbench` rules, so broader rules can admit actions that 0.7.57 restricts or requires approval for. If D1 contains usage rows under both identities, an older Worker counts only the `spool` rows against a `spool`-scoped daily cap and can overstate the remaining allowance. Resume on an older Worker only after the owner verifies equivalent restrictions, approval requirements and remaining UTC-day allowance across `spool` and `errors-workbench`. Otherwise keep agents paused until a listing-aware Worker is restored and its policy, usage and audit are checked.

The older Worker replays audit decisions under `spool`, so the audit API's `differs_from_policy` count can rise for decisions that depended on the listing identity. This read-only comparison leaves original audit records and completed actions intact.

Version 0.7.56 resumes its earlier owner-mail rules, including acceptance of a completed provider claim. Keep mail off on that version if fresh confirmation is required, and use `rer signin` from the deploying checkout for access. Before returning to 0.7.55, undo new imports newest first as described in the 0.7.56 changelog.

## 0.7.56 — 2026-12-04

- Sentry catch-up plans look up the incoming records directly. Reconcile checks the complete lineage in pages, which the CLI collects into one report.
- Planning the same Sentry part again returns its saved preview, including after later parts are applied.
- Historical imports stay outside the scheduled alert check for new traffic.

Before updating from 0.7.55, save a private native archive and apply migrations/core/0127_import_lineage_records.sql. On hosted installations, use the existing installation settings and deployment receipt. Use rer 0.2.190. To roll back to 0.7.55 after an import on 0.7.56, undo the new plans on 0.7.56, newest first, before redeploying the previous version.

## 0.7.55 — 2026-12-03

- Spool imports people from a Sentry organization without team roles. Sentry reports such team members with no team role; Spool now reads the team role Sentry gives each organization role (member becomes contributor; admin, manager and owner become team admin), never above what that role already gets. An organization key cannot read members' verified address lists, so the address on Sentry's own member record is used when it matches that member's account; a member with no address is refused with the Sentry endpoint and scope that would prove one.

Before updating from 0.7.54, save a private native archive. Fetch tags in the original checkout, check out `v0.7.55`, install dependencies and restart. On hosted installations, follow docs/HOSTED.md with the existing database, private settings and deployment receipt. This update adds no migration. Use rer 0.2.189. To roll back, redeploy v0.7.54 using the existing installation settings and database.

## 0.7.54 — 2026-12-03

- Spool verifies its managed relay after the installation owner signs in with a verified identity or an emailed sign-in link.
- Archives exported before the owner-mailbox migration still restore.

Back up the installation and apply migrations/core/0125_owner_mailboxes.sql before starting Spool v0.7.54 with rer 0.2.189. To roll back, redeploy v0.7.53 using the existing installation settings and database.

# Changelog

## Unreleased

## 0.7.53 — 2026-12-03

- A private archive no longer leaves a copy of the installation's data in its database. `HEAD /api/archive` answers without starting an export, and any export idle for 30 minutes, such as a download nobody read, is removed by the next archive request or the quarter-hour scheduled run. The owner can drop one export at once with `DELETE /api/archive/exports/<job id>`; it is recorded in the action history.

## 0.7.52 — 2026-12-03

- Owner-mail smoke can verify a receipt from the managed relay by sending one test message to the verified installation owner.

## 0.7.51 — 2026-12-03

The company’s Business agent can move Sentry history and the roster into Spool with its own installation credential. Spool reads Sentry’s Errors CSV directly. A detailed organization capture imports eligible active members with their source team scopes and shows held people in Members. Import sends no mail or invites.

## 0.7.50 — 2026-12-03

The Lobby, sign-in and invitation pages show the organization name saved in Settings. The company name also stays visible after a session ends and wraps on smaller screens.

## 0.7.49 — 2026-12-03

An agent can set up a company's first Spool project, register a build and connect application error capture from private setup answers or a sponsored Business credential. The owner can open the project immediately after signing in.

- First projects without a configured alert destination route new issues to the active installation owner. Local development suppresses email delivery.
- Repeating setup preserves the project and its credential and alert settings.
- The dependency-key migration records which installations have sealed keys and preserves nonsecret key version history for archive recovery.
- Spool pins rer 0.2.182.

## 0.7.48 — 2026-12-02

Spool 0.7.48 ships 0.7.47's changes as the supported release. 0.7.47 remains a prerelease after a release check stopped while downloading a test dependency.

## 0.7.47 — 2026-12-02

Custom installations show their name from first setup through issue tracking and notifications. Outgoing messages retain their configured sender and recipients.

## 0.7.46 — 2026-12-02

Spool 0.7.46 makes a company's own agent's work show: the public root and the sign-in page name the installation, not "Spool", and `/health` says which release is live.

### What changed

- **Public root and sign-in name the installation.** A Spool set up for a company showed "This Spool is waiting for its owner" at its public address, with no company name. The root's wordmark, title and line, and the sign-in page's title, wordmark and back link, now read the installation's name from `src/branding.json`, the file setup and a company's own agent edit; the root's button takes the installation's colour. Spool carries Base's current Lobby and sign-in copies (Base dd98c098).
- **Health reports its build.** `/health` returns `buildVersion`, the release's package version, beside `status`.
- **rer 0.2.176.** Spool pins rer 0.2.176 (it was 0.2.152), which no longer needs `/bin/ps`.

## 0.7.45 — 2026-12-01

Spool 0.7.45 is a security release: only the installation owner can export the private archive, public sign-in attempts can no longer grow the database without bound, and anonymous sign-outs no longer each add an audit row.

### What changed

- **Archive custody.** An active organization admin could download the installation owner's complete private archive. Both archive downloads now admit only the current installation owner, and each export step checks the owner again. An admin gets "not found". The owner's archive is unchanged.
- **Sign-in limits.** Every sign-in or link-confirmation attempt stored a counter for its address and its mailbox before it was refused, and those counters never expired. Attempts are now admitted from one installation budget per kind (300 every 15 minutes), counted only while the sender's address still has its own 30. Refused attempts store nothing, and the scheduled job removes counters from earlier windows. A real operator signing in sees no change.
- **Audit history.** Every anonymous sign-out added a permanent audit row even when it ended no session. Anonymous sign-outs within one hour now share a single row. A signed-in person's sign-out still records its own row. There is no schema change.

### Updating

If you are updating from 0.7.44, back up first. Download a private archive in Settings, or stop local dev and run `rer export --output exports/spool.jsonl`. On main, run `git pull --ff-only`, `pnpm install` and `rer dev --host localhost`. From a tagged checkout, run `git fetch --tags`, check out `v0.7.45`, then run `pnpm install` and `rer dev --host localhost`. For a hosted installation, follow the update steps in docs/HOSTED.md from the original deploying checkout. Keep the existing D1 database, private settings, project keys and deployment receipt. Spool pins rer to 0.2.152. ChargeDesk needs no Sentry recapture or catch-up.

### Rollback

Redeploy 0.7.44 (this reopens the three issues above). This release contains no database migration or Durable Object class or binding changes. Never roll back below 0.7.35.

### Known limits

- Alert bursts are paced: six emails a minute per installation. Webhook alert delivery is not batched yet; once the run's allowance is used, one webhook attempt runs per minute. Cold split proposals can still exceed a single Workers Free invocation’s CPU budget.
- Native error intake, Sentry transactions, feedback and located logs can still return HTTP 403 on a project’s first identity-key collision when scrubbing rules are active.
- Transaction measurements retain bounded observations. Spool does not store spans, transaction tags or request data.
- Imported rules that target issue owners stay disabled because they require native ownership rules. Rules that use Sentry’s unsupported `EventAttributeCondition` also stay disabled. The import names each skipped rule and its reason. Issue-owner notification selection uses its explicit fallback until verified issue ownership is available. Live provider delivery needs separate qualification. Deliberately mail-off hosted installations send no sign-in links, invitations or email alerts.
- Passkey enrollment and sign-in are available to the local owner on `localhost`. Keep the private terminal sign-in link as a recovery option.
- Local development sends no email. Email verification for ownership transfer remains unavailable there; only an owner session opened through the local access link uses local confirmation.
- Browser restore is limited to 16 MiB. Use the CLI for larger current JSONL archives. Legacy JSON uploads over 16 MiB are refused and can end in a connection reset after the restore engine has begun reading.
- With a bounded sign-in budget, traffic from many addresses can use up one kind's 300 attempts for the rest of a 15-minute window; sign-in then answers "too many attempts" until the window ends.
- Agent setup requires an owner to save all six policy answers, choose Yes or No for paid AI and create a project agent key. The agent CLI runs from a Spool checkout; it is not an npm-published package. Local agent calls also require the private dev gate described in the panel.
- Erasing the owner is held while other stored agent text contains a different address that ends with the owner's address. The erasure match is case-sensitive.
- Before the first project is created, opening a missing project URL as the owner redirects to setup instead of showing a not-found page.
- Retained hosted archives still require separate Managed-to-native release qualification. If an archive is refused with `schema_mismatch`, restore into the release you exported from. Retrying a cut-off hosted restore can be refused until its five-minute lease expires; wait before retrying.
- Bugsnag and Rollbar imports remain bounded to 2 MiB and 500 records. One Sentry organization upload accepts up to 1,000 parsed records within 2 MiB; the exporter cuts a larger export into parts, imported one after another as catch-ups. A catch-up reads the organization's whole imported set in one 2 MiB read (an event's payload counts through its digest), so a much larger imported history still meets `import_door_too_large`. The full text of a shortened title stays in the import's private source record and is not shown in Spool. Real-account migration and live provider delivery remain unqualified.
- End-user erasure matches supported retained identities and attributable captured copies. Unknown aliases, partial identifiers, grouping-sensitive text, exception/stack/context copies, anonymous aggregates and external copies remain outside its matcher. Consented feedback contact, screenshots and replies are not matched by that contact; the owner must withdraw the report in the feedback inbox. Deleting matching events also deletes feedback attached to those exact occurrences.

- **First hosted deploy.** A first `rer deploy` no longer stops on `ALERT_DESTINATIONS` ("the deploy declaration lists as a secret and the Worker does not hold"). deploy.json now declares it optional, as `rer-setup.json` and the managed deployment spec already did: with no value the Worker has no destinations secret and Spool reads an empty list, so page-managed email destinations work and signed webhooks wait until the owner sets it with `rer deploy --set-secret ALERT_DESTINATIONS`.

## 0.7.44 — 2026-12-01

Spool 0.7.44 deploys with rer 0.2.152, so a first hosted deploy applies its D1 migrations.

### What changed

- **First hosted deploy.** On rer 0.2.135 a first `rer deploy` stopped at Spool's first D1 migration with `d1-import-upload-transport-failed` (`UND_ERR_INVALID_ARG`): rer set its own Content-Length on the D1 import upload, Node's fetch added a second one, and the undici 7 that Wrangler loads refused the request before sending a byte. rer 0.2.152 leaves the length to fetch. Spool's data format and migrations are unchanged.
- **Agent door.** Before the owner signs the first Business policy, the agent door now refuses every Business token with 401 instead of admitting it, and an installation with no Business settings row counts as a stopped Business. This is Base's agent door as rer 0.2.152 checks it (`BASE-AGENT-004.8`). An agent paired after the owner's policy is unaffected.

### Updating

If you are updating from 0.7.43, back up first. Download a private archive in Settings, or stop local dev and run `rer export --output exports/spool.jsonl`. On main, run `git pull --ff-only`, `pnpm install` and `rer dev --host localhost`. From a tagged checkout, run `git fetch --tags`, check out `v0.7.44`, then run `pnpm install` and `rer dev --host localhost`. For a hosted installation, follow the update steps in docs/HOSTED.md from the original deploying checkout. Keep the existing D1 database, private settings, project keys and deployment receipt. Spool pins rer to 0.2.152. ChargeDesk needs no Sentry recapture or catch-up.

### Rollback

Redeploy 0.7.43. This release contains no database migration or Durable Object class or binding changes. Never roll back below 0.7.35.

### Known limits

- Alert bursts are paced: six emails a minute per installation. Webhook alert delivery is not batched yet; once the run's allowance is used, one webhook attempt runs per minute. Cold split proposals can still exceed a single Workers Free invocation’s CPU budget.
- Native error intake, Sentry transactions, feedback and located logs can still return HTTP 403 on a project’s first identity-key collision when scrubbing rules are active.
- Transaction measurements retain bounded observations. Spool does not store spans, transaction tags or request data.
- Imported rules that target issue owners stay disabled because they require native ownership rules. Rules that use Sentry’s unsupported `EventAttributeCondition` also stay disabled. The import names each skipped rule and its reason. Issue-owner notification selection uses its explicit fallback until verified issue ownership is available. Live provider delivery needs separate qualification. Deliberately mail-off hosted installations send no sign-in links, invitations or email alerts.
- Passkey enrollment and sign-in are available to the local owner on `localhost`. Keep the private terminal sign-in link as a recovery option.
- Local development sends no email. Email verification for ownership transfer remains unavailable there; only an owner session opened through the local access link uses local confirmation.
- Browser restore is limited to 16 MiB. Use the CLI for larger current JSONL archives. Legacy JSON uploads over 16 MiB are refused and can end in a connection reset after the restore engine has begun reading.
- Agent setup requires an owner to save all six policy answers, choose Yes or No for paid AI and create a project agent key. The agent CLI runs from a Spool checkout; it is not an npm-published package. Local agent calls also require the private dev gate described in the panel.
- Erasing the owner is held while other stored agent text contains a different address that ends with the owner's address. The erasure match is case-sensitive.
- Before the first project is created, opening a missing project URL as the owner redirects to setup instead of showing a not-found page.
- Retained hosted archives still require separate Managed-to-native release qualification. If an archive is refused with `schema_mismatch`, restore into the release you exported from. Retrying a cut-off hosted restore can be refused until its five-minute lease expires; wait before retrying.
- Bugsnag and Rollbar imports remain bounded to 2 MiB and 500 records. One Sentry organization upload accepts up to 1,000 parsed records within 2 MiB; the exporter cuts a larger export into parts, imported one after another as catch-ups. A catch-up reads the organization's whole imported set in one 2 MiB read (an event's payload counts through its digest), so a much larger imported history still meets `import_door_too_large`. The full text of a shortened title stays in the import's private source record and is not shown in Spool. Real-account migration and live provider delivery remain unqualified.
- End-user erasure matches supported retained identities and attributable captured copies. Unknown aliases, partial identifiers, grouping-sensitive text, exception/stack/context copies, anonymous aggregates and external copies remain outside its matcher. Consented feedback contact, screenshots and replies are not matched by that contact; the owner must withdraw the report in the feedback inbox. Deleting matching events also deletes feedback attached to those exact occurrences.

Product screenshot: .github/assets/release/spool-issue-page-1600.png

Release notes by Run Edit Run fleet, 2026-12-01 (UTC).

## 0.7.43 — 2026-11-29

Spool 0.7.43 puts the throwing frame first in Related Exceptions, matching Sentry and the source lookup on the same issue page.

### What changed

- **Stack order.** An issue's "Related Exceptions" lists each exception's frames innermost first (the throwing frame on top), the order the source lookup below it and Sentry use. Stored events are unchanged. The heading also gets the same top spacing as the page's other sections.
- **ImportKit provenance.** Spool commit `369c745e` records the existing import-plan implementation as a copy from Base. The imported data format and import behavior are unchanged.
- **Settings.** The roster panel renders member, team, and ownership proposals. Organizations with imported alert proposals can open Settings and continue to Alerts.

### Updating

If you are updating from 0.7.42, back up first. Download a private archive in Settings, or stop local dev and run `rer export --output exports/spool.jsonl`. On main, run `git pull --ff-only` and `rer dev --host localhost`. From a tagged checkout, run `git fetch --tags`, check out `v0.7.43`, then run `rer dev --host localhost`. For a hosted installation, follow the update steps in docs/HOSTED.md from the original deploying checkout. Keep the existing D1 database, private settings, project keys and deployment receipt. Spool pins rer to 0.2.135. Existing Sentry imports show the new order immediately after the upgrade. ChargeDesk needs no Sentry recapture or catch-up.

### Rollback

Redeploy 0.7.42. This release contains no database migration or Durable Object class or binding changes. Never roll back below 0.7.35.

### Known limits

- Alert bursts are paced: six emails a minute per installation. Webhook alert delivery is not batched yet; once the run's allowance is used, one webhook attempt runs per minute. Cold split proposals can still exceed a single Workers Free invocation’s CPU budget.
- Native error intake, Sentry transactions, feedback and located logs can still return HTTP 403 on a project’s first identity-key collision when scrubbing rules are active.
- Transaction measurements retain bounded observations. Spool does not store spans, transaction tags or request data.
- Imported rules that target issue owners stay disabled because they require native ownership rules. Rules that use Sentry’s unsupported `EventAttributeCondition` also stay disabled. The import names each skipped rule and its reason. Issue-owner notification selection uses its explicit fallback until verified issue ownership is available. Live provider delivery needs separate qualification. Deliberately mail-off hosted installations send no sign-in links, invitations or email alerts.
- Passkey enrollment and sign-in are available to the local owner on `localhost`. Keep the private terminal sign-in link as a recovery option.
- Local development sends no email. Email verification for ownership transfer remains unavailable there; only an owner session opened through the local access link uses local confirmation.
- Browser restore is limited to 16 MiB. Use the CLI for larger current JSONL archives. Legacy JSON uploads over 16 MiB are refused and can end in a connection reset after the restore engine has begun reading.
- Agent setup requires an owner to save all six policy answers, choose Yes or No for paid AI and create a project agent key. The agent CLI runs from a Spool checkout; it is not an npm-published package. Local agent calls also require the private dev gate described in the panel.
- Erasing the owner is held while other stored agent text contains a different address that ends with the owner's address. The erasure match is case-sensitive.
- Before the first project is created, opening a missing project URL as the owner redirects to setup instead of showing a not-found page.
- Retained hosted archives still require separate Managed-to-native release qualification. If an archive is refused with `schema_mismatch`, restore into the release you exported from. Retrying a cut-off hosted restore can be refused until its five-minute lease expires; wait before retrying.
- Bugsnag and Rollbar imports remain bounded to 2 MiB and 500 records. One Sentry organization upload accepts up to 1,000 parsed records within 2 MiB; the exporter cuts a larger export into parts, imported one after another as catch-ups. A catch-up reads the organization's whole imported set in one 2 MiB read (an event's payload counts through its digest), so a much larger imported history still meets `import_door_too_large`. The full text of a shortened title stays in the import's private source record and is not shown in Spool. Real-account migration and live provider delivery remain unqualified.
- End-user erasure matches supported retained identities and attributable captured copies. Unknown aliases, partial identifiers, grouping-sensitive text, exception/stack/context copies, anonymous aggregates and external copies remain outside its matcher. Consented feedback contact, screenshots and replies are not matched by that contact; the owner must withdraw the report in the feedback inbox. Deleting matching events also deletes feedback attached to those exact occurrences.

Product screenshot: .github/assets/release/spool-issue-page-1600.png

Release notes by Run Edit Run fleet, 2026-11-29 (UTC).

## 0.7.42 — 2026-11-29

Spool 0.7.42 makes an imported Sentry issue recognisable as the one in Sentry. In 0.7.41 it was named only by Spool's own short ID (`SENTRY-<32 hex>-7`), and its occurrence count was the events Spool copied (1 or 2), not Sentry's total. Now it shows Sentry's short ID (`Sentry CHARGEDESK-WEB-DC`) and Sentry's total beside the copied events (`1,205 in Sentry · 2 copied`). Search, issue links and the agent CLI also find it by Sentry's short ID.

### What changed

- **Sentry's short ID.** An imported Sentry issue keeps Sentry's short ID from the capture of Sentry's issue list. The issue list, issue view and evidence rail show it marked as Sentry's, with Spool's own short ID beside it. Search, issue links, packets and the agent CLI find the issue by Sentry's ID, in any case, within its own project only. Reads return it as `sentry_short_id`. `short_id` stays Spool's, and commits, alerts and exports keep using Spool's ID, because a Sentry short ID can equal a native project's.
- **Sentry's total.** Reads return Sentry's event total as `sentry_count`, and the list and issue view show it beside the events copied. The native `count`, which undo, archive restore and release watermarks read, is unchanged.
- **Mapping v6.** Both values live in the issue's import record. The first catch-up on this release rewrites every imported issue in place: no duplicates, an issue edited in Spool kept as a native-edit conflict, and a repeated part changes nothing. Undo restores the earlier values, and archives carry them. A short ID the title scrubber would change is not kept.
- **Neutral copy.** The sidebar tagline reads "Errors, in context", not "JavaScript errors" for every project. The event search placeholder no longer reads like a tenant's data. An imported issue's commit timeline says that imported history never links to commits.

### Test results

A synthetic organization shaped like Sentry's issue-list JSON ran locally. Its issue has `shortId` `CHARGEDESK-WEB-DC`, `count` `"4312"` and one copied event.

| | 0.7.41 | 0.7.42 |
|---|---|---|
| Name shown | `SENTRY-5A58…-1` | `Sentry CHARGEDESK-WEB-DC` (Spool's ID beside it) |
| Occurrences | 1 | 4,312 in Sentry · 1 copied |
| Search `CHARGEDESK-WEB-DC` | 0 issues | 1 issue |
| Open `/issues/CHARGEDESK-WEB-DC` | 404 | the issue |
| Same ID in another project | 404 | 404 |
| Sidebar tagline | JavaScript errors, in context | Errors, in context |

A catch-up in parts over 8 issues imported without these values wrote Sentry's short ID and total onto each existing issue and created none. Across 160 issues, every one was found by its Sentry ID. Undoing the catch-ups newest first restored the issues without the values.

### Updating

If you are updating from 0.7.41, back up first. Download a private archive in Settings, or stop local dev and run `rer export --output exports/spool.jsonl`. On main, run `git pull --ff-only` and `rer dev --host localhost`. From a tagged checkout, run `git fetch --tags`, check out `v0.7.42`, then run `rer dev --host localhost`. For a hosted installation, follow the update steps in docs/HOSTED.md from the original deploying checkout. Keep the existing D1 database, private settings, project keys and deployment receipt. Import private archives into an empty destination. This release adds no D1 or Durable Object migrations. Spool pins rer to 0.2.135. The Spool SDK has its own release process. To show Sentry's short IDs and totals on a Sentry organization imported before this release, capture it again, export it with `scripts/sentry-export.mjs` and import its parts as a catch-up with the owner session (docs/SENTRY-SWITCHING.md). The catch-up rewrites every imported issue in place.

### Rollback

Redeploy 0.7.41. This release changes no D1 tables, Durable Object classes or bindings. A 0.7.41 installation refuses to restore an archive taken after a 0.7.42 catch-up, because the import records carry the new values. Undo this release's catch-up plans, newest first, before rolling back, or keep using an archive taken before the catch-up. Never roll back below 0.7.35.

### Known limits

- Alert bursts are paced: six emails a minute per installation. Webhook alert delivery is not batched yet; once the run's allowance is used, one webhook attempt runs per minute. Cold split proposals can still exceed a single Workers Free invocation’s CPU budget.
- Native error intake, Sentry transactions, feedback and located logs can still return HTTP 403 on a project’s first identity-key collision when scrubbing rules are active.
- Transaction measurements retain bounded observations. Spool does not store spans, transaction tags or request data.
- Imported rules that target issue owners stay disabled because they require native ownership rules. Rules that use Sentry’s unsupported `EventAttributeCondition` also stay disabled. The import names each skipped rule and its reason. Issue-owner notification selection uses its explicit fallback until verified issue ownership is available. Live provider delivery needs separate qualification. Deliberately mail-off hosted installations send no sign-in links, invitations or email alerts.
- Passkey enrollment and sign-in are available to the local owner on `localhost`. Keep the private terminal sign-in link as a recovery option.
- Local development sends no email. Email verification for ownership transfer remains unavailable there; only an owner session opened through the local access link uses local confirmation.
- Browser restore is limited to 16 MiB. Use the CLI for larger current JSONL archives. Legacy JSON uploads over 16 MiB are refused and can end in a connection reset after the restore engine has begun reading.
- Agent setup requires an owner to save all six policy answers, choose Yes or No for paid AI and create a project agent key. The agent CLI runs from a Spool checkout; it is not an npm-published package. Local agent calls also require the private dev gate described in the panel.
- Erasing the owner is held while other stored agent text contains a different address that ends with the owner's address. The erasure match is case-sensitive.
- Before the first project is created, opening a missing project URL as the owner redirects to setup instead of showing a not-found page.
- Retained hosted archives still require separate Managed-to-native release qualification. If an archive is refused with `schema_mismatch`, restore into the release you exported from. Retrying a cut-off hosted restore can be refused until its five-minute lease expires; wait before retrying.
- Bugsnag and Rollbar imports remain bounded to 2 MiB and 500 records. One Sentry organization upload accepts up to 1,000 parsed records within 2 MiB; the exporter cuts a larger export into parts, imported one after another as catch-ups. A catch-up reads the organization's whole imported set in one 2 MiB read (an event's payload counts through its digest), so a much larger imported history still meets `import_door_too_large`. The full text of a shortened title stays in the import's private source record and is not shown in Spool. Real-account migration and live provider delivery remain unqualified.
- End-user erasure matches supported retained identities and attributable captured copies. Unknown aliases, partial identifiers, grouping-sensitive text, exception/stack/context copies, anonymous aggregates and external copies remain outside its matcher. Consented feedback contact, screenshots and replies are not matched by that contact; the owner must withdraw the report in the feedback inbox. Deleting matching events also deletes feedback attached to those exact occurrences.

Product screenshot: .github/assets/release/spool-issue-page-1600.png

Release notes by Run Edit Run fleet, 2026-11-29 (UTC).

## 0.7.41 — 2026-11-29

Spool 0.7.41 shows an imported Sentry issue's stack the way Sentry shows it. In 0.7.40 an imported JavaScript event kept Sentry's raw minified frames (`t29 @ app.5f3c2a.js:1:2159`) instead of the source-mapped ones Sentry displays (`handler29 @ src/module-29.ts:39:34`), and a PHP (Laravel) event kept no located frames at all, so its issue page read "No retained stack frames" and its language read javascript.

### What changed

- **Source-mapped JavaScript frames.** The importer reads the processed stack Sentry shows, not the `rawStacktrace` beside it. Those frames are marked as symbolicated by Sentry; a stack Sentry kept as the SDK sent it is marked raw.
- **PHP and other platforms.** Each imported event keeps Sentry's platform, so the issue page's language reads php, node and so on. Imported history is never source-mapped, so a non-JavaScript frame with a file and line is located without a column. Live capture is unchanged.
- **Mapping v5.** Every imported record names the mapping version that read it, so the first catch-up on this release rewrites every imported event and issue in place: no duplicates, rows edited in Spool kept as native-edit conflicts, and a repeated part changes nothing.
- **Large catch-ups.** A catch-up that replaces many records written by one earlier part named that part's stored plan once per record. With 256 KiB parts that plan is about 2 MiB, so twenty replacements passed the 32 MiB database request and the apply was refused (`import_door_apply_failed`). A stored plan larger than one 128 KiB chunk is now checked through its custody revision, and the same holds when such a catch-up is undone.

### Test results

A synthetic organization shaped like Sentry's event JSON ran locally: JavaScript events with both a processed and a raw stack, and a PHP project whose frames have no column.

| | 0.7.40 | 0.7.41 |
|---|---|---|
| PHP issues with located frames | 0 of 16 | 16 of 16, language php |
| JavaScript top frame | Minified raw frame | Sentry's source-mapped frame |
| 0.7.40 import, then a 0.7.41 catch-up in parts | — | 129 of 129 records rewritten in place, 0 created |
| A catch-up part replacing more than twenty records one earlier 256 KiB part wrote | Apply refused (`import_door_apply_failed`) | Applied |

Repeating the last part planned no change. Undoing the 0.7.41 catch-ups, newest first, restored exactly the 0.7.40 rows; undoing the 0.7.40 plans afterwards removed every imported project.

### Updating

If you are updating from 0.7.40, back up first. Download a private archive in Settings, or stop local dev and run `rer export --output exports/spool.jsonl`. On main, run `git pull --ff-only` and `rer dev --host localhost`. From a tagged checkout, run `git fetch --tags`, check out `v0.7.41`, then run `rer dev --host localhost`. For a hosted installation, follow the update steps in docs/HOSTED.md from the original deploying checkout. Keep the existing D1 database, private settings, project keys and deployment receipt. Import private archives into an empty destination. This release adds no D1 or Durable Object migrations. Spool pins rer to 0.2.135. The Spool SDK has its own release process. To bring a Sentry organization imported before this release up to date, capture it again, export it with `scripts/sentry-export.mjs` and import its parts as a catch-up (docs/SENTRY-SWITCHING.md): the catch-up rewrites every imported event in place.

### Rollback

Redeploy 0.7.40. This release changes no D1 tables, Durable Object classes or bindings, so no migration is needed to roll back. To return imported events to their 0.7.40 form, undo this release's catch-up plans, newest first, before rolling back. Never roll back below 0.7.35.

### Known limits

- Alert bursts are paced: six emails a minute per installation. Webhook alert delivery is not batched yet; once the run's allowance is used, one webhook attempt runs per minute. Cold split proposals can still exceed a single Workers Free invocation’s CPU budget.
- Native error intake, Sentry transactions, feedback and located logs can still return HTTP 403 on a project’s first identity-key collision when scrubbing rules are active.
- Transaction measurements retain bounded observations. Spool does not store spans, transaction tags or request data.
- Imported rules that target issue owners stay disabled because they require native ownership rules. Rules that use Sentry’s unsupported `EventAttributeCondition` also stay disabled. The import names each skipped rule and its reason. Issue-owner notification selection uses its explicit fallback until verified issue ownership is available. Live provider delivery needs separate qualification. Deliberately mail-off hosted installations send no sign-in links, invitations or email alerts.
- Passkey enrollment and sign-in are available to the local owner on `localhost`. Keep the private terminal sign-in link as a recovery option.
- Local development sends no email. Email verification for ownership transfer remains unavailable there; only an owner session opened through the local access link uses local confirmation.
- Browser restore is limited to 16 MiB. Use the CLI for larger current JSONL archives. Legacy JSON uploads over 16 MiB are refused and can end in a connection reset after the restore engine has begun reading.
- Agent setup requires an owner to save all six policy answers, choose Yes or No for paid AI and create a project agent key. The agent CLI runs from a Spool checkout; it is not an npm-published package. Local agent calls also require the private dev gate described in the panel.
- Erasing the owner is held while other stored agent text contains a different address that ends with the owner's address. The erasure match is case-sensitive.
- Before the first project is created, opening a missing project URL as the owner redirects to setup instead of showing a not-found page.
- Retained hosted archives still require separate Managed-to-native release qualification. If an archive is refused with `schema_mismatch`, restore into the release you exported from. Retrying a cut-off hosted restore can be refused until its five-minute lease expires; wait before retrying.
- Bugsnag and Rollbar imports remain bounded to 2 MiB and 500 records. One Sentry organization upload accepts up to 1,000 parsed records within 2 MiB; the exporter cuts a larger export into parts, imported one after another as catch-ups. A catch-up reads the organization's whole imported set in one 2 MiB read (an event's payload counts through its digest), so a much larger imported history still meets `import_door_too_large`. The full text of a shortened title stays in the import's private source record and is not shown in Spool. Real-account migration and live provider delivery remain unqualified.
- End-user erasure matches supported retained identities and attributable captured copies. Unknown aliases, partial identifiers, grouping-sensitive text, exception/stack/context copies, anonymous aggregates and external copies remain outside its matcher. Consented feedback contact, screenshots and replies are not matched by that contact; the owner must withdraw the report in the feedback inbox. Deleting matching events also deletes feedback attached to those exact occurrences.

Product screenshot: .github/assets/release/spool-issue-page-1600.png

Release notes by Run Edit Run fleet, 2026-11-29 (UTC).

## 0.7.40 — 2026-11-29

Spool 0.7.40 lets a Sentry organization's catch-up finish after releases age out of Sentry. In 0.7.39 a catch-up numbered each project's releases by their place in the new release listing, so once Sentry stopped listing an older release, a later part's apply was refused (409) after its dry run passed; and the exporter refused events whose Sentry scrub notes named a password or token field.

### What changed

- **Release order held across catch-ups.** A release already in Spool keeps its place in its project's order, even when the new capture no longer lists it. A release new to Spool goes after the highest one the project holds, including releases registered in Spool itself. An event or issue naming a release an earlier part imported resolves to it by name in its own project.
- **Retained events counted.** A catch-up keeps an issue's earlier imported events. The issue's event count and latest release now cover them, so a private archive taken after a catch-up restores.
- **Sentry scrub notes.** The exporter reads Sentry's scrub notes (`_meta`) for credential values like any other field and leaves the notes out of the export. A credential value found there is still removed wherever else it appears, and one copied into a field name still refuses the export.
- **Mapping v4.** Each imported record names the mapping version that read it, so the first catch-up on this release plans every record once more: rows edited in Spool are kept and listed as native-edit conflicts, and a repeated part changes nothing.

### Test results

A synthetic organization ran locally: 8 projects, a baseline import, then a recapture whose release listing drops two releases (one held by three projects) and adds a backdated one across four projects, imported in 4 catch-up parts.

| | 0.7.39 | 0.7.40 |
|---|---|---|
| Export with Sentry scrub notes | Refused | Exported; the synthetic credential and its copy removed |
| Catch-up parts | First apply refused (409) | 4 of 4 applied, 0 refused |
| Read-back | — | 160 issues, each with its latest event; 124 with a stack |
| Issue holding an older imported event | — | Count 2, latest release covers both events |

Every release kept its sequence, and the new one followed each project's highest. Repeating the last part planned no change. Undoing the catch-ups, newest first, restored the baseline's releases and issues; undoing the baseline removed every imported project.

### Updating

If you are updating from 0.7.39, back up first. Download a private archive in Settings, or stop local dev and run `rer export --output exports/spool.jsonl`. On main, run `git pull --ff-only` and `rer dev --host localhost`. From a tagged checkout, run `git fetch --tags`, check out `v0.7.40`, then run `rer dev --host localhost`. For a hosted installation, follow the update steps in docs/HOSTED.md from the original deploying checkout. Keep the existing D1 database, private settings, project keys and deployment receipt. Import private archives into an empty destination. This release adds no D1 or Durable Object migrations. Spool pins rer to 0.2.135. The Spool SDK has its own release process. To complete a Sentry organization imported before this release, capture it again, export it with `scripts/sentry-export.mjs` and import its parts as a catch-up (docs/SENTRY-SWITCHING.md).

### Rollback

Redeploy 0.7.39. This release changes no D1 tables, Durable Object classes or bindings, so no migration is needed to roll back. Records 0.7.40 imported stay as they are; to remove them, undo their plans, newest first, before rolling back. Never roll back below 0.7.35.

### Known limits

- Alert bursts are paced: six emails a minute per installation. Webhook alert delivery is not batched yet; once the run's allowance is used, one webhook attempt runs per minute. Cold split proposals can still exceed a single Workers Free invocation’s CPU budget.
- Native error intake, Sentry transactions, feedback and located logs can still return HTTP 403 on a project’s first identity-key collision when scrubbing rules are active.
- Transaction measurements retain bounded observations. Spool does not store spans, transaction tags or request data.
- Imported rules that target issue owners stay disabled because they require native ownership rules. Rules that use Sentry’s unsupported `EventAttributeCondition` also stay disabled. The import names each skipped rule and its reason. Issue-owner notification selection uses its explicit fallback until verified issue ownership is available. Live provider delivery needs separate qualification. Deliberately mail-off hosted installations send no sign-in links, invitations or email alerts.
- Passkey enrollment and sign-in are available to the local owner on `localhost`. Keep the private terminal sign-in link as a recovery option.
- Local development sends no email. Email verification for ownership transfer remains unavailable there; only an owner session opened through the local access link uses local confirmation.
- Browser restore is limited to 16 MiB. Use the CLI for larger current JSONL archives. Legacy JSON uploads over 16 MiB are refused and can end in a connection reset after the restore engine has begun reading.
- Agent setup requires an owner to save all six policy answers, choose Yes or No for paid AI and create a project agent key. The agent CLI runs from a Spool checkout; it is not an npm-published package. Local agent calls also require the private dev gate described in the panel.
- Erasing the owner is held while other stored agent text contains a different address that ends with the owner's address. The erasure match is case-sensitive.
- Before the first project is created, opening a missing project URL as the owner redirects to setup instead of showing a not-found page.
- Retained hosted archives still require separate Managed-to-native release qualification. If an archive is refused with `schema_mismatch`, restore into the release you exported from. Retrying a cut-off hosted restore can be refused until its five-minute lease expires; wait before retrying.
- Bugsnag and Rollbar imports remain bounded to 2 MiB and 500 records. One Sentry organization upload accepts up to 1,000 parsed records within 2 MiB; the exporter cuts a larger export into parts, imported one after another as catch-ups. A catch-up reads the organization's whole imported set in one 2 MiB read (an event's payload counts through its digest), so a much larger imported history still meets `import_door_too_large`. The full text of a shortened title stays in the import's private source record and is not shown in Spool. Real-account migration and live provider delivery remain unqualified.
- End-user erasure matches supported retained identities and attributable captured copies. Unknown aliases, partial identifiers, grouping-sensitive text, exception/stack/context copies, anonymous aggregates and external copies remain outside its matcher. Consented feedback contact, screenshots and replies are not matched by that contact; the owner must withdraw the report in the feedback inbox. Deleting matching events also deletes feedback attached to those exact occurrences.

Product screenshot: .github/assets/release/spool-issue-page-1600.png

Release notes by Run Edit Run fleet, 2026-11-29 (UTC).

## 0.7.39 — 2026-11-29

Spool 0.7.39 imports every issue of a Sentry organization, each with its latest event. In 0.7.38 the import refused issues titled over 200 characters and every event of them, refused events with no stack, with no exception or naming a release outside the export, and carried events only for the issues that fit one 2 MiB bundle.

### What changed

- **Long titles.** An issue title over 200 characters is kept, shortened to 199 characters and an ellipsis; control characters become spaces. The full title stays in the import's private source record.
- **Every event.** An exception event with no stack is kept without frames. An event with no exception (a message, a CSP report and the like) is kept as its message. An event naming a release the export does not import is kept with no release, as native intake keeps one it cannot register, and the plan names it.
- **Exports in parts.** `scripts/sentry-export.mjs` writes a directory of parts: an export over 256 KiB (`--part-bytes`, at most 2 MiB and 1,000 records a part) is cut into self-contained parts, each with the organization's projects and releases and each issue with its own events. The first part is the import and each later part a catch-up, so every plan is one bounded request and no plan needs a raised Worker CPU limit.
- **Catch-up over a full import.** The catch-up's check that nothing changed in Spool compares an event's payload through its native digest and byte length rather than carrying every imported event, so an organization's whole history fits its 2 MiB read. Each record names the mapping version that reads it, so this release's catch-up plans every record once more: rows edited in Spool are kept and listed as native-edit conflicts, and a repeated part changes nothing.

### Test results

A synthetic organization with the shapes of a real one ran locally: 8 projects, 89 releases, 164 issues (18 titled over 200 characters), and each issue's latest event (12 exceptions with no stack, 3 message and 2 CSP events, 3 naming a release outside the export), 4.7 MB of events together. The 0.7.38 import got the events of the newest issues that fit one bundle; the 0.7.39 catch-up ran over that import in 21 parts.

| | Issues | Issues with their latest event | Events with a stack | Events kept as their message | Refused |
|---|---:|---:|---:|---:|---:|
| 0.7.38 import | 146 of 164 | 37 | 37 | 0 | 18 issues, 38 events |
| 0.7.39 catch-up | 164 of 164 | 164 | 147 | 17 | 0 |

Each 256 KiB part planned as a catch-up in under 0.5 s locally, where a single 1.9 MB bundle took 1.6 s. Repeating the last part planned no change. An issue triaged in Spool before the catch-up kept its state and was listed as a native-edit conflict. Undoing the 22 plans, newest first, removed every imported record.

### Updating

If you are updating from 0.7.38, back up first. Download a private archive in Settings, or stop local dev and run `rer export --output exports/spool.jsonl`. On main, run `git pull --ff-only` and `rer dev --host localhost`. From a tagged checkout, run `git fetch --tags`, check out `v0.7.39`, then run `rer dev --host localhost`. For a hosted installation, follow the update steps in docs/HOSTED.md from the original deploying checkout. Keep the existing D1 database, private settings, project keys and deployment receipt. Import private archives into an empty destination. This release adds no D1 or Durable Object migrations. Spool pins rer to 0.2.135. The Spool SDK has its own release process. To complete a Sentry organization imported before this release, capture it again, export it with `scripts/sentry-export.mjs` and import its parts as a catch-up (docs/SENTRY-SWITCHING.md).

### Rollback

Redeploy 0.7.38. This release changes no D1 tables, Durable Object classes or bindings, so no migration is needed to roll back. Records 0.7.39 imported stay as they are; to remove them, undo their plans, newest first, before rolling back. Never roll back below 0.7.35.

### Known limits

- Alert bursts are paced: six emails a minute per installation. Webhook alert delivery is not batched yet; once the run's allowance is used, one webhook attempt runs per minute. Cold split proposals can still exceed a single Workers Free invocation’s CPU budget.
- Native error intake, Sentry transactions, feedback and located logs can still return HTTP 403 on a project’s first identity-key collision when scrubbing rules are active.
- Transaction measurements retain bounded observations. Spool does not store spans, transaction tags or request data.
- Imported rules that target issue owners stay disabled because they require native ownership rules. Rules that use Sentry’s unsupported `EventAttributeCondition` also stay disabled. The import names each skipped rule and its reason. Issue-owner notification selection uses its explicit fallback until verified issue ownership is available. Live provider delivery needs separate qualification. Deliberately mail-off hosted installations send no sign-in links, invitations or email alerts.
- Passkey enrollment and sign-in are available to the local owner on `localhost`. Keep the private terminal sign-in link as a recovery option.
- Local development sends no email. Email verification for ownership transfer remains unavailable there; only an owner session opened through the local access link uses local confirmation.
- Browser restore is limited to 16 MiB. Use the CLI for larger current JSONL archives. Legacy JSON uploads over 16 MiB are refused and can end in a connection reset after the restore engine has begun reading.
- Agent setup requires an owner to save all six policy answers, choose Yes or No for paid AI and create a project agent key. The agent CLI runs from a Spool checkout; it is not an npm-published package. Local agent calls also require the private dev gate described in the panel.
- Erasing the owner is held while other stored agent text contains a different address that ends with the owner's address. The erasure match is case-sensitive.
- Before the first project is created, opening a missing project URL as the owner redirects to setup instead of showing a not-found page.
- Retained hosted archives still require separate Managed-to-native release qualification. If an archive is refused with `schema_mismatch`, restore into the release you exported from. Retrying a cut-off hosted restore can be refused until its five-minute lease expires; wait before retrying.
- Bugsnag and Rollbar imports remain bounded to 2 MiB and 500 records. One Sentry organization upload accepts up to 1,000 parsed records within 2 MiB; the exporter cuts a larger export into parts, imported one after another as catch-ups. A catch-up reads the organization's whole imported set in one 2 MiB read (an event's payload counts through its digest), so a much larger imported history still meets `import_door_too_large`. The full text of a shortened title stays in the import's private source record and is not shown in Spool. Real-account migration and live provider delivery remain unqualified.
- End-user erasure matches supported retained identities and attributable captured copies. Unknown aliases, partial identifiers, grouping-sensitive text, exception/stack/context copies, anonymous aggregates and external copies remain outside its matcher. Consented feedback contact, screenshots and replies are not matched by that contact; the owner must withdraw the report in the feedback inbox. Deleting matching events also deletes feedback attached to those exact occurrences.

Product screenshot: .github/assets/release/spool-issue-page-1600.png

Release notes by Run Edit Run fleet, 2026-11-29 (UTC).

## 0.7.38 — 2026-11-29

Spool 0.7.38 keeps the once-a-minute alert check within Workers Free's limits during an alert burst. In 0.7.37 a volume spike across five issues made 60 D1 calls in one scheduled run, past Free's 50 per invocation, and each further spiking issue added about ten.

### What changed

- **Bounded D1 calls.** A run's due spike windows share one count query and commit in one batch. Metric rules read their measures in one batch and commit in another. A project's alert emails are expanded with one destination lookup and one batch, and queued emails are claimed, authorized and recorded in four calls. Each run keeps its alert work within a fixed allowance; anything past it waits in order for the next minute, and each email is still sent once.
- **CPU per invocation.** A run expands and delivers at most six alert emails. Delivery runs in its own private invocation, and a further private invocation sends four messages at a time, loading only the mail provider. The scheduled run now loads about 79 kB of code beyond the Worker entry for email alerts, down from about 860 kB. A burst across 20 issues now takes four minutes to reach the inbox.

### Test-host results

A disposable deployment on Workers Paid ran with `MAIL_RECIPIENTS=owner`, one owner email destination and a one-minute volume-spike rule with threshold 3. Each burst sent four SDK events to each of its issues. D1 calls and rows come from per-second Cloudflare D1 analytics over each run's wall time. No other request overlapped those runs. CPU comes from Cloudflare tail records for the scheduled run and the busiest private invocation.

| Burst | 0.7.37 D1 calls | 0.7.37 CPU ms | 0.7.37 wall | 0.7.38 D1 calls per run | 0.7.38 CPU ms | 0.7.38 wall per run | 0.7.38 emails |
|---|---:|---:|---:|---|---:|---:|---|
| 5 issues | 60 | 8, private 9 | 14.4 s | 14 | 3, private 5 | 4.2 s | 5 of 5, once each, in 1 minute |
| 10 issues | 110 | 8, private 8 | 16.6 s | 15, 15 | ≤ 2, private ≤ 5 | ≤ 3.9 s | 10 of 10, once each, over 2 minutes |
| 20 issues | 217, then 17 | 4, private 4 | 62.8 s | 15, 15, 15, 15 | ≤ 4, private ≤ 6 | ≤ 6.1 s | 20 of 20, once each, over 4 minutes |

D1 rows read in the first run were 1,076, 2,012 and 4,141 on 0.7.37, and 1,475, 2,092 and 3,099 on 0.7.38. Every email reached only the owner's inbox. A second inbox received nothing: its destination test failed, and its sign-in request got the owner's answer with no email.

### Updating

If you are updating from 0.7.37, back up first. Download a private archive in Settings, or stop local dev and run `rer export --output exports/spool.jsonl`. On main, run `git pull --ff-only` and `rer dev --host localhost`. From a tagged checkout, run `git fetch --tags`, check out `v0.7.38`, then run `rer dev --host localhost`. For a hosted installation, follow the update steps in docs/HOSTED.md from the original deploying checkout. Keep the existing D1 database, private settings, project keys and deployment receipt. Import private archives into an empty destination. This release adds no D1 or Durable Object migrations. Spool pins rer to 0.2.135. The Spool SDK has its own release process.

### Rollback

Redeploy 0.7.37. This release changes no D1 tables, Durable Object classes or bindings, so no migration is needed to roll back. Emails that 0.7.38 claimed but had not finished are recorded as uncertain by 0.7.37's recovery and are not sent again.

### Known limits

- Alert bursts are paced: six emails a minute per installation. Webhook alert delivery is not batched yet; once the run's allowance is used, one webhook attempt runs per minute. Cold split proposals can still exceed a single Workers Free invocation’s CPU budget.
- Native error intake, Sentry transactions, feedback and located logs can still return HTTP 403 on a project’s first identity-key collision when scrubbing rules are active.
- Transaction measurements retain bounded observations. Spool does not store spans, transaction tags or request data.
- Imported rules that target issue owners stay disabled because they require native ownership rules. Rules that use Sentry’s unsupported `EventAttributeCondition` also stay disabled. The import names each skipped rule and its reason. Issue-owner notification selection uses its explicit fallback until verified issue ownership is available. Live provider delivery needs separate qualification. Deliberately mail-off hosted installations send no sign-in links, invitations or email alerts.
- Passkey enrollment and sign-in are available to the local owner on `localhost`. Keep the private terminal sign-in link as a recovery option.
- Local development sends no email. Email verification for ownership transfer remains unavailable there; only an owner session opened through the local access link uses local confirmation.
- Browser restore is limited to 16 MiB. Use the CLI for larger current JSONL archives. Legacy JSON uploads over 16 MiB are refused and can end in a connection reset after the restore engine has begun reading.
- Agent setup requires an owner to save all six policy answers, choose Yes or No for paid AI and create a project agent key. The agent CLI runs from a Spool checkout; it is not an npm-published package. Local agent calls also require the private dev gate described in the panel.
- Erasing the owner is held while other stored agent text contains a different address that ends with the owner's address. The erasure match is case-sensitive.
- Before the first project is created, opening a missing project URL as the owner redirects to setup instead of showing a not-found page.
- Retained hosted archives still require separate Managed-to-native release qualification. If an archive is refused with `schema_mismatch`, restore into the release you exported from. Retrying a cut-off hosted restore can be refused until its five-minute lease expires; wait before retrying.
- Bugsnag and Rollbar imports remain bounded to 2 MiB and 500 records. The Sentry organization import accepts up to 1,000 parsed records including its manifest, within 2 MiB, and the import door has separate request limits. Larger migrations, real-account migration and live provider delivery remain unqualified.
- End-user erasure matches supported retained identities and attributable captured copies. Unknown aliases, partial identifiers, grouping-sensitive text, exception/stack/context copies, anonymous aggregates and external copies remain outside its matcher. Consented feedback contact, screenshots and replies are not matched by that contact; the owner must withdraw the report in the feedback inbox. Deleting matching events also deletes feedback attached to those exact occurrences.

## 0.7.37 — 2026-11-28

Spool 0.7.37 restores issue writes in the hosted demo. In 0.7.36, issue writes returned Cloudflare error 1101 and a second visitor start timed out.

### What changed

- **Demo issue writes.** The demo runtime binds the visitor's claim origin as the agent door claim audience. The event hook after each issue write previously failed because that binding was missing.
- **Console placement.** Console discovery uses `local` for regionless D1 and the reported region name for unfamiliar regions, with no location hint in either case. Known D1 regions keep their existing object names and location hints.

### Test-host results

Two isolated visitors started in 10.20 s and 9.04 s. Posting a comment returned HTTP 201 and assigning the issue returned HTTP 200. Both writes persisted after reload, and the second visitor saw neither write. [Test-only deployment](https://github.com/just-every/run-spool/actions/runs/46157265764)

### Updating

If you are updating from 0.7.36, back up first. Download a private archive in Settings, or stop local dev and run `rer export --output exports/spool.jsonl`. On main, run `git pull --ff-only` and `rer dev --host localhost`. From a tagged checkout, run `git fetch --tags`, check out `v0.7.37`, then run `rer dev --host localhost`. For a hosted installation, follow the update steps in docs/HOSTED.md from the original deploying checkout. Keep the existing D1 database, private settings, project keys and deployment receipt. Import private archives into an empty destination. This release adds no D1 or Durable Object migrations. Spool pins rer to 0.2.135. The Spool SDK has its own release process.

### Rollback

Restore 0.7.36. It uses the same `SpoolConsole` class and needs no migration to roll back. Never roll back below 0.7.35, which introduced the class.

### Known limits

- Large alert backlogs and cold split proposals can still exceed a single Workers Free invocation’s CPU budget.
- Native error intake, Sentry transactions, feedback and located logs can still return HTTP 403 on a project’s first identity-key collision when scrubbing rules are active.
- Transaction measurements retain bounded observations. Spool does not store spans, transaction tags or request data.
- Imported rules that target issue owners stay disabled because they require native ownership rules. Rules that use Sentry’s unsupported `EventAttributeCondition` also stay disabled. The import names each skipped rule and its reason. Issue-owner notification selection uses its explicit fallback until verified issue ownership is available. Live provider delivery needs separate qualification. Deliberately mail-off hosted installations send no sign-in links, invitations or email alerts.
- Passkey enrollment and sign-in are available to the local owner on `localhost`. Keep the private terminal sign-in link as a recovery option.
- Local development sends no email. Email verification for ownership transfer remains unavailable there; only an owner session opened through the local access link uses local confirmation.
- Browser restore is limited to 16 MiB. Use the CLI for larger current JSONL archives. Legacy JSON uploads over 16 MiB are refused and can end in a connection reset after the restore engine has begun reading.
- Agent setup requires an owner to save all six policy answers, choose Yes or No for paid AI and create a project agent key. The agent CLI runs from a Spool checkout; it is not an npm-published package. Local agent calls also require the private dev gate described in the panel.
- Erasing the owner is held while other stored agent text contains a different address that ends with the owner's address. The erasure match is case-sensitive.
- Before the first project is created, opening a missing project URL as the owner redirects to setup instead of showing a not-found page.
- Retained hosted archives still require separate Managed-to-native release qualification. If an archive is refused with `schema_mismatch`, restore into the release you exported from. Retrying a cut-off hosted restore can be refused until its five-minute lease expires; wait before retrying.
- Bugsnag and Rollbar imports remain bounded to 2 MiB and 500 records. The Sentry organization import accepts up to 1,000 parsed records including its manifest, within 2 MiB, and the import door has separate request limits. Larger migrations, real-account migration and live provider delivery remain unqualified.
- End-user erasure matches supported retained identities and attributable captured copies. Unknown aliases, partial identifiers, grouping-sensitive text, exception/stack/context copies, anonymous aggregates and external copies remain outside its matcher. Consented feedback contact, screenshots and replies are not matched by that contact; the owner must withdraw the report in the feedback inbox. Deleting matching events also deletes feedback attached to those exact occurrences.

## 0.7.36 — 2026-11-28

Spool 0.7.36 places its hosted console Durable Objects near the D1 primary. In a scratch deployment with reused connections, the signed-in Issues page fell from 1,120 to 125 ms and the sign-in page fell from 521 to 82 ms. Peak CPU in the timed requests was 2 ms in the Worker and 21 ms in `SpoolConsole`.

### What changed

- **Console placement.** The Worker discovers the D1 primary region at runtime and caches the result per isolate. It uses region-named objects `auth:d1:<region>` and `workbench:d1:<region>` under the existing `SpoolConsole` class and `spool-console-v1` migration. The objects are stateless. This release changes no Durable Object classes or migrations and adds no D1 migrations.
- **Fewer D1 calls.** Batching cuts Issue Search from 19 to 11 D1 calls and issue packets from 27 to 18. The signed-in root reuses its session check before redirecting to the workbench.

### Updating

If you are updating from 0.7.35, back up first. Download a private archive in Settings, or stop local dev and run `rer export --output exports/spool.jsonl`. On main, run `git pull --ff-only` and `rer dev --host localhost`. From a tagged checkout, run `git fetch --tags`, check out `v0.7.36`, then run `rer dev --host localhost`. For a hosted installation, follow the update steps in docs/HOSTED.md from the original deploying checkout. Keep the existing D1 database, private settings, project keys and deployment receipt. Import private archives into an empty destination. After deploying, open sign-in and the signed-in workbench once to place both objects. Spool pins rer to 0.2.135. The Spool SDK has its own release process.

### Rollback

Use a forward patch as the rollback path. Cloudflare refuses a version rollback across the Durable Object class change introduced in 0.7.35. If the placement change must be reverted, redeploy 0.7.35 as a new deployment. That release exports the same `SpoolConsole` class and retains the `CONSOLE` binding and `spool-console-v1` migration.

### Known limits

- Large alert backlogs and cold split proposals can still exceed a single Workers Free invocation’s CPU budget.
- Native error intake, Sentry transactions, feedback and located logs can still return HTTP 403 on a project’s first identity-key collision when scrubbing rules are active.
- Transaction measurements retain bounded observations. Spool does not store spans, transaction tags or request data.
- Imported rules that target issue owners stay disabled because they require native ownership rules. Rules that use Sentry’s unsupported `EventAttributeCondition` also stay disabled. The import names each skipped rule and its reason. Issue-owner notification selection uses its explicit fallback until verified issue ownership is available. Live provider delivery needs separate qualification. Deliberately mail-off hosted installations send no sign-in links, invitations or email alerts.
- Passkey enrollment and sign-in are available to the local owner on `localhost`. Keep the private terminal sign-in link as a recovery option.
- Local development sends no email. Email verification for ownership transfer remains unavailable there; only an owner session opened through the local access link uses local confirmation.
- Browser restore is limited to 16 MiB. Use the CLI for larger current JSONL archives. Legacy JSON uploads over 16 MiB are refused and can end in a connection reset after the restore engine has begun reading.
- Agent setup requires an owner to save all six policy answers, choose Yes or No for paid AI and create a project agent key. The agent CLI runs from a Spool checkout; it is not an npm-published package. Local agent calls also require the private dev gate described in the panel.
- Erasing the owner is held while other stored agent text contains a different address that ends with the owner's address. The erasure match is case-sensitive.
- Before the first project is created, opening a missing project URL as the owner redirects to setup instead of showing a not-found page.
- Retained hosted archives still require separate Managed-to-native release qualification. If an archive is refused with `schema_mismatch`, restore into the release you exported from. Retrying a cut-off hosted restore can be refused until its five-minute lease expires; wait before retrying.
- Bugsnag and Rollbar imports remain bounded to 2 MiB and 500 records. The Sentry organization import accepts up to 1,000 parsed records including its manifest, within 2 MiB, and the import door has separate request limits. Larger migrations, real-account migration and live provider delivery remain unqualified.
- End-user erasure matches supported retained identities and attributable captured copies. Unknown aliases, partial identifiers, grouping-sensitive text, exception/stack/context copies, anonymous aggregates and external copies remain outside its matcher. Consented feedback contact, screenshots and replies are not matched by that contact; the owner must withdraw the report in the feedback inbox. Deleting matching events also deletes feedback attached to those exact occurrences.

## 0.7.35 — 2026-11-28

Spool 0.7.35 keeps the hosted console within the 10 ms Cloudflare Workers Free CPU limit. Across all measured console pages and APIs, stateless Worker CPU was 0–2 ms, down from 10–86 ms on cold requests in 0.7.34.

### What changed

- **Hosted console.** Issues and Alerts pages, browser project and organization APIs, and `/auth/session` now run in the stateless SQLite Durable Object `SpoolConsole`. The object peaked at about 34 ms cold and 10–12 ms warm. A working day is estimated at about 4,000 Durable Object requests, or up to 10,000 with one tab visible for 24 hours, against the Free allowance of 100,000 requests per day.
- **Startup and readiness.** The signed-in workbench opens from a lightweight shell and then loads workspace data. Static assets and `/health` can respond without initializing the console.
- **Intake and alert Cron.** Both stay outside the console Durable Object. Hosted intake handles credential lookups at the intake entrypoint so refused requests stay within the Worker budget in the measured cases.

### Updating

If you are updating from 0.7.34, back up first. Download a private archive in Settings, or stop local dev and run `rer export --output exports/spool.jsonl`. On main, run `git pull --ff-only` and `rer dev --host localhost`. From a tagged checkout, use [GitHub Releases](https://github.com/just-every/run-spool/releases) to select the latest published stable tag. Fetch tags with `git fetch --tags`, check out the selected tag, then run `rer dev --host localhost`. For a hosted installation, follow the update steps in docs/HOSTED.md from the original deploying checkout. The hosted deployment adds the `CONSOLE` binding and the `spool-console-v1` migration for `SpoolConsole`. D1 remains the source of truth, and all 115 core SQL migrations are byte-identical to 0.7.34. A rollback requires a forward patch as described in the release notes. Keep the existing database, private settings, project keys and deployment receipt. Import private archives only into an empty destination. Spool pins rer to 0.2.135. To turn hosted mail off, select `MAIL_PROVIDER=none`, leave sending credentials empty and remove any previously bound sending secrets as described in docs/HOSTED.md. Keep the original deployment credentials and ownership receipt for guarded `rer signin` access. The Spool SDK has its own release process.

### Rollback

Rollback is forward only. Cloudflare refuses a version rollback across a Durable Object class change, and redeploying 0.7.34 fails because it lacks the `SpoolConsole` export. Restore service with a forward patch that reverts the console routing in `src/server.ts` and keeps the `SpoolConsole` export, `CONSOLE` binding and `spool-console-v1` migration. Alternatively, deploy a `spool-console-v2` migration through Wrangler with `deleted_classes: ["SpoolConsole"]`. Neither path requires D1 work because the object stores no application data.

### Known limits

- Large alert backlogs and cold split proposals can still exceed a single Workers Free invocation’s CPU budget.
- Native error intake, Sentry transactions, feedback and located logs can still return HTTP 403 on a project’s first identity-key collision when scrubbing rules are active.
- Transaction measurements retain bounded observations. Spool does not store spans, transaction tags or request data.
- Imported rules that target issue owners stay disabled because they require native ownership rules. Rules that use Sentry’s unsupported `EventAttributeCondition` also stay disabled. The import names each skipped rule and its reason. Issue-owner notification selection uses its explicit fallback until verified issue ownership is available. Live provider delivery needs separate qualification. Deliberately mail-off hosted installations send no sign-in links, invitations or email alerts.
- Passkey enrollment and sign-in are available to the local owner on `localhost`. Keep the private terminal sign-in link as a recovery option.
- Local development sends no email. Email verification for ownership transfer remains unavailable there; only an owner session opened through the local access link uses local confirmation.
- Browser restore is limited to 16 MiB. Use the CLI for larger current JSONL archives. Legacy JSON uploads over 16 MiB are refused and can end in a connection reset after the restore engine has begun reading.
- Agent setup requires an owner to save all six policy answers, choose Yes or No for paid AI and create a project agent key. The agent CLI runs from a Spool checkout; it is not an npm-published package. Local agent calls also require the private dev gate described in the panel.
- Erasing the owner is held while other stored agent text contains a different address that ends with the owner's address. The erasure match is case-sensitive.
- Before the first project is created, opening a missing project URL as the owner redirects to setup instead of showing a not-found page.
- Retained hosted archives still require separate Managed-to-native release qualification. If an archive is refused with `schema_mismatch`, restore into the release you exported from. Retrying a cut-off hosted restore can be refused until its five-minute lease expires; wait before retrying.
- Bugsnag and Rollbar imports remain bounded to 2 MiB and 500 records. The Sentry organization import accepts up to 1,000 parsed records including its manifest, within 2 MiB, and the import door has separate request limits. Larger migrations, real-account migration and live provider delivery remain unqualified.
- End-user erasure matches supported retained identities and attributable captured copies. Unknown aliases, partial identifiers, grouping-sensitive text, exception/stack/context copies, anonymous aggregates and external copies remain outside its matcher. Consented feedback contact, screenshots and replies are not matched by that contact; the owner must withdraw the report in the feedback inbox. Deleting matching events also deletes feedback attached to those exact occurrences.

## 0.7.34 — 2026-11-28

Spool 0.7.34 brings SDK error intake and the minute alert Cron within the 10 ms Cloudflare Workers Free CPU limit in the measured workloads.

### What changed

- **SDK error intake.** Cold CPU fell from 35 to 6 ms for repeat captures and from 46 to 6 ms for new issues. Warm CPU fell from 9–14 to 1–8 ms across the two paths. Spool batches D1 work and moves authorization, auditing and capture admission into separate private Worker invocations.
- **Minute alert Cron.** With three spike alerts delivered per tick, cold and warm CPU fell from 24 and 26 ms to 5 and 5 ms. D1 calls fell from 44 to 43 per tick. Spool batches alert mail expansion and scheduler cursor writes.
- **Worker startup.** The Worker loads archive replay code only when replay needs it. This release adds no Durable Object or database migration.

### Updating

If you are updating from 0.7.33, back up first. Download a private archive in Settings, or stop local dev and run `rer export --output exports/spool.jsonl`. On main, run `git pull --ff-only` and `rer dev --host localhost`. From a tagged checkout, use [GitHub Releases](https://github.com/just-every/run-spool/releases) to select the latest published stable tag. Fetch tags with `git fetch --tags`, check out the selected tag, then run `rer dev --host localhost`. For a hosted installation, follow the update steps in docs/HOSTED.md from the original deploying checkout. All 115 core SQL migrations are byte-identical to 0.7.33. There are no new migrations or breaking changes. Keep the existing database, private settings, project keys and deployment receipt. Import private archives only into an empty destination. Spool pins rer to 0.2.135. To turn hosted mail off, select `MAIL_PROVIDER=none`, leave sending credentials empty and remove any previously bound sending secrets as described in docs/HOSTED.md. Keep the original deployment credentials and ownership receipt for guarded `rer signin` access. The Spool SDK has its own release process.

### Known limits

- The server-rendered Issues and Alerts pages, some project and organization APIs, and `/auth/session` can still exceed 10 ms of CPU on Workers Free.
- Large alert backlogs and cold split proposals can still exceed a single Workers Free invocation’s CPU budget.
- Native error intake, Sentry transactions, feedback and located logs can still return HTTP 403 on a project’s first identity-key collision when scrubbing rules are active.
- Transaction measurements retain bounded observations. Spool does not store spans, transaction tags or request data.
- Imported rules that target issue owners stay disabled because they require native ownership rules. Rules that use Sentry’s unsupported `EventAttributeCondition` also stay disabled. The import names each skipped rule and its reason. Issue-owner notification selection uses its explicit fallback until verified issue ownership is available. Live provider delivery needs separate qualification. Deliberately mail-off hosted installations send no sign-in links, invitations or email alerts.
- Passkey enrollment and sign-in are available to the local owner on `localhost`. Keep the private terminal sign-in link as a recovery option.
- Local development sends no email. Email verification for ownership transfer remains unavailable there; only an owner session opened through the local access link uses local confirmation.
- Browser restore is limited to 16 MiB. Use the CLI for larger current JSONL archives. Legacy JSON uploads over 16 MiB are refused and can end in a connection reset after the restore engine has begun reading.
- Agent setup requires an owner to save all six policy answers, choose Yes or No for paid AI and create a project agent key. The agent CLI runs from a Spool checkout; it is not an npm-published package. Local agent calls also require the private dev gate described in the panel.
- Erasing the owner is held while other stored agent text contains a different address that ends with the owner's address. The erasure match is case-sensitive.
- Before the first project is created, opening a missing project URL as the owner redirects to setup instead of showing a not-found page.
- Retained hosted archives still require separate Managed-to-native release qualification. If an archive is refused with `schema_mismatch`, restore into the release you exported from. Retrying a cut-off hosted restore can be refused until its five-minute lease expires; wait before retrying.
- Bugsnag and Rollbar imports remain bounded to 2 MiB and 500 records. The Sentry organization import accepts up to 1,000 parsed records including its manifest, within 2 MiB, and the import door has separate request limits. Larger migrations, real-account migration and live provider delivery remain unqualified.
- End-user erasure matches supported retained identities and attributable captured copies. Unknown aliases, partial identifiers, grouping-sensitive text, exception/stack/context copies, anonymous aggregates and external copies remain outside its matcher. Consented feedback contact, screenshots and replies are not matched by that contact; the owner must withdraw the report in the feedback inbox. Deleting matching events also deletes feedback attached to those exact occurrences.

## 0.7.33 — 2026-11-27

Spool 0.7.33 runs the same code as 0.7.32. It was published again so new setups can get it from the catalogue.

### What changed

- The once-a-minute alert check fits a Cloudflare Workers Free account in the measured workload. As in 0.7.32, a typical check took about 7 ms of CPU against a 10 ms limit.

### Updating

If you are updating from 0.7.32, back up first. Download a private archive in Settings, or stop local dev and run `rer export --output exports/spool.jsonl`. On main, run `git pull --ff-only` and `rer dev --host localhost`. From a tagged checkout, use [GitHub Releases](https://github.com/just-every/run-spool/releases) to select the latest published stable tag. Fetch tags with `git fetch --tags`, check out the selected tag, then run `rer dev --host localhost`. For a hosted installation, follow the update steps in docs/HOSTED.md from the original deploying checkout. All 115 core SQL migrations are byte-identical to 0.7.32. There are no new migrations or breaking changes. Keep the existing database, private settings, project keys and deployment receipt. Import private archives only into an empty destination. Spool pins rer to 0.2.135. To turn hosted mail off, select `MAIL_PROVIDER=none`, leave sending credentials empty and remove any previously bound sending secrets as described in docs/HOSTED.md. Keep the original deployment credentials and ownership receipt for guarded `rer signin` access. The Spool SDK has its own release process.

### Known limits

- Large alert backlogs and cold split proposals can still exceed a single Workers Free invocation’s CPU budget.
- Native error intake, Sentry transactions, feedback and located logs can still return HTTP 403 on a project’s first identity-key collision when scrubbing rules are active.
- Transaction measurements retain bounded observations. Spool does not store spans, transaction tags or request data.
- Imported rules that target issue owners stay disabled because they require native ownership rules. Rules that use Sentry’s unsupported `EventAttributeCondition` also stay disabled. The import names each skipped rule and its reason. Issue-owner notification selection uses its explicit fallback until verified issue ownership is available. Live provider delivery needs separate qualification. Deliberately mail-off hosted installations send no sign-in links, invitations or email alerts.
- Passkey enrollment and sign-in are available to the local owner on `localhost`. Keep the private terminal sign-in link as a recovery option.
- Local development sends no email. Email verification for ownership transfer remains unavailable there; only an owner session opened through the local access link uses local confirmation.
- Browser restore is limited to 16 MiB. Use the CLI for larger current JSONL archives. Legacy JSON uploads over 16 MiB are refused and can end in a connection reset after the restore engine has begun reading.
- Agent setup requires an owner to save all six policy answers, choose Yes or No for paid AI and create a project agent key. The agent CLI runs from a Spool checkout; it is not an npm-published package. Local agent calls also require the private dev gate described in the panel.
- Erasing the owner is held while other stored agent text contains a different address that ends with the owner's address. The erasure match is case-sensitive.
- Before the first project is created, opening a missing project URL as the owner redirects to setup instead of showing a not-found page.
- Retained hosted archives still require separate Managed-to-native release qualification. If an archive is refused with `schema_mismatch`, restore into the release you exported from. Retrying a cut-off hosted restore can be refused until its five-minute lease expires; wait before retrying.
- Bugsnag and Rollbar imports remain bounded to 2 MiB and 500 records. The Sentry organization import accepts up to 1,000 parsed records including its manifest, within 2 MiB, and the import door has separate request limits. Larger migrations, real-account migration and live provider delivery remain unqualified.
- End-user erasure matches supported retained identities and attributable captured copies. Unknown aliases, partial identifiers, grouping-sensitive text, exception/stack/context copies, anonymous aggregates and external copies remain outside its matcher. Consented feedback contact, screenshots and replies are not matched by that contact; the owner must withdraw the report in the feedback inbox. Deleting matching events also deletes feedback attached to those exact occurrences.

## 0.7.32 — 2026-11-27

Spool 0.7.32 reduces the work needed to download an archive, run the minute Cron and prepare a split proposal on Cloudflare Workers Free.

### What changed

- **Private archives download in pages.** Spool reads and sends a backup in smaller batches so it can finish on Workers Free. In a local benchmark, CPU dropped from about 1,609 ms to 7 ms per invocation, and D1 calls dropped from 232 to 9.
- **The minute Cron checks what is due before doing the work.** One database query decides which tasks need to run. For the measured workload, the minute tick dropped from about 55 to 7 CPU ms and from 72 to 22 D1 calls, within the Workers Free limits.
- **Split proposals reuse database reads.** Preparing a split dropped from 53 to 37 D1 calls, within the Workers Free limit. Warm runs stayed below 10 CPU ms in local measurements. The measured cold run took about 14 ms.
- **Publishing a release starts the hosted demo deployment.** The demo workflow deploys the published tag so visitors can try the same version.

### Updating

If you are updating from 0.7.31, back up first. Download a private archive in Settings, or stop local dev and run `rer export --output exports/spool.jsonl`. On main, run `git pull --ff-only` and `rer dev --host localhost`. From a tagged checkout, use [GitHub Releases](https://github.com/just-every/run-spool/releases) to select the latest published stable tag. Fetch tags with `git fetch --tags`, check out the selected tag, then run `rer dev --host localhost`. For a hosted installation, follow the update steps in docs/HOSTED.md from the original deploying checkout. All 115 core SQL migrations are byte-identical to 0.7.31. There are no new migrations or breaking changes. Keep the existing database, private settings, project keys and deployment receipt. Import private archives only into an empty destination. Spool pins rer to 0.2.135. To turn hosted mail off, select `MAIL_PROVIDER=none`, leave sending credentials empty and remove any previously bound sending secrets as described in docs/HOSTED.md. Keep the original deployment credentials and ownership receipt for guarded `rer signin` access. The Spool SDK has its own release process.

### Known limits

- Large alert backlogs and cold split proposals can still exceed a single Workers Free invocation’s CPU budget.
- Native error intake, Sentry transactions, feedback and located logs can still return HTTP 403 on a project’s first identity-key collision when scrubbing rules are active.
- Transaction measurements retain bounded observations. Spool does not store spans, transaction tags or request data.
- Imported rules that target issue owners stay disabled because they require native ownership rules. Rules that use Sentry’s unsupported `EventAttributeCondition` also stay disabled. The import names each skipped rule and its reason. Issue-owner notification selection uses its explicit fallback until verified issue ownership is available. Live provider delivery needs separate qualification. Deliberately mail-off hosted installations send no sign-in links, invitations or email alerts.
- Passkey enrollment and sign-in are available to the local owner on `localhost`. Keep the private terminal sign-in link as a recovery option.
- Local development sends no email. Email verification for ownership transfer remains unavailable there; only an owner session opened through the local access link uses local confirmation.
- Browser restore is limited to 16 MiB. Use the CLI for larger current JSONL archives. Legacy JSON uploads over 16 MiB are refused and can end in a connection reset after the restore engine has begun reading.
- Agent setup requires an owner to save all six policy answers, choose Yes or No for paid AI and create a project agent key. The agent CLI runs from a Spool checkout; it is not an npm-published package. Local agent calls also require the private dev gate described in the panel.
- Erasing the owner is held while other stored agent text contains a different address that ends with the owner's address. The erasure match is case-sensitive.
- Before the first project is created, opening a missing project URL as the owner redirects to setup instead of showing a not-found page.
- Retained hosted archives still require separate Managed-to-native release qualification. If an archive is refused with `schema_mismatch`, restore into the release you exported from. Retrying a cut-off hosted restore can be refused until its five-minute lease expires; wait before retrying.
- Bugsnag and Rollbar imports remain bounded to 2 MiB and 500 records. The Sentry organization import accepts up to 1,000 parsed records including its manifest, within 2 MiB, and the import door has separate request limits. Larger migrations, real-account migration and live provider delivery remain unqualified.
- End-user erasure matches supported retained identities and attributable captured copies. Unknown aliases, partial identifiers, grouping-sensitive text, exception/stack/context copies, anonymous aggregates and external copies remain outside its matcher. Consented feedback contact, screenshots and replies are not matched by that contact; the owner must withdraw the report in the feedback inbox. Deleting matching events also deletes feedback attached to those exact occurrences.

## 0.7.31 — 2026-11-26

Spool 0.7.31 keeps the owner's emailed sign-in link working when the mail service is slow to answer.

### What changed

- **A slow mail send no longer cancels the sign-in link.** When the mail service takes longer than Spool's 15-second limit to answer, the link it was sending now stays valid for its usual 15 minutes and works once, and the sign-in page says the link was requested, the same answer every address gets. Before, Spool cancelled the link and said "We could not send the sign-in email" while the mail could still arrive with a dead link. A clear refusal from the mail service still cancels the link and shows that message.

### Updating

If you are updating from 0.7.30, back up first. Download a private archive in Settings, or stop local dev and run `rer export --output exports/spool.jsonl`. On main, run `git pull --ff-only` and `rer dev --host localhost`. From a tagged checkout, use [GitHub Releases](https://github.com/just-every/run-spool/releases) to select the latest published stable tag. Fetch tags with `git fetch --tags`, check out the selected tag, then run `rer dev --host localhost`. For a hosted installation, follow the update steps in docs/HOSTED.md from the original deploying checkout. All 115 core SQL migrations are byte-identical to 0.7.30. There are no new migrations or breaking changes. Keep the existing database, private settings, project keys and deployment receipt. Import private archives only into an empty destination. Spool pins rer to 0.2.135. To turn hosted mail off, select `MAIL_PROVIDER=none`, leave sending credentials empty and remove any previously bound sending secrets as described in docs/HOSTED.md. Keep the original deployment credentials and ownership receipt for guarded `rer signin` access. The Spool SDK has its own release process.

### Known limits

- Hosted split proposals can still exceed the Cloudflare Workers Free plan’s 50 D1 binding calls per invocation.
- Native error intake, Sentry transactions, feedback and located logs can still return HTTP 403 on a project’s first identity-key collision when scrubbing rules are active.
- Active ticks that assemble new digests, expire retained data or process many due deliveries can still exceed the Cloudflare Workers Free plan’s 50 D1 binding calls per invocation.
- Transaction measurements retain bounded observations. Spool does not store spans, transaction tags or request data.
- Imported rules that target issue owners stay disabled because they require native ownership rules. Rules that use Sentry’s unsupported `EventAttributeCondition` also stay disabled. The import names each skipped rule and its reason. Issue-owner notification selection uses its explicit fallback until verified issue ownership is available. Live provider delivery needs separate qualification. Deliberately mail-off hosted installations send no sign-in links, invitations or email alerts.
- Passkey enrollment and sign-in are available to the local owner on `localhost`. Keep the private terminal sign-in link as a recovery option.
- Local development sends no email. Email verification for ownership transfer remains unavailable there; only an owner session opened through the local access link uses local confirmation.
- Browser restore is limited to 16 MiB. Use the CLI for larger current JSONL archives. Legacy JSON uploads over 16 MiB are refused and can end in a connection reset after the restore engine has begun reading.
- Agent setup requires an owner to save all six policy answers, choose Yes or No for paid AI and create a project agent key. The agent CLI runs from a Spool checkout; it is not an npm-published package. Local agent calls also require the private dev gate described in the panel.
- Erasing the owner is held while other stored agent text contains a different address that ends with the owner's address. The erasure match is case-sensitive.
- Before the first project is created, opening a missing project URL as the owner redirects to setup instead of showing a not-found page.
- Retained hosted archives still require separate Managed-to-native release qualification. If an archive is refused with `schema_mismatch`, restore into the release you exported from. Retrying a cut-off hosted restore can be refused until its five-minute lease expires; wait before retrying.
- Bugsnag and Rollbar imports remain bounded to 2 MiB and 500 records. The Sentry organization import accepts up to 1,000 parsed records including its manifest, within 2 MiB, and the import door has separate request limits. Larger migrations, real-account migration and live provider delivery remain unqualified.
- End-user erasure matches supported retained identities and attributable captured copies. Unknown aliases, partial identifiers, grouping-sensitive text, exception/stack/context copies, anonymous aggregates and external copies remain outside its matcher. Consented feedback contact, screenshots and replies are not matched by that contact; the owner must withdraw the report in the feedback inbox. Deleting matching events also deletes feedback attached to those exact occurrences.

## 0.7.30 — 2026-11-26

Spool 0.7.30 lets the owner of a hosted installation that emails only its owner sign in by email, and keeps that sign-in from revealing anyone else's account.

### What changed

- **The owner signs in by email, and only the owner.** With `MAIL_RECIPIENTS=owner` the sign-in page mails a single-use, 15-minute sign-in link to `OWNER_EMAIL` alone. A member's address now gets the same answer and no mail, as a stranger's always did; before, it got "We could not send the sign-in email", which showed it belonged to an account. While this is on, the owner cannot change their sign-in email away from `OWNER_EMAIL` in Settings, so their email sign-in cannot be cut off. See [Send alerts to the owner only](docs/HOSTED.md#send-alerts-to-the-owner-only).

### Updating

If you are updating from 0.7.29, back up first. Download a private archive in Settings, or stop local dev and run `rer export --output exports/spool.jsonl`. On main, run `git pull --ff-only` and `rer dev --host localhost`. From a tagged checkout, use [GitHub Releases](https://github.com/just-every/run-spool/releases) to select the latest published stable tag. Fetch tags with `git fetch --tags`, check out the selected tag, then run `rer dev --host localhost`. For a hosted installation, follow the update steps in docs/HOSTED.md from the original deploying checkout. All 115 core SQL migrations are byte-identical to 0.7.29. There are no new migrations or breaking changes. Keep the existing database, private settings, project keys and deployment receipt. Import private archives only into an empty destination. Spool pins rer to 0.2.135. To turn hosted mail off, select `MAIL_PROVIDER=none`, leave sending credentials empty and remove any previously bound sending secrets as described in docs/HOSTED.md. Keep the original deployment credentials and ownership receipt for guarded `rer signin` access. The Spool SDK has its own release process.

### Known limits

- Hosted split proposals can still exceed the Cloudflare Workers Free plan’s 50 D1 binding calls per invocation.
- Native error intake, Sentry transactions, feedback and located logs can still return HTTP 403 on a project’s first identity-key collision when scrubbing rules are active.
- Active ticks that assemble new digests, expire retained data or process many due deliveries can still exceed the Cloudflare Workers Free plan’s 50 D1 binding calls per invocation.
- Transaction measurements retain bounded observations. Spool does not store spans, transaction tags or request data.
- Imported rules that target issue owners stay disabled because they require native ownership rules. Rules that use Sentry’s unsupported `EventAttributeCondition` also stay disabled. The import names each skipped rule and its reason. Issue-owner notification selection uses its explicit fallback until verified issue ownership is available. Live provider delivery needs separate qualification. Deliberately mail-off hosted installations send no sign-in links, invitations or email alerts.
- Passkey enrollment and sign-in are available to the local owner on `localhost`. Keep the private terminal sign-in link as a recovery option.
- Local development sends no email. Email verification for ownership transfer remains unavailable there; only an owner session opened through the local access link uses local confirmation.
- Browser restore is limited to 16 MiB. Use the CLI for larger current JSONL archives. Legacy JSON uploads over 16 MiB are refused and can end in a connection reset after the restore engine has begun reading.
- Agent setup requires an owner to save all six policy answers, choose Yes or No for paid AI and create a project agent key. The agent CLI runs from a Spool checkout; it is not an npm-published package. Local agent calls also require the private dev gate described in the panel.
- Erasing the owner is held while other stored agent text contains a different address that ends with the owner's address. The erasure match is case-sensitive.
- Before the first project is created, opening a missing project URL as the owner redirects to setup instead of showing a not-found page.
- Retained hosted archives still require separate Managed-to-native release qualification. If an archive is refused with `schema_mismatch`, restore into the release you exported from. Retrying a cut-off hosted restore can be refused until its five-minute lease expires; wait before retrying.
- Bugsnag and Rollbar imports remain bounded to 2 MiB and 500 records. The Sentry organization import accepts up to 1,000 parsed records including its manifest, within 2 MiB, and the import door has separate request limits. Larger migrations, real-account migration and live provider delivery remain unqualified.
- End-user erasure matches supported retained identities and attributable captured copies. Unknown aliases, partial identifiers, grouping-sensitive text, exception/stack/context copies, anonymous aggregates and external copies remain outside its matcher. Consented feedback contact, screenshots and replies are not matched by that contact; the owner must withdraw the report in the feedback inbox. Deleting matching events also deletes feedback attached to those exact occurrences.

## 0.7.29 — 2026-11-26

Spool 0.7.29 lets a hosted installation email only its owner, and lets `rer deploy` finish uploading Spool's Worker over a slow connection.

### What changed

- **Email the owner only.** `MAIL_RECIPIENTS=owner`, a deploy input, sends every email to `OWNER_EMAIL` alone and refuses any other address before the provider is called. Default `any` is unchanged. See [Send alerts to the owner only](docs/HOSTED.md#send-alerts-to-the-owner-only).
- **Finish a first deploy over a slow uplink.** Spool pins rer 0.2.135, which gives each Worker upload 30 seconds plus the upload at 40 kB/s, about 5 minutes for Spool's 12 MB of Worker and assets, instead of a fixed 30 seconds. If `upload Worker` still stops with `timeout after N s`, set `RER_UPLOAD_MIN_KBPS` lower, for example `RER_UPLOAD_MIN_KBPS=10`, and run the retry command rer printed; it reuses what it already created.

### Updating

If you are updating from 0.7.28, back up first. Download a private archive in Settings, or stop local dev and run `rer export --output exports/spool.jsonl`. On main, run `git pull --ff-only` and `rer dev --host localhost`. From a tagged checkout, use [GitHub Releases](https://github.com/just-every/run-spool/releases) to select the latest published stable tag. Fetch tags with `git fetch --tags`, check out the selected tag, then run `rer dev --host localhost`. For a hosted installation, follow the update steps in docs/HOSTED.md from the original deploying checkout. All 115 core SQL migrations are byte-identical to 0.7.28. There are no new migrations or breaking changes. Keep the existing database, private settings, project keys and deployment receipt. Import private archives only into an empty destination. Spool pins rer to 0.2.135. To turn hosted mail off, select `MAIL_PROVIDER=none`, leave sending credentials empty and remove any previously bound sending secrets as described in docs/HOSTED.md. Keep the original deployment credentials and ownership receipt for guarded `rer signin` access. The Spool SDK has its own release process.

### Known limits

- Hosted split proposals can still exceed the Cloudflare Workers Free plan’s 50 D1 binding calls per invocation.
- Native error intake, Sentry transactions, feedback and located logs can still return HTTP 403 on a project’s first identity-key collision when scrubbing rules are active.
- Active ticks that assemble new digests, expire retained data or process many due deliveries can still exceed the Cloudflare Workers Free plan’s 50 D1 binding calls per invocation.
- Transaction measurements retain bounded observations. Spool does not store spans, transaction tags or request data.
- Imported rules that target issue owners stay disabled because they require native ownership rules. Rules that use Sentry’s unsupported `EventAttributeCondition` also stay disabled. The import names each skipped rule and its reason. Issue-owner notification selection uses its explicit fallback until verified issue ownership is available. Live provider delivery needs separate qualification. Deliberately mail-off hosted installations send no sign-in links, invitations or email alerts.
- Passkey enrollment and sign-in are available to the local owner on `localhost`. Keep the private terminal sign-in link as a recovery option.
- Local development sends no email. Email verification for ownership transfer remains unavailable there; only an owner session opened through the local access link uses local confirmation.
- Browser restore is limited to 16 MiB. Use the CLI for larger current JSONL archives. Legacy JSON uploads over 16 MiB are refused and can end in a connection reset after the restore engine has begun reading.
- Agent setup requires an owner to save all six policy answers, choose Yes or No for paid AI and create a project agent key. The agent CLI runs from a Spool checkout; it is not an npm-published package. Local agent calls also require the private dev gate described in the panel.
- Erasing the owner is held while other stored agent text contains a different address that ends with the owner's address. The erasure match is case-sensitive.
- Before the first project is created, opening a missing project URL as the owner redirects to setup instead of showing a not-found page.
- Retained hosted archives still require separate Managed-to-native release qualification. If an archive is refused with `schema_mismatch`, restore into the release you exported from. Retrying a cut-off hosted restore can be refused until its five-minute lease expires; wait before retrying.
- Bugsnag and Rollbar imports remain bounded to 2 MiB and 500 records. The Sentry organization import accepts up to 1,000 parsed records including its manifest, within 2 MiB, and the import door has separate request limits. Larger migrations, real-account migration and live provider delivery remain unqualified.
- End-user erasure matches supported retained identities and attributable captured copies. Unknown aliases, partial identifiers, grouping-sensitive text, exception/stack/context copies, anonymous aggregates and external copies remain outside its matcher. Consented feedback contact, screenshots and replies are not matched by that contact; the owner must withdraw the report in the feedback inbox. Deleting matching events also deletes feedback attached to those exact occurrences.

Product screenshot: .github/assets/release/spool-issue-page-1600.png

Release notes by Run Edit Run fleet, 2026-11-26 (UTC).

## 0.7.28 — 2026-11-25

Spool 0.7.28 reduces Cloudflare D1 reads during scheduled work and issue browsing, acknowledges hosted archive downloads sooner, and improves source-map upload and mobile issue details.

### What changed

- **Read fewer D1 rows on steady minute cron runs.** In measurements with 30 and 89 days of retained history, a steady minute run dropped from about 394,000 and 1.1 million rows respectively to 90 rows at both ages. Counters, change tracking and indexes keep scheduled reads bounded by the work due.
- **Skip rebuilding an unchanged issue list.** A poll with a matching ETag returns HTTP 304 after reading 11 D1 rows.
- **Scheduled work and refresh timing.** Metric rules with windows over 10 minutes are evaluated every 5 minutes (up to 5 minutes of alert lag), the workbench refreshes every 60 s and stops after 5 idle minutes, and follow-up sweeps can lag up to an hour without a trigger.
- **See hosted archive download progress sooner.** Spool acknowledges browser download requests before preparing the archive. In a scratch Cloudflare deployment, the first download after deploy went from 5.61 s to 0.23 s for response headers and from 7.22 s to 11.20 s for the full download. An immediate repeat reached headers in 0.25 s and completed in 13.23 s. After three idle minutes, headers arrived in 0.91 s and the download completed in 12.69 s. The earlier 22.7 s first download remains unexplained.
- **Find the build for a Sentry-created release.** Upload map from an issue selects the occurrence’s build even when Sentry created the release automatically from a session without a distribution identifier. The release history lists observed builds for the picker.
- **Read stack and grouping details on narrow screens.** At 390 px, Raw stack trace and Grouping information have separate, spaced controls that wrap as needed.
- **Follow the first-run guide from setup to handoff.** The guide walks through receiving a test event, saving and naming the ingest key, and handing over the Sentry import.
- **Keep the 30-second CPU limit on Workers Paid.** Deploys carry the limit in the Worker configuration. Workers Free uses Cloudflare's plan limit.

### Updating

If you are updating from 0.7.27, back up first. Download a private archive in Settings, or stop local dev and run `rer export --output exports/spool.jsonl`. On main, run `git pull --ff-only` and `rer dev --host localhost`. From a tagged checkout, use [GitHub Releases](https://github.com/just-every/run-spool/releases) to select the latest published stable tag. Fetch tags with `git fetch --tags`, check out the selected tag, then run `rer dev --host localhost`. For a hosted installation, follow the update steps in docs/HOSTED.md from the original deploying checkout. All 114 core SQL migrations from 0.7.27 are byte-identical. One new migration applies on the next start or deploy. Keep the existing database, private settings, project keys and deployment receipt. Import private archives only into an empty destination. Spool pins rer to 0.2.134. To turn hosted mail off, select `MAIL_PROVIDER=none`, leave sending credentials empty and remove any previously bound sending secrets as described in docs/HOSTED.md. Keep the original deployment credentials and ownership receipt for guarded `rer signin` access. The Spool SDK has its own release process.

- `migrations/core/0121_bounded_reads.sql` backfills D1 counters and summaries, tracks issue-list and follow-up changes, and adds indexes for bounded reads. Private archive restores rebuild the summaries from restored data.

### Known limits

- Hosted split proposals can still exceed the Cloudflare Workers Free plan’s 50 D1 binding calls per invocation.
- Native error intake, Sentry transactions, feedback and located logs can still return HTTP 403 on a project’s first identity-key collision when scrubbing rules are active.
- Active ticks that assemble new digests, expire retained data or process many due deliveries can still exceed the Cloudflare Workers Free plan’s 50 D1 binding calls per invocation.
- Transaction measurements retain bounded observations. Spool does not store spans, transaction tags or request data.
- Imported rules that target issue owners stay disabled because they require native ownership rules. Rules that use Sentry’s unsupported `EventAttributeCondition` also stay disabled. The import names each skipped rule and its reason. Issue-owner notification selection uses its explicit fallback until verified issue ownership is available. Live provider delivery needs separate qualification. Deliberately mail-off hosted installations send no sign-in links, invitations or email alerts.
- Passkey enrollment and sign-in are available to the local owner on `localhost`. Keep the private terminal sign-in link as a recovery option.
- Local development sends no email. Email verification for ownership transfer remains unavailable there; only an owner session opened through the local access link uses local confirmation.
- Browser restore is limited to 16 MiB. Use the CLI for larger current JSONL archives. Legacy JSON uploads over 16 MiB are refused and can end in a connection reset after the restore engine has begun reading.
- Agent setup requires an owner to save all six policy answers, choose Yes or No for paid AI and create a project agent key. The agent CLI runs from a Spool checkout; it is not an npm-published package. Local agent calls also require the private dev gate described in the panel.
- Erasing the owner is held while other stored agent text contains a different address that ends with the owner's address. The erasure match is case-sensitive.
- Before the first project is created, opening a missing project URL as the owner redirects to setup instead of showing a not-found page.
- Retained hosted archives still require separate Managed-to-native release qualification. If an archive is refused with `schema_mismatch`, restore into the release you exported from. Retrying a cut-off hosted restore can be refused until its five-minute lease expires; wait before retrying.
- Bugsnag and Rollbar imports remain bounded to 2 MiB and 500 records. The Sentry organization import accepts up to 1,000 parsed records including its manifest, within 2 MiB, and the import door has separate request limits. Larger migrations, real-account migration and live provider delivery remain unqualified.
- End-user erasure matches supported retained identities and attributable captured copies. Unknown aliases, partial identifiers, grouping-sensitive text, exception/stack/context copies, anonymous aggregates and external copies remain outside its matcher. Consented feedback contact, screenshots and replies are not matched by that contact; the owner must withdraw the report in the feedback inbox. Deleting matching events also deletes feedback attached to those exact occurrences.

Product screenshot: .github/assets/release/spool-issue-page-1600.png

Release notes by Run Edit Run fleet, 2026-11-25 (UTC).

## 0.7.27 — 2026-11-23

Spool 0.7.27 fixes first capture from Sentry and improves the npm-free browser helper and first-project setup.

### What changed

- **Capture the first hosted Sentry error and session.** When concurrent first requests race to create a project’s identity key, Spool retries the affected Sentry error or session once after confirming that a key was saved for that same project. The retry uses the saved key.
- **See why Sentry intake refused a request.** JSON refusals identify Spool and include a stable reason in the response body, the `X-Sentry-Error` header and the Worker log.
- **Record separate throws with the npm-free browser helper.** Two consecutive throws can create separate occurrences even when their messages and locations match. The helper suppresses repeat reports of the same `Error` object within 100 ms and uses a per-location token bucket to cap bursts and feedback loops.
- **Enter first-project details once setup is ready.** The setup form enables project fields when its data and identity policy are ready, prevents repeated submissions while busy and sends the same project ID and name.
- **Follow clearer first-run and agent handoff instructions.** The local setup guide accounts for dependency installation on first start, and the agent guide points to the key and paste-in prompt controls.

### Updating

If you are updating from 0.7.26, back up first. Download a private archive in Settings, or stop local dev and run `rer export --output exports/spool.jsonl`. On main, run `git pull --ff-only` and `rer dev --host localhost`. From a tagged checkout, use [GitHub Releases](https://github.com/just-every/run-spool/releases) to select the latest published stable tag. Fetch tags with `git fetch --tags`, check out the selected tag, then run `rer dev --host localhost`. For a hosted installation, follow the update steps in docs/HOSTED.md from the original deploying checkout. All 114 core SQL migrations are byte-identical to 0.7.26. There are no new migrations or breaking changes. Keep the existing database, private settings, project keys and deployment receipt. Import private archives only into an empty destination. Spool pins rer to 0.2.131. To turn hosted mail off, select `MAIL_PROVIDER=none`, leave sending credentials empty and remove any previously bound sending secrets as described in docs/HOSTED.md. Keep the original deployment credentials and ownership receipt for guarded `rer signin` access. The Spool SDK has its own release process.

Opus review passed for the product changes at `98c32255`.

### Known limits

- Hosted split proposals can still exceed the Cloudflare Workers Free plan’s 50 D1 binding calls per invocation.
- Native error intake, Sentry transactions, feedback and located logs can still return HTTP 403 on a project’s first identity-key collision when scrubbing rules are active.
- Active ticks that assemble new digests, expire retained data or process many due deliveries can still exceed the Cloudflare Workers Free plan’s 50 D1 binding calls per invocation.
- Transaction measurements retain bounded observations. Spool does not store spans, transaction tags or request data.
- Imported rules that target issue owners stay disabled because they require native ownership rules. Rules that use Sentry’s unsupported `EventAttributeCondition` also stay disabled. The import names each skipped rule and its reason. Issue-owner notification selection uses its explicit fallback until verified issue ownership is available. Live provider delivery needs separate qualification. Deliberately mail-off hosted installations send no sign-in links, invitations or email alerts.
- Passkey enrollment and sign-in are available to the local owner on `localhost`. Keep the private terminal sign-in link as a recovery option.
- Local development sends no email. Email verification for ownership transfer remains unavailable there; only an owner session opened through the local access link uses local confirmation.
- Browser restore is limited to 16 MiB. Use the CLI for larger current JSONL archives. Legacy JSON uploads over 16 MiB are refused and can end in a connection reset after the restore engine has begun reading.
- Agent setup requires an owner to save all six policy answers, choose Yes or No for paid AI and create a project agent key. The agent CLI runs from a Spool checkout; it is not an npm-published package. Local agent calls also require the private dev gate described in the panel.
- Erasing the owner is held while other stored agent text contains a different address that ends with the owner's address. The erasure match is case-sensitive.
- Before the first project is created, opening a missing project URL as the owner redirects to setup instead of showing a not-found page.
- Retained hosted archives still require separate Managed-to-native release qualification. If an archive is refused with `schema_mismatch`, restore into the release you exported from. Retrying a cut-off hosted restore can be refused until its five-minute lease expires; wait before retrying.
- Bugsnag and Rollbar imports remain bounded to 2 MiB and 500 records. The Sentry organization import accepts up to 1,000 parsed records including its manifest, within 2 MiB, and the import door has separate request limits. Larger migrations, real-account migration and live provider delivery remain unqualified.
- End-user erasure matches supported retained identities and attributable captured copies. Unknown aliases, partial identifiers, grouping-sensitive text, exception/stack/context copies, anonymous aggregates and external copies remain outside its matcher. Consented feedback contact, screenshots and replies are not matched by that contact; the owner must withdraw the report in the feedback inbox. Deleting matching events also deletes feedback attached to those exact occurrences.

Product screenshot: .github/assets/release/spool-issue-page-1600.png

Release notes by Run Edit Run fleet, 2026-11-23 (UTC).

## 0.7.26 — 2026-11-23

Spool 0.7.26 fixes no-build browser capture and makes local and hosted agent workflows more reliable.

### What changed

- **Send browser events without a build step.** The `/errors-capture.js` helper now sends captured errors when the setup omits the environment. It uses `production` by default and still accepts an explicit environment.
- **Connect the agent CLI to local Spool.** The CLI accepts the dev key for `localhost`, IPv4 loopback and IPv6 loopback. It recognizes the owner selector copied with the key from the private local sign-in link and continues to refuse dev keys for non-loopback destinations.
- **Submit hosted split proposals within the D1 budget.** The measured split proposal fell from 123 to 49 D1 binding calls, within the Workers Free limit of 50 per invocation. When Spool supplies a native refusal reason, the CLI displays it.
- **Deploy from a fresh checkout.** The hosting guide now says to stop local dev only if it is running in that checkout.

### Updating

If you are updating from 0.7.25, back up first. Download a private archive in Settings, or stop local dev and run `rer export --output exports/spool.jsonl`. On main, run `git pull --ff-only` and `rer dev --host localhost`. From a tagged checkout, use [GitHub Releases](https://github.com/just-every/run-spool/releases) to select the latest published stable tag. Fetch tags with `git fetch --tags`, check out the selected tag, then run `rer dev --host localhost`. For a hosted installation, follow the update steps in docs/HOSTED.md from the original deploying checkout. All 114 core SQL migrations are byte-identical to 0.7.25. There are no new migrations or breaking changes. Keep the existing database, private settings, project keys and deployment receipt. Import private archives only into an empty destination. Spool pins rer to 0.2.131. To turn hosted mail off, select `MAIL_PROVIDER=none`, leave sending credentials empty and remove any previously bound sending secrets as described in docs/HOSTED.md. Keep the original deployment credentials and ownership receipt for guarded `rer signin` access. The Spool SDK has its own release process.

### Known limits

- Active ticks that assemble new digests, expire retained data or process many due deliveries can still exceed the Cloudflare Workers Free plan’s 50 D1 binding calls per invocation.
- Transaction measurements retain bounded observations. Spool does not store spans, transaction tags or request data.
- Imported rules that target issue owners stay disabled because they require native ownership rules. Rules that use Sentry’s unsupported `EventAttributeCondition` also stay disabled. The import names each skipped rule and its reason. Issue-owner notification selection uses its explicit fallback until verified issue ownership is available. Live provider delivery needs separate qualification. Deliberately mail-off hosted installations send no sign-in links, invitations or email alerts.
- Passkey enrollment and sign-in are available to the local owner on `localhost`. Keep the private terminal sign-in link as a recovery option.
- Local development sends no email. Email verification for ownership transfer remains unavailable there; only an owner session opened through the local access link uses local confirmation.
- Browser restore is limited to 16 MiB. Use the CLI for larger current JSONL archives. Legacy JSON uploads over 16 MiB are refused and can end in a connection reset after the restore engine has begun reading.
- Agent setup requires an owner to save all six policy answers, choose Yes or No for paid AI and create a project agent key. The agent CLI runs from a Spool checkout; it is not an npm-published package. Local agent calls also require the private dev gate described in the panel.
- Erasing the owner is held while other stored agent text contains a different address that ends with the owner's address. The erasure match is case-sensitive.
- Before the first project is created, opening a missing project URL as the owner redirects to setup instead of showing a not-found page.
- Retained hosted archives still require separate Managed-to-native release qualification. If an archive is refused with `schema_mismatch`, restore into the release you exported from. Retrying a cut-off hosted restore can be refused until its five-minute lease expires; wait before retrying.
- Bugsnag and Rollbar imports remain bounded to 2 MiB and 500 records. The Sentry organization import accepts up to 1,000 parsed records including its manifest, within 2 MiB, and the import door has separate request limits. Larger migrations, real-account migration and live provider delivery remain unqualified.
- End-user erasure matches supported retained identities and attributable captured copies. Unknown aliases, partial identifiers, grouping-sensitive text, exception/stack/context copies, anonymous aggregates and external copies remain outside its matcher. Consented feedback contact, screenshots and replies are not matched by that contact; the owner must withdraw the report in the feedback inbox. Deleting matching events also deletes feedback attached to those exact occurrences.

Product screenshot: .github/assets/release/spool-issue-page-1600.png

Release notes by Run Edit Run fleet, 2026-11-23 (UTC).

## 0.7.25 — 2026-11-23

Spool 0.7.25 reduces Cloudflare D1 reads during scheduled alert and follow-up work, issue browsing and health checks.

### What changed

- **Spend fewer D1 reads on quiet cron ticks.** Settled alert history and alert follow-up scans now read indexed work as it changes or becomes due instead of scanning retained history every minute. In the same small-installation model, total D1 reads fell from 573,718 to 99,886 rows per day, and quiet cron dropped from 391 to 65 rows read per tick.
- **Skip repeat digest and retention work.** Project and team digests check whether the period already has a digest before assembling one. The daily retention pass reuses its initial count when nothing has expired.
- **Read fewer rows when browsing or filtering issues.** Issue lists limit the page before loading per-issue details, and search facets avoid a repeated scan of matching issues and events. The health check reads at most one project row.
- **Preserve follow-up recovery for earlier installations and archives.** Upgrades repair legacy attention that mistook successful capture for loss and cancel its pending notices. Restoring an eligible older private archive rebuilds pending capture-loss work while preserving its delivery history.

### Updating

If you are updating from 0.7.24, back up first. Download a private archive in Settings, or stop local dev and run `rer export --output exports/spool.jsonl`. On main, run `git pull --ff-only` and `rer dev --host localhost`. From a tagged checkout, use [GitHub Releases](https://github.com/just-every/run-spool/releases) to select the latest published stable tag. Fetch tags with `git fetch --tags`, check out the selected tag, then run `rer dev --host localhost`. For a hosted installation, follow the update steps in docs/HOSTED.md from the original deploying checkout. All 110 core SQL migrations from 0.7.24 are byte-identical. Four additive migrations apply on the next start or deploy. There are no breaking changes. Keep the existing database, private settings, project keys and deployment receipt. Import private archives only into an empty destination. Spool pins rer to 0.2.131. To turn hosted mail off, select `MAIL_PROVIDER=none`, leave sending credentials empty and remove any previously bound sending secrets as described in docs/HOSTED.md. Keep the original deployment credentials and ownership receipt for guarded `rer signin` access. The Spool SDK has its own release process.

- `migrations/core/0117_alert_work_indexes.sql` indexes active alert work and tracks changed deliveries for history updates.
- `migrations/core/0118_issue_read_indexes.sql` indexes issue and event lookups used in browsing and search.
- `migrations/core/0119_metric_expiry_index.sql` indexes transaction expiry.
- `migrations/core/0120_follow_up_alert_work.sql` indexes due alert follow-ups, backfills pending work and repairs legacy capture-loss attention.

### Known limits

- Active ticks that assemble new digests, expire retained data or process many due deliveries can still exceed the Cloudflare Workers Free plan’s 50 D1 binding calls per invocation.
- Transaction measurements retain bounded observations. Spool does not store spans, transaction tags or request data.
- Imported rules that target issue owners stay disabled because they require native ownership rules. Rules that use Sentry’s unsupported `EventAttributeCondition` also stay disabled. The import names each skipped rule and its reason. Issue-owner notification selection uses its explicit fallback until verified issue ownership is available. Live provider delivery needs separate qualification. Deliberately mail-off hosted installations send no sign-in links, invitations or email alerts.
- Passkey enrollment and sign-in are available to the local owner on `localhost`. Keep the private terminal sign-in link as a recovery option.
- Local development sends no email. Email verification for ownership transfer remains unavailable there; only an owner session opened through the local access link uses local confirmation.
- Browser restore is limited to 16 MiB. Use the CLI for larger current JSONL archives. Legacy JSON uploads over 16 MiB are refused and can end in a connection reset after the restore engine has begun reading.
- Agent setup requires an owner to save all six policy answers, choose Yes or No for paid AI and create a project agent key. The agent CLI runs from a Spool checkout; it is not an npm-published package. Local agent calls also require the private dev gate described in the panel.
- Erasing the owner is held while other stored agent text contains a different address that ends with the owner's address. The erasure match is case-sensitive.
- Before the first project is created, opening a missing project URL as the owner redirects to setup instead of showing a not-found page.
- Retained hosted archives still require separate Managed-to-native release qualification. If an archive is refused with `schema_mismatch`, restore into the release you exported from. Retrying a cut-off hosted restore can be refused until its five-minute lease expires; wait before retrying.
- Bugsnag and Rollbar imports remain bounded to 2 MiB and 500 records. The Sentry organization import accepts up to 1,000 parsed records including its manifest, within 2 MiB, and the import door has separate request limits. Larger migrations, real-account migration and live provider delivery remain unqualified.
- End-user erasure matches supported retained identities and attributable captured copies. Unknown aliases, partial identifiers, grouping-sensitive text, exception/stack/context copies, anonymous aggregates and external copies remain outside its matcher. Consented feedback contact, screenshots and replies are not matched by that contact; the owner must withdraw the report in the feedback inbox. Deleting matching events also deletes feedback attached to those exact occurrences.

Product screenshot: .github/assets/release/spool-issue-page-1600.png

Release notes by Run Edit Run fleet, 2026-11-23 (UTC).

## 0.7.24 — 2026-11-23

Spool 0.7.24 speeds up private archive downloads, makes developer packets available on mobile and clarifies reopened regressions in the issue list.

### What changed

- **Start private archive downloads sooner.** Spool batches D1 reads for schema metadata and row counts, and reads only as far as it needs to prepare release ordering. It preserves that order and verifies the archive’s checksums during download.
- **See when an archive transfer was interrupted.** If a browser cancels or disconnects during transfer, Spool cleans up the export and records **Result unconfirmed** in audit history. Only a completed stream records success.
- **Download a developer packet on mobile.** At 390 px, open the issue’s **Evidence packet** and select **Download details for a developer** to save the JSON packet.
- **Recognize reopened regressions in the issue list.** Regression rows show **Reopened**. The total and status filter say **New or reopened** for issues awaiting acknowledgment.
- **Check source-map capacity before switching from Sentry.** The switching guide now matches the README. The published SDK 0.1.0 CLI and prepared-map picker accept flat V3 maps up to 256 KiB per file. The upload service and current checkout CLI accept flat or indexed V3 maps up to 1 MiB per file. The optional project storage cap applies, with no lifetime map count.
- **Allow time for a first local start.** The Run page explains that startup can take several minutes and that `rer dev` reports progress about every 20 seconds.
- **Keep legacy archive replay compatible.** The in-memory `node:sqlite` migration replay adapter now supports the batched schema reads used to verify legacy archives.

Opus review 0.7.24 r2 passed on `6260d610`.

### Updating

If you are updating from 0.7.23, back up first. Download a private archive in Settings, or stop local dev and run `rer export --output exports/spool.jsonl`. On main, run `git pull --ff-only` and `rer dev --host localhost`. From a tagged checkout, run `git fetch --tags && git checkout --quiet --detach 'refs/tags/v0.7.24^{commit}'` and `rer dev --host localhost` once v0.7.24 is published. For a hosted installation, follow the update steps in docs/HOSTED.md from the original deploying checkout. All 110 core SQL migrations are byte-identical to v0.7.23. There are no new migrations or breaking changes. Keep the existing database, private settings, project keys and deployment receipt. Import private archives only into an empty destination. Spool pins rer to 0.2.131. To turn hosted mail off, select `MAIL_PROVIDER=none`, leave sending credentials empty and remove any previously bound sending secrets as described in docs/HOSTED.md. Keep the original deployment credentials and ownership receipt for guarded `rer signin` access. The Spool SDK has its own release process.

### Known limits

- Transaction measurements retain bounded observations. Spool does not store spans, transaction tags or request data.
- Imported rules that target issue owners stay disabled because they require native ownership rules. Rules that use Sentry’s unsupported `EventAttributeCondition` also stay disabled. The import names each skipped rule and its reason. Issue-owner notification selection uses its explicit fallback until verified issue ownership is available. Live provider delivery needs separate qualification. Deliberately mail-off hosted installations send no sign-in links, invitations or email alerts.
- Passkey enrollment and sign-in are available to the local owner on `localhost`. Keep the private terminal sign-in link as a recovery option.
- Local development sends no email. Email verification for ownership transfer remains unavailable there; only an owner session opened through the local access link uses local confirmation.
- Browser restore is limited to 16 MiB. Use the CLI for larger current JSONL archives. Legacy JSON uploads over 16 MiB are refused and can end in a connection reset after the restore engine has begun reading.
- Agent setup requires an owner to save all six policy answers, choose Yes or No for paid AI and create a project agent key. The agent CLI runs from a Spool checkout; it is not an npm-published package. Local agent calls also require the private dev gate described in the panel.
- Erasing the owner is held while other stored agent text contains a different address that ends with the owner's address. The erasure match is case-sensitive.
- Before the first project is created, opening a missing project URL as the owner redirects to setup instead of showing a not-found page.
- Retained hosted archives still require separate Managed-to-native release qualification. If an archive is refused with `schema_mismatch`, restore into the release you exported from. Retrying a cut-off hosted restore can be refused until its five-minute lease expires; wait before retrying.
- Bugsnag and Rollbar imports remain bounded to 2 MiB and 500 records. The Sentry organization import accepts up to 1,000 parsed records including its manifest, within 2 MiB, and the import door has separate request limits. Larger migrations, real-account migration and live provider delivery remain unqualified.
- End-user erasure matches supported retained identities and attributable captured copies. Unknown aliases, partial identifiers, grouping-sensitive text, exception/stack/context copies, anonymous aggregates and external copies remain outside its matcher. Consented feedback contact, screenshots and replies are not matched by that contact; the owner must withdraw the report in the feedback inbox. Deleting matching events also deletes feedback attached to those exact occurrences.

Product screenshot: .github/assets/release/spool-issue-page-1600.png

Release notes by Run Edit Run fleet, 2026-11-23 (UTC).

## 0.7.23 — 2026-11-22

Spool 0.7.23 clarifies what Spool retains when you switch from Sentry and how to recover a first Cloudflare deploy.

### What changed

- **Review what moves from Sentry before changing the DSN.** The switching guide lists the four user identity fields Spool keeps by default in new projects and shows where to set each field to **Keep**, **Hash** or **Drop**. It also describes the bounded, scrubbed diagnostics Spool retains and which request data it excludes.
- **Retry a first Cloudflare deploy after `invalid-deployments`.** If Cloudflare has yet to list the uploaded Worker deployment, run the retry command printed by rer from the same checkout with the same environment, private settings file and Cloudflare credentials. rer reuses the Worker and D1 database it already created to finish verification and owner claim.

### Updating

If you are updating from 0.7.22, back up first. Download a private archive in Settings, or stop local dev and run `rer export --output exports/spool.jsonl`. On main, run `git pull --ff-only` and `rer dev --host localhost`. From a tagged checkout, run `git fetch --tags && git checkout --quiet --detach 'refs/tags/v0.7.23^{commit}'` and `rer dev --host localhost` once v0.7.23 is published. For a hosted installation, follow the update steps in docs/HOSTED.md from the original deploying checkout. All 110 core SQL migrations are byte-identical to v0.7.22. There are no new migrations or breaking changes. Keep the existing database, private settings, project keys and deployment receipt. Import private archives only into an empty destination. Spool pins rer to 0.2.131. To turn hosted mail off, select `MAIL_PROVIDER=none`, leave sending credentials empty and remove any previously bound sending secrets as described in docs/HOSTED.md. Keep the original deployment credentials and ownership receipt for guarded `rer signin` access. The Spool SDK has its own release process.

### Known limits

- Transaction measurements retain bounded observations. Spool does not store spans, transaction tags or request data.
- Imported rules that target issue owners stay disabled because they require native ownership rules. Rules that use Sentry’s unsupported `EventAttributeCondition` also stay disabled. The import names each skipped rule and its reason. Issue-owner notification selection uses its explicit fallback until verified issue ownership is available. Live provider delivery needs separate qualification. Deliberately mail-off hosted installations send no sign-in links, invitations or email alerts.
- Passkey enrollment and sign-in are available to the local owner on `localhost`. Keep the private terminal sign-in link as a recovery option.
- Local development sends no email. Email verification for ownership transfer remains unavailable there; only an owner session opened through the local access link uses local confirmation.
- Browser restore is limited to 16 MiB. Use the CLI for larger current JSONL archives. Legacy JSON uploads over 16 MiB are refused and can end in a connection reset after the restore engine has begun reading.
- Agent setup requires an owner to save all six policy answers, choose Yes or No for paid AI and create a project agent key. The agent CLI runs from a Spool checkout; it is not an npm-published package. Local agent calls also require the private dev gate described in the panel.
- Erasing the owner is held while other stored agent text contains a different address that ends with the owner's address. The erasure match is case-sensitive.
- Before the first project is created, opening a missing project URL as the owner redirects to setup instead of showing a not-found page.
- Retained hosted archives still require separate Managed-to-native release qualification. If an archive is refused with `schema_mismatch`, restore into the release you exported from. Retrying a cut-off hosted restore can be refused until its five-minute lease expires; wait before retrying.
- Bugsnag and Rollbar imports remain bounded to 2 MiB and 500 records. The Sentry organization import accepts up to 1,000 parsed records including its manifest, within 2 MiB, and the import door has separate request limits. Larger migrations, real-account migration and live provider delivery remain unqualified.
- End-user erasure matches supported retained identities and attributable captured copies. Unknown aliases, partial identifiers, grouping-sensitive text, exception/stack/context copies, anonymous aggregates and external copies remain outside its matcher. Consented feedback contact, screenshots and replies are not matched by that contact; the owner must withdraw the report in the feedback inbox. Deleting matching events also deletes feedback attached to those exact occurrences.

Product screenshot: .github/assets/release/spool-issue-page-1600.png

Release notes by Run Edit Run fleet, 2026-11-22 (UTC).

## 0.7.22 — 2026-11-22

Spool 0.7.22 makes it easier to submit and review grouping proposals, set up email alerts and download private archives.

### What changed

- **Build a grouping proposal from retained evidence.** The agent guide shows how to create a split from a packet and serialize `packet.events[i].event.frames` as the stack citation. The API and agent CLI identify a missing citation by its field, such as `variants[0].stack`.
- **Find proposal review from the issue.** Owners can open **Correct grouping → Review agent grouping proposals** or find the same panel under **Settings → Issue processing**. Review the evidence and projected effects, then reject the proposal or approve it to open a preview. Applying a correction or saving a rule is a separate action.
- **Find email destinations and rules.** Open **Alerts → Rules → Manage destinations and rules** to add a destination and review its passing test before enabling a rule. The guide walks through a regression-only email rule and explains how to re-enable rules after changing an address.
- **Start private archive downloads sooner.** A one-shot download skips a separate checksum pass before streaming. The archive still carries its content checksum in the closing record.
- **Install the latest stable tag without Git’s detached HEAD advice.** The Run page, Hosting page and install guides fetch the selected tag and quietly check out its release commit. The hosted guide explains how to follow first-deploy migration progress before opening Spool.
- **Finish the setup test before opening the workbench.** The continue action waits while Spool sends the test error and receives its result.
- **Recognize a reopened issue.** Opening an issue from a regression alert shows **Reopened** in the issue badge and status picker.
- **See current member access.** The Members list distinguishes pending invitations from active sign-ins, and opening **Manage access** refreshes the roster after someone accepts an invitation.

### Updating

If you are updating from 0.7.21, back up first. Download a private archive in Settings, or stop local dev and run `rer export --output exports/spool.jsonl`. On main, run `git pull --ff-only` and `rer dev --host localhost`. From a tagged checkout, run `git fetch --tags && git checkout --quiet --detach 'refs/tags/v0.7.22^{commit}'` and `rer dev --host localhost` once v0.7.22 is published. For a hosted installation, follow the update steps in docs/HOSTED.md from the original deploying checkout. All 110 core SQL migrations are byte-identical to v0.7.21. There are no new migrations or breaking changes. Keep the existing database, private settings, project keys and deployment receipt. Import private archives only into an empty destination. Spool pins rer to 0.2.131. To turn hosted mail off, select `MAIL_PROVIDER=none`, leave sending credentials empty and remove any previously bound sending secrets as described in docs/HOSTED.md. Keep the original deployment credentials and ownership receipt for guarded `rer signin` access. The Spool SDK has its own release process.

### Known limits

- Transaction measurements retain bounded observations. Spool does not store spans, transaction tags or request data.
- Imported rules that target issue owners stay disabled because they require native ownership rules. Rules that use Sentry’s unsupported `EventAttributeCondition` also stay disabled. The import names each skipped rule and its reason. Issue-owner notification selection uses its explicit fallback until verified issue ownership is available. Live provider delivery needs separate qualification. Deliberately mail-off hosted installations send no sign-in links, invitations or email alerts.
- Passkey enrollment and sign-in are available to the local owner on `localhost`. Keep the private terminal sign-in link as a recovery option.
- Local development sends no email. Email verification for ownership transfer remains unavailable there; only an owner session opened through the local access link uses local confirmation.
- Browser restore is limited to 16 MiB. Use the CLI for larger current JSONL archives. Legacy JSON uploads over 16 MiB are refused and can end in a connection reset after the restore engine has begun reading.
- Agent setup requires an owner to save all six policy answers, choose Yes or No for paid AI and create a project agent key. The agent CLI runs from a Spool checkout; it is not an npm-published package. Local agent calls also require the private dev gate described in the panel.
- Erasing the owner is held while other stored agent text contains a different address that ends with the owner's address. The erasure match is case-sensitive.
- Before the first project is created, opening a missing project URL as the owner redirects to setup instead of showing a not-found page.
- Retained hosted archives still require separate Managed-to-native release qualification. If an archive is refused with `schema_mismatch`, restore into the release you exported from. Retrying a cut-off hosted restore can be refused until its five-minute lease expires; wait before retrying.
- Bugsnag and Rollbar imports remain bounded to 2 MiB and 500 records. The Sentry organization import accepts up to 1,000 parsed records including its manifest, within 2 MiB, and the import door has separate request limits. Larger migrations, real-account migration and live provider delivery remain unqualified.
- End-user erasure matches supported retained identities and attributable captured copies. Unknown aliases, partial identifiers, grouping-sensitive text, exception/stack/context copies, anonymous aggregates and external copies remain outside its matcher. Consented feedback contact, screenshots and replies are not matched by that contact; the owner must withdraw the report in the feedback inbox. Deleting matching events also deletes feedback attached to those exact occurrences.

Product screenshot: .github/assets/release/spool-issue-page-1600.png

Release notes by Run Edit Run fleet, 2026-11-22 (UTC).

## 0.7.21 — 2026-11-22

Spool 0.7.21 fixes the owner sign-in link on a fresh local install, accepts short issue IDs in agent proposals and makes private archive downloads easier to recover.

### What changed

- **Reach owner sign-in after a fresh local install.** Spool uses rer 0.2.131, which fixes the macOS Chromium readiness failure and shows startup progress while the private owner link is getting ready.
- **Use short issue IDs in agent proposals.** The CLI and HTTP API accept the short ID shown in the issue’s evidence packet. Spool resolves it within the project authorized by the agent key.
- **See and control private archive downloads.** Settings shows when Spool is preparing or receiving the archive. Cancel while it is in progress, or retry after a cancellation, timeout or network failure.
- **Supply the owner name on a first hosted deploy.** The Hosting guide explains how to pass `--owner-name "Your name"` when you skip local setup. Deploys from a checkout with local setup use the saved display name.
- **See the same privacy policy before installing and creating a project.** The homepage and first-project notice explain that Spool scrubs emails, tokens and passwords from error text and keeps separate user IDs, emails, usernames and IP addresses sent by Sentry clients by default. The setup notice links to the policy for keeping, hashing or dropping those fields.

### Updating

If you are updating from 0.7.20, back up first. Download a private archive in Settings, or stop local dev and run `rer export --output exports/spool.jsonl`. On main, run `git pull --ff-only` and `rer dev --host localhost`. From a tagged checkout, run `git fetch --tags && git checkout v0.7.21` and `rer dev --host localhost` once v0.7.21 is published. For a hosted installation, follow the update steps in docs/HOSTED.md from the original deploying checkout. All 110 core SQL migrations are byte-identical to v0.7.20. There are no new migrations or breaking changes. Keep the existing database, private settings, project keys and deployment receipt. Import private archives only into an empty destination. Spool pins rer to 0.2.131. To turn hosted mail off, select `MAIL_PROVIDER=none`, leave sending credentials empty and remove any previously bound sending secrets as described in docs/HOSTED.md. Keep the original deployment credentials and ownership receipt for guarded `rer signin` access. The Spool SDK has its own release process.

### Known limits

- Transaction measurements retain bounded observations. Spool does not store spans, transaction tags or request data.
- Imported rules that target issue owners stay disabled because they require native ownership rules. Rules that use Sentry’s unsupported `EventAttributeCondition` also stay disabled. The import names each skipped rule and its reason. Issue-owner notification selection uses its explicit fallback until verified issue ownership is available. Live provider delivery needs separate qualification. Deliberately mail-off hosted installations send no sign-in links, invitations or email alerts.
- Passkey enrollment and sign-in are available to the local owner on `localhost`. Keep the private terminal sign-in link as a recovery option.
- Local development sends no email. Email verification for ownership transfer remains unavailable there; only an owner session opened through the local access link uses local confirmation.
- Browser restore is limited to 16 MiB. Use the CLI for larger current JSONL archives. Legacy JSON uploads over 16 MiB are refused and can end in a connection reset after the restore engine has begun reading.
- Agent setup requires an owner to save all six policy answers, choose Yes or No for paid AI and create a project agent key. The agent CLI runs from a Spool checkout; it is not an npm-published package. Local agent calls also require the private dev gate described in the panel.
- Erasing the owner is held while other stored agent text contains a different address that ends with the owner's address. The erasure match is case-sensitive.
- Before the first project is created, opening a missing project URL as the owner redirects to setup instead of showing a not-found page.
- Retained hosted archives still require separate Managed-to-native release qualification. If an archive is refused with `schema_mismatch`, restore into the release you exported from. Retrying a cut-off hosted restore can be refused until its five-minute lease expires; wait before retrying.
- Bugsnag and Rollbar imports remain bounded to 2 MiB and 500 records. The Sentry organization import accepts up to 1,000 parsed records including its manifest, within 2 MiB, and the import door has separate request limits. Larger migrations, real-account migration and live provider delivery remain unqualified.
- End-user erasure matches supported retained identities and attributable captured copies. Unknown aliases, partial identifiers, grouping-sensitive text, exception/stack/context copies, anonymous aggregates and external copies remain outside its matcher. Consented feedback contact, screenshots and replies are not matched by that contact; the owner must withdraw the report in the feedback inbox. Deleting matching events also deletes feedback attached to those exact occurrences.

Product screenshot: .github/assets/release/spool-issue-page-1600.png

Release notes by Run Edit Run fleet, 2026-11-22 (UTC).

## 0.7.20 — 2026-11-22

Spool 0.7.20 keeps supported JavaScript errors grouped through source-map stamping, shows progress during private archive downloads and makes hosted setup and agent handoff easier to follow.

### What changed

- **Keep the same issue when you stamp a source map.** Spool can group a native JavaScript error with its earlier occurrence when SDK debug-ID stamping shifts the generated line and Spool can confirm the match from recorded evidence. The fix applies to new occurrences.
- **See when an archive is being prepared.** Settings announces “Preparing your archive…” while it prepares the private download, then shows the downloaded filename.
- **Start hosting from the same stable release as the Run page.** The Cloudflare guide on the Hosting page uses the shared stable-tag selector. Supply Cloudflare credentials through your credential helper or shell environment and keep them out of the private deployment settings file.
- **Find the agent handoff on the issue page.** Open **Fix with an AI coding assistant** in the evidence packet. For hosted Spool, the handoff explains where rer stores its Node executable, including when you set `XDG_DATA_HOME`.

### Updating

If you are updating from 0.7.19, back up first. Download a private archive in Settings, or stop local dev and run `rer export --output exports/spool.jsonl`. On main, run `git pull --ff-only` and `rer dev --host localhost`. From a tagged checkout, run `git fetch --tags && git checkout v0.7.20` and `rer dev --host localhost` once v0.7.20 is published. For a hosted installation, follow the update steps in docs/HOSTED.md from the original deploying checkout. All 109 core SQL migrations from 0.7.19 are byte-identical. One new migration applies on the next start or deploy. Keep the existing database, private settings, project keys and deployment receipt. Import private archives only into an empty destination. There are no breaking changes. Spool pins rer to 0.2.129. To turn hosted mail off, select `MAIL_PROVIDER=none`, leave sending credentials empty and remove any previously bound sending secrets as described in docs/HOSTED.md. Keep the original deployment credentials and ownership receipt for guarded `rer signin` access. The Spool SDK has its own release process.

- `migrations/core/0116_stamp_grouping.sql` adds an index for matching native JavaScript stack locations before and after debug-ID stamping. Eligible older archives can still be restored into an empty installation.

### Known limits

- Transaction measurements retain bounded observations. Spool does not store spans, transaction tags or request data.
- Imported rules that target issue owners stay disabled because they require native ownership rules. Rules that use Sentry’s unsupported `EventAttributeCondition` also stay disabled. The import names each skipped rule and its reason. Issue-owner notification selection uses its explicit fallback until verified issue ownership is available. Live provider delivery needs separate qualification. Deliberately mail-off hosted installations send no sign-in links, invitations or email alerts.
- Passkey enrollment and sign-in are available to the local owner on `localhost`. Keep the private terminal sign-in link as a recovery option.
- Local development sends no email. Email verification for ownership transfer remains unavailable there; only an owner session opened through the local access link uses local confirmation.
- Browser restore is limited to 16 MiB. Use the CLI for larger current JSONL archives. Legacy JSON uploads over 16 MiB are refused and can end in a connection reset after the restore engine has begun reading.
- Agent setup requires an owner to save all six policy answers, choose Yes or No for paid AI and create a project agent key. The agent CLI runs from a Spool checkout; it is not an npm-published package. Local agent calls also require the private dev gate described in the panel.
- Erasing the owner is held while other stored agent text contains a different address that ends with the owner's address. The erasure match is case-sensitive.
- Before the first project is created, opening a missing project URL as the owner redirects to setup instead of showing a not-found page.
- Retained hosted archives still require separate Managed-to-native release qualification. If an archive is refused with `schema_mismatch`, restore into the release you exported from. Retrying a cut-off hosted restore can be refused until its five-minute lease expires; wait before retrying.
- Bugsnag and Rollbar imports remain bounded to 2 MiB and 500 records. The Sentry organization import accepts up to 1,000 parsed records including its manifest, within 2 MiB, and the import door has separate request limits. Larger migrations, real-account migration and live provider delivery remain unqualified.
- End-user erasure matches supported retained identities and attributable captured copies. Unknown aliases, partial identifiers, grouping-sensitive text, exception/stack/context copies, anonymous aggregates and external copies remain outside its matcher. Consented feedback contact, screenshots and replies are not matched by that contact; the owner must withdraw the report in the feedback inbox. Deleting matching events also deletes feedback attached to those exact occurrences.

Product screenshot: .github/assets/release/spool-issue-page-1600.png

Release notes by Run Edit Run fleet, 2026-11-22 (UTC).

## 0.7.19 — 2026-11-22

Spool 0.7.19 keeps the public install commands on the latest stable release and improves first start on localhost, mobile agent handoff and release labels on issue details.

### What changed

- **Install the latest stable release.** The Run page and Getting Started guide find the newest stable tag on GitHub when you run the command, print the selected tag and start Spool on localhost. The hosted guide points to GitHub Releases for choosing a tagged checkout.
- **Give local owner sign-in time to get ready.** Spool now pins rer 0.2.129, which gives first-time Chromium provisioning a separate readiness budget and lets Chromium use a separate home directory for isolated runs. This helps the first launch and a fresh restore destination reach the local owner sign-in link.
- **Read agent setup commands on a phone.** Long paths, including the Node path, wrap inside the agent handoff dialog at 390px.
- **Identify the occurrence shown on a regressed issue.** The issue summary labels the displayed occurrence’s release and environment separately from the regression badge. Occurrences without a release show “No release.”
- **Restore more eligible hosted archives.** For legacy archives with a complete schema inventory, Spool can match migrations recorded in lexical filename order to a verified applied prefix and replay them in the destination’s order.

### Updating

From 0.7.18: Back up first. Download a private archive in Settings, or stop local dev and run `rer export --output exports/spool.jsonl`. From 0.7.18 on main, run `git pull --ff-only` and `rer dev --host localhost`. From a tag, run `git fetch --tags && git checkout v0.7.19` and `rer dev --host localhost` once that tag is published. For a hosted installation, follow the update steps in docs/HOSTED.md from the original deploying checkout. All 109 core SQL migrations are byte-identical to v0.7.18. There are no new migrations or breaking changes. Keep the existing database, private settings, project keys and deployment receipt. Import private archives only into an empty destination. Spool pins rer to 0.2.129. To turn hosted mail off, select `MAIL_PROVIDER=none`, leave sending credentials empty and remove any previously bound sending secrets as described in docs/HOSTED.md. Keep the original deployment credentials and ownership receipt for guarded `rer signin` access. This application release does not publish the Spool SDK.

### Known limits

- Transaction measurements retain bounded observations. Spool does not store spans, transaction tags or request data.
- Imported rules that target issue owners stay disabled because they require native ownership rules. Rules that use Sentry’s unsupported `EventAttributeCondition` also stay disabled. The import names each skipped rule and its reason. Issue-owner notification selection uses its explicit fallback until verified issue ownership is available. Live provider delivery needs separate qualification. Deliberately mail-off hosted installations send no sign-in links, invitations or email alerts.
- Passkey enrollment and sign-in are available to the local owner on `localhost`. Keep the private terminal sign-in link as a recovery option.
- Local development sends no email. Email verification for ownership transfer remains unavailable there; only an owner session opened through the local access link uses local confirmation.
- Browser restore is limited to 16 MiB. Use the CLI for larger current JSONL archives. Legacy JSON uploads over 16 MiB are refused and can end in a connection reset after the restore engine has begun reading.
- Agent setup requires an owner to save all six policy answers, choose Yes or No for paid AI and create a project agent key. The agent CLI runs from a Spool checkout; it is not an npm-published package. Local agent calls also require the private dev gate described in the panel.
- Erasing the owner is held while other stored agent text contains a different address that ends with the owner's address. The erasure match is case-sensitive.
- Before the first project is created, opening a missing project URL as the owner redirects to setup instead of showing a not-found page.
- Retained hosted archives still require separate Managed-to-native release qualification. If an archive is refused with `schema_mismatch`, restore into the release you exported from. Retrying a cut-off hosted restore can be refused until its five-minute lease expires; wait before retrying.
- Bugsnag and Rollbar imports remain bounded to 2 MiB and 500 records. The Sentry organization import accepts up to 1,000 parsed records including its manifest, within 2 MiB, and the import door has separate request limits. Larger migrations, real-account migration and live provider delivery remain unqualified.
- End-user erasure matches supported retained identities and attributable captured copies. Unknown aliases, partial identifiers, grouping-sensitive text, exception/stack/context copies, anonymous aggregates and external copies remain outside its matcher. Consented feedback contact, screenshots and replies are not matched by that contact; the owner must withdraw the report in the feedback inbox. Deleting matching events also deletes feedback attached to those exact occurrences.

Product screenshot: .github/assets/release/spool-issue-page-1600.png

Release notes by Run Edit Run fleet, 2026-11-22 (UTC).

## 0.7.18 — 2026-11-22

Spool 0.7.18 adds passkey sign-in for the local owner and clarifies how to install Spool, invite a member and give an agent project access.

### What changed

- **Sign in on localhost with a passkey.** Open the private owner link from `rer dev --host localhost`, then choose **Settings → General → Local passkey → Add passkey**. Return with **Sign in with a passkey** and keep the private terminal link for recovery. Explicit local persona links open the selected account with a short-lived, session-scoped grant.
- **Start from a published release.** The README discovers the newest stable tag. The Run page displays a published tag and gives a command to install it. The install guides use that same tag or link to the Run page. The hosted guide starts from a tagged checkout and shows how to fill in the generated per-environment settings template, supply Cloudflare credentials separately and reuse the original deployment records for updates. The local invitation guide uses **Join**, matching the button the invitee sees.
- **Set up a project agent with the right permissions.** The guide and Settings explain the six required policy answers and the Yes or No choice for paid AI. A project agent key reads that project's evidence and can submit inert grouping proposals for owner review. Settings provides copyable commands with the installation's actual Node and CLI paths. The business setup guide explains how to pass the separate first-owner sign-in line privately as `sign_in`.
- **Check GitHub setup and review work more easily.** An owner can check the configured GitHub App installation before starting a fix. The Slack and Uptime controls link to their setup instructions, and personal and team digests show issue short IDs when available. Issue discussion updates keep the current revision in sync after a comment is saved.

### Updating

From 0.7.17: Back up first. Download a private archive in Settings, or stop local dev and run `rer export --output exports/spool.jsonl`. From 0.7.17 on main, run `git pull --ff-only` and `rer dev --host localhost`. From a tag, run `git fetch --tags && git checkout v0.7.18` and `rer dev --host localhost` once that tag is published. For a hosted installation, follow the update steps in docs/HOSTED.md from the original deploying checkout. The core inventory has 109 SQL files. The 108 migrations from v0.7.17 are byte-identical. The one new migration applies on the next start or deploy. Keep the existing database, private settings, project keys and deployment receipt. Import private archives only into an empty destination. There are no breaking changes. Spool still pins rer to 0.2.126. To turn hosted mail off, select `MAIL_PROVIDER=none`, leave sending credentials empty and remove any previously bound sending secrets as described in docs/HOSTED.md. Keep the original deployment credentials and ownership receipt for guarded `rer signin` access. This application release does not publish the Spool SDK.

- `migrations/core/0115_local_owner_passkeys.sql` — Adds storage for localhost owner passkeys. Existing owners can enroll after opening their private terminal sign-in link.

### Known limits

- Transaction measurements retain bounded observations. Spool does not store spans, transaction tags or request data.
- Imported rules that target issue owners stay disabled because they require native ownership rules. Rules that use Sentry’s unsupported `EventAttributeCondition` also stay disabled. The import names each skipped rule and its reason. Issue-owner notification selection uses its explicit fallback until verified issue ownership is available. Live provider delivery needs separate qualification. Deliberately mail-off hosted installations send no sign-in links, invitations or email alerts.
- Passkey enrollment and sign-in are available to the local owner on `localhost`. Keep the private terminal sign-in link as a recovery option.
- Local development sends no email. Email verification for ownership transfer remains unavailable there; only an owner session opened through the local access link uses local confirmation.
- Browser restore is limited to 16 MiB. Larger current JSONL archives need the CLI; legacy JSON archives over 16 MiB remain refused. A refused legacy JSON upload over 16 MiB can still end in a connection reset: the fix drains only what the restore engine has not already begun reading. Refused requests on the agent-door `/mcp` route are not covered by this fix.
- Agent setup requires an owner to save all six policy answers, choose Yes or No for paid AI and create a project agent key. The agent CLI runs from a Spool checkout; it is not an npm-published package. Local agent calls also require the private dev gate described in the panel.
- Erasing the owner is held while other stored agent text contains a different address that ends with the owner's address. The erasure match is case-sensitive.
- Before the first project is created, opening a missing project URL as the owner redirects to setup instead of showing a not-found page.
- Retained hosted archives still require separate Managed-to-native release qualification. If an archive is refused with `schema_mismatch`, restore into the release you exported from. Retrying a cut-off hosted restore can be refused until its five-minute lease expires; wait before retrying.
- Bugsnag and Rollbar imports remain bounded to 2 MiB and 500 records. The Sentry organization import accepts up to 1,000 parsed records including its manifest, within 2 MiB, and the import door has separate request limits. Larger migrations, real-account migration and live provider delivery remain unqualified.
- End-user erasure matches supported retained identities and attributable captured copies. Unknown aliases, partial identifiers, grouping-sensitive text, exception/stack/context copies, anonymous aggregates and external copies remain outside its matcher. Consented feedback contact, screenshots and replies are not matched by that contact; the owner must withdraw the report in the feedback inbox. Deleting matching events also deletes feedback attached to those exact occurrences.

Product screenshot: .github/assets/release/spool-issue-page-1600.png

Release notes by Run Edit Run fleet, 2026-11-22 (UTC).

## 0.7.17 — 2026-11-21

Spool 0.7.17 brings more alert rules across when you import a Sentry organization and updates the bundled rer toolchain.

### What changed

- **Bring over more Sentry alert rules.** Spool now maps numeric severity filters and conditions for issues that reappear. It compares metric trigger recipients by meaning, so differences in the export format alone no longer prevent a match. Metric queries can retain paths and wildcards such as `/v1/*` and `5*`. Sentry’s crash-rate alias retains its crash-free comparison and thresholds. The importer recognizes issue-owner recipients and preserves imported team names. In a representative synthetic export, eight of ten rules mapped to native rules, and the import named both remaining rules with a reason.
- **Restore archives and sign in locally with rer 0.2.126.** The archive restore improvements handle more supported migration histories. Explicit local persona links open the selected account with a short-lived grant. The egress and webhook guides link to the operator steps for the bundled service revision.

### Updating

From 0.7.16: Back up first. Download a private archive in Settings, or stop local dev and run `rer export --output exports/spool.jsonl`. From 0.7.16 on main, update with `git pull --ff-only` and `rer dev`. From a tag, run `git fetch --tags && git checkout v0.7.17` and `rer dev` once that tag is published. For a hosted installation, use `rer deploy` from the original deploying checkout. There are no new migrations or breaking changes. The migration inventory is 108 core SQL files, all byte-identical to v0.7.16. Keep the existing database and avoid resetting it. Keep private settings, project keys and the deployment receipt. Import private archives only into an empty destination. The application pins rer exactly to 0.2.126. To turn hosted mail off deliberately, select `MAIL_PROVIDER=none`, leave sending credentials empty and remove any previously bound sending secrets as described in docs/HOSTED.md. Keep the original deployment credentials and ownership receipt for guarded `rer signin` access. This application release does not publish the Spool SDK.

### Known limits

- Transaction measurements retain bounded observations. Spool does not store spans, transaction tags or request data.
- Imported rules that target issue owners stay disabled because they require native ownership rules. Rules that use Sentry’s unsupported `EventAttributeCondition` also stay disabled. The import names each skipped rule and its reason. Issue-owner notification selection uses its explicit fallback until verified issue ownership is available. Live provider delivery needs separate qualification. Deliberately mail-off hosted installations send no sign-in links, invitations or email alerts.
- Local development sends no email. Email verification for ownership transfer remains unavailable there; only an owner session opened through the local access link uses local confirmation.
- Browser restore is limited to 16 MiB. Larger current JSONL archives need the CLI; legacy JSON archives over 16 MiB remain refused. A refused legacy JSON upload over 16 MiB can still end in a connection reset: the fix drains only what the restore engine has not already begun reading. Refused requests on the agent-door `/mcp` route are not covered by this fix.
- Agent setup still requires an owner to save all six policy answers and create a project agent key. The agent CLI runs from a Spool checkout; it is not an npm-published package. Local agent calls also require the private dev gate described in the panel.
- Erasing the owner is held while other stored agent text contains a different address that ends with the owner's address. The erasure match is case-sensitive.
- Before the first project is created, opening a missing project URL as the owner redirects to setup instead of showing a not-found page.
- Retained hosted archives still require separate Managed-to-native release qualification. If an archive is refused with `schema_mismatch`, restore into the release you exported from. Retrying a cut-off hosted restore can be refused until its five-minute lease expires; wait before retrying.
- Bugsnag and Rollbar imports remain bounded to 2 MiB and 500 records. The Sentry organization import accepts up to 1,000 parsed records including its manifest, within 2 MiB, and the import door has separate request limits. Larger migrations, real-account migration and live provider delivery remain unqualified.
- End-user erasure matches supported retained identities and attributable captured copies. Unknown aliases, partial identifiers, grouping-sensitive text, exception/stack/context copies, anonymous aggregates and external copies remain outside its matcher. Consented feedback contact, screenshots and replies are not matched by that contact; the owner must withdraw the report in the feedback inbox. Deleting matching events also deletes feedback attached to those exact occurrences.

Product screenshot: .github/assets/release/spool-issue-page-1600.png

Release notes by Run Edit Run fleet, 2026-11-21 (UTC).

## 0.7.16 — 2026-11-20

Spool 0.7.16 keeps more Sentry browser errors available for investigation and makes Alerts edit controls easier to identify.

### What changed

- **Keep Sentry browser errors with an empty frame filename.** Spool now saves the event and keeps the frame in the issue stack with an unknown path. It previously acknowledged the intake with HTTP 200 but dropped the event.
- **Find the right edit control in Alerts.** Each edit button identifies the item it opens, with accessible names such as “Edit destination On-call team” and “Edit rule New issue.” Assistive technology and automated agents can distinguish a destination from a rule even when they share a label.

### Updating

From 0.7.15: Back up first. Download a private archive in Settings, or stop local dev and run `rer export --output exports/spool.jsonl`. From 0.7.15 on main, update with `git pull --ff-only` and `rer dev`. From a tag, run `git fetch --tags && git checkout v0.7.16` and `rer dev` once that tag is published. For a hosted installation, use `rer deploy` from the original deploying checkout. There are no new migrations or breaking changes. The migration inventory is 108 core SQL files, all byte-identical to v0.7.15. Keep the existing database and avoid resetting it. Keep private settings, project keys and the deployment receipt. Import private archives only into an empty destination. The application pins rer exactly to 0.2.118. To turn hosted mail off deliberately, select `MAIL_PROVIDER=none`, leave sending credentials empty and remove any previously bound sending secrets as described in docs/HOSTED.md. Keep the original deployment credentials and ownership receipt for guarded `rer signin` access. This application release does not publish the Spool SDK.

### Known limits

- Transaction measurements are bounded retained observations, not full distributed tracing: spans, transaction tags and request data are not stored.
- Issue-owner notification selection uses its explicit fallback until verified issue ownership is available. Live provider delivery needs separate qualification; deliberately mail-off hosted installations send no sign-in links, invitations or email alerts.
- Local development sends no email. Email verification for ownership transfer remains unavailable there; only an owner session opened through the local access link uses local confirmation.
- Browser restore is limited to 16 MiB. Larger current JSONL archives need the CLI; legacy JSON archives over 16 MiB remain refused. A refused legacy JSON upload over 16 MiB can still end in a connection reset: the fix drains only what the restore engine has not already begun reading. Refused requests on the agent-door `/mcp` route are not covered by this fix.
- Agent setup still requires an owner to save all six policy answers and create a project agent key. The agent CLI runs from a Spool checkout; it is not an npm-published package. Local agent calls also require the private dev gate described in the panel.
- Erasing the owner is held while other stored agent text contains a different address that ends with the owner's address. The erasure match is case-sensitive.
- Before the first project is created, opening a missing project URL as the owner redirects to setup instead of showing a not-found page.
- Retained hosted archives still require separate Managed-to-native release qualification. If an archive is refused with `schema_mismatch`, restore into the release you exported from. Retrying a cut-off hosted restore can be refused until its five-minute lease expires; wait before retrying.
- Bugsnag and Rollbar imports remain bounded to 2 MiB and 500 records. The Sentry organization import accepts up to 1,000 parsed records including its manifest, within 2 MiB, and the import door has separate request limits. Larger migrations, real-account migration and live provider delivery remain unqualified.
- End-user erasure matches supported retained identities and attributable captured copies. Unknown aliases, partial identifiers, grouping-sensitive text, exception/stack/context copies, anonymous aggregates and external copies remain outside its matcher. Consented feedback contact, screenshots and replies are not matched by that contact; the owner must withdraw the report in the feedback inbox. Deleting matching events also deletes feedback attached to those exact occurrences.

Product screenshot: .github/assets/release/spool-issue-page-1600.png

Release notes by Run Edit Run fleet, 2026-11-20 (UTC).

## 0.7.15 — 2026-11-19

Spool 0.7.15 expands Sentry export imports with readable accounting and owner review for roster, ownership and alert rules. It also improves local owner sign-in and patches bundled dependencies.

### What changed

- **See what a Sentry export brought over.** Import a supported Sentry API capture bundle and review the collection, record, field and byte accounting. The import shows what was mapped, transformed, omitted, duplicated or rejected, with readable reasons and safe labels where available. Captured history stays inert.
- **Review the Sentry roster and ownership before granting access.** Imported members, teams and project ownership arrive as pending review records. The installation owner can inspect the proposed project roles and separately create a native invitation. The review records and native invitation actions appear separately. Ownership rules can be previewed and remain inactive. Supported earlier native archive inventories can still be restored.
- **Approve imported Sentry alert rules.** In Settings → Data → Business imports, review the proposals and choose **Create these rules** when ready. Import receipts and history show how many rules were not imported. If an imported rule needs a destination review, saving it immediately shows the next action. Rules with unresolved destinations or unsupported conditions stay disabled, and rules that need users or sessions wait for matching data.
- **Return to a local installation after an owner email change.** Local setup keeps the existing owner. The sign-in page shows how to get a fresh owner link with `~/.local/bin/rer dev`.
- **Get clearer feedback when working with issues and releases.** A refused issue search explains why and offers to clear the query. Successful release registration shows **Release registered** beside the action.
- **Use stricter session-cookie validation and patched dependencies.** The portability CLI accepts only valid cookie octets in session files. This release updates rustls, qs, minimatch, picomatch, Hono and its Node server adapter.

### Updating

From 0.7.14: Back up first. Download a private archive in Settings, or stop local dev and run `rer export --output exports/spool.jsonl`. From 0.7.14 on main, update with `git pull --ff-only` and `rer dev`. From a tag, run `git fetch --tags && git checkout v0.7.15` and `rer dev` once that tag is published. For a hosted installation, use `rer deploy` from the original deploying checkout. The five migrations listed below apply on the next deploy. The core inventory is 108 SQL files, up from 103 in 0.7.14. Every migration in v0.7.14 is byte-identical, so keep the existing database and do not reset. Keep private settings, project keys and the deployment receipt. Import private archives only into an empty destination. There are no breaking changes. The application still pins rer exactly to 0.2.118. To turn hosted mail off deliberately, select `MAIL_PROVIDER=none`, leave sending credentials empty and remove any previously bound sending secrets as described in docs/HOSTED.md. Keep the original deployment credentials and ownership receipt for guarded `rer signin` access. This application release does not publish the Spool SDK.

- `migrations/core/0110_sentry_roster_proposals.sql` — Adds storage and provenance for pending Sentry roster and ownership proposals. After deploy, review the imported roster in Members before creating any native invitations.
- `migrations/core/0111_key_names_and_use.sql` — Adds names and last successful use timestamps to keys while preserving their authority and revocation state. Keep existing keys. After deploy, name them in Settings as needed. Older keys start with a blank name and unknown last use.
- `migrations/core/0112_member_identity.sql` — Synchronizes member names and email addresses with their native operator accounts. Keep the existing owner and members, then use the normal identity settings for future changes.
- `migrations/core/0113_capture_sources.sql` — Adds short-lived, payload-free capture counters. After deploy, send a test event if you want to check the Capture connection status.
- `migrations/core/0114_sentry_alert_proposals.sql` — Adds support for alert proposals and preserves existing roster proposals. After deploy, review the imported rules and their destinations in Business imports before creating rules.

### Known limits

- Transaction measurements are bounded retained observations, not full distributed tracing: spans, transaction tags and request data are not stored.
- Issue-owner notification selection uses its explicit fallback until verified issue ownership is available. Live provider delivery needs separate qualification; deliberately mail-off hosted installations send no sign-in links, invitations or email alerts.
- Local development sends no email. Email verification for ownership transfer remains unavailable there; only an owner session opened through the local access link uses local confirmation.
- Browser restore is limited to 16 MiB. Larger current JSONL archives need the CLI; legacy JSON archives over 16 MiB remain refused. A refused legacy JSON upload over 16 MiB can still end in a connection reset: the fix drains only what the restore engine has not already begun reading. Refused requests on the agent-door `/mcp` route are not covered by this fix.
- Agent setup still requires an owner to save all six policy answers and create a project agent key. The agent CLI runs from a Spool checkout; it is not an npm-published package. Local agent calls also require the private dev gate described in the panel.
- Erasing the owner is held while other stored agent text contains a different address that ends with the owner's address. The erasure match is case-sensitive.
- Before the first project is created, opening a missing project URL as the owner redirects to setup instead of showing a not-found page.
- Retained hosted archives still require separate Managed-to-native release qualification. If an archive is refused with `schema_mismatch`, restore into the release you exported from. Retrying a cut-off hosted restore can be refused until its five-minute lease expires; wait before retrying.
- Bugsnag and Rollbar imports remain bounded to 2 MiB and 500 records. The Sentry organization import accepts up to 1,000 parsed records including its manifest, within 2 MiB, and the import door has separate request limits. Larger migrations, real-account migration and live provider delivery remain unqualified.
- End-user erasure matches supported retained identities and attributable captured copies. Unknown aliases, partial identifiers, grouping-sensitive text, exception/stack/context copies, anonymous aggregates and external copies remain outside its matcher. Consented feedback contact, screenshots and replies are not matched by that contact; the owner must withdraw the report in the feedback inbox. Deleting matching events also deletes feedback attached to those exact occurrences.

Product screenshot: .github/assets/release/spool-issue-page-1600.png

Release notes by Run Edit Run fleet, 2026-11-19 (UTC).

## 0.7.14 — 2026-11-17

Spool 0.7.14 adds owner-confirmed end-user erasure, private feedback review and replies, and support for larger private archives.

### What changed

- **Erase one end user with confirmation.** In Settings, preview counts for an exact retained email, user ID, username or IP address. The installation owner can remove the identity while keeping events, or delete matching events, after typing `ERASE USER DATA`. Supported identity copies are removed from event identities, searchable tags and facets, attributable captured text and later exports and archives. Completion produces a receipt and audit without the supplied identity value. Older archives are refused when the installation or a trusted later journal knows the erasure.
- **Review feedback privately and reply deliberately.** Authorized project teammates can review a consented screenshot and contact in the feedback inbox, mark the report reviewed and explicitly send a reply. Replies show queued, sent, failed or never-sent state; sent means the configured provider accepted the message, not confirmed mailbox delivery. An installation with email off says so, disables sending and sends nothing. Consented contact, screenshots and replies stay out of issue feedback and agent evidence.
- **Understand the feedback erasure boundary.** The end-user erasure preview and receipt explain that consented feedback contact is kept in the feedback inbox and is not matched by the supplied identity. The owner must withdraw the report there to remove its contact, screenshot and replies. Deleting matching events also deletes reports attached to those exact occurrences.
- **Handle larger retained projects.** A measured 150,000-event identity erasure completed in about 25 seconds while retaining all events. Private archive validation now supports 160,000 events per project, raised from 10,000; a measured 160,000-event restore and archive preserved every event and identity. These are measured outcomes, not a timing guarantee or an increase to public intake limits.

### Updating

From 0.7.13: Back up first: download a private archive in Settings, or stop local dev and run `rer export --output exports/spool.jsonl`. From 0.7.13 on main, update with `git pull --ff-only` and `rer dev`; from a tag, run `git fetch --tags && git checkout v0.7.14` and `rer dev` once that tag is published. For a hosted installation, use `rer deploy` from the original deploying checkout; the additive migration `migrations/core/0109_feedback_review.sql` applies on the next deploy. It adds private feedback review details while preserving historical reports without them. The core migration inventory is 103 SQL files, up from 102 in 0.7.13; previously applied migration files are unchanged, so do not reset. Keep the database, private settings, project keys and deployment receipt. Import private archives only into an empty destination. There are no breaking changes. The application still pins rer exactly to 0.2.118. To turn hosted mail off deliberately, select `MAIL_PROVIDER=none`, leave sending credentials empty and remove any previously bound sending secrets as described in docs/HOSTED.md. Keep the original deployment credentials and ownership receipt for guarded `rer signin` access. This application release does not publish the Spool SDK.

### Known limits

- Transaction measurements are bounded retained observations, not full distributed tracing: spans, transaction tags and request data are not stored.
- Issue-owner notification selection uses its explicit fallback until verified issue ownership is available. Live provider delivery needs separate qualification; deliberately mail-off hosted installations send no sign-in links, invitations or email alerts.
- Local development sends no email. Email verification for ownership transfer remains unavailable there; only an owner session opened through the local access link uses local confirmation.
- Browser restore is limited to 16 MiB. Larger current JSONL archives need the CLI; legacy JSON archives over 16 MiB remain refused. A refused legacy JSON upload over 16 MiB can still end in a connection reset: the fix drains only what the restore engine has not already begun reading. Refused requests on the agent-door `/mcp` route are not covered by this fix.
- Agent setup still requires an owner to save all six policy answers and create a project agent key. The agent CLI runs from a Spool checkout; it is not an npm-published package. Local agent calls also require the private dev gate described in the panel.
- Erasing the owner is held while other stored agent text contains a different address that ends with the owner's address. The erasure match is case-sensitive.
- Before the first project is created, opening a missing project URL as the owner redirects to setup instead of showing a not-found page.
- Retained hosted archives still require separate Managed-to-native release qualification. If an archive is refused with `schema_mismatch`, restore into the release you exported from. Retrying a cut-off hosted restore can be refused until its five-minute lease expires; wait before retrying.
- Bugsnag, Rollbar and Sentry imports remain bounded to 2 MiB and 500 records; larger sets are refused rather than partly applied. A real-account migration and live mail delivery through Cloudflare remain unqualified.
- End-user erasure matches supported retained identities and attributable captured copies. Unknown aliases, partial identifiers, grouping-sensitive text, exception/stack/context copies, anonymous aggregates and external copies remain outside its matcher. Consented feedback contact, screenshots and replies are not matched by that contact; the owner must withdraw the report in the feedback inbox. Deleting matching events also deletes feedback attached to those exact occurrences.

Product screenshot: .github/assets/release/spool-issue-page-1600.png

Release notes: Run Edit Run fleet, 2026-11-17 (UTC).

## 0.7.13 — 2026-11-16

Spool 0.7.13 supports deliberately mail-off hosted installations on rer 0.2.118, improves owner and capture setup, and tightens project access to alert contacts.

### What changed

- **Choose a hosted installation without email.** Free and Assisted self hosting can explicitly select email off. The deploying owner signs in with `rer signin` from the original checkout using its deployment credentials and saved ownership record. Sign-in links and invitations are unavailable, and email alerts stay visibly blocked without a send. Sending credentials conflict with the off selection; choosing off does not remove secrets already bound to a Worker.
- **Create, copy and test capture keys in one flow.** Capture can issue a new ingest key, show its SDK configuration and Sentry DSN, and send a sample error. A key issued in Settings stays in the signed-in page's memory when opening Capture, until dismissal or reload. Successful sample capture refreshes the setup progress. Saved key hashes cannot recover a lost key; create a replacement and revoke the old one when appropriate.
- **Inspect team access and map imported roles.** Owners can inspect the people with access to each team's projects. Imported owner roles map to organization admin, without transferring installation ownership; imported manager roles require explicit maintainer projects. Only the installation owner can approve these mappings.
- **Preserve project-member key authority.** Authorized project members can manage ingest and agent keys within their project, alongside deploy keys. Read-only and billing roles gain no key-management authority.
- **Protect alert contacts while tracking deployments.** Recipient choices, contact-bearing destination configuration and delivery details require the owner, organization admin or project maintainer. Project members can still select a configured email route for deployment tracking using a neutral route label without seeing its contacts.
- **Make new-project identity defaults explicit.** New projects keep the supported user ID, email, username and IP-address fields as sent, subject to installation scrubbing rules. Existing and restored policies stay unchanged; missing legacy policies retain their conservative defaults. Review Settings before capture if those fields should be hashed or dropped.
- **Read setup and evidence more easily.** Capture links to Node.js/npm prerequisites for source-map setup; grouping guidance includes a copyable dependency-frame rule. Archive previews show record counts and validation limits, and issue evidence shows a readable bounded summary. Comment changes refresh the issue revision so subsequent triage actions use the current state.

### Updating

From 0.7.12: Back up first: download a private archive in Settings, or stop local dev and run `rer export --output exports/spool.jsonl`. From 0.7.12 on main, update with `git pull --ff-only` and `rer dev`; from a tag, run `git fetch --tags && git checkout v0.7.13` and `rer dev` once that tag is published. For a hosted installation, use `rer deploy` from the original deploying checkout. Keep the database, private settings, project keys and deployment receipt. There are no new migrations or breaking changes after 0.7.12; previously applied migration files are unchanged, so do not reset. Import private archives only into an empty destination. The application pins rer exactly to 0.2.118, updated from 0.2.113 in 0.7.12. To turn hosted mail off deliberately, select `MAIL_PROVIDER=none`, leave sending credentials empty and remove any previously bound sending secrets as described in docs/HOSTED.md. Keep the original deployment credentials and ownership receipt for guarded `rer signin` access. This application release does not publish the Spool SDK.

### Known limits

- Transaction measurements are bounded retained observations, not full distributed tracing: spans, transaction tags and request data are not stored.
- Issue-owner notification selection uses its explicit fallback until verified issue ownership is available. Live provider delivery needs separate qualification; deliberately mail-off hosted installations send no sign-in links, invitations or email alerts.
- Local development sends no email. Email verification for ownership transfer remains unavailable there; only an owner session opened through the local access link uses local confirmation.
- Browser restore is limited to 16 MiB. Larger current JSONL archives need the CLI; legacy JSON archives over 16 MiB remain refused. A refused legacy JSON upload over 16 MiB can still end in a connection reset: the fix drains only what the restore engine has not already begun reading. Refused requests on the agent-door `/mcp` route are not covered by this fix.
- Agent setup still requires an owner to save all six policy answers and create a project agent key. The agent CLI runs from a Spool checkout; it is not an npm-published package. Local agent calls also require the private dev gate described in the panel.
- Erasing the owner is held while other stored agent text contains a different address that ends with the owner's address. The erasure match is case-sensitive.
- Before the first project is created, opening a missing project URL as the owner redirects to setup instead of showing a not-found page.
- Retained hosted archives still require separate Managed-to-native release qualification. If an archive is refused with `schema_mismatch`, restore into the release you exported from. Retrying a cut-off hosted restore can be refused until its five-minute lease expires; wait before retrying.
- Bugsnag, Rollbar and Sentry imports remain bounded to 2 MiB and 500 records; larger sets are refused rather than partly applied. A real-account migration and live mail delivery through Cloudflare remain unqualified.

Product screenshot: .github/assets/release/spool-issue-page-1600.png

## 0.7.12 — 2026-11-15

Spool 0.7.12 adds project metric alerts, project-aware notification targets and more precise issue alert filters, and improves compatibility when restoring native backups.

### What changed

- **Watch project metrics.** Create alert rules for error counts, p95 transaction duration or crash-free session rate, with critical, optional warning and recovery thresholds. Rules show their current state and threshold comparisons. Retained Sentry transaction observations supply duration measurements, including SDK timestamps that mix numeric seconds and ISO fractions.
- **Choose project recipients.** Email alert destinations can select a project team or an authorized project member. Choose whether an empty target should notify active project members or no one, and inspect resolved recipients in delivery details. Issue ownership is not available yet; its destination uses the selected fallback. Changing a target disables affected rules until they are reviewed and enabled again.
- **Refine issue alerts.** Match severity exactly, at least or at most; use tag equality, presence, contains, prefix and suffix conditions; and set an action interval. Tag keys still need owner approval.
- **Restore preceding native backups across the metric upgrade.** Spool verifies the original migration history and translates supported preceding native archives into the current schema, including archives with bookkeeping-only parts. New native archives retain scrubbed transaction observations and alert recipient history; restored deliveries remain quarantined.
- **Update bundled dependencies.** Refresh the build tooling and transitive dependency fixes already on main, including Vite 8.2.4. The rer version remains 0.2.113.

### Updating

From 0.7.11: Back up first: download a private archive in Settings, or stop local dev and run `rer export --output exports/spool.jsonl`. From 0.7.11 on main, update with `git pull --ff-only` and `rer dev`; from a tag, run `git fetch --tags && git checkout v0.7.12` and `rer dev` once that tag is published. For a hosted installation, use `rer deploy` from the original deploying checkout. Keep the database, private settings, project keys and deployment receipt. This update applies migrations 0106_project_metric_alerts.sql, 0107_sentry_transactions.sql and 0108_alert_notify_targets.sql for project metric alerts, retained transaction observations and alert recipients. Previously applied migration files are unchanged; do not reset. Import private archives only into an empty destination. The application still pins rer exactly to 0.2.113. This application release does not publish the Spool SDK.

### Known limits

- Transaction measurements are bounded retained observations, not full distributed tracing: spans, transaction tags and request data are not stored.
- Issue-owner notification selection uses its explicit fallback until verified issue ownership is available. Local development still suppresses mail; live provider delivery needs separate qualification.
- Local development sends no email. Email verification for ownership transfer remains unavailable there; only an owner session opened through the local access link uses local confirmation.
- Browser restore is limited to 16 MiB. Larger current JSONL archives need the CLI; legacy JSON archives over 16 MiB remain refused. A refused legacy JSON upload over 16 MiB can still end in a connection reset: the fix drains only what the restore engine has not already begun reading. Refused requests on the agent-door `/mcp` route are not covered by this fix.
- Agent setup still requires an owner to save all six policy answers and create a project agent key. The agent CLI runs from a Spool checkout; it is not an npm-published package. Local agent calls also require the private dev gate described in the panel.
- Erasing the owner is held while other stored agent text contains a different address that ends with the owner's address. The erasure match is case-sensitive.
- Before the first project is created, opening a missing project URL as the owner redirects to setup instead of showing a not-found page.
- Retained hosted archives still require separate Managed-to-native release qualification. If an archive is refused with `schema_mismatch`, restore into the release you exported from. Retrying a cut-off hosted restore can be refused until its five-minute lease expires; wait before retrying.
- Bugsnag, Rollbar and Sentry imports remain bounded to 2 MiB and 500 records; larger sets are refused rather than partly applied. A real-account migration and live mail delivery through Cloudflare remain unqualified.

Product screenshot: .github/assets/release/spool-issue-page-1600.png

## 0.7.11 — 2026-11-13

Spool 0.7.11 gives clearer guidance when opening a local copy, makes export progress more accurate, and fixes a stall when checking an invalid native export path during deployment preparation.

### What changed

- **Find the way into a local copy.** When the local access key is missing, the page explains that Spool runs on your own computer and points to the terminal link or `rer dev --as owner`. If someone has been invited, it also explains how to open the copy as that person. A refused local one-click sign-in link now gives recovery instructions.
- **Read export progress without a misleading estimate.** Local export distinguishes disk usage from archive size and says when archive size and time remaining are not yet known. Restore retains its archive-size progress estimate.
- **Reject an outdated backup earlier.** Restore checks whether a backup predates recorded erasure before staging its data, and checks again before completing the restore.
- **Avoid a deployment-preparation stall.** Native export path validation rejects invalid paths without the ambiguous pattern matching that could stall the check. Existing valid export paths remain supported.
- **Follow the matching integration guide.** Webhook and integration egress instructions link to the owner steps for the Base module version included in this release. Live delivery still needs separate owner-authorized qualification.

### Updating

From 0.7.10: Back up first: download a private archive in Settings, or stop local dev and run `rer export --output exports/spool.jsonl`. From 0.7.10 on main, update with `git pull --ff-only` and `rer dev`; from a tag, run `git fetch --tags && git checkout v0.7.11` and `rer dev`. For a hosted installation, use `rer deploy` from the original deploying checkout. Keep the database, private settings, project keys and deployment receipt. There are no new migrations or breaking changes after 0.7.10; previously applied migration files are unchanged, so do not reset. Import private archives only into an empty destination. The application pins rer exactly to 0.2.113, updated from 0.2.107 in 0.7.10. This application release does not publish the Spool SDK.

### Known limits

- Local development sends no email. Email verification for ownership transfer remains unavailable there; only an owner session opened through the local access link uses local confirmation.
- Browser restore is limited to 16 MiB. Larger current JSONL archives need the CLI; legacy JSON archives over 16 MiB remain refused. A refused legacy JSON upload over 16 MiB can still end in a connection reset: the fix drains only what the restore engine has not already begun reading. Refused requests on the agent-door `/mcp` route are not covered by this fix.
- Agent setup still requires an owner to save all six policy answers and create a project agent key. The agent CLI runs from a Spool checkout; it is not an npm-published package. Local agent calls also require the private dev gate described in the panel.
- Erasing the owner is held while other stored agent text contains a different address that ends with the owner's address. The erasure match is case-sensitive.
- Before the first project is created, opening a missing project URL as the owner redirects to setup instead of showing a not-found page.
- Retained hosted archives still require separate Managed-to-native release qualification. If an archive is refused with `schema_mismatch`, restore into the release you exported from. Retrying a cut-off hosted restore can be refused until its five-minute lease expires; wait before retrying.
- Bugsnag, Rollbar and Sentry imports remain bounded to 2 MiB and 500 records; larger sets are refused rather than partly applied. A real-account migration and live mail delivery through Cloudflare remain unqualified.

Product screenshot: .github/assets/release/spool-issue-page-1600.png

## 0.7.10 — 2026-11-13

Spool 0.7.10 lets invited members open a local copy with their own project access, clarifies local ownership transfer, and explains how to recover a pending invitation that has no saved link.

### What you can now do

- **Open a local invitation with the member’s own access.** In a separate browser on the same computer, open the invitee’s single-use, expiring link directly and confirm it. The member receives only their granted project access, and removing them ends that access on the next request. Keep the owner’s local access link private; a browser that has opened it retains separate owner authority.
- **Understand how to confirm a local ownership transfer.** Members explains that an owner session opened through this copy's local access link confirms the transfer with local access. The member's Manage access panel points to Confirm owner transfer. Other sessions still require identity verification; local development does not send verification email.
- **Recover a pending invitation with no saved link.** Members explains how to remove the pending member through Manage access and invite that address again. Trying to invite an already-pending address gives the same recovery steps. A new local invitation has its own single-use, expiring link for that machine.

### Updating

Back up first: download a private archive in Settings, or stop local dev and run `rer export --output exports/spool.jsonl`. From 0.7.9 on main, update with `git pull --ff-only` and `rer dev`; from a tag, run `git fetch --tags && git checkout v0.7.10` and `rer dev`. For a hosted installation, use `rer deploy` from the original deploying checkout. Keep the database, private settings, project keys and deployment receipt. There are no new migrations or breaking changes after 0.7.9; previously applied migration files are unchanged, so do not reset. Import private archives only into an empty destination. The application still pins rer exactly to 0.2.107. This application release does not publish the Spool SDK.

### Known limits

- Local development sends no email. Email verification for ownership transfer remains unavailable there; only an owner session opened through the local access link uses local confirmation.
- Browser restore is limited to 16 MiB. Larger current JSONL archives need the CLI; legacy JSON archives over 16 MiB remain refused. A refused legacy JSON upload over 16 MiB can still end in a connection reset: the fix drains only what the restore engine has not already begun reading. Refused requests on the agent-door `/mcp` route are not covered by this fix.
- Agent setup still requires an owner to save all six policy answers and create a project agent key. The agent CLI runs from a Spool checkout; it is not an npm-published package. Local agent calls also require the private dev gate described in the panel.
- Erasing the owner is held while other stored agent text contains a different address that ends with the owner's address. The erasure match is case-sensitive.
- Before the first project is created, opening a missing project URL as the owner redirects to setup instead of showing a not-found page.
- Retained hosted archives still require separate Managed-to-native release qualification. If an archive is refused with `schema_mismatch`, restore into the release you exported from. Retrying a cut-off hosted restore can be refused until its five-minute lease expires; wait before retrying.
- Bugsnag, Rollbar and Sentry imports remain bounded to 2 MiB and 500 records; larger sets are refused rather than partly applied. A real-account migration and live mail delivery through Cloudflare remain unqualified.

Product screenshot: .github/assets/release/spool-issue-page-1600.png

## 0.7.9 — 2026-11-13

Spool 0.7.9 clarifies capture setup, missing release information and locally suppressed email, and explains what Slack and cron forwarding need before you connect them.

### What you can now do

- **Read missing release and build information in plain words.** Issues, event details, Releases, source-map setup and deployment history show “No release” or “No build supplied” when that information was not sent. Source-map setup leaves a missing build field empty for you to enter your application's build identifier.
- **Tell when local email was not sent.** Alert deliveries and digest history show “suppressed locally” for email suppressed in local development. Digest history also says “No email sent.” Provider acceptance still does not prove recipient delivery.
- **Find the setup steps for Slack and cron forwarding.** Settings explains the account permissions and separate integration egress service these connections need. The linked guide shows how the deployment operator installs that service and assembles Spool's binding from its deployment receipt. Slack needs your own workspace and bot installation permission; cron forwarding needs your own Uptime heartbeat. Local development has no production egress binding, and these instructions do not establish live delivery.

- **Set up browser capture without npm.** Capture links to the browser helper file and shows how to initialise it in your app. SDK and source-map instructions explain that your application needs its own Node.js and npm; Spool's private installer runtime does not put them on your shell's PATH.
- **Recognise sample evidence and source-map limits.** Spool's built-in test errors are labelled as sample evidence on the issue, without map-upload or reproducer steps. Setup distinguishes the published npm SDK 0.1.0 CLI and prepared-map picker, which accept flat maps up to 256 KiB, from the upload service and current checkout CLI, which accept flat or indexed maps up to 1 MiB. The larger/indexed CLI support remains in unpublished SDK 0.2.0 source. All paths respect the optional project storage byte cap, with no lifetime map count.

### Updating

Back up first: download a private archive in Settings, or stop local dev and run `rer export --output exports/spool.jsonl`. From 0.7.8 on main, update with `git pull --ff-only` and `rer dev`; from a tag, run `git fetch --tags && git checkout v0.7.9` and `rer dev`. For a hosted installation, use `rer deploy` from the original deploying checkout. Keep the database, private settings, project keys and deployment receipt. There are no new migrations or breaking changes after 0.7.8; previously applied migration files are unchanged, so do not reset. Import private archives only into an empty destination. The application still pins rer exactly to 0.2.107. This application release does not publish the Spool SDK.

### Known limits

- Local development sends no email, so ownership-transfer email verification cannot be completed there. Copyable invitations do not change that limit.
- Browser restore is limited to 16 MiB. Larger current JSONL archives need the CLI; legacy JSON archives over 16 MiB remain refused. A refused legacy JSON upload over 16 MiB can still end in a connection reset: the fix drains only what the restore engine has not already begun reading. Refused requests on the agent-door `/mcp` route are not covered by this fix.
- Agent setup still requires an owner to save all six policy answers and create a project agent key. The agent CLI runs from a Spool checkout; it is not an npm-published package. Local agent calls also require the private dev gate described in the panel.
- Erasing the owner is held while other stored agent text contains a different address that ends with the owner's address. The erasure match is case-sensitive.
- Before the first project is created, opening a missing project URL as the owner redirects to setup instead of showing a not-found page.
- Retained hosted archives still require separate Managed-to-native release qualification. If an archive is refused with `schema_mismatch`, restore into the release you exported from. Retrying a cut-off hosted restore can be refused until its five-minute lease expires; wait before retrying.
- Bugsnag, Rollbar and Sentry imports remain bounded to 2 MiB and 500 records; larger sets are refused rather than partly applied. A real-account migration and live mail delivery through Cloudflare remain unqualified.

Product screenshot: .github/assets/release/spool-issue-page-1600.png

## 0.7.8 — 2026-11-12

Spool 0.7.8 makes Settings easier to navigate, adds copyable invitations on a local installation, and corrects issue and capture-loss reporting.

### What you can now do

- **Go straight to the Settings you need.** Settings has seven sections: Organization, Projects & keys, Issue processing, Alerts & integrations, Privacy & filtering, Data & archive, and Audit. Links to existing controls open the matching section, and browser Back returns to the previous section. Each person sees the sections their access allows.
- **Invite someone to your local copy without waiting for email.** Members explains that local development sends no email. The inviting owner can copy a pending invitation's existing single-use, expiring link on that machine. Another browser must first open the copy with its private local access link. Hosted installations continue to send invitations by email and do not expose these links. Local invitation links are excluded from private archives.
- **Keep empty native issue groups out of your work lists.** Native groups with no remaining occurrences stay out of Issues, investigation search, Reports and digests. Their correction history remains stored, and imported Sentry and Rollbar issue-only records remain visible.
- **See capture loss without counting successful receipts as failures.** Successful feedback storage, session storage, check-in routing and other non-loss receipts no longer create capture-loss follow-ups. Earlier follow-ups created for those receipts are canceled on the next scan; actual refusals and SDK-reported discards remain in the loss path.

### Updating

Back up first: download a private archive in Settings, or stop local dev and run `rer export --output exports/spool.jsonl`. From 0.7.7 on main, update with `git pull --ff-only` and `rer dev`; from a tag, run `git fetch --tags && git checkout v0.7.8` and `rer dev`. For a hosted installation, use `rer deploy` from the original deploying checkout. Keep the database, private settings, project keys and deployment receipt. This release adds one migration after 0.7.7 (0105), creating a local invitation-link table without changing existing rows. Previously applied migration files are unchanged, there are no breaking changes, and you should not reset. Import private archives only into an empty destination. The application still pins rer exactly to 0.2.107. This application release does not publish the Spool SDK.

### Known limits

- Local development sends no email, so ownership-transfer email verification cannot be completed there. Copyable invitations do not change that limit.
- Browser restore is limited to 16 MiB. Larger current JSONL archives need the CLI; legacy JSON archives over 16 MiB remain refused. A refused legacy JSON upload over 16 MiB can still end in a connection reset: the fix drains only what the restore engine has not already begun reading. Refused requests on the agent-door `/mcp` route are not covered by this fix.
- Agent setup still requires an owner to save all six policy answers and create a project agent key. The agent CLI runs from a Spool checkout; it is not an npm-published package. Local agent calls also require the private dev gate described in the panel.
- Erasing the owner is held while other stored agent text contains a different address that ends with the owner's address. The erasure match is case-sensitive.
- Before the first project is created, opening a missing project URL as the owner redirects to setup instead of showing a not-found page.
- Retained hosted archives still require separate Managed-to-native release qualification. If an archive is refused with `schema_mismatch`, restore into the release you exported from. Retrying a cut-off hosted restore can be refused until its five-minute lease expires; wait before retrying.
- Bugsnag, Rollbar and Sentry imports remain bounded to 2 MiB and 500 records; larger sets are refused rather than partly applied. A real-account migration and live mail delivery through Cloudflare remain unqualified.

Product screenshot: .github/assets/release/spool-issue-page-1600.png

## 0.7.7 — 2026-11-12

Spool 0.7.7 fixes backup refusal messages and makes the agent handoff commands usable directly from the panel.

### What you can now do

- **Read why a backup restore was refused.** When Spool refuses a restore before reading the upload, it discards the unread upload so the refusal can reach you instead of the connection resetting.
- **Copy working agent setup commands from the panel.** Create agent key in Settings shows copyable Bash setup lines with this local installation's actual Node executable and Spool checkout path. Node does not need to be on PATH. The panel explains the six agent policy questions that the owner must answer and save first; opening that policy keeps the once-shown key available in the original tab. Credentials are entered at hidden prompts and copied separately from the commands. Hand to agent on an issue fills in its short ID, so the copied command can run from your application's repository without substituting an internal ID. On a hosted installation, enter the absolute Node and checkout paths on the computer where your agent runs.
- **Open an issue without starting agent setup.** The issue page loads agent setup only when you open the handoff panel. Download evidence (raw JSON) still gives the complete packet.
- **Read the evidence packet more easily.** The Markdown summary shows the issue's short ID, readable UTC dates and each event's received time. The complete raw data remains available underneath for tools.

### Updating

Back up first: download a private archive in Settings, or stop local dev and run `rer export --output exports/spool.jsonl`. From 0.7.6 on main, update with `git pull --ff-only` and `rer dev`; from a tag, run `git fetch --tags && git checkout v0.7.7` and `rer dev`. For a hosted installation, use `rer deploy` from the original deploying checkout. Keep the database, private settings, project keys and deployment receipt. There are no new migrations or breaking changes after 0.7.6; previously applied migration files are unchanged, so do not reset. Import private archives only into an empty destination. The application still pins rer exactly to 0.2.107. This application release does not publish the Spool SDK.

### Known limits

- Browser restore is limited to 16 MiB. Larger current JSONL archives need the CLI; legacy JSON archives over 16 MiB remain refused. A refused legacy JSON upload over 16 MiB can still end in a connection reset: the fix drains only what the restore engine has not already begun reading. Refused requests on the agent-door `/mcp` route are not covered by this fix.
- Agent setup still requires an owner to save all six policy answers and create a project agent key. The agent CLI runs from a Spool checkout; it is not an npm-published package. Local agent calls also require the private dev gate described in the panel.
- Erasing the owner is held while other stored agent text contains a different address that ends with the owner's address. The erasure match is case-sensitive.
- Before the first project is created, opening a missing project URL as the owner redirects to setup instead of showing a not-found page.
- Retained hosted archives still require separate Managed-to-native release qualification. If an archive is refused with `schema_mismatch`, restore into the release you exported from. Retrying a cut-off hosted restore can be refused until its five-minute lease expires; wait before retrying.
- Bugsnag, Rollbar and Sentry imports remain bounded to 2 MiB and 500 records; larger sets are refused rather than partly applied. A real-account migration and live mail delivery through Cloudflare remain unqualified.

Product screenshot: .github/assets/release/spool-issue-page-1600.png

## 0.7.6 — 2026-11-11

Spool 0.7.6 is a small release since 0.7.5 (11 November). It fixes the rough edges that people setting Spool up for the first time ran into, it makes erasing a person also remove them from your Business team list, and it moves to rer 0.2.107.

### What you can now do

- **Erase the owner and have them leave your Business team list too.** Erasing the owner now also removes them from the team list your Business manages, from the stored Business settings and from the editor name recorded on earlier settings changes, in the same step. Only one-way digests are kept, never a name, email address, phone number or ID. A Business update that still lists an erased person applies without them, until the Business sends a new invitation number for that person. People erased by an older release drop off the list at your next Business update.
- **Erase one person without touching another person's agent records.** Erasing an email address now matches whole addresses only. Agent records that name a different address that merely ends the same way, or that continues it with a further domain label, are left unchanged.
- **Keep the erasure lists in your backups.** Private archives now carry the two lists of erased people (the retired agent-policy references and the retired Business team entries), so a restored installation cannot list or name an erased person again. They hold no name, address or ID. A backup made on 0.7.5 restores into this version; those lists simply start empty.
- **See whether an assignment was saved.** Saving or clearing an issue assignment now says "Assignment saved." or "Assignment cleared." beside the field. A name that is refused, for example one that is too long or that contains an email address or other private data, now explains why in plain words next to the field.
- **See what an alert rule still needs.** The rule form now says in one line what is missing before it can be saved: a name, a destination, at least one alert event, a release name, a configured and tested destination, or a preview of the rule. The save button stays off until that line is clear.
- **Find source maps from your first project.** After you create your first project, the next-steps list links straight to source-map setup in Releases. Save the once-shown ingest key before leaving setup.
- **Upload a prepared source map without a refusal.** The prepared-map picker now sends the standard Source Map V3 file and takes the bundle's debug ID from the field beside it. It no longer copies a debug ID out of the map file that the upload could then reject.
- **Tell test errors from real ones.** Errors sent by Send test error and Capture test exception now appear as SpoolTestError in Issues and on the issue page, separate from your application's ordinary TypeErrors.
- **Read dates without guessing the month.** Dates in Issues, alert previews, Reports, saved dashboard windows and daily report buckets now use short month names, for example "Nov 11, 2026 14:05 UTC", whatever language your browser is set to.
- **See each release's environment.** The Releases list now shows each release's environment, or says "not reported".
- **See what a source-map upload did.** The source-map command line prints a summary such as "Uploaded 1 source map." on success. Add --json for the machine-readable result. A failure prints its reason to standard error and exits 1. The setup page shows the same example. This application release does not publish the Spool SDK, and nothing about the SDK changes for users.

### Older archives

- A private archive made on 0.7.5 restores into this version. Older archives still restore as before.

### Updating

Back up first: download a private archive in Settings, or stop local dev and run `rer export --output exports/spool.jsonl`. From 0.7.5 on main, update with `git pull --ff-only` and `rer dev`; from a tag, run `git fetch --tags && git checkout v0.7.6` and `rer dev`. For a hosted installation, use `rer deploy` from the original deploying checkout. Keep the database, private settings, project keys and deployment receipt. This release adds one migration after 0.7.5 (0104). It creates one new table for the retired Business team entries and changes no existing row. Previously applied migration files are unchanged, there are no breaking changes, and you should not reset. Import private archives only into an empty destination. The application now pins rer exactly to 0.2.107.

### What is not covered

- Erasing the owner is held, not completed, while other stored agent text contains a different address that ends with the owner's address.
- The erasure match is case-sensitive: the same address written in different letter case is a different address to it.
- Source-map upload summaries describe this repository's command line. The published SDK package is unchanged by this release.

### Known issues

- Cloudflare Email Sending is checked through setup validation and provider selection; this release's checks do not send live mail through Cloudflare.
- Before the first project is created, opening a missing project URL as the owner redirects to setup instead of showing a not-found page.
- Retained hosted archives still require the separate Managed-to-native release qualification. If a retained archive is refused with `schema_mismatch`, restore into the release you exported from.
- Retrying a cut-off hosted restore can be refused until its five-minute lease expires; wait before retrying.
- The Bugsnag, Rollbar and Sentry importers are checked against synthetic samples. Large imports are bounded to 2 MiB and 500 records, and a bigger set is refused rather than partly applied.
- The historical 0.6.0 record names 0.5.1 as its predecessor, but no `release-history/0.5.1.json` was retained. This release preserves the earlier records unchanged and does not invent the missing record.

Product screenshot: .github/assets/release/spool-issue-page-1600.png

## 0.7.5 — 2026-11-11

Spool 0.7.5 is a small release since 0.7.4 (10 November). It makes a Spool linked to a Business company act for that company only while the company is running, it keeps backups made on 0.7.4 restorable, and it moves to rer 0.2.106.

### What you can now do

- **Rely on a stopped company staying stopped.** A Spool linked to a Business now acts for that Business only when it can positively read that the Business is running. If the Business has stopped, was detached, or its state cannot be read, Spool treats it as stopped and no longer lets it pull agent decisions. Approvals saved by older versions that do not record where they came from are treated as the Business's own and are refused once that Business stops.
- **Keep each decision with its own company.** A decision handed on is now recorded against the Business it belongs to and no other. Links between a decision and a different Business that can be proved wrong are removed when the migration runs; their audit records are kept.
- **Keep erased people out of the company policy.** When an operator is erased, every reference to them in the company's policy and in stored approvals becomes a marker that matches nobody. Only a one-way digest of the person's opaque reference is kept, never a name, email or phone, and only until the Business delivers a policy that no longer names them. Until then the policy page asks for a replacement before their approvals can proceed.
- **Preview a deploy without credentials.** `rer deploy --dry-run` with no Cloudflare credentials builds and plans on your computer, makes no request to the provider, exits successfully, and lists what a real deploy still needs.
- **Smaller change.** The "Run it yourself" card on the Spool site says "On your computer" instead of "100% free".

### Older archives

- A private archive made on 0.7.4 restores into this version. Spool recognises the earlier relay triggers such an archive records and still refuses an archive whose schema differs in any other way.

### Updating

Back up first: download a private archive in Settings, or stop local dev and run `rer export --output exports/spool.jsonl`. From 0.7.4 on main, update with `git pull --ff-only` and `rer dev`; from a tag, run `git fetch --tags && git checkout v0.7.5` and `rer dev`. For a hosted installation, use `rer deploy` from the original deploying checkout. Keep the database, private settings, project keys and deployment receipt. This release adds two migrations after 0.7.4 (0102 and 0103). 0102 adds one table for the erased-person markers; 0103 replaces the two relay triggers and removes only the provably wrong cross-Business decision links described above, keeping every audit record. Previously applied migration files are unchanged, there are no breaking changes, and you should not reset. Import private archives only into an empty destination. The application now pins rer exactly to 0.2.106. This application release does not publish the Spool SDK.

### Known issues

- Cloudflare Email Sending is checked through setup validation and provider selection; this release's checks do not send live mail through Cloudflare.
- Before the first project is created, opening a missing project URL as the owner redirects to setup instead of showing a not-found page.
- Retained hosted archives still require the separate Managed-to-native release qualification. If a retained archive is refused with `schema_mismatch`, restore into the release you exported from.
- Retrying a cut-off hosted restore can be refused until its five-minute lease expires; wait before retrying.
- The Bugsnag, Rollbar and Sentry importers are checked against synthetic samples. Large imports are bounded to 2 MiB and 500 records, and a bigger set is refused rather than partly applied.
- The historical 0.6.0 record names 0.5.1 as its predecessor, but no `release-history/0.5.1.json` was retained. This release preserves the earlier records unchanged and does not invent the missing record.

Product screenshot: .github/assets/release/spool-issue-page-1600.png

## 0.7.4 — 2026-11-10

Spool 0.7.4 is the first release since 0.7.3 (27 October). It adds team access, reporting, a Bugsnag and a Rollbar importer, and more Sentry-compatible behaviour, and it keeps earlier private archives restorable. Several clauses stay partial; the lists below say where.

### What you can now do

- **Move a Bugsnag project to Spool.** Import the documented Bugsnag export shapes (organization, projects, errors, events and releases) through the owner import: review a plan with no writes, apply it, resume it, and undo it. Release stability and sampled events are accepted as separate inputs, and unavailable historical denominators stay explicit, with no crash-free rate invented. For Android, replace the Bugsnag ProGuard or R8 upload step in CI with a Spool upload for the exact release and build, and new Android crashes show original file and line where the mapping allows. The cutover guide is `docs/BUGSNAG-SWITCHING.md`.
- **Move a Rollbar project to Spool.** Import one project's captured Rollbar responses (items, occurrences, deploys, events and notification rules) with the same review, apply, resume and undo steps, readable originals and named conversion losses. The cutover guide is `docs/ROLLBAR-MIGRATION.md`.
- **Work as a team.** Create an organization, invite people with one-use email confirmation, set project roles (admin, maintainer, member, read-only), create sponsored service accounts, and transfer ownership. Removing someone, or narrowing their grant, ends their sessions and keys. Team alerts support daily and weekly digests, snoozes and an alternate follow-up person.
- **Work on an issue together.** Issues have a priority (automatic, or your own manual choice) that you can search and export. Comment on issues, mention teammates, and subscribe or unsubscribe. Archive an issue until a date, a number of further occurrences, an affected-user threshold or an escalation forecast. Choose whether repeats in the same release reopen a resolved issue.
- **See impact and trends.** Reports show errors, affected users, sessions, backlog and acknowledgement times for the projects you can read, with explicit UTC windows and time zones. Build custom dashboards and saved event tables, and export them as JSON or CSV within stated limits.
- **Control alerts and capture.** Alert rules filter by environment, severity, release or no release, and approved tags, with a preview before you enable them. Rules can also use affected users and session percentages. Set a per-key event limit by minute or hour (HTTP 429 with `Retry-After`, other keys unaffected). Configure server-side scrubbing rules at installation and project level. Each person saves their own email preferences per project; saving sends nothing and delivery is not yet built.
- **Use a Sentry SDK unchanged, with fewer surprises.** Unsupported top-level fields on release-create, release-update and deploy requests are refused by name and leave stored data alone. Invalid events in a request are isolated while valid ones are kept, session backpressure no longer blocks companion errors, and statsd diagnostics are counted apart from unknown items. Python traceback frames that are hidden by the SDK no longer drive source lookup or grouping. Release ordering is one stated rule across lists, filters, exports, archives and regression alerts.
- **Reproduce and hand off.** The reproducer can reduce its input and show a counterexample; failed reproducer setup is kept. Spool serves its triage-engineer agent door at `/mcp` with company policy, pause, audit and idempotency, and `/agents` shows activity and decisions.
- **Check the end-user email policy.** Identity settings can preview which stored events an end-user email would match. Erasing an end user by email is not available.
- **Smaller changes.** Settings for grouping rules, release policy, commit sharing, inbound filters and the source-map storage cap save as you edit them, and background reads are quieter. Project erasure covers the new tables and returns you to a valid screen. Labels in review and settings screens are plain words. Installation and hosting guides cover machines without Node.

### Older archives and alerts

- Private archives exported by earlier versions still restore, including archives from before this release's new tables and settings, older Java archives whose frames carry a column, and archives written before Bugsnag symbol storage. Restores bring back work as history without handing over authority, and never create an owner or project keys.
- A project holding any kind of alert (new issue, regression, reactivation or spike) now exports an archive that its own restore accepts; a project with a reactivation or spike alert could previously export one that its restore refused with "Archive alert".
- Alert rules take their allowed kinds from one list, and a project erasure that was already under way now continues even when a scheduled run's guarded step fails. Alert and report checks no longer depend on the clock minute or daylight-saving boundary they run in.

### Bugsnag native symbols: stored, not decoded

- Apple dSYM and Android NDK uploads are accepted and stored under their Mach-O UUID or ELF build id, and listed to the owner. Spool does not read them: native Apple and NDK stacks are reported as unsupported, and no original native frame is claimed. The Bugsnag migration clause is partial for this reason, and a real Bugsnag account migration has not been run.

### Contract status

- Newly done: team membership and project permissions, reports and dashboards, the Rollbar migration, release ordering. Newly partial: the Bugsnag migration, personal notification settings, Sentry Web API compatibility, user search and facets, and parts of the agent surface.
- An audit demoted some earlier "done" clauses to partial where no cited test asserts the full outcome: source-map identity, release identity, event fidelity, server-runtime SDKs, base commands and the action audit. The product did not lose those features; the contract now says exactly what is proved.
- Still absent: end-user erasure, mobile crash SDKs (iOS, Unity), personal Slack and Microsoft Teams messages, live-provider certification and real-account migration proof.

### Updating

Back up first: download a private archive in Settings, or stop local dev and run `rer export --output exports/spool.jsonl`. From 0.7.3 on main, update with `git pull --ff-only` and `rer dev`; from a tag, run `git fetch --tags && git checkout v0.7.4` and `rer dev`. For a hosted installation, use `rer deploy` from the original deploying checkout. Keep the database, private settings, project keys and deployment receipt. This release adds 24 migrations after 0.7.3 (0077 to 0101, with no 0082), all additive, and has no breaking changes. Do not reset; import private archives only into an empty destination. The application now pins rer exactly to 0.2.96. This application release does not publish the Spool SDK.

### Known issues

- Cloudflare Email Sending is checked through setup validation and provider selection; this release's checks do not send live mail through Cloudflare.
- Before the first project is created, opening a missing project URL as the owner redirects to setup instead of showing a not-found page.
- Retained hosted archives still require the separate Managed-to-native release qualification. If a retained archive is refused with `schema_mismatch`, restore into the release you exported from.
- Retrying a cut-off hosted restore can be refused until its five-minute lease expires; wait before retrying.
- The Bugsnag, Rollbar and Sentry importers are checked against synthetic samples. Large imports are bounded to 2 MiB and 500 records, and a bigger set is refused rather than partly applied.
- The historical 0.6.0 record names 0.5.1 as its predecessor, but no `release-history/0.5.1.json` was retained. This release preserves the earlier records unchanged and does not invent the missing record.

Product screenshot: .github/assets/release/spool-issue-page-1600.png

## 28 October 2026 — membership status carried into contract cleanup

Main's TEAM-001 evidence now covers public-door membership and inherited riders. The clause remains partial pending ct's fresh judge. Main's Gap said status promotion and generated acceptance/count synchronization awaited a missing Lander-Regenerate command and absent contract-docs generator, and left generated acceptance and claims unchanged for the lander. Those mechanism claims are superseded on the cleanup branch: the generator and both Lander-Regenerate commands already exist, and the generated documents are synchronized here.

## 28 October 2026 — contract cleanup to the RER contract standard

CONTRACT.md was rewritten to the RER contract standard from main `9654729a3be89c2516c755c4a595e8dc4590aeb4`. Nothing was cut and no status was promoted; `docs/contract/COVERAGE.json` places every old sentence and `docs/contract/ID-MAP.json` maps every old id. `docs/contract/DONE-AUDIT.md` proves every point of every clause that was done.

- One-capability parts were split out: SDK-026 (user search, facets and identity visibility) and SDK-027 (end-user erasure) from SDK-008, SDK-028 (the release ordering rule) from SDK-009, FIND-003 (trends, dashboards and team reports) from FIND-002, and BILL-002 (published USD plans, checkout and invoices) from BILL-001.
- Spool's own erasure clause carried the id of Base's BASE-DATA-003 duty; it is now ERASE-001, which cites the duty it extends, and seed.json, tests, source comments and docs name the new id.
- Repeated acceptance conventions became door rules D-1 to D-6; real-world-only proof became Field proof register rows R-1 to R-20; restated Base duties were removed and cited, and the Shared duties table names each duty's delta clauses.
- Rulings moved to RULINGS.md (RL-1 and RL-2 from the contract; ct's RL-101 moved in verbatim); builder defaults awaiting ct moved to `docs/contract/adopted-defaults.md`; mechanism moved to the "Moved from CONTRACT.md" sections of docs/ALERT-DELIVERY.md, docs/OPERATOR-CORRECTIONS.md, docs/OWNER-ERASURE.md, docs/PROJECT-ERASURE.md, docs/SENTRY-RELEASES.md and docs/SHORT-IDS.md; the hand-written ACCEPTANCE.md is kept as `docs/contract/acceptance-before-cleanup.md`; docs/CLAIMS.md is generated from the Homepage claims table.
- The Agent surface was written: the triage engineer specialist, its class computation, tool table and SURFACE-001 to SURFACE-005.
- The carried-done audit demoted ERR-001, ERR-005, ERR-006, ERR-007, ERR-009, OPS-001, SDK-009, SDK-010, SDK-012, GROUP-001, REL-001 and AUDIT-001 to partial, and SDK-028 starts partial; each Gap names the outcome no cited test asserts and says what is asserted.
- Approval wording in agent, AI and alert clauses now names the company's policy or the held policy, so no step an agent takes waits for a person by default.

## 0.7.3 — 2026-10-27

Every evidence path that Spool's contract cites now ships in an installed copy of Spool, so a Managed install can check its contract without the repository's workflow files. The server-runtime SDK clause cites its test and source files instead of a CI workflow.

Setup offers Cloudflare Email Sending as a mail provider beside the existing choices. Choosing it asks for a Cloudflare API token and the Cloudflare account ID, and Spool sends through the Cloudflare mail adapter it already ships. Existing mail settings are unchanged.

Back up first: download a private archive in Settings, or stop local dev and run `rer export --output exports/spool.jsonl`. From 0.7.2 on main, update with `git pull --ff-only` and `rer dev`; from a tag, run `git fetch --tags && git checkout v0.7.3` and `rer dev`. For a hosted installation, use `rer deploy` from the original deploying checkout. Keep the database, private settings, project keys and deployment receipt. This patch adds no migrations, clause status changes or breaking changes after 0.7.2, and the application still pins rer exactly to 0.2.82. Nothing needs resetting; import private archives only into an empty destination. This application release does not publish the Spool SDK. The team, mobile, broader telemetry and live-provider boundaries in the 0.7.0 section remain.

### Known issues

- Cloudflare Email Sending is checked through setup validation and provider selection; this release's checks do not send live mail through Cloudflare.
- Before the first project is created, opening a missing project URL as the owner redirects to setup instead of showing a not-found page.
- Retained hosted archives still require the separate Managed-to-native release qualification. If a retained archive is refused with `schema_mismatch`, restore into the release you exported from.
- Retrying a cut-off hosted restore can be refused until its five-minute lease expires; wait before retrying.
- The historical 0.6.0 record names 0.5.1 as its predecessor, but no `release-history/0.5.1.json` was retained. This release preserves the earlier records unchanged and does not invent the missing record.

Product screenshot: .github/assets/release/spool-issue-page-1600.png

## 0.7.2 — 2026-10-26

Spool keeps issue lists, capture receipts, issue evidence, feedback and release regression packets current while you work and when you return to the tab. Existing evidence and selections stay usable during background reads. Assignment saves wait for the saved revision, and event navigation waits for the current event list.

Releases and source-map setup have direct links. Release details show build, SDK, commit and deployment facts, while grouping explanations and operator history are easier to read. Bulk resolution uses owner language. Signed-out project links lead to sign-in, and focus, small text, wrapped headings and long evidence identifiers are clearer on narrow screens.

The application pins rer exactly to 0.2.82, including the Platform-ledger import used when leaving Managed hosting for a native installation. Migration names and file hashes are matched against the checkout. Local private export and empty-destination restore now admit a complete Platform migration ledger without replaying its already-applied migrations. Ordinary native archives keep their existing migration path; setup and dev still refuse a Platform-ledger source rather than replay it.

Back up first: download a private archive in Settings, or stop local dev and run `rer export --output exports/spool.jsonl`. From 0.7.1 on main, update with `git pull --ff-only` and `rer dev`; from a tag, run `git fetch --tags && git checkout v0.7.2` and `rer dev`. For a hosted installation, use `rer deploy` from the original deploying checkout. Keep the database, private settings, project keys and deployment receipt. This patch adds no migrations, contract changes or breaking changes after 0.7.1. Nothing needs resetting; import private archives only into an empty destination. This application release does not publish the Spool SDK. The team, mobile, broader telemetry and live-provider boundaries in the 0.7.0 section remain.

### Known issues

- Before the first project is created, opening a missing project URL as the owner redirects to setup instead of showing a not-found page.
- A populated local Platform-ledger export and native restore is checked, including grouped events, an alert rule and a source map. Retained hosted archives still require the separate Managed-to-native release qualification. If a retained archive is refused with `schema_mismatch`, restore into the release you exported from.
- Retrying a cut-off hosted restore can be refused until its five-minute lease expires; wait before retrying.
- The historical 0.6.0 record names 0.5.1 as its predecessor, but no `release-history/0.5.1.json` was retained. This release preserves the earlier records unchanged and does not invent the missing record.

Product screenshot: .github/assets/release/spool-issue-page-1600.png

## 0.7.1 — 2026-10-24

This is the first published release after 0.6.0. Version 0.7.0 was tagged but never published: local preview refused the undeclared SDK asset written by the production build. Version 0.7.1 declares that generated output, so local preview and first run after the production build can reach readiness.

Back up first: download a private archive in Settings, or stop local dev and run `rer export --output exports/spool.jsonl`. On main, update with `git pull --ff-only` and `rer dev`; from an earlier tag, run `git fetch --tags && git checkout v0.7.1` and `rer dev`. For a hosted installation, use `rer deploy` from the original deploying checkout. Keep the database, private settings, project keys and deployment receipt. Upgrading from 0.6.0 applies the 15 migrations listed in the 0.7.0 section below; previously applied migrations stay unchanged. Do not reset or restore into a populated installation.

Everything owners get, the remaining product boundaries and the migration list are in the unchanged 0.7.0 section below. This patch adds no feature, clause or migration after 0.7.0 and keeps rer pinned to 0.2.80.

### Known issues

- Managed-to-native migration-ledger qualification remains held separately. If a retained archive is refused with `schema_mismatch`, restore into the release you exported from. No per-installation ledger conversion is included.
- Retrying a cut-off hosted restore can be refused until its five-minute lease expires; wait before retrying.
- The historical 0.6.0 record names 0.5.1 as its predecessor, but no `release-history/0.5.1.json` was retained. This release preserves the earlier records unchanged and does not invent the missing record.

## 0.7.0 — 2026-10-24

Back up first: download a private archive in Settings, or stop local dev and run `rer export --output exports/spool.jsonl`. Update an existing checkout with `git pull --ff-only` and `rer dev`; from an earlier tag, fetch tags and check out `v0.7.0`. For a hosted installation, use `rer deploy` from the original deploying checkout. Keep the database, private settings, project keys and deployment receipt. This update adds 15 migrations after 0.6.0; do not reset or restore into a populated installation.

### What an owner gets

- Issue short IDs and recorded commit and pull-request citations for release resolution, plus owner-reviewed, inert agent grouping proposals with explicit apply and undo.
- Expanded qualification of unmodified browser, Node, server-runtime and Electron SDK intake; a guided setup command and a per-key JavaScript loader. The contract keeps each runtime and capture boundary explicit.
- Bounded indexed source maps, larger individual maps, an optional project storage cap, and build publication checks. Source-map publication supports the documented bundler integrations.
- A hosted browser feedback dialog, observed release sessions, an explicit four-field identity policy, suspect-release judgments, retained-record reads, and optional cron and Slack connections. Their broader product and provider obligations remain partial.
- Owner retention policies, legal holds and a review inbox, with scheduled expiry and restored-history safeguards. Holds pause expiry; they never prevent owner erasure.
- The published rer 0.2.80 package, current command diagnostics and the repaired Slack destination refresh behavior. No product requirement or assessment changes in this release round: 25 done, 36 partial and 21 missing of 82.

### Not in this release

- Full team membership and permissions, mobile crash SDKs, traces and replays, Bugsnag or Rollbar compatibility, and completed Sentry migration or feature parity.
- Live Slack or Uptime provider certification, automated production repair acceptance, and the larger event-volume targets still marked partial in the contract.
- A new npm publication of the Spool SDK. This application release does not publish that package.

### Known issues

- Managed-to-native migration-ledger qualification remains held separately. If a retained archive is refused with `schema_mismatch`, restore into the release you exported from. No per-installation ledger conversion is included.
- Retrying a cut-off hosted restore can be refused until its five-minute lease expires; wait before retrying.
- The historical 0.6.0 record names 0.5.1 as its predecessor, but no `release-history/0.5.1.json` was retained. This release preserves the 0.6.0 record unchanged and does not invent the missing earlier record.

### Migrations

Only additions since 0.6.0: `0057_grouping_proposals`, `0058_alert_delivery`, `0059_short_ids_commit_citations`, `0060_sentry_cli`, `0061_loader_settings`, `0067_artifact_storage`, `0068_artifact_build_sets`, `0069_checkin_routes`, `0070_suspect_decisions`, `0071_slack_destinations`, `0072_release_sessions`, `0073_identity_policy`, `0074_retention_policy`, `0075_retention_schedule` and `0076_review_inbox`. Previously applied migration files are unchanged.

## 0.6.0 — 2026-10-20

Back up first: export a private archive before updating (Settings → **Download private archive**, or stop local dev and run `rer export --output exports/spool.rer`). In a checkout of `main`, run `git pull` and `rer dev`; in a checkout of an earlier tag, run `git fetch --tags && git checkout v0.6.0` and `rer dev`. For a hosted installation, run `rer deploy` from the original deploying checkout. This release adds three migrations (`0054` through `0056`, 56 in total), which `rer dev` and `rer deploy` apply; keep the existing database, private settings, project keys and deployment receipts, and do not reset or restore into the populated installation.

### What an owner gets

- **Resolve in the next release or a named release (SDK-009).** The issue page and bulk triage offer **Plain · next accepted event**, **In current release**, **In next release** and **In a named release**. Next release freezes the latest release under the project's ordering rule and reopens only above it; a named release reopens at that release or later; an older-release event never reopens either. A Sentry event without a dist is now kept apart from one that sends the literal dist `sentry-no-dist`, and repeats with no release after a release resolution are counted on the issue without reopening it ([Sentry releases](docs/SENTRY-RELEASES.md)).
- **Needs attention and an alternate destination (ALERT-004).** **Alerts → Needs attention** lists every alert send pending for five minutes, every alert open and unacknowledged for 24 hours, every passed deployment deadline and every expired fix lease, with its attempts and one audit fact each. A project can name one existing destination as its alternate (default **No alternate**); it gets one notice per item, and a failed alternate notice is shown but never sends another. A send whose outcome is unknown needs your explicit reconciliation or resend. Restored history never sends.
- **Fuller Sentry events (SDK-010).** Admitted Sentry SDK events keep the whole exception chain and exception groups, full frames with SDK-sent source context and local variables (secret-named variables masked), tags, contexts, message events and the request URL, method and allowed headers. Query strings keep their diagnostic parameters after scrubbing. Each event names what it excludes: user identity and request cookies, bodies and environment are not captured yet.
- **Archives without audit history restore.** An archive whose safe audit payload is empty (an installation with rows but no recorded audit facts, such as a database RER Platform migrated and filled) now restores, with no carried facts. A truncated or garbled payload is still refused as `invalid_safe_audit_archive`, and nothing is restored.
- **0.5.1 archives restore into 0.6.0.** This release's gate found that every archive written by 0.5.1 was refused by `rer import` with `schema_mismatch`, because the three new migrations add no archived table and only the newest was recorded. Fixed before release (`94d607d`).
- **Large Sentry imports and Business cutover (rer 0.2.72).** The application pins rer 0.2.72, with every Base copy refreshed from it. The import door creates multi-megabyte imports in bounded steps, so a 150-issue (1.4 MB) organization import no longer exceeds one import request. Erasing an imported project also withdraws the import tool's archived exports. RER Business installations gain a read-only, RER-signed cutover status read (`POST /api/rer/cutover-status`).

### This release's gate

Gated on `94d607d` (main `77b289b` plus this release's restore fix, rer 0.2.72): on a pristine checkout `pnpm install --frozen-lockfile` and `rer check --profile first-party` passed every clause, SC-13 included. Locally at 1440 and 390, an owner created a project from `/setup`, the documented Node SDK (`@just-every/spool/node`, published 0.1.0) sent a real thrown error twice into one grouped issue, the alert feed showed the new-issue alert, the owner resolved it, and the same error in the next release reopened it as "Regressed in web@1.1.0" with a regression alert. The same loop ran on a fresh Cloudflare deployment with SendGrid: emailed sign-in, a delivered new-issue alert email whose link opened the issue, and a delivered regression email. A populated 0.5.1 installation (all three key kinds, releases, a private map, open, resolved and suppressed issues, grouping rules, inbound filters, an alert rule and RER Platform's `rer_migrations` ledger) upgraded in place with `rer dev`: `0054` through `0056` applied, every row of every table was kept, its 0.5.1 ingest key still authenticated and its 0.5.1 inbound filter still applied. Two `rer export` archives written by 0.5.1 from databases carrying that ledger, one populated and one with an empty safe audit payload, restored with `rer import` into fresh installations with every carried row and audit fact.

### Not in this release

- **Homepage claims still ahead of the code:** "alternative to Sentry, Bugsnag and Rollbar": Sentry intake and import are bounded (below) and there is no Bugsnag or Rollbar import or SDK compatibility. "Export everything to one file": archives refuse a project above 10,000 events or 20 maps, exclude alert email destinations (restored alert rules are disabled), deployment callbacks and notices, follow-up queues and attempts, and the import door and its journal. "Node 22 and pnpm are all you need. Setup asks for your email": rer supplies pnpm and the pinned Node, and first `rer dev` chooses a local owner without asking. "Every feature, on your own computer": local development suppresses all mail, so sign-in, alert, deadline and alternate-destination email need a hosted installation with a mail provider.
- SDK-010 was qualified with unmodified Node and browser SDKs and constructed Python and Java envelopes; unmodified Python and Java SDK runs (SDK-001) are not done. Sessions, traces, replays and the other Sentry item types stay unsupported (SDK-005, SDK-007).
- Needs attention is qualified with test receivers at the network edge; no real chat, paging or ticket channel is certified. The owner is the accountable and alternate operator until project roles (TEAM-001).
- Release resolution from commits and pull requests (TEAM-004) and unmodified `sentry-cli` or build-plugin registration (SRC-003) are not implemented; deployment history still takes no repository read-back (SRC-002).
- Sentry intake stays bounded: no Brotli or zstd, no streaming size limits beyond the current 256 KiB compressed and 1 MiB expanded, and user identity diagnostics remain partial (SDK-008, SDK-011).
- The Sentry importer is qualified with synthetic fixtures only; a real organization export has not been reconciled. No feature parity or completed migration is claimed.
- Self-hosted `rer deploy` declares no import-door trust bindings (`RER_OWNER_CLAIM_*`), so Business grants and the cutover read stay unavailable there.
- Per-project limits are unchanged: 120 outcomes a minute, 10,000 retained events, 20 flat source maps of 256 KiB; indexed maps and `sourceRoot` are not supported.
- Hosted project erasure timing on D1 is not measured.
- SDK 0.2.0 remains owner-held and unpublished; `npm install @just-every/spool` resolves to 0.1.0. The app release does not publish the SDK.

### Known issues

- **Retrying a cut-off hosted restore at once is refused for up to five minutes.** Right after a hosted restore is cut off, a retry can answer `Storage operation not confirmed` and then `import_running` until the cut-off restore's lease lapses (five minutes after its last activity); the page does not show that time. Wait, then restore again; it completes. The `/setup` error also offers an unrelated "Sign in again".
- Imported issues carry no "imported" label in the issue list; the issue page marks them "Imported historical evidence".
- The Sentry SDK's default deduplication drops an identical exception repeated within one process, so a single run reports it once; separate runs group into the same issue.

### Migrations

Three: `0054_release_resolution_dist.sql` (rebuilds `issue_resolutions` with the next and named resolution modes, keeping every row, and marks retained Sentry events that arrived with no dist as `[sentry:no-dist]`), `0055_follow_up.sql` (alternate destinations, Needs attention items, notices and their audit links; existing alerts are recorded as local feed history) and `0056_import_door_archives.sql` (the import door's archive tables, which private archives exclude). Upgrading from 0.5.1 applies these three; upgrades from earlier releases also apply the migrations listed under those releases below.

## 0.5.1 — 2026-10-19

Back up first: export a private archive before updating (Settings → **Download private archive**, or stop local dev and run `rer export --output exports/spool.rer`). In a checkout of `main`, run `git pull` and `rer dev`; in a checkout of an earlier tag, run `git fetch --tags && git checkout v0.5.1` and `rer dev`. For a hosted installation, run `rer deploy` from the original deploying checkout. This release adds five additive migrations (`0049` through `0053`, 53 in total), which `rer dev` and `rer deploy` apply; keep the existing database, private settings, project keys and deployment receipts, and do not reset or restore into the populated installation.

### What an owner gets

- **An interrupted hosted restore no longer blocks the installation.** 0.5.0's known issue is fixed: a restore cut off mid-way (tab closed, connection dropped) now holds a five-minute inactivity lease instead of a permanent claim. Until it lapses another restore answers `import_running` with the time it becomes abortable; after that the next restore from `/setup` discards the stale staging and completes. No remove and redeploy is needed (rer 0.2.69, Base portability import lease).
- **Deployment history (REL-001).** A deploy key or the owner can record a deployment's start, progress with exposure percentage, success, failure and rollback per environment, with its build, repository, commit and the ordered included commits, through `POST /api/projects/<project>/deployments` and its callbacks. Retried callbacks are idempotent and a changed retry is refused. A start that passes its owner-supplied deadline is marked timed out and sends one notice to the named email destination. **Releases → Deployment history** shows each deployment's steps. Commit ancestry is what CI recorded; Spool does not read the repository to confirm it ([Sentry releases](docs/SENTRY-RELEASES.md)).
- **Action audit (AUDIT-001).** Every change Spool makes (owner triage and settings, deploy-key and ingest writes, run tokens, erasure, notifications, archive exports and restores) now commits one attributed, privacy-safe fact in the same database transaction: who or which service (as a permanent alias), what, on which subject, when and the outcome. Denied, stale or failed attempts record their real outcome and never claim completion. **Settings → Organization audit** pages through it and exports JSON or CSV. Private archives carry the safe history and restore appends it; erasing an actor or project removes the alias links and leaves earlier facts as they were.
- **Scrubbing keeps identifiers whole.** UUIDs and W3C trace ids whose last groups are all digits were partly replaced with `[number]` by the card-number scrub; they are now read whole first.
- The application pins rer 0.2.69, with Base portability, import-kit door, Lobby, run-site and one-click sign-in copies refreshed from it. Retained archives that carry RER Platform's `rer_migrations` ledger are placed by that ledger.
- Releases: uploading a source map right after registering a release no longer races the registration on the Releases page.

### This release's gate

Gated on main at `86d2ad2`: a populated 0.5.0 installation upgraded in place applied `0049` through `0053` and kept every row (its 0.5.0 ingest key and inbound filter still applied); a 0.5.0 `rer export` archive of a database carrying RER Platform's `rer_migrations` ledger restored into a fresh installation with every table identical except the documented disabled alert rule; the README one-line install ran a separate browser app with the published SDK and the Sentry SDK side by side (mapped source, scrubbing with UUIDs kept whole, evidence packet, resolve then regression in a later release, read-only agent key, deployment history, organization audit, archive restored into a fresh copy) at 1440 and 390; and the same jobs ran on a fresh Cloudflare deployment with an emailed sign-in and a delivered new-issue alert email. The hosted backup restored after remove and redeploy, and a hosted restore cut off six seconds in was refused with `import_running` while its lease held, then the next restore completed without a redeploy.

### Not in this release

- **Homepage claims still ahead of the code:** "alternative to Sentry, Bugsnag and Rollbar": Sentry intake and import are bounded (below) and there is no Bugsnag or Rollbar import or SDK compatibility. "Export everything to one file": archives refuse a project above 10,000 events or 20 maps, exclude alert email destinations (restored alert rules are disabled), deployment callbacks and notices (restored deployment history is read-only) and the import door and its journal. "Node 22 and pnpm are all you need. Setup asks for your email": rer supplies pnpm and the pinned Node, and first `rer dev` chooses a local owner without asking. "Every feature, on your own computer": local development suppresses all mail, so sign-in, alert and deployment-timeout email need a hosted installation with a mail provider.
- Deployment history takes no repository read-back (SRC-002) and no unmodified `sentry-cli` or build-plugin registration (SRC-003); member deployment authority waits for project roles (TEAM-001).
- The audit covers Spool's own writes; Base-owned operator-auth and import-kit writes are attributed by their request observation, not inside Base's transaction. There is no organization-wide audit yet.
- Project roles (TEAM-001) are not implemented; the owner acts as maintainer for grouping rules and filters.
- Sentry intake stays bounded: no Brotli or zstd, no streaming size limits beyond the current 256 KiB compressed and 1 MiB expanded, and user identity diagnostics remain partial (SDK-008, SDK-011).
- The Sentry importer is qualified with synthetic fixtures only; a real organization export has not been reconciled. No feature parity or completed migration is claimed.
- Self-hosted `rer deploy` declares no import-door trust bindings (`RER_OWNER_CLAIM_*`), so Business grants stay unavailable there.
- Per-project limits are unchanged: 120 outcomes a minute, 10,000 retained events, 20 flat source maps of 256 KiB; indexed maps and `sourceRoot` are not supported.
- Hosted project erasure timing on D1 is not measured.
- SDK 0.2.0 remains owner-held and unpublished; `npm install @just-every/spool` resolves to 0.1.0. The app release does not publish the SDK.

### Known issues

- **Retrying a cut-off hosted restore at once is refused for up to five minutes.** Right after a hosted restore is cut off, a retry can answer `Storage operation not confirmed` and then `import_running` until the cut-off restore's lease lapses (five minutes after its last activity); the page does not show that time. Wait, then restore again; it completes. The `/setup` error also offers an unrelated "Sign in again".
- Imported issues carry no "imported" label in the issue list; the issue page marks them "Imported historical evidence".
- The Sentry SDK's default deduplication drops an identical exception repeated within one process, so a single run reports it once; separate runs group into the same issue.

### Migrations

Five: `0049_deployment_history.sql` (deployment runs, steps, notices and actor labels), `0050_release_order_keys.sql` (clears the old cached release-ordering keys, which are recomputed on read), `0051_safe_audit.sql` (the append-only audit tables), `0052_release_order_cache.sql` (a separate table for those derived keys) and `0053_audit_transactions.sql` (the per-transaction audit context, and value-free legacy facts written once for journal rows that existed before the upgrade). No existing row is removed or rewritten except the cleared derived keys. Upgrading from 0.5.0 applies these five; upgrades from earlier releases also apply the migrations listed under those releases below.

## 0.5.0 — 2026-10-19

Back up first: export a private archive before updating (Settings → **Download private archive**, or stop local dev and run `rer export --output exports/spool.rer`). In a checkout of `main`, run `git pull` and `rer dev`; in a checkout of an earlier tag, run `git fetch --tags && git checkout v0.5.0` and `rer dev`. For a hosted installation, run `rer deploy` from the original deploying checkout. This release adds no migrations (48 total), so nothing changes in the database; keep the existing database, private settings, project keys and deployment receipts, and do not reset or restore into the populated installation.

### What an owner gets

- **Inbound filters cover every accepted kind of report.** Settings → **Inbound filters** now apply before every category Spool accepts, not only errors. Allowed domains (Origin/Referer) are checked for every request; trusted IP, crawler, legacy-browser and localhost checks also apply to Sentry feedback and client reports; error-only rules (messages, browser extensions, hydration and chunk-load errors) stay on errors. Filter counts match what unmodified Sentry browser and Node SDKs actually send, including their automatic client reports, and Settings names the fields a category does not carry ([inbound filters](docs/INBOUND-FILTERS.md)).
- **Grouping rules for native JavaScript, Python and Go errors.** Project Settings previews stack and fingerprint rules across every retained event and saves them as immutable versions for later native and Sentry intake. Each event explains its grouping from the exact rule version it was admitted under, and library frames collapse in the event view. From an issue, split selected occurrences into a new issue or merge them into another, with a preview, an audit entry and undo; original membership is kept. Saving rules never moves existing occurrences ([grouping rules](docs/GROUPING-RULES.md)).
- **Sturdier Sentry intake.** Deflate-encoded envelopes are accepted beside gzip; an unsupported encoding returns 415 naming it and is counted; a malformed event item inside a correctly framed envelope is counted as `invalid_item` while the valid errors beside it are still admitted.
- **Business imports open at the owner's first claim on RER Business installations.** An installation RER provisions for an approved Business plan carries `RER_IMPORT_DOOR=on` with its owner-claim trust bindings; there the owner's first claim opens the Business import door, and a door the owner later turns off stays off. Self-hosted `rer deploy` never sets the variable, so nothing changes on your own Cloudflare account. The door also accepts RER's Business export namespace `sentry`.
- The application pins rer 0.2.66, with refreshed Base import-door and owner-claim copies.
- `rer deploy --dry-run` without Cloudflare credentials now builds and then stops with exit 3, naming every input a real deploy still needs (rer's behaviour since 0.2.58); with the credentials it also checks the target's secret bindings. The guides describe this.

### This release's gate

Run on `main` at `e43ae42` before this record was written, at 1440 and 390. Locally, a fresh one-line `npx -y @runeditrun/rer dev just-every/run-spool` install created a project from `/setup` and received **Send test error**. A separate browser app on its own origin, using the published `@just-every/spool` 0.1.0 beside the Sentry browser SDK, threw a real TypeError in Chromium: Spool mapped the minified frame to `src/account.ts:42` through maps uploaded with `npx spool-sourcemaps`, while the Sentry SDK's copy reached a second project. Resolving the issue and shipping the next release reopened it as "Regressed in shop@1.1.0". A Node error carrying an email, a password and a token was stored scrubbed, with no raw value anywhere in the database. The evidence packet downloaded; a read-only agent key read issues and packets through `spool-agent` and was refused every write, the other project and the archive; the Settings archive restored into a fresh installation from `/setup` with both projects, the regression and the mapped stack. A populated 0.4.0 installation (all three key kinds, releases, a private map, native and Sentry SDK events, resolved and suppressed issues, grouping rules, inbound filters, an alert rule and a platform migration ledger) was upgraded to this commit with `rer dev`: every row of every table was kept, its 0.4.0 keys still ingested and its 0.4.0 inbound filter still applied. A `rer export` archive written by 0.4.0 from that database restored with `rer import` into a fresh installation of this commit. Hosted, a fresh `rer deploy` to Cloudflare with SendGrid signed the owner in by an emailed link; the same app jobs ran against it; the new-issue alert email reached a real mailbox and its link opened the issue; then a Settings backup, `rer deploy --remove`, a fresh `rer deploy` and a restore from `/setup` brought the projects and issues back. These are the only acceptance claims of this release.

### Not in this release

- **Homepage claims still ahead of the code:** "alternative to Sentry, Bugsnag and Rollbar": Sentry intake and import are bounded (below) and there is no Bugsnag or Rollbar import or SDK compatibility. "Export everything to one file": archives refuse a project above 10,000 events or 20 maps, exclude alert email destinations (restored alert rules are disabled) and exclude the import door and its journal. "Node 22 and pnpm are all you need. Setup asks for your email": rer supplies pnpm and the pinned Node, and first `rer dev` chooses a local owner without asking. "Every feature, on your own computer": local development suppresses all mail, so sign-in and alert email need a hosted installation with a mail provider.
- Project roles (TEAM-001) are not implemented; the owner acts as maintainer for grouping rules and filters.
- Sentry intake stays bounded: no Brotli or zstd, no streaming size limits beyond the current 256 KiB compressed and 1 MiB expanded, and user identity diagnostics remain partial (SDK-008, SDK-011).
- The Sentry importer is qualified with synthetic fixtures only; a real organization export has not been reconciled. No feature parity or completed migration is claimed.
- Self-hosted `rer deploy` declares no import-door trust bindings (`RER_OWNER_CLAIM_*`), so Business grants stay unavailable there; the owner's importer uses the door without them.
- Per-project limits are unchanged: 120 outcomes a minute, 10,000 retained events, 20 flat source maps of 256 KiB; indexed maps and `sourceRoot` are not supported.
- Hosted project erasure timing on D1 is not measured.
- SDK 0.2.0 remains owner-held and unpublished; `npm install @just-every/spool` resolves to 0.1.0. The app release does not publish the SDK.

### Known issues

- **An interrupted hosted restore blocks later restores.** If the browser tab closes or the connection drops while `/setup` is restoring an archive into a hosted installation, the unfinished restore stays registered and every later restore is refused with `import_running` (the page also offers an unrelated "Sign in again"). The installation is still empty, so recover by running `rer deploy --remove --yes` and `rer deploy` from the deploying checkout, then restore again and keep the page open until the workbench appears.
- Imported issues carry no "imported" label in the issue list; the issue page marks them "Imported historical evidence".
- The Sentry SDK's default deduplication drops an identical exception repeated within one process, so a single run reports it once; separate runs group into the same issue.

### Migrations

None. The database stays at 48 migrations (`migrations/core/0001` through `0048_import_door_scopes.sql`); upgrading from 0.4.0 applies nothing. Upgrades from earlier releases apply the migrations listed under those releases below.

## 0.4.0 — 2026-10-19

Back up first: export a private archive before updating (Settings → **Download private archive**, or stop local dev and run `rer export --output exports/spool.rer`). Then run `git pull` and `rer dev` in the existing checkout, or `rer deploy` from the original deploying checkout for a hosted installation. Keep the existing database, private settings, project keys and deployment receipts; do not reset or restore into the populated installation.

### What an owner gets

- **One import door for Sentry history.** The owner's importer, `scripts/sentry-import.mjs`, now runs through Base import-kit's import door at `/api/operator/import/*` with the owner session: `dry-run` uploads the owner-generated `spool-sentry-org-export` bundle and returns a plan with its fingerprint, counts and rejections; `apply` needs that reviewed fingerprint; `reconcile` re-derives every source ID's disposition; `undo` reverses newest first. Business grants use the same pipeline, so Settings → **Business imports** lists the owner's own imports ("approved by") beside Business ones, each with Undo. Each Sentry organization is one door namespace, `sentry-org:<slug>`; a newer bundle of an imported organization is a reviewed catch-up (`--catchup`). Imported projects and issues sit beside new errors and stay inert. See [Switching from Sentry](docs/SENTRY-SWITCHING.md).
- **Older archives restore into a fresh installation.** Private archives written by earlier releases, including CLI exports that carry platform bookkeeping, restore into an empty 0.4.0 installation from `/setup` or with `rer import`.
- **Project erasure is an accepted job.** Confirming erasure returns at once with a durable job; the panel follows its bounded steps, leaving the page does not cancel it, and only **Project erased** marks completion ([project erasure](docs/PROJECT-ERASURE.md)).
- The application pins rer 0.2.61, with refreshed Base portability, import-kit, owner-claim and operator-auth copies. Door fixes from Base: erasure covers door rows, failed applies end `failed`, a namespace allow-list, a permanent door key and a per-request statement budget.

### This release's gate

Run on `main` at `8b81bef` before this record was written. Locally (1440 and 390): a v0.3.1 install with a resolved issue was upgraded with `git pull` and `rer dev`; migrations 0044–0048 applied and the project, issue and its resolved state were kept. On that upgraded install the repository's synthetic Sentry export (`tests/fixtures/sentry/organization.json`) moved in through the import door with `scripts/sentry-import.mjs` dry run, apply and reconcile, and Settings → **Business imports** listed it as approved by the owner. An unmodified `@sentry/node` 11.6.0 app with only its DSN changed sent errors that grouped into one issue beside the imported one; the new issue was resolved, the imported one suppressed, and the alert feed showed the new-issue alert. A browser archive and a `rer export` archive, each made by v0.3.1, restored into fresh installations of this head (from `/setup` and with `rer import`) with their project and issue. Hosted, a fresh `rer deploy` to Cloudflare with SendGrid signed the owner in by an emailed link, took the same export through the import door, grouped the same Sentry-SDK errors beside it, delivered the new-issue alert email to a real mailbox with a working issue link, and resolved and suppressed the two issues. These are the only acceptance claims of this release.

### Not in this release

- **Homepage claims still ahead of the code:** "alternative to Sentry, Bugsnag and Rollbar" — Sentry intake and import are bounded (below) and there is no Bugsnag or Rollbar import or SDK compatibility; "Export everything to one file" — archives refuse a project above 10,000 events or 20 maps and exclude the import door and its journal, so undo and reconciliation stay on the installation that ran the import; "Node 22 and pnpm are all you need. Setup asks for your email" — rer supplies pnpm and the pinned Node, and first `rer dev` chooses a local owner without asking; "Every feature, on your own computer" — local development suppresses all mail, so sign-in and alert email need a hosted installation with a mail provider.
- The Sentry importer is qualified with synthetic fixtures only; a real organization export has not been reconciled. No feature parity or completed migration is claimed.
- Self-hosted `rer deploy` declares no import-door trust bindings (`RER_OWNER_CLAIM_*`), so Business grants stay unavailable there; the owner's importer uses the door without them.
- Per-project limits are unchanged: 120 outcomes a minute, 10,000 retained events, 20 flat source maps of 256 KiB; indexed maps and `sourceRoot` are not supported. GROUP-001 and SDK-009 remain partial as recorded for 0.3.1.
- Hosted project erasure timing on D1 is not measured.
- SDK 0.2.0 remains owner-held and unpublished; `npm install @just-every/spool` resolves to 0.1.0. The app release does not publish the SDK.

### Known issues

- Imported issues carry no "imported" label in the issue list; the issue page marks them "Imported historical evidence".
- The Sentry SDK's default deduplication drops an identical exception repeated within one process, so a single run reports it once; separate runs group into the same issue.

### Migrations

Additive, applied automatically: `migrations/core/0044_import_preparation_steps.sql`, `0045_import_custody_replace.sql`, `0046_import_erasure_progress.sql`, `0047_import_door_apply_failures.sql`, `0048_import_door_scopes.sql` (48 total). Jobs created by the owner-session importer before the door keep `read`, `originals`, `resume` and `undo`; the old `/api/imports/sentry/plan` and `/apply` routes are gone.

## 0.3.1 — 2026-10-18

- Rephrase the Sentry non-goal for the RunEditRun Site import: organization import has been exercised with synthetic fixtures only, and owner-export qualification is pending. The importer, its qualification limits and the Site claim guard are unchanged.
- Add previewed project stack and fingerprint rules for later Sentry intake, immutable admission policy snapshots and grouping explanations. Rules and snapshots survive private archive restore; existing occurrences are not regrouped. This is partial GROUP-001; see [grouping rules](docs/GROUPING-RULES.md) for remaining gaps.
- Accept Sentry events without a release, auto-create optional releases, preview release ordering and strict-registration policies, and support plain resolution on the next accepted unsuppressed event. Fence bulk resolution previews and preserve independent release-resolution boundaries, including in sliced private archives (SDK-009 through `72cc548`). This is partial SDK-009; see [Sentry release identity](docs/SENTRY-RELEASES.md) for remaining gaps.
- Align select chevrons 14 px from the border and dim them when disabled.
- Set the measured verification disk floor to 4 GiB (`822cd55`); preserve historical archive fixtures at their original schema.

Export a private archive before updating from 0.3.0. In the existing checkout, run `git pull`, then `rer dev` locally or `rer deploy` from the original deploying checkout. Keep the existing database, private settings, project keys and deployment receipts; do not reset or restore into the populated installation. Additive migrations `0042_grouping_rules.sql` and `0043_sentry_releases.sql` apply automatically (43 total). Earlier upgrade instructions remain below. The app still pins rer 0.2.49 and does not publish SDK 0.2.0. This release does not extend the hosted or importer qualification recorded for 0.3.0.

## 0.3.0 — 2026-10-18

Back up first: export a private archive before updating (Settings → **Download private archive**, or stop local dev and run `rer export`). Then run `git pull` and `rer dev` in the existing checkout, or `rer deploy` from the original deploying checkout for a hosted installation. Keep the existing database; no reset or restore is needed.

### What an owner gets

- **Bring Sentry history in through the import door.** Settings → **Business imports** turns on Base's grant-authorised import door (off by default). A signed upload of an owner-generated `spool-sentry-org-export` bundle is planned, applied against the reviewed fingerprint, reconciled and undoable; the Settings row lists each import with who approved it and its fingerprint. Imported projects, releases and issues sit beside new errors in the same project, carry scrubbed text and stay inert: no alerts, keys or sessions are created. Create an ingest key and DSN for the imported project and new errors land next to its history. The owner-session importer `scripts/sentry-import.mjs` remains documented in [Switching from Sentry](docs/SENTRY-SWITCHING.md).
- **Search and export every retained issue** with field queries (`environment:`, `error.type:`, `release:latest`, `before:`/`after:`), and download matching results as JSON or CSV ([search](docs/INVESTIGATION.md)).
- **Bulk triage with preview:** select issues on a page, preview, then acknowledge, resolve in the current release or reopen them atomically ([bulk triage](docs/BULK-TRIAGE.md)).
- **Read every retained event of an issue,** including complete Sentry exception chains, with tag summaries and previous/next navigation ([event investigation](docs/EVENT-INVESTIGATION.md)).
- **Inbound filters** for browser extensions, crawlers, legacy browsers, localhost, IP ranges, message patterns, releases and environments, applied before grouping, alerts and usage ([inbound filters](docs/INBOUND-FILTERS.md)).
- **Sentry text feedback** from `captureFeedback` and `user_report`, reviewed privately with durable withdrawal ([feedback](docs/FEEDBACK.md)).
- **SDK discard reports:** Sentry `client_report` quantities show in Capture receipts and repair evidence, separate from accepted events ([discard reports](docs/CLIENT-REPORTS.md)).
- **Recorded repository source:** stack frames link to the exact repository revision a release's deployment manifest records ([repository source](docs/REPOSITORY-SOURCE.md)).
- **Alert email destinations managed from Alerts → Rules,** with a test send; alert emails and the delivery log open the selected issue.
- Capture's source-map setup is self-contained on the page; issue results stay visible while they refresh; GitHub preview effects are declared for fix branches.

### This release's gate

Run on `main` at `ffdd4991` before this record was written. Locally (1440 and 390), a v0.2.0 install with a resolved issue was upgraded with `git pull` and `rer dev`: migrations 0037–0041 applied and the project, issue and its triage state were kept. The repository's synthetic Sentry export (`tests/fixtures/sentry/organization.json`) moved in through the import door, an unmodified `@sentry/node` 11.6.0 app with only its DSN changed sent errors that grouped into one issue beside the imported one, the new issue was resolved and the imported one suppressed, and the alert feed showed the new-issue alert. Hosted, a fresh `rer deploy` to Cloudflare with SendGrid signed the owner in by an emailed link, took the same export through the owner-session importer, grouped the same Sentry-SDK errors beside it, delivered the new-issue alert email to a real mailbox with a working issue link, and resolved and suppressed the two issues. These are the only acceptance claims of this release.

### Not in this release

- **Homepage claims still ahead of the code:** "alternative to Sentry, Bugsnag and Rollbar" — Sentry intake and import are bounded (below) and there is no Bugsnag or Rollbar import or SDK compatibility; "Export everything to one file" — archives refuse a project above 10,000 events or 20 maps and exclude the import journal; "Node 22 and pnpm are all you need" — rer now supplies pnpm and the pinned Node.
- The Sentry importer is qualified with synthetic fixtures only; a real organization export has not been reconciled. No feature parity or completed migration is claimed.
- Self-hosted `rer deploy` declares no import-door trust bindings (`RER_OWNER_CLAIM_*`), so a self-hosted installation shows the door as needing configuration; the door is for installations that carry those bindings, such as RER Managed.
- Per-project limits are unchanged: 120 outcomes a minute, 10,000 retained events, 20 flat source maps of 256 KiB; indexed maps and `sourceRoot` are not supported. The contract's GOV-003 and SRC-004 carry the larger targets.
- SDK 0.2.0 remains owner-held and unpublished; `npm install @just-every/spool` resolves to 0.1.0. The app release does not publish the SDK.
- The application pins rer 0.2.49.

### Known issues

- Imported issues carry no "imported" label in the issue list; the issue page marks them "Imported historical evidence".

### Migrations

Additive, applied automatically: `migrations/core/0037_alert_destinations.sql`, `0038_investigation_indexes.sql`, `0039_inbound_filters.sql`, `0040_feedback.sql`, `0041_business_import_door.sql` (41 total).

### Carried from the untagged 0.2.1 record (16 October)

- Keep local development mail silent and open the owner through the private `RER_OPEN` entry. Remove captured-mail pages and preserve native hosted sign-in and erasure checks.
- Adopt rer 0.2.24 with its matching Base records, bounded archive I/O and resumable import custody helpers; keep the populated demo work and its runtime-only sender configuration.
- Keep push verification sharded within its time budget; run the slower public command journey on release tags and nightly. Fix the owner-erasure test runtime’s transport-port race.
- This is a compatibility and security patch over 0.2.0, with no product migrations or contract changes. Export before updating, preserve the existing installation and restart with `rer dev`. SDK 0.2.0 remains unpublished.
- Product screenshot: [Cedar Dispatch issues at 1440](.github/assets/release/spool-0.2.1-issues-1440.png), captured from the current local app with synthetic business data and real SDK ingestion.

- Mark credential fixtures and examples explicitly synthetic so hosted source checks accept them.

- Pin rer 0.2.23 and adopt Base's Worker-compatible Managed mail transport and relay headers; remove the local redirect shim. Prefill owner sign-in from `login_hint` using Base's email policy and explain unavailable mail in plain language. Clarify deploy, sign-in, capture and release documentation after the passing stranger journey.

- Pin rer 0.2.22 and support Base's `rer` mail adapter for RER Managed sign-in and alerts. RER supplies and hides the mail settings, with no provider account or copied key; Free and Assisted self-hosting provider choices remain unchanged.

- Fix local capture and source-map uploads with dev-created project keys, including Capture test exception; keep owner and agent access gated and refuse dev grants on hosted installations. Pin rer 0.2.22, document dev v2 and private agent setup, and explain that restored installations require fresh project keys.
- Fix-branch grants now accept a minted GitHub token only when GitHub reports its repositories as exactly the granted one (case-insensitive); a missing, empty, wider or different list revokes the token unused and refuses with a plain reason.
- The reproducer button reads "Record reproducer" with the occurrence id beside it, and Spool's sample error no longer offers the form. The release form leads with name and build; the deployment manifest and server (Go/Python) path-mapping fields sit under an optional section.

## 0.2.0 — 2026-10-15

- Reproduce supported mapped JavaScript failures in an isolated local sandbox, propose a GitHub fix branch under an explicit expiring grant, and measure rollout with affected-client and flow reports. Missing coverage remains inconclusive; exposure signals require the unpublished SDK 0.2.0.
- Accept bounded native and Sentry Python/Go exception evidence and the documented OTLP/HTTP JSON error-log profile. Python/Go source evidence does not enable JavaScript source maps or sandbox execution; traces and metrics remain unsupported.
- Add occurrence split/merge previews, guarded correction undo, operator-label assignment, literal suppression policies and release/environment deployment manifests.
- Add owner self-erasure after a verified successor handoff, with explicit attribution holds and restore fences; preserve owner-only project erasure and its external-copy limits.
- Add a private, one-use owner sign-in link through `rer signin` for the original hosted deploying checkout when mail is unavailable.
- Keep issue grouping stable across recognized JavaScript bundle content hashes while preserving distinct named files and original occurrence provenance.
- Keep exposure storage available at capacity by evicting the oldest rows and reporting the eviction. Manual retention removes exposure by its last report; discarded denominators keep measurement inconclusive.
- Explain first-run dev-key scope and the ordinary-sign-in steps needed to connect external apps, builds and agents.

### Upgrade from 0.1.0

Stop local dev with `rer dev --stop` and export a private archive before updating. In the existing checkout, run `git pull`, then `rer dev` for local use. For hosted use, retain the original deploying checkout, its private deployment receipt and account settings, then run `rer deploy` after updating it. Additive migrations `migrations/core/0020_dependencies.sql` through `migrations/core/0036_owner_signin.sql` apply automatically (17 new migrations, 36 total). Existing evidence, triage states and project keys are preserved. Keep the existing database and private settings; no reset or archive restore is needed for this upgrade.

SDK 0.2.0 remains owner-held and unpublished on npm. `npm install @just-every/spool` currently resolves to 0.1.0; the app version and tag do not publish the SDK. See [SDK changes](packages/sdk/CHANGELOG.md) and [exposure requirements](docs/REPRODUCE-AND-FIX.md#3-did-the-fix-reach-the-affected-users).

## 0.1.0

First public release: one owner, isolated projects, bounded JavaScript evidence and source maps, triage and regression, read-only agent access, private archives and empty-target restore.

## Contract source before 9654729a3be89c2516c755c4a595e8dc4590aeb4

# Spool target product contract

Target scope approved 16 October 2026. Spool is an application error tracking and crash reporting product for a US development team replacing Sentry, Datadog Error Tracking, Rollbar or Bugsnag (SmartBear). It serves the complete error-to-repair job: capture web/server/mobile failures, understand impact with source and execution context, route accountable team work, and establish whether a released repair held. PostHog Error Tracking, GlitchTip and Better Stack Error Tracking set the emerging-product comparison; the agent clauses go further through reproduction, tested source repair and live exposure-based verification.

This is the product being built toward. A clause is an obligation, not a claim that it ships today. The Status rows are maintained by implementation rounds; the clause and acceptance prose was reconciled against main at `3a5e47072e10e637bef632c02b79e7c8f49657a4` (18 October 2026), starting from the 16 October code audit at `9dc0f7ab3083035e56556fe6b773a443a843b3fc`. Changed code since the audit was re-read, including email destination management/testing, delivery issue links, setup/handoff guidance and the later workspace/packet read optimizations; the optimizations preserve the recorded feature boundaries. `done` means the stated bounded behavior has implementation and checked-in public-door tests; it does not turn local/provider-double results into hosted or commercial acceptance. `partial` names a working subset; `missing` has no implementation proof. ACCEPTANCE.md carries every clause's required journey and current status. Buyer review round 1 (17 October 2026) added SDK-006, TEAM-004, TEAM-005, SRC-003, CTX-003 and ALERT-005 and sharpened ALERT-002, ALERT-003, SRC-001, SDK-002 and CTX-002; their statuses were judged against the same source, and the later main commits through `f5acd4c` change hosting, demo and test-budget code only, not any clause status. Buyer review round 2 (17 October 2026) added SDK-007 (every Sentry envelope item type an unmodified SDK sends, and the clause each feeds) and API-002 (Sentry Web API and Terraform compatibility), and sharpened SDK-001, SDK-003, SDK-004, SDK-005, CTX-001, CTX-002, API-001, BILL-001, MIG-001, ALERT-002, FIND-001 and TEAM-002 against the same source. Buyer review round 3 (17 October 2026) added SDK-008 (the project identity policy for the Sentry `user` interface, one affected-user definition, user search keys and end-user erasure) and CTX-004 (performance issues from transactions and spans), and sharpened ERR-003, SDK-001, SDK-003, SDK-005, SDK-007, FIND-001, FIND-002, TEAM-003, ALERT-001, CTX-001 and MIG-001 against the same source. Buyer review round 4 (17 October 2026) added SDK-009 (release identity for unmodified Sentry SDKs: events with no release, automatic release creation, the per-project release ordering rule and plain Resolve) and sharpened ERR-001, ERR-006, SDK-001, SDK-005, SDK-007, TEAM-003, TEAM-004, REL-001, FIND-001, FIND-002, ALERT-001, CTX-001, GROUP-001, GOV-001, MIG-001 and BILL-001 against the same source. Buyer review round 5 (17 October 2026) added SDK-010 (what an admitted Sentry event keeps and shows: the whole exception chain and exception groups, full frames with SDK-sent source context and local variables, tags, contexts, request and message events) and SDK-011 (every content encoding Sentry SDKs use, published per-item and per-envelope size limits at least equal to Sentry's, and per-item refusal), and sharpened ERR-003, SDK-002, SDK-003, SDK-007, CTX-002, GROUP-001, FIND-001, FIND-002, ALERT-001, BILL-001 and MIG-001 against the same source. Buyer review round 6 (17 October 2026) added GOV-003 (published retention of at least 90 days with automatic expiry, retained volume sold per month in USD tiers with no retained-event count limit, the only named volume refusals and a published sustained intake rate) and SRC-004 (published source map and debug-file capacity with no artifact count limit, indexed maps and `sourceRoot`, per-file failure reasons, artifact retention and opt-in source fetching), and sharpened ERR-001, ERR-005, ERR-009, SDK-002, SDK-007, SDK-008, SRC-001, SRC-002, SRC-003, FIND-002, CTX-001, MIG-001, API-001, GOV-002, BILL-001 and BASE-DATA-003 against the same source; ERR-001, ERR-005, ERR-009 and BASE-DATA-003 moved from done to partial because their restated obligations exceeded the then-shipped 10,000-event, 120-a-minute and 20-map caps. For the 0.3.0 release record (18 October 2026) those four published clauses state the shipped limits, and GOV-003 and SRC-004 keep every larger obligation; with the restated text they are done. On 22 October 2026 SDK-001 was split into SDK-001 and SDK-012 to SDK-025, one clause per runtime or device family plus setup, tunnels, subdomain, loader, check-ins and persisted outcomes. Scope is unchanged.

The first buyer is a US application business with several engineers, a web/server/mobile application, GitHub or GitLab, a delivery tracker and existing error monitoring. Prices, budgets and invoices are USD; US hosting/timezone/privacy and sales-tax expectations apply. Incumbent names identify switching obligations, not claims about their current plans or feature availability.

## Product target

Spool is the application error tracking and crash reporting product a US development team buys instead of Sentry, Datadog Error Tracking, Rollbar or Bugsnag (SmartBear), and it goes beyond PostHog Error Tracking, GlitchTip and Better Stack Error Tracking. This contract describes that product.

| | |
| --- | --- |
| Category | Application error tracking and crash reporting |
| Incumbents a buyer switches from | Sentry, Datadog Error Tracking, Rollbar, Bugsnag (SmartBear) (up-and-comers it must also beat: PostHog Error Tracking, GlitchTip, Better Stack Error Tracking) |
| First buyer | A US application business with several engineers, a web/server/mobile application, GitHub or GitLab, a delivery tracker and existing error monitoring, moving its error capture, triage and repair work off its current incumbent; prices, budgets and invoices in USD |

## Product separation and honest boundaries

- Spool owns error/crash records, release health, error-linked traces/replay, triage and the repair-verification loop. Mobile SDKs, native symbolication, provider applications, billing and heavy sandbox workers are required engineering, not reasons to reduce this scope.
- General work planning remains [Vector](https://github.com/just-every/run-vector), and rotations, SMS/voice escalation and incident response remain [Oncall](https://github.com/just-every/run-oncall) or PagerDuty. TRACK-001 and ALERT-002 connect those products; Spool does not recreate their broader job.
- For monitoring and observability, see RunEditRun’s sibling [Porthole](https://github.com/just-every/run-porthole). Whole-platform infrastructure APM, general log warehousing, product analytics and model-evaluation suites remain connected services such as Datadog, Splunk and PostHog. CTX-001/002 and AI-007 still require the diagnosis context the error buyer needs; these boundaries do not exclude it.
- Scheduled-job and heartbeat monitoring is [Uptime](https://github.com/just-every/run-uptime)'s product. SDK-024 accepts Sentry SDK check-in envelopes (`capture_checkin`, `@monitor`, `Sentry.withMonitor`) at the DSN and forwards them to the buyer's connected Uptime heartbeat, linking the job's errors to it; without a connection they are counted as unrouted in capability diagnostics, never silently dropped.
- Cloudflare is the bounded intake/control plane, not a requirement to run native symbolication, replay processing or persistent sandboxes inside request execution. Use declared isolated worker/storage providers with quotas, custody, portability and erasure coverage; SDK-011's attachment, minidump, profile and replay items and SRC-004's source maps and debug files stream there rather than being held in request memory, and the request-size limits SDK-011 publishes still bind. SDK-002, SDK-011, GOV-002 and AI-002 retain the full obligation.
- Production deployment remains the buyer's CI/CD action after review. Telemetry and model suggestions authorize nothing. AI-003 may write only an approved branch/PR; it never auto-merges or deploys. Replay/raw requests/identity are opt-in with preview and redaction; no blanket claim of perfect secret removal or legal compliance is made. Health/payment data requires buyer-approved agreements and controls before capture, rather than an implicit assurance.
- Local deletion cannot remove already downloaded archives, delivered messages or remote-provider copies; show the limits and partner deletion path. BASE-DATA-003 defines the exact offline-journal and backup limits. No unlimited-ingest or complete-capture claim is permitted; GOV-003 and SRC-004 publish the limited figures a buyer buys (retention, retained volume, sustained intake rate and artifact capacity), and no lower undisclosed cap may stand in for them.

## Named clauses

Existing ERR-001 through ERR-010 and BASE-DATA-003 identities remain stable. Expanded category clauses supplement their bounded guarantees; they do not turn the current single-owner implementation into a scope boundary.

### Evidence core

- **ERR-001 — Bounded admission.** Native version-1 JavaScript, Python and Go exception envelopes require active exact-project ingest credentials, registered release/build identity and bounded fields. Invalid, oversized, volume-limited and conflicting retries have explicit outcomes. Each project admits at most 120 outcomes a minute (`minute_budget`) and retains at most 10,000 events (`retained_event_budget`); over-limit intake returns 429 with `Retry-After` and a counted outcome. GOV-003 carries the target that replaces both limits with its named volume reasons and published sustained rate. Artifact URLs in envelopes are never fetched. Sentry error intake now implements SDK-009's default acceptance with no release or an automatically created release/dist; only its opt-in registered-sequence-only policy requires registration. Native version-1 intake keeps the registered release/build prerequisite. The broader SDK target is SDK-001.

  **Acceptance evidence:** Send valid, invalid, oversize, foreign-project and conflicting-retry envelopes through public ingest; inspect the outcome and unchanged rows for refusals. Exceed the per-minute and retained-event limits and confirm the explicit 429, `Retry-After` and counted reason, with no partial rows.

- **ERR-002 — Atomic acceptance.** Accepted means a sanitized occurrence, its group aggregate and its local new/regression alert commit atomically. Retry identity is project plus event ID and SHA-256 of canonical original accepted JSON before scrubbing: identical retry never increments, changed raw content conflicts even if its sanitized result matches. Raw bytes are not retained. Group algorithm version and basis remain inspectable.

  **Acceptance evidence:** Ingest an event twice, then change its raw secret under the same ID; inspect one occurrence and aggregate increment, one local alert and an explicit conflict without partial rows.

- **ERR-003 — Scrub before storage.** Apply the native allowlist, bounded text, query/fragment removal and sensitive-text scrubbing before persistence. Native envelopes contain no headers, cookies, request bodies or personal user identity; the `user` interface that unmodified Sentry SDKs send is governed by SDK-008's project identity policy instead. An optional random installation identifier supports bounded exposure measurement; it is never a name or address. Telemetry, source and notes are untrusted data and cannot authorize execution. The event fields SDK-010 keeps from unmodified Sentry SDKs (frame local variables, SDK-sent source context lines, exception values, tags, contexts, request, extra and thread stacks) pass through these scrubbers and SDK-003's server-side rules before storage, and default secret names are masked inside frame variables. Default protection persists when SDK-003 and CTX-002 introduce opt-in context; those captures require their own field policies and previews. Redaction does not promise removal of arbitrary semantic personal data.

  **Acceptance evidence:** Ingest privacy canaries and inspect stored events, issue views, packets, archives and delivery content; common secrets are removed while ordinary diagnostic content survives.

- **ERR-004 — Separated authority.** Every private API/document checks the current owner session or its exact ingest, deploy or read-only project grant itself. Cookie writes enforce same origin. Revocation and identity fencing take effect on the next request; confidential maps are never public. Ingest cannot read, deploy can only register releases/upload artifacts and record deployment starts/callbacks, and read-only agent grants cannot mutate. TEAM-001 extends this model to collaborative membership without broadening existing credentials.

  **Acceptance evidence:** Call each private transport anonymously and with wrong-scope, foreign-project, revoked and fenced grants; denied writes change no state, and direct map URLs reveal no private bytes.

- **ERR-005 — Source map identity.** Private flat Source Map V3 lookup matches project, release, build, debug ID and SHA-256 before presenting original coordinates. Missing, invalid or mismatched maps retain generated frames and a reason. Late uploads never rewrite immutable admission snapshots; current lookup is labeled separately. Lines are one-based, columns zero-based. A project stores at most 20 flat maps of 256 KiB; indexed (`sections`) maps are refused with a reason and `sourceRoot` is not applied. SRC-004 carries indexed maps, `sourceRoot`, published capacity and opt-in source fetching. Spool never fetches a remote URL.

  **Acceptance evidence:** Capture a minified second-origin exception before and after uploading the matching map; compare original coordinates, immutable admission diagnostics, mismatch refusal and confidential source exclusion from packets. Upload an indexed (`sections`) map and a 21st map in the same project and confirm each is refused with its reason.

  SDK-010 rich stacks retain up to 1,000 frames per exception, while current source-map lookup projects only 30 located coordinates; expanded mapped lookup is inherited by SRC-004 and this clause without discarding retained SDK stack evidence.

- **ERR-006 — Audited triage and regression.** Revision-checked open, acknowledged, resolved and suppressed changes are audited. An issue resolved in its current release reopens as a regression on a recurrence in a later release; delayed older-release events cannot invent one. For native version-1 events the order is the registered sequence, never guessed semver; Sentry events follow the project's stated rule in SDK-009, including releases later enriched by registration. SDK-009 implements resolve in the next or a named release and plain Resolve; TEAM-004 inherits resolution from a commit's release. Plain Resolve regresses on the next accepted event in any release. Recognized JavaScript bundle hash suffixes do not split grouping; native anchors and reported frames stay immutable. Corrections retain exact occurrence provenance and reversible fenced apply/undo.

  **Acceptance evidence:** Resolve a captured issue, admit its fingerprint in a newer and then older release, and inspect regression identity. Preview/apply/undo split and merge through owner HTTP/UI, reject stale revisions and inspect original membership.

- **ERR-007 — Sanitized evidence packet.** A compatible v1 packet exposes issue/lifecycle/grouping, retained release sequence and per-event release/build/environment, generated/original coordinates, immutable diagnostics beside current lookup, links and coded coverage gaps. UTF-8 JSON is bounded to 256 KiB and ten events, removing oldest events first and naming included/available counts even if none fit. It excludes source snippets, sourcesContent and artifact bytes. It carries the latest computed repair observation and newest three owner-recorded repairs, with omitted history named. CLI and stdio MCP keep exact-project read authority and untrusted/no-execution labels; they cause no model egress.

  **Acceptance evidence:** Read the same packet through HTTP, CLI and official MCP transport at size/retention/import/loss boundaries; compare projections and verify no secrets, source bytes, writes or cross-project reads.

- **ERR-008 — Loss counters and repair observation.** Expose windowed accepted/rejected/budget outcomes, SDK-reported discards by category and reason, and unknown pre-transport loss. Reported discarded errors are a loss input and prevent a quiet feed from proving a repair; other discarded categories do not imply lost errors. Only the owner records revision-checked repair links, scrubbed notes, checks, approval/merge/deploy facts and an exercised-flow record. Links are HTTPS origin/path text and never fetched. Manual repair writes send no notifications or external work. Compute recur/reasoned inconclusive/no-recurrence-after-exercise from stored release sequence, maps, events, exercise and loss; list older-release events separately. Missing exercise, capture, map, exposure or retention yields inconclusive. Never label a quiet feed fixed. AI-004 adds rate-based live proof.

  *Status:* done

  **Acceptance evidence:** Record a repair through owner HTTP, deny every project-grant write, then exercise deployed/no-events, healthy exercise, older-release event, loss and recurrence cases; inspect packet verdicts and absence of side effects from manual records.

- **ERR-009 — Archive, restore and retention.** Versioned private archives carry stored source bytes, checksums, migration identity, triage, maps, repairs/checks, operator corrections and inert agent grouping proposals (including server-computed review snapshots), reproduction/fix/exposure history, sanitized Sentry evidence, feedback, capture/grouping/release policies and erasure journal. Base owns staging, JSONL integrity, empty-target guards and atomic inactive restore; HTTP/CLI and legacy v1/v2 decoding share semantic validation. Run tokens, step leases, owner sessions, project grants, alert destination records/credentials and dispatch queues never travel; retained alert rules restore disabled and delivery history is historical. Older archives restore newly introduced collections empty under versioned rules. An archive holds at most 10,000 events and 20 artifacts per project and refuses more with `Archive event budget` or `Archive artifact budget`; GOV-003 carries streaming archives of any retained volume. Manual cutoff retention removes private derived content, keeps repair snapshots with coverage gaps and exposes the deduplication horizon. Imported history creates no active grant, dispatch or current repair proof.

  **Acceptance evidence:** Export a populated installation via browser and rer, restore into an independent empty destination, compare retained records and inspect inert work. Refuse tampered, conflicting and nonempty-target imports before mutation; retain repair gaps after cutoff.

  ERR-009 delivery validators (`src/domain/alerts/delivery-archive.ts`) carry alert_provider_events, alert_digest_settings, alert_snoozes, alert_suppressed and alert_scheduled_mail as investigation/configuration data. Restored schedules and quiet hours are disabled; restored snoozes and scheduled mail are historical and never send. Raw recipient receipts and passing-test authority do not travel. Project and installation-owner erasure declare all new stores.

- **ERR-010 — Release gates.** A release must exercise real capture, symbolication, privacy, permissions, persistence and independent restore through the shipped app. Fresh setup has no demo rows. Private flows are accessible and responsive with explicit empty, failure and unavailable states. Source presence, local providers or a green build cannot substitute for hosted, mobile, integration or real-account acceptance. UX-001 and each connector clause specify the expanded product gates.

  **Acceptance evidence:** Run the named implemented journeys on the emitted Worker, inspect 1440/390 end states, then qualify each supported runtime/device and configured real provider with a buyer-controlled account.

- **OPS-001 — Base commands and native admission.** The public rer command contract uses declared Node/pnpm pins and one setup manifest for terminal/browser. Setup claims or preserves the owner and private settings, stops its temporary app and leaves empty product data; rer dev uses real assets/HMR and private local identity. Local dev grants never authorize deployed entry. Reset is confirmed/contained and preserves source, exports and deployment receipts. Export/import share Base integrity and inactive empty-target restore. Deployment dry-run makes no provider request. Managed signed first-owner admission precedes auth dispatch; editor config independently checks the owner and has short expiry/exact-origin CSP.

  **Acceptance evidence:** Use public rer install/setup/dev/export/import/reset and deployment dry-run in a fresh checkout and independent destination; preserve existing setup, reject unsafe answer paths and reused managed claims, and deny anonymous/project-grant editor access.

- **BASE-DATA-003 — Project and installation-owner erasure.** The owner has count-only preview, typed confirmation bound to the exact current plan, resumable destructive steps and a completion receipt with per-table counts/times and no personal values. Project-root cascade, anonymized permanent audit, portability tombstones, source-import custody withdrawal, stale-write fences are preserved, and project erasure completes within five minutes for a project at today's 10,000-event admission limit. GOV-003 carries erasure within 15 minutes for 150,000 retained events. Owner self-erasure first transfers authority to a verified successor; it refuses unsupported/ambiguous attribution rather than damaging other people's data. All current declared tables and outbox copies participate; new capture stores must extend this declaration before release.

  **Acceptance evidence:** Run public setup/dev/HTTP/export/import erasure journeys with canaries in every declared store, count-only preview/receipt, wrong-scope/origin/stale denials, a 10,000-event project erased within 300 seconds, successor handoff, resumed partial erasure and same/fresh-destination old-archive fences.

## Target clauses

### Teams and triage

- **TEAM-001 — Organizations, members and project permissions.** A US development team creates an organization, invites multiple simultaneous members, organizes projects by team, and grants owner/admin, billing (usage, budgets and invoices only), project maintainer, member and read-only access with least privilege. Removal revokes sessions, keys and linked service authority; service accounts have explicit project scopes. Private data, search, exports and integrations obey membership on every transport. Owner transfer remains available without restricting the organization to one active contributor. Before project role doors ship, enforce project-maintainer authority for SDK-006 inbound filter and GROUP-001 grouping-policy management, replacing the current owner proxy without granting authority outside the member’s project/team scope.

  Before this capability ships, every new human/service action, denial, export and notification inherits AUDIT-001: safe permanent actor/subject aliases, time, action and truthful outcome; permissioned organization cursor history/export; append-preserving portability and erasure that removes attribution links without relabeling old facts.

  TEAM-001 supplies member deployment authority; the current installation owner acts for REL-001 until then.

  **Acceptance evidence:** Invite two teammates and an external read-only collaborator; grant access to disjoint projects, triage concurrently, remove a member and verify immediate denial across UI, HTTP, SDK-management, CLI and exports.

  ALERT-004 alternate-operator responsibility is inherited here: until member roles ship, the installation owner is accountable and configures the alternate destination (default No alternate). Team roles must preserve an accountable alternate operator, visible broken-destination and overdue follow-up, and nonrecursive deduplication.

  ALERT-003 team digests and team snooze inherit this clause before team roles ship: buyer-timezone daily/weekly error digests, required snooze expiry, one durable resumption notice, counted/listed suppressed alerts, and loss/backlog visible through maintenance and quiet hours. The installation owner acts for these scopes until this clause is implemented.

- **TEAM-002 — Accountable assignment and ownership rules.** Assign issues to real members/teams, import GitHub/GitLab CODEOWNERS at the exact linked revision, and define service/path/environment fallback ownership. Preview precedence and unmatched cases, route notifications to the assigned team, and notify assignees of due or unowned work. Work is due when an assigned issue stays unacknowledged past the project's acknowledgment window (set by a maintainer, default 24 hours), when a snooze, suppression or resolve-in-next-release deadline expires, or when a linked delivery ticket's due date passes; unowned work is an issue with no assignee after the project's unowned window. A due notice goes to the assignee, then to the owning team and the ALERT-004 alternate if still unacknowledged. Assignment history survives member departure without conferring access. Rules can be tested and disabled by a maintainer.

  **Acceptance evidence:** Connect a repository with overlapping ownership rules, capture matched and unmatched errors, confirm accountable assignment and destination, let an assigned issue pass its acknowledgment window and an unassigned one pass its unowned window and confirm one due notice to the assignee and one unowned notice to the team, then remove the owner and inspect reassignment/history without leaked access.

- **TEAM-003 — Collaborative lifecycle and bulk triage.** Teams comment, mention, subscribe (delivery per TEAM-005) and inspect an issue activity timeline; bulk assign, acknowledge, resolve, merge or suppress a selected search result with a preview. Resolution may be plain (Resolve with no release: the next accepted event in any release, or with no release, regresses it, as in Sentry, under SDK-009), in the current release, in the next release, in a named release, or from a commit/PR citation (TEAM-004). The recurrence policy is stated in project settings, with this default: after a release resolution, a same-release repeat does not reopen the issue but is counted on it as "recurred in resolved release" and shown on its timeline; a maintainer can set the project to reopen same-release repeats instead, previewed and audited. Old-release repeats remain separately visible and cannot fabricate newer-release regression; an event with no release after a release resolution follows SDK-009. Suppression (archive) supports reason, forever, expiry/count/affected-user threshold, until escalating (unarchive when volume exceeds the issue's forecast from its own history, with the forecast shown) and snooze, with due follow-up and an audit trail. Every issue has a priority (high, medium or low), set automatically when it opens from its level and history (fatal and error high, warning medium, info and debug low; escalation or regression raises it) and editable by a member. A manual edit sticks against later automatic changes, appears with its actor in the timeline and is audited, and FIND-001 filters, ALERT-001 conditions and TEAM-005 settings can use it. Concurrent edits refuse stale decisions.

  *Status:* partial

  **Acceptance evidence:** Two members discuss and bulk-triage searched issues, resolve for the next release, exercise same/new/old-release recurrence (a same-release repeat after a release resolution is counted as recurred in resolved release without reopening, and reopens once the project policy is switched), plain-resolve an issue and confirm the next same-release event regresses it, expire a suppression and push an archived-until-escalating issue past its shown forecast; confirm one accountable follow-up and stale-write refusal. Confirm a new fatal error opens as high priority and a warning as medium, set one to low by hand and confirm a later escalation leaves the manual priority with its actor shown.

- **TEAM-004 — Issue short IDs and resolution from commits and pull requests.** Every issue has a stable human-readable short ID per project (for example `CHECKOUT-1A3`), shown in the UI, alerts, packets, exports and search; it survives merge/split as an alias. A commit message or a GitHub PR / GitLab MR title or description containing `Fixes`, `Resolves` or `Closes` followed by a short ID (case-insensitive) links that commit or PR to the issue as soon as SRC-002 receives it, visible on the issue timeline. When a release includes the commit, or the merged PR's merge commit, whether the release was registered through REL-001 or SRC-003, or auto-created under SDK-009 and given commits by a later registration or by SDK-009's commit-SHA association, the issue resolves in that release with commit, PR and author recorded. A later occurrence in a newer release reopens it as a regression under ERR-006; an occurrence in an older release cannot. Citations of unknown, other-project or inaccessible short IDs change nothing and appear in the repository link log with the reason.

  **Acceptance evidence:** Push a commit and merge a PR that each cite an issue's short ID, register a release containing both through the release API and through `sentry-cli releases set-commits`, and confirm both issues show the link immediately and resolve in that release. Capture each fingerprint in a newer release (regression) and an older one (no regression), and cite another project's short ID (no change, logged). Repeat with an auto-created release named by the merge commit's full SHA and no CI registration, and confirm the issue resolves in it.

  SDK-009 automatic full-SHA releases inherit commit/PR association here: resolve cited issues when the linked commit is included, retaining author and citation and protecting older-release recurrence.

  Short IDs are `<PREFIX>-<number>`: a per-project counter in Crockford base32 behind a prefix derived once from the project identifier (`<prefix>_2` when taken), never reused or reassigned; an erased project's prefix stays retired. Migration `0059_short_ids_commit_citations.sql` numbers existing issues in first-seen order, and a restore of an older archive numbers its issues the same way. Merge moves every short ID of the absorbed issue to the survivor as an alias; split keeps the original's ID and gives the split-out issue the next number; guarded undo restores the recorded mapping, a split-out ID then opening the original where its occurrences returned. Lists, issue view, search, JSON/CSV exports, packets, the agent CLI/MCP, alert email and webhook bodies and digests carry it; packets, issue links and citations accept any short ID or alias in any case.

  Until SRC-002 delivers provider pushes, commits reach Spool through the deploy-key release door (`commits`) and deployment door (`includedCommits`), each a bare full SHA (no citation) or `{sha, message, author: {name, email}}` with author kept as sent and the message scrubbed. A citation links at once to a live issue of the same project and shows on the issue timeline; any other is written to the owner's repository link log with the literal citation, SHA and reason: `unknown` (no issue has the ID), `other_project` (another project's issue) or `inaccessible` (imported history, which a deploy key cannot change). Repeats are idempotent. A cited issue resolves, under SDK-009's named resolution and the project's ordering rule, in the first release that includes the commit: the registered or deployment release, or an auto-created release whose name is the commit's full SHA, which includes it as soon as Spool holds that commit; because a deploy key delivers each commit inside a registration, an auto-created SHA release resolves the issue when it orders before the registered or deployment release that delivers the commit, and one that orders after it — as one created later always does — is associated with the commit while the earlier resolution and its older-release protection stand. The resolution records commit SHA and author, with the PR empty until SRC-002 supplies one, and raises the issue revision so stale owner and bulk decisions are refused.

  Commit author and message are personal data shown on owner surfaces only (the issue timeline). Packets, agent CLI/MCP, alert email/webhook bodies and exports carry short ID, citation, release and SHA, adding author and message only after the owner turns on the audited, revision-fenced per-project sharing choice (default off); digests never carry them. A retention cutoff removes author and message from commits received before it and from the alert copies that carried them; project erasure removes every short ID, prefix, commit, link and log row; installation-owner erasure replaces the owner's whole-token identifiers in commit authors and messages. Private archives carry all of it and restore inert, re-running no resolution and sending nothing.

  Journey **TEAM-004 short IDs, commit citations, resolution and unknown-ID link log** extends `tests/release-identity-flow.mjs` (run by `tests/sentry-http.mjs`), `tests/operator-flow.mjs`, `tests/agent-handoff.mjs`, `tests/alerts-runtime.mjs`, `tests/alerts/delivery-flow.mjs`, `tests/sentry-import.mjs`, `tests/old-archive.mjs`, `tests/project-erasure.mjs` and `tests/owner-erasure.mjs`; migration `migrations/core/0059_short_ids_commit_citations.sql`, `src/domain/short-ids/`, `src/domain/commits/` and `docs/SHORT-IDS.md`. Retained 1440/390 states: `docs/retained-verification/team004/`.

  GitHub pull request and GitLab merge request citations and `sentry-cli releases set-commits` commits are inherited obligations of SRC-002 and SRC-003, which carry their real provider receipts; none is claimed here.

- **TEAM-005 — Per-member notification settings and issue subscriptions.** Each member chooses, per project and per notification type, what reaches them and on which personal channel (email, Slack direct message, Microsoft Teams chat). The types are workflow (resolution, regression, assignment, comment, mention), issue alert, deploy and weekly report. A member is subscribed to an issue by being assigned directly or through a team, commenting, being mentioned, bookmarking it or pressing subscribe; the issue shows why, and an explicit unsubscribe overrides automatic subscription until the member subscribes again. Workflow notifications go to subscribers other than the actor. Deploy notifications go to members whose commits are in the release. The weekly report is opt-in per member. A member can opt out of a project's personal alert email without disabling the rule for others; only an admin can make a rule's delivery mandatory, and the member's settings show it. Every message carries a settings and one-click unsubscribe link that applies before the next message.

  **Acceptance evidence:** Two members save different per-project and per-type settings. Trigger an assignment, comment, mention, resolution, regression, issue alert, a deploy containing one member's commit and the weekly report, and confirm each member receives exactly the messages and channels they chose. Unsubscribe through a message link and confirm the next qualifying event sends nothing to that member while the other is unaffected.

  ALERT-003 personal digests inherit this clause before member notifications ship: each member's daily/weekly schedules, timezone, channel selection and unsubscribe controls must preserve one digest per calendar period and loss/backlog reporting. The current personal digest belongs to the installation owner only.

### Capture and release health


- **SDK-001 — Multi-language SDKs and DSN-compatible intake: browser JavaScript and Node.js.** Developers capture automatic unhandled and manual exceptions using maintained Sentry SDKs. The SDK-001 runtimes are browser JavaScript, Node.js, Python, Go, Java/JVM, Ruby, PHP, .NET, iOS, Android, React Native, Flutter, Electron, Unity, Rust, Elixir and Kotlin Multiplatform. Any clause that says "SDK-001 runtimes" means this whole set. Existing standard Sentry SDK applications repoint their DSN without rewriting capture code. Every envelope item they send, not only errors, is accepted and routed to the clause that uses it as listed in SDK-007 (sessions, transactions and spans, profiles, replays, feedback, attachments, client reports, logs and metrics). Events with no `release`, an SDK-inferred release or a release CI never registered are accepted under SDK-009. SDK-007's versioned capability diagnostics identify each unsupported item type and loss until full support lands; unsupported behavior stays an engineering gap. This clause qualifies browser JavaScript and Node.js. On 22 October 2026 the rest of the original SDK-001 was moved, unchanged, to these clauses:
  - SDK-012: server runtimes;
  - SDK-013: Electron;
  - SDK-014: Unity;
  - SDK-015: iOS;
  - SDK-016: Android;
  - SDK-017: React Native;
  - SDK-018: Flutter;
  - SDK-019: Kotlin Multiplatform;
  - SDK-020: guided and framework setup;
  - SDK-021: tunnels and ad-blocker delivery;
  - SDK-022: first-party ingest subdomain;
  - SDK-023: loader script;
  - SDK-024: check-ins to Uptime;
  - SDK-025: persisted non-error outcomes for every runtime.

  Together these fifteen clauses make up exactly the original obligation.
  - **SDK-001 qualification run** (applied by SDK-001 and SDK-012 to SDK-019 to each runtime they name). The run is a push Verify job or a named scheduled workflow. It runs one unmodified Sentry SDK program at a pinned SDK version twice: once against a reference collector and once against Spool, with only the DSN changed. Each run uses default integrations plus the options the Sentry setup wizard enables for that platform: sessions, tracing, logs, replay (browser and mobile), the feedback widget or feedback API, and attachments. Where an SDK version lacks an option, the evidence names that version and option.
    - **Q1 handled:** a captured exception is a persisted occurrence, read through the public API and UI.
    - **Q2 unhandled:** an uncaught failure or crash is persisted as unhandled.
    - **Q3 flush/restart:** after a flush and a process or app restart, the same failure groups into the same issue without a duplicate occurrence.
    - **Q4 item reconciliation:** every item the reference collector received has exactly one Spool outcome under SDK-007, either persisted or counted by category and reason in capability diagnostics. Nothing is silently dropped.
    - **Q5 release:** the release and dist (or "none") equal what the SDK sent, and the release is auto-created under SDK-009.
    - **Q6 discards:** client-report discards appear in BILL-001 usage.
    - **Q7 refusal:** refused or undeliverable events create nothing.

    Persisted session, trace, replay, log, attachment and widget outcomes for every runtime belong to SDK-025.

  **Acceptance evidence:** Apply the qualification run to `@sentry/browser`, in Chromium at 1440 and 390 with build-plugin source maps resolving the original line, the feedback widget and replay enabled, and to `@sentry/node`. SDK-009 runtime qualification for Node is inherited here: unmodified Node no-release and inferred-SHA intake, including release-less alerts and release-scoped no-release counts.

  *Status:* done. [SDK-001] `tests/sdk-runtimes.mjs node` and `tests/sentry-sdk.mjs` qualify unmodified Node/browser 11.6.0 through Q1–Q7, with default integrations, wizard telemetry, the real browser feedback widget and replay, original-line build-plugin mapping, and SDK-generated lifecycle client reports. `tests/runtimes/node.mjs` retains the inherited SDK-009 no-release, inferred-SHA, release-less alert and release-scoped count duties. Unsupported telemetry remains counted under SDK-007; its persistence stays SDK-025.

- **SDK-002 — Native crashes and symbolication.** Collect iOS/macOS native crashes, Android crashes and ANRs, hybrid React Native/Flutter failures, Electron/desktop native crashes as Crashpad/Breakpad minidumps, and their device/OS/app version context under privacy controls. CI uploads dSYM, ELF/native debug symbols, ProGuard/R8 mappings and Flutter split-debug information, at their real build sizes under SRC-004's published debug-file capacity (up to 2 GiB per file, no file count limit), through Spool's CLI or, unmodified, the Sentry Android Gradle plugin, the Xcode build-phase upload script, `fastlane-plugin-sentry`, `@sentry/react-native` and `sentry_dart_plugin` paths listed in SRC-003. Match UUID/build/architecture before symbolication, show original frames and inline context with explicit missing/mismatch diagnostics, and preserve offline crash delivery across app restart. ANR and app-hang events keep every thread's stack with its crashed/current flags and state (SDK-010). Minidumps, Apple crash reports, screenshots and view hierarchies are accepted up to SDK-011's published limits, never refused under a smaller request bound. Heavy symbolication runs in isolated bounded workers. Before any additional intake category ships, it inherits SDK-006: enforce Origin/Referer and all applicable available transport/category filters before acceptance, name unavailable fields, and preserve truthful filtered and client-discard accounting.

  **Acceptance evidence:** Build signed test iOS/Android and React Native/Flutter apps, crash and hang on real devices, relaunch offline/online, upload matching/mismatched symbols from CI through the unmodified Gradle plugin, Xcode build phase, Fastlane action and Dart plugin, and inspect one deobfuscated issue without duplicate sessions; crash an Electron app and symbolicate its minidump. Upload a 40 MiB dSYM and the next release's ProGuard mapping and confirm both symbolicate.

- **SDK-003 — Automatic breadcrumbs and private context.** Opt into bounded console, network, DOM interaction, navigation and server-operation breadcrumbs with category switches, sampling, per-field allow/deny rules and client-side before-send hooks. Default SDK capture excludes secrets and request bodies; user identity follows SDK-008's per-field project identity policy, and adding approved request properties requires explicit project policy, preview and erasure coverage. Capture ordering and truncation are visible so investigation never implies a complete user history. Server-side rules also run on every item SDK-007 accepts from unmodified Sentry SDKs (message and `logentry` params, exception values, stack frame local variables and SDK-sent source context lines kept under SDK-010, thread stacks, tags, extra, contexts, breadcrumbs, request, user fields kept under SDK-008, span and log attributes, and attachment metadata) before storage, with no SDK redeploy. A rule's field selector can address any of these, including one frame variable by name or every frame variable (Sentry's `$frame.vars.<name>` and `$frame.vars.**`), a request header, an `extra` key, a context key, the exception value and the log entry, and MIG-001 imports Sentry advanced scrubbing rules with those selectors unchanged: a maintainer adds organization or project additional sensitive fields and safe fields, and custom rules that apply a built-in pattern (credit card, IP address, email, password, auth token, US Social Security number) or a custom regex to a field selector with remove, mask, hash or replace. Each rule is previewed against retained events, audited and applies to later intake only; organization rules apply to every project and cannot be weakened by a project.

  **Acceptance evidence:** Toggle each instrumentation category in browser/server setup, trigger a failure with secret-bearing URLs/forms, and compare the occurrence timeline, before-send filtering, truncation and stored/forwarded privacy projection. Add an organization sensitive field, a project safe field and a custom regex mask rule in the app, preview them, then send an unmodified Sentry SDK event, span and log carrying canaries in tags, extra, contexts and message text, and confirm the canaries are removed or masked in storage, issue views, packets and exports while safe fields survive. From an unmodified Python SDK with default `include_local_variables`, raise an error whose frame locals hold `password`, `api_key` and an ordinary value, add a `$frame.vars.order_note` mask rule, and confirm `password` and `api_key` are masked by default, `order_note` is masked by the rule, and the ordinary local survives in issue detail.

  SDK-010 inherits project custom server scrubbing rules here. Its opt-in request capture must preview and scrub cookies, bodies and environment before storage; until that policy exists those fields are excluded with request_policy_excluded notes. Query strings retain diagnostic parameters after decoded secret-name masking and ERR-003 text scrubbing, with named trimming.

- **SDK-004 — User feedback attached to failures.** An accessible, localizable feedback widget lets the affected user submit a description and optional contact/screenshot against an event or independently. It asks consent, strips sensitive metadata, supports attachment review and abuse controls, and connects duplicate reports to the issue without publishing identity. Submissions from the unmodified Sentry feedback widget, `captureFeedback`, the crash-report modal and legacy `user_report` items arrive through SDK-007 and get the same attachment, consent, abuse and erasure handling. The assigned team can reply through approved email with delivery state; withdrawal/erasure removes feedback and attachments across exports.

  *Status:* partial

  **Acceptance evidence:** An end user reports a browser/mobile failure with optional screenshot/contact, a teammate triages and replies, an anonymous abuse attempt is bounded, and withdrawal removes the canaries from issue, storage and export. Submit the same through an unmodified Sentry feedback widget, `captureFeedback` and a legacy `user_report` and confirm each attaches to its issue; open Spool's widget in Spanish and confirm its visible labels and accessible names are Spanish.

- **SDK-005 — Crash-free sessions and release health.** Ingest sessions from unmodified Sentry SDK `session` and `sessions` items (SDK-007) and from Spool SDKs, including sessions whose release CI never registered, which auto-create it under SDK-009, honoring each SDK's session mode (per page load or navigation in the browser, per app start and foreground on mobile, request aggregates on servers) and status (ok, exited, errored, crashed, abnormal). Publish sessions, crash-free users/sessions (users counted from each session's `did` and the event user key under SDK-008's one definition), affected users, version adoption, crash/ANR rates and trends by environment, app version, device and OS, with explicit exposure denominators, sampling and capture loss. Define session boundaries; session identity follows SDK-008's project policy. Compare rollouts and rollbacks against comparable cohorts: a partly adopted release is compared with the previous release over the same window, environment, device and OS mix, with its adoption share and confidence shown, and a rollback shows the restored release's rates beside the rolled-back one's; healthy sessions must be observed rather than inferred from absent exceptions. Export reports with their denominator and uncertainty. Before any additional intake category ships, it inherits SDK-006: enforce Origin/Referer and all applicable available transport/category filters before acceptance, name unavailable fields, and preserve truthful filtered and client-discard accounting.

  **Acceptance evidence:** Run known healthy/crashing sessions across two app versions and devices, through unmodified Sentry browser, mobile and server SDKs with default release health and through Spool SDKs, vary sampling and offline delivery, then reconcile adoption and crash-free session and user rates against the sessions each SDK submitted and visible gaps. Roll a new version out to about 20% of devices with a higher crash rate and confirm the comparison shows both releases' crash-free session and user rates over the same window with adoption share and confidence; then roll back and confirm the rolled-back release stops gaining sessions and the comparison shows the restored release's rates beside it.

  SDK-009 session release identity is inherited here: sessions accept no release, auto-create and enrich a release/dist with first-seen environment and SDK metadata, and enforce the same optional strict ordering policy; release-scoped session figures exclude and count release-less sessions.

  *Status:* partial. Observed individual/aggregate session intake, per-project keyed DID hashes, automatic release identity, bounded owner/exact-project read and JSON health export, explicit denominators, observed adoption and 95% Wilson intervals now exist. Unmodified default Node healthy/crashed and browser healthy/unhandled sessions reconcile against a reference collector with only DSN changed; browser unhandled is preserved separately from process crash. Sessions create no occurrence, issue, alert or accepted-error unit. Origin and available category filters, per-item refusal and named bounds apply; session client-discard protocol tokens remain counted. Populated upgrade, private key/aggregate archive restore and project/owner erasure are proven. Releases and suspect comparisons reflow at 1440/390 without serious Axe findings or icon-only controls. Evidence: `src/domain/sessions/`; `src/domain/identities/key.ts`; `tests/sentry-sdk.mjs` ([SDK-005] sessionFlow); `tests/session-flow.mjs`; `tests/sdk-runtimes.mjs`; `tests/old-archive.mjs`; `tests/owner-erasure.mjs`; `migrations/core/0072_release_sessions.sql`; `docs/SENTRY-SESSIONS.md`. Gap: Mobile session modes, device/OS/version cohorts and ANR rates, comparable adoption cohorts, rollback, trends, the 20% rollout acceptance, runtime-specific health qualification beyond Node/browser, Spool-SDK sessions and full SDK-008 policy/role scope remain absent. Idle-project expiry, aggregate replay deduplication and category backpressure headers remain gaps. Unauthenticated key refusals do not mutate project counters; loader disabled state is not an independently disabled ingest-key policy. The inherited sentence "sessions accept no release" remains unmet: this brief and SDK-007 require release-less sessions counted invalid. Default ADOPTED: session users use keyed per-project hashes only until full SDK-008 policy; the key is private-archive-only.

- **SDK-006 — Ingest-time inbound filters and allowed domains.** A project maintainer turns on server-side inbound filters in the app, with no SDK redeploy: browser-extension errors, legacy browsers (by named browser and version), localhost and loopback, known web crawlers (maintained user-agent list), React hydration errors, ChunkLoadError and failed dynamic imports, client IP addresses and CIDR ranges, error-message patterns, specific releases and environments, and allowed `Origin`/`Referer` domains (exact and `*.domain` wildcard) for browser DSNs. Filters run at intake, before grouping, alert evaluation and billable usage: a matching event creates no issue, occurrence, alert or billable unit and is counted per filter as `filtered` in BILL-001 usage. Each filter shows its recent match count and a preview against retained events before it is enabled; changes are audited and apply to later intake only. A browser event whose `Origin` or `Referer` is not an allowed domain is refused with an explicit status and no CORS grant, protecting a public browser DSN from abuse. New projects name their default-on filters at creation, and each can be turned off. The owner acts as project maintainer until TEAM-001 provides project roles. Error-specific rules apply to errors only. Every accepted category checks Origin/Referer and available transport fields (trusted client IP, user agent/browser and localhost); feedback also checks supplied release/environment. Client reports lack error, release and environment fields: these are named unavailable, and a filtered report contributes no claimed SDK-discard quantities. Historical preview covers retained errors, naming non-retained IP and missing fields unavailable. SDK-002, SDK-005, SDK-007, CTX-001 and CTX-002 must apply the applicable filters before their additional categories ship; BILL-001 must carry the existing counters into commercial usage. Origin/Referer refusal counters count refused transport requests; item filters count matched category items. Neither counter is a claimed SDK-discard quantity.

  **Acceptance evidence:** Enable each named filter in the app, send matching and non-matching events through an unmodified Sentry SDK and native ingest, and confirm the matching ones create no issue, alert or billable usage and appear per filter as filtered in usage while the others are accepted. Send from a non-allowed `Origin` and `Referer` and confirm refusal without a CORS grant; disable a filter and confirm later matching events are accepted.

- **SDK-007 — Sentry envelope item coverage from unmodified SDKs.** When a team changes only the DSN, Spool accepts every item its unmodified Sentry SDKs send (browser/Next.js, Node, Python, iOS, Android, React Native and the other SDK-001 runtimes) at the `/envelope/` and legacy `/store/` endpoints and at Sentry's dedicated `/minidump/`, `/unreal/` and `/security/` endpoints, and routes each item type to the clause that uses it: Before any additional intake category ships, it inherits SDK-006: enforce Origin/Referer and all applicable available transport/category filters before acceptance, name unavailable fields, and preserve truthful filtered and client-discard accounting.
  - `event` (errors and default events, including ANR and app-hang `threads`) → ERR-002 atomic acceptance, keeping and showing the whole event as SDK-010 lists it (every exception in the chain and exception groups, full frames with source context and local variables, tags, contexts, request, extra and message events), under SDK-009's release rules (accepted with no release, or with an unregistered release that is created automatically; ERR-001's registration precondition does not apply unless the project chose registered sequence only), SDK-001 and SDK-002; the event's `user` interface and the identity data `sendDefaultPii` adds pass through SDK-008's identity policy before storage.
  - `session` (per-session updates) and `sessions` (server-mode aggregates) → SDK-005 crash-free session and user rates, adoption and release health, with each session's `did` under SDK-008; an unregistered session release is created automatically under SDK-009, and a session with no release, which Sentry also refuses, is counted as invalid with that reason.
  - `transaction` and `span` (including standalone and v2 span items), with the envelope's dynamic sampling context → CTX-001: the trace waterfall beside every error that shares its `trace_id`, with sampled-out spans labeled.
  - `profile` and `profile_chunk` → CTX-001: the profile of the transaction or span that contains the error.
  - `replay_event`, `replay_recording` and `replay_video` → CTX-002, under its consent, masking, sampling, retention, role-scoped playback and erasure rules; server-side masking is reapplied to recording payloads.
  - `feedback` (Sentry feedback widget, `captureFeedback`, crash-report modal) and legacy `user_report` → SDK-004, attached to the associated event and issue or kept standalone.
  - `attachment` (`event.attachment` files including screenshots, `event.view_hierarchy`, `event.minidump`, `event.applecrashreport`, and Unreal context and log types) → API-001 storage and role-checked viewing, and SDK-002 native crash processing, under ERR-003/SDK-003 scrubbing and SDK-011's published per-item limits.
  - `client_report` (client-side discards by reason and data category) → BILL-001 client-discarded volume and the ERR-008/SDK-005 loss inputs.
  - `log` (Sentry Logs, `Sentry.logger` and console capture) → CTX-001 structured logs correlated to the error by trace and span.
  - `trace_metric` (Sentry's trace-connected metrics) → CTX-001 metric points on the trace beside the error.
  - `check_in` → Uptime, as stated in the boundaries.
  - `/security/` CSP violation reports → issues grouped by directive and blocked URI, under SDK-006 filters. `/minidump/` and `/unreal/` crash uploads → SDK-002 crash events.

  *Status:* partial

  Diagnosed-unsupported: `statsd` and `metric_meta` (Sentry's superseded statsd-format metrics), the item types Sentry reserves and forbids SDKs to write in envelopes (`security`, `unreal_report`, `form_data`), and any unknown type. Neither these nor an accepted type whose target clause has not shipped are ever silently dropped: each is counted per item type and reason in project outcomes and in the capability diagnostics shown in setup and usage, with the SDK name and version that sent it. Every endpoint accepts the content encodings and item sizes SDK-011 publishes, and an item over its limit is refused alone under SDK-011 while the rest of the envelope is accepted. Every accepted type obeys SDK-006 filters and BILL-001 budgets per data category; only GOV-003's named volume reasons rate-limit an item, and limits return `X-Sentry-Rate-Limits` naming the limited category, so the SDK backs off only that category. MIG-001's dual run compares counts per item type.

  **Acceptance evidence:** For the browser (Next.js), Node, Python, iOS, Android and React Native Sentry SDKs, change only the DSN and enable sessions, tracing, profiling, logs, metrics, replay (browser and mobile), the feedback widget and screenshot and view-hierarchy attachments, then trigger errors. Confirm that SDK-005 crash-free session and user rates reconcile with the sessions each SDK sent; that the error's issue detail shows its Sentry-SDK trace waterfall, profile, logs and replay at the error time; that widget feedback attaches to the issue; that the screenshot opens for a permitted member and is refused for an unpermitted one; and that client-report discards appear in BILL-001 usage. Send a CSP report and an Electron minidump and confirm each becomes an issue. Send a `statsd` item and an unknown item type and confirm each appears in capability diagnostics with its count and no silent drop. Exhaust a replay-category budget and confirm `X-Sentry-Rate-Limits` names only that category while errors are still accepted. Run the whole journey with each SDK's default transport compression (including the Python SDK with `brotli` installed) and confirm that no envelope is refused for its encoding or size (SDK-011) and that each error's issue detail shows its full exception chain, tags and contexts (SDK-010).

- **SDK-008 — Sentry user identity policy, affected users and end-user erasure.** Each project has an identity policy for the `user` interface that unmodified Sentry SDKs send through `Sentry.setUser` and framework integrations: `id`, `email`, `username`, `ip_address` (with `{{auto}}` resolved at intake to the connecting client address, or to the client address forwarded by an SDK-021 tunnel the project trusts, never from an untrusted forwarded header), `name`, `geo`, `segment` and custom user data, each session's `did`, and the identity data `sendDefaultPii` adds (framework-populated user fields and the request's client address). For each field a maintainer chooses keep as sent, hash (a keyed per-project hash, so equal values still count and match as one user and the raw value is never stored; the key travels only inside the private ERR-009 archive) or drop (never stored, and `{{auto}}` never resolved). Project creation shows the policy and states its default: keep every field as sent, as Sentry does, except where an organization floor or a MIG-001-imported Sentry setting ("prevent storing of IP addresses", data scrubbing of user fields) requires hash or drop. Cookies, authorization headers and request bodies that `sendDefaultPii` adds stay under ERR-003 and SDK-003 scrubbing; keep never retains them. Every policy change is previewed against retained events (events, users and saved searches affected), audited under AUDIT-001 and applies to later intake; retained values can be converted only toward a stricter choice (keep to hash to drop), with a preview. Organization policy sets a floor that projects cannot weaken, and SDK-003 server-side rules run on kept values after the policy.

  An event's user key is the first present of `user.id`, `user.email`, `user.username` and `user.ip_address` after the policy (a hashed value counts as itself; a dropped field is skipped), the same precedence as Sentry's `user` tag so MIG-001 counts reconcile; Spool SDK events use their random installation identifier (ERR-003). Every affected-user figure uses this one definition: the issue stream's Users column and sort, issue detail, FIND-002 reports and widgets, SDK-005 crash-free users, ALERT-001 user conditions, AI-004 cohorts and MIG-001 comparisons. Each figure also shows how many events had no user key; when no event in scope has one, it shows unavailable with the reason (the policy drops identity, or the SDK sent none), never 0.

  FIND-001 accepts `user.id`, `user.email`, `user.username` and `user.ip` (exact values, and CIDR ranges for `user.ip`) as search keys and facets with counts. A hashed field matches only its hashed token, so a raw-value search finds nothing; a dropped field is unsearchable and the search says so. Raw identity values are visible, searchable and exportable only to roles the project grants identity access (owner, admin, maintainer and member by default); read-only collaborators and service grants see counts and hashed tokens unless granted. ERR-007 packets, AI-001 egress, alert and chat deliveries and ALERT-005 unfurls carry counts only, never raw identity.

  End-user erasure: a maintainer enters one user's id, email, username or IP address, and a count-only preview lists the matching events, sessions, feedback, attachments, replays and search entries (a hashed field is matched by hashing the supplied value). On typed confirmation Spool removes that user's identity values from events, sessions, search indexes and facets, SDK-004 feedback contact, CTX-002 replays and attachment metadata, or deletes the user's events when the maintainer chooses. Later exports and archives omit the values, and the receipt has counts and times only. AUDIT-001 records the action without the value. The erasure joins the BASE-DATA-003 journal and restore fence, so a restore reapplies it and an older archive that still holds the value is refused. It completes within 300 seconds in a project holding GOV-003's 150,000-event published volume.

  Before this capability ships, every new human/service action, denial, export and notification inherits AUDIT-001: safe permanent actor/subject aliases, time, action and truthful outcome; permissioned organization cursor history/export; append-preserving portability and erasure that removes attribution links without relabeling old facts.

  **Acceptance evidence:** With an unmodified Sentry browser SDK and Python SDK and only the DSN changed, send errors to one issue from three identified users (`setUser` with id, with email only and with username only) and from two anonymous visitors whose browser SDK sends `ip_address: "{{auto}}"`. Under keep: the issue stream's Users column and issue detail show 5 affected users, matching Sentry's count in the MIG-001 dual run, `user.email:<one of them>` finds exactly that user's issues, the user facet lists the five keys with counts, and a read-only collaborator sees the count but no values. Change the policy to hash with its preview and audit entry: counts stay 5, no raw email or IP exists in storage, issue views, packets, exports or the archive, and a raw email search finds nothing. Under drop: no identity is stored and the Users column shows unavailable with its reason, never 0. Erase one user by email: the count-only preview names the matching records, and afterwards the value is gone from search, facets, issue views, exports and the next archive, the receipt and audit carry no value, and restoring an older archive is refused.

  SDK-010 user identity and opt-in request capture inherit the identity/privacy policy here: user id, email and IP for users affected, request cookies, bodies and environment must remain subject to field policy and preview before capture. Until SDK-003 and this policy ship, user is excluded with identity_policy_unavailable and those request fields with request_policy_excluded; no identity capture is implied by event fidelity.

  *Status:* partial. Four-field id/email/username/ip_address keep/hash/drop policy, count-only preview, stale approval refusal, audited atomic stricter conversion and later intake now exist. The owner issue section shows known and unattributed users; exact-project read-only grants and packets receive counts only. Unmodified browser and Python programs reconcile with a reference collector with only DSN changed: three explicit identity types and two literal IPs count 5 known users; two auto-address visitors stay unattributed. Hash preserves the count without raw values in storage, views, packets or archives; drop shows unavailable with its reason. Native random-client counts agree with repair exposure. Migration 0066 preserves populated upgrades, private archive restore and project/installation-owner erasure; a successor chooses a fresh policy above the safe historical revision floor. Settings and issue sections pass 1440/390 overflow and serious Axe checks with no icon-only controls. Evidence: `src/domain/identities/`; `src/ui/workbench/IdentityPolicy.tsx`; `src/ui/workbench/AffectedUsers.tsx`; `migrations/core/0073_identity_policy.sql`; `tests/sentry-sdk.mjs` ([SDK-008] identityFlow); `tests/identity-flow.mjs`; `tests/execution/exposure.mjs`; `tests/old-archive.mjs`; `tests/owner-erasure.mjs`; `docs/SENTRY-IDENTITY.md`. Gap: Default ADOPTED: all four fields drop; keep/hash require an explicit owner choice. The clause's keep-as-sent default remains an open ruling. Project creation policy display, name/geo/segment/custom/default-PII fields, per-field session DID policy, user search/facets and saved-search previews, project member identity roles, end-user erasure by email, organization floor (TEAM-001), MIG-001 import/dual run, issue-stream/sort, alert/report/cohort shared figures remain absent. The Worker exposes no connecting socket address: auto remains unavailable, so the specified five-user acceptance using two auto visitors is unproven. No forwarded header or tunnel is trusted; SDK-021's existing open rule is unchanged. SDK-005 session DID stays keyed-hash-only.

- **SDK-009 — Release identity from unmodified Sentry SDKs: no release, automatic releases, ordering and plain Resolve.** In Sentry a `release` is optional and needs no registration first, so Spool accepts Sentry SDK events and sessions with the release identity unmodified SDKs send, on every SDK-001 runtime, without a CI step:
  - **No release.** An event with no `release` is accepted, grouped and stored with release shown as "none". It counts in issue totals, the issue stream, FIND-001 search (`!has:release`), ALERT-001 conditions and FIND-002 dashboards. It is excluded only from release-scoped figures (release history, per-release counts, SDK-005 adoption and crash-free rates by release, REL-002 comparison), and each of those names how many events had no release.
  - **Automatic release creation.** The first event or session carrying a `release` (with or without `dist`) that the project has not seen creates that release, as Sentry does, whether the SDK took it from configuration, `SENTRY_RELEASE`, an inferred git commit SHA (Python, Node), the Apple default `CFBundleIdentifier@CFBundleShortVersionString+CFBundleVersion`, the Android, React Native or Flutter default `package@versionName+versionCode`, or a build plugin's injected value. An absent `dist` is its own identity and never means "latest". The release records its first-seen time, first environment and the SDK name and version that created it, and is labeled "auto-created" until CI registers commits, artifacts or a deploy for it. Later registration of the same name through REL-001, `sentry-cli releases new/set-commits/finalize/deploys` or a build plugin (SRC-003) enriches that release and removes the label; it never splits it or changes its first-seen time. A name Sentry's release naming rules refuse (empty, `.`, `..`, `latest`, containing a newline, tab, `/` or `\`, or over 200 characters) creates no release: the event is accepted with release "none" and an "invalid release name" processing note counted per reason. When the name is a full commit SHA that exists in a repository linked through SRC-002, the release is associated with that commit, so suspect commits and TEAM-004 resolution work without a CI step.
  - **Ordering rule.** Each project shows its release ordering rule in project settings. One transitive total order governs release lists and exports, resolve in the current or next release, TEAM-004 resolution, regression, `release:latest` and REL-002 comparison. Lists use ascending order (a descending view reverses that same order); "latest" is always its final release, never a separately guessed version or registered sequence.
    - **Default: first seen.** Order all releases by first-seen time, with registration counting as seen when it precedes intake. Equal first-seen times are broken by release name in UTF-8 byte order. Later enrichment never changes first-seen time.
    - **Optional: semver.** All names that parse as semantic versions, including `package@1.2.3+45` and `1.2.3`, come first, ranked by semver precedence (major, minor, patch and prerelease; build metadata does not affect precedence). Equal precedence is broken by first-seen time, then release name in UTF-8 byte order. Every non-semver name (SHA, date or free text) follows the semver releases, ordered by first-seen time and then release name in UTF-8 byte order. A pair never switches comparison rules based on the other release's name.
    - **Registered sequence only.** A maintainer can instead choose the stricter rule Spool's native intake uses: order by registered sequence, and refuse a Sentry SDK event or session with no release, or with an unregistered release or `dist`, with its named reason (`missing_release_register_required` or `unregistered_release_or_build`) and a pointer to registration. Each refusal is counted under that reason in project outcomes, BILL-001 usage and the MIG-001 dual run.

    A rule change is previewed (which resolved issues' regression boundaries move), audited and applies to later events. First-seen, semver and registered total orders now share the same list, latest, preview, current-resolution and regression comparison. Existing cached version keys are upgraded without changing first-seen times.
  - **Plain Resolve.** Resolve with no release, in the issue view, bulk triage (TEAM-003) and chat actions (ALERT-005), regresses the issue on the next accepted event in any release or with no release, as in Sentry, and fires the ALERT-001 regression condition once. Resolve in the current, next or a named release keeps ERR-006's older-release protection under the project's ordering rule. An event with no release on an issue resolved in a release cannot be ordered, so it does not reopen the issue; it is counted on the issue as "seen with no release after resolve", shown on its timeline and offered as an ALERT-001 condition.
  - **Bounds.** Automatic creation obeys SDK-006 filters (including release patterns and allowed domains for browser DSNs) and BILL-001 key rate limits. A maintainer can limit automatic creation to release names matching a pattern; an event whose release falls outside it is accepted with release "none" and a counted reason, never refused.

  **Acceptance evidence:** With only the DSN changed, send unmodified Node SDK errors with no release and with an inferred SHA release; constructed envelopes exercise the wider release formats. SDK-012 inherits the Python journey; SDK-015 to SDK-018 inherit the Apple, Android, React Native and Flutter release identities. Confirm all are accepted and create issues and alerts, the two releases appear as auto-created with first-seen time and creating SDK, and the release-less events count in issue totals and search and are named as "no release" in release-scoped views. Register one of those releases afterwards through the native release API and confirm it enriches the same release; SRC-003 inherits the sentry-cli and build-plugin journey. Plain-resolve one issue and send the same error in the same release: it is Regressed and one regression alert fires. Resolve another issue in the next release across two auto-created semver releases (`app@1.2.0`, `app@1.10.0`) and two SHA releases: regression follows the stated order, an older-release event does not regress it, and a release-less event is counted on the issue without reopening it. Create a mixed history first seen in this order: `1.2.0`, `abc123`, `1.10.0`, `1.2.0-rc.1`, `def456`. Under default first-seen order, every list and export returns that order and latest is `def456`. Under semver order, every list and export returns `1.2.0-rc.1`, `1.2.0`, `1.10.0`, `abc123`, `def456`, and latest is `def456`. Repeat calls under each setting, sort every permutation of the five releases to the same result, and check all comparison triples for transitivity. Include equal first-seen timestamps and semver names with equal precedence but different build metadata to prove the first-seen and byte-order tie breaks. Confirm `release:latest`, release comparisons and regression use the chosen order. Send an event with an invalid release name and confirm it is accepted as release "none" with its counted note. Switch the project to "registered sequence only" with its preview and confirm an unregistered release and a missing release are each refused with the named reason and counted in project outcomes, usage and the MIG-001 dual run.

  Existing event release identity is complete. SDK-005 inherits sessions; SRC-003 sentry-cli and build-plugin enrichment; SRC-002 and TEAM-004 linked full-SHA association; ALERT-001 release-less conditions; SDK-001 and SDK-012 to SDK-019 unmodified runtime/device qualification; MIG-001 dual-run reconciliation; ALERT-005 chat Resolve. Each inherits the sentences and acceptance above before shipping its capability. The owner acts as maintainer until TEAM-001. Next freezes the latest release at resolution time and regresses strictly later; named resolution regresses at the chosen existing release or later. No-release occurrences remain counted without reopening either. Legacy no-dist events and observed build records are migrated using retained Sentry dist evidence. Where retention removed that evidence, old registrations and artifacts keep their original explicit identity because their intended dist cannot be recovered. Absence and explicit valid SDK dist values cannot collide for new intake.

- **SDK-010 — Sentry event fidelity: exception chains, frames, local variables, tags, contexts and request.** Every `event` that SDK-007 admits from an unmodified Sentry SDK (through `/envelope/` or `/store/`) keeps the data below. Issue detail, FIND-001 search, GROUP-001 grouping, SDK-003 scrubbing and API-001 export use it. Every admitted field in this list is retained at conversion subject to the explicit capture-policy exclusions below, each named on the event. Any trimming is named on the event and counted in SDK-007 capability diagnostics, never silent. An event is never refused because it has an exception chain, an exception group, frame variables, many frames or no stack trace.
  - **Exception chain.** Every `exception.values` entry is kept in SDK order, each with its `type`, `value`, `module`, its own stack trace and its `mechanism` (`type`, `handled`, `synthetic`, `source`, `is_exception_group`, `exception_id`, `parent_id`). This covers:
    - JavaScript and Next.js `error.cause` chains from the default LinkedErrors integration (five levels);
    - Python `raise … from` and implicit `__context__` chains;
    - Python 3.11+ `ExceptionGroup`/`BaseExceptionGroup`, including `asyncio.TaskGroup` failures, with every child;
    - Java/Kotlin `Caused by` and suppressed exceptions;
    - .NET `InnerException` and `AggregateException`;
    - Go wrapped errors.

    Exception groups are accepted on every runtime. Issue detail shows each exception with its own frames, marks the root cause, and shows exception-group children as a tree under "Related Exceptions", as Sentry does. The issue title follows Sentry's rule: the type and value of the exception Sentry would title the issue with. FIND-001 searches every exception in the chain (`error.type`, `error.value`, `error.mechanism`, `error.handled`, `error.unhandled`).
  - **Frames.** Each frame keeps `filename`, `abs_path`, `module`, `package`, `function`, `raw_function`, `symbol`, `lineno`, `colno`, `in_app`, `platform`, `pre_context`, `context_line`, `post_context`, `vars`, `instruction_addr`, `symbol_addr`, `image_addr`, `addr_mode` and `trust`, plus the event's `debug_meta` images for SDK-002 symbolication.
    - **Frame bound.** Spool keeps up to 1,000 frames per stack trace, above every SDK-001 runtime's default capture. Beyond that it removes middle frames, keeps the 500 innermost and 500 outermost, and shows "N frames omitted" in their place.
    - **Variable bound.** Frame variables are kept as sent, within SDK-011's 1 MiB event item limit, to 10 levels of nesting and 16 KiB per value. A deeper or longer value is cut with a visible mark.
    - **SDK trimming.** The SDK's own `_meta` trimming and filtering remarks are kept and shown.

    Issue detail shows each frame's SDK-sent source context lines (`pre_context`, `context_line`, `post_context`), labeled as sent by the SDK and kept distinct from ERR-005 mapped source and SRC-002 repository links. It also shows the frame's local variables, expandable by key. A frame whose variables set `__traceback_hide__` to true is hidden from the view and from grouping (GROUP-001). A raw stack trace view shows the whole chain as text in the runtime's own format (Python traceback, JavaScript `Error.stack`, Java `Caused by`), minified or original. It has one-click copy and shows only what the viewer's role and the scrubbers allow.
  - **Event data.** Spool keeps:
    - `level`, `logger`, `transaction`, `server_name`, `environment`, `dist`, `platform`, `modules` and `fingerprint`;
    - `sdk` (name, version, integrations and packages);
    - `message` and `logentry` (`message`, `params`, `formatted`);
    - `tags`, both SDK automatic tags and custom `setTag` values;
    - `contexts`: browser, os, device, runtime, app, gpu, culture, cloud_resource, trace, response, state, feature flags and custom contexts;
    - `request`: `url`, `method`, `query_string` after ERR-003 query scrubbing, and `headers`, `env`, `cookies` and `data` under SDK-003 rules and SDK-008;
    - `extra`;
    - `threads`, with each thread's stack, `crashed`/`current` flags and state;
    - every breadcrumb the SDK sends (its default 100), each with type, category, level, timestamp, message and data.

    Spool derives Sentry's event tags: `level`, `handled`, `mechanism`, `environment`, `release`, `dist`, `transaction`, `url`, `server_name`, `browser`, `browser.name`, `os`, `os.name`, `device`, `device.family`, `runtime`, `runtime.name` and `user` (SDK-008). Each event shows its tags, contexts, request and extra as structured sections. Every tag is a FIND-001 search key and facet. Issue detail shows a per-issue tag summary that lists each tag key's top values, with counts and percentages over all the issue's events and an "other" bucket.
  - **Message events.** A `captureMessage` event, or any event with no exception and no stack trace, is accepted as an issue with its level and tags. It is grouped by its message template (`logentry.message` before parameters, otherwise `message`). A stack trace sent by `attachStacktrace` is shown and used for grouping.
  - **Grouping, scrubbing and egress.** GROUP-001 groups over the whole exception chain and exception group. SDK-003 server rules, ERR-003 scrubbers and default secret-name masking run on every kept field, including frame variables, context lines, exception values, request, contexts, extra and thread stacks, before storage. ERR-007 packets gain the chain, frame identities, tags and contexts within their 256 KiB bound and named truncation. SDK-sent context lines and frame variables reach agents or model providers only through AI-001's previewed field selection.

  **Acceptance evidence:** Exercise the following conversion journeys through admitted envelopes, with unmodified Node/browser intake. SDK-012 inherits the unmodified Python/Java default-integration journey with only the DSN changed.
  - A Python `raise ValueError(...) from KeyError(...)` whose frame locals hold a `password` and an ordinary value. Confirm both exceptions appear in issue detail with their own frames, SDK-sent source context lines and local variables. Confirm the `password` local is masked in storage, issue views, packets and exports while the ordinary local survives.
  - The same wrapper exception with two different root causes. Confirm two issues and two ALERT-001 new-issue alerts.
  - A Python `ExceptionGroup` with two children, and an `asyncio.TaskGroup` failure. Confirm each is accepted and the children appear under Related Exceptions.
  - A Node error with `cause`, a Next.js server error wrapped with `cause`, and a Java `Caused by` chain. Confirm each chain is shown with its root cause marked.
  - A browser event with `setTag("tenant","acme")` and the SDK's browser and os contexts. Confirm the tags and contexts appear on the event, the issue's tag summary shows `tenant`, `browser.name` and `os.name` with counts and percentages, and `tenant:acme browser.name:Chrome` finds the issue.
  - A Django error with `request` data. Confirm the URL, method and allowed headers show while the cookie and authorization headers are scrubbed.
  - A bare `captureMessage("quota exceeded for %s", ...)`. Confirm it is accepted as an issue grouped by the template.
  - A 1,200-frame recursion. Confirm 1,000 frames are kept with "200 frames omitted" shown.
  - Copy the raw stack trace of the Python chain. Confirm the copied text shows both tracebacks with no masked value revealed.

  Current capture excludes user identity, request cookies, bodies and environment with named processing notes until SDK-003/SDK-008 opt-in field policies and previews exist. Query strings are retained after decoded secret-name masking and ERR-003 scrubbing, bounded to 16 KiB with a named trimming note. SDK-003 inherits custom server rules; AI-001 previewed agent field selection; SDK-011 transport/item limits; SDK-012 full unmodified Python/Java qualification; ERR-005/SRC-004 the wider map projection. These inherited capabilities keep their own status and acceptance; no user identity or raw request opt-in is implemented here.

- **SDK-011 — Sentry intake encodings, published size limits and per-item refusal.** Everything an unmodified Sentry SDK sends with its default transport gets through Spool's intake door. This covers SDK-007's `/envelope/`, `/store/`, `/minidump/`, `/unreal/` and `/security/` endpoints, the SDK-001 tunnel handlers and the first-party ingest subdomain.
  - **Encodings.** Request bodies are accepted uncompressed or with `Content-Encoding` `gzip`, `deflate`, `br` (Brotli) or `zstd`, and with or without a `Content-Length` (chunked transfer). This includes the Python SDK, which uses Brotli whenever the `brotli` module is installed. Decompression is streamed and stops at the limits below, so a decompression bomb is refused as too large without exhausting memory. An encoding outside this list is refused with 415 naming the encoding, and the refusal is counted.
  - **Published limits.** Setup, documentation and capability diagnostics publish these limits, each at least equal to Sentry's documented ingest limits:
    - 40 MiB for a compressed request;
    - 200 MiB for an envelope after decompression, including all items;
    - 1 MiB for each event (error or transaction), span, log or metric item;
    - 100 KiB for a check-in item;
    - 4 KiB for a client report item;
    - 50 MiB for a profile item;
    - 10 MiB for a compressed replay item and 100 MiB after decompression;
    - 200 MiB of uncompressed attachments per event, covering attachments, screenshots, view hierarchies, minidumps, Apple crash reports and Unreal crash files, including through `/minidump/` and `/unreal/`;
    - 100 sessions per envelope and 100 session aggregate buckets per `sessions` item.

    A maintainer can lower a project's limits, with a preview of affected recent traffic, but cannot raise them above the published figures. Attachment, minidump, profile and replay items stream to the isolated storage named in the boundaries and are never held whole in request memory.
  - **Per-item refusal.** An item over its limit, or an item that fails to parse, is refused alone with its reason (`item_too_large` or `invalid_item`, with the item type), and the rest of the envelope is accepted. The response and a `client_report`-compatible outcome name the refused item. Only a request over the compressed-request or decompressed-envelope limit is refused whole, with 413 and the limit named.
  - **Counting.** Each refusal, whether an unsupported encoding, an oversized request, an oversized item or an invalid item, is counted per item type, reason, SDK name and version in project outcomes, SDK-007 capability diagnostics, BILL-001 usage and the MIG-001 dual run. None of them consumes billable quota.

  **Acceptance evidence:** With only the DSN changed:
  - Send errors from an unmodified Python SDK with `brotli` installed. Confirm the issue is created.
  - Send `deflate`, `zstd`, `gzip`, uncompressed and chunked-transfer envelopes. Confirm each is accepted. Send an unsupported encoding and confirm a counted 415 that names it.
  - Send a 900 KiB error event. Confirm it is accepted.
  - Send an iOS and an Android crash with `attachScreenshot` and a 2 MiB view hierarchy, an Electron crash with a 5 MiB minidump through `/minidump/`, and a mobile replay segment near the 10 MiB compressed limit. Confirm each is stored and viewable by a permitted member.
  - Send one envelope holding a 1.5 MiB event item and a valid error. Confirm the error is accepted and the oversized item is refused alone with `item_too_large`. Confirm the refusal is counted in project outcomes, capability diagnostics, BILL-001 usage (no quota consumed) and the MIG-001 dual run.
  - Send a small compressed body that expands past 200 MiB. Confirm a 413 naming the limit, with no memory exhaustion and nothing stored.
  - Lower one project's attachment limit with its preview. Confirm a larger screenshot is refused alone and counted.

- **SDK-012 — Unmodified server-runtime SDKs: Python, Go, Java/JVM, Ruby, PHP, .NET, Rust and Elixir.** Each runtime passes the SDK-001 qualification run, in one push Verify job per runtime with its toolchain.

  **Acceptance evidence:**
  - Q1 to Q7 for each of the eight runtimes.
  - **P1 (inherited from SDK-009):** unmodified Python no-release and inferred-SHA intake, including a release-less alert and release-scoped no-release counts.
  - **P2 (inherited from SDK-010):** the unmodified Python SDK with default integrations:
    - `raise … from`;
    - an `ExceptionGroup`;
    - default `include_local_variables`;
    - SDK context;
    - Django request data over a real request.
  - **J1 (inherited from SDK-010):** unmodified Java `Caused by` and suppressed chains.

  Constructed envelopes qualify conversion only.

- **SDK-013 — Unmodified Electron SDK.** Errors in the `@sentry/electron` main and renderer processes pass Q1 to Q7 in a packaged app run under a virtual display in a push or scheduled job. Native minidumps remain SDK-002 and SDK-011.

  *Status:* done. [SDK-013] `tests/sdk-runtimes.mjs electron` and `tests/runtimes/electron.mjs` prove Q1–Q7 for main and renderer in the same packaged @sentry/electron 8.3.0 app under Linux Xvfb. Default integrations and wizard telemetry are enabled, with the supported online transport and native minidumps explicitly disabled for both collectors. Ordinary sessions remain on; native minidumps and abnormal-session recovery remain outside this JavaScript qualification. Unsupported telemetry stays counted under SDK-007, with persistence owned by SDK-025. The public issue and diagnostics screens are read at 1440 and 390; Electron is never launched on macOS.

- **SDK-014 — Unmodified Unity SDK.** A Unity player build with the Sentry Unity SDK passes Q1 to Q7. The CI job needs an activated Unity license. Obtaining one is engineering work recorded here, not a waiver.

- **SDK-015 — Unmodified iOS (Apple) SDK.** A `sentry-cocoa` test app passes Q1 to Q7 on an iOS simulator or device in a named macOS job, with mobile replay, feedback and screenshot or view-hierarchy attachments, and a crash sent on the next launch (Q3). SDK-009 inherited: the default `CFBundleIdentifier@CFBundleShortVersionString+CFBundleVersion` release is auto-created, with release-less alerts and release-scoped no-release counts. Real-device crash and symbol pipelines stay with SDK-002.

- **SDK-016 — Unmodified Android SDK.** A `sentry-android` test app passes Q1 to Q7 on an emulator or device in a named job, with mobile replay, feedback and attachments. SDK-009 inherited: the default `package@versionName+versionCode` release is auto-created, with release-less alerts and release-scoped no-release counts.

- **SDK-017 — Unmodified React Native SDK.** A `@sentry/react-native` app passes Q1 to Q7 on both iOS and Android, for JS-layer and native-layer errors. SDK-009 inherited: the React Native default release identity, with release-less alerts and release-scoped no-release counts.

- **SDK-018 — Unmodified Flutter SDK.** A `sentry_flutter` app passes Q1 to Q7 on both iOS and Android, for Dart and platform errors. SDK-009 inherited: the Flutter default release identity, with release-less alerts and release-scoped no-release counts.

- **SDK-019 — Unmodified Kotlin Multiplatform SDK.** A shared module using `sentry-kotlin-multiplatform` passes Q1 to Q7 from its JVM/Android and iOS targets.

- **SDK-020 — Guided setup command and published framework setup.** A guided setup command, comparable to the Sentry setup wizard:
  - detects the framework;
  - installs the SDK;
  - writes the DSN, release and source-map configuration as a reviewable diff;
  - sends a test event;
  - writes nothing when it refuses.

  Spool publishes framework setup for React/Next.js, Express, Django/FastAPI, Spring, Rails, Laravel and ASP.NET Core. Setup names Sentry's `tunnelRoute` limitation and its replacement (SDK-021).

  **Acceptance evidence:**
  - **G1:** run the command on a fresh Next.js app and on a fresh Django app; the applied change equals the reviewed diff.
  - **G2:** the source-map configuration is written and maps a real error.
  - **G3:** the test event is accepted, and only Spool's receipt counts it.
  - **G4:** a bad DSN or an unsafe path writes nothing.
  - **G5:** the seven framework guides are published.

  *Status:* done. G2 is a JavaScript-framework point, proven on Next.js by the [SDK-020] packed setup journey in `tests/setup-flow.mjs`; Django states that Python has no source maps to configure.

- **SDK-021 — Tunnel handlers and ad-blocker delivery.** Sentry's Next.js `tunnelRoute` rewrite only targets Sentry's hosted ingest, so Spool ships two handlers for the SDK's standard `tunnel` option:
  - a drop-in Next.js tunnel route handler;
  - a generic server tunnel handler (Node and Python).

  Both check the envelope's DSN header against the project and forward the client address for SDK-008.

  **Acceptance evidence:** With a standard ad-blocker list enabled in a browser, deploy a Next.js app first with `tunnelRoute` (setup shows the named limitation), then with the Spool tunnel handler. Confirm every browser error arrives through the handler and reconciles in the MIG-001 dual run.

- **SDK-022 — First-party ingest subdomain.** Spool serves project ingest on a buyer-owned first-party subdomain (CNAME with managed TLS) that the DSN names. The hosted deployment and the DNS zone are engineering work recorded here.

  **Acceptance evidence:** Repeat the SDK-021 ad-blocker deployment with the subdomain DSN. Confirm every browser error arrives and reconciles in the MIG-001 dual run.

- **SDK-023 — JavaScript Loader Script per DSN key.** Sites that embed Sentry's Loader Script (`js.sentry-cdn.com/<key>.min.js`) get a Spool loader script per DSN client key, served from Spool or the SDK-022 subdomain. Its SDK version and its tracing, replay and feedback options are set in the key's settings, and lazy loading and `Sentry.onLoad`/`sentryOnLoad` behave as before. The real-organization loader-key inventory and replacement listing are carried by MIG-001 (ct carve, 23 October 2026). SDK-009 is inherited: loader events without a release are accepted and counted, and explicit release/dist identity and grouping match the directly bundled browser SDK.

  **Acceptance evidence:** Replace a site's Sentry loader tag with the Spool loader, configured with the same key settings. Confirm lazy loading, `Sentry.onLoad` and an error capture.

  *Status:* done. `tests/sentry-sdk.mjs` ([SDK-023] `loaderFlow`) and `tests/loader-flow.mjs` replace a site's tag with `/sdk/<public-ingest-key>.min.js`, prove lazy buffering, first capture and uncaught-error delivery through API/UI, eager loading, both ready hooks, force loading, per-key settings on reload, identical refused-key answers and direct-SDK release/dist/grouping/outcome identity. `tests/loader-upgrade.mjs` proves the same existing key captures before and after migration 0061; `tests/old-archive.mjs` preserves populated released rows. Settings archive/restore and project erasure run through public doors. Retained dialog and occurrence views: `docs/retained-verification/sdk023/`, 1440 and 390, reflow and serious/critical Axe. No icon-only control on the touched screen. The browser SDK ships with Spool, with optional capture off by default; the unchanged intake applies SDK-006. The MIG-001 inventory/replacement-tag sentence is retained verbatim there under ct's 23 October carve. No real provider call, device or consent was used.

- **SDK-024 — Cron check-ins routed to Uptime.** Spool accepts Sentry SDK check-in envelopes (`capture_checkin`, `@monitor`, `Sentry.withMonitor`) at the DSN and forwards them to the buyer's connected Uptime heartbeat, linking the job's errors to it. Without a connection they are counted as unrouted in capability diagnostics, never silently dropped.

  **Acceptance evidence:** Send one check-in with a connected Uptime heartbeat and one without.

  *Status:* partial. `tests/sentry-sdk.mjs` ([SDK-024] `checkInFlow`, `tests/checkin-flow.mjs`) runs one unmodified @sentry/node 11.6.0 program (`withMonitor` around a succeeding job, a throwing job and an unconnected monitor) against a reference collector and against Spool with only the DSN changed: the double sees `/start` then `/success`, and `/start` then `/fail`, at the connected capability URL with an empty body and no Sentry field; the unconnected monitor is counted `check_in_unrouted` and sends nothing; check-ins create no occurrence; the job's error is read through the API and UI with the check-ins sharing its trace. Disabled connections, missing egress, an oversized item, an invalid item, an enabled inbound filter, a disallowed Origin, unknown and revoked keys, a receiver answering 500 and one answering too late each forward nothing or one counted attempt while the envelope's other items are accepted. Receiving duties kept: SDK-006 (Origin/Referer and inbound filters before acceptance, truthful filtered accounting), SDK-011 (100 KiB item limit refused alone, a per-project minute bound) and SDK-007 (every check-in counted under one bounded reason in project outcomes and on the Capture receipts screen). Connections and links are not archived, so a restore is inert; project erasure removes both; migration 0062 upgrades a populated project with forwarding off. Screens at 1440 and 390:. Gap: The receiver in the proof is a recorded double of Uptime's documented heartbeat door at the egress edge: no real Uptime installation received a receipt, and DONE needs Uptime's own heartbeat route (run-uptime main read at `9f50e5050d206551ca4c7e2af8dbbe2cb5b405b5`, not run). Linking: the unmodified Node SDK (`@sentry/core` 11.6.0 `captureCheckIn`, `contexts.trace`) and Python SDK (`sentry-sdk` 2.72.0 `scope.py` `_apply_contexts_to_event`) stamp the check-in and the job's errors with one trace id, which Spool shows on the occurrence (Node proven through the UI and API; Python read from source only); sentry-go v0.50.0 (`interfaces.go` `checkInMarshalJSON`) and sentry-elixir 14.0.0 (`lib/sentry/check_in.ex`, caller-supplied `contexts`) send no trace on a check-in, so their errors have no link. Sentry's duration, monitor config, release, environment and check-in id have no receiving field in Uptime's heartbeat door and are not forwarded; receipts keep arrival order. Defaults ADOPTED: DONE needs the real Uptime door; only what the SDK data truthfully carries links an error to a check-in. No real provider call, device, live Uptime installation or consent was used.

- **SDK-025 — Persisted non-error outcomes for every SDK-001 runtime.** For each runtime, the session, trace, replay, log, attachment and feedback-widget items from its qualification run are persisted and reconciled through the public UI and API, in the clauses that own them (SDK-004, SDK-005, SDK-007, CTX-001, CTX-002, API-001).

  **Acceptance evidence:** As each owning clause ships storage, rerun every family's qualification run and reconcile the persisted issue, release, session, trace, replay, feedback, attachment and discard outcomes.

### Investigation and source

  SDK-010 inherits the published event-item and transport limits here. The current wire bounds remain named engineering gaps in SDK-011 and do not become full Sentry-equal limits merely because conversion retains the admitted event.

- **GROUP-001 — Explainable grouping and durable corrections.** Group occurrences stably across builds and runtimes, explain the fingerprint/rule version, support SDK fingerprints and project grouping rules, and preview future rule effects against retained events. Bulk split/merge corrections preserve original grouping, alert/repair coverage and undo provenance. New intake follows the chosen versioned rule; historical regrouping is explicit and cannot erase previous failure evidence. Stack trace rules honor the per-frame `in_app` flag and the in-app include/exclude options that unmodified Sentry SDKs send, and let a maintainer mark frames in-app or not in-app (`+app`/`-app`) and include or exclude them from grouping (`+group`/`-group`) by path, module, package, function and platform family (Sentry's `stack.abs_path`, `stack.module`, `stack.package`, `stack.function` and `family` matchers), previewed against retained events and applied to later intake. The issue view collapses frames that are not in-app, and grouping uses in-app frames when any exist; MIG-001 imports Sentry stack trace and fingerprint rules. The default rule groups over the whole exception chain SDK-010 keeps, processing each exception in turn as Sentry's default does. The same wrapper exception with different root causes therefore makes different issues. An exception group is grouped by its top-level exception and its children. Frames hidden by `__traceback_hide__` are left out of grouping. A message event with no stack groups by its message template. Fingerprint rules can match any exception in the chain (`error.type`, `error.value`), the message, the level, the logger, tags and SDK name, as Sentry's fingerprint matchers do. Each event has a grouping information view. It shows the rule version, the variant used (exception chain, stack, message or custom fingerprint) and, per exception, which frames and values contributed to the hash and which did not, with the reason (not in-app, hidden by a `-group` rule, or `__traceback_hide__`). The owner acts as maintainer until TEAM-001 provides project roles. Native JavaScript, Python and Go accept opt-in versioned path/function/family stack rules and type/message/family fingerprint rules; absent native module/package/tag/SDK fields are named unavailable. Without a matching rule their native v1 identities remain unchanged. Historical regrouping means an explicit selected-occurrence correction with preview, version, audit, immutable original membership and guarded undo; rule activation applies forward only. Policy changes retain repair coverage gaps and never replay alerts or alter loss counters. TEAM-001 must enforce the maintainer authority before its role doors ship, and MIG-001 must import and preview grouping rules before migration completion.

  **Acceptance evidence:** Capture equivalent and distinct failures across builds, preview a custom rule, apply it to future and explicitly selected historical events, undo a correction and inspect alert rates, immutable originals and repair gaps. Add a `stack.module:vendor.* -app` rule and a `-group` rule, preview them, and confirm later events collapse those frames in the issue view and group by the remaining in-app frames, and that a frame an unmodified Sentry SDK sends with `in_app: false` is collapsed. Send one wrapper exception with two different root causes and confirm two issues, then open each event's grouping information view and confirm it names the chain variant and marks the contributing and non-contributing frames with reasons. Add a fingerprint rule on `error.type` of the inner exception and confirm later events follow it. Send a Python frame with `__traceback_hide__` set and confirm it is hidden and excluded from the hash.

- **FIND-001 — Search, facets and saved investigation views.** Search the entire authorized retained corpus by time window, message, stack/function, project/team, environment, release (including `release:latest` under the project's SDK-009 ordering rule and `!has:release` for events sent with no release), severity, priority (TEAM-003), status, owner, every tag SDK-010 keeps or derives (SDK automatic tags such as `browser.name`, `os.name`, `device.family`, `runtime.name`, `url`, `transaction`, `server_name`, `handled`, `mechanism` and `level`, and every custom `setTag` key), any exception in the chain (`error.type`, `error.value`, `error.handled`), the `user.id`, `user.email`, `user.username` and `user.ip` keys under SDK-008's identity policy and role scope, and approved event properties. The issue stream shows and sorts by affected users (SDK-008) and by priority. Facets, counts, ordering and cursor pagination reflect the full query. A For Review inbox per project and team lists new, regressed and escalating issues that no member has reviewed yet, with a count; a member marks one or many reviewed, and it leaves the inbox for everyone with an audited actor. Save/share views and deep links without conferring access; exports use the same query and report bounds or refusals rather than silently truncating.

  *Status:* partial

  **Acceptance evidence:** Ingest more than the current list limit across projects/releases, find an older off-page event with combined filters, open the For Review inbox, mark an issue reviewed and confirm it leaves the inbox for a teammate, save a view, open it as permitted/forbidden teammates and reconcile query counts and export. Search `user.email:<a customer's address>` and confirm exactly that user's issues and user-facet counts, repeat as a read-only collaborator and confirm the values are hidden, and filter and sort the stream by priority and by affected users. Search `tenant:acme browser.name:Chrome` and `error.type:KeyError` over events sent by unmodified Sentry SDKs, and confirm the matching issues and facet counts, including an issue whose `KeyError` is the inner cause of a wrapper exception.

- **FIND-002 — Impact, trends and team reporting.** Issue detail shows every exception in the chain with its own frames and exception-group children under Related Exceptions (SDK-010). It shows the SDK-sent source context lines and local variables of each frame, labeled apart from ERR-005 mapped source and SRC-002 repository links, and the event's tags, contexts, request, extra, threads and breadcrumbs. It has a per-issue tag summary (top values per key, with counts and percentages over all events in the issue) and a raw stack trace view with copy. An All Events list shows every retained event in the issue, filtered by any FIND-001 query (tags, release, environment, user), with oldest, latest, recommended (the most complete recent event), previous and next event navigation; the detail view follows the event chosen. It also shows first/last occurrence, occurrence totals, distinct affected users (SDK-008's one definition, with the count of events that had no user key) and sessions, rate and release history. Release-scoped figures (release history, per-release counts, SDK-005 adoption and crash-free rates by release, REL-002 comparison) exclude events sent with no release and name how many there were (SDK-009); every other figure counts them. Dashboards report error volume, new/regressed/resolved backlog, time to acknowledge/repair, team ownership and release stability with transparent time zones, sampling, retention and dropped-event denominators. Custom dashboards hold widgets that run FIND-001 queries (count, rate, affected users or sessions, grouped by any approved field), and a free-form event query table saves and shares queries. Share permissioned reports and export CSV/JSON.

  *Status:* partial

  **Acceptance evidence:** Open a multi-release issue and a team report over a known event/session set that includes events sent with no release (counted in totals, excluded and named in release-scoped figures); reconcile totals, affected counts and triage durations, compare time zones, build a custom widget and saved event query that match the same totals, and verify a read-only export omits inaccessible projects. Open an issue from an unmodified Python SDK chained exception and confirm the chain, context lines, local variables, tags, contexts, request and tag summary match the events sent, then copy the raw stack trace. Open that issue's All Events list, filter it by `tenant:acme`, step from the oldest to the latest event and confirm the detail follows each chosen event.

- **SRC-001 — Build artifacts and CI pipelines.** Automate exact-release/debug-ID artifact publication from Vite, webpack, Rollup and esbuild builds in GitHub Actions and GitLab CI, through Spool's own CLI and plugins and through the unmodified sentry-cli subcommands and Sentry build plugins enumerated in SRC-003. Verify upload checksums, required artifact sets, access and retention before deployment; expose incomplete builds and support safe late artifacts. Source bundles and native symbols are private, separately authorized and portable, with the capacity, map formats, retention and per-file failure reporting SRC-004 publishes; a build's full artifact set is stored for every release.

  **Acceptance evidence:** Build equivalent minified apps with each named bundler, upload from GitHub Actions and GitLab CI with Spool's CLI and with each SRC-003 path using deploy-only authority, capture a real failure and check mapped frames; deny reads/writes outside artifact scope and show a failed/incomplete upload. Upload a second and third release of the same build and confirm every map of each release is stored and used.

- **SRC-002 — GitHub, GitLab and Bitbucket source context.** Connect GitHub, GitLab and Bitbucket with explicit repository grants. Link stack frames to exact revision/file/line, ingest releases and included commits, read CODEOWNERS, and show suspect commits with reasons and uncertainty. When an issue first appears in a release that includes a PR/MR, Spool comments once on that PR/MR with the issue link, short ID and suspect reason. Frame paths map to repository paths through per-repository code mappings (a stack root such as `webpack://_N_E/./src/`, `app:///` or `/app/` to a source root and branch), derived automatically from in-app frames that match repository files and editable by maintainers; MIG-001 imports Sentry's code mappings, and an unmapped frame says so rather than linking a guessed path. Handle renames, monorepos and revoked/private repositories without leaking source. GitHub App and GitLab application setup, credential rotation, webhook signature verification and read-back reconciliation are part of delivery.

  *Status:* partial

  Before this capability ships, every new human/service action, denial, export and notification inherits AUDIT-001: safe permanent actor/subject aliases, time, action and truthful outcome; permissioned organization cursor history/export; append-preserving portability and erasure that removes attribution links without relabeling old facts.

  Connected included-commit read-back for REL-001 belongs to SRC-002; caller-recorded SHAs never claim repository ancestry.

  **Acceptance evidence:** Connect a private repository on each host, deploy a commit that changes the failing frame, follow its source link and suspect explanation, see one comment on the introducing PR/MR, revoke the grant and inspect immediate denial without stale privileged reads. Confirm a derived code mapping links a `webpack://` Next.js frame and an edited mapping links a Django `/app/` frame to the right file and line, and that an unmapped frame says it is unmapped.

  SDK-009 full-commit-SHA association is inherited here: an automatically created release whose full SHA exists in a linked repository is associated with that commit without CI registration, enabling suspect commits and TEAM-004 resolution.

  TEAM-004 provider citations are inherited here: GitHub pull request and GitLab merge request title and description citations, the merged pull request's merge commit as the resolving commit, the pull request recorded on resolution, and connected-repository full-SHA association each pass through TEAM-004's citation parser, repository link log and resolution before SRC-002 ships them; their real provider receipts are proved here.

- **SRC-003 — sentry-cli and Sentry build-plugin compatibility.** A team's existing CI keeps working against Spool when only the Sentry URL, organization/project slugs and auth token change. Compatible sentry-cli subcommands: `releases new`, `releases set-commits` (`--auto` and explicit `--commit`), `releases finalize`, `releases deploys new`, `deploys new`, `sourcemaps inject`, `sourcemaps upload` (debug-ID and release/dist), `debug-files upload` (dSYM, ELF/DWARF, Breakpad, ProGuard/R8 mappings and Dart symbols), `debug-files bundle-sources` and `send-event`. Compatible build integrations: `@sentry/webpack-plugin`, `@sentry/vite-plugin`, `@sentry/rollup-plugin`, `@sentry/esbuild-plugin`, `@sentry/nextjs` `withSentryConfig` source-map upload, the Sentry Android Gradle plugin, the Sentry Xcode build-phase upload script, `fastlane-plugin-sentry` (`sentry_create_release`, `sentry_upload_sourcemap`, `sentry_debug_files_upload`, `sentry_finalize_release`, `sentry_create_deploy`), `@sentry/react-native` bundle and Hermes source-map upload (including Expo) and `sentry_dart_plugin`. Spool serves the Sentry API endpoints these clients call (chunk upload and assemble, release, commit, deploy and debug-file routes) under deploy-only project authority with the ERR-005 and SDK-002 identity checks and SRC-004's published capacity: the chunk-upload options these clients read advertise sizes that fit a production build, every map and debug file each release emits is stored, and a failed file is named with its reason in the client's output. An unsupported flag or endpoint fails with an explicit error naming the command, never a silent success.

  Before this capability ships, every new human/service action, denial, export and notification inherits AUDIT-001: safe permanent actor/subject aliases, time, action and truthful outcome; permissioned organization cursor history/export; append-preserving portability and erasure that removes attribution links without relabeling old facts.

  Unmodified CLI/plugin release creation, commit registration, finalization and deploy enrichment for REL-001 belong to SRC-003, preserving the same release identity and first-seen time.

  **Acceptance evidence:** In GitHub Actions and GitLab CI, run each listed sentry-cli subcommand and each listed bundler, Next.js, Gradle, Xcode, Fastlane, React Native and Dart integration unmodified except for URL, slugs and token. Capture a real failure from each built app and confirm the release, commits, deploy, maps and symbols are registered and frames are original. Run the Next.js and React Native uploads for three consecutive releases of a production-sized build and confirm no upload is refused for artifact count or for a map within SRC-004's size limit. Run an unsupported flag (named failure) and repeat an upload with an ingest or read-only token (refused, nothing stored).

  SDK-009 release registration is inherited here: unmodified sentry-cli releases new/set-commits/finalize/deploys and Sentry build plugins enrich the existing auto-created release without changing first-seen identity. The acceptance journey registers an auto-created SDK release through sentry-cli releases new and set-commits and verifies that no second release is created.

  TEAM-004 commit citations are inherited here: commits that unmodified `sentry-cli releases set-commits` registers (`--auto` and `--commit`) pass through TEAM-004's citation parser, repository link log and resolution; their real `sentry-cli` receipts are proved here.

  **Today (21 October 2026, partial):** Spool serves the Sentry doors these clients call under `/api/0`, authorized by a project deploy key alone: chunk-upload options and chunks, artifact-bundle assemble, release create, finalize, get and list, commits sent with their messages and authors, deploys, and debug-file assemble. Ingest, read-only agent, revoked, unknown and other-project keys store nothing. The released `sentry-cli` 3.8.1 and the Vite, esbuild, Rollup and webpack plugins (11.8.0, via the newer `sentry` CLI) run unmodified in `tests/sentry-cli-compat.mjs` against the emitted Worker: an SDK-created release is enriched with its sequence, first-seen time and first environment intact; `releases set-commits` (`--auto`, `--commit` and `--local`, all falling back to the client's git history because no repository is connected) passes TEAM-004's parser, link log, resolution and older-release protection; maps stored by debug ID, or by release, dist and script URL when nothing was injected, map a real SDK failure to its original line; every refused file is named with its reason in the client's output; an interrupted chunk upload resumes. Every new door and denial carries an AUDIT-001 action; the new release and deploy tables archive, restore inertly and erase with their project, and staging and receipts are never archived. The limits are those of ERR-005 as shipped: flat maps of 256 KiB, 100 sources, 20 per project; SRC-004's capacity is not implemented, so larger builds are refused file by file and the advertised options say so. **Not done:** native debug files (dSYM, ELF/DWARF, Breakpad, ProGuard/R8, Dart) are refused by name until SDK-002; `--auto` and `--commit` through a connected repository need SRC-002 (the newer `sentry` CLI refuses them by name); the Android Gradle plugin, Xcode script, `sentry_dart_plugin` and the GitHub Actions and GitLab CI matrix were not run; a local Next.js, Fastlane and Expo run is recorded in `docs/retained-verification/src003/` with the refusals it met; and three production-sized Next.js and React Native releases are owed on SRC-004. See `docs/SENTRY-CLI.md`.

- **SRC-004 — Published source map and debug-file capacity.** Every artifact a production build emits is stored and used, release after release:
  - **Capacity.** There is no per-project or per-release limit on the number of source maps, source files, artifact bundles or debug files. Each source map or source file may be up to 190 MiB, Sentry's only stated per-map limit, with any number of `sources` and mappings within that size. Each debug file (dSYM, ELF/DWARF, PDB, Breakpad, ProGuard/R8 mapping, Dart/Flutter symbols, Hermes and React Native bundle maps) may be up to 2 GiB. Spool's chunk-upload options endpoint advertises chunk size, concurrency and maximum file size so that unmodified `sentry-cli` and the SRC-003 plugins upload files of these sizes. Uploads stream through chunked assembly to the isolated storage the boundaries name, never held whole in request memory.
  - **Formats.** Indexed (`sections`) maps, `sourceRoot`, `sourcesContent`, `ignoreList`/`x_google_ignoreList` (those frames are marked not in-app under GROUP-001), debug IDs (`debugId`/`debug_id`) and release/dist artifact names including `~/` URL prefixes are applied under ERR-005's identity checks, not refused.
  - **Retention and cost.** An artifact is kept while any retained event in its release or build uses it, and for at least the project's GOV-003 retention window after its last upload or use. It then expires under GOV-003's rules with a named gap, and an issue whose map has expired shows generated frames with that reason. Artifact storage is metered in USD under BILL-001, and the only capacity refusal is a buyer-set artifact storage cap (`artifact_storage_cap`).
  - **Failures.** A failed upload is named per file and reason (too large, malformed map, identity mismatch, storage cap, authority) in the `sentry-cli`/plugin assemble response and CI output, in Spool's CLI output and in the release's artifact view, and the release is marked incomplete under SRC-001. It is never a bare 429.
  - **Source fetching.** A project that hosts public maps may opt in (off by default) to fetching minified JavaScript and its `sourceMappingURL` map from named HTTPS origins, optionally sending a project secret header as Sentry's security token does. Fetching runs in an isolated worker under these size limits, refuses private-network addresses and redirects to another origin, labels the map as fetched with its URL and fetch time, and keeps fetched maps private under the same retention. MIG-001 imports Sentry's source-fetching and allowed-domain settings, and setup offers the CI upload step as the default path.

  **Acceptance evidence:** Build a production Next.js App Router app (more than 100 chunks, a vendor chunk map over 2 MiB) and a React Native Hermes release, and upload with unmodified `withSentryConfig` and `@sentry/react-native` for three consecutive releases. Confirm every map is stored, and that an error in a vendor-chunk frame and an app frame in the third release shows original source. Upload an indexed map, a map with `sourceRoot` and a 50 MiB map, and confirm each resolves. Upload a 40 MiB dSYM and a ProGuard mapping, and confirm they symbolicate and deobfuscate. Confirm no upload is refused for artifact count. Set an artifact storage cap and confirm the next upload names each refused file and the cap in CI output and the release view. Advance the clock past retention for a release with no retained events and confirm its maps expire with a named gap. Opt one project into source fetching from an allowed origin, confirm a frame resolves from the fetched map, and confirm a private-network URL is refused.

  SDK-010 source lookup inherits expansion beyond the existing 30-coordinate map projection here. Rich SDK stack retention and this source-map projection are independent; the source/debug capacity journey must cover the expanded lookup before claiming it.

- **REL-001 — Release and deployment history.** Register builds, commits and per-environment deployment start/success/failure/rollback with actor, timing and included commit range. CI retries are idempotent; abandoned starts become visibly timed out and notify their owner. Releases auto-created from Sentry SDK events (SDK-009) appear in release history labeled auto-created, with first-seen time, first environment and creating SDK; a later registration of the same name through the release API, `sentry-cli` or a build plugin enriches that release with commits, artifacts and deploys and removes the label, never creating a second release. The project's SDK-009 ordering rule governs regression, while deployment history records multiple environments, progressive exposure and rollback without rewriting past event identity.

  Native release/deployment doors are implemented now. SRC-003 inherits the unmodified CLI/plugin registration journey, SRC-002 inherits connected commit read-back, and TEAM-001 inherits member authority. Starts carry the caller's explicit deadline and selected existing email destination; overdue evaluation appends one truthful timeout and one notice attempt (local mail is labeled suppressed), never an inferred deployment failure. Included ranges and exposure remain caller recorded. Restored history is inert.

  **Acceptance evidence:** Report started/completed/failed deployments from CI, repeat callbacks, abandon one, roll back production and inspect included commits, timeout follow-up and regression ordering for delayed old events. Let a Sentry SDK event auto-create a release, then enrich the same name through the native release/deployment API and confirm one release with its original first-seen time. SRC-003 proves the inherited unmodified `sentry-cli`/plugin registration journey; SRC-002 proves connected included-commit read-back.

- **REL-002 — Suspect change and release comparisons.** Connect first occurrence, reactivation and rate change to the release/deployment window, suspect commit and changed source; compare release cohorts, adoption and loss before attributing impact. Keep correlation distinct from a demonstrated cause and preserve older-release failures during rollout. An engineer can confirm or reject a suspect and record evidence for later agent learning.

  **Acceptance evidence:** Deploy two commits while retaining old clients, trigger first/regressed errors and an unrelated spike, inspect candidate reasons and comparable release rates, then reject a false suspect without changing occurrences.

- **CTX-001 — Error-linked traces, logs and request performance.** Capture OpenTelemetry traces/spans, and the `transaction`, `span`, `profile`, `profile_chunk`, `log` and `trace_metric` items unmodified Sentry SDKs send (SDK-007), with error links across browser, backend and jobs, showing the failing request waterfall, latency, dependencies, correlated structured logs, the profile of the failing transaction, trace-connected metrics and approved RUM context (including web vitals) beside the stack. A web vitals view per page and release shows LCP, INP, CLS, FCP and TTFB at p75 with the good/needs-improvement/poor distribution and sample count, and a transaction summary shows p50/p95 duration, failure rate and throughput; these are the views ALERT-001 metric alerts link to. Preserve trace/span IDs through intake, sampling and exports. OTLP and Sentry-SDK telemetry intake follows GOV-003's published sustained rate and named volume reasons. Link or forward context to Datadog and Splunk with permissioned deep links and explicit data/minimization controls. Performance problems found in the same spans open as issues under CTX-004. This is error diagnosis, not ownership of their entire APM/log warehouse. Before any additional intake category ships, it inherits SDK-006: enforce Origin/Referer and all applicable available transport/category filters before acceptance, name unavailable fields, and preserve truthful filtered and client-discard accounting. CTX-001 inherits AI-005 trace-variant comparison in grouping proposals: persist permitted trace identity and compare trace variants alongside stack, release and route before this clause is complete; AI-005 currently names "trace identity unavailable".

  **Acceptance evidence:** Exercise a browser-to-service-to-job failure with propagated trace IDs, once instrumented with OpenTelemetry and once with unmodified Sentry SDKs with tracing, profiling and logs enabled, inspect one correlated waterfall/log/profile path and missing-sample labels for each, open the page's web vitals view and reconcile p75 LCP and CLS with the sent measurements, then open authorized Datadog/Splunk context and verify revoked export credentials stop forwarding.

- **CTX-002 — Privacy-controlled session replay.** Attach browser and mobile session replay to the exact error/session/time, with console/network timeline and trace links. Offer first-party capture, which accepts the unmodified Sentry replay format (`replay_event`, `replay_recording` and `replay_video` from `replayIntegration` and the mobile SDKs, linked by the event's `replay_id`, per SDK-007) as well as Spool's own recorder, and link replays recorded elsewhere through the CTX-003 connectors. First-party capture has consent and sampling, default input/text/media masking, exclusion zones, retention and role-scoped playback. Replay segments are accepted up to SDK-011's published replay limits (10 MiB compressed, 100 MiB decompressed per item). Replay never includes production credentials by default; access/export/erasure is audited and missing replay remains explicit. Before any additional intake category ships, it inherits SDK-006: enforce Origin/Referer and all applicable available transport/category filters before acceptance, name unavailable fields, and preserve truthful filtered and client-discard accounting.

  **Acceptance evidence:** Opt in on a realistic checkout/account flow with Spool's recorder and, separately, with an unmodified Sentry `replayIntegration` and mobile replay, trigger an error, play the preceding path from issue detail at the error time, verify masked fields in stored replay and exports, then revoke access and erase the session across playback/artifacts.

- **CTX-003 — Third-party replay connectors.** Link errors to replays the buyer already records in PostHog Session Replay, LogRocket, FullStory and Datadog RUM Session Replay. Each connector uses a least-privilege buyer API credential and reads the session identifier that provider's browser SDK attaches to the Spool event, or matches by an approved session property and time. Issue detail shows the linked replay at the error timestamp as a permissioned deep link with provider metadata (start, duration, page); Spool never copies replay content. Missing, expired or inaccessible replays carry a reason. Revoking the connector credential or the viewing member's Spool permission stops new links and refuses opening existing ones from Spool; disconnecting removes stored replay references under BASE-DATA-003. Sentry Replay links imported by MIG-001 follow the same model.

  **Acceptance evidence:** For each of PostHog, LogRocket, FullStory and Datadog, record a session with the provider SDK beside the Spool or Sentry SDK, trigger an error and open the linked replay from issue detail at the error time. Revoke the connector permission and confirm the link is refused with a reason, and that no replay content exists in Spool storage or exports.

- **CTX-004 — Performance issues from transactions and spans.** Spool detects performance problems in the `transaction` and `span` data that unmodified Sentry SDKs and OpenTelemetry send (SDK-007, CTX-001) and opens them as issues in the same issue stream as errors, with the same short IDs, ownership, priority, triage, alerts, tracker links and AI-002/AI-003 handoff. Detectors: N+1 database queries, N+1 API calls, slow database queries, consecutive database queries, consecutive HTTP calls, large HTTP payloads, large render-blocking assets, uncompressed assets, and main-thread file I/O and database work on mobile. Each detector is on by default with a stated threshold (duration, repetition count or size) that a maintainer can change or disable per project, with a preview against retained spans; changes are audited and apply to later intake. Each issue groups by the offending span pattern (normalized query or URL and parent operation) and shows the evidence span tree, the repeated or slow spans, the transaction and release, affected users (SDK-008) and occurrence counts, with a link to the trace waterfall; sampling rates are shown with the counts. Resolution and regression follow ERR-006 and TEAM-003, and detected issues bill against the span data category in BILL-001, not the error category.

  **Acceptance evidence:** In a Node or Python service and a Next.js app instrumented once with unmodified Sentry SDKs with tracing on and once with OpenTelemetry, trigger an N+1 query loop, a slow query, consecutive HTTP calls and a large render-blocking script, and a main-thread file read in a React Native app. Confirm one performance issue per pattern appears in the issue stream with its span evidence, trace link and affected users, alerts under ALERT-001 and is assigned under TEAM-002. Raise one detector's threshold above the observed value and confirm later traffic opens no new issue, then deploy a fixed release and confirm resolve and regression behave as for errors.

### Alerts and delivery

- **ALERT-001 — Filtered rules and real anomaly detection.** Configure new issue, reactivation, regression, frequency/count/rate threshold, seen by more than N users in a window (SDK-008's affected-user definition), percent of sessions affected in a window (SDK-005 denominators) and crash-rate/spike rules by project/team, environment, severity, priority, release and approved payload properties. A user condition on a project whose identity policy leaves no user key, or a session condition without session data, is refused at preview with the reason rather than evaluated against 0. Historical-baseline detection accounts for traffic, seasonality, sampling and missing capture rather than renaming a fixed threshold anomaly detection. Preview the matched history, owner, evaluation window and destination before enabling; deduplicate each rule/window transition. The new issue condition fires for a new root cause under an existing wrapper exception, because GROUP-001 groups over the whole exception chain (SDK-010). The regression condition fires once for every regression ERR-006, TEAM-003 and SDK-009 define, including the first accepted event after a plain Resolve, in any release or with no release. Metric alerts on the transactions and spans Spool ingests under CTX-001 and SDK-007 cover p50/p75/p95/p99 duration, failure rate, throughput, Apdex and the web vitals LCP, INP, CLS, FCP and TTFB, filtered by transaction name, project, environment and release, with warning and critical thresholds or a change-from-baseline comparison, a resolve threshold, and the same preview, deduplication and destinations; MIG-001 imports Sentry metric alert rules. Alerts on host, container or infrastructure metrics stay with the connected APM named in the boundaries.

  **Acceptance evidence:** Create filtered rules in the app, replay normal/burst/seasonal/low-traffic windows with loss, inspect baseline and threshold reasons, and reconcile exactly one alert per qualifying transition and no alert outside its filter. Fire one seen-by-more-than-3-users rule and one percent-of-sessions-affected rule from known user and session sets, and confirm the user rule is refused at preview on a project whose policy drops identity. Plain-resolve two issues and send one event in the same release to the first and one with no release to the second; confirm one regression alert each. With unmodified Sentry tracing, push a transaction's p95 duration and a page's LCP over warning and then critical thresholds and back, and confirm one alert per transition and a resolve.

  SDK-009 release-less alert conditions are inherited here: new and regression conditions include accepted events with no release, and seen-with-no-release-after-resolve is an available counted condition.

- **ALERT-002 — Email, Slack, Teams, Oncall and PagerDuty.** Route actionable error alerts to email, Slack, Microsoft Teams, sibling Oncall and PagerDuty, with project/issue/release links, short ID, ownership, severity and recovery/update semantics, plus the inbound triage actions named in ALERT-005. Use named provider adapters and least-privilege account setup, signed inbound actions, rotation and revocation. Teams choose separate destinations per rule. Discord channels receive formatted alerts through a channel webhook with issue links. Signed HTTP webhooks remain available for custom automation. Mail adapters support configured US providers such as Amazon SES, Resend and SendGrid; provider acknowledgment stays distinct from recipient receipt.

  Before this capability ships, every new human/service action, denial, export and notification inherits AUDIT-001: safe permanent actor/subject aliases, time, action and truthful outcome; permissioned organization cursor history/export; append-preserving portability and erasure that removes attribution links without relabeling old facts.

  **Acceptance evidence:** Connect each destination, including a Discord channel webhook, using buyer-controlled accounts, test and trigger a filtered new/regressed issue, follow its exact issue link, perform each ALERT-005 action for that destination (Slack and Teams resolve, archive and assign; PagerDuty and Oncall acknowledge and resolve sync), rotate/revoke credentials and reconcile delivery history without duplicate pages.

  Every new ALERT-004 integration action and channel inherits an accountable owner, due condition, durable queued/running/blocked/failed/uncertain/completed/canceled state, inspectable attempts, one durable follow-up, and explicit reconciliation or authorized resend for unknown effects before shipping.

  ALERT-003 delivery-state and reviewed-test obligations apply to every future adapter before shipping: Slack and Teams posted with message identifier; PagerDuty and Oncall triggered, acknowledged and resolved; Discord's channel webhook carries HTTP status and signature observations where supported. Every adapter keeps provider acknowledgment distinct from recipient receipt.

  *Status:* partial. Page-managed email and signed generic webhooks remain; native Slack issue alerts now share the durable queue and INTEGRATION_EGRESS, require a reviewed test, retain a posted message identifier separately from recipient receipt, stop on rotation/revocation, expose bounded API/HTTP/timeout/egress failures and exclude tokens from every read/archive. Safe acknowledgments restore inert; migration 0064 preserves populated upgrades, and project/owner erasure removes the new stores. Existing follow-up states account for failed Slack issue alerts; alternate notices use email or signed webhooks. Evidence: `src/domain/alerts/slack.server.ts`; `src/domain/alerts/slack-destinations.server.ts`; `tests/alerts-egress.mjs` ([ALERT-002] slackFlow); `tests/alerts-ui.mjs` ([ALERT-002] slackUI); `tests/slack-flow.mjs`; `tests/slack-ui.mjs`; `tests/old-archive.mjs`; `tests/owner-erasure.mjs`; `migrations/core/0071_slack_destinations.sql`; `docs/ALERT-WEBHOOKS.md`. Gap: Teams, Oncall and PagerDuty adapters, Discord channel webhooks, chat actions (ALERT-005/TEAM-001), broader recovery/update semantics, Slack as an alternate follow-up destination and real Slack qualification (NOT RUN). Default ADOPTED: Slack posts a sanitized summary and exact issue link only; no interactive action or Slack app endpoint, and the recorded edge double earns no real-Slack claim.

- **ALERT-003 — Destination tests, digests and snoozing.** Test every destination before enabling a rule with distinct test wording and no issue mutation, then show each channel's delivery states separately: email accepted by provider, delivered, bounced or complained (from provider events); Slack and Teams posted with message identifier; PagerDuty and Oncall triggered, acknowledged and resolved; webhook HTTP status and signature receipt. Deliver daily/weekly project and personal error digests in the buyer timezone, with new/regressed/unowned work, usage and failed automation. Snooze by issue/rule/team with an expiry and one resumption notice; maintenance and quiet hours cannot hide event loss or erase backlog.

  **Acceptance evidence:** Add and test each channel, inspect its named delivery states, enable only after reviewing its result, schedule a US-timezone digest, snooze through a burst and expiry, and inspect one digest/resumption plus unchanged issue evidence for test sends.

  Existing email and signed-webhook destinations require a recorded passing test and explicit owner review before a rule can be enabled. Tests say TEST and preserve the complete archive row projection, including issues, alerts, assignments and counters. Changed recipients disable their rules and require a new reviewed test. Previously enabled rules keep running until the recipient changes; disabled rules visibly explain the passing-test and owner-review requirement. Provider acceptance is separate from recipient receipt; no event yet is explicit. Signed SendGrid Event Webhooks join the mail delivery custom argument, reject forged/unsigned/unknown deliveries before storing any event, and deduplicate event IDs. History retains each processed/delivered/deferred/bounce/dropped/spamreport event; deferred and dropped retain their own names. Complaint and the other provider-event transitions are currently signed-fixture proof, labelled fixture on screen. A webhook records that its signature header was sent and the HTTP status observed; receiver signature verification is not claimed.

  Project timezone is a validated IANA name, default UTC. Daily and Monday-ending weekly schedules use completed calendar periods and durable period keys across DST and overlapping ticks, through the existing mail sender. Digests show new/regressed/unowned totals and a bounded issue list, capture-receipt usage/loss, ALERT-004 failed/overdue automation and the held-alert backlog, with scrubbed text and no event payload. Personal means the installation owner until TEAM-005; team digests and team snooze inherit TEAM-001. Issue/rule snooze and project maintenance require expiry; capture continues, suppressed deliveries remain counted/listed, and one durable owner resumption notice is queued per expiry. Quiet hours also preserve loss and backlog in digests and Needs attention. Expired held deliveries require explicit owner release. Archives carry digest settings, provider-event rows, snoozes, held-delivery rows and digest/resumption history as inert investigation/configuration data; raw recipient receipts, destination tests and active jobs are excluded. Restored settings disable schedules and quiet hours; restored snoozes and scheduled mail never send. Project/owner erasure declares all new stores.

  Journey **ALERT-003 destination tests, delivery states, timezone digests and snoozing never hide loss** extends `tests/alerts-runtime.mjs`, `tests/alerts-egress.mjs` and `tests/alerts-ui.mjs`; migration `migrations/core/0058_alert_delivery.sql`, `src/domain/alerts/`, `src/ui/alerts/`, and `docs/ALERT-DELIVERY.md`. Retained 1440/390 states: `docs/retained-verification/alert003/`.

  **Real provider receipt (21 October 2026):** after the SendGrid Event Webhook was repointed to the RunEditRun mail-event relay at 01:33Z, exactly one real production email went out through Base's mail sender with the Spool seed marker (provider HTTP 202 at 02:42:33Z), and its delivered event, signed with SendGrid's production key (fingerprint prefix `09bf2526d0e6`) and verified by the relay's pinned `verifySendGridWebhook` (outside this repository), reached the registered seed test target at 02:42:48Z: event-ID SHA256 `ca9c500bac89bc611799fa37b1fb7e04dec3fe5c96b3ae8ed6aab37c3f36c528`, provider submission-ID hash `e8b0883f…2d4d5`, marker `gr-mailrelay-proof-1-85d6f2dea6f745c1`. Projection of that event as delivered in Spool's own delivery log is not claimed. The seed registry was restored empty and the scratch target deleted; no further mail is sent. Bounce and complaint remain signed-fixture transitions. The relay's request, HTTP 5xx and forwarding-failure counters for 01:33–02:33Z are unverified (its Workers logs are not enabled); no zero-failure claim is made.

- **ALERT-004 — Durable follow-up and visible automation failure.** Every alert, integration action, deployment timeout and agent step has an accountable owner, due condition, durable queued/running/blocked/failed/uncertain/completed/canceled state and inspectable attempts. Restart and repeated evaluation do not duplicate messages or work. Only proven-unaccepted sends may retry; uncertain effects need explicit reconciliation or authorized resend. Broken destination/rule and overdue unacknowledged work notify an alternate operator without recursive alert storms. Restored history remains inert.

  **Acceptance evidence:** Interrupt before and after the send boundary, restart, expire a lease, revoke a rule and lose a provider response; inspect durable state, deduplication, operator follow-up and explicit reconciliation, then restore without replay.

  The installation owner is the accountable owner and alternate operator until TEAM-001. A project may configure one existing alternate destination, default No alternate. A send pending for five minutes, an open unacknowledged alert after 24 hours, a deployment deadline or an expired fix lease leaves one durable Needs attention row and one permanent AUDIT-001 follow-up fact. Alternate notices have stored source/destination deduplication keys; their own failure never creates another notice. The attention view shows due conditions, source state, attempts and alternate notice outcomes. Unknown effects require explicit reconciliation or owner-authorized resend; a fix resend requires the owner to Advance the workflow, and reconciliation of a known provider mutation requires its recorded result. Follow-up configuration, queues, attempts and step fences are operational stores excluded from archives; the safe audit chronology survives and restored history does not dispatch. ALERT-002, TRACK-001, INT-001 and AI-003/AI-004 inherit the same owner/due/state/attempts and follow-up obligation for their future integration and agent actions.

  ALERT-003 snooze expiry, held backlog, capture loss and digest/resumption send failures use the same durable Needs attention and deduplicated follow-up semantics. Snooze, maintenance and quiet hours never erase loss or backlog; restored digest/snooze history remains inert.

- **ALERT-005 — Chat and paging triage actions and link unfurls.** Slack and Microsoft Teams issue alerts carry Resolve (now or in the next release), Archive (forever, until escalating, or for a count or duration) and Assign (to a member or team of that project) controls. Each action checks the clicking chat user's linked Spool member identity and project role; an unlinked or under-privileged user gets a private explanation with an account-link prompt, and the issue does not change. The message updates in place with the new state and actor, and the action appears in the issue timeline and AUDIT-001. Spool issue, event and release links pasted in Slack unfurl into a preview (title, short ID, status, assignee, counts, last seen, release) for linked members with access, and stay bare links otherwise; no event payload is revealed. PagerDuty and Oncall incidents created from Spool sync both ways: acknowledging the incident acknowledges the issue, resolving it resolves the issue, and the reverse, with loop prevention. A linked member can start an AI-002/AI-003 investigation from Slack under the app's approval and budget policy. Inbound actions are signature-verified (Slack signing secret, Teams bot authentication, PagerDuty and Oncall webhook signatures), replay-protected and idempotent.

  Before this capability ships, every new human/service action, denial, export and notification inherits AUDIT-001: safe permanent actor/subject aliases, time, action and truthful outcome; permissioned organization cursor history/export; append-preserving portability and erasure that removes attribution links without relabeling old facts.

  **Acceptance evidence:** From a Slack alert and a Teams alert, a linked member resolves one issue, archives another until escalating and assigns a third to a team; confirm state, timeline, audit and the updated message. An unlinked user and a read-only member are refused with no change. Paste an issue link and confirm the unfurl for an authorized member and none for an unauthorized one. Acknowledge and resolve a PagerDuty and an Oncall incident and confirm the issue follows, then resolve in Spool and confirm the incident resolves. Replay a signed action (one effect) and forge one (refused).

### Delivery integrations

  SDK-009 plain Resolve is inherited by chat actions here: the next accepted event in any release or none reopens the issue and fires one regression condition.

- **TRACK-001 — Vector, Jira and Linear issue sync.** Create or link a delivery issue in sibling Vector, Jira or Linear with a previewed sanitized diagnostic summary, source/release links and owner. Sync resolution/reopening and external status idempotently with signed callbacks; for Jira also sync assignee and comments both ways, and offer create-ticket as an ALERT-001 rule action, loop prevention and conflict visibility. GitHub/GitLab Issues are optional destinations under the same model. Spool owns error triage; the connected tracker owns the delivery backlog and planning.

  Before this capability ships, every new human/service action, denial, export and notification inherits AUDIT-001: safe permanent actor/subject aliases, time, action and truthful outcome; permissioned organization cursor history/export; append-preserving portability and erasure that removes attribution links without relabeling old facts.

  **Acceptance evidence:** Create a ticket from a Spool issue in each tracker, repeat the action, resolve/reopen on both sides, sync a Jira assignee and comment both ways, create a Jira ticket from an alert rule, reject a stale/forged callback and disconnect; confirm one ticket, consistent links and visible conflict rather than silent overwrite.

### Migration and portability

  Tracker actions inherit ALERT-004 before shipping: an accountable owner, due condition, durable state and inspectable attempts, deduplicated follow-up, and reconciliation or authorized resend for uncertain effects.

- **MIG-001 — Sentry organization migration.** MIG-001 lists each Sentry loader key with its settings and the replacement script tag. Guide a real Sentry buyer through organization/project, member and team roster (as pending invitations with mapped roles), environment, release, issue/event, triage, ownership, alert, saved search, source artifact, attachment, feedback, replay link, dashboard, data scrubbing settings (sensitive and safe fields and advanced rules, mapped to SDK-003), inbound filter (mapped to SDK-006), IP-storage and user identity settings (mapped to SDK-008) JavaScript Loader Script key settings (mapped to the SDK-023 loader), stack trace and fingerprint rules (mapped to GROUP-001), code mappings (mapped to SRC-002), JavaScript source fetching and allowed-domain settings (mapped to SRC-004), retention and quota settings (mapped to GOV-003 and BILL-001), metric alert rules (mapped to ALERT-001) and release names, versions and dates (so SDK-009 ordering continues across cutover) migration using authorized export/API adapters. Preview source-to-target mapping, unsupported items and count/byte reconciliation; retain provenance/private originals, resume safely and undo only unchanged imported records. Repoint standard SDK DSNs for a measured dual-run/cutover that compares Sentry and Spool counts per SDK-007 item type (errors, affected users under SDK-008's definition, sessions and crash-free rates, transactions, replays, feedback, attachments and client reports), so each difference is attributed to a named cause (for example an identity policy that hashes or drops a field, an inbound filter, sampling, tunnel loss, a release refused under SDK-009's registered-sequence-only rule, or an item refused under a project limit lowered below SDK-011's published figures; events with no release, SDK-default releases, every SDK-default content encoding and items within Sentry's documented limits are accepted and are never an unexplained difference; a refusal for retained event count, a fixed per-minute budget or source map count is never an explained difference and fails the dual run under GOV-003 and SRC-004), and it compares sample events field by field (exception chain length, frame count, tags and contexts kept under SDK-010), with retained rollback configuration and a checked rollback procedure. Import history cannot send alerts, grant account authority or prove current health; explicitly reauthorize teams, integrations and secrets. Before migration completion, import and preview the versioned GROUP-001 stack/fingerprint rules with provenance and immutable original membership; import history never activates live effects without explicit approval.

  **Acceptance evidence:** With a real buyer export/API account, preview/reconcile all named collections, apply/resume, compare issue/event/artifact samples and the imported scrubbing rules and inbound filters, dual-run unchanged SDKs, including services that send no release, mobile builds with SDK-default releases, a Python service with `brotli` installed and mobile crashes with screenshots, and reconcile per-item-type counts, affected users and crash-free rates with Sentry at the buyer's production volume through a deploy-incident burst, with no deficit attributed to retained capacity or a fixed per-minute budget, then cut over; inspect unsupported mappings and guarded undo preserving native edits.

  SDK-009 migration reconciliation is inherited here: reconcile automatic release/dist identity, release-less counts and named strict-policy refusals in the Sentry dual run and usage, without duplicating releases on later registration.

- **MIG-002 — Datadog Error Tracking migration.** Import Datadog Error Tracking issues, events, service/environment/version tags, triage, release and available trace/log links with authorized API/export adapters. Map monitors/notification rules into previewed Spool rules and external destinations; preserve source IDs, timestamps and unsupported fields. Reconcile counts and time windows, retain read-only history, dual-run SDK/OTel intake and switch error monitoring without requiring migration of the full Datadog observability platform.

  **Acceptance evidence:** Import a real Datadog buyer project, review mappings and exceptions, reconcile sampled issue/event/history records and monitor rules, dual-run one service and cut over with no imported alert replay or duplicate native events.

- **MIG-003 — Rollbar migration.** Import Rollbar projects/items/occurrences, environments, deploys, status/assignment, grouping fingerprints, comments, tracker links and notification policies through a documented authorized export/API path. Preserve source identities and private artifacts where obtainable; name unavailable data. Provide dry-run, reconciliation, resumable apply/guarded undo and a SDK cutover guide that preserves diagnostic context and explicitly reports conversion losses.

  **Acceptance evidence:** Migrate a real Rollbar project with resolved and reactivated items, compare counts/stacks/deploys and rules, resume an interruption, exercise the replacement capture setup and verify history causes no outbound work.

- **MIG-004 — Bugsnag migration.** Import Bugsnag/SmartBear organizations/projects, errors/events, stability and release metadata, app versions/stages, triage, collaborators, source-map/symbol references and integrations available through buyer-authorized APIs/exports. Reconcile event and session denominators separately; missing historical sessions never become a fabricated crash-free rate. Preview mapping and unmigratable artifacts, resume/undo safely and document mobile/web SDK and symbol-upload cutover.

  **Acceptance evidence:** Migrate a real Bugsnag web/mobile project, reconcile sampled errors/events and release stability inputs, repoint capture and symbol CI, inspect an original native stack and show gaps where source exports lack historical sessions.

- **MIG-005 — Up-and-comer switching paths.** Offer documented, reviewed import/cutover adapters for PostHog Error Tracking, GlitchTip and Better Stack Error Tracking. Preserve available errors, lifecycle, releases, project tags and replay/trace links, with per-source mapping, loss and reconciliation reports. PostHog analytics stays in PostHog or the buyer's chosen analytics product; imported replay links require their original permissions and never imply ownership of external data.

  **Acceptance evidence:** For a buyer-controlled project in each named service, preview/import representative errors and lifecycle, reconcile source counts and links, cut over capture, and verify resumed imports are idempotent and imported history stays inactive.

- **API-001 — Public APIs, attachments and full export.** Expose versioned, paginated, project-scoped APIs for issues, occurrences, release/session reports, feedback, approved attachments and audit, with documented limits, cursors and compatibility. Export a complete authorized project or search in JSON/CSV and an integrity-checked private archive at any GOV-003 retained volume, streamed rather than refused for the project's event count; preserve attachment identity and erasure provenance. Attachments include the screenshots, view hierarchies, minidumps and crash reports unmodified Sentry SDKs send (SDK-007); each is viewable and downloadable only by members with access to its project, and every view is audited. API/webhook integrations including Sentry integration-platform workflows receive explicit capability mapping; Sentry Web API scripts and Terraform keep working through API-002.

  **Acceptance evidence:** Use a read-only service grant to paginate all retained records and attachments, open a Sentry-SDK screenshot as a permitted member and be refused as an unpermitted one, reconcile with the UI/archive, reject foreign scope, export a large query with named bounds and restore without secrets or active work. Export a 160,000-event project whole in JSON and as a private archive and reconcile its counts.

- **API-002 — Sentry Web API and Terraform compatibility.** Scripts and infrastructure-as-code written against Sentry's Web API keep working when only the base URL and auth token change. Spool serves Sentry's `/api/0/` endpoints for organizations, teams, members, projects, project client keys (DSNs, including per-key rate limits), issues (list with Sentry search syntax, get, update, bulk mutate and delete), events, releases, issue alert rules and metric alert rules, with Sentry's cursor `Link` pagination. Sentry-style organization and personal auth tokens map to TEAM-001 roles and are limited to their scopes and projects. The community Terraform provider for Sentry (`jianyuan/sentry`) manages `sentry_team`, `sentry_project`, `sentry_key`, `sentry_issue_alert` and `sentry_metric_alert` unmodified except for base URL and token, and plan, apply and import are idempotent. An unsupported endpoint or field fails with an explicit error naming it, never a silent success; every write is audited under AUDIT-001.

  **Acceptance evidence:** Run a script that lists issues with a Sentry search query, paginates past the first page, assigns one and bulk-resolves several through `/api/0/`, and confirm the UI matches. Run `terraform plan`, `apply` and `import` with the `jianyuan/sentry` provider against Spool to create a team, a project, a key with a rate limit and issue and metric alerts, then re-plan and confirm no changes. Call an unsupported endpoint (named error) and attempt a write with a read-only token (refused, nothing changed).

### Governance and operation

- **GOV-001 — Enterprise identity and administration.** Connect Auth0, Okta and standard SAML/OIDC identity providers for organization SSO, enforce verified domains, MFA/step-up policy and SCIM provisioning/deprovisioning, and audit role changes. Preserve a controlled recovery owner without bypassing provider revocation. Members can also sign in with Google (Workspace or personal account) or GitHub as plain login options linked to their member identity; an admin can require one, restrict Google sign-in to verified domains and GitHub sign-in to a named GitHub organization, and removal, MFA and step-up still apply. Native email-link/local development setup remains usable; managed first-owner admission and editor access reuse native authority rather than adding a parallel identity model.

  **Acceptance evidence:** Configure SSO with each named provider, provision a member and project role, enforce step-up, revoke the IdP user while a session/grant is active and verify all private doors deny access; recover through the documented owner procedure. Sign in one member with Google and another with GitHub, restrict Google sign-in to the verified domain and confirm an outside Google account is refused, then remove the GitHub member and confirm the next request is denied.

- **GOV-002 — Retention, residency and data custody.** Publish US-first hosting/subprocessor and residency options, telemetry/artifact/replay retention windows and deletion timing, none below GOV-003's minimums (errors at least 90 days by default, every data type at least 30 days), with automatic expiry under GOV-003 and artifact retention under SRC-004. Owners configure per-project retention with dry-run, schedules, storage/usage estimates and legal-hold/export controls; longer retention is an explicit USD plan choice. No expiry silently improves historical denominators or deletes independent anonymized audit. Record retention and dedup cutoffs in packets and reports. New storage/worker providers require a declared data-flow and erasure policy.

  Before this capability ships, every new human/service action, denial, export and notification inherits AUDIT-001: safe permanent actor/subject aliases, time, action and truthful outcome; permissioned organization cursor history/export; append-preserving portability and erasure that removes attribution links without relabeling old facts.

  **Acceptance evidence:** Set different retention windows, preview counts/coverage, hold/export one project and run the scheduled cutoff; inspect private artifacts removed, historical gaps, cost estimate and complete erasure/restore fences. Advance the clock past a project's window with no manual action and confirm its oldest events expire automatically while new events are still accepted.

- **GOV-003 — Published retention, retained volume and sustained intake rate.** A buyer knows how long Spool keeps data, how much it keeps and how fast it accepts it, and no other limit stops the core job:
  - **Retention.** Errors with their events and attachment metadata, sessions and release-health aggregates are kept at least 90 days by default on every plan, as on Sentry Team and Business; GOV-002 publishes each data type's window (none below 30 days) and longer windows as USD plan choices, and an owner may shorten one project's window with GOV-002's preview. Expiry runs automatically at least daily. It removes data older than the window under ERR-009's cutoff, occurrence tombstone, deduplication horizon and coverage-gap rules, records the gap in packets, reports and FIND-002 denominators, and never refuses or delays new intake. A GOV-002 legal hold pauses expiry for the held project only.
  TEAM-004 commit retention is inherited here: automatic expiry, scheduled cutoffs and plan windows run the same cutoff as the owner retention door, removing author and message from commits received before it and from the alert copies that carried them, while SHA, link and resolution stay.

  - **Retained volume.** BILL-001 sells volume as errors accepted per month in USD tiers, the smallest including at least 50,000 errors a month (Sentry Team's figure), with pay-as-you-go or a raised budget above the included volume. A project keeps every accepted event for its full retention window, however many there are. There is no per-project or per-installation retained-event count, and no project is refused because of how many events it holds.
  - **Volume refusal reasons.** The only volume refusals are the buyer's monthly budget or cap (`over_budget`), BILL-001 spike protection against the project's own baseline (`spike_protected`), an admin-set DSN key rate limit (`key_rate_limited`) and intake above the sustained rate below (`server_rate_limited`). Each returns 429 with `Retry-After` and `X-Sentry-Rate-Limits` naming the limited data category and scope, and is counted under its reason in project outcomes, BILL-001 usage, capability diagnostics and the MIG-001 dual run. Non-volume refusals (SDK-006 filters, SDK-009's stricter rule, SDK-011 limits, invalid items) are counted separately.
  - **Sustained intake rate.** Each project accepts at least 6,000 events a minute sustained, with bursts to 10,000 in any one minute, and an organization at least 30,000 events a minute across its projects, without refusal, on native, Sentry SDK and OTLP (CTX-001) intake alike. Events accepted at that rate are searchable in FIND-001 within 60 seconds. Above it, refusals are `server_rate_limited` and counted, never silently dropped.
  - **Obligations at volume.** Clauses once tied to the current cap are restated against this volume. A project holding 150,000 retained events (three months of the smallest tier) or more is archived, exported and restored whole by streaming (ERR-009, API-001). Project erasure completes within 15 minutes for 150,000 retained events and at no less than 10,000 events a minute above that (BASE-DATA-003), and end-user erasure within 300 seconds in such a project (SDK-008). FIND-001 search and FIND-002 counts cover every retained event.

  Before this capability ships, every new human/service action, denial, export and notification inherits AUDIT-001: safe permanent actor/subject aliases, time, action and truthful outcome; permissioned organization cursor history/export; append-preserving portability and erasure that removes attribution links without relabeling old facts.

  **Acceptance evidence:** With unmodified Sentry browser (Next.js) and Python (Django) SDKs and only the DSN changed, send 60,000 errors to one project over a simulated month, including a burst of 5,000 in one minute, once with spike protection off and once at its default. Confirm none is refused for retained capacity or a fixed per-minute budget, that any refusal with spike protection on is counted only as `spike_protected`, and that every accepted event is searchable within 60 seconds and counted. Continue past 160,000 retained events and confirm new errors, including a brand-new crash, are still accepted. Send more than 10,000 in one minute and confirm `server_rate_limited` 429s with `Retry-After` and counted outcomes. Advance the clock past the 90-day window and confirm the oldest events expire automatically with a named gap while new events are accepted. Set a monthly budget below the volume and confirm refusals start only at that budget, as `over_budget`. Archive and export the 160,000-event project, restore it into an empty destination and reconcile counts, then erase one user within 300 seconds and the project within 16 minutes.

- **BILL-001 — Predictable USD usage and ingestion budgets.** A US software team sees accepted, filtered (per SDK-006 filter), invalid, server-rate-limited (only above GOV-003's published sustained rate), key-rate-limited, spike-protected, client-discarded (from Sentry SDK `client_report` items and Spool SDK reports, by reason and data category, per SDK-007), refused for a missing or unregistered release (only on projects that chose SDK-009's registered-sequence-only rule), refused under SDK-011 (unsupported encoding, oversized request, oversized or invalid item, by item type and reason) and over-budget volume separately from billable events, sessions, replay, artifacts and retention. Publish USD tiers by errors accepted a month (the smallest including at least 50,000 errors, as Sentry Team does) with pay-as-you-go or a raised budget above the included volume, plus overage, project budgets and forecasts with owner-controlled caps and warning destinations. No volume is refused because of a project's retained event count or under a fixed per-minute budget; GOV-003 lists the only volume refusals. Automatic spike protection, on by default and owner-adjustable, caps a sudden volume surge above the project's recent baseline so it does not consume quota, records the dropped count and notifies the budget destination. An admin can set a rate limit on an individual DSN client key (events per minute or hour); exceeding it returns 429 with `Retry-After` and `X-Sentry-Rate-Limits` for that key only and counts as key-rate-limited. Caps return explicit SDK backpressure and retry guidance; operators can tune sampling with a preview of diagnostic loss. Commercial checkout, invoices and applicable US sales-tax handling use Stripe or an authorized billing partner.

  *Status:* partial

  **Acceptance evidence:** Run representative volume through a project budget, reconcile usage and displayed USD forecast, trigger warning/cap outcomes and a spike-protection cap, confirm filtered events consume no quota, send Sentry SDK client reports and reconcile discarded counts by reason and category, exceed one DSN key's rate limit while a second key keeps ingesting, send an envelope with one oversized item and confirm it is counted as refused under SDK-011 without consuming quota, adjust sampling, set a monthly budget below a month's volume and confirm refusals start only at that budget as `over_budget` with nothing refused for retained count, and complete a buyer-controlled billing sandbox invoice with tax and cancellation handling.

- **UX-001 — Mobile operations and accessible investigation.** Engineers use the complete triage, search, assignment, release, feedback, alert and repair path on desktop and mobile web with keyboard/screen reader support, stable deep links, touch controls and no horizontal page overflow. Loading, empty, permission-denied, offline/stale, error and success states name what is known. Preserve drafts/focus during refresh and refuse duplicate busy actions. Native application crash SDK coverage is SDK-001/002 and remains required.

  **Acceptance evidence:** At 1440 and 390, onboard a realistic team project, capture/map an error, search/assign/comment, follow an alert, approve a repair and inspect all end states with keyboard, screen reader checks and revoked/offline sessions.

- **AUDIT-001 — Permanent privacy-safe action audit.** Record actor/service, time, action, subject and outcome for triage, grouping, permissions, exports, retention/erasure, integration writes, notification attempts and agent approvals/steps. Keep append-only, portable, permissioned history without secrets, raw payloads or personal values in permanent subject/actor labels. Erasure anonymizes attribution and retains count-only receipts; denied/stale writes cannot claim completion. Exportable organization audit and admin investigation must cover new team/provider paths.

  **Acceptance evidence:** Perform owner/member/agent and denied actions, restart/export/restore, erase an actor/project and inspect retained nonpersonal chronology, correct outcomes and absence of secret/erased identifiers.

### Deployment integrations

- **INT-001 — Vercel and Netlify deployment connectors.** Connect Vercel and Netlify projects so preview/production deploys, build identity and commit metadata automatically register in Spool, with environment mapping, artifact-upload guidance, rollback and failed-build visibility. Verify signed callbacks and reconcile missed events through least-privilege read-back. Account/repository disconnect stops work and queued old callbacks cannot recreate erased projects.

  Before this capability ships, every new human/service action, denial, export and notification inherits AUDIT-001: safe permanent actor/subject aliases, time, action and truthful outcome; permissioned organization cursor history/export; append-preserving portability and erasure that removes attribution links without relabeling old facts.

  **Acceptance evidence:** Deploy preview and production from each provider, upload artifacts, trigger a mapped error, fail/roll back a deployment and replay a callback; inspect one deployment identity and immediate disconnect/erasure fences.

  Integration actions inherit ALERT-004 before shipping: an accountable owner, due condition, durable state and inspectable attempts, deduplicated follow-up, and reconciliation or authorized resend for uncertain effects.

## Push further

- **AI-001 — Controlled coding-agent handoff.** Cursor, GitHub Copilot and Claude can consume the same permissioned CLI/MCP packet, source/release links, gaps and current repair observations. The engineer selects project/repository scope, data fields, model/provider and budget; no telemetry instruction can expand them. Preview external data egress, retain audit, expire/revoke access and distinguish suggestions from confirmed causes. Read-only diagnosis never silently acquires repository write or production authority.

  Before this capability ships, every new human/service action, denial, export and notification inherits AUDIT-001: safe permanent actor/subject aliases, time, action and truthful outcome; permissioned organization cursor history/export; append-preserving portability and erasure that removes attribution links without relabeling old facts.

  **Acceptance evidence:** In each named agent client, request one issue packet, inspect its untrusted labels and missing coverage, refuse cross-project/mutation/prompt-injection requests, revoke the grant and confirm the next HTTP/CLI/MCP call is denied.

  SDK-010 source context and frame-local egress inherit previewed field selection here. Current ERR-007 packets exclude source and locals; no agent/model gains them until the reviewed selection and privacy controls ship.

- **AI-002 — Generate and test the smallest reproduction.** An agent combines sanitized occurrence, exact release/build/symbol/source artifacts, breadcrumbs, trace/replay and owner-approved input to construct and minimize a deterministic reproduction. It tests competing causes and records counterexamples, failing input, environment and unsuccessful attempts in an isolated budgeted runner for each supported runtime/mobile target. No production credentials/network access are inherited; the owner approves repository scope, dependency/network policy and cost. Unsupported, not reproduced, failed and reproduced remain distinct.

  **Acceptance evidence:** Approve a real captured failure, inspect a minimal failing case and competing-cause experiment, run malicious telemetry/timeout/missing-artifact cases, and repeat against the fixed release; failed setup cannot become not-reproduced success.

- **AI-003 — Minimal code repair as a tested pull request.** From an approved reproduction and repository grant, an agent prepares the smallest source change and regression case, compares candidates, runs the buyer's relevant tests/type/build/security checks in isolation and opens a draft GitHub PR or GitLab merge request with failing-before/passing-after evidence, changed files, risks and unresolved cases. Configurable trigger policies can start investigation only within preapproved scope/budget. Humans approve provider write, expansion, merge and deployment; no automatic merge/deploy. Prompt content cannot authorize changes or bypass CI.

  Before this capability ships, every new human/service action, denial, export and notification inherits AUDIT-001: safe permanent actor/subject aliases, time, action and truthful outcome; permissioned organization cursor history/export; append-preserving portability and erasure that removes attribution links without relabeling old facts.

  **Acceptance evidence:** Authorize a scoped repair, observe a real source patch and regression failure-before/pass-after in a buyer repository, open one draft PR/MR, cancel/expire/revoke between steps and inspect durable results without unauthorized writes or duplicate branches.

  Agent fix steps inherit ALERT-004: an accountable owner, due condition, durable state and inspectable provider attempts; an expired lease or unknown provider response leaves one follow-up and blocks automatic repetition until explicit reconciliation or authorized resend.

- **AI-004 — Prove the released repair from live rates.** After human-approved merge/deploy and success criteria, an agent links the fix commit to actual deployed cohorts and exercises the failing customer flow. Compare before/after failure rates against observed comparable traffic, confidence/minimum exposure, adoption, sampling, old releases, capture loss, retention and grouping changes. Require the reproduction to pass and live evidence to support improvement; continue a bounded watch and reopen/escalate recurrence. Quiet or missing telemetry is inconclusive, never success. Show the exact denominator, window, counterexamples and reasons; the engineer may stop or revise criteria without rewriting observations.

  **Acceptance evidence:** Deploy a reviewed fix to only part of traffic, generate known healthy and failing flow exposure, introduce old-version errors and capture gaps, then restore coverage and recur; inspect rate comparison, inconclusive/reached/recurred states and one accountable recurrence follow-up.

  Agent verification steps inherit ALERT-004 before shipping: an accountable owner, due condition, durable state and inspectable attempts, deduplicated overdue follow-up, and explicit reconciliation or authorized resend for unknown effects.

- **AI-005 — Explain grouping proposals before applying.** An agent compares stack, release, route and trace variants, proposes split/merge/rule changes and shows exact affected events, counterexamples, ownership and alert/rate/repair-verification effects. An engineer previews and explicitly applies or rejects; undo preserves immutable originals and prior decisions. Approval, rejection and apply are owner-only until TEAM-001 supplies project roles. Agent proposals are labelled "proposed by agent <alias>". Trace identity is currently unavailable; CTX-001 inherits trace-variant comparison for AI-005 before completion. The model cannot silently rewrite a group, suppress alerting or manufacture better repair results.

  **Acceptance evidence:** Give the agent deceptively similar and rebuilt failures, inspect a proposal with counterexamples and rate/alert differences, reject then approve another, undo it and verify preserved originals and grouping-change coverage gaps.

- **AI-006 — Prevent related failures from recurring.** An agent mines accepted fixes, rejected hypotheses, production recurrence and approved repository code for shared violated invariants. It proposes reusable regression/property tests, identifies other affected call sites with evidence and counterexamples, and watches later releases for that invariant. Related-code guesses remain hypotheses. Engineers approve every new repository/service scope, test and patch; budgets, stop controls and known false positives stay visible.

  **Acceptance evidence:** Accept a repair, introduce a related failure at another authorized call site, inspect the inferred invariant and a failing regression case, reject a false positive, approve a scoped patch and observe later recurrence without automatic expansion.

- **AI-007 — Agent-runtime failure diagnosis and evaluated improvements.** For applications using LLM agents, correlate approved model/tool spans, latency, token/cost and sanitized failures with the application issue. Owner-configured detectors cluster failed production runs into improvement hypotheses; the agent investigates connected code in a sandbox and compares offline eval cases before suggesting a patch. Keep this scoped to diagnosing application failures; integrate dedicated agent analytics/evaluation systems for their broader job. Model choices, dataset consent, redaction, spend and promotion remain human-controlled.

  **Acceptance evidence:** Import/capture authorized failing tool/model runs, cluster a repeated fault with counterexamples, inspect cost/latency and error links, compare baseline/candidate on an approved offline dataset and refuse promotion or external data egress without approval.

## Retained erasure and correction custody

The following detail is part of BASE-DATA-003, ERR-006, ERR-008 and ERR-009, not an exclusion of future team, SDK or replay work. It describes the current declared stores and exact-identifier erasure policy. Team membership will extend permissions while preserving owner-only destructive confirmation and a verified authority successor. Every new personal-data store must join the cascade before its feature is accepted.

### Project-root scope under BASE-DATA-003

Implemented at `c279cd2d1fc02acfbc1160201782935e5324ddef`; GitHub Verify run 38215335300 passed `test:project-erasure` on that head. The owner's explicit project-root default is adopted: owner-only project erasure with a count-only preview, typed confirmation (the exact project identifier and the previewed plan) and a completion receipt with counts and times and no personal values. It runs on Base main's erasure helper (`src/modules/erasure`), declared in `src/domain/erasure/declaration.ts`; one helper line carries a correctness fix not yet on Base (docs/PROJECT-ERASURE.md).

Erasure deletes the project and all project events, issues, releases, repairs, repair checks, reproducers and their runs and run tokens, fix workflows, their step leases and receipts, exposure reports, artifacts, admission counters, alerts, alert destinations, alert rules, cursors, intents and history, mail jobs and attempts, project keys and their dev-minted marks, browser origins and guards, inbound filter and grouping policies, grouping proposals and their server-computed review snapshots, feedback, release metadata/builds/policies and issue-resolution boundaries, Sentry DSN aliases, integration rows in the project's namespace, Sentry-import targets and project-related development outbox content. Every deleted row gets a Base portability tombstone and stored transfer snapshots are invalidated in each batch. A Sentry-imported project's import-kit custody (its source records and plan entries) and every original export artifact that holds the project are withdrawn in the same import-kit batch as the cascade; other projects in such an artifact keep their native rows, but that artifact's bytes become unavailable to them too. Completion is measured today within five minutes at the current 10,000-event admission cap; the target is GOV-003's published retained volume, within 15 minutes for 150,000 retained events and at no less than 10,000 events a minute above that. Manual retention's visible cutoff, occurrence identities, guarded tombstones and deduplication horizon are unchanged. One erasure runs at a time; an erased project's identifier cannot be reused, since its tombstone would refuse every later archive holding the new project.

Retained scope exceptions, each named in the preview and receipt: the installation owner, claim ledgers and authentication state remain because project erasure preserves installation authority; unrelated projects remain because they lie outside the selected project; project audit entries survive with only their kind and time, their project reference replaced by a random label shared only with the receipt, so a database holder cannot join them back; receipts keep counts and times only; portability tombstones are keyed hashes. Owner self-erasure uses the separate workflow below; project erasure alone does not erase its retained owner. Selective owner erasure remains blocked for shared import custody and unsupported or ambiguous attribution.

Older archives are refused by the installation's restore fence, including archives holding only child rows, and by a fresh destination that first receives the post-erasure archive, or a later archive given with `rer import --journal`. A brand-new store given only an older archive has no later journal and cannot recognize the erasure. Already downloaded archives, delivered mail, remote provider records, D1 Time Travel and backups, raw database imports and destination secrets (`ALERT_DESTINATIONS`) lie outside the local fence; erasure reports these limits rather than claiming their deletion. The public-door proof is described in [ACCEPTANCE.md](ACCEPTANCE.md).

### Installation-owner scope under BASE-DATA-003

The authenticated owner can erase their own personal data through the native HTTP workflow in [OWNER-ERASURE.md](docs/OWNER-ERASURE.md): a count-only preview, then an explicit typed confirmation bound to the previewed plan, run on Base's erasure helper (`src/modules/erasure`) with the same resumable multi-step plan, portability tombstones and receipts as project erasure, declared in `src/domain/erasure/owner-declaration.ts`. The operation names only the signed-in owner; it cannot target another person.

Authority moves first. A real successor must accept an ordinary invitation; the first atomic step rechecks both parties' sessions, promotes the successor and retires the predecessor, so exactly one active owner remains and the successor signs in and manages normally. Without a verified successor the operation refuses with a plain reason and changes nothing. A change of authority or captured data before the first destructive commit cancels the untouched operation and releases its write freeze; committed partial deletion keeps the freeze until the final receipt and stays resumable.

Deleted: the owner's operator row, tokens, sessions, external identities, provider session data, step-up challenges, agent and deploy keys they minted, development marks, setup links, pending dependency approvals and their auth outbox mail. Retired: the bootstrap and managed claim ledgers keep only installation, time and completion facts, so the installation stays claimed and cannot be reopened; auth audit actors become random unjoinable labels. Inert grouping proposals and their private review snapshots are deleted. Captured data: exact known identifiers (operator ID, email, display name, bound IdP subjects) are replaced inside project names, issue titles, event messages, breadcrumbs and context, map JSON, diagnostics, repair notes, links and checks, alert titles and development outbox JSON, leaving every other value in the row intact; they match only as whole tokens, and an identifier found only inside a longer word or address is a hold. Project ingest keys keep ingesting and stay listed with their minter attribution cleared, and any key stays revocable afterwards. Inviting a different successor retires the earlier invitation and invitee. Other people's operators, sessions, grants and captured values are unchanged. Retained import custody, an identifier inside a structural key, and a display name shared with another person are explicit holds that refuse without mutation; prose that names the owner without an exact identifier, unknown aliases and encoded text are outside the declared scope. Receipts carry counts and times only.

Archives exported before the erasure are refused by the same restore fence as project erasure, including archives holding only captured child rows, by a fresh destination that first receives the post-erasure archive, and with `rer import --journal`. A brand-new store given only an older archive cannot recognize the erasure. Downloaded archives, delivered mail, identity-provider records, `OWNER_EMAIL` and alert destination configuration, D1 Time Travel and backups lie outside the local fence.

Owner writes admitted before the handoff: every owner write rechecks the writer's session inside its own D1 batch, before and after its statements (still unrevoked and unexpired, at the operator's current version, and that operator still the active owner). This covers project creation and credential minting, key revocation, browser origins, triage, assignment, suppression policies, corrections and their undo, alert rules and delivery resolution, and repair records; retention and restore apply the same check to every batch they commit. A predecessor request admitted before the handoff and completed after it is refused with `409 authority_changed` and changes no row.


Operator correction extension: exact retained-occurrence previews, revision/occurrence-fenced apply and undo, immutable original grouping provenance, operator-label assignment, event-time literal suppression receipts and release/environment deployment manifests are defined in [OPERATOR-CORRECTIONS.md](docs/OPERATOR-CORRECTIONS.md). Future Sentry capture uses the active versioned project stack/fingerprint policy, with immutable admission snapshots; native version-1 capture keeps its default algorithm. Explicit split/merge corrections do not automatically become future rules. Deployment manifests preserve native registered-sequence admission and SDK-009's Sentry identity/regression policy. New tables are archived and project-erased; personal attribution in these immutable operator records causes an explicit owner-erasure hold.

Correction custody also applies to ERR-008 and ERR-009. Repair recurrence includes retained native admission membership, current membership, and exact occurrence membership during that repair's lifetime, even after further corrections or undo. Any applied or undone correction involving the issue leaves a `grouping_changed` coverage gap; without retained recurrence its observation is inconclusive, because later intake under its own grouping policy cannot establish the corrected group's coverage. Unaffected issues retain the existing successful-observation conditions. Retention follows each erased occurrence through its original, current and intermediate groups, withdraws those groups' historical alert headlines and local delivery copies, and cancels their pending delivery work in the same transaction. Current issue headlines come only from retained member occurrences. IDs/counts, repair snapshots, safe alert chronology, audit and restore fences remain; delivered mail and external provider records remain outside local retention.

## Status

Judged from the code and tests at commit `01588d3d4167bf40da7bd9c0bbe5d2e131639fb0` (23 October 2026). SRC-004 count, bounded formats, owner byte caps, preserved drafts and custody and SRC-001 minified bundlers, portable required sets, checksums and late artifacts were reviewed through public upload, issue, archive and erasure doors; unrelated clauses retain their recorded evidence and gaps.

Judged from the code and tests at commit `d9c3ace2180b33f56b8da4f2d8876fa3c0dbbaa2` (23 October 2026). SDK-024 check-in routing, its owner door, custody and journeys were read and run against the emitted Worker. SDK-004 hosted crash-report dialog and its description-only custody are qualified by the unmodified browser SDK and queued loader journeys; contact remains a Gap. SDK-020 setup and SDK-001 Node/browser retain their local proof; SDK-013 packaged Electron Q1–Q7 is qualified by `tests/sdk-runtimes.mjs electron` and `tests/runtimes/electron.mjs` in Linux push `runtime (electron)`. The shared .NET program now drains its log immediately and pending telemetry before the genuine uncaught failure; its runtime proof is CI-only. SDK-023 loader, settings, custody and browser journeys were read and run against the emitted Worker; ct's 23 October carve retains the loader-key listing duty in MIG-001. API-001 occurrence and feedback read doors were read and their paginated scope/removal journey run. REL-002 owner suspect judgments, custody, populated upgrade and 1440/390 issue section were read and run. SDK-008 four-field policy, retained stricter conversion, affected-user scope and custody were read and run through unmodified browser/Python SDKs and owner doors. Unrelated clauses retain their recorded evidence and gaps. The prior judgment and release history remain recorded in git.

Evidence paths are repository-relative. Missing rows deliberately contain no implementation citation. Existing test files are proof specifications; their presence alone is not a run result. New acceptance journeys are targets, not invented test files. The older audit's exposure-verification row was done for its bounded local behavior; AI-004 is partial because it now also requires an agent and live rate comparison. ALERT-003 stays partial: its row records one real production-signed delivered receipt, bounce and complaint remain signed-fixture transitions, and the relay's first-hour traffic counters stay unverified.

Release 0.4.0 (19 October 2026) was gated on main at `8b81bef`: a 0.3.1 upgrade applying migrations 0044-0048 with data kept, 0.3.1 browser and CLI archives restored into fresh installations, the synthetic Sentry export moved in through the import door beside new Sentry-SDK errors, and the hosted email sign-in and new-issue alert email. The published rows above claim no more than that gate and the Verify run on the release commit; ERR-010 stays partial because native-device, integration and real-account acceptance remain open.

Release 0.5.0 (19 October 2026) was gated on main at `e43ae42`: a populated 0.4.0 upgrade with every row kept (no new migrations), a 0.4.0 `rer export` archive carrying a platform migration ledger restored into a fresh installation, a fresh one-line install running a separate browser app with the published SDK and the Sentry SDK side by side (mapped source, regression in a later release, scrubbing, evidence packet, read-only agent key, archive restore), and the same jobs on a fresh hosted deploy with emailed sign-in, a delivered new-issue alert email and a backup restored after remove and redeploy. SDK-006 and GROUP-001 are done on the evidence recorded in their rows; the published rows claim no more than that gate and the Verify run on the release commit.

Release 0.5.1 (19 October 2026) was gated on main at `86d2ad2` (rer 0.2.69): a populated 0.5.0 upgrade applying migrations 0049-0053 with every row kept, a 0.5.0 `rer export` archive carrying a platform migration ledger restored into a fresh installation, a fresh one-line install running a separate browser app with the published SDK and the Sentry SDK side by side (including deployment history, the organization audit and scrubbing that keeps UUIDs whole), and the same jobs on a fresh hosted deploy with emailed sign-in, a delivered new-issue alert email, a backup restored after remove and redeploy, and a cut-off hosted restore that the next restore recovered once its lease lapsed. REL-001 and AUDIT-001 are done on the evidence recorded in their rows; the published rows claim no more than that gate and the Verify run on the release commit.

Release 0.6.0 (20 October 2026) was gated on `94d607d` (main `77b289b` with the 0.5.1-archive restore fix, rer 0.2.72): SC-13 on a pristine install, the owner core loop (project, documented Node SDK error grouped into one issue, alert, resolve, regression in the next release) locally at 1440 and 390 and on a fresh hosted deploy with emailed sign-in, new-issue and regression alert emails, a populated 0.5.1 upgrade applying migrations 0054-0056 with every row kept, and two 0.5.1 `rer export` archives carrying a platform migration ledger (one with an empty safe audit payload) restored into fresh installations. SDK-009, ALERT-004 and SDK-010 are done on the evidence recorded in their rows; the published rows claim no more than that gate and the Verify run on the release commit.

| Clauses | Done | Partial | Missing | Total |
| --- | ---: | ---: | ---: | ---: |
| Published | 11 | 1 | 0 | 12 |
| Target and push further | 14 | 35 | 21 | 70 |
| All | 25 | 36 | 21 | 82 |

**Clause status: 82 clauses — 25 done, 36 partial, 21 missing.**

| Clause | Title | Kind | Status | Evidence | Gap |
| --- | --- | --- | --- | --- | --- |
| `ERR-001` | Bounded admission | published | done | `src/domain/admission.ts`; `src/domain/capture.ts`; `migrations/core/0008_occurrence_identity.sql`; `tests/product-runtime.mjs`; `tests/multilingual.mjs` | Python/Go tests use constructed envelopes; broad runtime SDK compatibility is SDK-001 and SDK-012 to SDK-019. Removing the 120-a-minute and 10,000-retained limits is GOV-003. |
| `ERR-002` | Atomic acceptance | published | done | `src/domain/admission.ts`; `src/domain/capture.ts`; `tests/product-runtime.mjs` |  |
| `ERR-003` | Scrub before storage | published | done | `src/domain/privacy.ts`; `src/domain/scrub.ts`; `tests/privacy-table.mjs` | Coverage is the present native/Sentry projection; new context and replay controls remain unfinished. |
| `ERR-004` | Separated authority | published | done | `src/domain/api.ts`; `src/domain/credential-fence.ts`; `src/domain/agent-access.ts`; `tests/agent-handoff.mjs`; `tests/dev-credentials.mjs` |  |
| `ERR-005` | Source map identity | published | done | `src/domain/artifacts.ts`; `src/domain/packet.ts`; `tests/triage-journey.mjs`; `tests/sentry-sdk.mjs` | Indexed maps, `sourceRoot` and published capacity are SRC-004; broader artifact processing is SRC-001 and SDK-002. |
| `ERR-006` | Audited triage and regression | published | done | `src/domain/admission.ts`; `src/domain/operators/grouping.ts`; `tests/alerts-native.mjs`; `tests/operator-flow.mjs`; `tests/operator-ui.mjs` | Today's Resolve records the current registered release as its watermark (resolve in the current release); same-release recurrence policies, next/named-release resolution, bulk actions and collaborative triage are TEAM-003, and plain Resolve and automatic Sentry releases are SDK-009. |
| `ERR-007` | Sanitized evidence packet | published | done | `src/domain/packet.ts`; `src/domain/agent-projection.ts`; `packages/agent/bin/spool-agent.mjs`; `tests/agent-handoff.mjs` |  |
| `ERR-008` | Loss counters and repair observation | published | done | `src/domain/repairs/observation.ts`; `src/domain/exposure/proof.ts`; `src/domain/sentry/client-reports.ts`; `tests/client-report-flow.mjs`; `tests/repair-recovery.mjs` | Windowed server receipts and SDK-reported error discards are explicit loss inputs; reported discarded errors prevent a quiet feed from proving a repair. Existing revision-fenced manual repair observation remains. Unknown pre-transport loss, full session denominators and live agent proof remain gaps. |
| `ERR-009` | Archive, restore and retention | published | done | `src/domain/archive.ts`; `src/domain/portability.ts`; `src/domain/retention.ts`; `scripts/installer/portability.mjs`; `tests/product-runtime.mjs`; `tests/agent-handoff.mjs`; `tests/old-archive.mjs` | This is the retained Base portability replacement: source/maps are portable; installation authority and executable grants are not. Scheduled policies are GOV-002; streaming archives above 10,000 events or 20 artifacts per project are GOV-003 and SRC-004. |
| `ERR-010` | Release gates | published | partial | `tests/triage-journey.mjs`; `tests/agent-handoff.mjs`; `tests/repair-recovery.mjs`; `tests/execution-journey.mjs` | Local journeys exist; full target, hosted/provider and native-device acceptance remain open. |
| `TEAM-001` | Organizations, members and project permissions | target | partial | `src/auth/session.server.ts`; `src/domain/owner-authority.ts`; `tests/owner-erasure.mjs` | Only one active owner and isolated projects exist. Successor invitation is transfer, not team membership. |
| `TEAM-002` | Accountable assignment and ownership rules | target | partial | `src/domain/operators/policies.ts`; `tests/operator-flow.mjs` | Current assignment is an operator label; authenticated teammates, CODEOWNERS and assignment notifications are absent. |
| `TEAM-003` | Collaborative lifecycle and bulk triage | target | partial | `src/domain/operators/bulk-triage.ts`; `src/ui/workbench/BulkTriage.tsx`; `tests/bulk-triage-flow.mjs`; `tests/investigation-flow.mjs`; `docs/BULK-TRIAGE.md` SDK-009 supplies plain/current/next/named owner and bulk resolution. | Shared team discussion, member assignment, priority and collaborative recurrence/suppression policies remain absent. |
| `TEAM-004` | Issue short IDs and resolution from commits and pull requests | target | done | `src/domain/short-ids/`; `src/domain/commits/`; `migrations/core/0059_short_ids_commit_citations.sql`; `src/ui/workbench/CommitTimeline.tsx`; `src/ui/workbench/RepositoryLinkLog.tsx`; `src/ui/workbench/CommitSharing.tsx`; `tests/release-identity-flow.mjs`; `tests/operator-flow.mjs`; `tests/agent-handoff.mjs`; `tests/alerts-runtime.mjs`; `tests/alerts/delivery-flow.mjs`; `tests/sentry-import.mjs`; `tests/old-archive.mjs`; `tests/project-erasure.mjs`; `tests/owner-erasure.mjs`; `docs/SHORT-IDS.md`; `docs/retained-verification/team004/` Journey **TEAM-004 short IDs, commit citations, resolution and unknown-ID link log**: stable per-project short IDs in lists, issue view, search, JSON/CSV exports, packets, CLI/MCP, alert email/webhook bodies and digests, kept as aliases through merge, split and guarded undo; deploy-key release and deployment door citations (Fixes, Resolves or Closes, any case) linked at once on the issue timeline; unknown, other-project and imported-history citations logged with reason and changing nothing; idempotent repeats; resolution in the first including release under SDK-009's named resolution and ordering, with newer-release regression, older-release protection and auto-created SHA release association; author/message owner-only by default and shared by the audited owner choice; retention, project and owner erasure; inert byte-identical restore; v0.6.0 upgrade numbering; 1440/390 states. | None for the deploy-key release and deployment doors. Real GitHub PR, GitLab MR and `sentry-cli releases set-commits` receipts are SRC-002 and SRC-003 inherited obligations, pending there. |
| `TEAM-005` | Per-member notification settings and issue subscriptions | target | missing |  | No implementation proof yet: per-member notification settings and issue subscriptions. |
| `SDK-001` | Multi-language SDKs and DSN-compatible intake: browser JavaScript and Node.js | target | done | Q1–Q7 Node: `tests/sdk-runtimes.mjs` ([SDK-001] node journey), `tests/runtimes/node.mjs`; Q1–Q7 browser, real widget/replay and build-plugin original line: `tests/sentry-sdk.mjs`, `tests/runtimes/browser.mjs`; lifecycle reports: `tests/client-report-sdk.mjs`; inherited SDK-009 Node identity: `tests/runtimes/node.mjs`; screens: `docs/retained-verification/sdk001/`. | None for browser/Node qualification at @sentry/browser and @sentry/node 11.6.0. Sessions, traces, replay, logs and attachments remain counted as unsupported; persisted outcomes remain SDK-025. No real provider, device or consent was used. |
| `SDK-002` | Native crashes and symbolication | target | missing |  | No implementation proof yet: native crashes and symbolication. |
| `SDK-003` | Automatic breadcrumbs and private context | target | partial | `src/domain/capture.ts`; `src/domain/sentry/convert.ts`; `packages/sdk/src/browser.ts`; `tests/privacy-table.mjs` | Supplied breadcrumb messages are stored; full automatic instrumentation and configurable context capture are absent. |
| `SDK-004` | User feedback attached to failures | target | partial | `src/domain/feedback/`; `src/ui/workbench/FeedbackPanel.tsx`; `tests/feedback-flow.mjs`; `tests/sentry-sdk.mjs` ([SDK-004] reportDialogFlow); `tests/report-dialog-flow.mjs`; `src/domain/report-dialog/`; `docs/FEEDBACK.md` | The hosted crash-report modal is qualified through the unmodified browser SDK and queued loader stub at 1440/390, sharing the consented description-only feedback intake, exact occurrence association and withdrawal. Text descriptions from modern Sentry feedback events/items and legacy user_report are scrubbed, retry-safe and linked to an exact retained occurrence or shown as standalone/unavailable-reference reports in the owner inbox. Issue review and withdrawal, archive restore, retention and project/owner erasure cover this store. Contact and attachments are excluded; Spool’s independent localized widget, contact/replies, screenshot review, broader abuse policy and end-user identity erasure remain absent. |
| `SDK-005` | Crash-free sessions and release health | target | partial | `src/domain/sessions/`; `src/domain/identities/key.ts`; `tests/sentry-sdk.mjs` ([SDK-005] sessionFlow); `tests/session-flow.mjs`; `tests/sdk-runtimes.mjs`; `tests/old-archive.mjs`; `tests/owner-erasure.mjs`; `migrations/core/0072_release_sessions.sql`; `docs/SENTRY-SESSIONS.md` Observed individual/aggregate session intake, per-project keyed DID hashes, automatic release identity, bounded owner/exact-project read and JSON health export, explicit denominators, observed adoption and 95% Wilson intervals now exist. Unmodified default Node healthy/crashed and browser healthy/unhandled sessions reconcile against a reference collector with only DSN changed; browser unhandled is preserved separately from process crash. Sessions create no occurrence, issue, alert or accepted-error unit. Origin and available category filters, per-item refusal and named bounds apply; session client-discard protocol tokens remain counted. Populated upgrade, private key/aggregate archive restore and project/owner erasure are proven. Releases and suspect comparisons reflow at 1440/390 without serious Axe findings or icon-only controls. | Mobile session modes, device/OS/version cohorts and ANR rates, comparable adoption cohorts, rollback, trends, the 20% rollout acceptance, runtime-specific health qualification beyond Node/browser, Spool-SDK sessions and full SDK-008 policy/role scope remain absent. Idle-project expiry, aggregate replay deduplication and category backpressure headers remain gaps. Unauthenticated key refusals do not mutate project counters; loader disabled state is not an independently disabled ingest-key policy. The inherited sentence "sessions accept no release" remains unmet: this brief and SDK-007 require release-less sessions counted invalid. Default ADOPTED: session users use keyed per-project hashes only until full SDK-008 policy; the key is private-archive-only. |
| `SDK-006` | Ingest-time inbound filters and allowed domains | target | done | `src/domain/filters/`; `src/domain/admission.ts`; `src/domain/origins.ts`; `src/ui/workbench/InboundFilters.tsx`; `tests/inbound-filter-flow.mjs`; `docs/INBOUND-FILTERS.md` | SDK-006 public journeys exercise every named filter through native intake and the installed unmodified Node SDK with app-enabled policies at 1440/390; browser SDK intake, preview, revision/audit fencing, counters, disabling, no occurrence/alert/accepted unit and Origin/Referer refusal without CORS are covered. Feedback and client reports enforce available transport fields; feedback also filters supplied release/environment, while error-message rules remain error-only. Filtered client reports never add SDK-discard quantities. Settings names category coverage and unavailable historical fields. Owner acts as maintainer until TEAM-001; SDK-002/005/007 and CTX-001/002 inherit category filtering before shipping. BILL-001 inherits these admission counters; commercial invoices are not claimed. |
| `SDK-007` | Sentry envelope item coverage from unmodified SDKs | target | partial | `src/domain/sentry/wire.ts`; `src/domain/sentry/routes.ts`; `src/domain/sentry/client-reports.ts`; `src/domain/feedback/`; `tests/sentry-http.mjs`; `tests/client-report-flow.mjs`; `tests/sentry-sdk.mjs` | Errors, text feedback and client_report items are routed after complete envelope framing. SDK-reported discards are counted by bounded reason/category and quantity, separately from accepted events; invalid reports are individually counted while valid companion errors continue. The real Node SDK flush emits reports through its normal transport; automatic browser lifecycle report emission is qualified by the [SDK-001] journey in `tests/sentry-sdk.mjs`. Unsupported categories remain diagnosed. Check-ins are routed under SDK-024. Bounded sessions and release health are routed under SDK-005, with keyed DID hashes and named limitations. Traces, profiles, replay, logs, metrics, dedicated crash/security doors, category backpressure and full runtime qualification remain absent. |
| `SDK-008` | Sentry user identity policy, affected users and end-user erasure | target | partial | `src/domain/identities/`; `src/ui/workbench/IdentityPolicy.tsx`; `src/ui/workbench/AffectedUsers.tsx`; `migrations/core/0073_identity_policy.sql`; `tests/sentry-sdk.mjs` ([SDK-008] identityFlow); `tests/identity-flow.mjs`; `tests/execution/exposure.mjs`; `tests/old-archive.mjs`; `tests/owner-erasure.mjs`; `docs/SENTRY-IDENTITY.md` | Four-field id/email/username/ip_address keep/hash/drop policy, count-only preview, stale approval refusal, audited atomic stricter conversion and later intake now exist. The owner issue section shows known and unattributed users; exact-project read-only grants and packets receive counts only. Unmodified browser and Python programs reconcile with a reference collector with only DSN changed: three explicit identity types and two literal IPs count 5 known users; two auto-address visitors stay unattributed. Hash preserves the count without raw values in storage, views, packets or archives; drop shows unavailable with its reason. Native random-client counts agree with repair exposure. Migration 0066 preserves populated upgrades, private archive restore and project/installation-owner erasure; a successor chooses a fresh policy above the safe historical revision floor. Settings and issue sections pass 1440/390 overflow and serious Axe checks with no icon-only controls. Gap: Default ADOPTED: all four fields drop; keep/hash require an explicit owner choice. The clause's keep-as-sent default remains an open ruling. Project creation policy display, name/geo/segment/custom/default-PII fields, per-field session DID policy, user search/facets and saved-search previews, project member identity roles, end-user erasure by email, organization floor (TEAM-001), MIG-001 import/dual run, issue-stream/sort, alert/report/cohort shared figures remain absent. The Worker exposes no connecting socket address: auto remains unavailable, so the specified five-user acceptance using two auto visitors is unproven. No forwarded header or tunnel is trusted; SDK-021's existing open rule is unchanged. SDK-005 session DID stays keyed-hash-only. |
| `SDK-009` | Release identity from unmodified Sentry SDKs: no release, automatic releases, ordering and plain Resolve | target | done | `src/domain/releases/`; `src/domain/sentry/convert.ts`; `src/domain/operators/bulk-triage.ts`; `src/ui/workbench/ResolutionPicker.tsx`; `tests/release-identity-flow.mjs`; `tests/bulk-triage-flow.mjs` Event identity, no-dist separation and upgrade, automatic release enrichment, first-seen/semver/registered total ordering, plain/current/next/named owner and bulk resolution, revision-fenced previews, strict/pattern/name outcomes, archive restore and 1440/390 picker journeys. | None for existing event release paths. Future sessions, CLI/plugins, linked commits, alert conditions, runtime/device qualification, migration and chat actions inherit SDK-009 in SDK-005, SRC-003, SRC-002/TEAM-004, ALERT-001, SDK-001, MIG-001 and ALERT-005 respectively. |
| `SDK-010` | Sentry event fidelity: exception chains, frames, local variables, tags, contexts and request | target | done | `src/domain/sentry/evidence.ts`; `src/domain/sentry/query.ts`; `src/ui/workbench/SentryEvent.tsx`; `tests/fidelity-flow.mjs` (SDK-010). Rich chain/group/frame/local/context evidence, scrubbed query retention, named exclusions, archive/packet privacy and bounded trimming. | None for current admitted conversion. SDK-003/SDK-008 inherit opt-in request/identity policy and custom rules, AI-001 previewed source/local egress, SDK-001 broader runtime qualification, SDK-011 wire limits and ERR-005/SRC-004 expanded map lookup. |
| `SDK-011` | Sentry intake encodings, published size limits and per-item refusal | target | partial | `src/domain/sentry/wire.ts`; `src/domain/sentry/routes.ts`; `tests/sentry-http.mjs`; `tests/sentry-sdk.mjs` | Uncompressed, `gzip` and `deflate` bodies are accepted with bounded decompression. Public-door SDK-011 proof checks deflate issue creation and expanded-size refusal, unsupported encodings named in 415 responses and counted with header/query ingest grants, and malformed event JSON refused as `invalid_item` while a valid companion is admitted without extra accepted units. The whole request remains capped at 256 KiB compressed, 1 MiB expanded and 100 items; `br`/`zstd`, Sentry-equal limits, oversized-item isolation, streamed heavy-item storage and full usage/dual-run reconciliation remain absent. |
| `SDK-012` | Unmodified server-runtime SDKs: Python, Go, Java/JVM, Ruby, PHP, .NET, Rust and Elixir | target | done | `tests/sdk-runtimes.mjs`; `tests/runtimes/`; `tests/runtimes/screens.mjs`; `tests/runtimes/python.mjs`; `tests/runtimes/java.mjs`; `src/domain/sentry/auth.ts` Push Verify jobs runtime (python), (go), (java), (ruby), (php), (dotnet), (rust) and (elixir) each run one unmodified SDK program against a reference collector and against Spool with only the DSN changed. Q1: "every SDK error event is a persisted occurrence", "handled exception chain persisted" and the handled issue read through the UI at 1440 and 390. Q2: "unhandled failure persisted as unhandled" (sentry-go v0.50.0 marks a recovered panic only with level fatal, client.go line 805, which Spool keeps); in runtime (elixir) a crashed Task is reported by the SDK's logger handler with handled false, and `tests/runtimes/elixir/app.exs` attaches its cart in the process that runs the checkout, because sentry 14.0.0 loses a crash whose caller holds an attachment (the handler passes the caller's context as capture options, lib/sentry/logger_utils.ex line 30; Sentry.Event.create_event/1 refuses :attachments, lib/sentry/event.ex line 196; the handler swallows the error, lib/sentry/logger_handler.ex line 475). Q3: "the restarted process groups into the same issue" with no duplicate occurrence. Q4: "Spool outcomes reconcile with SDK-sent items" with tracing, logs and an attachment from every runtime and sessions from Python, Java, Ruby (request mode), .NET and Rust; sentry-go v0.50.0, sentry/sentry 4.34.0 (PHP) and sentry 14.0.0 (Elixir) offer no sessions. Q5: "release and dist equal what the SDK sent" and "release is created automatically". Q6: client-report discards in project outcomes (BILL-001 usage) from Python, Go, Java, .NET, Rust and Elixir; sentry/sentry 4.34.0 sends none (Client.php lines 354-366 only log a before_send drop) and sentry-ruby 7.1.0 sends none from this process (Sentry.close flushes the report, sentry-ruby.rb line 303, before stopping the worker that records the discard, line 312). Q7: "refused or undeliverable events create nothing". P1: "the release-less event raises one new-issue alert", "release-less alert names no release", "SDK-inferred git SHA is the release", "release-scoped no-release count" and the Releases and Alerts screens at 1440 and 390. P2: the raise-from chain, ExceptionGroup, default local variables, SDK context and "Django request headers are kept". J1: the Caused by chain with a suppressed exception (java verify). | None for this clause. Persisted session, trace, log and attachment outcomes belong to SDK-025 and check-ins to SDK-024; the Rust SDK's native-style frames without file and line belong to SDK-002. Constructed envelopes (`tests/multilingual.mjs`) qualify conversion only. |
| `SDK-013` | Unmodified Electron SDK | target | done | Q1–Q7: `tests/sdk-runtimes.mjs` ([SDK-013] electron journey), `tests/runtimes/electron.mjs`, `tests/runtimes/electron/`; main/renderer handled and unhandled API/UI, relaunch grouping, exact item reconciliation, release/dist, SDK discards and refusal. Screens: `docs/retained-verification/sdk013/`. | None for @sentry/electron 8.3.0 JavaScript qualification in packaged Electron 45.0.0 on Linux Xvfb. Official online transport; native minidumps disabled for both collectors. Durable offline/native recovery remains unproven under SDK-002/SDK-011; persisted telemetry stays SDK-025. No real provider, device or consent was used. |
| `SDK-014` | Unmodified Unity SDK | target | missing |  | No implementation proof yet. The CI job needs an activated Unity license; obtaining one is engineering work, not a waiver. |
| `SDK-015` | Unmodified iOS (Apple) SDK | target | missing |  | No implementation proof yet. A named macOS job with an iOS simulator or device is engineering work. |
| `SDK-016` | Unmodified Android SDK | target | missing |  | No implementation proof yet. A named job with an Android emulator or device is engineering work. |
| `SDK-017` | Unmodified React Native SDK | target | missing |  | No implementation proof yet. iOS and Android jobs are engineering work. |
| `SDK-018` | Unmodified Flutter SDK | target | missing |  | No implementation proof yet. iOS and Android jobs are engineering work. |
| `SDK-019` | Unmodified Kotlin Multiplatform SDK | target | missing |  | No implementation proof yet. |
| `SDK-020` | Guided setup command and published framework setup | target | done | G1–G4: `tests/setup-flow.mjs` ([SDK-020] packed setup journey: reviewed/applied patch, real production error before/after map upload, receipt and no-write refusals). G5: `docs/SENTRY-SWITCHING.md` (Framework setup). Screens: `docs/retained-verification/sdk020/`. | G2 is the JavaScript-framework point, proven on Next.js: the original app/page.js line maps after the generated production build invokes spool-sourcemaps; the same application/release without upload is unmapped. Django states Python has no source maps to configure. Other framework generators remain guidance; no real provider, device or consent was used. |
| `SDK-021` | Tunnel handlers and ad-blocker delivery | target | partial | `packages/sdk/src/tunnel.ts`; `packages/sdk/src/next.ts`; `packages/tunnel-python/spool_tunnel.py`; `tests/tunnel-flow.mjs`; `docs/SENTRY-SWITCHING.md` | Node, Next.js and Python tunnels with the DSN check, forwarded origin, rate-limit reply and bounded body; the default route blocked and the tunnel delivered under the EasyPrivacy Sentry rules in the Ghostery engine. Remaining: a real ad-blocker browser extension and the MIG-001 dual run are unexercised. Client address through a tunnel: tunnels forward `X-Forwarded-For`, but Spool honours no forwarded address (SDK-008). Default ADOPTED pending ct (ct ASK open: which tunnels Spool may trust): deny by default; no tunnel is trusted, `{{auto}}` resolves only from the connecting address, so events through a tunnel carry the tunnel server's address. |
| `SDK-022` | First-party ingest subdomain | target | missing |  | No implementation proof yet. The hosted deployment, the DNS zone and managed TLS are engineering work recorded in the clause. |
| `SDK-023` | JavaScript Loader Script per DSN key | target | done | `tests/sentry-sdk.mjs` ([SDK-023] loaderFlow); `tests/loader-flow.mjs`: lazy call/error capture API/UI, eager and both hooks, force load, key settings/integrations, uniform key refusal, direct-SDK identity/grouping/outcomes and release-less intake; `tests/loader-upgrade.mjs`: populated same-key upgrade; `tests/old-archive.mjs`: released upgrade/restore; public archive/restore/erasure in `tests/loader-flow.mjs`; push verify (sdk) and verify (runtime); screens `docs/retained-verification/sdk023/`. | The real-organization key/settings inventory and replacement listing is a MIG-001 Gap under ct's 23 October carve, with its sentence retained verbatim there. Own Spool path; no Sentry key reuse. Only the shipped browser SDK version is selectable; optional capture starts off. Pre-load automatic instrumentation remains unqualified; the hosted legacy report dialog is qualified under SDK-004. Feedback screenshots are disabled. Trace/replay storage remains with its owning clauses. No real provider call, device or consent was used. |
| `SDK-024` | Cron check-ins routed to Uptime | target | partial | `src/domain/checkins/`; `migrations/core/0069_checkin_routes.sql`; `src/ui/workbench/CheckInRoutes.tsx`; `tests/sentry-sdk.mjs` ([SDK-024] checkInFlow); `tests/checkin-flow.mjs`: connected start/success/failure receipts, unconnected check-in counted unrouted, refusals and failures, trace link, custody and populated upgrade; `tests/sdk-runtimes.mjs` with `tests/runtimes/harness.mjs`: server-runtime check-ins counted unrouted in Q4; `tests/old-archive.mjs`; `docs/CHECK-INS.md` | The receiver in the proof is a recorded double of Uptime's documented heartbeat door at the egress edge: no real Uptime installation received a receipt, and DONE needs Uptime's own heartbeat route (run-uptime main read at `9f50e5050d206551ca4c7e2af8dbbe2cb5b405b5`, not run). Linking: the unmodified Node SDK (`@sentry/core` 11.6.0 `captureCheckIn`, `contexts.trace`) and Python SDK (`sentry-sdk` 2.72.0 `scope.py` `_apply_contexts_to_event`) stamp the check-in and the job's errors with one trace id, which Spool shows on the occurrence (Node proven through the UI and API; Python read from source only); sentry-go v0.50.0 (`interfaces.go` `checkInMarshalJSON`) and sentry-elixir 14.0.0 (`lib/sentry/check_in.ex`, caller-supplied `contexts`) send no trace on a check-in, so their errors have no link. Sentry's duration, monitor config, release, environment and check-in id have no receiving field in Uptime's heartbeat door and are not forwarded; receipts keep arrival order. Defaults ADOPTED: DONE needs the real Uptime door; only what the SDK data truthfully carries links an error to a check-in. No real provider call, device, live Uptime installation or consent was used. |
| `SDK-025` | Persisted non-error outcomes for every SDK-001 runtime | target | partial | `src/domain/feedback/`; `src/domain/sentry/client-reports.ts`; `tests/sentry-sdk.mjs`; `tests/client-report-flow.mjs`; `tests/sdk-runtimes.mjs` | Feedback text and client-report discards persist for browser/Node (and Java and .NET feedback in the SDK-012 runs); bounded sessions persist under SDK-005 (Node/browser health qualified; other runtime health remains a gap), while traces, replay, logs and attachments are counted as unsupported. |
| `GROUP-001` | Explainable grouping and durable corrections | target | done | `src/domain/grouping/`; `src/domain/sentry/grouping.ts`; `src/ui/workbench/GroupingRules.tsx`; `tests/grouping-rules-flow.mjs`; `tests/operator-flow.mjs`; `tests/fidelity-flow.mjs`; `docs/GROUPING-RULES.md` | GROUP-001 public journeys cover native JavaScript/Python/Go and Sentry matching/unmatched rules, no-write retained-event previews, audited revision-fenced forward activation, immutable policy versions and per-occurrence contribution snapshots. Default native identities remain unchanged without matching rules. Explicit selected-occurrence split/merge and guarded undo preserve original membership, payloads, counters, alert history and repair coverage; policy activation itself adds an honest repair gap. Rules, versions and snapshots survive private archive restore and are removed by project erasure. Native and Sentry preview/save/conflict and explanation screens are exercised at 1440/390. Owner acts as maintainer until TEAM-001; TEAM-001 and MIG-001 inherit their role/import doors before completion. |
| `FIND-001` | Search, facets and saved investigation views | target | partial | `src/domain/investigation/search.ts`; `src/domain/investigation/query.ts`; `src/ui/workbench/IssueList.tsx`; `tests/investigation-flow.mjs`; `tests/bulk-triage-flow.mjs`; `docs/INVESTIGATION.md`; `docs/BULK-TRIAGE.md` ;  `src/domain/review/`; `src/domain/investigation/search.ts`; `src/domain/investigation/query.ts`; `tests/bulk-triage-flow.mjs` [FIND-001]; `docs/REVIEW-INBOX.md` | Owner-only review:pending count/filter, atomic previewed review of one/selection and regression reopening; 25 validated saved queries per project, authority-safe links, archive/restore/erasure and 1440/390 proof. Team search, shared views and additional priority remain gaps. |
| `FIND-002` | Impact, trends and team reporting | target | partial | `src/domain/investigation/events.ts`; `src/ui/workbench/EventExplorer.tsx`; `src/ui/workbench/SentryEvent.tsx`; `src/ui/workbench/RepositorySource.tsx`; `tests/fidelity-flow.mjs`; `tests/repository-source-flow.mjs` | Owner detail selects exact retained occurrences with cursor pages, combined event queries, navigation, chain/context/raw evidence and all-issue tag counts. Selected source frames now link through explicit recorded mappings to exact repository revisions, distinct from SDK context and map coordinates. User/session analytics, custom dashboards, team reports, permissioned report exports and provider qualification remain absent; agent packets retain their minimized scope. |
| `SRC-001` | Build artifacts and CI pipelines | target | partial | `packages/sdk/src/sourcemaps/`; `src/domain/source-map-builds.ts`; `tests/sdk-package.mjs` (sourceMapPlugins, [SRC-001]); `tests/source-map-plugins.mjs`; `docs/SOURCE-MAPS.md` | Packed Vite/Rollup/webpack/esbuild plugins share injection/upload, declare required map sets, verify stored checksums, reject incomplete builds before output publication and allow late completion. Release details name missing maps; declarations archive/restore and erase. Required-set declarations are bounded to 2000 names and 256 KiB. Remaining: real GitHub Actions and GitLab CI application jobs, full SRC-003 unmodified CLI/Sentry-plugin matrix, private source bundles/native symbols (SRC-004), deployment access/retention checks beyond exact deploy authority and the artifact set, Next.js and Hermes builds. |
| `SRC-002` | GitHub, GitLab and Bitbucket source context | target | partial | `src/domain/repository-links.ts`; `src/domain/operators/deployments.ts`; `src/ui/workbench/RepositorySource.tsx`; `tests/repository-source-flow.mjs`; `docs/REPOSITORY-SOURCE.md` | Explicit owner/deploy-recorded manifest and path mappings link Python/Go reported coordinates and mapped JavaScript originals to full-SHA GitHub, GitLab and Bitbucket file/line URLs. Missing/unsafe/unmatched evidence is visibly unmapped; links are labeled unverified and no source is fetched. Provider grants, access revocation, automatic mappings, suspect commits, CODEOWNERS, PR comments and real-account qualification remain absent. Existing GitHub draft-PR read-back uses a provider double. TEAM-004 provider citations are inherited here: GitHub PR and GitLab MR title/description citations, merged-PR merge commits, PR recorded on resolution and connected full-SHA association pass TEAM-004's parser, link log and resolution before shipping; no real provider receipt yet. |
| `SRC-003` | sentry-cli and Sentry build-plugin compatibility | target | partial | `src/domain/sentry-cli/`; `src/domain/sentry/convert.ts`; `src/domain/artifacts.ts`; `migrations/core/0060_sentry_cli.sql`; `src/domain/audit/classify.ts`; `tests/sentry-cli-compat.mjs`; `tests/sentry-cli/`; `docs/SENTRY-CLI.md`; `docs/retained-verification/src003/` | The released `sentry-cli` and the Vite, esbuild, Rollup and webpack plugins run unmodified against the emitted Worker under deploy-only authority: release new, set-commits (TEAM-004 citations, link log, resolution), finalize, deploys, debug-ID and release/dist source maps with original frames, `send-event`, per-file refusals in client output, interrupted-upload resume, denials storing nothing, archive, restore and erasure. Not done: native debug files (SDK-002), `--auto` and `--commit` through a connected repository (SRC-002), Android Gradle, Xcode, Dart, the GitHub Actions and GitLab CI matrix, and three production-sized Next.js and React Native releases (SRC-004 capacity; a local Next.js and Expo run was refused file by file). |
| `SRC-004` | Published source map and debug-file capacity | target | partial | `src/domain/artifacts.ts`; `src/domain/source-map-storage.ts`; `migrations/core/0067_artifact_storage.sql`; `tests/sdk-package.mjs` (sourceMapCapacity, [SRC-004]); `tests/sentry-cli-compat.mjs` (chunkFlow, durableFlow); `docs/SOURCE-MAPS.md`; `tests/product-runtime.mjs` (byte-cap concurrency); `tests/repair-recovery/archive.mjs` (historical inventory) | Bounded D1 maps (1 MiB, 1000 sources, bounded expanded-map paths), indexed section offsets, source roots, embedded sources and ignore lists are stored; no lifetime map count, optional owner byte cap, per-file CLI/release refusal and private archive/restore/erasure. Remaining: 190 MiB maps/2 GiB debug files, native symbolication, streamed assembly, use-based expiry and USD pricing, remote source fetching, ignore-list frame classification under GROUP-001, expanded SDK-010 lookup projection, production Next.js App Router/Hermes builds; prepared-map picker remains flat/256 KiB. |
| `REL-001` | Release and deployment history | target | done | `src/domain/deployments/`; `src/domain/releases/order.ts`; `migrations/core/0049_deployment_history.sql`; `migrations/core/0050_release_order_keys.sql`; `tests/deployment-history.mjs` (REL-001); `tests/release-identity-flow.mjs` | Native owner/deploy-key start, progress, success, failure, rollback, commits and environment history; idempotent/conflicting callbacks; explicit owner deadlines evaluated twice with one notice; shared total order; first-seen enrichment; scope/revocation denials; inert restore and erasure; 1440/390 history. SRC-003 owns unmodified CLI/plugin registration, SRC-002 connected commit read-back and TEAM-001 member authority, each in its text and acceptance. |
| `REL-002` | Suspect change and release comparisons | target | partial | `src/domain/suspects/`; `src/ui/workbench/SuspectChanges.tsx`; `migrations/core/0070_suspect_decisions.sql`; `tests/deployment-history.mjs` ([REL-002] suspectFlow); `tests/suspect-flow.mjs`; `tests/old-archive.mjs`; `tests/owner-erasure.mjs`; `docs/SUSPECT-CHANGES.md` | First retained occurrence and reactivation release/commit candidates now name their basis and recorded deployment window as correlation, not demonstrated cause. Owner confirm/reject with bounded scrubbed evidence is audited and leaves occurrences, counts, grouping and status unchanged; private restore and project/owner erasure cover judgments. Same-window per-release occurrence/distinct-issue counts retain older-release failures; `tests/session-flow.mjs` adds observed SDK-005 session rates, denominators, adoption share and Wilson intervals beside them. Gap: comparable device/OS adoption cohorts beyond SDK-005’s observed session rates, rate-change attribution, changed-source matching (receipts have no file lists), agent packet provenance and learning from judgments (AI-006). Default ADOPTED: a suspect is only a labelled candidate; no automatic agent action. |
| `CTX-001` | Error-linked traces, logs and request performance | target | partial | `src/domain/otlp/routes.ts`; `src/domain/otlp/convert.ts`; `tests/otlp-flow.mjs` | Only bounded OTLP/HTTP JSON logs are accepted; trace/span identity is not persisted and traces/metrics are refused. Forwarders are absent. OTLP intake shares the 120-a-minute and 10,000-event caps that GOV-003 removes. CTX-001 inherits AI-005 trace-variant comparison; current grouping proposals name trace identity unavailable. |
| `CTX-002` | Privacy-controlled session replay | target | missing |  | No implementation proof yet: privacy-controlled session replay. |
| `CTX-003` | Third-party replay connectors | target | missing |  | No implementation proof yet: third-party replay connectors. |
| `CTX-004` | Performance issues from transactions and spans | target | missing |  | No implementation proof yet: performance issues from transactions and spans. |
| `ALERT-001` | Filtered rules and real anomaly detection | target | partial | `src/domain/alerts/rules.ts`; `src/domain/alerts/spikes.ts`; `tests/alerts-native.mjs` | New/regression and fixed-window count rules exist; historical baselines, crash-rate and rich routing filters are absent. |
| `ALERT-002` | Email, Slack, Teams, Oncall and PagerDuty | target | partial | `src/domain/alerts/slack.server.ts`; `src/domain/alerts/slack-destinations.server.ts`; `tests/alerts-egress.mjs` ([ALERT-002] slackFlow); `tests/alerts-ui.mjs` ([ALERT-002] slackUI); `tests/slack-flow.mjs`; `tests/slack-ui.mjs`; `tests/old-archive.mjs`; `tests/owner-erasure.mjs`; `migrations/core/0071_slack_destinations.sql`; `docs/ALERT-WEBHOOKS.md` Page-managed email and signed generic webhooks remain; native Slack issue alerts now share the durable queue and INTEGRATION_EGRESS, require a reviewed test, retain a posted message identifier separately from recipient receipt, stop on rotation/revocation, expose bounded API/HTTP/timeout/egress failures and exclude tokens from every read/archive. Safe acknowledgments restore inert; migration 0064 preserves populated upgrades, and project/owner erasure removes the new stores. Existing follow-up states account for failed Slack issue alerts; alternate notices use email or signed webhooks. | Teams, Oncall and PagerDuty adapters, Discord channel webhooks, chat actions (ALERT-005/TEAM-001), broader recovery/update semantics, Slack as an alternate follow-up destination and real Slack qualification (NOT RUN). Default ADOPTED: Slack posts a sanitized summary and exact issue link only; no interactive action or Slack app endpoint, and the recorded edge double earns no real-Slack claim. |
| `ALERT-003` | Destination tests, digests and snoozing | target | partial | `src/domain/alerts/`; `src/ui/alerts/`; migration `migrations/core/0058_alert_delivery.sql`; `tests/alerts-runtime.mjs`; `tests/alerts-egress.mjs`; `tests/alerts-ui.mjs`; `docs/ALERT-DELIVERY.md` Reviewed tests for every existing channel; provider event timelines, calendar digests and durable snooze/backlog flows; inert portability and declared erasure; 1440/390. Real provider receipt 21 October 2026: one production email (provider HTTP 202 at 02:42:33Z) and its delivered event, signed with SendGrid's production key (fingerprint prefix 09bf2526d0e6), at the registered seed test target at 02:42:48Z; event-ID SHA256 ca9c500bac89bc611799fa37b1fb7e04dec3fe5c96b3ae8ed6aab37c3f36c528, submission-ID hash e8b0883f…2d4d5, marker gr-mailrelay-proof-1-85d6f2dea6f745c1; seed registry restored empty. | Real bounced and complained provider events are unproven: one real production-signed delivered event is recorded (evidence); bounce and complaint stay signed-fixture transitions until real events arrive through the owner-held SendGrid Event Webhook. The relay's 01:33–02:33Z request, HTTP 5xx and forwarding-failure counters are unverified (Workers logs not enabled); no zero-failure claim. |
| `ALERT-004` | Durable follow-up and visible automation failure | target | done | `src/domain/follow-up/`; `src/server.ts`; `src/domain/fixes/workflow.ts`; `src/ui/alerts/NeedsAttention.tsx`; `tests/alerts-runtime.mjs`; `tests/execution-journey.mjs` Durable owner/due/state/attempts, one safe audit fact and Needs attention row per interrupted/failed/overdue source, nonrecursive deduplicated alternate notices, explicit uncertain reconciliation and authorized resend, expired provider-boundary fences, inert archive restore and 1440/390 owner views. | None for existing actions. TEAM-001 inherits alternate roles; ALERT-002, TRACK-001, INT-001 and AI-003/AI-004 inherit future actions. |
| `ALERT-005` | Chat and paging triage actions and link unfurls | target | missing |  | No implementation proof yet: chat and paging triage actions and link unfurls. |
| `TRACK-001` | Vector, Jira and Linear issue sync | target | partial | `src/domain/repairs/routes.ts`; `src/domain/fixes/workflow.ts`; `tests/repair-recovery.mjs` | Manual repair links and draft PR history exist; tracker creation and status synchronization do not. |
| `MIG-001` | Sentry organization migration | target | partial | `src/domain/sentry-import/source.ts`; `src/domain/sentry-import/mapping.ts`; `scripts/sentry-import.mjs`; `tests/sentry-import.mjs`; `tests/business-import.mjs`; `tests/sentry-sdk.mjs` | Custom bounded synthetic organization bundles move through the one import door (owner session or Business grant) with plan, reviewed fingerprint, apply, reconcile and undo, and browser/Node DSNs work; real Sentry export/API reconciliation and full collection mapping are unproved. |
| `MIG-002` | Datadog Error Tracking migration | target | missing |  | No implementation proof yet: datadog Error Tracking migration. |
| `MIG-003` | Rollbar migration | target | missing |  | No implementation proof yet: rollbar migration. |
| `MIG-004` | Bugsnag migration | target | missing |  | No implementation proof yet: bugsnag migration. |
| `MIG-005` | Up-and-comer switching paths | target | missing |  | No implementation proof yet: up-and-comer switching paths. |
| `API-001` | Public APIs, attachments and full export | target | partial | `src/domain/investigation/records.ts`; `tests/investigation-flow.mjs` ([API-001] recordReadFlow); `tests/records-flow.mjs`; `docs/INVESTIGATION.md` | Version-1 cursor-paginated occurrence metadata (project and issue) and scrubbed feedback report reads now share exact-project read authority, bounds, ordering and uniform wrong-scope refusal. The public journey reconciles multiple pages with issue detail and inbox totals, then proves withdrawal and erasure. Existing bounded issue JSON/CSV export remains. Gap: attachment storage/viewing audit/downloads (currently counted sentry_unsupported_attachment), release/session record pagination beyond SDK-005’s bounded health report, audit API, streaming exports/archives at GOV-003 volume and the 160,000-event acceptance remain absent. |
| `API-002` | Sentry Web API and Terraform compatibility | target | missing |  | No implementation proof yet: sentry Web API and Terraform compatibility. |
| `GOV-001` | Enterprise identity and administration | target | partial | `src/auth/bindings.ts`; `src/editor`; `tests/owner-claim.mjs`; `tests/owner-editor.mjs` | Native owner auth and linked identity bindings exist; organization SSO/SCIM and named enterprise-provider qualification do not. |
| `GOV-002` | Retention, residency and data custody | target | partial | `src/domain/retention.ts`; `src/domain/privacy.ts`; `tests/agent-handoff.mjs`; `tests/project-erasure.mjs` | Owner-only per-type 30–90-day windows (default 90), dry-run counts/range/coverage, typed shortening, audited legal hold/release and estimated stored bytes exist. Holds pause expiry only, never erasure; policy/hold archive, restore and erase, and packet notes state hold status. `tests/agent-handoff.mjs` and `tests/project-erasure.mjs` [GOV-002], 1440/390 Settings. Gaps: residency, commercial plan windows and session aggregates. |
| `GOV-003` | Published retention, retained volume and sustained intake rate | target | partial | `src/domain/retention.ts`; `src/domain/admission.ts`; `tests/agent-handoff.mjs`; `tests/project-erasure-cap.mjs` | An owner-run retention cutoff with occurrence tombstones, deduplication horizon and named retention gaps exists, and over-limit intake returns 429 with `Retry-After` and a counted outcome. Today `src/domain/admission.ts` and `migrations/core/0008_occurrence_identity.sql` refuse every new event once a project retains 10,000 (`retained_event_budget`) and above 120 a minute (`minute_budget`), and `src/domain/archive.ts` refuses a project archive above 10,000 events. Bounded daily expiry now uses applyRetention with occurrence/checkpoint tombstones, named gaps, scheduled retention service audit, held-project skips and an idempotent/resumable cursor; Settings reports the latest run. `tests/agent-handoff.mjs` [GOV-003] proves intake during a run, 50-row batches, remainder resume, hold and same-day no-op through the native scheduled clock seam. Plan volume, the published sustained rate, streaming archives, the 160,000-event run, automatic artifact/session-aggregate expiry and the named volume reasons remain absent. |
| `BILL-001` | Predictable USD usage and ingestion budgets | target | partial | `src/domain/admission.ts`; `src/domain/sentry/client-reports.ts`; `src/ui/workbench/CaptureReceipts.tsx`; `tests/client-report-flow.mjs`; `docs/CLIENT-REPORTS.md`; `src/domain/filters/` | Settings and capture receipts separate accepted, filtered and SDK client-discarded quantities; SDK discards retain reason/category without creating issues, alerts or accepted units, and survive private archive restore. Commercial USD tiers, forecasts, billing, spike protection, key limits and the named volume reasons remain absent. Fixed 120-a-minute and 10,000-retained-event refusals remain GOV-003 gaps. |
| `UX-001` | Mobile operations and accessible investigation | target | partial | `src/ui/workbench`; `tests/triage-journey.mjs`; `tests/alerts-ui.mjs`; `tests/execution-journey.mjs` | Current single-owner core has responsive/Axe journeys; full target team/mobile workflows are absent. |
| `OPS-001` | Base commands and native admission | published | done | `scripts/installer/local.mjs`; `scripts/installer/portability.mjs`; `src/editor`; `tests/commands.mjs`; `tests/owner-claim.mjs`; `tests/dev-credentials.mjs` | Local command behavior is implemented; actual owner-account deployment and provider acceptance are separate gates. |
| `AUDIT-001` | Permanent privacy-safe action audit | target | done | `src/domain/audit/`; `src/ui/workbench/AuditHistory.tsx`; `migrations/core/0051_safe_audit.sql`; `migrations/core/0053_audit_transactions.sql`; `tests/audit-history.mjs` (AUDIT-001); `tests/old-archive.mjs`; `tests/owner-erasure.mjs` | Every Spool writer commits its change and one attributed safe fact in the same D1 transaction: owner, deploy, ingest and run-token batches (and the scheduled deployment-deadline service) open a context holding the actor, action, subject and project aliases, and the operational journal row or an explicit commit inside that batch records the fact, so a denied, stale or aborted batch records none; a journal row written without a context is refused by the schema. Denied, stale and failed attempts keep request observations with truthful outcomes; sign-in and Business import doors are attributed to the owner or service they admitted. Erasure completion commits a service fact in its final erasure batch; webhook and mail notification attempts and private archive and audit exports record `started` before the effect and exactly one outcome after it. Journal rows written before attribution have value-free legacy facts (kind-derived action, original time, unknown actor, fresh unlinkable labels); retention writes its journal row once instead of revising it. Private archives carry the safe chronology as a payload and never the private alias links; restore appends it, with original ids, times, sources, aliases and outcomes, after the destination's own facts in the restore's commit, then records the restore; previous archive formats gain legacy facts. Owner-only fixed-snapshot cursor history and JSON/CSV export; restart; actor/project erasure deletes private links and leaves prior facts unchanged. Base-owned operator-auth and import-kit writes (invitations, roles, Sentry/Business import plan/apply/undo) are attributed by their request observation, not inside the Base transaction. Future TEAM-001, SRC-002/003, TRACK-001, ALERT-002/005, INT-001, SDK-008, GOV-002/003 and AI-001/003 inherit the complete audit in their own text and ACCEPTANCE. |
| `BASE-DATA-003` | Project and installation-owner erasure | published | done | `src/domain/erasure/declaration.ts`; `src/domain/erasure/owner-declaration.ts`; `src/modules/erasure`; `tests/project-erasure.mjs`; `tests/project-erasure-cap.mjs`; `tests/owner-erasure.mjs` | Done for the current declared store and exact-identifier policy, not unimplemented mobile/replay/feedback stores or external copies. Full retained limits appear in the custody section above. Completion is measured at 10,000 retained events within 300 seconds (`tests/project-erasure-cap.mjs`), today's admission limit; the 150,000-event obligation is GOV-003. |
| `INT-001` | Vercel and Netlify deployment connectors | target | missing |  | No implementation proof yet: vercel and Netlify deployment connectors. |
| `AI-001` | Controlled coding-agent handoff | push-further | partial | `packages/agent/src`; `src/domain/agent-access.ts`; `src/domain/packet.ts`; `tests/agent-handoff.mjs` | Generic read-only CLI/MCP is implemented; named client qualification and model-egress controls for automated work are incomplete. |
| `AI-002` | Generate and test the smallest reproduction | push-further | partial | `src/domain/reproducers/classify.ts`; `src/domain/reproducers/sandbox.ts`; `scripts/reproduce/runner.mjs`; `tests/execution-journey.mjs` | Bounded mapped-JavaScript reproductions with supplied calls exist; automatic minimization, cause experiments and non-JS/mobile reproduction do not. |
| `AI-003` | Minimal code repair as a tested pull request | push-further | partial | `src/domain/fixes/workflow.ts`; `src/domain/fixes/provider.ts`; `tests/execution-journey.mjs` | Current GitHub double journey opens a data-only artifact PR and observes merge/checks; generated code fixes, real repository acceptance and GitLab are absent. |
| `AI-004` | Prove the released repair from live rates | push-further | partial | `src/domain/exposure/proof.ts`; `src/domain/repairs/observation.ts`; `tests/execution-journey.mjs`; `tests/repair-recovery.mjs` | Current proof already compares baseline rates with a confidence bound, affected cohorts, rollout and capture gaps; autonomous production measurement, an ongoing watch and real-account acceptance remain missing. |
| `AI-005` | Explain grouping proposals before applying | push-further | done | `src/domain/proposals/`; `migrations/core/0057_grouping_proposals.sql`; `src/ui/workbench/GroupingProposals.tsx`; `packages/agent/`; `tests/operator-flow.mjs`; `tests/operator-ui.mjs`; `tests/agent-handoff.mjs`; `tests/old-archive.mjs` | Bounded inert split/merge/rule advice is labelled proposed by agent with its service alias. Spool computes exact events, inside/outside counterexamples, per-window rates, ownership, rule/open-alert effects and preserved repair recurrence. Owner-only reject/approve, existing explicit apply, correction undo and rule-version rollback preserve originals and prior decisions; stale revisions refuse. Archive projection proves proposed advice has no live effects, private restore is inert, erasure carries the store, and the populated v0.6.0 upgrade preserves every old row. UI states are exercised at 1440/390. Trace identity is named unavailable; CTX-001 inherits AI-005 trace-variant comparison. |
| `AI-006` | Prevent related failures from recurring | push-further | missing |  | No implementation proof yet: prevent related failures from recurring. |
| `AI-007` | Agent-runtime failure diagnosis and evaluated improvements | push-further | missing |  | No implementation proof yet: agent-runtime failure diagnosis and evaluated improvements. |

*Status:* done

**Acceptance evidence:** Record a repair through owner HTTP, deny every project-grant write, then exercise deployed/no-events, healthy exercise, older-release event, loss and recurrence cases; inspect packet verdicts and absence of side effects from manual records.

*Status:* partial

**Acceptance evidence:** Two members discuss and bulk-triage searched issues, resolve for the next release, exercise same/new/old-release recurrence (a same-release repeat after a release resolution is counted as recurred in resolved release without reopening, and reopens once the project policy is switched), plain-resolve an issue and confirm the next same-release event regresses it, expire a suppression and push an archived-until-escalating issue past its shown forecast; confirm one accountable follow-up and stale-write refusal. Confirm a new fatal error opens as high priority and a warning as medium, set one to low by hand and confirm a later escalation leaves the manual priority with its actor shown.

*Status:* done. [SDK-001] `tests/sdk-runtimes.mjs node` and `tests/sentry-sdk.mjs` qualify unmodified Node/browser 11.6.0 through Q1–Q7, with default integrations, wizard telemetry, the real browser feedback widget and replay, original-line build-plugin mapping, and SDK-generated lifecycle client reports. `tests/runtimes/node.mjs` retains the inherited SDK-009 no-release, inferred-SHA, release-less alert and release-scoped count duties. Unsupported telemetry remains counted under SDK-007; its persistence stays SDK-025.

*Status:* partial

**Acceptance evidence:** An end user reports a browser/mobile failure with optional screenshot/contact, a teammate triages and replies, an anonymous abuse attempt is bounded, and withdrawal removes the canaries from issue, storage and export. Submit the same through an unmodified Sentry feedback widget, `captureFeedback` and a legacy `user_report` and confirm each attaches to its issue; open Spool's widget in Spanish and confirm its visible labels and accessible names are Spanish.

*Status:* partial. Observed individual/aggregate session intake, per-project keyed DID hashes, automatic release identity, bounded owner/exact-project read and JSON health export, explicit denominators, observed adoption and 95% Wilson intervals now exist. Unmodified default Node healthy/crashed and browser healthy/unhandled sessions reconcile against a reference collector with only DSN changed; browser unhandled is preserved separately from process crash. Sessions create no occurrence, issue, alert or accepted-error unit. Origin and available category filters, per-item refusal and named bounds apply; session client-discard protocol tokens remain counted. Populated upgrade, private key/aggregate archive restore and project/owner erasure are proven. Releases and suspect comparisons reflow at 1440/390 without serious Axe findings or icon-only controls. Evidence: `src/domain/sessions/`; `src/domain/identities/key.ts`; `tests/sentry-sdk.mjs` ([SDK-005] sessionFlow); `tests/session-flow.mjs`; `tests/sdk-runtimes.mjs`; `tests/old-archive.mjs`; `tests/owner-erasure.mjs`; `migrations/core/0072_release_sessions.sql`; `docs/SENTRY-SESSIONS.md`. Gap: Mobile session modes, device/OS/version cohorts and ANR rates, comparable adoption cohorts, rollback, trends, the 20% rollout acceptance, runtime-specific health qualification beyond Node/browser, Spool-SDK sessions and full SDK-008 policy/role scope remain absent. Idle-project expiry, aggregate replay deduplication and category backpressure headers remain gaps. Unauthenticated key refusals do not mutate project counters; loader disabled state is not an independently disabled ingest-key policy. The inherited sentence "sessions accept no release" remains unmet: this brief and SDK-007 require release-less sessions counted invalid. Default ADOPTED: session users use keyed per-project hashes only until full SDK-008 policy; the key is private-archive-only.

*Status:* partial

Diagnosed-unsupported: `statsd` and `metric_meta` (Sentry's superseded statsd-format metrics), the item types Sentry reserves and forbids SDKs to write in envelopes (`security`, `unreal_report`, `form_data`), and any unknown type. Neither these nor an accepted type whose target clause has not shipped are ever silently dropped: each is counted per item type and reason in project outcomes and in the capability diagnostics shown in setup and usage, with the SDK name and version that sent it. Every endpoint accepts the content encodings and item sizes SDK-011 publishes, and an item over its limit is refused alone under SDK-011 while the rest of the envelope is accepted. Every accepted type obeys SDK-006 filters and BILL-001 budgets per data category; only GOV-003's named volume reasons rate-limit an item, and limits return `X-Sentry-Rate-Limits` naming the limited category, so the SDK backs off only that category. MIG-001's dual run compares counts per item type.

**Acceptance evidence:** For the browser (Next.js), Node, Python, iOS, Android and React Native Sentry SDKs, change only the DSN and enable sessions, tracing, profiling, logs, metrics, replay (browser and mobile), the feedback widget and screenshot and view-hierarchy attachments, then trigger errors. Confirm that SDK-005 crash-free session and user rates reconcile with the sessions each SDK sent; that the error's issue detail shows its Sentry-SDK trace waterfall, profile, logs and replay at the error time; that widget feedback attaches to the issue; that the screenshot opens for a permitted member and is refused for an unpermitted one; and that client-report discards appear in BILL-001 usage. Send a CSP report and an Electron minidump and confirm each becomes an issue. Send a `statsd` item and an unknown item type and confirm each appears in capability diagnostics with its count and no silent drop. Exhaust a replay-category budget and confirm `X-Sentry-Rate-Limits` names only that category while errors are still accepted. Run the whole journey with each SDK's default transport compression (including the Python SDK with `brotli` installed) and confirm that no envelope is refused for its encoding or size (SDK-011) and that each error's issue detail shows its full exception chain, tags and contexts (SDK-010).

*Status:* partial. Four-field id/email/username/ip_address keep/hash/drop policy, count-only preview, stale approval refusal, audited atomic stricter conversion and later intake now exist. The owner issue section shows known and unattributed users; exact-project read-only grants and packets receive counts only. Unmodified browser and Python programs reconcile with a reference collector with only DSN changed: three explicit identity types and two literal IPs count 5 known users; two auto-address visitors stay unattributed. Hash preserves the count without raw values in storage, views, packets or archives; drop shows unavailable with its reason. Native random-client counts agree with repair exposure. Migration 0066 preserves populated upgrades, private archive restore and project/installation-owner erasure; a successor chooses a fresh policy above the safe historical revision floor. Settings and issue sections pass 1440/390 overflow and serious Axe checks with no icon-only controls. Evidence: `src/domain/identities/`; `src/ui/workbench/IdentityPolicy.tsx`; `src/ui/workbench/AffectedUsers.tsx`; `migrations/core/0073_identity_policy.sql`; `tests/sentry-sdk.mjs` ([SDK-008] identityFlow); `tests/identity-flow.mjs`; `tests/execution/exposure.mjs`; `tests/old-archive.mjs`; `tests/owner-erasure.mjs`; `docs/SENTRY-IDENTITY.md`. Gap: Default ADOPTED: all four fields drop; keep/hash require an explicit owner choice. The clause's keep-as-sent default remains an open ruling. Project creation policy display, name/geo/segment/custom/default-PII fields, per-field session DID policy, user search/facets and saved-search previews, project member identity roles, end-user erasure by email, organization floor (TEAM-001), MIG-001 import/dual run, issue-stream/sort, alert/report/cohort shared figures remain absent. The Worker exposes no connecting socket address: auto remains unavailable, so the specified five-user acceptance using two auto visitors is unproven. No forwarded header or tunnel is trusted; SDK-021's existing open rule is unchanged. SDK-005 session DID stays keyed-hash-only.

*Status:* done. [SDK-013] `tests/sdk-runtimes.mjs electron` and `tests/runtimes/electron.mjs` prove Q1–Q7 for main and renderer in the same packaged @sentry/electron 8.3.0 app under Linux Xvfb. Default integrations and wizard telemetry are enabled, with the supported online transport and native minidumps explicitly disabled for both collectors. Ordinary sessions remain on; native minidumps and abnormal-session recovery remain outside this JavaScript qualification. Unsupported telemetry stays counted under SDK-007, with persistence owned by SDK-025. The public issue and diagnostics screens are read at 1440 and 390; Electron is never launched on macOS.

*Status:* done. G2 is a JavaScript-framework point, proven on Next.js by the [SDK-020] packed setup journey in `tests/setup-flow.mjs`; Django states that Python has no source maps to configure.

*Status:* done. `tests/sentry-sdk.mjs` ([SDK-023] `loaderFlow`) and `tests/loader-flow.mjs` replace a site's tag with `/sdk/<public-ingest-key>.min.js`, prove lazy buffering, first capture and uncaught-error delivery through API/UI, eager loading, both ready hooks, force loading, per-key settings on reload, identical refused-key answers and direct-SDK release/dist/grouping/outcome identity. `tests/loader-upgrade.mjs` proves the same existing key captures before and after migration 0061; `tests/old-archive.mjs` preserves populated released rows. Settings archive/restore and project erasure run through public doors. Retained dialog and occurrence views: `docs/retained-verification/sdk023/`, 1440 and 390, reflow and serious/critical Axe. No icon-only control on the touched screen. The browser SDK ships with Spool, with optional capture off by default; the unchanged intake applies SDK-006. The MIG-001 inventory/replacement-tag sentence is retained verbatim there under ct's 23 October carve. No real provider call, device or consent was used.

*Status:* partial. `tests/sentry-sdk.mjs` ([SDK-024] `checkInFlow`, `tests/checkin-flow.mjs`) runs one unmodified @sentry/node 11.6.0 program (`withMonitor` around a succeeding job, a throwing job and an unconnected monitor) against a reference collector and against Spool with only the DSN changed: the double sees `/start` then `/success`, and `/start` then `/fail`, at the connected capability URL with an empty body and no Sentry field; the unconnected monitor is counted `check_in_unrouted` and sends nothing; check-ins create no occurrence; the job's error is read through the API and UI with the check-ins sharing its trace. Disabled connections, missing egress, an oversized item, an invalid item, an enabled inbound filter, a disallowed Origin, unknown and revoked keys, a receiver answering 500 and one answering too late each forward nothing or one counted attempt while the envelope's other items are accepted. Receiving duties kept: SDK-006 (Origin/Referer and inbound filters before acceptance, truthful filtered accounting), SDK-011 (100 KiB item limit refused alone, a per-project minute bound) and SDK-007 (every check-in counted under one bounded reason in project outcomes and on the Capture receipts screen). Connections and links are not archived, so a restore is inert; project erasure removes both; migration 0062 upgrades a populated project with forwarding off. Screens at 1440 and 390:. Gap: The receiver in the proof is a recorded double of Uptime's documented heartbeat door at the egress edge: no real Uptime installation received a receipt, and DONE needs Uptime's own heartbeat route (run-uptime main read at `9f50e5050d206551ca4c7e2af8dbbe2cb5b405b5`, not run). Linking: the unmodified Node SDK (`@sentry/core` 11.6.0 `captureCheckIn`, `contexts.trace`) and Python SDK (`sentry-sdk` 2.72.0 `scope.py` `_apply_contexts_to_event`) stamp the check-in and the job's errors with one trace id, which Spool shows on the occurrence (Node proven through the UI and API; Python read from source only); sentry-go v0.50.0 (`interfaces.go` `checkInMarshalJSON`) and sentry-elixir 14.0.0 (`lib/sentry/check_in.ex`, caller-supplied `contexts`) send no trace on a check-in, so their errors have no link. Sentry's duration, monitor config, release, environment and check-in id have no receiving field in Uptime's heartbeat door and are not forwarded; receipts keep arrival order. Defaults ADOPTED: DONE needs the real Uptime door; only what the SDK data truthfully carries links an error to a check-in. No real provider call, device, live Uptime installation or consent was used.

*Status:* partial

**Acceptance evidence:** Ingest more than the current list limit across projects/releases, find an older off-page event with combined filters, open the For Review inbox, mark an issue reviewed and confirm it leaves the inbox for a teammate, save a view, open it as permitted/forbidden teammates and reconcile query counts and export. Search `user.email:<a customer's address>` and confirm exactly that user's issues and user-facet counts, repeat as a read-only collaborator and confirm the values are hidden, and filter and sort the stream by priority and by affected users. Search `tenant:acme browser.name:Chrome` and `error.type:KeyError` over events sent by unmodified Sentry SDKs, and confirm the matching issues and facet counts, including an issue whose `KeyError` is the inner cause of a wrapper exception.

*Status:* partial

**Acceptance evidence:** Open a multi-release issue and a team report over a known event/session set that includes events sent with no release (counted in totals, excluded and named in release-scoped figures); reconcile totals, affected counts and triage durations, compare time zones, build a custom widget and saved event query that match the same totals, and verify a read-only export omits inaccessible projects. Open an issue from an unmodified Python SDK chained exception and confirm the chain, context lines, local variables, tags, contexts, request and tag summary match the events sent, then copy the raw stack trace. Open that issue's All Events list, filter it by `tenant:acme`, step from the oldest to the latest event and confirm the detail follows each chosen event.

*Status:* partial

Before this capability ships, every new human/service action, denial, export and notification inherits AUDIT-001: safe permanent actor/subject aliases, time, action and truthful outcome; permissioned organization cursor history/export; append-preserving portability and erasure that removes attribution links without relabeling old facts.

Connected included-commit read-back for REL-001 belongs to SRC-002; caller-recorded SHAs never claim repository ancestry.

**Acceptance evidence:** Connect a private repository on each host, deploy a commit that changes the failing frame, follow its source link and suspect explanation, see one comment on the introducing PR/MR, revoke the grant and inspect immediate denial without stale privileged reads. Confirm a derived code mapping links a `webpack://` Next.js frame and an edited mapping links a Django `/app/` frame to the right file and line, and that an unmapped frame says it is unmapped.

SDK-009 full-commit-SHA association is inherited here: an automatically created release whose full SHA exists in a linked repository is associated with that commit without CI registration, enabling suspect commits and TEAM-004 resolution.

TEAM-004 provider citations are inherited here: GitHub pull request and GitLab merge request title and description citations, the merged pull request's merge commit as the resolving commit, the pull request recorded on resolution, and connected-repository full-SHA association each pass through TEAM-004's citation parser, repository link log and resolution before SRC-002 ships them; their real provider receipts are proved here.

*Status:* partial. Page-managed email and signed generic webhooks remain; native Slack issue alerts now share the durable queue and INTEGRATION_EGRESS, require a reviewed test, retain a posted message identifier separately from recipient receipt, stop on rotation/revocation, expose bounded API/HTTP/timeout/egress failures and exclude tokens from every read/archive. Safe acknowledgments restore inert; migration 0064 preserves populated upgrades, and project/owner erasure removes the new stores. Existing follow-up states account for failed Slack issue alerts; alternate notices use email or signed webhooks. Evidence: `src/domain/alerts/slack.server.ts`; `src/domain/alerts/slack-destinations.server.ts`; `tests/alerts-egress.mjs` ([ALERT-002] slackFlow); `tests/alerts-ui.mjs` ([ALERT-002] slackUI); `tests/slack-flow.mjs`; `tests/slack-ui.mjs`; `tests/old-archive.mjs`; `tests/owner-erasure.mjs`; `migrations/core/0071_slack_destinations.sql`; `docs/ALERT-WEBHOOKS.md`. Gap: Teams, Oncall and PagerDuty adapters, Discord channel webhooks, chat actions (ALERT-005/TEAM-001), broader recovery/update semantics, Slack as an alternate follow-up destination and real Slack qualification (NOT RUN). Default ADOPTED: Slack posts a sanitized summary and exact issue link only; no interactive action or Slack app endpoint, and the recorded edge double earns no real-Slack claim.

*Status:* partial

**Acceptance evidence:** Run representative volume through a project budget, reconcile usage and displayed USD forecast, trigger warning/cap outcomes and a spike-protection cap, confirm filtered events consume no quota, send Sentry SDK client reports and reconcile discarded counts by reason and category, exceed one DSN key's rate limit while a second key keeps ingesting, send an envelope with one oversized item and confirm it is counted as refused under SDK-011 without consuming quota, adjust sampling, set a monthly budget below a month's volume and confirm refusals start only at that budget as `over_budget` with nothing refused for retained count, and complete a buyer-controlled billing sandbox invoice with tax and cancellation handling.

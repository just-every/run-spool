# Move in from Sentry

Use this installation’s Business agent to stage, preview, apply, reconcile, replay or undo a Sentry move. Your Business policy governs the work. Importing a retained event does not trigger an alert. Importing people sends no invitation or email.

## Before you start

Ask for read access to the Sentry organization (`org:read`, `project:read`, `event:read`, `member:read` and `team:read`) and the slug. Then collect:

- the [organization capture](https://github.com/just-every/run-spool/blob/main/tools/sentry-move-in.md#detailed-organizational-capture), with **the latest event of every issue**. Spool recognizes a known error from that event. An issue without one still comes across, and its error is announced as new when it next arrives.
- each project's settings from [Retrieve a Project](https://docs.sentry.io/api/projects/retrieve-a-project/). They hold the scrubbing rules, which no list response carries.
- the notes on issues that have any (`numComments` above zero), from the issue's comments endpoint.
- source maps for every app version your customers still use. Without them a minified error in a new build cannot be matched to the one Sentry held.

Ask the people who triage what they rely on that nobody wrote down, such as which issues matter and what an archive date means to them.

## The order of a move

1. Preview, apply and reconcile every part. The same files again change nothing.
2. Prepare the privacy rules. **The owner saves them before any app sends here.** Data that arrives earlier is stored as it was sent.
3. Copy the notes with `spool.issues.comment`. Start each one with its Sentry author and date, and use the Sentry note ID in `idempotency_key` so a second run adds nothing. A later import keeps every note.
4. Register the releases in use and upload their source maps.
5. If an app sends minified code, the owner sets a [grouping rule](GROUPING-RULES.md) for that project first. Spool groups by the function names the app sends, before it applies a source map. Those names change with every build, so without a rule nearly every known error is announced as new after each release. `error.type:* -> {{ error.type }}, {{ error.value }}` groups by the error's kind and text instead. An error Sentry already held is still known when Spool finds it at the same place in the code; the others are then announced once more. Code that is not minified needs no rule.
6. The owner makes one ingest key per project. Change the DSN in the next release of each app.
7. While both products receive events, import a fresh capture with `--catchup` as often as you like. An event both received counts once. [What people decided here stays](#what-a-newer-import-changes).
8. Set up every cron monitor and uptime check in Uptime, as below. Do this before Sentry stops receiving.

To show the owner what will change before the apps switch, call [`spool.projects.dry_run`](AGENT-DOOR.md#dry-run-over-the-old-services-history). It replays the imported errors through this project's rules, sends nothing, and gives a page with every case. Connect the app key and switch on the alert rules first, or it reports that nobody would be told.

```sh
node scripts/sentry-privacy.mjs draft --organization "$ORG" --file project-settings.json > privacy.json
# The owner reads privacy.json, including every "review" line, then saves it:
node scripts/sentry-privacy.mjs save --endpoint "$SPOOL" --session-env SPOOL_OWNER_SESSION --file privacy.json
```

`project-settings.json` is a list of Retrieve a Project responses, or `{"organization": …, "projects": […]}` when the organization has rules of its own. The draft sends nothing. Saving leaves a project alone when it already has rules here.

## What a newer import changes

A catch-up compares each imported issue with what the earlier import brought. Four things count as a decision: its state, how it was resolved, what ends its archive, and its priority.

- **Nobody decided anything different here.** The issue takes the newer title, state, archive and priority from the file. Comments, an assignee, events your apps send and the nightly clean-up of old events do not hold it back, and all of them stay as they are.
- **People here decided something else.** The issue stays exactly as they left it, so its count and last date stay those of the earlier import too. The preview lists it under `kept` with the reason "Kept as edited here", `counts.kept` counts it, and a later reconcile gives it the status `kept_as_edited_here`. Nothing is lost: the file's version stays in the import's private source, and the issue here is the one your team chose.
- **A decision that was taken back is no longer a decision.** An issue acknowledged and then opened again takes the newer state from the file. To hold an issue against the next import, leave it in the state you want.

An issue resolved here stays as resolved here, even when the file says resolved too. An event that Spool has since removed is not brought back; the preview lists its record under `kept` when the file changed it, and reconcile reports it as `mismatched` because its row is missing.

When an app already sends here, new events of a known error open their own issue. That live issue starts with the imported state and then keeps its own: a later import does not change it.

`rejected` is only for records Spool cannot import, each with its reason. Undoing a catch-up puts each issue back as your team had it, comments included. If somebody worked on an updated issue after the catch-up, undo refuses instead of dropping that work.

## Scheduled jobs and uptime checks

Sentry tells people when a scheduled job fails or does not run, and when an address stops answering. **Spool does neither.** Those monitors do not come across, and a job that never starts sends Spool nothing to notice. [Uptime](https://run-uptime.com/docs) watches both. Move each one before the switch:

1. List them from Sentry: [Retrieve Monitors for an Organization](https://docs.sentry.io/api/crons/) gives each cron monitor's slug, schedule, time zone, margin and longest run. List the uptime checks in Sentry too.
2. In Uptime, add a **Scheduled job (heartbeat)** for each job with the same schedule and time zone, and the margin as its grace period. Add a website check for each uptime check. Choose whom each one tells.
3. Let the job report. The simplest way needs nothing from Spool: call Uptime's **Check-in URL** as the job's last successful step. To keep the job's Sentry SDK calls instead, [connect its slug in Spool](INTEGRATION-EGRESS.md#connect-cron-check-ins). Spool then passes each check-in on. That needs the integration egress service, takes up to 20 jobs a project, and cannot reach an Uptime that runs in the same Cloudflare account.
4. Run each job once and see it arrive in Uptime. Then skip a run of one and see that somebody is told.

A job that still sends check-ins here without a connection is counted under **Capture** receipts and listed in **Needs attention**. That shows a check-in arrived with nowhere to go. It never says that a run failed or was missed.

## What people will notice

An error Sentry already held opens one issue here in the state people left it. It keeps its priority, stays archived or resolved, and sends no new-issue alert. The issue shows Sentry's total beside what Spool received, and links to the imported history, where copied notes stay. An agent reads that issue's ID in `imported_issue`. An archive that ends on a date or after more events ends here too. "Until it escalates" uses the busiest hour Sentry reported, because Sentry does not export its forecast. A resolved error counts as a regression only from a later release than the one it was fixed in. An error Spool cannot match is announced as new.

Spool does not keep which user had an error. The people who call customers may rely on that. To keep an internal user number, the owner sets **User identity policy → User ID** to keep, in each project, before the apps move. Earlier errors stay without it, and only the owner sees the values: other members see how many people an error reached. See [user identity](SENTRY-IDENTITY.md).

An alert that counts failures counts too few, here as in Sentry: Sentry's JavaScript library drops an error equal to the one just before it, so ten equal failures in a row arrive as one. Where the count matters, turn that off with `integrations: defaults => defaults.filter(({ name }) => name !== 'Dedupe')` in `Sentry.init`.

## What only the owner can do

- Give read access to Sentry.
- Save the prepared privacy rules.
- Make the ingest keys, and release the apps with the new DSN.
- Tell people to sign in once. The Business import already added the eligible ones, without sending an invitation, but an issue can only be assigned to someone who has signed in. Who held it in Sentry stays visible on the issue.
- Choose whom Uptime tells about scheduled jobs and checks.
- Approve the alert rules with **Create these rules**, under **Settings → Data → Business imports**. A rule that was on in Sentry and whose team or member can already receive mail here is on as soon as it is created and can send at once; the others wait, switched off, until the owner chooses where they go. A team here is everyone who can work in the project, the owner included. To mail fewer people, choose a project member as the destination.
- Test a destination and review its passing test under **Alerts → Rules** before an agent asks to switch on a rule that uses it. Spool's own rule that emails the owner about new errors, and about fixed errors that come back, is on from the start.

## When Sentry can be switched off

Apps already installed keep sending to the old address, and Spool cannot receive that traffic. Keep Sentry open until its projects have received nothing for as long as you support old versions, and until Uptime watches [every scheduled job and check](#scheduled-jobs-and-uptime-checks). Then take a last capture, import it with `--catchup`, reconcile it and close the account.

Cron monitors, uptime checks, session replays, performance data, attachments, the issue activity log, ownership rules and saved searches do not come across. Keep a copy of anything you need from them.

## If you go back to Sentry

Spool cannot send anything to Sentry. Errors captured here after the switch stay here, and so do the states, assignees and notes that people set here. Going back changes where the apps report from then on.

1. Before you change an app, compare the open issues here with Sentry. An error that began after the switch exists only here. Finish it first, or carry it over by hand. `spool.issues.export` lists a project's issues.
2. Check that Sentry still removes what your privacy rules remove here, and send one test error with the old DSN. Wait until Sentry's mail about it has arrived.
3. Put the old DSN back and release, one app at a time. Remove the source map upload to Spool, and keep the one to Sentry.
4. Leave Spool, its alert rules and its ingest keys on while installed versions still use the new DSN. A key you revoke or a server you stop loses their errors without a trace.
5. Set states again in Sentry for errors people resolved, ignored or assigned here.
6. Erase the Spool projects last, when nothing has arrived for as long as you support old versions.

You can switch to Spool again later. Capture Sentry again and import it with `--catchup` before the apps move.

## Get the source

In Sentry, open **Explore → Errors → Export CSV**. Select individual events and include `id`, `issue`, `project`, `timestamp` and `title`. You can include `environment`, `release` and `level`. Save the original CSV. Use your Sentry organization slug when you open the preview. See [Sentry Errors, Export CSV](https://docs.sentry.io/product/errors/#export-csv).

The CSV has the selected event rows. Spool groups them by the Sentry short ID and keeps the event IDs, timestamps and messages. Counts and dates cover those rows. Imported CSV issues start open because that export omits triage status. Release labels remain in source custody when a native release definition is unavailable. Sentry exports people and team relationships through separate organization API endpoints. The [Sentry API capture guide](https://github.com/just-every/run-spool/blob/main/tools/sentry-move-in.md) covers a detailed move with the roster, releases and issue history. Use the API capture for a project whose history you want to reconcile with the Sentry API.

## Run from the Spool checkout

On the paired Business computer, call `rer business call app.access --seed spool --installation-id "$INSTALLATION" --scopes '["spool:import"]' --json`. Read the returned access token into the private environment variable `SPOOL_IMPORT_TOKEN`. Send it only to the origin returned for your installation. Keep access tokens and exports in the company’s private workspace.

For a CSV move, set `SPOOL` to that origin and `ORG` to the source slug. Set `FILE` to the downloaded CSV. Use mode 0600 for the preview file if you save it.

```sh
umask 077
node scripts/sentry-import.mjs dry-run --endpoint "$SPOOL" --agent-token-env SPOOL_IMPORT_TOKEN \
  --format csv --organization "$ORG" --file "$FILE" > preview.json
```

Read the preview’s `rejected` rows and omissions. In a newer import, rows under `kept` [stay as your team edited them](#what-a-newer-import-changes). Take `PLAN` and `FINGERPRINT` from that preview. Apply and reconcile with the same source and identity. Repeating apply resumes or returns the same job.

```sh
node scripts/sentry-import.mjs apply --endpoint "$SPOOL" --agent-token-env SPOOL_IMPORT_TOKEN \
  --format csv --organization "$ORG" --plan "$PLAN" --fingerprint "$FINGERPRINT"
node scripts/sentry-import.mjs reconcile --endpoint "$SPOOL" --agent-token-env SPOOL_IMPORT_TOKEN \
  --format csv --organization "$ORG" --plan "$PLAN"
```

A preview you do not apply holds its place: cancel it with `undo` before the next preview. Undo works newest first, including a repeat that changed nothing.

To undo, call the same script with `undo`, the same origin, source format, organization and plan, and a current agent token. Undo checks native data before removing imported rows. Changes to live data or membership can prevent reversal. For the organization API capture, use the same commands with `--format json`. A completed roster appears in **Settings → Members**. Active directory members use normal Spool sign-in on their next visit. Pending, expired, inactive, suspended and identity-restricted people are visible under **Imported roster and ownership**. The company’s existing owner stays in place.

### When the policy asks first

A preview is everyday work. Applying it stores private source records, which Business calls **Sensitive information**; undoing an applied import is **Deleting information**.

When the policy says **Ask first** for applying, `apply` stops with `approval_required` and prints the address of one request, which also stands on the owner's **Agents** page. The message also names the Business tool and the exact arguments that put the question on the owner's Today; call it once, with those arguments unchanged. It names the number of errors and occurrences, for a newer file also how many errors are new, updated or kept as edited here, the projects, everyone who can read them afterwards, the people who gain sign-in, and the alert rules that arrive switched off. After the yes, repeat the same `apply`: that one answer covers every step of this import, until the request's time runs out. A daily limit in the policy counts the import once, with the yes. The yes itself brings nothing in: until the agent has run the import, the request says what is still to come and until when. Another file, a change in who can read the errors, or a changed policy is asked again. A declined import stays declined; give its preview up with `undo`.

Every part of an export is an import of its own, so an export in three parts asks three times. Cut larger parts to ask less often: `--part-bytes 2097152` keeps up to 2 MiB and 1,000 records in one part. Previewing a larger part takes more Worker CPU time, so keep the default size where that time is short.

An undo under **Ask first** has no request of its own: the owner undoes it in **Settings → Data & archive → Business imports**, or allows it for the agent in Business. The same holds for a preview when the policy asks first about **Everyday work**. Giving up a preview that was never applied deletes nothing and needs no answer.

## Delegated history under a lasting Business policy

For a qualified installation, configure the read-only Sentry credential in
`SPOOL_SENTRY_READ_TOKEN`. Set the private `SPOOL_SENTRY_READ_SOURCE` binding
to a JSON object with the Business ID (`business`), installation ID
(`installation`), Sentry organization slug (`organization`), organization
ID string (`organizationId`) and Sentry region (`region`, `us` or `de`).

Preserve each uploaded part through the separate signed archive action before
planning. Keep the original Business grant, source namespace, plan ID and
reviewed fingerprint for Apply, reconcile and Undo. Spool re-reads the
incumbent source and checks the installation archive on Apply, Undo and resume.
Changing the source, editing native records, withdrawing the grant or losing
the independent copy holds recovery.

Eligible people enter the native directory. This way, unlike **Create these
rules**, every representable alert definition is created disabled, with its
delivery actions preserved in the proposal. The owner switches each one on.
Unsupported conditions and held memberships remain available for review.

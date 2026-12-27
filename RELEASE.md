# Spool 0.7.90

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

### Known limits

- `rer signin --mail` remains unavailable. With the mail option, the installation answers the request with 404 and sends nothing. To sign in without receiving mail, run `rer signin` from the deploying checkout.
- Alert bursts are paced: six emails a minute per installation. Webhook alert delivery is not batched yet; once the run's allowance is used, one webhook attempt runs per minute. Cold split proposals can still exceed a single Workers Free invocation’s CPU budget.
- Native error intake, Sentry transactions, feedback and located logs can still return HTTP 403 on a project’s first identity-key collision when scrubbing rules are active.
- Transaction measurements retain bounded observations. Spool does not store spans, transaction tags or request data.
- Imported rules that target issue owners stay disabled because they require native ownership rules. Rules that use Sentry’s unsupported `EventAttributeCondition` also stay disabled. The import names each skipped rule and its reason. Issue-owner notification selection uses its explicit fallback until verified issue ownership is available. Live provider delivery needs separate qualification. Deliberately mail-off hosted installations send no sign-in links, invitations or email alerts.
- Passkey enrollment and sign-in are available to the local owner on `localhost`. Keep the private terminal sign-in link as a recovery option.
- Local development sends no email. Email verification for ownership transfer remains unavailable there; only an owner session opened through the local access link uses local confirmation.
- Browser restore is limited to 16 MiB. Use the CLI for larger current JSONL archives. Legacy JSON uploads over 16 MiB are refused and can end in a connection reset after the restore engine has begun reading.
- With a bounded sign-in budget, traffic from many addresses can use up one kind's 300 attempts for the rest of a 15-minute window; sign-in then answers "too many attempts" until the window ends.
- Manual setup without project answers leaves project creation and agent settings available to the owner. The agent CLI runs from a Spool checkout; it is not an npm-published package. Local agent calls also require the private dev gate described in the panel.
- Erasing the owner is held while other stored agent text contains a different address that ends with the owner's address. The erasure match is case-sensitive.
- Before the first project is created, opening a missing project URL as the owner redirects to setup instead of showing a not-found page.
- Retained hosted archives still require separate Managed-to-native release qualification. If an archive is refused with `schema_mismatch`, restore into the release you exported from. Retrying a cut-off hosted restore can be refused until its five-minute lease expires; wait before retrying.
- Bugsnag and Rollbar imports remain bounded to 2 MiB and 500 records. One Sentry organization upload accepts up to 1,000 parsed records within 2 MiB; the exporter cuts a larger export into parts, imported one after another as catch-ups. The full text of a shortened title stays in the import's private source record and is not shown in Spool. Real-account migration and live provider delivery remain unqualified.
- End-user erasure matches supported retained identities and attributable captured copies. Unknown aliases, partial identifiers, grouping-sensitive text, exception/stack/context copies, anonymous aggregates and external copies remain outside its matcher. Consented feedback contact, screenshots and replies are not matched by that contact; the owner must withdraw the report in the feedback inbox. Deleting matching events also deletes feedback attached to those exact occurrences.

Product screenshot: .github/assets/release/spool-issue-page-1600.png

Release notes by Run Edit Run fleet, 2026-12-27 (UTC).

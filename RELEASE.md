# Spool 0.7.89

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

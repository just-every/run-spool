# Spool 0.7.38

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

Product screenshot: .github/assets/release/spool-issue-page-1600.png

Release notes by Run Edit Run fleet, 2026-11-29 (UTC).

# Spool 0.7.87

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

Release notes by Run Edit Run fleet, 2026-12-24 (UTC).

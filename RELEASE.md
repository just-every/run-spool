# Spool 0.7.80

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

Release notes by Run Edit Run fleet, 2026-12-22 (UTC).

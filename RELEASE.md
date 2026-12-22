# Spool 0.7.79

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

# Spool 0.7.82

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

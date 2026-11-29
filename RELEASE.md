# Spool 0.7.39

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

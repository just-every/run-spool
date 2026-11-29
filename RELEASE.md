# Spool 0.7.41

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

# Spool 0.7.40

Spool 0.7.40 lets a Sentry organization's catch-up finish after releases age out of Sentry. In 0.7.39 a catch-up numbered each project's releases by their place in the new release listing, so once Sentry stopped listing an older release, a later part's apply was refused (409) after its dry run passed; and the exporter refused events whose Sentry scrub notes named a password or token field.

### What changed

- **Release order held across catch-ups.** A release already in Spool keeps its place in its project's order, even when the new capture no longer lists it. A release new to Spool goes after the highest one the project holds, including releases registered in Spool itself. An event or issue naming a release an earlier part imported resolves to it by name in its own project.
- **Retained events counted.** A catch-up keeps an issue's earlier imported events. The issue's event count and latest release now cover them, so a private archive taken after a catch-up restores.
- **Sentry scrub notes.** The exporter reads Sentry's scrub notes (`_meta`) for credential values like any other field and leaves the notes out of the export. A credential value found there is still removed wherever else it appears, and one copied into a field name still refuses the export.
- **Mapping v4.** Each imported record names the mapping version that read it, so the first catch-up on this release plans every record once more: rows edited in Spool are kept and listed as native-edit conflicts, and a repeated part changes nothing.

### Test results

A synthetic organization ran locally: 8 projects, a baseline import, then a recapture whose release listing drops two releases (one held by three projects) and adds a backdated one across four projects, imported in 4 catch-up parts.

| | 0.7.39 | 0.7.40 |
|---|---|---|
| Export with Sentry scrub notes | Refused | Exported; the synthetic credential and its copy removed |
| Catch-up parts | First apply refused (409) | 4 of 4 applied, 0 refused |
| Read-back | — | 160 issues, each with its latest event; 124 with a stack |
| Issue holding an older imported event | — | Count 2, latest release covers both events |

Every release kept its sequence, and the new one followed each project's highest. Repeating the last part planned no change. Undoing the catch-ups, newest first, restored the baseline's releases and issues; undoing the baseline removed every imported project.

### Updating

If you are updating from 0.7.39, back up first. Download a private archive in Settings, or stop local dev and run `rer export --output exports/spool.jsonl`. On main, run `git pull --ff-only` and `rer dev --host localhost`. From a tagged checkout, run `git fetch --tags`, check out `v0.7.40`, then run `rer dev --host localhost`. For a hosted installation, follow the update steps in docs/HOSTED.md from the original deploying checkout. Keep the existing D1 database, private settings, project keys and deployment receipt. Import private archives into an empty destination. This release adds no D1 or Durable Object migrations. Spool pins rer to 0.2.135. The Spool SDK has its own release process. To complete a Sentry organization imported before this release, capture it again, export it with `scripts/sentry-export.mjs` and import its parts as a catch-up (docs/SENTRY-SWITCHING.md).

### Rollback

Redeploy 0.7.39. This release changes no D1 tables, Durable Object classes or bindings, so no migration is needed to roll back. Records 0.7.40 imported stay as they are; to remove them, undo their plans, newest first, before rolling back. Never roll back below 0.7.35.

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

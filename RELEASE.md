# Spool 0.7.60

Spool now accepts Business agent policy under the second agent class set, `rer-agent-classes/2`, and lets the installation owner delegate a lasting Sentry history import to an agent.

- Under the new policy Spool admits an agent action only for the exact effect it planned. The action is bound to the active native owner who sponsored it, the policy revision in force, and the deployment version serving it. Pause, Stop, revocation, or a changed owner or deployment refuses the action before it writes. When the owner's approval is needed, it applies only to the plan the owner was shown; if the evidence has changed, Spool refuses it. An agent can read the state of its own pending approval.
- The installation records the deployment it is serving, and the Business records that deployment's qualification for each scope. Until both exist, Spool holds a /2 grant instead of guessing: agent tools refuse with `receiver_unqualified`, and the import door answers `deployment_authority_unavailable`. A qualification can be withdrawn but not edited. Erasing the owner withdraws the owner's qualifications and clears their statements.
- Grants issued under the earlier class set keep working while the signed predecessor policy they name is still current. Reissue any bearer that carries no class-set version; Spool does not accept it once the new policy is adopted.
- Delegated Sentry history imports plan, apply, reconcile and undo through the signed Business door. Eligible people enter the native directory. Representable alert definitions are created disabled, with their delivery actions kept in the proposal. Unsupported conditions and held memberships remain available for review. On Apply, Undo and resume, Spool re-reads the incumbent Sentry source and checks its own archive of the uploaded parts. A changed source, edited native records, a withdrawn grant or a lost archive copy holds recovery rather than guessing. See [Sentry move-in](docs/SENTRY-MOVE-IN.md#delegated-history-under-a-lasting-business-policy).
- Removing a project through an agent needs a native owner decision on the exact erasure plan; a changed plan is refused.
- Local development carries a Miniflare receive-loop patch. Production Workers are unaffected.

### Updating

Save a private native archive before updating. Use rer 0.2.199 with the existing Worker, bindings and D1. Retain the private deployment state, signer and original branding companion, and record the serving Worker version and the immediate pre-upgrade D1 Time Travel bookmark. Preserve the installation's import setting.

The deployer applies the additive migrations in order: `0130_agent_door_effect_head.sql`, then `0131_agent_door_receiver_qualification.sql`. From 0.7.59 or 0.7.58, those two are all. From 0.7.57, apply `0129_installer_triage_grants.sql` first.

To let an agent read Sentry history, set the private deployment inputs `SPOOL_SENTRY_READ_TOKEN` (a read-only Sentry credential) and `SPOOL_SENTRY_READ_SOURCE` (a JSON object with `business`, `installation`, `organization`, `organizationId` and `region`, `us` or `de`). Without them, delegated history is unavailable and existing imports are unchanged.

### Rollback

Pause agents, let in-flight actions finish, and save the policy revision and audit export. Have the Business apply its signed Stop and withdraw this installation's receiver qualification. Finish any Sentry import left `undoing` or `rolling_back`, or record it for the owner's Undo under 0.7.59, so no custody record stays open. Redeploy the retained signed 0.7.59 Worker to the same D1 and bindings with the forward migration ledger intact. Keep the audit history, manager state and signer for forward recovery. The new tables remain in D1; 0.7.59 does not read them. Use 0.7.60 for archives and erasure on the upgraded schema.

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

Release notes by Run Edit Run fleet, 2026-12-08 (UTC).

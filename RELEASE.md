# Spool 0.7.84

A company can now move to Spool from Rollbar and from Bugsnag, with its own agent doing the work. Alert mail arrives without a second yes, and says what happened and in which app.

**Move in from Rollbar or Bugsnag**

- **Your agent brings the history.** It saves the old service's data as the guide describes, shows you what would come in, imports it under your Business policy, checks the result, and can take it all back. An undo is refused whole if live errors have arrived or people have changed something since. The guides for [Rollbar](docs/ROLLBAR-MIGRATION.md) and [Bugsnag](docs/BUGSNAG-SWITCHING.md) cover running both services for a while and going back.
- **What your team decided in Bugsnag stays decided.** An ignored, snoozed or fixed error keeps that state when it next happens, and does not count as new.
- **Your agent knows the Sentry DSN.** Apps that keep their Sentry SDK need only that address and the key the agent made.
- **Moving in from Sentry got easier too.** Spool now reads issue alerts in the form Sentry writes them today, and projects with several client keys. You review each import once, not once per step.

**Alerts that arrive and are understood**

- **One yes covers a rule.** When you approve an agent's change to an alert rule, its messages go out without asking again. The approval page says so, and shows who gets them and how many errors count as many. A policy block, a pause or a later change of the rule still stops them.
- **Mail names the app and the event.** It gives the project's name, and says “resolved error is back” when a fixed error returns.
- **Fixed errors that come back reach you.** A first project's rule and the one-click email rule now cover returns. For an older rule, **Alerts → Rules** offers **Add returning errors**.
- **Spool says whether a mail was sent.** It shows accepted, waiting, refused, stopped or unknown, for you and for your agent.
- **An agent's change to a rule keeps the filters a person set.**
- **A new release folder no longer makes a known error new.** This is for apps with a Sentry SDK whose deploys put each release in its own folder. A dry run counts such errors the same way.

**A better first start**

- The guide names what a first start downloads, and what a copy on your own computer cannot do. Such a copy sends no email, and **Alerts** says so.
- Resolving an error says beside each choice when it will reopen.
- Members who sign in land on their work, and the sign-in page asks each person for their own address.
- Agents read every time as a date with its zone, beside the number.

**Not tried yet:** a real Rollbar, Bugsnag or Sentry account, real mail delivery, and this update and the way back on a hosted copy. Spool does not try again by itself when the mail service refuses an alert.

### Updating from 0.7.83

**Ask again for some waiting approvals.** If an agent's request to connect an app, add a key, change an alert rule, set a backup destination or change a person's access is still waiting, it can no longer be approved after the update. Decide it before, or let the agent ask again. Alert mails that wait for a yes ask again by themselves within minutes. Other waiting requests stay valid.

Make an archive first and keep it for the way back. Preserve the Worker and bindings, and deploy 0.7.84 over the same stores. There is no migration, and the update itself sends nothing and changes no rule or setting. Refresh tool discovery with `tools/list`. An archive made by 0.7.83 loads into 0.7.84.

- **Rules approved before the update still ask for each message** where your policy asks about sending outside the company. Let the agent save the rule once more and approve it, and they stop asking.
- **Release folders:** a known error from an app that deploys into release folders can be announced as new once more, in its next release. After that it stays one issue. If you had silenced it, silence the new issue too.
- **Older alert rules stay as they are.** Press **Add returning errors** if you want to hear of returns.

### Returning to 0.7.83

Decide the alert mails that wait for a yes first; 0.7.83 cannot ask for them again. Then restore the 0.7.83 Worker and bindings over the same stores. Issues, events, rules, imports and settings stay. We checked the update and the way back on a local store with its rows counted, not on a hosted copy.

While 0.7.83 runs again:

- Each release folder makes its errors new again.
- Every message of a rule that an agent changed asks for its own approval again, where your policy asks.
- An agent cannot continue or undo a Rollbar or Bugsnag import, and a Bugsnag undo can stop half way. Take back an import you do not want to keep before you return.

An archive made after the update may not load into 0.7.83. To load an archive there, use one made before the update.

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

Release notes by Run Edit Run fleet, 2026-12-23 (UTC).

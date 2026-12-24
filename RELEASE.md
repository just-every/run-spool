# Spool 0.7.86

Spool now tells you when it had to refuse errors, moves a company in from Sentry or Bugsnag with one yes for each reviewed file, and brings a new company's first question to its owner at once.

**You hear what Spool could not keep**

- **Refused errors.** When a project sends faster than its limit or is full, the installation's owner gets one mail a day for that project. It gives the number so far, what caused it and what to do. Nobody else gets it.
- **A project that fills up.** At 8,000 of its 10,000 errors, the owner is told once.
- **Clearer alert mail.** The subject starts with what happened, in which project and which error, so a phone shows it.
- **Needs attention lists only open matters,** newest first. An alert that arrived no longer fills it.

**Moving in from Sentry, Bugsnag or Rollbar**

- **One yes for one reviewed file.** If your policy asks first, your agent asks once per file. The request shows how many errors come, for which projects, who can read them and who gains sign-in. Every step of that import runs under your yes. Another file, or other readers, is asked again.
- **You see how far it is:** still to come, running, complete, or why it stopped.
- **A newer file updates what nobody decided about.** Issues your team resolved, archived or gave a priority here stay as they are, and the preview lists them.
- **Short issue numbers.** New numbers start with the project's name. Numbers already given keep working.
- **Source maps up to 4 MiB,** where Spool stopped at 1 MiB. A larger one is refused with its size and the limit. On Cloudflare's free plan, reading a large map can exceed the time allowed for one request.
- **You can turn imports off and on** under **Agents**. An undo stays possible.

**Your agents**

- **Your first yes needs no mail.** Open Spool from your Business in Run Edit Run and decide there. A call that waits for you now gives the agent the question to bring to your Business.
- **Let your own agent in with a key.** Under **Agents → Let your own agent in** you make a key without a Business account. **Look only** reads. **Look and work** acts under your policy and asks where the policy asks. **Stop** ends a key at once. Projects, access, keys, retention and privacy stay with you. [How it works](docs/WITH-YOUR-AGENT.md).

**Sign-in and the minute run**

- **Sign-in no longer shows which addresses are known.** It answers the same way even if the mail is refused. A new address of your own counts only after you open the link sent to it.
- **Alerts, notices and the daily clean-up stay within the 50 database calls** of Cloudflare's free plan. What does not fit waits for the next minute.

**Not tried yet:** a real Business, real mail, a real Sentry or Bugsnag account, and this update and the way back on a hosted copy.

### Updating from 0.7.85

**Make a backup first and keep it.** After a return to 0.7.85 it is the only kind of backup that version can load.

Preserve the Worker and bindings, and deploy 0.7.86 over the same stores. Five migrations, 0138 to 0142, run by themselves. On a local copy of a 0.7.85 store no row was lost. Refresh tool discovery with `tools/list`.

- **Waiting agent requests must be asked again.** Decide them before the update, or let the agent ask afterwards. From now on **Pause** also ends requests that wait.
- **Issues, rules, settings and numbers stay.** Alert rules you approved keep sending without a new yes, also during a pause.
- **The owner may get new mail:** once a day for a project that refuses errors, and once for a project that is nearly full.
- **Imports are open** if this installation is linked to a Business. Turn them off under **Agents** if you do not want that.
- **An agent call with an argument the tool does not know is refused** and names it.

### Returning to 0.7.85

Restore the 0.7.85 Worker and bindings over the same stores. We checked the update, the way back and the update again on a local store and counted its rows: none was lost, and approved rules kept sending.

While 0.7.85 runs again:

- **Backups:** 0.7.85 cannot load a backup made by 0.7.86, nor a new one it makes of this store. Keep the backup from before the update. 0.7.86 loads all of them.
- **Agents stop within 15 minutes** until you save the agent policy again in your Business. Own agent keys are refused; they work again after you update.
- **A mail about refused errors that still waits** goes out with the subject of a digest.
- **Source maps over 1 MiB** show the place of an error without its source text, and the largest show no place at all.
- **A newer import** again leaves alone every issue somebody touched.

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

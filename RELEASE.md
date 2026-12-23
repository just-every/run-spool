# Spool 0.7.85

An error at night now reaches somebody. Spool sends refused alert mails again, can page the person on call through Oncall, and no longer calls a known error new because its code moved down a line.

**Alerts that arrive**

- **Refused mail is sent again.** When Resend cannot take an alert mail, Spool repeats it over about eight hours. Nobody gets it twice, and a mail that leaves late says so. If it still fails, the installation's owner hears of it once, by mail and through another channel of the project if there is one. **Projects** shows alerts that reached nobody, and your agent reads the same list.
- **A serious error can wake the person on call.** Connect [Oncall](https://github.com/just-every/run-oncall) under **Alerts → Rules**. The proposed rule pages once an error has hit three people. One open error is one page, and resolving it in Spool closes the page. While Oncall is down, Spool keeps offering the page and tells the owner. [How to set it up](docs/ALERT-DELIVERY.md#page-the-person-on-call).
- **Your yes covers a rule.** Once you approve an alert rule your agent made, its mails, messages and pages go out by themselves. You are asked again if the rule would reach someone else or say more.
- **A pause no longer silences an approved rule.** Its mails and pages go on while agents are paused. To end them, turn the rule off or withdraw the agent's access. **Agents** says this beside Pause, and **Alerts** says it beside the rule.
- **Agents can create alert rules** and connect Oncall, under your policy.

**One fault, one issue**

- **Moved code stays the same issue.** For apps with a Sentry SDK, the line number no longer counts. If the SDK sends the text of the failing line, two different faults in one function stay two issues. Without that text they become one, and a new fault there gives no alert of its own.
- **More that changes with a release is left out:** folders such as `builds/3f9c2ab`, and ids and numbers in the message of an error without a stack.
- **Your agent can propose grouping rules.** It shows what would come together and what would split, and saves them after your yes. A dry run proposes rules for problems the old service kept together.
- **Errors in one export.** An agent can read a project's errors page by page, in the form a Sentry SDK sends.

In our test with 38 invented faults over four releases, 0.7.84 made 132 issues and this version makes 48. The four faults left split are all browser code: names a minifier changes in each build, and functions without a name or source text. Those can still be announced as new after a deployment.

**Which mail providers repeat safely**

Only Resend recognizes a repeated mail. With SendGrid, Cloudflare Email Sending or the Run Edit Run relay, Spool repeats only a mail refused for sending too fast. Any other failure ends in **Needs attention**, and the owner is told.

**Not tried yet:** a real Oncall installation, a real refusal by Resend, and this update and the way back on a hosted copy.

### Updating from 0.7.84

**Ask again for two kinds of waiting approvals.** An agent's request to change an alert rule, or a person's access, can no longer be approved after the update if it is still waiting. Decide it before, or let the agent ask again.

Make an archive first and keep it for the way back. Preserve the Worker and bindings, and deploy 0.7.85 over the same stores. There is no migration. The update itself sends nothing and changes no rule or setting. Refresh tool discovery with `tools/list`.

- **Existing issues keep their number, owner, notes and state.** The next error from the same code joins its old issue, also from a new line. An issue's title now follows its newest message.
- **Rules approved on 0.7.84 keep sending**, and now also during a pause. Check **Agents** if you counted on Pause to stop them. A rule an agent saved earlier without that approval asks once, on **Agents**.

### Returning to 0.7.84

Restore the 0.7.84 Worker and bindings over the same stores. Issues, events, rules and settings stay. We checked the update, the way back and the update again on a local store with its rows counted.

While 0.7.84 runs again:

- Errors split by line number again. Issues made that way stay separate after you update again.
- A pause stops approved rules again, and a rule approved on 0.7.85 asks for each message where your policy asks.
- Pages stop: 0.7.84 does not know Oncall. Before you return, turn paging rules off, remove the Oncall connection and close open pages in Oncall. A connection you leave appears as a Slack channel that cannot send.

An archive with an alert rule that fires on the first error in a window does not load into an older version. To load an archive there, use one made before the update.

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

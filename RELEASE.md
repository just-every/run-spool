# Spool 0.7.88

An invitation email that has left is not sent a second time because Spool could not save the member. And Spool now says what it knows when a mail service, Slack, a webhook or Oncall gave no answer.

**Invitations**

- **One invitation, one email.** If saving the member fails after the email left, invite the same address again with the role and projects you want. Spool saves the member and sends no second email while the first link works. If that link has expired, was withdrawn, or came from somebody who may no longer invite, a new email goes out.
- **A refused email says so.** The member is saved, and the owner gets the link to send. It works once. This also holds for people brought in from Sentry.
- **No answer is not called sent.** If your mail service did not confirm the email, Spool says it may have arrived, and what to do if it did not.

**Tests of a destination**

- **A test without an answer reads "uncertain", not "failing".** Spool says that it may have arrived and where to look before you test again. This holds for email, Slack, webhooks and Oncall. Only a passing test can turn on a rule, as before.
- **A refused test says that nothing was sent.**
- **"Try again" no longer hides the reason.** If a test or an invitation may have gone out but could not be saved, the screen says that instead of "Spool is unavailable. Try again."

**Agents**

- `spool.alerts.test` can answer with the state `uncertain`. The test may have arrived: ask the people it goes to before you send another. The tools and their arguments are the same.

**What stays as it was**

- The sign-in page and the pages that confirm an address or an ownership transfer answer the same whether your mail service confirmed the email or gave no answer. If the email arrives, its link works.
- A webhook that answers with an error, such as HTTP 504, still reads "failing". The message shows the answer; the receiver may have taken the test.

**Not tried yet:** real mail, a real Slack or Oncall account, and this version on a hosted copy.

### Updating from 0.7.87

Make a backup and keep it, as before every update. Preserve the Worker and bindings, and deploy 0.7.88 over the same stores. There is no migration, no new setting and no change to your data. On a local copy of a 0.7.87 store no row was lost, and backups load in both directions.

- **Your agent policy, approved rules and waiting requests stay valid.** You do not have to save or ask again.
- **An invitation that 0.7.87 mailed but could not save** is recovered the same way: invite the address again.

### Returning to 0.7.87

Restore the 0.7.87 Worker and bindings over the same stores. We checked the update, the way back and the update again on a local store: no row was lost, approved rules kept sending, and the agent policy was accepted at each step. A test that reads "uncertain" keeps that word and can be sent again.

After the return, inviting an address again whose member could not be saved mails a second time.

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

Release notes by Run Edit Run fleet, 2026-12-26 (UTC).

# Alert tests, delivery and schedules

Open **Alerts → Rules** to test any configured email or signed-webhook destination. Slack connections and their reviewed tests are managed in **Settings**. Review its passing result, then enable the rule. Test messages say TEST and change no issue, alert, assignment or usage counter. Local development suppresses email and explicitly labels its passing local test. Passing means the observed provider/receiver response; it does not establish mailbox receipt or receiver signature verification. When no answer came back, the result says uncertain: the test may have arrived, so look at the destination before you test again. Only a passing result can enable a rule. Updating an address disables its rules and retires old queued work; test and review the new address before re-enabling. Enabled rules from an earlier installation keep running until their recipient changes. A disabled rule explains when its destination still needs a passing test and your review.

**Delivery log** keeps transport acceptance separate from recipient state. Email says accepted by provider and, until a signed recipient event arrives, no recipient delivery event yet. The timeline preserves processed, delivered, deferred, bounce, dropped and spamreport; the visible states include delivered, deferred, bounced, dropped and complained. A signed fixture is labelled fixture. A webhook records its observed HTTP status and that the signature header was sent. It never claims that the receiver verified that signature. Slack/Teams message identifiers and PagerDuty/Oncall incident lifecycle inherit ALERT-003 through ALERT-002 before those adapters ship.

## Page the person on call

An error at night can wake someone. Spool offers the page to [Oncall](https://github.com/just-every/run-oncall), and Oncall decides whom it reaches.

1. In Oncall, open **Integrations** and add an Events API source for the service that should page. Copy its address and private key.
2. In Spool, open **Alerts → Rules → Manage destinations and rules** and fill in **Connect Oncall**: a name, the event address (`https://your-oncall/api/ingress/SOURCE`), the service ID, the environment and the private key.
3. Choose **Test**. Oncall receives an event whose title starts with TEST, at the lowest severity, and it closes again at once. Choose **Review passing test**.
4. Under **Create rule**, choose the Oncall destination. Spool fills in a first proposal: new, returned and reactivated errors, once they have hit 3 different people within 24 hours. To leave staging out, open **Filters** and enter the environment your app reports. Change the rest as you like, choose **Preview rule**, then **Create rule**.

Your agent can do the same: see [the agent door](AGENT-DOOR.md#page-the-person-on-call).

What to expect:

- The page names the error, the project and how many people it has hit, and links to the issue. It is sent as critical. The link needs an installation with an HTTPS address.
- One open error is one page, however often it happens and however many rules match. Once it was resolved or ignored, a return is a new page.
- Resolving or ignoring the error in Spool closes its alert in Oncall, normally within a minute or two. Closing the alert in Oncall leaves the error open in Spool, and that error does not page again until it was closed in Spool and has returned.
- If Oncall does not take a page, Spool offers it again after 1, 1, 2 and 5 minutes, then every 10 minutes for a day and every hour for the rest of a week. It stops when the error is closed. The installation's owner gets one mail for that error: about a minute after an unanswered page, or at once when Oncall refuses it. A failed mail about the same alert then brings no second notice. If the page waits for a person's approval instead, the mail says so.
- Quiet hours, snoozes and maintenance hold pages like every other alert. Leave quiet hours off if errors must wake someone.
- A people condition needs events that name their user; events from Spool's own SDK count browsers instead. The preview refuses the rule if no event has either. An error that had already hit that many people when the rule was saved pages only after it returns.
- Project metrics cannot page, and Oncall cannot be the alternate destination under **Needs attention**.

To replace the key, choose **Edit** and enter the new one, then test again. Rules stay on. Changing the address, service or environment turns the rules off until the new connection is tested. Before removing a destination, close its open alerts: Spool can no longer close them afterwards.

## Rules an agent saved

A rule that an agent saved sends by itself once a person has approved it. Pausing agents does not stop it, for mails or for pages: turn the rule off to end its messages. Withdrawing the agent's access ends them too. Until it is approved, or when it may not send, **Agents** and the first screen say so, and its messages close after 25 hours with the reason instead of leaving late. See [the agent door](AGENT-DOOR.md).

## Connect SendGrid delivery events

Create a separate Event Webhook using [SendGrid's multiple-webhooks API](https://www.twilio.com/docs/sendgrid/api-reference/webhooks/create-an-event-webhook), targeting `https://<your-origin>/api/alert-events/sendgrid/<project-id>`. Select processed, delivered, deferred, bounce, dropped and spam_report. Enable signature verification for that webhook ID through [the signed-webhook endpoint](https://www.twilio.com/docs/sendgrid/api-reference/webhooks/toggle-signature-verification-for-an-event-webhook). Keep other account webhooks unchanged. Install its returned public key as `SENDGRID_EVENT_PUBLIC_KEY`, an optional server binding (with `rer deploy --set-secret SENDGRID_EVENT_PUBLIC_KEY --environment <environment>` and the value in a private env file/environment). Use a separate webhook for each project path. Multiple projects may use the same public key if their provider configuration shares it.

Requests have a 256 KiB cap and Base's signature freshness checks. The intake authorizes every event in a batch before writing: `rer_delivery_id` must join a current mail delivery and its exact recipient. Unknown, unsigned or forged requests are refused. Base D1 event IDs are idempotent and conflicting IDs are refused. Raw recipient receipts stay private; the safe per-delivery timeline travels in archives. Provider events do not mark an issue resolved or acknowledged.

`ALERT_EVENT_PROVENANCE=fixture` is only for a test installation using a generated signing key. It labels every projected event fixture. Production defaults to sendgrid. A fixture is never proof of a real provider event.

## Digests and snoozes

Open **Alerts → Digests and snoozes**. The project timezone defaults to UTC; enter a validated IANA name such as America/New_York. Choose daily and/or weekly project mail to a tested/reviewed email destination, and personal daily/weekly mail to the installation owner. Schedules default to 09:00 in that timezone; weekly periods end Monday. Completed calendar periods and unique keys prevent repeated sends across ticks, restarts and DST. Many digests due at one hour go out over the next minutes, about six a minute, so give large installations different hours if the time matters. The mail includes UTC bounds, totals, the first 50 scrubbed issue summaries, capture receipt usage/loss, failed/overdue Needs attention and held backlog, with no event payload. TEAM-005 inherits member digests; TEAM-001 inherits team digests.

Snooze an issue or rule, or set project maintenance, with a required expiry within one year. Quiet hours use the project timezone. They hold alerts in the same backlog and send them on within a few minutes of their end, or of being turned off. An alert that a snooze or maintenance also covers stays held. Capture, event-loss receipts, digest totals and Needs attention continue. Every suppressed delivery remains listed; expiry queues one durable owner resumption notice and never repeats it automatically. Use **Release expired held alerts** when ready to send what a snooze held. Active snoozes still fence release. A missing provider blocks a notice visibly; an interrupted send becomes uncertain rather than silently repeating. TEAM-001 inherits team snooze.

## Refused errors and a full project

The installation owner gets a mail when a project refuses its first error of a day (UTC), with the number refused so far, the error that came most often among those kept in the last minutes, and what to do for each cause: more than 120 errors in a minute, the limit set for a capture key, or a full project. It comes at most once a day for a project. Another mail comes when a project holds 8,000 of its 10,000 errors, and again only if it falls below 6,000 and fills up again. **Alerts → Digests and snoozes** lists both; without mail set up they show in Needs attention. Other refusals, such as an unregistered release, stay in the capture receipts and Needs attention.

A mail about many errors in a short time says how many errors the project refused in the same window beside the accepted ones.

## Portability and removal

Additive migration 0058 preserves released data. ERR-009 validators carry `alert_provider_events`, `alert_digest_settings`, `alert_snoozes`, `alert_suppressed` and `alert_scheduled_mail`. Restored schedules and quiet hours are disabled; restored snoozes/scheduled mail are historical and never dispatch. Destination tests and Base's raw mail recipient receipts are excluded from archives. Project and installation-owner erasure explicitly declare these stores, including raw Base receipt/state stores and test results. External provider copies and already delivered mail remain outside installation erasure.

## Qualification boundary

Journey: **ALERT-003 destination tests, delivery states, timezone digests and snoozing never hide loss**. Complaint is signed-fixture proof. On 21 October 2026 the held SendGrid account refused creation of an isolated Event Webhook with HTTP 400: maximum webhooks for its billing plan. No webhook was created and the two existing account webhooks were untouched. ALERT-003 remains PARTIAL: one real production-signed delivered event is recorded in CONTRACT.md; bounce and complaint remain signed-fixture proof until real events arrive through the owner-held SendGrid Event Webhook. No SendGrid secret is added to CI.

The separate hosted smoke run used commit `12b6544e100125ea496786bd1c8f5292579c5e25`. Its QA inbox receipts were `582e141c-be31-4ea2-a913-ce1e6c18bb02` (native sign-in), `d8ce0ed2-d322-4fa4-aa84-01590c844214` (distinct TEST), and `610aa666-7911-4bd3-a4f1-abc784b38359` (new-issue alert), each with receiver DMARC pass. The hosted delivery readback was mail / accepted, recipient state null: physical mailbox receipt is established, while a SendGrid delivered event is not. No bounce or complaint was induced. That hosted smoke run's delivered/bounce/complaint/deferred/dropped provider transitions are signed fixtures only; complaint is labelled fixture on screen.

Cleanup readbacks returned no Worker or D1 name containing sd-spool-c6, the former `/health` returned 404, and SendGrid listed two existing webhooks and zero matching this run's name or URL. No webhook ID was allocated because creation failed. The QA inbox documents GET receipt/raw routes only, so the three receipt records follow its normal expiry rather than an unsupported deletion call.

### Slack acknowledgment

A Slack destination uses the same rule windows, durable intents, attempt fences and uncertain-effect reconciliation as a generic webhook. The native adapter is applied only at `INTEGRATION_EGRESS`. A successful Slack `ok: true` response with a valid `ts` records `slack_posted` and displays **posted**, with that timestamp as the message identifier. Recipient receipt stays unconfirmed. API errors, HTTP failures, timeout and missing egress remain visible counted states. The token is never in these records. See [Slack setup and limits](ALERT-WEBHOOKS.md#slack-bot-destination-alert-002). Recorded-edge qualification is not real Slack delivery qualification.

## Moved from CONTRACT.md

The contract cleanup of 28 October 2026 moved this mechanism here from CONTRACT.md; the clause keeps the requirement.

ERR-009 delivery validators (`src/domain/alerts/delivery-archive.ts`) carry alert_provider_events, alert_digest_settings, alert_snoozes, alert_suppressed and alert_scheduled_mail as investigation/configuration data.

Existing email and signed-webhook destinations require a recorded passing test and explicit owner review before a rule can be enabled. Tests say TEST and preserve the complete archive row projection, including issues, alerts, assignments and counters. Changed recipients disable their rules and require a new reviewed test. Previously enabled rules keep running, and can have returning errors added, until the recipient changes; disabled rules visibly explain the passing-test and owner-review requirement. Provider acceptance is separate from recipient receipt; no event yet is explicit. Signed SendGrid Event Webhooks join the mail delivery custom argument, reject forged/unsigned/unknown deliveries before storing any event, and deduplicate event IDs. History retains each processed/delivered/deferred/bounce/dropped/spamreport event; deferred and dropped retain their own names. Complaint and the other provider-event transitions are currently signed-fixture proof, labelled fixture on screen. A webhook records that its signature header was sent and the HTTP status observed; receiver signature verification is not claimed.

Project timezone is a validated IANA name, default UTC. Daily and Monday-ending weekly schedules use completed calendar periods and durable period keys across DST and overlapping ticks, through the existing mail sender. Digests show new/regressed/unowned totals and a bounded issue list, capture-receipt usage/loss, ALERT-004 failed/overdue automation and the held-alert backlog, with scrubbed text and no event payload. Personal means the installation owner until TEAM-005; team digests and team snooze inherit TEAM-001. Issue/rule snooze and project maintenance require expiry; capture continues, suppressed deliveries remain counted/listed, and one durable owner resumption notice is queued per expiry. Quiet hours also preserve loss and backlog in digests and Needs attention. Alerts held only by quiet hours are sent when they end. Deliveries an expired snooze held require explicit owner release. Archives carry digest settings, provider-event rows, snoozes, held-delivery rows and digest/resumption history as inert investigation/configuration data; raw recipient receipts, destination tests and active jobs are excluded. Restored settings disable schedules and quiet hours; restored snoozes and scheduled mail never send. Project/owner erasure declares all new stores.

Journey **ALERT-003 destination tests, delivery states, timezone digests and snoozing never hide loss** extends `tests/alerts-runtime.mjs`, `tests/alerts-egress.mjs` and `tests/alerts-ui.mjs`; migration `migrations/core/0058_alert_delivery.sql`, `src/domain/alerts/`, `src/ui/alerts/`, and `docs/ALERT-DELIVERY.md`. Retained 1440/390 states: `docs/retained-verification/alert003/`.

# Members and project access

Open **Settings → Members** to create the installation's organization, invite
people, set project grants and teams, manage service accounts, or transfer
ownership. Invitations use the native one-use email confirmation. Development
mail stays silent; hosted invitations need a configured mail sender.

Locally, the owner copies the pending invitation from **Settings → Members →
Invitations**. There is no local outbox viewer. Open that invitee’s own link
**directly in a separate browser on this computer**, then press **Confirm**.
The single-use link expires and signs in only with that membership’s project
access. A mail-off link is kept only for invitations the installation owner
sent: an invitation an administrator sent has no link to copy, and hosted
installs never keep one. Do not share or open the owner’s `RER_OPEN` link in the member’s browser:
it grants owner authority. A removed member loses access on the next request
and needs a fresh invitation to rejoin. A browser that already received the
owner gate retains that separate owner authority; use a fresh browser for a
member-only session.

Spool says what it knows about each invitation email:

- **The mail service refused it.** The member is saved, and the owner gets the
  link to send themselves. It works once.
- **The mail service did not answer.** The member is saved, and the email may
  have arrived. If it does not, remove the member and invite the address again.
- **The email left, but the member could not be saved.** Invite the same
  address again, with the role and projects you want. Spool saves the member
  and sends no second email while the first link works. If that link has
  expired or was withdrawn, a new email goes out.

The owner retains installation custody, imports and erasure. Organization admins
manage members and all organization projects. Billing accounts see usage and the
availability of budgets and invoices, with no project evidence. A project
maintainer manages its policies and alerting; members triage and deploy in their
granted projects. Read-only collaborators read their granted evidence and cannot
write. Project refusals use the same response as an unknown project.

Removal revokes native sessions, minted agent/deploy/ingest keys and sponsored
service accounts. A transaction rechecks the session, current membership version
and project grant before it commits. Narrowing a grant permanently retires keys
that lose their authority; adding access later never revives those keys.

Service accounts have an accountable sponsor and explicit project/purpose
scopes. Create separate agent, deploy and ingest keys only for those scopes.
A service key cannot use a coincident browser cookie to expand its authority.

## Team notifications

The authenticated project HTTP API exposes the team controls under
`/api/projects/<project>/alerting`:

- `GET /team-controls` reads the current team's settings, snoozes, suppressed
  count and safe mail states.
- `PUT /team-digests` accepts `member`, an IANA `timezone`, boolean
  `daily`/`weekly`, and `hour` (0–23). Each recipient receives only projects
  they currently read. A queued summary retains its membership and project
  snapshot and is blocked if that authority changes.
- `POST /team-snoozes` accepts `scope` (`team`, `issue` or `rule`),
  `target` and a required future `until` timestamp in milliseconds.
  Capture continues; held deliveries stay counted and listed. Expiry creates
  one durable resumption notice for the creator, without releasing held alerts.

An owner/admin, or a maintainer of every project in the team, manages these
team-wide settings. Project `PUT /follow-up/alternate-member` accepts an active
accountable project member's `member` id, or `null`. The existing follow-up
view shows overdue work, a broken alternate and deduplicated notice outcomes;
a failed alternate notice never recursively notifies itself. Until a project
names an alternate, a failed alert goes to the installation owner's mailbox and
to another webhook or Slack channel the project already alerts through.

## Archives and erasure

Private archives retain organizations, grants, invitations and service
configuration as inert records. They exclude sessions and project keys; digest
schedules disable, snoozes become historical, and restored mail never sends.
Safe audit facts retain their original aliases, times, actions and outcomes.

Project erasure removes its grants, service scopes/keys, alternate and cached
summaries, and the team's notification configuration when its last project
leaves. Owner erasure removes the former owner's membership, sponsored authority
and notification links while preserving other members and safe audit facts.

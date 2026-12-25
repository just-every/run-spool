# Sentry roster and ownership review

Run Edit Run fleet, 17 November 2026.

The existing owner import door accepts synthetic or authorized API-response
bundles. Import creates pending **review records**, never native people,
invitations, email, sessions, keys, grants or notification routing. These are
not invitations that can be accepted. Settings → Organization → Members →
Imported roster and ownership shows them; the owner separately chooses Create
native invitation. That action uses the existing invitation, acceptance,
project-grant and revocation services. Installation ownership, verified email,
SSO, password and 2FA trust never transfer.

The owner’s agent can admit reviewed active Sentry members to the native directory without invitations. Admission sends no mail and issues no credentials. Each newly admitted member uses ordinary native sign-in on their next visit. Spool creates their sign-in account and binds their pending scopes after that member proves control of the email address. Undo invalidates any pending sign-in links issued for the removed members. A capture labelled with its requester can carry that person’s issue subscriptions. See the [agent move-in procedure](../tools/sentry-move-in.md).

The local bundle envelope remains `spool-sentry-org-export`, version 1. Each
collection has `kind`, `project` and cursor-checked `pages`. Each page carries
`cursor`, `nextCursor` and an unchanged API `response` array. The ownership GET
returns one object; put it in a one-row response array. A `team-members`
collection additionally names its `team` slug and has `project: null`. This
wrapper is Spool's transport envelope, not a claimed Sentry export format.
The records inside it follow these public Sentry API schemas, consulted on
17 November 2026:

- [Organization members](https://docs.sentry.io/api/organizations/list-an-organizations-members/): `members`, organization scope.
- [Organization teams](https://docs.sentry.io/api/teams/list-an-organizations-teams/): `teams`, organization scope, including exported project memberships.
- [Team members](https://docs.sentry.io/api/teams/list-a-teams-members/): `team-members`, with `teamRole` and `teamSlug`.
- [Project ownership](https://docs.sentry.io/api/projects/retrieve-ownership-configuration-for-a-project/): `ownership`, project scope, with `raw`, `schema.$version`, ordered `schema.rules`, `dateCreated`, `lastUpdated`, `isActive`, `autoAssignment`, `codeownersAutoSync` and `fallthrough`.

Project scopes come from explicit exported team memberships and project/team
links, never `hasAccess` or the exporting user's `access` list. An unknown
organization or team role is rejected for review. Source owner becomes a
proposed admin, admin becomes admin, manager becomes member with explicit
maintainer projects, billing has no project grants, and member gets only
exported team projects. A team's admin proposes project maintainer; its member
or contributor proposes member. An organization without team roles reports
`teamRole: null`; Spool then reads the team role Sentry gives the organization
role (member → contributor; admin, manager and owner → team admin), which never
exceeds what that organization role already gets. Any other organization role
with a null team role is rejected for review.

A member's address is the `email` on its organization member row. Sentry lists
`user.emails` (with `is_verified`) only to that user and Sentry staff, so an
organization key reads it empty; the address is then accepted for directory
admission only when it equals the row's `user.email`, and the proposal records
`addressSource: sentry-member-email`. A disclosed `user.emails` list must
confirm the address as verified instead. A member row with no usable `email`
is rejected (`member_address_required`), naming
`/api/0/organizations/{organization}/members/` and scope `member:read`. No
address is ever guessed or matched by name. Active, pending and expired source members all
remain pending reviews. A new invitation always requires an owner's later
choice, including for an expired source invitation. No original invitation link
is copied. The native organization must already exist before invitation. That separate
owner action binds missing selected projects to the native organization before
using native grant validation; the import itself never writes native teams.

Exact private originals and source identities stay in the existing import
journal. The plan reports record/byte counts and omitted top-level fields;
reconciliation covers the new target kind `import-proposal`. Retrying the exact
bundle resumes the same plan/job. Undo removes unchanged proposals. Creating a
native invitation first changes its source review version, fencing import undo
before any outbound action. Native project grants and service scopes also fence
project deletion by undo. A sender failure can leave a review in `inviting`:
inspect Members and use the ordinary native invitation controls after reviewing
the result; the import cannot retry mail or roll native authority back. If the
email had left, that invitation saves the member and sends no second email while
the first link works. Choose the role and projects again there.

Ownership retains the original raw text, complete schema, owner IDs and source
timestamps as disabled proposals. Preview uses an explicit, deterministic
**first matching source rule** proposal order and lists every overlapping
match and unmatched sample. It supports bounded `path`, `url` and
`tags.environment` glob samples; all other matchers and schema versions are
reported unsupported. Owners resolve only against exported user IDs and team
IDs. This is a review policy, not a claim to reproduce Sentry's live routing
precedence. A timestamp is not a linked repository revision. There is no live
enable action: exact linked CODEOWNERS revision, native accountable assignees,
destinations and delivery still require TEAM-002 work. No repository provider
consent, CODEOWNERS fetch, auto-sync or notification is imported.

Fields that have no native effect:

- Members: `user` contributes only its source user ID for ownership review;
  email verification, names inside `user`, username, avatar, status, password,
  management, login/activity, experiments, staff/superuser and 2FA fields confer
  no trust. `flags`, `inviteStatus`, `inviterName` and every additional top-level
  field are named in plan omissions. `pending`/`expired` are history only.
- Teams: `access`, `hasAccess`, `isMember`, `teamRole`, `isPending`, `memberCount`,
  `avatar`, `flags` and other unknown fields do not authorize anything. In nested
  `projects`, only slug participates in scope mapping. The team membership
  response contributes member ID and team role; all other fields are duplicate
  roster context retained in originals only.
- Ownership: `isActive`, `autoAssignment`, `codeownersAutoSync` and `fallthrough`
  are retained as source history, never executable settings. Raw/schema remain
  exact private review data; unknown matcher semantics remain unresolved.
- Projects: only ID/slug/name/creation form the native project. Team links help
  propose roster scopes but never create native team authority during import.

Review data participates in private archives and restores pending, with no
native authority. Permanent audit contains safe aliases, action/time/outcome
only; it never copies source email, raw ownership or sample paths. Project
erasure withdraws shared review records, import lineage and private originals;
shared proposals are removed whole rather than retaining another project's
copy of personal fields. Owner self-erasure holds while shared import review
custody exists, including after native archive restore (an ambiguous restored owner roster may
raise its attribution hold first). Erase those projects
first. Externally downloaded exports, sent mail and provider backups remain
outside the installation fence.

`tests/sentry-import/roster-ownership.mjs` is folded into the existing Sentry
journey. It uses synthetic documented API responses and native local fixtures;
no real Sentry or repository account, delivered real email, production dual run,
cutover or completed TEAM-002 is claimed.

Archive compatibility includes inventories created before these review stores.
The translator recognizes the exact earlier provenance discriminator and omits
only the declared new table and its objects when comparing a pre-roster
inventory. Current archives carrying the review table retain its schema, even
when an older transport records no migration ledger. Prior-release fixtures
model the absence of review custody explicitly. Existing populated rows and
constraints remain checked; foreign behavior objects, occupied targets and
corrupted archive bindings still refuse restoration. The old-archive,
multilingual and repair-recovery journeys exercise these compatibility doors.

## Capture-aware mapping v2

The roster replay uses `spool-sentry-org-v2`. It preserves the capture manifest,
page hashes, keys collection and complete scalar/empty-container field ledger.
An ownership source record now uses its project slug as its source identity;
that same collection maps to a disabled private review record. Native scope and
activation flags remain inert history. Member verification fields remain
unmapped and confer no trust. Team membership IDs and roles contribute only to
pending roster scopes. Required source timestamps are never invented: the
older schema captures that omit member or ownership dates are explicitly
rejected, while their complete field ledgers remain readable. The documented
baseline/scaled fixture still exercises acquisition, redaction, capture
validation, interrupted apply/resume, reconciliation, catch-up and exact undo.

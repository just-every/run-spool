
## Deliberately disabled hosted mail (2026-11-15)

Spool accepts explicit `MAIL_PROVIDER=none` on rer 0.2.118, maps that choice into
the owner deployment, and declares its existing guarded `rer signin` route. The
native mail facade provides no hosted sender while off; sign-in links and member
invitations stay unavailable and alert delivery stays blocked. Sender requirements
are conditional, and native operations retains enabled-provider validation.
The managed candidate producer derives empty public mail input slots from the
owner declaration rather than requiring contradictory fixed Wrangler defaults.
These intentional adaptations of `scripts/operations-config.mjs` and
`scripts/delivery/base/spec.mjs` retain their upstream comparison baselines in
`base-copies.json`. No live deployment or provider qualification is claimed.

— Run Edit Run fleet, 2026-11-15.

## Egress TLS security update (2026-11-17)

Spool pins rustls 0.23.46 to address GHSA-vp88-798v-h67f,
GHSA-w44r-93j7-qv28, GHSA-c8m5-c952-6cm4 and GHSA-h2v8-394m-p7vv.
The TLS Cargo manifest, lockfile, README, production and test WASM, and
trust-bundle manifest are declared adaptations in `base-copies.json`, retaining
their original Base comparison baselines. Both rebuilt artifacts reproduce with
the declared toolchain. A later Base refresh must reconcile these adaptations
while retaining a patched rustls version.

— Run Edit Run fleet, 2026-11-17.

## Restore resets the owner mailbox proof (2026-12-04)

Spool applies the portability part of Base commit 38aa60e2 (released in rer
0.2.194) to its copy of `modules/portability` at dd98c098. `bookkeeping.mjs`
lists the installation's local mail tables as platform tables, and `import.mjs`
deletes each one that exists inside the guarded restore commit. A successful
restore leaves the destination's managed owner-mail check unverified until its
owner confirms a fresh emailed link; a refused restore changes nothing. Both
files keep their upstream comparison baselines in `base-copies.json`. The separate local authority table is held for 0.7.58.

— Run Edit Run fleet, 2026-12-04.

## Confirmed owner delivery on 0.7.57 (2026-12-04)

Base 322009c305c05b22a168667a1d99770b2b3fff57 extends the shared two-provider
rule from d5c68e00049cc8ca07ca20a87090f28cf1bb45cc with a restore-generation
query. Spool supplies that static query in `src/auth/session.server.ts`.
The copied operator-auth runtime and the verified first-grant transaction and
helper are byte-exact Base sources recorded in `base-copies.json`. The other
owner-claim files retain their earlier pin, including Spool’s managed claim
confirmation page. Numbered migrations retain their historical provenance.

Spool 0.7.57 uses the existing 0125 mailbox row. Its email field holds a JSON
tuple of format, verified address and sequence of the last committed installation
restore in Spool’s append-only audit history (zero before the first restore). Both the writer and the reservation check
the original active owner and operator revision in their D1 transaction.
The tagged value distinguishes fresh confirmation from a bare address written
by a predecessor. Migration 0077 already records that restore
fact in the same transaction on both the signed predecessor and 0.7.57.
The fact survives routine retention and transfer cleanup. Consumed claims and identity bindings
keep their original sign-in and replay duties. The reviewed 0129 adoption
replaces this representation after a signed 0.7.57 establishes the migration
directory for the next upgrade.

Signed .56 also clears an applying job on abort. Migration 0077 can then emit
a successful-looking audit fact for an unpublished restore. Spool marks abort
and transfer cleanup as nonpublication before clearing the job pointer inside
the same D1 transaction. The publication batch retains its normal transition.
The two portability adaptations are recorded against their Base copies.

A private transfer checkpoint in `rer_portability_jobs` records the resolved
audit generation and last completed import ID for an already-confirmed
mailbox. Signed .56 purges all import jobs together. While the checkpoint
survives, a matching last completed job proves there was no intervening
publication. The .57 purge resolves that state before removing the jobs and
retains only the generation. After a .56 purge, the audit fact and the
serving source’s epoch fence determine whether a publication could have
occurred. A genuinely ambiguous predecessor state requires a fresh owner
confirmation. The checkpoint contains no owner identity and is excluded from
archives with all transfer bookkeeping.

Spool supplies two static generation selections to the same Base bridge.
The verified sign-in and first-grant transactions write the latest durable
restore audit sequence directly into Base’s installation-local mailbox.
The dedicated Base proof handler first recognizes that exact receipt. For
an older receipt its reservation also checks the predecessor continuity
described above. This read-side adaptation preserves a provable abort while
keeping a freshly consumed link or verified provider grant independent of
transfer-job retention. The edition never writes a Base mailbox itself.

## Business policy names Spool by its listing ID (2026-12-05)

Platform signs agent policy rules for the catalogue listing `errors-workbench`,
the `id` in seed.json. Spool's agent door evaluates them under that identity
through a new `policySeed` option. Spool's copy of Base `modules/agent-door`
passes it to every evaluator call and to usage counting and audit replay.
Tool names and scopes keep the `spool` namespace, which is still the door's
`seed`. A rule that names `spool` keeps applying to this installation. Each admitted decision reserves usage once under `spool`, so earlier Workers
can count it. The listing-aware reader counts usage stored under either name
toward the same UTC-day limit. Earlier audit
decisions replay under the identity they were made with; new decisions record
it in their evidence. The shared receiver now implements this listing identity. `base-copies.json` records its exact upstream bytes.

— Run Edit Run fleet, 2026-12-05.

## What stays Spool's own in the shared copies of rer 0.2.282 (2026-12-23)

The agent door, sign-in, owner claim, portability, import kit, demo and Business
settings are taken from Base commit `a4492b07312521036c1ae6f57fa4bc959d7721fc`.
`base-copies.json` lists each adapted file, and names under `ignore` the files that
only Spool has. They keep four things:

- **Agent door:** policies that decide by effect (`rer-agent-classes/2`), with their
  receiver qualification and native approval read, in the `effect-*`,
  `receiver-qualification`, `owner-response` and `legacy-policy` files and where the
  door calls them. They act only while such a policy is adopted. A refusal without
  words of its own uses the shared answers table.
- **Import kit:** the indexed record lineage in `door/record-*.ts`, tied to
  migrations 0127 and 0128, with paged reports and history.
- **Portability:** an export can be aborted, and applying an import is its own step.
- **Own files outside the copies:** `withoutErased` in the import door refuses a file
  that still holds an erased record whole, because an erased project's file cannot
  say which other records were that project's. Ended sign-in rows are removed once a
  day instead of each quarter hour, because finding the tables reads the whole schema.

Sign-in and Business settings have no local edits. The mail module is not part of
this refresh, so a sign-in mail goes without its kind and the Worker log says so.

— Run Edit Run fleet, 2026-12-23.

## Native agent writes use the decided policy revision (2026-12-05)

In the same copy, standing work asks again when its request no longer counts. A
person's yes to an alert rule is kept and read in `src/domain/agent-door`, outside
this copy.

The shared agent door passes the policy source and revision from
each execution decision into the native tool context. The native transaction
checks that revision alongside the admission snapshot. A Base refresh must
also preserve the `revision_conflict` returned when an issue changes before
approval. Older pending approvals are checked when the person approves them.


## Installer project grants (2026-12-05)

Spool adopts the public rer 0.2.199 installer receiver from Base commit
`977b80bc5c4a75966e7c185b6a2bc2545e3c9b88`. The shared agent-door module now supplies the same installer interface. The Spool
adapter binds each signed issuance to a native project and its active owner,
and applies that binding to MCP discovery, reads, writes and revocation.

# Reproduce, fix and measure

The issue page's **Reproduce and fix** section takes one captured failure through three steps: run it again in isolation, carry a fix through a reviewable branch under a grant you approve, and compare earlier failures with the flow and session reports received after deployment. Each step reports what it could not establish.

## 1. Reproduce in the sandbox

Declared defect class: `js-exception-mapped-frame`, a JavaScript exception whose first frame maps through a stored source map to an ES module (`.js` or `.mjs`) whose source text the map carries. Anything else is recorded as **unsupported** with its reason (imported history, an unmapped frame, a map without source text, TypeScript or other source that needs a build step, an unusable path, more than 1 MiB of module source). Nothing runs for an unsupported reproducer.

A supported reproducer records exactly what will run: the event's type, message and mapped frame; the module and export to call (by default the function enclosing the mapped line); the JSON argument list you give (text the scrubber would change is refused, not altered); every module the map carries, by SHA-256; the sandbox it needs; and the runner protocol.

**Queue sandbox run** returns a single-use token, valid for 15 minutes and for that run only, and prints the command to run in your Spool checkout:

```sh
SPOOL_RUN_TOKEN=… pnpm reproduce https://your-spool/api/sandbox/runs/<run>
```

The runner fetches the job once and starts one `workerd` process with an empty process environment and two services. The job service runs the map's modules with no bindings, no disk service and an outbound network service with an empty allow list. A separate harness service, which loads no job code, calls the export once through a service binding with the input parsed from JSON (never spliced into code), builds the observation in its own isolate from what comes back (the value, or the thrown error with the stack the engine attached), and alone writes it through a disk service the job cannot reach. Nothing the job prints or imports can author or suppress the observation, and the job-side entry calls the export with primordials captured before any job module loads, so patching iteration, `then` or `Reflect` does not turn a normal return into a throw. A job that hangs or crashes never answers, which is a failure, never a reproduction. The process is killed after 10 seconds. The runner reports only what the harness observed, plus the `workerd`, Node and runner versions, and refuses a job that asks for any other sandbox.

Spool decides the outcome by comparing that observation with the captured event, never from a claim (a report that names an outcome is refused):

- **Reproduced**: same exception type, same scrubbed message, and the first frame in the mapped source file at the mapped line. The column is shown but not required, because maps point at an expression and V8 at the throwing token.
- **Not reproduced**: the call returned, or threw something that does not match. Checks show which part differed.
- **Failed**: the export is not a function, the modules could not load, the call was killed, the sandbox failed, or the token expired before a report.

### Trust boundary

The modules a reproducer runs come from your project's own authenticated source-map upload. A verdict is therefore labeled **reproduced by your uploaded source** (in the API, `label` and `basis` on each run): it says what that source did in the sandbox, not that the source is honest. Code in the upload can still shape its own throw: it can throw an error whose name, message or `stack` it set itself, or patch globals that its own async functions then depend on, and such a throw is reported as it happened. Treat a verdict as proof only about code you trust; it is not proof against hostile uploaded code. The sandbox's guarantees are about isolation: uploaded code gets no network, no secrets, no files and no bindings, and it cannot author the harness's observation outside its own call.

Run the same reproducer against a later registered release whose map carries the same file to check a fix's behavior: **Not reproduced** there is independent evidence that the fixed code behaves differently.

### Bounded input reduction and experiments

The authenticated project reproducer door accepts `minimize: true` when recording a call. An optional `experiments` array contains up to three named alternative argument lists, for example `[{"name":"Present empty lines","input":[{"lines":[]}]}]`. These inputs pass the same privacy and size checks as the original call. Existing calls run once unless this mode was explicitly selected.

The printed runner command first checks the recorded baseline. If it reproduces, it runs the named input experiments and greedily removes individual arguments, object properties and array elements. Every trial starts a fresh isolated sandbox with the same uploaded modules, export and restrictions. Successful reductions restart the deletion search. Spool independently checks every observation against the original captured failure and reconstructs each trial input from the authorized plan; the runner cannot add a different experiment or claim its own outcome.

Each run allows at most twelve additional trials and thirty seconds in total, including the baseline, with the existing ten-second kill on each call. There is no provider call, dependency installation, paid model or new network authority. A time or trial limit leaves a best-known input and the explicit unresolved stop reason. Setup failures and timeouts remain failed trials and cannot establish minimality. A nonreproducing baseline produces no reduction claim. A syntax error or unresolved import in an alternate release leaves a finished failed run with its loading diagnostic, no behaviour checks, no trial observations and no minimal input. Text and own prototype keys in the JSON arguments remain data; source-looking strings are never evaluated as commands.

The project reproducer read returns `analysis` on the finished run: the retained failing `input`, every experiment and attempted reduction with its observation, checks and outcome, and the stop reason. `minimal: true` means that every individual deletion from that input was tried without reproducing the original failure. It is one-deletion minimal within this search, not a globally smallest program or a confirmed cause. A named experiment is a counterexample to that input hypothesis only; it never changes the top-level baseline verdict. Analysis travels in private archives and is removed with the project's execution evidence on erasure.

If the selected release has no stored source, queueing refuses without creating a run. If retention removes a map after queueing, claiming the job records a terminal setup failure, spends its token and returns an error to the command. The missing map can never count as a successful fixed-release check.

The sandbox runs on the machine where you run the command. Spool's own Worker never executes reproducer code, and the workerd Worker Loader binding that would let it is not part of the Base deployment contract.

## 2. Choose permission for the fix branch

### Approve one exact grant

From a run Spool confirmed as **Reproduced**, propose a fix branch: the repository (its owner and name), base branch, the affected flow your SDK reports, and how long the grant lasts (1 to 10,080 minutes). The proposal records the exact grant: the branch `spool/fix-…`, the one file it adds (`.spool/reproducers/<id>.json`, the reproducer record as data, by size and SHA-256), a draft pull request with a fixed title and body, the operations Spool may perform, the GitHub token permissions (`contents: write`, `pull_requests: write`, `checks: read`, this repository only) and what it never does (write the base or any other branch, merge, force-push or delete, tag, release, deploy). GitHub cannot limit `contents: write` to one branch; Spool refuses any write outside the grant, and repository rules should protect the base branch.

Approving starts the grant's clock. Each step mints a GitHub App installation token for this repository with exactly those permissions, refuses and revokes it if GitHub returns anything broader, performs the step and revokes the token. Every provider call, failure and refusal leaves a receipt with the facts it established and never a token. A workflow holds at most 200 receipts. Each step first takes the workflow's step lease, in the same write as its claim and only when the budget can hold the whole step, so concurrent steps cannot both run and a step that might not fit is refused before anything is sent. Spool records the attempt before sending and tries to revoke a minted token even after a failed step or a withdrawal. A lost reply can leave the outcome uncertain. Repository names match GitHub's canonical name in any case. Each owner-triggered step also writes a `fix_advanced` audit entry. After expiry, Spool refuses without contacting GitHub until you approve a renewed grant.

Spool records each state independently. A person or agent can propose a workflow. A person approves an exact grant. Spool records **merged** only from a receipt of GitHub's pull request state and **deployed** only when a deployment manifest registered for this repository names the merge commit, or a compare receipt shows the deployed commit contains it.

### GitHub connection setup

The installation operator supplies the optional `GITHUB_CONNECTION` secret through the [GitHub connection guide](GITHUB-CONNECTION.md). It covers both the hosted rer deploy command and the private local settings file. An installation owner can use **Check connection** under **Fix branches** to verify access to the App installation. The executor verifies repository access for each step under the chosen native permission.

Without the connection, an approved workflow stops at **Approved, awaiting connection**, with no provider request and no receipt; approval still starts the grant's expiry clock. The initial branch contains only the reproducer record as data. You supply the code fix; Spool never merges, releases or deploys.

— Run Edit Run fleet, 2026-11-18.

### Allow recurring draft data PRs

On an agent-prepared proposal, the installation owner can expand **Review
standing draft permission**. Verify the Business, preparing agent, sponsor,
client, consent, project, repository, base branch and configured GitHub App
installation. Check **Allow recurring draft data PRs until withdrawn**, then
choose **Allow standing draft permission**. This sends nothing to GitHub.
An absent, invalid or demo connection offers no standing permission.

This covers matching unapproved proposals across issues in the project,
including the one being reviewed. Each needs its own confirmed run and
generated branch, file digest and draft request. The permission lasts until
withdrawn. Each attempt is limited by its proposal duration and the five-minute
step lease. Only the data draft is delegated. The existing exact grant remains
available for individual decisions and later provider reads. The agent still
needs [current authority and company policy](AGENT-DOOR.md#propose-a-draft-data-pr).
A changed connection cannot use the saved permission.

Use **Withdraw draft permission** on the issue or in **Settings → Alerts &
integrations → Agent draft permissions**. The latter works without finding
the original issue, even after Stop or disconnection. Withdrawal blocks future
sends under that permission, including held approvals. It leaves independent
one-off grants intact. Already dispatched requests may finish. Review those
outcomes before starting another proposal.

### Recover an interrupted step

Open **Alerts → Needs attention** after the scheduled scan, or refresh the
issue's workflows. Inspect the branch, file, pull request and provider
receipts. Wait for live steps to finish. A missing response proves neither
success nor failure. For a lost token response, confirm revocation or expiry
with the provider before clearing the item.

* For a confirmed acceptance, enter a short evidence code such as
  `draft_verified`. Supply the branch SHA, file commit SHA or draft number
  and head SHA as requested. **Reconcile accepted** records the verified
  result without sending again. It works after withdrawal.
* If an attempted write did not land, inspect the provider for any partial
  effects before choosing **Authorize resend**. An expired lease without a
  known step needs this explicit decision. This schedules no GitHub request.
  A subsequent explicit advance needs current permission and policy.
* If the outcome remains unclear, leave it open. A workflow with uncertain
  work still occupies a slot even when a merge was observed.

An issue holds ten active workflows. Unapproved proposals, expired but
unmerged workflows, open drafts, live leases and uncertain operations count.
A recorded merge frees the slot once work settles. Refreshing checks on a
completed workflow temporarily needs a slot. **Show older workflows** reads
retained history. Restored history has no authority and takes no slots.

## 3. Who tried the fix, and what did they report last?

Exposure needs two SDK signals, both in `@just-every/spool` 0.2.0 or later. As of 2026-10-15, SDK 0.2.0 is owner-held and unpublished on npm; `npm install @just-every/spool` installs 0.1.0, which cannot send these signals. The app release does not publish the SDK. The example below requires a separately supplied 0.2.0 SDK artifact or a future authorized npm release; it is not available from the current npm install. See the [SDK release notes](../packages/sdk/CHANGELOG.md).

The signals are a random `client` identifier (never a name or address; in the browser `anonymousClient()` makes and keeps one) sent with errors, and flow reports:

```js
import { init, anonymousClient } from '@just-every/spool';
const spool = init({ endpoint, project, ingestKey, release, build, client: anonymousClient() });
spool.exposure('checkout'); // when the page reaches the checkout flow
```

Reports go to `POST /api/ingest/<project>/exposure` with the ingest key: `{"version":1,"release","build","environment","client","flows":[…],"capture":true}`. A refused report is counted (`exposure_invalid`, `exposure_unregistered`, `exposure_budget`) because lost exposure is a capture gap. A project keeps at most 20,000 exposure rows.

**Read the exposure result and the latest sessions together.** A quiet flow can meet the statistical criterion with just 1 of 6 previously affected clients represented. If all 12 reporting clients tried the fix and later reported an older release, the historical share is still 12 of 12 (100%). The latest sessions show 0 of 12 on the fixed release or later. Reports can arrive out of order or stop. Neither measure establishes current use. Check continued use, coverage of affected clients and the separate repair history before deciding whether to close an incident.

The window starts at the manifest deployment time and covers that environment through the read. Spool counts distinct random client IDs in retained reports. An ID need not represent one person. The [repair view](OPERATOR-CORRECTIONS.md#did-the-repair-hold) starts at release registration across all environments. Both use registered sequence for native errors and the project rule at capture for Sentry errors. Native session and flow reports use registered sequence. A later registration alone cannot prove what code is running.

- **Previously affected** counts identified clients whose errors arrived on older releases before deployment. Earlier errors without a client ID appear separately. Check how many affected clients reported the flow on the fixed release or later and how many consistently reported error capture.
- **Ever reported fix or later** counts each client with any session on the fixed release or later since deployment. Compare previously affected clients with all reporting clients. A session need not include the affected flow.
- **Latest session per client** compares each client's newest session receipts on either side of the release boundary. Receipts at the same latest time on both sides are tied. Clients with no retained session in the window have no report. Neither case establishes which release they used last.
- **Traffic** counts confirmed session reports on the fixed release or later. Each aggregate keeps only its first and last receipt times. If it spans deployment, intermediate reports have unknown timing.
- **Capture gaps** include project-wide event and exposure loss and clients without consistent capture. Lost errors before transport and failures grouped differently after a rebuild may be invisible.

A late older flow report can change the baseline without adding any fixed-release clients. A failure in the baseline needs an error received before deployment from the same client, release and build as the older flow report. Each client counts once. Receipt times cannot establish when an attempt happened or which attempt failed.

**Exposure criterion met** (`reached`) describes the retained sample. At least one affected client reported the flow with capture on the fixed release or later. No recurrence was observed in that window, the baseline supports a failure rate, and no known loss or other blocking gap invalidates the comparison. Assuming comparable, independent clients, the chance of no failures at the lower end of the exact 95% Clopper–Pearson interval for the baseline is below 5%. This probability describes the sample under an unchanged rate. It cannot tell you the probability that the repair worked.

**Failure recurred** takes precedence when an error for this issue arrives on the fixed release or later in the window, even with other gaps. An apparent recurrence with a client time before deployment or after receipt is reported separately. As in [Repairs](OPERATOR-CORRECTIONS.md#did-the-repair-hold), conflicting times, uncertain release order, grouping changes or retention gaps can leave the comparison **inconclusive**.

## Archives and erasure

Reproducers, runs, fix workflows, receipts and exposure reports travel in owner archives and restore unchanged; run tokens do not, so a restored queued run can no longer be claimed. Project erasure deletes all of them, including run tokens.

Python and Go capture is evidence only. Reproducer requests explicitly return unsupported for either language, including deceptive JavaScript file extensions and debug IDs.

See [supported languages](SUPPORTED-LANGUAGES.md) for the exact native/Sentry Python and Go grammars, limits, repository path mapping, privacy and unavailable symbolication.

## Adopting and withdrawing recurring draft permission

Qualification recorded 2026-12-20T18:44:59Z UTC on synthetic local stores.
The starting Worker was built from `a667ffb74bfe23dab508ca1fb0caf4f90edccb58`.

**Adoption.** Quiesce writers, keep a matched backup of the Worker, configuration,
database and migration ledger, and apply `0134_fix_delegation.sql` after 0133
before starting the new Worker. No backfill or grant conversion is needed.
Review existing uncertain steps. Use the native controls above only for agents
and repositories you intend to authorize. Company policy and the provider
installation remain independent controls.

**Undo.** Withdraw each permission in Settings while the new Worker is serving.
Stop new work, let admitted calls settle, and reconcile outstanding results.
For a code rollback, keep the migrated database and ledger together. The old
Worker can read the original workflow columns and receipts and cannot use
standing proof. It lacks the new controls and still reads the entire history
at once. The active limit remains in the database. Avoid restoring an older
database over later work, dropping the grant history or replaying migration
0032. A rollback cannot undo a provider effect. Review any existing draft
and branch directly with the repository operator.

**Local proof.** Keep the original emitted `dist` tree separately, build the
candidate, and pass the original `server/wrangler.json` path to
`node tests/execution/delegation-upgrade.mjs`. The fixture uses the real
Worker, migrations, runner and an inert provider. Ten observed merges with
expired one-minute grants produce HTTP 409 on the original Worker. After
migration, the agent creates workflow eleven, keeping all original receipts.
The test also switches Workers on the retained store and restores private
archives from both generations into empty stores.

Run the neighboring `delegation.mjs`, `delegation-races.mjs`,
`delegation-sponsor.mjs` and `delegation-ui.mjs` with Node for authority,
limits, interrupted calls and browser controls. The execution journey expects
all restored workflows to be historical in proposal order, with no active
attention, live grant or consumed slot. These checks establish local behavior
only. They do not qualify a live GitHub installation or hosted rollout.

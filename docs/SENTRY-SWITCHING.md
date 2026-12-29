# Switching exception intake to Spool

Spool accepts bounded JavaScript, Python and Go exception evidence. This is not a claim of Sentry feature parity or a completed customer migration. Organization import is qualified with synthetic fixtures only. An owner-supplied real export must be reconciled before any Sentry-alternative claim.

For JavaScript applications starting without Sentry, Spool's own SDK, [`@just-every/spool`](../packages/sdk/README.md), is the main way to send errors. This guide is for applications that already run a Sentry SDK.

## What moves

By default, new projects keep the Sentry event's user ID (`user.id`), email (`user.email`), username (`user.username`) and literal IPv4 or IPv6 address (`user.ip_address`). Spool retains permitted values after scrubbing, shows them to the owner, includes them in private archives and uses them to count affected users. It drops other fields in the `user` object. Spool does not look up the sender's IP address or resolve Sentry's `{{auto}}` value.

Before changing the DSN, review **Settings → Privacy & filtering → User identity policy** in the destination project. You can choose **Keep**, **Hash** or **Drop** for each field. Existing and restored projects use their saved policy. See the [user identity policy](USER-IDENTITY.md) for how to change it.

The Sentry error envelope and legacy store endpoints convert exceptions into Spool's existing admission path: project key, exact browser origin, release handling (see [Sentry release identity](SENTRY-RELEASES.md)), scrubbing, duplicate identity, grouping, bounded storage, diagnosis and alerts. Unsupported items are counted under a fixed taxonomy and discarded. No unsupported payloads are retained. Text feedback from modern feedback events/items and legacy user_report is retained separately under [Text feedback](FEEDBACK.md), with exact occurrence association, owner review and withdrawal. Contact, screenshots and other attachments are excluded. [Individual sessions and server aggregates](SENTRY-SESSIONS.md) provide observed release health; missing-release sessions are counted as invalid, and device/OS cohorts and Spool-SDK sessions remain unavailable. Bounded transaction timing summaries and SDK-reported client-discard counts are retained. Full traces and individual spans, attachments, replay, profiles, logs and metrics are counted as unsupported and are not retained. Cron check-ins are never stored as evidence; they are routed to a connected Uptime heartbeat, or counted as unrouted, under [Cron check-ins](CHECK-INS.md). A job that failed or did not run is noticed in Uptime, once you [set it up there](SENTRY-MOVE-IN.md#scheduled-jobs-and-uptime-checks), and never in Spool.

If intake returns HTTP 4xx, inspect the response body or the `X-Sentry-Error` header. Spool refusals include `"source":"spool"` and a stable `reason` such as `origin_not_allowed` or `ingest_authority_changed`. The Worker logs the same reason as `sentry_intake_refused`. For a response without the Spool marker, check the hosting provider's response and request logs.

Capture support summary updated by Run Edit Run fleet, 16 November 2026.

The full verify runs unmodified `@sentry/browser` and `@sentry/node` 11.6.0 with their default integrations, and one parallel job per server runtime runs an unmodified Sentry SDK program (see [Runtime qualification](#runtime-qualification)). The same program and SDK configuration use a local reference collector DSN and then a Spool DSN; only the DSN changes. Browser capture checks mapped source coordinates at 1440 and 390, and Node capture awaits flush. Exact-head results belong in the completion evidence; package pins alone do not prove runtime behavior. These programs make no Sentry account or service calls.

Transport limits are 256 KiB compressed (gzip or deflate), 1 MiB expanded/uncompressed, 100 envelope items and 8 KiB per header. Item lengths are bytes; zero-length and binary unsupported items are valid. The entire framing is checked before any event is admitted. Supported encodings are identity, gzip and deflate. Unsupported encodings return 415 with the encoding named; header/query-authenticated refusals are counted as `unsupported_content_encoding`. Within a correctly framed envelope at these transport limits, malformed event JSON and deterministic event-conversion failures (including an invalid or disagreeing event ID, conflicting source-map debug IDs and invalid normalized fields) refuse only that event. The response retains `dropped.invalid_item` and adds `refusedItems`, with `type: "event"`, `reason: "invalid_item"` and the exact `quantity`. Existing project outcomes and organization usage count those same `invalid_item` units; each newly admitted companion error consumes one accepted unit and retains one occurrence. Rejected events commit no prepared identity, scrubbing or product writes. Database failures still use the storage-failure response, and invalid legacy `/store/` requests remain whole-request refusals. Constructed-envelope proof in `tests/sentry-invalid-event-flow.mjs` qualifies this conversion boundary only; it does not establish other item categories, larger limits, native-device capture or a real Sentry dual run. Malformed envelope framing and whole-request size failures still reject the whole request. Brotli and zstd remain unsupported. Query auth, `X-Sentry-Auth`, Bearer auth if supplied, and envelope DSN credentials must agree; the protocol version (`sentry_version`) may be 5 to 7, since the Elixir SDK still sends 5. The public key grants ingest only and a numeric DSN project alias is bound to one native project. Invalid, revoked or wrong-project keys and unauthorized browser origins cannot admit events. Ingest keys remain valid until revoked.

The outermost reported exception supplies the stack. Frames are reversed from Sentry's oldest-first order and columns are converted from one-based to zero-based once. Spool keeps frames that have a file and a line (JavaScript frames also need a column; Python/Go may omit it) and skips frames that lack them. An event left with no usable frame is still admitted, with no stack frames. A message-only capture, such as a frameless `Sentry.captureMessage` or an event carrying only `message` or `logentry`, becomes an issue titled `Message: <text>` with type Message, grouped by its message template when the SDK sends one. An exception event with no stack, or with only frames that lack coordinates, becomes an issue titled `<type>: <value>` with no frames. Spool's own native version-1 intake still requires at least one frame. Spool stores bounded, scrubbed diagnostic evidence including request metadata, contexts, modules, stack-frame local variables and breadcrumbs. It excludes request cookies, body data and environment data. Debug metadata is matched against raw frame paths before query strings and private local paths are removed.

## Register, upload, then change the DSN

1. Create/select a project in Spool. Grant the application's exact origin (scheme, host and port). Obtain a project ingest DSN from the owner's project/key controls. Keep the former DSN in deployment configuration for rollback.
2. Set the SDK `release` (and `dist`, if you use one) to the names your build uploads source maps under. Admission does not need a release registered first. By default the first event that names a release Spool has not seen creates it, as Sentry does, and it shows as **Auto-created** in release history. An event with no `release` field is accepted and stored with release **none**: it counts in issues and search and is left out of per-release figures. A name Sentry itself refuses (empty, `.`, `..`, `latest`, or containing a newline, tab, `/` or `\`, or over 200 characters), and an unseen name outside a project's automatic-release pattern, are accepted as release none with a processing note. Registering the same release later through the release API, `sentry-cli releases` or a build plugin enriches it and removes the label. An absent `dist` has its own internal build identity, separate from a `dist` string that happens to read `sentry-no-dist`. Spool never infers the latest release. One release currently has one build; use distinct release names for distinct distributions.

   Registration matters for source maps: an upload for a release Spool has not seen is refused (409) until the release is registered or an earlier event has created it, and a map is used for a frame only on an exact release, build, debug ID and checksum match. Register and upload before publishing so the first events resolve to original source. A project can opt in to **Registered sequence only** in Settings. Then an event with no `release` is refused with `missing_release_register_required`, and a release or build that is not registered is refused with `unregistered_release_or_build`. Both are counted in project outcomes and returned with the registration path.
3. Create a project **deploy** key. It can only POST release registration and source maps to its project. It cannot read issues, ingest, change triage/rules/origins/settings/grants, create projects, export/import, or access another project. Put it in a CI environment variable, not application source or browser configuration.
4. For JavaScript, build with flat Source Map V3 and source contents, then inject/upload before publishing application bytes. The Spool CLI uses the key by environment **name** and prints only upload counts:

   ```sh
   npx spool-sourcemaps --endpoint https://spool.example --project web \
     --release web@1.2.0 --build build-42 --key-env SPOOL_DEPLOY_KEY dist/app.js
   ```

   Each bundle requires an adjacent `.map`. This injects the standard Sentry debug registration after the bundle's directive prologue, preserves shebangs and strict/sloppy execution, and adjusts generated line/column mappings with matching `debug_id` metadata. Existing matching identities are reused, identical API retries are idempotent, and conflicting map content or release/build identities reject.

   The prepared-map picker on **Releases** accepts flat V3 maps up to 4 MiB per file, and the published npm SDK 0.1.0 CLI only flat V3 maps up to 256 KiB. The upload service and current checkout CLI accept flat or indexed V3 maps up to 4 MiB per file. There is no lifetime map count. All uploads respect the optional project artifact-storage byte cap.

   The CLI and the Rollup/Vite build plugin ship in Spool's SDK package, `@just-every/spool` (`npm install --save-dev @just-every/spool`). The plugin is server-side CI tooling:

   ```js
   import { spoolSourceMaps } from '@just-every/spool/vite';
   export default {
     build: { sourcemap: true },
     plugins: [spoolSourceMaps({ endpoint: 'https://spool.example', project: 'web',
       release: 'web@1.2.0', build: 'build-42', keyEnv: 'SPOOL_DEPLOY_KEY' })],
   };
   ```

   A failed registration or upload fails the build. The deploy secret is never injected. The CLI/plugin are Spool tooling; they do not implement Sentry's artifact-bundle upload API. Do not mix injectors on the same bundle.
5. Change only the DSN in the existing SDK initialization. Preserve your release, dist, environment and default integrations:

   ```js
   Sentry.init({ dsn: deploymentDsn, release: 'web@1.2.0', dist: 'build-42' });
   ```

6. Trigger a real exception from the deployed/minified app on its own origin. Open the Spool issue, inspect its original path/line/column and compare it to source. Node applications must await `Sentry.flush()` before exiting. An SDK flush confirms transport handling, not acceptance; verify the owner issue packet and outcomes. Under the opt-in **Registered sequence only** rule, a refused release shows a reason and Register link in Spool, and registering does not retroactively admit the refused event: reproduce an actual exception after registration.

Keep the SDK's former DSN available for reversal. Reverting configuration is separate from undoing imported history and does not move events captured after the switch back to Sentry. [Going back](#going-back) does.

## Going back

You can return to Sentry and take the errors Spool received with you.

**Both side by side.** While you are deciding, let the app report to both, and there is nothing to take back. Sentry's browser SDK does it with one option. In Node.js, import `makeMultiplexedTransport` from `@sentry/core`, in the version your SDK uses, and pass it `Sentry.makeNodeTransport`:

```js
Sentry.init({ dsn: sentryDsn, release: 'web@1.2.0', dist: 'build-42',
  transport: Sentry.makeMultiplexedTransport(Sentry.makeFetchTransport, () => [sentryDsn, spoolDsn]) });
```

With another SDK, switch one app at a time.

**The steps.**

1. Put the former DSN back and release the app. From that version on, new errors go to Sentry.
2. In Sentry, pause the project's alert rules, because old errors arrive there as new ones. Upload the source maps of the releases you used meanwhile: stacks are sent as the app reported them.
3. Ask your agent to call `spool.occurrences.export` with the project and `since`, the moment you switched. Save each answer as a file, and pass `next` as `cursor` until it is null. Send each file with `SENTRY_DSN` set to the former DSN:

   ```js
   // send.mjs, run as: node send.mjs page-1.json
   import { readFile } from 'node:fs/promises';
   const dsn = new URL(process.env.SENTRY_DSN), { events } = JSON.parse(await readFile(process.argv[2], 'utf8'));
   await Promise.all(events.map(async ({ event }) => {
     const envelope = [{ event_id: event.event_id }, { type: 'event' }, event].map(part => JSON.stringify(part)).join('\n');
     const answer = await fetch(`${dsn.origin}/api${dsn.pathname}/envelope/?sentry_key=${dsn.username}&sentry_version=7`, { method: 'POST', body: envelope });
     console.log(event.event_id, answer.ok ? 'taken' : `refused: HTTP ${answer.status}`);
     if (!answer.ok) process.exitCode = 1;
   }));
   ```

   Send refused events again later. A 429 means Sentry's rate limit or quota: each event counts toward your plan.
4. Compare `total` with what Sentry shows. Then set each issue's state and owner and copy its notes in Sentry, because its intake takes none of them. `issues` lists them. Search Sentry for the tag, such as `spool.issue:CHECKOUT-1A`, to find the issue. Sentry groups by its own rules, so one issue here can be several there.
5. Switch the alert rules on again.

**Until when.** Spool deletes errors by age, after 90 days unless you chose fewer in **Settings → Retention windows**. `kept` in the answer gives the window and the oldest error still here. Sentry keeps an event's date only within its own retention for your plan. It dates an older event on the day you send it.

**Installed copies go on reporting here.** A version that holds the Spool DSN keeps sending to Spool after you go back. Keep this installation running for as long as you support that version, and repeat step 3 with `since` set to the last `received` you have. Leave out each `id` you already sent.

For a buffered error, `received` is when Spool first accepted it. `reportedAt` is the unverified client time in Unix milliseconds, or `null` if unknown. The exported `event.timestamp` uses that client time in seconds when available. Otherwise it uses receipt time for compatibility. Keep the row alongside the event to preserve that distinction.

**What Spool cannot give back.**

- It never kept request bodies, cookies and environment, attachments, replays, traces or logs. `trimmed` names what else was left out of one error.
- What your privacy rules masked stays masked.
- Errors that a filter, a limit or a full quota turned away were only counted.
- An agent is not told who the user was. What your user identity policy kept is in the owner's [private archive](USER-IDENTITY.md).
- History you imported from Sentry is not in the answer. Sentry has it.

## Replace a Sentry Loader Script tag

Replace `js.sentry-cdn.com/<key>.min.js` with Spool's own `/sdk/<public-ingest-key>.min.js` tag. Use the Spool capture key, not a Sentry key. In **Settings → Projects & keys → Details**, select the SDK version Spool actually ships and carry over the site's tracing, replay and feedback settings; their Spool defaults are off. [Browser loader setup](capture.md#use-a-browser-loader-tag) documents lazy loading, both load hooks, `forceLoad`, eager loading and release/dist initialization. The SDK is bundled with Spool and makes no automatic CDN request. Unknown, disabled and revoked loader keys reveal no script or DSN; intake keeps the existing allowed-origin policy.

The loader acceptance is account-free. The real organization's loader-key/settings inventory and replacement tags remain the blocked MIG-001 migration duty (ct carve approved 23 October 2026: SDK-023's stated loader acceptance is its DONE bar). No real provider call, device or consent was used.

## Runtime qualification

Each runtime below runs one real, unmodified Sentry SDK program in Verify: first against a plain reference collector, which records every envelope item the SDK itself produced, then against Spool with only the DSN changed. Both runs set the standard `SENTRY_RELEASE` and `SENTRY_DIST` variables. Each program starts a transaction with a span, writes a structured log, adds an attachment, tracks a session where its SDK offers one, captures a handled exception (the SDK-012 server fixtures also exercise cause chains where supported), a message that it discards, and (the eight server programs except Rust) a cron check-in, flushes, crashes through the SDK's own unhandled-error path, and is started again. The journey then reconciles Spool's public API with what the SDK sent: every error is a persisted occurrence (the restarted process groups into the same issue), the crash is stored as unhandled, the release and dist equal what the SDK sent and the release is created automatically, the handled issue opens in the app at 1440 and 390, and the project outcomes equal the SDK's own item counts (accepted errors, `feedback_accepted`, `client_discarded:<category>:<reason>`, stored sessions and transaction timing summaries, and `sentry_unsupported_<category>` for other unsupported telemetry). A wrong key or an unreachable intake never fails the application.

| Runtime | SDK run | Unhandled path | Sessions | Also sent |
| --- | --- | --- | --- | --- |
| Node.js | @sentry/node 11.6.0 | default uncaught-exception integration | default session tracking | feedback API, client report, spans and logs; restart grouping; no-release/inferred-SHA intake and release-less counts/alerts |
| Python | sentry-sdk 2.72.0 | `excepthook` | application mode (`start_session`, `end_session`) | client report; no feedback API in this SDK |
| Go | sentry-go v0.50.0 | recovered panic, level `fatal` (`RecoverWithContext` sets no handled flag, `client.go:805`) | none: the module has no session API | client report |
| Java | io.sentry:sentry 8.61.0 | `UncaughtExceptionHandler` | `Sentry.startSession`, `Sentry.endSession` (release from `SENTRY_RELEASE` with external configuration on) | feedback attached to its issue; client report |
| Ruby | sentry-ruby 7.1.0 | Rack `CaptureExceptions` (Ruby has no global crash hook) | request mode, through the Rack middleware | no client report from this short process: `Sentry.close` forces the report flush (`lib/sentry-ruby.rb:303`) before it stops the worker (`:312`) that records the `before_send` discard (`lib/sentry/client.rb:252`); sending synchronously would deliver it, but then a refused or unreachable intake raises out of `Sentry.close` (`lib/sentry/transport.rb:188`) and fails the application |
| PHP | sentry/sentry 4.34.0 | the registered error and exception handlers | none: no session item type (`src/EventType.php`) | no client report: a `before_send` drop is only logged (`src/Client.php:354-366`), and the SDK never calls its `ClientReportAggregator` |
| .NET | Sentry 6.12.1 | `AppDomain` unhandled exception | `AutoSessionTracking` | feedback attached to its issue, client report |
| Rust | sentry 0.49.3 | panic integration | `auto_session_tracking` | client report; no check-in is sent (not exercised); native-style frames without file and line (SDK-002 symbolication) |
| Elixir | sentry 14.0.0, tracing through its OpenTelemetry packages | a crashing process, reported by the SDK's logger handler; the program attaches its cart in that process, since sentry 14.0.0 loses the crash report when the crashing process's caller holds an attachment (the handler passes the caller's context as capture options, `lib/sentry/logger_utils.ex:30`, which `lib/sentry/event.ex:196` refuses, and swallows the error, `lib/sentry/logger_handler.ex:475`) | none: no session option (`lib/sentry/config.ex`) | client report for a sampled-out message, sent on the SDK's 30-second timer (`lib/sentry/client_report/sender.ex:23`); a `before_send` exclusion records none (`lib/sentry/client.ex:102`); no exception cause in Elixir |

Real runs found and fixed four intake gaps, now covered by these journeys: sentry-go sends `exception` as a bare array, sentry-go sends client-report timestamps as RFC 3339 text, sentry-ruby labels its error events `type: "event"`, and sentry-elixir sends protocol version 5 in `X-Sentry-Auth`.

The Python journey also covers the inherited release and fidelity checks: an event with no release (no environment variable, not a git checkout) is accepted, creates no release and raises one new-issue alert that names no release; the SDK infers the release from a git checkout and Spool creates it; with both in one project the issue total keeps the release-less event while the release-scoped figures count it apart (the Releases screen and `noReleaseEvents`, `!has:release`), and the Releases and Alerts screens are read at 1440 and 390; an `ExceptionGroup` keeps every member; locals keep ordinary values and redact `password` and `api_key`; and a real Django request over WSGI keeps its URL, method and headers with the cookie removed and the secret query value masked. The Java journey sends a `Caused by` chain with a suppressed exception and keeps all three, each with its relation.

Browser JavaScript uses unmodified @sentry/browser 11.6.0 at 1440 and 390 with default integrations, sessions, tracing, logs, attachments, replay and the actual feedback widget. The same program runs against the reference collector and Spool; every item reconciles, handled and automatic failures group across reloads without duplicate occurrences, and the build-plugin map resolves the original line. Actual window hiding emits the SDK's client report, whose bounded reason and exact quantity are read from capture receipts before reloading. Unsupported telemetry is counted; its storage remains SDK-025. Node's matching qualification is `tests/sdk-runtimes.mjs node`; the browser journey is `tests/sentry-sdk.mjs`.

Electron now passes Q1–Q7 in push Verify `runtime (electron)`: a tiny main/renderer app is packaged with @electron/packager 20.3.0 into an unpacked Electron 45.0.0 directory and run under Linux Xvfb with @sentry/electron 8.3.0. Both processes capture handled and automatic unhandled errors; flush/relaunch keeps both handled groups without duplicate occurrences. Sessions, transactions, logs, attachments, renderer replay, feedback and SDK client reports all reconcile with the reference collector. Its public issue and diagnostics views are read at 1440 and 390. The same supported online `makeElectronTransport` is used for both collectors; `SentryMinidump` is explicitly disabled. Native minidumps, abnormal-session recovery and durable offline delivery are not claimed here. No Electron app runs on macOS.

Not run here: Unity, iOS, Android, React Native, Flutter and Kotlin Multiplatform (SDK-014 to SDK-019). The device runtimes need simulators, emulators or devices, and Unity a licence.

## Guided setup

`npx -p @just-every/spool spool-setup --dsn <project DSN> --dir <app>` detects the framework from the app's own manifests, prints the change as a patch that `git apply` accepts, and writes nothing. Add `--apply` to write exactly that patch, `--install` to run the package install (`--python` and `--spool-package` choose the interpreter and the Spool package spec), and `--no-test-event` to skip the test event. The test event goes through Spool's public intake before anything is printed as a patch or written, and counts as accepted only when the DSN's own host answers with Spool's receipt for it; a refusal, a redirect (never followed) or a host that is not Spool stops the command with nothing written. A DSN with a secret key (`key:secret@`) is refused without being printed or written, and so is one with spaces or control characters; only the canonical `key@host/number` form is written. A file or folder on a path the command writes that is a link (inside the project or out of it), a file to change that has another hard link, and a `DJANGO_SETTINGS_MODULE` that is not a dotted name of ASCII letters, digits and underscores each stop the command before anything is sent or written, and the dry run prints no patch for them (`git apply` likewise refuses a path through a symbolic link). Writing follows no link and changes no file in place: each folder is opened without following links and pinned as the working directory, each change is a new file renamed over its target once the target is checked against the plan (a new file must still be absent; a changed one must be the same single-link file with the same bytes; its permissions are kept), and around each rename the folders are checked to still be where the plan names them. Anything on those paths that changed after the command read the project (during the test event, say) stops it, and changes already made are undone; a change landing between the last check and the rename call itself is replaced, as with `git apply`. `--dir` itself may be a link: it is resolved once. The command needs no-follow file opens, so it runs on macOS, Linux and WSL2, not native Windows. Rerunning is idempotent.

- **Next.js** (app router): installs `@sentry/nextjs` and `@just-every/spool`, creates `instrumentation-client.js` (DSN, `tunnel: '/monitoring'`, optional release from `NEXT_PUBLIC_SPOOL_RELEASE`), the `app/monitoring/route.js` tunnel handler, `.env.local`, `next.config.mjs` and `spool-build.mjs`.
- **Django**: installs `sentry-sdk`, appends the `sentry_sdk.init` block to the settings module, `sentry-sdk` to `requirements.txt` and the DSN to `.env`.
- Express, React, FastAPI, Spring, Rails, Laravel and ASP.NET Core: the command names the framework and prints the setup steps below; it writes nothing.

Next.js setup writes `productionBrowserSourceMaps: true` and a production build command. If an existing Next config differs, merge that option into it as the reviewed output directs. Run `node --env-file=.env.local spool-build.mjs` in CI with `SPOOL_ENDPOINT`, `SPOOL_PROJECT`, `NEXT_PUBLIC_SPOOL_RELEASE`, `SPOOL_BUILD` and a project deploy grant in `SPOOL_DEPLOY_KEY`. The command builds with webpack, sets the SDK's dist to `SPOOL_BUILD`, and invokes the existing `spool-sourcemaps` command for application-route chunks. Next's shared framework/runtime chunks are outside this bounded upload; the current per-map and project artifact limits still apply. A missing grant or refused upload fails the command. Keep the grant in CI secrets, never in committed configuration. Django explicitly states that Python has no source maps to configure (G2 is the JavaScript-framework point).

## Browser capture past ad-blockers

Ad-blocker lists block the Sentry SDK's default ingest request (EasyPrivacy has `/?sentry_key=` and `/?sentry_version=`), and Sentry's Next.js `tunnelRoute` option only rewrites to `https://o<org>.ingest.sentry.io`, so it cannot carry events to Spool. Spool ships three tunnels for the SDK's standard `tunnel` option; change only that option to a same-origin path:

- Node and Express: `import { nodeTunnel } from '@just-every/spool/tunnel'; app.post('/monitoring', nodeTunnel({ dsn: process.env.SPOOL_DSN }))`. `spoolTunnel` is the same handler over a Fetch `Request`/`Response`.
- Next.js: `export const { POST } = spoolTunnelRoute({ dsn: process.env.SPOOL_DSN });` from `@just-every/spool/next`, in `app/monitoring/route.js`.
- Python: [`packages/tunnel-python/spool_tunnel.py`](../packages/tunnel-python/README.md), a standard-library WSGI app and `forward()` function.

Each tunnel reads the envelope's DSN header and forwards only when it names a DSN the tunnel was configured with; another key, host or project is refused (403) and nothing is forwarded. It forwards the browser's `Origin`, `Referer` and `User-Agent`, so Spool's allowed origins and inbound filters still decide, returns Spool's `X-Sentry-Rate-Limits`, and forwards the client address as `X-Forwarded-For`. Spool does not yet honour a forwarded address from a trusted tunnel (SDK-008), so events carry the tunnel server's own address until it does. A tunnel never follows a redirect: an upstream 3xx is answered with 502 and nothing reaches the host it names. Only `POST` is accepted (anything else is 405, and an abandoned upload ends that request, not the server), and the 1 MiB envelope limit is enforced while the body is read and again while it is inflated, so a small gzip body that expands far past the limit is refused (413) without being expanded. The `tunnel-flow` journey runs a real `@sentry/browser` page and a fresh Next.js app (`next build`, `next start`) under the EasyPrivacy Sentry rules in the Ghostery blocking engine; this is an engine and an excerpt of the list, not a browser extension.

## Framework setup

The runtime SDK underneath each framework is the one qualified above. Change only the DSN and read it from the environment (`SPOOL_DSN`):

- **React/Next.js**: `spool-setup`, above. React without Next: `Sentry.init({ dsn, tunnel })` from `@sentry/react` before rendering.
- **Express**: `@sentry/node`; call `Sentry.init({ dsn: process.env.SPOOL_DSN })` from a file you import first, then `Sentry.setupExpressErrorHandler(app)` after your routes.
- **Django / FastAPI**: `sentry_sdk.init(dsn=os.environ["SPOOL_DSN"])` before the app is created; the Django, FastAPI and Starlette integrations are defaults. Django request data is run through a real WSGI request above.
- **Spring**: `io.sentry:sentry-spring-boot-starter-jakarta` with `sentry.dsn=${SPOOL_DSN}`.
- **Rails**: `sentry-ruby` and `sentry-rails`, `config.dsn = ENV["SPOOL_DSN"]` in an initializer.
- **Laravel**: `sentry/sentry-laravel`, `php artisan sentry:publish --dsn=$SPOOL_DSN`.
- **ASP.NET Core**: the `Sentry.AspNetCore` package and `UseSentry(o => o.Dsn = ...)`.

Only Next.js and Django are run through their framework here; the others rely on the qualified runtime SDK and the framework integration the SDK's own documentation names.

## Export format and scope

There is no universal Sentry organization JSON export assumed by this importer. The input is an **owner-generated** `spool-sentry-org-export` version 1 bundle of exact paginated API response objects. The local file holds organization ID/slug/region (`us`, `de`, or `self-hosted`), the requested start/end window, declared omissions, and collections for projects, releases, issues and selected event details. All selected pages must form a cursor chain ending in `nextCursor: null`.

An owner with appropriate Sentry read permissions generates it from the official APIs:

- [List organization projects](https://docs.sentry.io/api/organizations/list-an-organizations-projects/).
- [List organization releases](https://docs.sentry.io/api/releases/list-an-organizations-releases/).
- [List project issues](https://docs.sentry.io/api/events/list-a-projects-issues/). Explicitly request all intended states; the default unresolved query is not all history. Follow every pagination cursor in the intended time window.
- [Retrieve event details](https://docs.sentry.io/api/events/retrieve-an-event-for-a-project/). Supply the intended issue events; an issue summary's total count is not an event export. Record any sampling, inaccessible/deleted events, retention gaps and partial windows under `omissions`.

No token is requested by Spool's importer and no provider is called. Owner-generated bundles must not contain authentication headers, token fields or credential-bearing URLs. Base import-kit rejects these structured credentials. Other confidential source values may remain in exact private originals; restrict the export file accordingly.

```json
{
  "format": "spool-sentry-org-export",
  "version": 1,
  "organization": { "id": "123", "slug": "example", "region": "us" },
  "window": { "start": "2026-01-01T00:00:00Z", "end": "2026-02-01T00:00:00Z" },
  "collections": [
    { "kind": "projects", "project": null,
      "pages": [{ "cursor": null, "nextCursor": null, "response": [] }] },
    { "kind": "releases", "project": null,
      "pages": [{ "cursor": null, "nextCursor": null, "response": [] }] },
    { "kind": "issues", "project": "web",
      "pages": [{ "cursor": null, "nextCursor": null, "response": [] }] },
    { "kind": "events", "project": "web",
      "pages": [{ "cursor": null, "nextCursor": null, "response": [] }] }
  ],
  "omissions": ["Describe selected events, omitted features and source retention here."]
}
```

Preserve API objects verbatim in `response`. Projects need `id`, `slug`, `name`, `dateCreated`. Releases need `version`, `dateCreated`, `projects[].slug`. Issues need `id`, `title`, `status`, `firstSeen`, `lastSeen`. Event details need `eventID`, `groupID`, `dateCreated`/`dateReceived` and `entries`. An exception event keeps its last exception and the stack Sentry shows for it: the processed (source-mapped) `stacktrace`, not the `rawStacktrace` Sentry received (the API's `lineNo`, `colNo`, `absPath` fields, not SDK wire fields); one with no stack is kept without frames. The event keeps Sentry's `platform`, and a frame from a platform other than JavaScript is located by its file and line without a column, as Sentry shows a PHP frame. An event with no exception (a message, a CSP report and the like) is kept as its message: its `message` entry, else its `message`, else its `title`. An event naming a release the export does not import (absent or refused) is kept with no release, as native intake keeps one it cannot register, and the plan says so. An issue title over Spool's 200 characters is shortened to 199 characters and an ellipsis (control characters become spaces); its full title stays in the import's private source record. Raw stacks are preferred. If only a symbolicated stack was exported, the native diagnostic explicitly records that limitation. Source maps are not recovered from those stacks; upload available original deployment maps separately.

The importer bounds one uploaded file to 2 MiB, 1,000 source records and 100 collections/pages per collection; a larger export arrives in parts (below). Unsupported collections and fields remain explicitly accounted for as omissions; invalid supported records are shown as rejections. Duplicates with identical source identities collapse; conflicting duplicates fail. Review every rejection before applying.

Imported projects receive deterministic namespaced IDs and no credentials. Vendor issue IDs remain in import provenance; imported vendor groups do not claim equivalence to Spool's generated-frame grouping. When a live error matches a captured event, its native issue continues the imported one and links to it; the two counts stay separate. See [Move in from Sentry](SENTRY-MOVE-IN.md). Counts represent the exported/admitted historical event subset. History is inert: no alert, webhook, email, ingest grant, session or live admission is created. Native issue state can be triaged after import. Existing unrelated projects remain unchanged.

## Review, apply, inspect and undo

The importer runs through Spool's one import door, Base import-kit's pipeline at `POST /api/operator/import/{uploads,plan,apply,status,reconcile,undo}`: upload, plan, reviewed fingerprint, apply, reconcile and undo. Business uses the same door with signed grants (below), and both share one history and undo. The door needs the current owner session, the exact app `Origin` and an `X-Import-Source` header naming the namespace `sentry-org:<organization slug>`; the bundle must belong to that organization. Agent, ingest and deploy keys are refused. Set an owner session cookie in a local environment variable through your existing owner session; do not paste it in shell commands or reports.

```sh
node scripts/sentry-import.mjs dry-run --endpoint https://spool.example \
  --session-env SPOOL_OWNER_SESSION --file ./organization.json

node scripts/sentry-import.mjs apply --endpoint https://spool.example \
  --session-env SPOOL_OWNER_SESSION --organization example \
  --plan PLAN_ID --fingerprint REVIEWED_FINGERPRINT

node scripts/sentry-import.mjs reconcile --endpoint https://spool.example \
  --session-env SPOOL_OWNER_SESSION --organization example --plan PLAN_ID

node scripts/sentry-import.mjs undo --endpoint https://spool.example \
  --session-env SPOOL_OWNER_SESSION --organization example --plan PLAN_ID
```

Dry run uploads the exact bytes in SHA-256-checked 64 KiB chunks and returns the plan: its fingerprint, counts, rejected records with reasons, and differences against the organization's previous import. It writes no native records. Apply needs the plan ID and the exact reviewed fingerprint; it repeats bounded requests until the server reports the job `completed`, and repeating it answers the same job. `status` reads the job; `reconcile` re-derives every source ID's disposition (present, explained with its reason, kept as edited here, or mismatched when its row is missing) and the native counts, revisions and values from Spool's data. A newer bundle of an imported organization is a catch-up: add `--catchup` to the dry run; unchanged records stay, changed records it created are proposed as guarded replacements, issues people here decided about are listed under `kept` and [stay as edited here](SENTRY-MOVE-IN.md#what-a-newer-import-changes), and records gone at source are only listed. One bundle's historical events keep one set of occurrence identities; a different bundle gives fresh ones. Apply and undo check the current owner session in the same SQL transaction as native rows and the Base journal. Undo runs newest import first, in reverse dependency order. Exact full-row fences catch native edits even when a revision number was not advanced; a conflict stops reversal and preserves edits. Restore the conflicting row deliberately or keep the import; never bypass the guard. Settings → **Business imports** lists every import ("approved by" for the owner's own, "approved via Business by" for Business) with an Undo.

The current CLI follows the import door's pages and prints one complete result.
Direct callers of the JSON API should continue a plan's `differences.gone` with
`{planId,goneCursor}` at the plan route while a cursor is present. The summary
counts all omitted keys from the start. For reconcile, send `{planId,cursor}`
to the reconcile route to get the next page. Add the counts and concatenate
source dispositions across pages of the same plan and fingerprint. If a newer
plan supersedes that head, reconcile the newer plan instead.


Review the Sentry alert proposals in **Settings → Data → Business imports** and choose **Create these rules** when you are ready. Only the installation owner can run the importer, send an imported roster's invitations or approve imported rules, and no screen uploads a bundle: the importer is reachable only by a script with the owner's session (`scripts/sentry-import.mjs`), or by signed Business grants if the owner turns that door on. Importing creates no people, mail or rules; the owner chooses each invitation (**Settings → Organization → Members → Imported roster and ownership**) and approves the rules. A complete rule is on as soon as it is created. Rules that need users or sessions wait for matching data. A rule with an unbound destination or an unsupported condition stays disabled, and the receipt names the destination or the source field to review. Trigger dates are retained as source history.

The uploaded bytes and each plan's snapshot stay private to this installation, separate from scrubbed issue packets. Project event retention does not erase them. Native owner archives include scrubbed historical rows and source identity metadata but deliberately exclude the import door and Base import journal; undo and reconciliation remain on the installation that holds them. Keep the export file itself confidential; deleting a native event is not erasure of its original export. This release has no automatic source-journal expiry.

Jobs created by the owner-session importer before the import door keep their journal: `read`, `resume`, `undo` and `originals --output FILE` take `--organization` and `--job` for them (the CLI refuses overwriting an existing originals file). New imports always run through the door.

Source references: [envelope framing](https://develop.sentry.dev/sdk/foundations/envelopes/), [transport authentication](https://develop.sentry.dev/sdk/foundations/transport/authentication/), [11.6.0 SDK URL construction](https://github.com/getsentry/sentry-javascript/blob/11.6.0/packages/core/src/api.ts), [11.6.0 debug metadata](https://github.com/getsentry/sentry-javascript/blob/11.6.0/packages/core/src/utils/prepareEvent.ts).

The exact prior-inventory Base JSONL formats (before and immediately after occurrence identities) uses the same 16 MiB compatibility bound as native v1/v2 files. Its original integrity is verified before normalization, and source identity, epoch and permanent erasure journal are retained. Current complete Base archives continue to stream without that whole-file compatibility bound.

See [supported languages](SUPPORTED-LANGUAGES.md) for the exact native/Sentry Python and Go grammars, limits, repository path mapping, privacy and unavailable symbolication.

## Optional Business import door

A signed Business pairing and approved policy enable imports when the installation has no saved choice. Use **Settings → Data → Business imports** to change that choice. The door uses the installation's owner-claim issuer, installation ID, app origin and public keys. Without those bindings (`RER_OWNER_CLAIM_*`), Settings reports that trust configuration is required. `rer deploy` does not declare them for
a self-hosted installation, so there Business grants stay unavailable; the
owner's importer above uses the same door without them.

An installation RER provisions for a Business plan the owner approved also
carries `RER_IMPORT_DOOR=on`. There the owner's first claim opens the door
(Base's `enableDoorAtFirstClaim`), and every later claim answer, sign-in and
owner import repeats the same call, which only creates the settings row while
none exists. A saved Off choice takes precedence over pairing and provisioning.
`rer deploy` never sets the variable. In a linked installation the link itself opens
imports and [the switch on Agents](AGENT-DOOR.md#turn-agents-imports-off) decides.
Disabling the door immediately stops new Business imports; the progress and undo of
earlier ones stay open. `RER_IMPORT_DOOR=off` closes them all. **Revoke key** permanently revokes a signing key for this door, including
otherwise valid unexpired grants; rotate to a new key ID to restore access.

Spool vendors Base's import-kit door from `rer-v0.2.72`, byte for byte with no
local divergence; a multi-megabyte export's first apply creates its job in
bounded staged steps and may answer a still `queued` job. Its
[grant and HTTP contract](../src/modules/import-kit/src/door/README.md) covers
`POST /api/rer/import/{uploads,plan,apply,status,reconcile,undo,archive,restore-check}`. A grant's
namespace must be `sentry-org:<organization slug>`, `sentry` (the namespace
RER's Business export names, one per installation; a later bundle there is a
catch-up of the earlier one), or a namespace an earlier import already holds;
any other namespace is refused with 403 `unknown_import_source` before anything
is written. The upload is the same
owner-generated Sentry organization bundle documented above, chunked with
SHA-256 checks. The parser retains Spool's 2 MiB / 1,000-record limits and
uses the existing native Sentry mapping. Planning retains private upload/review
custody and makes no native project, release, issue or event writes. Apply needs
the exact reviewed fingerprint and the signed owner's approval record. A bounded
catch-up under a standing approval still stops as a whole with
`native_or_mapping_conflict` when it would leave a record as edited here; preview
and apply that one as the owner.

Reconciliation checks the exported/admitted historical subset against the bundle
manifest and its omissions, with source-ID dispositions and server-derived native
counts, revisions and values. It makes no completeness claim against Sentry's
vendor totals. Imports stay inert: no credentials or alert deliveries are created.

The same settings row lists each real import with **approved via Business by
<owner> at <time>, fingerprint <x>** (the owner's own imports read **approved
by**). Its owner-session Undo remains available
with Business disabled or its grant key revoked. Undo protects native edits and
reverses the newest snapshot first. Original bytes remain private to this Spool
installation. Project erasure also withdraws affected door upload/plan snapshots
and tool archives alongside import-kit originals, including an archive kept in
Business's own `sentry` namespace, which it finds by the projects the
archive's own bytes name; other native projects remain intact.

When Business switches Sentry off, it uploads the final export and calls the
door's `archive` grant action: Spool keeps the exact bytes in its own D1 as
`business-archive/<tool>/<takenAt>` (migration `0056_import_door_archives.sql`),
and `restore-check` parses them again with the Sentry reader and mapping with no
native write. The owner-session importer answers both 404.

### Cutover read

`POST /api/rer/cutover-status` with `{"since": "<ISO time>"}` is Business's
read for the DSN switch and its difference report. It answers
`{events_since, last_event_at, created_since: {issues, events}}`: the events
Spool's ingest received since `since` (imported Sentry history never counts),
the newest received event's time, and the issues and events created in Spool
rather than imported since then. It returns counts and a time only, never a
project, issue, title, payload, name, email or key, and writes nothing. It needs
an RER-signed grant of action `cutover-status` for this installation under the
owner-claim key ring (Base's `verifyRerGrant`). Without that trust it answers
404; without a grant 401; another action, an expired grant, another
installation, owner or audience, a wrong key, or a key revoked under **Revoke
key** 403; a malformed body 400; any method but POST 405.

The owner’s agent can admit reviewed active Sentry members to the native directory without invitations. Admission sends no mail and issues no credentials. Each newly admitted member uses ordinary native sign-in on their next visit. The file import remains inert for sign-in authority. A capture labelled with its requester can carry that person’s issue subscriptions. See the [agent move-in procedure](../tools/sentry-move-in.md).

## Generate a documented-schema import fixture

No Sentry account is needed for this synthetic experiment. From the checkout:

```sh
node scripts/fixtures/sentry-organization.mjs /tmp/spool-sentry-baseline baseline
node scripts/fixtures/sentry-organization.mjs /tmp/spool-sentry-scaled scaled
```

Each directory contains a deterministic `capture.json`, sanitized `bundle.json`,
page/byte/redaction `receipt.json` and public `documentation.json` links. The
baseline has eight issues/events; scaled has 260 of each, exceeding the former
500-record limit. Both include projects, keys, issues, event details, releases,
workflows/detectors, singleton ownership and members/teams. The wrapper is Spool's
format, not a universal native Sentry export. Response objects use the linked
Sentry `/api/0/` schemas. Events use singleton event detail responses, not SDK wire
JSON or list summaries. Ownership gets a project-scoped singleton identity and
needs no invented provider ID. Lists retain complete `Link` acquisition chains,
including an empty terminal page and overlapping equal issue rows. Issue lists
request every state (`query=`), avoiding Sentry's default unresolved subset.

For a subset, [choose projects locally](../tools/sentry-move-in.md#choose-projects-for-issue-and-event-history)
before any preview or archive. The command below exports **all projects** from
an authorized offline response file.

```sh
node scripts/sentry-export.mjs CAPTURE.json BUNDLE_DIR RECEIPT.json [--part-bytes 262144]
```

It writes `BUNDLE_DIR/part-001.json` and on (the directory must not exist). An
export within `--part-bytes` (default 256 KiB, at most 2 MiB) is one part, the
whole bundle. A larger one is cut into self-contained parts: each holds the
organization's projects and releases, each issue travels with its own events,
the people, keys, ownership and alert collections go in the first; no part
exceeds 1,000 records (an organization whose projects and releases alone
exceed that is refused with `part_record_limit`), and every
part names the whole export's SHA-256 (the receipt keeps its capture inventory
and each part's size and digest) and every release's distributions across it.
Each part plans in one bounded request, so no plan needs a raised Worker CPU
limit. Import the first part as the import (or, over an earlier import of the
organization, as a catch-up) and every later part as a catch-up, one plan and
apply at a time:

```sh
first=--catchup   # leave empty when the organization has no import yet
for part in BUNDLE_DIR/part-*.json; do
  node scripts/sentry-import.mjs dry-run $first --endpoint https://spool.example \
    --session-env SPOOL_OWNER_SESSION --file "$part" > "$part.plan" || break
  node scripts/sentry-import.mjs apply --endpoint https://spool.example \
    --session-env SPOOL_OWNER_SESSION --organization example \
    --plan "$(node -p "require('./$part.plan').planId")" \
    --fingerprint "$(node -p "require('./$part.plan').fingerprint")" || break
  first=--catchup
done
```

Review each `.plan` file's `rejected` list, and `kept` for the records that
stay as edited here. A later part lists the earlier
parts' records under `gone`: they are absent from that part, never deleted.
Each record names the mapping version that reads it, so after a mapping change
the next catch-up plans every record once more (unchanged native rows are
rewritten to the same values; rows people decided about in Spool stay and are
listed under `kept`) and a repeat of the same part is a zero-change plan.
Undo runs newest plan first: undo each part's plan from the last to the first
to remove the whole import.

This command never calls Sentry. It checks endpoints, page chains and collection
scope, refuses truncated/cross-origin links and strips credentials before any
upload can be constructed. Repeated removed values are redacted across every response page, including encoded forms;
a credential reflected in a field name refuses the capture. Keep capture files private: only sanitized bundles reach the import
door, and only the path/count report belongs in shared evidence. Credential
refusal and exact owner/project authority checks remain in the existing door.
Use the existing `scripts/sentry-import.mjs dry-run --file BUNDLE_DIR/part-001.json` owner path
with its documented endpoint and session environment options, review the returned
fingerprint, then explicitly apply. Owner reads expose the accounting described
in [IMPORT-READS.md](IMPORT-READS.md).

These fixtures qualify inventory and loss accounting only. No native invitations,
source key activation, live alerts or replacement loader script are created.
Other MIG-001 collections, richer event fidelity, arbitrary-size migration,
full Sentry API/Terraform compatibility, real-account dual run and cutover remain
unproved. The existing public door and product release status are unchanged.

Signed: Run Edit Run fleet, 17 November 2026.

## What the importer does with alert rules

Spool retains Sentry alert definitions in the private source journal for review. Checked on Spool 0.7.27 with a ten-rule issue-alert export, the dry run reported `unmapped: 7`. That count is source records with a part Spool does not carry over (here six rules and the manifest); it is not a count of dropped rules. All ten rules were kept as proposals, and **Create these rules** created all ten as native rules that are disabled, each reading “Needs a destination”.

What is imported: new issue, regression and reappeared conditions, event-count and distinct-user frequency conditions with their window, tag and level filters, the environment, and the action frequency. A count condition “more than 10” becomes a native count of 11, because a native count rule fires at or above its number (a distinct-users rule fires above it). What is not imported: issue-owner recipients (Sentry's default action) keep the rule disabled, percent-change and high-priority conditions are named as unsupported, and no Slack, PagerDuty, Opsgenie, webhook, member or team destination is bound until the owner binds one; a member target is refused while that member is still only invited. A rule with no id or a name over 100 characters is rejected, and the plan's rejected list names it. Rules that are not supported stay as disabled native rules the owner can edit in Alerts → Rules. This describes issue alert rules; metric alerts, workflows and monitors take the same review and approval but were not part of that check.

After apply, the receipt and history report how many source definitions produced no proposal (“Rule definition not carried over”) and how many are pending, created or refused.

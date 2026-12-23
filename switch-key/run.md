# The switch-key examination

An invented company, Pennywhistle Bookings, and one month of its errors: what its old service did, and what the built Spool really does with the same events. It marks a dry run, the feature that tells an owner in advance what Spool would have done.

## Give this to the dry run

- `history/main/plain.json`: the events in neutral JSON, with what people did (`actions`), releases, and the notices the old service sent (`oldNotices`). `happenedAt` is when, `receivedAt` is when it arrived. A row with `repeat` is one kept sample of `count` events over `overSeconds`.
- `history/main/sentry/`: the same month as Sentry gives it out. `issues.json` holds the answers of "Retrieve an Issue", `events.json` those of "Retrieve an Event for a Project", `errors.csv` is Explore > Errors > Export CSV.
- `history/nearly-empty/`: the same two forms with two events.
- `history/broken/`: a CSV and a line-by-line JSON with missing columns, empty cells, a repeated row, a time without a zone and a last line cut off.
- `setup.json`: people, projects, rules, channels, rota, quiet hours, what is not connected, and the old service's own rules.

**Never show it `cases/`, `truth.json`, `REPORT.md` or this folder's history in git.** They hold the answers.

## Run it on another commit

With the commit checked out and this folder in it (`git checkout cloud/sim-swkey-spool-1 -- switch-key`):

```
sh switch-key/run.sh
```

It installs, builds, lives the three histories through the build side by side, and compares with `truth.json`. Exit 0 means the same on every row, 1 lists what changed. It needs Node and pnpm as the repository pins them, Linux and `cc`. The living takes about two minutes, most of it the 10,000 events. `sh switch-key/run.sh --write` makes the new result the truth; read the `better` and `why` of each changed row again afterwards, because those are written by hand in `cases/`.

To load only the setting into a Spool, call `loadSetup` in `lib/load-setup.mjs`: it uses the owner's own pages and doors, never the database.

## Mark a dry run

```
node switch-key/compare.mjs answer.json
```

The form of `answer.json` is at the top of `compare.mjs`. It checks grouping, what was kept or refused, who was told, when and by which channel, and which service was better. A mistake in Spool's favour is marked `FLATTERS SPOOL`: count those first. Where a person must judge, the row's `accept` and `wrong` say what to take and what not.

## How the truth was measured

- The Worker is the emitted `dist/server`, unchanged, on local stores, with its real sign-in, capture, rules, cron and mail code.
- `lib/clock.c` moves the wall clock of the Worker and its database together. The clock stands still during a step, so a delay in the answers is Spool's decision, never the machine's speed.
- Stand-ins exist only outside Spool (`lib/edge.mjs`): the mail provider's address, Slack's address and the pager's. The rota lives at the pager, because Spool has none.
- The cron runs each minute for six minutes after every event and every twenty minutes otherwise.
- Rows with `"source": "reading"` could not be driven; the row says why.
- The old side is told, not measured: `lib/old-service.mjs` follows Sentry's documented rules.

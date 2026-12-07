# Move in from Sentry

Use this installation’s Business agent to stage, preview, apply, reconcile, replay or undo a Sentry move. Your Business policy governs the work. Importing a retained event does not trigger an alert. Importing people sends no invitation or email.

## Get the source

In Sentry, open **Explore → Errors → Export CSV**. Select individual events and include `id`, `issue`, `project`, `timestamp` and `title`. You can include `environment`, `release` and `level`. Save the original CSV. Use your Sentry organization slug when you open the preview. See [Sentry Errors, Export CSV](https://docs.sentry.io/product/errors/#export-csv).

The CSV has the selected event rows. Spool groups them by the Sentry short ID and keeps the event IDs, timestamps and messages. Counts and dates cover those rows. Imported CSV issues start open because that export omits triage status. Release labels remain in source custody when a native release definition is unavailable. Sentry exports people and team relationships through separate organization API endpoints. The [Sentry API capture guide](https://github.com/just-every/run-spool/blob/main/tools/sentry-move-in.md) covers a detailed move with the roster, releases and issue history. Use the API capture for a project whose history you want to reconcile with the Sentry API.

## Run from the Spool checkout

On the paired Business computer, call `rer business call app.access --seed spool --installation-id "$INSTALLATION" --scopes '["spool:import"]' --json`. Read the returned access token into the private environment variable `SPOOL_IMPORT_TOKEN`. Send it only to the origin returned for your installation. Keep access tokens and exports in the company’s private workspace.

For a CSV move, set `SPOOL` to that origin and `ORG` to the source slug. Set `FILE` to the downloaded CSV. Use mode 0600 for the preview file if you save it.

```sh
umask 077
node scripts/sentry-import.mjs dry-run --endpoint "$SPOOL" --agent-token-env SPOOL_IMPORT_TOKEN \
  --format csv --organization "$ORG" --file "$FILE" > preview.json
```

Read the preview’s rejected rows and omissions. Take `PLAN` and `FINGERPRINT` from that preview. Apply and reconcile with the same source and identity. Repeating apply resumes or returns the same job.

```sh
node scripts/sentry-import.mjs apply --endpoint "$SPOOL" --agent-token-env SPOOL_IMPORT_TOKEN \
  --format csv --organization "$ORG" --plan "$PLAN" --fingerprint "$FINGERPRINT"
node scripts/sentry-import.mjs reconcile --endpoint "$SPOOL" --agent-token-env SPOOL_IMPORT_TOKEN \
  --format csv --organization "$ORG" --plan "$PLAN"
```

To undo, call the same script with `undo`, the same origin, source format, organization and plan, and a current agent token. Undo checks native data before removing imported rows. Changes to live data or membership can prevent reversal. For the organization API capture, use the same commands with `--format json`. A completed roster appears in **Settings → Members**. Active directory members use normal Spool sign-in on their next visit. Pending, expired, inactive, suspended and identity-restricted people are visible under **Imported roster and ownership**. The company’s existing owner stays in place.

## Delegated history under a lasting Business policy

For a qualified installation, configure the read-only Sentry credential in
`SPOOL_SENTRY_READ_TOKEN`. Set the private `SPOOL_SENTRY_READ_SOURCE` binding
to a JSON object with the Business ID (`business`), installation ID
(`installation`), Sentry organization slug (`organization`), organization
ID string (`organizationId`) and Sentry region (`region`, `us` or `de`).

Preserve each uploaded part through the separate signed archive action before
planning. Keep the original Business grant, source namespace, plan ID and
reviewed fingerprint for Apply, reconcile and Undo. Spool re-reads the
incumbent source and checks the installation archive on Apply, Undo and resume.
Changing the source, editing native records, withdrawing the grant or losing
the independent copy holds recovery.

Eligible people enter the native directory. Representable alert definitions
are created disabled, with their delivery actions preserved in the proposal.
Unsupported conditions and held memberships remain available for review.

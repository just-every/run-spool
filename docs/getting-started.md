# Getting started

Open a terminal on macOS or Linux, or inside WSL2 on Windows. Git is required. The installer supplies Node and pnpm.

<!-- rer:start -->
Copy the install command under **Run it yourself** on the [Run page](https://run-spool.com/run). It finds the latest stable release, clones it into `run-spool` and starts Spool.
<!-- rer:end -->

A first local start can take several minutes while rer installs dependencies and prepares Spool. `rer dev` prints progress every 20 seconds and shows how long it will wait. On a network that filters downloads, first have `github.com`, `runeditrun.com`, `registry.npmjs.org`, `nodejs.org` and `cdn.playwright.dev` allowed.

Open the private `RER_OPEN` link printed in your terminal and keep it private. Name this installation and create your first project. You can change the installation name later in **Settings → General** and your own name or email in **Settings → Members**.

To start Spool again, run `cd run-spool && ~/.local/bin/rer dev --host localhost`. To stop it, run `~/.local/bin/rer dev --stop`. Starting with Spool 0.7.18, on localhost choose **Settings → General → Local passkey → Add passkey** to enable passkey sign-in for the owner.

A copy on your computer collects and shows errors, with three limits:

- **Only this computer can reach it.** Errors from an app you run here arrive. Errors in your customers' browsers do not, until you [put Spool online](https://run-spool.com/docs/hosting).
- **It sends no email.** An alert rule can be on, but nobody is mailed. Look at **Issues**, or [put Spool online](https://run-spool.com/docs/hosting) to be told about new errors.
- **It must be running to receive errors.** It stops after 12 hours without activity and when the computer restarts, and does not start by itself: run the start command again. To keep it up longer, add `--idle-timeout` and a number of seconds to the start command, for example `--idle-timeout 2592000` for 30 days.

<details>
<summary>Details</summary>

## Choose your owner

For separate lifecycle steps, `~/.local/bin/rer install` installs the locked dependencies and `~/.local/bin/rer setup` prepares or preserves the owner and local settings, then stops its temporary app. Run `~/.local/bin/rer dev` afterwards to start Spool. Explicit `~/.local/bin/rer setup` prompts for missing required answers when stdin is a terminal (unless `--json` or `--non-interactive` is set). Piping an email alone is not a setup answer.

To choose your real email before first start, use the clone command under **Other ways to run locally** on the Run page, install rer, then run `~/.local/bin/rer setup` interactively from that checkout before starting dev. If dev already made a temporary owner, stop dev first and supply `OWNER_EMAIL` through the answers file to replace that temporary address while keeping its data. Saved answers are reused, so an existing address is not prompted again. Keep addresses and secrets out of shell arguments.

For non-interactive setup, work from the Spool checkout and create an ignored private answers file:

```sh
mkdir -p .rer/local
(umask 077; touch .rer/local/setup-answers.json)
chmod 600 .rer/local/setup-answers.json
```

Open that file in your editor and save a JSON object using the installer field name:

```json
{"OWNER_EMAIL":"you@example.com"}
```

Then run:

```sh
~/.local/bin/rer setup --answers .rer/local/setup-answers.json --non-interactive
~/.local/bin/rer dev
```

The `--answers` path must be relative and contained inside the checkout. Absolute paths, `..` traversal and symlinks are refused; the file must be owned by you, regular, unshared by hard links and readable/writable only by you (`0600`). `.rer/` is already ignored by this checkout. Do not place the file in a shared directory or commit it.

With rer dev v2 (using the rer version pinned in [package.json](../package.json)), this ingest key works from your app against local Spool without the private dev gate. A deploy key from Settings also works from your local build without the gate. Allow your browser app's exact origin in Capture; never give the browser the `RER_OPEN` link or its gate. Local read-only agent access still needs the gate, privately extracted from the `rer-dev` fragment as `SPOOL_DEV_KEY`; see [the agent guide](WITH-YOUR-AGENT.md#local-agent-access). Deployed Spool refuses all dev-minted keys; sign in there and create fresh keys. [Key scopes](capture.md#keys-for-anything-outside-this-checkout) explains the boundaries.

</details>

If you opened the app address and cannot sign in as the local owner, open a terminal in your `run-spool` folder and run `~/.local/bin/rer dev --as owner`. Open the private sign-in link it prints on this computer and keep that link private. In Spool 0.7.17 only, `rer dev --as owner` ended with "entry exchange not observed" (fixed in 0.7.18; on 0.7.27 it prints a link that opens as the owner); on 0.7.17, run plain `~/.local/bin/rer dev` and open its `RER_OPEN` link, which is the owner entry. After registering a release in **Releases**, the confirmation beside **Register release** names the release; **Return to capture test** takes you back to **Capture**. — sd, 2026-11-17.

## Your first project

The first time you open Spool, `/setup` offers project creation or archive restore. For a new project, give it a name and a short identifier, such as `web-app`. If you are moving existing evidence, choose **Restore a private archive** before creating a project.

Spool then shows the project's **ingest key** once. Copy it now: if you lose it, create a new ingest key in **Settings**. The setup screen shows the key once and leaves it active and unnamed, so name it or revoke it in **Settings → Projects & keys → Details** (**Save key name**, **Revoke key**). Below it are the install line and a three-line `init` for Spool's SDK, already filled in with this installation's address and that key, and **Verify intake quietly**, an optional check before traffic arrives. Already using Sentry? The project's **Sentry DSN** is shown there too.

If you need intake proof, choose **Verify intake quietly**. Spool registers the shown release and build, validates a synthetic sample using the project key, and displays a receipt. The check creates no issue or notification. Choose **Continue to workbench** when ready. Use [Capture](capture.md#4-check-it-works) for real application events and deliberate alert testing.

## Stopping and starting

With terminal (TTY) output, `~/.local/bin/rer dev` stays in the foreground; stop it with Ctrl+C. With non-TTY output, it returns once ready and leaves the server running in the background; stop it with `~/.local/bin/rer dev --stop`. You can also stop it from another terminal. Use `--foreground` or `--detach` to choose explicitly. Your owner, projects and events are kept on this computer and are still there the next time you run `~/.local/bin/rer dev`. If signed-in pages never finish loading while `/health` answers, one stop and start has cured it: run `~/.local/bin/rer dev --stop`, then `~/.local/bin/rer dev --host localhost`.

Stop dev before deploying, verifying, resetting or transferring local data.

To move Spool to another computer, use **Download private archive** in **Settings**, then start a fresh copy on the new one. On `/setup`, choose **Restore a private archive**, select the file and choose **Restore into empty installation**. Create new project keys after restore; archives exclude credentials. The browser accepts up to 16 MiB. For a larger archive or CLI restore, follow [the transfer procedure](../OPERATIONS.md#data-movement-and-retention), including `chmod 600` for browser downloads.

To put Spool online, read [Hosting](https://run-spool.com/docs/hosting).

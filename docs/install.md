# Run it on your computer

Open a terminal on macOS or Linux, or inside WSL2 on Windows. Copy the install command under **Run it yourself** on the [Run page](https://run-spool.com/run). It finds the latest stable release, clones it into `run-spool` and starts Spool. Git is required. The installer supplies Node and pnpm.

A first local start usually takes about a minute. On a busy computer it can take longer: `rer dev` prints progress every 20 seconds, with the limit to allow.

Open the private `RER_OPEN` link printed in your terminal and keep it private. If the company's agent has completed setup, this opens the project workbench. For a manual installation, name it and create your first project. You can change the installation name later in **Settings → General** and your own name or email in **Settings → Members**.

To start Spool again, run `cd run-spool && ~/.local/bin/rer dev --host localhost`. To stop it, run `~/.local/bin/rer dev --stop`. Starting with Spool 0.7.18, on localhost choose **Settings → General → Local passkey → Add passkey** to enable passkey sign-in for the owner.

<details>
<summary>Details</summary>

For separate lifecycle steps, `~/.local/bin/rer install` installs the locked dependencies and `~/.local/bin/rer setup` prepares or preserves the owner and local settings, then stops its temporary app. Run `~/.local/bin/rer dev` afterwards to start Spool. Explicit `~/.local/bin/rer setup` prompts for missing required answers when stdin is a terminal (unless `--json` or `--non-interactive` is set). Piping an email alone is not a setup answer.

To choose your real email before first start, use the pinned clone command under **Other ways to run locally** on the Run page, install rer, then run `~/.local/bin/rer setup` interactively from that checkout before starting dev. If dev already made a temporary owner, stop dev first and supply `OWNER_EMAIL` through the answers file to replace that temporary address while keeping its data. Saved answers are reused, so an existing address is not prompted again. Keep addresses and secrets out of shell arguments.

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

## Set up a company from answers

The company's agent can claim the native owner, name the installation and prepare its first application in one `rer setup`. The project's ingest key accepts events for that project. Generate it in the application's private configuration and put only the SHA-256 of the key's text in the answers. For a local walkthrough, this example creates both private files once, from the Spool checkout. Replace the example company, owner, release and website with the company's answers.

Read the `fields` in [rer-setup.json](../rer-setup.json) for this checkout's input names. Use `WORKSPACE_NAME` for the company name and the `FIRST_PROJECT_*` fields for its first application. Omit `brandColor` and `company.brandColor` from Spool's answers. The [hosted deploy dry run](HOSTED.md#first-install) lists the answer names rer accepted.

```sh
umask 077
mkdir -p .rer/local
node --input-type=module <<'JS'
import { randomBytes, createHash } from 'node:crypto';
import { writeFileSync } from 'node:fs';
const key = randomBytes(32).toString('hex');
const answers = {
  OWNER_EMAIL: 'owner@cedarlane.example',
  OWNER_NAME: 'Cedar Lane Owner',
  WORKSPACE_NAME: 'Cedar Lane',
  FIRST_PROJECT_NAME: 'Cedar Checkout',
  FIRST_PROJECT_ID: 'cedar-checkout',
  FIRST_PROJECT_RELEASE: '1.4.0',
  FIRST_PROJECT_BUILD: 'web-4',
  FIRST_PROJECT_WEBSITE: 'https://checkout.cedarlane.example',
  FIRST_PROJECT_INGEST_SHA256: createHash('sha256').update(key).digest('hex')
};
const privateFile = { mode: 0o600, flag: 'wx' };
writeFileSync('.rer/local/application-ingest-key', key, privateFile);
writeFileSync('.rer/local/setup-answers.json', JSON.stringify(answers), privateFile);
JS
~/.local/bin/rer setup --answers .rer/local/setup-answers.json --non-interactive
~/.local/bin/rer dev
```

Supply the workspace, project name, project identifier and ingest digest together. For browser capture, supply the website's exact HTTP or HTTPS origin. Release and build default to `1.0.0` and `local`. The owner can sign in immediately. A signed-out visitor sees **Sign in**. An agent can check `GET /setup/state` for `{"state":"claimed"}`, send an event to `POST /api/ingest/{project}` with the application's ingest key and the registered release/build, then read the resulting issue through its authorized evidence door. Projects without a configured alert destination get a new-issue email rule for the active installation owner. Local development suppresses email delivery. A rerun with the same answers preserves the project, key and alert rule. If the native owner has already been claimed when a storage write fails, retry local setup with the same answers, or resume through the Business agent door. A conflicting project or revoked key returns an error to the agent.

On a standalone installation, company setup enables autonomous actions within each agent's existing scopes and disables paid AI. To require review or approval for particular actions, include a complete `rer-agent-policy/1` document as a JSON string in `SPOOL_AGENT_POLICY`. Setup preserves subsequent edits to this policy. Paired installations use their signed Business policy.

On a managed installation, pass the setup bindings with the signed native owner claim. If the company links its Auth installation during setup, its provider can issue the designated owner grant during link redemption. Spool applies the same project answers there. For an already claimed installation, a Business agent can connect the first project under the owner's standing policy. See [Spool's agent door](AGENT-DOOR.md#connect-a-company-application).

## Your first project

With the project answers group empty, `/setup` offers project creation or archive restore. For a new project, give it a name and a short identifier, such as `web-app`. If you are moving existing evidence, choose **Restore a private archive** before creating a project.

Spool then shows the project's **ingest key** once. Copy it now: if you lose it, create a new ingest key in **Settings**. The setup screen shows the key once and leaves it active and unnamed, so name it or revoke it in **Settings → Project keys → Details** (**Save key name**, **Revoke key**). Below it are the install line and a three-line `init` for Spool's SDK, already filled in with this installation's address and that key, and **Send test error**, which sends one real error to the new project. Already using Sentry? The project's **Sentry DSN** is shown there too.

Spool's first check is one test event received: use **Send test error** to check that the key and release receive an error from Spool itself, wait for Spool to say it received the test error and open the test issue it links, then choose **Continue to workbench** to open the project's **Issues**. If you sent the test, its issue is already there; otherwise the list waits for your first event. The test does not check your app's browser origin or source maps. [Connect your app](capture.md) next; **Check for events** is on the later **Capture** page.

## Stopping and starting

With terminal (TTY) output, `~/.local/bin/rer dev` stays in the foreground; stop it with Ctrl+C. With non-TTY output, it returns once ready and leaves the server running in the background; stop it with `~/.local/bin/rer dev --stop`. You can also stop it from another terminal. Use `--foreground` or `--detach` to choose explicitly. Your owner, projects and events are kept on this computer and are still there the next time you run `~/.local/bin/rer dev`. If signed-in pages never finish loading while `/health` answers, one stop and start has cured it: run `~/.local/bin/rer dev --stop`, then `~/.local/bin/rer dev --host localhost`.

Stop dev before deploying, verifying, resetting or transferring local data.

To move Spool to another computer, use **Download private archive** in **Settings**, then start a fresh copy on the new one. On `/setup`, choose **Restore a private archive**, select the file and choose **Restore into empty installation**. Create new project keys after restore; archives exclude credentials. The browser accepts up to 16 MiB. For a larger archive or CLI restore, follow [the transfer procedure](../OPERATIONS.md#data-movement-and-retention), including `chmod 600` for browser downloads.

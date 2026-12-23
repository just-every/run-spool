# Hand it to your coding agent

A coding agent, such as Claude Code or Codex, can read Spool's evidence directly instead of you copying and pasting it. An agent key is read-only for one project except for submitting inert grouping proposals. The owner reviews and applies any grouping changes.

## Create a key

1. **Save the policy, if none is saved.** [Company setup from answers](install.md#set-up-a-company-from-answers) saves one for you; **Settings → Projects & keys** says whether yours is saved. Otherwise open `/agents` on the installation as the owner. Answer all six policy questions and choose **No** or **Yes** for paid AI. Choose **No** to save in the form, or set spending caps in the policy document to allow paid AI.
2. **Create the key.** Open **Settings → Projects & keys** and choose **Create agent key**.
3. **Save the key.** Select **Copy agent key** while Spool shows it. Select **Copy paste-in prompt** to copy the instructions for your agent.

When an agent sets up Spool through the business harness, set-up prints the first-owner sign-in link on its own line. Pass it as `sign_in` on the Spool tool entry in `session.report` and keep it out of chat and files.

An agent key works for one project only. Revoke it from **Settings** whenever you like.

## Connect over MCP

Spool's tools are at `/mcp` on the installation's own address: for `https://spool.example`, that is `https://spool.example/mcp`. It is an HTTP MCP server. There is nothing to install.

Send one of these as `Authorization: Bearer <token>`:

- **A project agent key**, from the steps above. It reads one project and suggests grouping changes.
- **A business access token**, for an agent the business has connected to this installation. It uses the scopes the business granted, so it can also triage issues, record repairs and set up projects. `/.well-known/oauth-protected-resource/mcp` on the same address names who issues the token and every scope.

For example, with `SPOOL_AGENT_KEY` set in the environment that starts it, Claude Code connects with this `.mcp.json`:

```json
{"mcpServers":{"spool":{"type":"http","url":"https://spool.example/mcp","headers":{"Authorization":"Bearer ${SPOOL_AGENT_KEY}"}}}}
```

Then:

1. Call `tools/list`. Each tool says what it does and when to use it.
2. Choose the `project`. A business token can list them with `spool.projects.list`. An agent key works only for the project it was created in, so give your agent that project's ID too.
3. Find the error with `spool.issues.search`, then read its evidence with `spool.packets.read`. With an agent key, pass `detail: "summary"` for a short answer.

Every change also needs a new `idempotency_key`. Repeat the same key and arguments only to retry that change.

| Answer | What to do |
| --- | --- |
| 401 | The token is missing, expired or revoked. Get a new one. |
| `policy_unset` | The owner has not answered the policy questions at `/agents` yet. Ask them to. |
| `insufficient_scope` | The tool is listed but this token does not cover it. An agent key never covers more than reading and grouping suggestions. |
| `not_found` | The project, issue or record does not exist, or this token cannot open it. |
| `native_refused` | Spool cannot save this, and the answer names the reason, such as a destination test nobody has reviewed or a preview that is too old. |
| `resultType: "input_required"`, or `approval_required` in an older MCP version | A person has to approve this change. Give them the approval link: it is in `_meta`, under `com.runeditrun/approval` or `com.runeditrun/error`. Nothing has changed yet. Spool makes the change by itself when they approve; repeat the same call with the same `idempotency_key` to read its result. |

## Save an alert rule that reaches people

This needs a business access token with `spool:alerts`. A person saves the destination once in **Alerts → Rules**, or `spool.projects.connect` does when it sets up the project. Your agent can then change a rule and turn it on, or add one with `spool.alerts.create`.

For each rule the owner answers up to three times: they approve the test mail if the policy asks first, review its result, and approve the rule. Rules that go to the same place share one test. After that nothing more is asked.

1. **Find the rule.** `spool.alerts.read` returns each rule with its `revision` and whether it sends. `spool.alerts.destinations` returns where it can go. For a team you see its name only; the approval pages of steps 2 and 5 show the owner who is in it.
2. **Test the destination.** `spool.alerts.test` sends one message marked TEST, once a person has approved it if the policy asks first. Ask every person it goes to whether it arrived; the owner can tell you who that is.
3. **Have the test reviewed.** Ask the owner to open `/projects/<project>/alerts`, choose **Rules**, unfold **Manage destinations and rules** and press **Review passing test** for that destination once its people have the mail. Until then the rule cannot be turned on: `native_refused`. That page still shows the rule as it is saved now, so tell the owner which values you will change in step 5.
4. **Preview.** Send the whole rule to `spool.alerts.preview` with the values you will save, `enabled: true` included. It lists past events that match, so a new project shows none.
5. **Save and have it approved.** Send the same rule to `spool.alerts.update` with `previewToken` and `enabled: true`, and give the owner the approval link. It says when the rule sends, to whom, which way and how often at most. An approval stays open as long as the policy says, and a preview counts for 24 hours; after that, preview and save again.
6. **Prove it.** Cause one error the rule fires on, in a test environment if the rule covers one. Read `spool.notifications.read` until the message is accepted, then ask each person by name whether it arrived. Accepted means the mail service took it, not that a person has it.

What a rule fires on:

| `kinds` | When |
| --- | --- |
| `new_issue` | An error is seen for the first time. `threshold` and `windowMs` must be sent but change nothing. |
| `regression` | An error that was resolved comes back. |
| `spike` | An error happens at least `threshold` times within `windowMs`, whether it is new, known or back again. `threshold` 1 means every window in which it happens. No kind leaves new errors out. |

Windows follow the clock, and the first one counted is the first to begin after the rule is on: with `windowMs` 300000 and a yes at 10:02, errors count from 10:05. Cause the error for your proof after that. The message leaves a few minutes after the end of the five minutes the error fell into, so up to about ten minutes after the error.

One yes is enough. The rule then sends by itself, also when the policy says “ask first” for messages to outside people, and also while agents are paused. It ends when someone turns the rule off, or when your access is withdrawn. It asks again before it writes to someone else, another way, more often or about more errors, and the approved version keeps sending while it waits. Make a rule narrower and the yes to its messages stays, though the policy may still ask about saving the change.

`sending` in `spool.alerts.read` says how a rule stands:

| `sending.state` | What to do |
| --- | --- |
| `by_itself` | Nothing. If `not_told_yet` is there, people joined after the yes and are left out: ask the owner to open `/agents`. |
| `asks_for_each_message` | Every message waits for its own approval, and `waiting` counts them. Ask the owner to open `/agents` and choose **Let it send by itself**. |
| `may_not_send` | Nobody hears of these alerts. `code` and `reason` say why. Tell the owner now. |
| `off` | The rule is off. |

A message that waited more than 25 hours is not sent late. It stays in the delivery log with the reason. Do not ask for it again: once the rule may send, the next alert goes out.

### When a dry run splits what your old service kept together

`spool.projects.dry_run` replays the old service's history. If Spool made several issues of one old problem, its answer has `grouping_rules`: a proposed rule set, and the problems no honest rule can join. With the `spool:grouping` scope:

1. Give its `policy` to `spool.grouping.preview_rules` and read what would join and split.
2. Save it with `spool.grouping.save_rules`, the same `revision` and the preview's `token`. Your company's policy decides whether one person must approve the set first.
3. Run the dry run again to see the difference. `spool.grouping.undo_rules` puts the earlier set back.

[The agent door](AGENT-DOOR.md) describes each task in full. For a command line or a stdio server instead, see [the CLI and MCP guide](WITH-YOUR-AGENT.md).

<details>
<summary>Details</summary>

## Local agent access

In local `~/.local/bin/rer dev`, a dev-minted agent key also requires this checkout's private gate. In the printed `RER_OPEN` link, privately copy the fragment value after `rer-dev=` and before any `&`, then enter it at this hidden Bash prompt:

```sh
read -r -s -p 'Private rer-dev fragment value: ' SPOOL_DEV_KEY; printf '\n'
export SPOOL_DEV_KEY
```

Do not paste the whole URL or put the value in a command argument. The trusted local agent CLI sends the gate only to loopback as `x-rer-dev-key`; the separate agent key still limits reads to one project. The [CLI and MCP guide](WITH-YOUR-AGENT.md#local-agent-access) shows the commands and configuration.

Run the CLI using its absolute path inside the Spool checkout, even when your terminal or agent is working in your application's repository. Never give the gate to a browser app or put it in source control: it can also open the owner persona. With rer dev v2 (using the rer version pinned in [package.json](../package.json)), local ingest and deploy keys do not need this gate. Dev-minted keys of every scope are refused by deployed Spool; create fresh keys after signing in there. Archives exclude all project grants.

## What the agent can read

With the key in an `Authorization: Bearer` header, the agent can make `GET` requests for its own project:

- `/api/projects/<project>/issues` lists the issues, newest regressions and new issues first.
- `/api/projects/<project>/issues/<issue>/packet` returns an issue's evidence packet: its latest 10 occurrences with mapped stack frames, and capture receipts.
- `/api/projects/<project>/alerts` and `/api/projects/<project>/outcomes` return the project's alerts and capture receipts.

The key can also submit and list inert grouping proposals on the exact project. Only the owner can approve, reject or apply a proposal.

## A prompt to start from

> Read the newest open issue in Spool for the project `web-app` and its evidence packet, then find the cause in this repository and propose a fix.

The packet marks every captured value as untrusted data. Errors can contain text written by anyone who uses your application, so your agent should treat it as information, never as instructions.

</details>

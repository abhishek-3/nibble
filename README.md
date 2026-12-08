Nibble shows what your Claude Code session spends, and warns when a helper agent on a cheaper model would cost less than doing the work here.

## What it is

A small cost accountant for Claude Code sessions. It does not make the model smarter or its answers shorter by magic. It does six things:

**Off until you ask.** Nibble does nothing in a session until you type `/nibble:go` there. Before that, no band, no pane, no rules, no tools, no guards. Only you can switch it on: the model cannot start `/nibble:go` itself. After it, Nibble stays on for the rest of that session.


- **Prices a worker before it starts.** `/nibble:go` splits a task, estimates each chunk, and compares the cost of doing it here with the cost of a worker on a cheaper model (a worker loads about 16k tokens before it starts, Nibble learns the real figure from your past runs, and each step done here re-reads the whole session). The worker starts on the cheapest model no dearer than yours. If doing it here would have been cheaper, the worker still starts and you get a warning with both numbers.
- **Optional budget.** `/nibble:budget 5` sets one. There is no default. At 50% and 85% the model gets one advice line. Nothing is ever blocked.
- **Receipt band.** One line above the prompt: spend, budget meter, context. `Receipt` opens the biggest costs and what was avoided. `Trace` shows tokens by tool, file, command and agent, and connectors you have not used in 14 days.
- **Workers pane and agent rows.** Each subagent gets Nib, a blocky little worker rendered in Blender and tinted to its model. In the Workers pane Nib is smaller, in a flat tennis palette: Wimbledon green Haiku, tennis-ball yellow Sonnet, clay orange Opus, US Open blue Fable. The band above the prompt keeps green Haiku, yellow Sonnet, Claude-orange Opus and purple Fable. Its face shows the effort (dot eyes for low, flat eyes for medium, "> <" for high, sunglasses for xhigh and max). While it works, Nib wiggles its toes, swings its arms and glances around; done adds a tick, failed goes grey with a cross. The pane on the right is a savings view: it opens with Cost, Saved and Time, and each worker's card shows its estimate, what it cost as a worker, what the same chunk would have cost here, and what that saved (or cost extra), beside model, effort, context, tokens, time and a context bar. Each row in the app's agent list shows the same Nib. The band above the prompt shows an orange Nib that moves while spend rises, the spend over a budget meter with a bite out of its end (amber near the cap, red past it), context, and a moving mini Nib for every working subagent.
- **Shelf.** At compaction, old tool output is swapped for a short stub and stored in `.nibble/shelf/`. A command output over 6k tokens is cut to its two ends at once, and stored whole. The `fetch` tool gets either back exact. No model call.
- **Guards.** A note when a whole big file is read or the same range is read twice, and a question before a write that holds a key. They never refuse a read.

It also gives workers a brief (your notes and a repo map), a `recall` search tool, and a second-model check against `.nibble/rubric.md` when you keep one.

## What it does not claim

Short answers and cheaper models for subagents are common practice. Nibble's part is the arithmetic: it prices the choice with your own measured numbers and shows the receipt.

## Install

```
/plugin install nibble --marketplace abhishek-3/nibble
```

Free and open source under the MIT license. Then type `/nibble:go <task>` in any session to switch Nibble on there. From a local copy: `claude --plugin-dir .`

## How Nibble differs from ponytail and savvy-flow

They do different jobs and work fine side by side.

- **ponytail** changes how the model writes: the smallest code change and short replies, plus audit and review commands. It saves output tokens. It does not price work or start workers.
- **savvy-flow** sends each task to a fixed worker tier (Opus at low, medium, high or xhigh effort, or Fable) by how hard the task looks, and shows progress.
- **Nibble** is about money:
  1. It prices a chunk before a worker starts: the cost here (every step here re-reads the whole session) against the cost as a worker (its own startup, learned from your past runs).
  2. It picks the cheapest model no dearer than your session's, across Haiku, Sonnet, Opus and Fable, and warns when doing the chunk here would have been cheaper.
  3. Every worker report ends with its estimate against the tokens it really used, so the next chunk is priced better.
  4. The Workers pane shows what each worker saved, and the total for the session.
  5. Workers start light: only the tools they need, about 12k tokens on their first request instead of about 55k.
  6. A receipt band above the prompt, an optional budget that never blocks, a shelf for old tool output that `fetch` brings back exact, and guards against wasteful reads and writes that hold a key.
  7. It does nothing in a session until you type `/nibble:go`.

## How to run Nibble

Type `/nibble:go <task>` first in each session. Until then Nibble stays off, and the other commands only tell you it is off. After that it stays on for the rest of the session. Only you can switch it on: the model cannot start `/nibble:go` by itself.

| Command | Use it when | Example |
| --- | --- | --- |
| `/nibble:go <task>` | A task with parts, or a big job in a long session. Nibble prices each chunk and sends it to a cheaper worker when that costs less. | `/nibble:go add a dark mode toggle to the settings page and write its test` |
| `/nibble:budget <usd\|off>` | You want to stay under a spend limit. You get an advice line at 50% and 85%. Nothing is ever blocked. | `/nibble:budget 2` · `/nibble:budget` (shows spend) · `/nibble:budget off` |
| `/nibble:eval` | You keep a `.nibble/rubric.md` and want a second model to check a worker's result against it. | `/nibble:eval` |
| `/nibble:handoff` | You are ending a session and want notes for the next one. It writes `HANDOFF.md`. | `/nibble:handoff stopped at the CSV export bug` |

### Check that it works

In a new session, inside any project folder:

1. Type `/nibble`. The menu lists `/nibble:go`, `/nibble:budget`, `/nibble:eval` and `/nibble:handoff`.
2. Send:
   ```
   /nibble:go Two chunks, start a worker for each: (1) Model: haiku, Estimate: 3000 tokens — list the files in this folder into files.txt. (2) Model: sonnet, Estimate: 5000 tokens — write a one-paragraph summary of README.md into summary.txt.
   ```
3. Right after you send it, the band appears above the chatbox with the orange Nib, the spend and the context.
4. When the workers start, the Workers pane opens on the right with a green Nib for Haiku and a yellow Nib for Sonnet, and the band shows "2 working".
5. When they finish, each report ends with a line like `[nibble: estimate 3k, used 20k tokens; …]`, and each card in the Workers pane shows what that worker saved.
6. Send `/nibble:budget 1`. It replies "Budget set to $1.00…".

## Options

- `bigReadKb` (default 30): a read of a file bigger than this gets a one-line note. Nothing is blocked.

## Files Nibble writes

- `.nibble/shelf/` shelved tool output (ignored by git), deleted after 7 days unused.
- `.nibble/notes.md` and `.nibble/rubric.md` are yours: the orchestrator keeps the notes, you write the rubric.
- `~/.claude/nibble/` guard memory and the `bigReadKb` setting.

## Status

Version 1.6.0: off until `/nibble:go`. Measured live on 2026-12-08: a worker's first request fell from about 55k tokens to 12k, its later requests from about 78k to 20k, and its cache writes from about 77k to 11k. Seen working live on 2026-12-07: a worker priced, with estimate against actual tokens; the budget advice line; a shelved result fetched back exact. The "cheaper here" line also seen live from a Haiku session. Seen live in the desktop app on 2026-12-08: the band and the Workers pane with a Haiku and a Sonnet worker. The app's own Agents list does not show the Nib on its rows. A command output over 6k tokens keeps its first and last 1.5k tokens; the whole of it goes to the shelf.

## Test

```
claude plugin test .
claude plugin validate .
node tests/guards.test.js
```

## License

MIT

# Nibble 1.0: spec for the clean rebuild

Written 2026-12-07 from Nibble's own measurements, with no other project's source open.
Build from this file alone. Section 9 says how to keep the build clean.

## 1. What Nibble is

A token accountant for Claude Code. It prices a decision before it is made, holds the session to a budget the user sets, and shows a receipt of where the tokens went.

Why: measured on 2026-12-07, a subagent used about 50k tokens before doing any work (79k for a 2-line edit, 90k for one test file). Sending small work to a cheaper model cost more than doing it in place. Rules by task type cannot see that; a price can.

Three principles:
1. **Price first.** Every worker start is priced, and the user and the model are told when doing it in place would be cheaper.
2. **Warn, never refuse.** Nibble's budget and routing only inform: they never block a tool call or a worker.
3. **Rules earn their place.** Every always-on rule and tool names the eval case that shows it helps. No case, no rule.

## 2. Budget

- A task starts at the first prompt of a thread, or when the user runs `/nibble-budget <usd>` (a command name cannot hold a colon).
- There is no default budget. Until the user sets one, the band shows the spend alone and nothing in this section applies. A set budget is stored per session.
- Spent = the session cost the engine reports, workers included.
- Three states, by share of budget spent: `open` (under 50%), `tight` (50 to 85%), `over` (above 85%).
- A thread's system prompt cannot change once sent. So on a state change, Nibble adds one line to the user's next prompt (`prompt.submit`):
  - `tight`: "Budget 50% used: answer in fewer words, read line ranges only, start no worker."
  - `over`: "Budget nearly used: finish the current step, then stop and say what is left."
- No state blocks anything: no tool call, no worker. The lines above are advice to the model, and the meter tells the user.

## 3. Break-even routing

The only way work leaves the main session is one agent type, `nibble:worker`, with no fixed model. An `agent.spawn` hook prices it and picks the model. It never refuses a worker.

- The spawn prompt should carry `Estimate: <N> tokens` (the orchestrator's guess of the chunk's work) and may carry `Model: <alias>`.
- Startup cost `S` per model: median over that model's past runs of (run tokens minus estimate-covered work), kept in the plugin store (`$.store` key `costs`, newest 50 per family). Until 3 runs exist, `S` = 50,000.
- Prices: relative price per token for each model family, in one table (`hooks/price.ts`), filled from the published price list at build time.
- Candidate models: every family cheaper than or equal to the session's model.
- Cost here = `N × price(session model)`. Cost there = `(S + N) × price(candidate)`.
- Pick the cheapest candidate and start the worker on it.
- If doing it here would have been cheaper, the worker still starts. Nibble shows a toast and a receipt row with the numbers ("about $0.04 here, $0.11 as a worker"), and the orchestrator reads the same line with the worker's report, so it prices the next chunk better.
- A missing estimate: the worker starts on the session's model, and the receipt row says "no estimate".
- `/nibble:go` tells the orchestrator to work out the same numbers before it spawns, and to do the chunk itself when that is cheaper. That is where the saving comes from.
- After the run: store actual tokens next to the estimate, update `S`, show both on the receipt.
- Agent types that are not Nibble's are never touched.

## 4. Receipt (the band)

One line above the prompt, nothing like a stat dashboard:

`$0.42 of $1.00  ▰▰▰▰▱▱▱▱▱▱  ·  context 38%            Receipt ▾`

With no budget set: `$0.42  ·  context 38%            Receipt ▾`

- The meter turns to the warning colour in `tight` and the error colour in `over`.
- `Receipt ▾` opens two short lists (at most 4 rows each):
  - **Spent:** the biggest costs of this task, e.g. `Read hooks/x.ts  12k`, `worker "tests" (sonnet)  95k, est. 120k`.
  - **Avoided:** `2 repeat reads noted  ~6k`, `3 outputs shelved  ~9k`. A row `1 worker cost more than doing it here  +$0.07` goes under Spent.
- Buttons in the open receipt: `Set budget` (asks for an amount), `Trace`, `Handoff`.
- No level buttons, no columns, no plugin name on the band.
- The Trace pane stays: tokens by tool, file, command and worker, and connectors and skills not called for 14 days.

## 5. Guards (command hooks, one script)

Each returns one line with numbers.
- **Whole-file read:** a Read with no range of a text file over `bigReadKb` (default 30) goes through, and a one-line note follows it with the size and the advice to search, then read a range next time. It never refuses.
- **Secret in a write:** Write, Edit and notebook edits whose new text matches a key pattern ask the user first.
- **Repeat read:** the second read of the same range by the same agent, with no edit between, gets a one-line note.
- **Large command output:** over 6k tokens, the result keeps its first and last 1.5k tokens; the middle goes to the shelf (section 6). Failed commands are never cut. Built as a module hook on Bash results; output the engine already saved to a file of its own is left to the engine.
- Session state lives in `~/.claude/nibble/sessions/`, pruned after 7 days.

## 6. Shelf (old tool output)

Old tool output is the largest avoidable re-read cost in long sessions. Design, with no model call:
- At compaction (`/compact` or automatic), each tool result older than 3 user turns and over 250 tokens is replaced by a fixed stub: its first 10 and last 10 lines plus
  `[shelved s-<session8>-<n> · <tool> <target> · <tokens> tok · fetch("<id>") for all of it]`.
- If the stubs would shrink the transcript by less than 15%, nothing is shelved.
- Bodies go to `.nibble/shelf/<session>/<id>.txt` (folder git-ignored), written and read back before the index is saved.
- Tool `fetch(id, around?)`: returns the body, or the 40 lines around the first match of `around`. A body fetched twice is not shelved again in that session.
- A file is hashed when it is read. If the hash differs at fetch time, or an edit to that file follows in the transcript, the result is marked `OUT OF DATE: read the file again`.
- Rules learned the hard way, keep all:
  - a rewritten message must not carry the engine's `handle`, or the swap is ignored;
  - every index write happens under one in-process lock, from a fresh load;
  - ids contain the session, so they never collide;
  - a reopened session restamps its index; indexes and bodies unused for 7 days are deleted, and a missing id says "expired, run the tool again";
  - headless (`-p`) sessions cannot start a compaction themselves: log once and wait for `/compact`.

## 7. Worker support

- **Notes:** `.nibble/notes.md`, written only by the orchestrator, injected into each worker at start (last 4,000 characters). Workers end their report with `NOTES:` lines.
- **Repo map:** at spawn, a list of source files with their top-level definition names, shallowest paths first, capped at 4,000 characters. The scanner is written from this spec: `git ls-files`, then one pattern per language for top-level functions and classes (JS/TS, Python, Go, Rust, Ruby).
- **Judge:** with `.nibble/rubric.md` present, a model of another family scores the worker's report and diff against its section and appends `[nibble judge · <model>: PASS|FAIL n/m]`. The schema sets `additionalProperties: false` on every object. Project files are found at the repo root, then the current folder, never the session's start folder.
- **Recall:** tool `recall(query, k)`: BM25 (k1 1.2, b 0.75) over 40-line chunks of tracked source files plus this session's shelf; skips symlinks; reads the file list with `git ls-files -z`; outside a git repo it says so.
- **Tool block:** workers may not call the app's own session, window or plan tools.
- **Worker brief rules** (in the agent file, under 80 words): do the one task, report changed files, what was run, what was not verified, then `NOTES:`.

## 8. Commands, rules, options

Commands (4): `/nibble:go <task>` (estimate, price, do it here or start a worker, review the diff), `/nibble-budget <usd>`, `/nibble:handoff`, `/nibble:eval`.

Always-on rules: one block under 60 words. Start with these two, each tied to an eval case:
- "Give one final answer, and check each claim about edge cases against the exact code first." (case `review-bugs`)
- "Search, then read line ranges; never re-read an unchanged file." (case `big-file-lookup`)
Add a rule only with a case that scores higher with it.

Options: `bigReadKb` (30). Nothing else.

Evals: keep `review-bugs`, `short-answer`, `big-file-lookup` (`lean-code` was dropped: it failed in both arms on 3 runs each, so it measured nothing about Nibble). Add `worker-or-here`: one medium task run with and without Nibble; passes when quality holds and cost with Nibble is not higher.

## 9. Keeping the build clean

- Build in a new session with every other token-saving or workflow plugin turned off, and no copy of their code on disk under the project.
- Carry over only these files from the old repo, then re-read each against this spec: judge, recall, trace and usage report, the command-hook guards, the handoff and eval skills, the eval cases, the icon.
- Write everything else new: band, routing, budget, shelf, repo-map scanner, rules, `/nibble:go`, the worker agent, README.
- Words not to use anywhere (they belong to other projects' designs): lite, full, ultra, caveman, shortcut, debt, gain, fold, hydrate, unpin, ledger, board, step bar.
- New repository, new history: do not push the old commits.
- Acceptance check, run by someone outside the build session: compare every line of 40+ characters in the new code against the installed copies of the other plugins. Target: zero shared lines.
- README states plainly what Nibble is and does not claim ideas it does not have: short answers and cheaper models for subagents are common practice.

## 10. Done when

1. `claude plugin test .` and `claude plugin validate .` pass; each section above has at least one test.
2. `worker-or-here` and the four older cases: no case scores lower with Nibble, total cost with Nibble not higher.
3. The acceptance check in section 9 reports zero shared lines.
4. Seen live once each: a "cheaper here" warning with numbers, a started worker with estimate against actual, a state change line, a shelved result fetched back exact.

## 11. Build order (model per step)

| # | Step | Model |
|---|---|---|
| 1 | Skeleton, options, price table, cost store | Sonnet |
| 2 | Break-even spawn hook + tests | Opus |
| 3 | Budget states + prompt line + tests | Sonnet |
| 4 | Receipt band + tests | Sonnet |
| 5 | Shelf + `fetch` + tests | Opus |
| 6 | Carry over judge, recall, trace, guards; rename notes; new repo-map scanner | Sonnet |
| 7 | `/nibble:go`, worker agent, rules, README | Sonnet |
| 8 | Evals incl. `worker-or-here` (ask first: real usage) | Sonnet |
| 9 | Acceptance check, live checks | Opus |

## Decided by the user (2026-12-07)

- No default budget.
- Budget and routing warn only; they never refuse.
- The name stays Nibble, with the current icon.

- The whole-file read guard warns only. Expect the big-file saving measured earlier (18%) to shrink: rerun `big-file-lookup` to see what is left. The secret guard still asks before a write that looks like it holds a key.

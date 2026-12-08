# Changelog

## 1.7.2

- Workers pane Nibs drop the darkening filter: the tennis colours as given. The Haiku and Fable faces read clearly again.

## 1.7.1

- Workers pane Nibs are smaller (32px), in a flat tennis palette: Wimbledon green Haiku, tennis-ball yellow Sonnet, clay orange Opus, US Open blue Fable. The band above the prompt keeps its colours.

## 1.7.0

- The Workers pane is a savings view: a Saved total, and per worker its estimate, its cost as a worker, the cost of the same chunk here, and what it saved or cost extra. The app's own Agents pane already shows tokens, so the Tokens card gave way to Saved.

## 1.6.1

- `/nibble:go` and the README give the measured worker startup (about 16k tokens), not the old 50k.

## 1.6.0

- Workers start about 5x lighter: the worker gets only Read, Grep, Glob, Edit, Write, Bash and PowerShell, and skips CLAUDE.md. Measured first request: ~55k tokens before, ~8-10k after.
- Pricing uses real billing: cache reads at 0.1x, cache writes at 1.25x, output per family, and the main session's current context size (each request here re-reads all of it). Long sessions now send more work to cheaper workers; small chunks in fresh sessions stay here.
- The receipt uses the worker's real dollar cost when the app reports it.
- `/nibble-budget` is now `/nibble:budget`.

## 1.5.4

- `go`, `eval` and `handoff` are commands now, so the slash menu shows them as `/nibble:go`, `/nibble:eval` and `/nibble:handoff`.

## 1.5.3

- The Workers pane comes forward at the start of every batch of workers, not only once per session.

## 1.5.2

- Only the person switches Nibble on: the model's own Skill-tool call to `nibble:go` is refused while Nibble is off.
- `fetch` and `recall` answer that Nibble is off instead of running, before `/nibble:go`.

## 1.5.1

- The switch reads the config folder the same way in the hooks and the guards script (empty `CLAUDE_CONFIG_DIR`, `HOME` set apart from the Windows profile).
- `/nibble:go` turns Nibble on only once the flag file is written, and says so when it cannot.

## 1.5.0

- Nibble is off in a session until you type `/nibble:go`. Before that: no band, pane, rules, tools or guards. After it, Nibble stays on for the rest of that session.
- The shelf and write guard also catch Google (`AIza`) keys, Hugging Face (`hf_`) keys and GitHub fine-grained tokens.
- Test keys are built from parts, so the tests do not hold real-looking secrets.

## 1.4.1

- Darker model colours: green Haiku, yellow Sonnet, Claude-orange Opus, purple Fable.
- Workers pane restyled: Cost, Tokens and Time cards on top, then Running and Finished cards per agent.

## 1.4.0

- New blocky Nib, rendered in Blender and tinted per model.
- Four effort faces: dot eyes (low), flat eyes (medium), "> <" (high), sunglasses (xhigh, max).
- Running loop: Nib wiggles its toes, swings its arms and glances around while a worker runs.
- Workers pane gains totals, Running/Finished groups and context bars.

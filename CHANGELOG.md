# Changelog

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

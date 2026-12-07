---
name: go
description: 'Price a task before doing it: do small work here, start a cheaper-model worker for big chunks. Use with /nibble:go <task>.'
argument-hint: <task, in any words>
---

Task: $ARGUMENTS

Nibble prices work before it starts. Follow these steps in order.

1. **Split.** Break the task into chunks. A chunk is one piece of work a single agent can finish: one feature, one fix, one test file.
2. **Estimate each chunk.** Guess the tokens its own work needs: files to read, code to write, commands to run. A small edit is 5k to 15k. A feature across several files is 30k to 80k.
3. **Price it.** A worker spends about 50k tokens before it starts on the task (Nibble learns the real figure from past runs). So a chunk is cheaper as a worker only when the cheaper model's price on `estimate + 50k` is lower than this session's price on `estimate`. Haiku costs about a twentieth of Opus per token and Sonnet about half, so a chunk of 20k or less usually stays here, and a chunk of 80k or more usually goes to a worker.
4. **Do it or start it.**
   - Cheaper here: do the chunk yourself.
   - Cheaper as a worker: start one agent of type `nibble:worker`. Put `Estimate: <N> tokens` on its own line in the prompt. Add `Model: haiku`, `Model: sonnet` or `Model: opus` only when you know better than Nibble: lookups and mechanical edits suit haiku, normal features suit sonnet, delicate multi-file work suits opus. Without a `Model:` line Nibble picks the cheapest model that is no dearer than this one.
   - Give each worker one chunk, the files it touches, and what done looks like. Independent chunks can run at the same time.
5. **Read what comes back.** Each report ends with a `[nibble: estimate …]` line: use its numbers to price the next chunk. A `[nibble judge …]` line is a check by another model; on a FAIL, send the fix back to that worker once.
6. **Keep notes.** Facts a later worker needs go in `.nibble/notes.md` (only you write it; workers send `NOTES:` lines). Keep it short: the newest 4,000 characters are used.
7. **Review.** Read the combined diff once. Run the tests. Say what changed, what you ran, and what you did not check.

Nibble only warns: it never refuses a worker. If it says "cheaper here", price the next chunk with its numbers.

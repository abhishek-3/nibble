---
name: eval
description: Run Nibble's eval cases with and without the plugin and report quality and cost.
disable-model-invocation: true
argument-hint: [case name]
---

Each run is a full Claude session on the user's usage: 5 cases times 2 arms (with and without Nibble) is 10 sessions, plus a small Haiku grader.

1. **Ask first** (AskUserQuestion). Say the number of sessions and the cost ceiling ($3). Say that it runs this plugin's code and the scaffold scripts under `evals/`. No yes, no run.
2. On Windows use Git Bash, not PowerShell: PowerShell's `bash` is WSL's and the scaffold scripts fail there. From the plugin root, in the background; with a case name as the argument, add `--case <name>`:
   `claude plugin eval . --runs 1 -j 2 --max-cost-usd 3 --scaffold --no-publish --threshold 0 --output-dir evals/results/last`
   If it stops because the folder is not trusted, add no trust flag: have the user run the same command in their own terminal and answer its question.
3. Read `evals/results/last/aggregate-result.json` with a short script, not the whole file. Report one table: case, score with and without, cost with and without. Then one line: did quality hold, and what did it cost or save.
4. A case that scores lower with Nibble is a regression: name it and say what its grader said. One run per arm is noisy: confirm with `--case <name> --runs 3` (ask again) before changing anything.

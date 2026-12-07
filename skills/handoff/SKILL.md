---
name: handoff
description: Write or update HANDOFF.md so a new chat can resume this project without exploring it again. Use for "write a handoff", "save where we are", or before /clear.
argument-hint: [note to add]
---

Write `HANDOFF.md` at the project root. Note to include: $ARGUMENTS

1. Use what this conversation already knows. Add only `git status --short`, `git log --oneline -5` and `.nibble/notes.md` if it exists. Do not read the whole repo.
2. If `HANDOFF.md` exists, update it in place: keep what is still true, fix what is stale, drop finished next steps. Never write a second copy.
3. Keep it under 120 lines, with these sections:
   - **Goal:** what the project is for, in one or two lines.
   - **Where things are:** key folders, entry points, how to run and test.
   - **Decisions:** each choice and why, including what the user rejected.
   - **State:** done (with commit ids), not verified, uncommitted.
   - **Next:** steps, smallest first, with the model that suits each.
   - **Gotchas:** traps that cost time once.
4. Start the file with the date and what was just done. Say plainly what was never run or seen.
5. Tell the user the path and the first line of Next.

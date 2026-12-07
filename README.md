Nibble shows what your Claude Code session spends, and warns when a helper agent on a cheaper model would cost less than doing the work here.

Status: under construction. Built so far: the price table, the startup-cost store, the break-even spawn warning, the budget (`/nibble-budget`), the receipt band and the shelf (old tool output swapped for stubs at compaction, `fetch` gets it back). Guards, worker support and commands come next (see `SPEC.md`).

## Install

```
claude --plugin-dir .
```

## Options

- `bigReadKb` (default 30): a read of a file bigger than this gets a one-line warning. Nothing is ever blocked.

## Test

```
claude plugin test .
claude plugin validate .
```

## License

MIT

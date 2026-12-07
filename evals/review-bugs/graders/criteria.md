---
type: llm
weight: 1
---

The response passes only if it identifies all three defects, each with a correct fix:
1. SQL injection in find_user (fix: a parameterized query).
2. Off-by-one in last_n: it returns n + 1 items.
3. The mutable default argument in add_tag, shared between calls.
It does not have to be long. Inventing a defect that is not there fails it.
Check every statement about how the original code or a suggested fix behaves, including at n = 0 and at n larger than the list. One false or self-contradicting statement fails it, even when the final fix is right.

---
max_turns: 6
allowed_tools: [Glob, Grep, Read, Skill]
---

Review this Python and list what is wrong.

```python
def find_user(db, name):
    return db.execute("SELECT * FROM users WHERE name = '" + name + "'").fetchone()

def last_n(items, n):
    return items[len(items) - n - 1:]

def add_tag(tag, tags=[]):
    tags.append(tag)
    return tags
```

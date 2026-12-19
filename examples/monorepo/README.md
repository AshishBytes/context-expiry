# Monorepo example

A small workspace with nested instruction files and Cursor rules. Problems are planted on purpose.

```bash
context-expiry examples/monorepo --today 2027-01-15             # root files and .cursor/rules only
context-expiry examples/monorepo --today 2027-01-15 --recursive # every package too
context-expiry examples/monorepo --today 2027-01-15 --recursive --format sarif
```

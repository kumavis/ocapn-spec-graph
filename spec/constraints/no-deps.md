---
id: no-deps
kind: constraint
scope: all
check: imports
---
# No runtime dependencies

- **NODEPS-1** Generated code imports no npm package. Only `node:` built-ins
  (Node 22) and web-standard globals.

---
id: syrup-0026
kind: hole
about: [SYRUP-ENC-15, SYRUP-ENC-17]
found-by: adversary-code
class: contradiction
status: open
blocks: false
blocks-reason: the cost is linear in the size of the value the caller passed, and the caller is our own code
evidence: []
---
# The encode cost bound is stated in output bytes, but the struct shape check reads the whole entries array first

SYRUP-ENC-15 step 1 checks that every element of a struct's `entries` is a
2-element array "before any key is walked", ahead of the output count of
step 4. The Resources prose bounds encode by n, "the final value of the running
output count", and says encode "never walks more than maxOutputBytes + 1
values". For `encode({ kind: 'struct', entries: k pairs }, { maxOutputBytes: 1 })`
the count stops at 2 and `LIMIT_SIZE` is thrown, yet the shape check costs
O(k): 5.6 ms at k = 1e5, 46.8 ms at 8e5, 176 ms at 6.4e6 (generation 3). The
code follows ENC-15. Not blocking: the cost is linear in the size of the value
the caller passed, and the caller is our own code.

## Resolution

Proposed: keep the shape check; restate the bound as linear in the output
count plus the number of struct entries examined, and drop "never walks more
than maxOutputBytes + 1 values" in favour of "never writes more than". Add an
R row: time grows with k for the input above, and stays bounded for a list of
k elements.

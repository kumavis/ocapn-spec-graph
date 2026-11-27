---
id: syrup-helpers-do-not-validate
kind: decision
status: convention
affects: [SYRUP-HELP-2, SYRUP-HELP-3, SYRUP-HELP-4]
sources: [syrup#D14, syrup#D17]
---
# The symbol/struct/record helpers only build frozen values

## Decision

The helpers neither sort, nor check duplicates, nor validate names; all
validation is in `encode`, so there is one rule for what is valid. Chosen by
the syrup author (D14). messages MSG-WALK-5 relies on `struct()` not rejecting
duplicate keys.

Triage: convention — helper behaviour only; encode applies the rules.

## Alternatives

- **Validating helpers**: SYRUP-HELP-2..4 gain error cases (and MSG-WALK-5
  could throw). Not chosen.

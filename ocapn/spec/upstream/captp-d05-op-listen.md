---
id: captp-d05-op-listen
kind: upstream
source: ocapn:draft-specifications/CapTP Specification.md
section: op:listen
lines: 656-699
sha256: 9c1d700a9ec348f41f6fa63a358f810a9c74952ae6b5a115443c542e53c82709
affects: [ORD-LSN-1, ORD-LSN-2, ORD-RES-2]
---
`<op:listen to-desc listen-desc>` (`desc:export | desc:answer`;
`desc:import-object | desc:import-promise`) asks to be notified when a
promise is fulfilled with a value, broken, or "Eventually fulfilled with a
promise on our peer" or "on a third peer". "Any notification is considered to
conclude the `op:listen` interaction"; further notifications need further
`op:listen`s. `to-desc` MUST correspond to a promise on the remote side and
`listen-desc` "MUST be a `desc:import`". On receipt a mechanism MUST be set
up to fulfill or break the resolver when a resolution is available, and if
one already is, the resolver MUST be fulfilled or broken. It "should NOT be
notified when the promise is fulfilled with another promise on the same peer
unless that promise has been settled".

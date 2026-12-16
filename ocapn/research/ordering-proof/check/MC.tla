-------------------------------- MODULE MC --------------------------------
(* Constant values for the TLC runs of OrderingGen.                        *)
EXTENDS OrderingGenProps
\* two vats, each holding a presence of the other's object
H2   == [a |-> "A", b |-> "B"]
HO2  == [A |-> {"b"}, B |-> {"a"}]
\* two vats, B has two objects (b, b2), A one; A holds b, B holds a
H2b  == [a |-> "A", b |-> "B", b2 |-> "B"]
\* three vats in a line: A holds b, B holds c
H3   == [a |-> "A", b |-> "B", c |-> "C"]
HO3  == [A |-> {"b"}, B |-> {"c"}, C |-> {}]
\* three vats, everyone holds everyone's object
HO3f == [A |-> {"b", "c"}, B |-> {"a", "c"}, C |-> {"a", "b"}]
\* two vats, A has two objects
H2a  == [a |-> "A", a2 |-> "A", b |-> "B"]
HO2a == [A |-> {"b"}, B |-> {"a", "a2"}]
NoScript == <<>>
S(v, on, ask, after) == [k |-> "send", v |-> v, on |-> on, ask |-> ask, after |-> after]
R(v, of, to) == [k |-> "res", v |-> v, of |-> of, to |-> to]
O(o) == <<"o", o>>
Q(i) == <<"q", i>>
\* pingpong3 of ORD-WL-1: bob@B, a@A, a2@A; A holds bob, B holds a and a2
HPP3  == [a |-> "A", a2 |-> "A", bob |-> "B"]
HOPP3 == [A |-> {"bob"}, B |-> {"a", "a2"}]
\* the order of application actions of the PR #277 trace in
\* spec/holes/evidence/ordering/adv-2026-12-07/traces/pr277_pingpong3_E2EFifo.txt
\* messages: 1 = x, 2 = y, 3 = y2, 4 = z, 5 = w
PP3a == <<S("A", O("bob"), TRUE, 0), S("B", O("a"), TRUE, 1), R("B", 1, Q(2)),
          S("A", O("bob"), TRUE, 2), R("A", 2, Q(3)),
          S("A", Q(1), FALSE, 0), S("A", Q(1), FALSE, 0), R("B", 3, O("a2"))>>
\* pingpong: bob@B, a@A; x, y (in x's turn, ans_x -> q_y), y's answer -> bob; 1 = x, 2 = y, 3 = z, 4 = w
HPP  == [a |-> "A", bob |-> "B"]
HOPP == [A |-> {"bob"}, B |-> {"a"}]
PPa == <<S("A", O("bob"), TRUE, 0), S("B", O("a"), TRUE, 1), R("B", 1, Q(2)),
         S("A", Q(1), FALSE, 0), R("A", 2, O("bob")), S("A", Q(1), FALSE, 0)>>
\* handoff: bob@B, carol@C; A holds bob, B holds carol; 1 = x, 2 = z, 3 = w
HHO  == [bob |-> "B", carol |-> "C"]
HOHO == [A |-> {"bob"}, B |-> {"carol"}, C |-> {}]
HOa == <<S("A", O("bob"), TRUE, 0), S("A", Q(1), FALSE, 0), R("B", 1, O("carol")),
         S("A", Q(1), FALSE, 0)>>
\* four parties (research/pr277-four-party/CONSTRUCTION.md): bob@B, c1@C,
\* d1@D, a2@A; A holds bob, B holds c1, C holds d1, D holds a2.
\* 1 = x, 2 = y1, 3 = y2, 4 = y3, 5 = z, 6 = w
H4  == [bob |-> "B", c1 |-> "C", d1 |-> "D", a2 |-> "A"]
HO4 == [A |-> {"bob"}, B |-> {"c1"}, C |-> {"d1"}, D |-> {"a2"}]
P4a == <<S("A", O("bob"), TRUE, 0), S("B", O("c1"), TRUE, 1), R("B", 1, Q(2)),
         S("C", O("d1"), TRUE, 2), R("C", 2, Q(3)),
         S("D", O("a2"), TRUE, 3), R("D", 3, Q(4)),
         S("A", Q(1), FALSE, 0), S("A", Q(1), FALSE, 0), R("A", 4, O("a2"))>>
\* chain of ORD-WL-1: bob@B, carol@C; A holds bob, B holds carol.
\* 1 = x, 2 = y (bob's turn: ans_x -> q_y), 3 = z, 4 = w; carol resolves y's answer to carol
CHa == <<S("A", O("bob"), TRUE, 0), S("B", O("carol"), TRUE, 1), R("B", 1, Q(2)),
         S("A", Q(1), FALSE, 0), R("C", 2, O("carol")), S("A", Q(1), FALSE, 0)>>
\* bounceq of ORD-WL-1: bob@B, a@A; A holds bob, B holds a.  1 = x, 2 = z (asks;
\* B forwards it with a question of its own), 3 = u, 4 = w (on z's answer)
BQa == <<S("A", O("bob"), TRUE, 0), S("A", Q(1), TRUE, 0), R("B", 1, O("a")),
         S("A", Q(2), FALSE, 0), R("A", 2, O("a")), S("A", Q(2), FALSE, 0)>>
=============================================================================

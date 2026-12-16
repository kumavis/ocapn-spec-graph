-------------------------------- MODULE MC --------------------------------
(* Constant values for the TLC runs of OrderingGenV2: the same vats,       *)
(* objects, homes and presences as ../../check/MC.tla, with the objects    *)
(* and the presences listed as sequences.                                  *)
EXTENDS OrderingGenV2Props
H2   == [a |-> "A", b |-> "B"]
OS2  == <<"a", "b">>
PS2  == <<<<"A", "b">>, <<"B", "a">>>>                    \* old HO2
H2b  == [a |-> "A", b |-> "B", b2 |-> "B"]
OS2b == <<"a", "b", "b2">>
H3   == [a |-> "A", b |-> "B", c |-> "C"]
OS3  == <<"a", "b", "c">>
PS3f == <<<<"A", "b">>, <<"A", "c">>, <<"B", "a">>, <<"B", "c">>, <<"C", "a">>, <<"C", "b">>>>  \* old HO3f
NoScript == <<>>
S(v, on, ask, after) == [k |-> "send", v |-> v, on |-> on, ask |-> ask, after |-> after]
R(v, of, to) == [k |-> "res", v |-> v, of |-> of, to |-> to]
O(o) == <<"o", o>>
Q(i) == <<"q", i>>
HPP3  == [a |-> "A", a2 |-> "A", bob |-> "B"]
OSPP3 == <<"a", "a2", "bob">>
PSPP3 == <<<<"A", "bob">>, <<"B", "a">>, <<"B", "a2">>>>  \* old HOPP3
PP3a == <<S("A", O("bob"), TRUE, 0), S("B", O("a"), TRUE, 1), R("B", 1, Q(2)),
          S("A", O("bob"), TRUE, 2), R("A", 2, Q(3)),
          S("A", Q(1), FALSE, 0), S("A", Q(1), FALSE, 0), R("B", 3, O("a2"))>>
HPP  == [a |-> "A", bob |-> "B"]
OSPP == <<"a", "bob">>
PSPP == <<<<"A", "bob">>, <<"B", "a">>>>                  \* old HOPP
PPa == <<S("A", O("bob"), TRUE, 0), S("B", O("a"), TRUE, 1), R("B", 1, Q(2)),
         S("A", Q(1), FALSE, 0), R("A", 2, O("bob")), S("A", Q(1), FALSE, 0)>>
HHO  == [bob |-> "B", carol |-> "C"]
OSHO == <<"bob", "carol">>
PSHO == <<<<"A", "bob">>, <<"B", "carol">>>>              \* old HOHO
HOa == <<S("A", O("bob"), TRUE, 0), S("A", Q(1), FALSE, 0), R("B", 1, O("carol")),
         S("A", Q(1), FALSE, 0)>>
H4  == [bob |-> "B", c1 |-> "C", d1 |-> "D", a2 |-> "A"]
OS4 == <<"bob", "c1", "d1", "a2">>
PS4 == <<<<"A", "bob">>, <<"B", "c1">>, <<"C", "d1">>, <<"D", "a2">>>>  \* old HO4
P4a == <<S("A", O("bob"), TRUE, 0), S("B", O("c1"), TRUE, 1), R("B", 1, Q(2)),
         S("C", O("d1"), TRUE, 2), R("C", 2, Q(3)),
         S("D", O("a2"), TRUE, 3), R("D", 3, Q(4)),
         S("A", Q(1), FALSE, 0), S("A", Q(1), FALSE, 0), R("A", 4, O("a2"))>>
CHa == <<S("A", O("bob"), TRUE, 0), S("B", O("carol"), TRUE, 1), R("B", 1, Q(2)),
         S("A", Q(1), FALSE, 0), R("C", 2, O("carol")), S("A", Q(1), FALSE, 0)>>
BQa == <<S("A", O("bob"), TRUE, 0), S("A", Q(1), TRUE, 0), R("B", 1, O("a")),
         S("A", Q(2), FALSE, 0), R("A", 2, O("a")), S("A", Q(2), FALSE, 0)>>
\* Phase 3: a flush behind a two-step promise chain (vats A = Holder, B =
\* Shortener).  A asks b (1); B asks its own b (2), A sends on its question
\* (3), B resolves answer 1 to its question 2, then question 2 to its
\* presence of a (a flush to A, if A listens), and A sends again (4).
FLa == <<S("A", O("b"), TRUE, 0), S("B", O("b"), TRUE, 1), S("A", Q(1), FALSE, 0),
         R("B", 1, Q(2)), R("B", 2, O("a")), S("A", Q(1), FALSE, 0)>>
\* Phase 3: a flush whose committed target is a gift question back to the
\* Holder (vats A = Holder, B = Shortener, C gives B a reference to A's a).
H3g  == [a |-> "A", b |-> "B", c |-> "C"]
OS3g == <<"a", "b", "c">>
PS3g == <<<<"A", "b">>, <<"B", "c">>, <<"C", "a">>>>
FLb == <<S("A", O("b"), TRUE, 0), S("B", O("c"), TRUE, 1), R("B", 1, Q(2)),
         S("A", Q(1), FALSE, 0), R("C", 2, O("a")), S("A", Q(1), FALSE, 0)>>
=============================================================================

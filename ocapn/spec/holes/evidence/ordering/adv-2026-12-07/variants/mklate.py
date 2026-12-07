import sys
# prlate: the PR #277 variant, but the first Shortener forwards its Holder's message to the
# second Shortener only once that Shortener has received the confirmation (it is no longer on the wire)
s = open(sys.argv[1]).read()
a = '''                 /\\ (~OrdFwdUntil \\/ s.cells[b.fl].k = "flush")
'''
b = a + '''                 /\\ ~\\E i \\in 1..Len(s.chan[<<v, b.old.peer>>]) :
                       /\\ s.chan[<<v, b.old.peer>>][i].op = "fulfill"
                       /\\ s.chan[<<v, b.old.peer>>][i].val = [t |-> "import-object", pos |-> <<"res", v, s.cells[b.f].to>>]
'''
assert s.count(a) == 1
open(sys.argv[2], 'w').write(s.replace(a, b))

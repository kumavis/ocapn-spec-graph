# The exchange of test_abort_before_setup, with the suite's own classes, made
# deterministic: the suite peer sends op:abort, waits until it has read the
# unit's end of stream, and only then writes (setup_session writes
# op:start-session, then reads), then writes once more after a pause, then
# closes as tearDown does (CapTPSession.close: op:abort, then close).
# usage: python3 -I afterend.py <suite-dir> <locator> <runs>
import sys, time, socket
suite_dir, locator, runs = sys.argv[1], sys.argv[2], int(sys.argv[3])
sys.path.insert(0, suite_dir)
from utils.ocapn_uris import OCapNPeer
from utils.captp_types import OpAbort
from netlayers.testing_only_tcp import TestingOnlyTCPNetlayer
peer = OCapNPeer.from_uri(locator)
nl = TestingOnlyTCPNetlayer(peer.hints.get("host"))
ok = bad = 0
for i in range(runs):
    remote = nl.connect(peer)
    remote.send_message(OpAbort("test-abort-before-setup"))
    remote.connection.settimeout(10)
    eof = remote.connection.recv(1, socket.MSG_PEEK)   # b'' once the unit's FIN is here
    try:
        assert eof == b"", eof
        try:
            remote.setup_session("1.0")
            raise AssertionError("setup_session returned")
        except ConnectionAbortedError:
            pass  # what the suite expects
        time.sleep(0.02)
        remote.send_message(OpAbort("again"))
        time.sleep(0.02)
        remote.send_message(OpAbort("and again"))
        remote.close()
        ok += 1
    except Exception as e:
        bad += 1
        print("ERR", type(e).__name__, e)
        try: remote.connection.close()
        except Exception: pass
print(f"after-end writes: {ok} ok, {bad} failed of {runs}")

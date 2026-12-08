# Stub of the `stem` Tor controller library, for the conformance harness only.
#
# The pinned ocapn-test-suite's test_runner.py imports netlayers.onion
# unconditionally, and that module does `import stem.process` at import time,
# even when the locator under test uses the tcp-testing-only transport. stem
# is not installed here and the harness never uses the onion netlayer, so
# conformance/run.ts puts this directory on PYTHONPATH to satisfy the import.
# Nothing in it works: using the onion netlayer raises.

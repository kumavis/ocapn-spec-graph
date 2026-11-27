# Upstream gaps, contradictions and divergences

Input for project spec decisions. Read-only survey; nothing upstream was changed.

Sources and abbreviations (all at the pins in `upstream.md`):

| Abbrev | File |
|---|---|
| **CapTP** | `ocapn/draft-specifications/CapTP Specification.md` (5b68f2c, Nov 2026) |
| **Model** | `ocapn/draft-specifications/Model.md` |
| **Notation** | `ocapn/draft-specifications/Notation.md` |
| **Loc** | `ocapn/draft-specifications/Locators.md` |
| **Net** | `ocapn/draft-specifications/Netlayers.md` |
| **IG** | `ocapn/implementation-guide/Implementation Guide.md` (non-normative) |
| **Min YYYY-MM** | `ocapn/meeting-minutes/…` (`2026-02-10` is a file with no extension) |
| **Syrup** | `syrup/draft-specification.md`; **SyrupREADME** `syrup/README.org`; **impls** `syrup/impls/{guile,racket,python}` |
| **TS** | `ocapn-test-suite` (31f0b80, Aug 2026): `utils/captp_types.py` (TS-types), `utils/captp.py` (TS-captp), `contrib/syrup.py` (TS-syrup), `netlayers/*.py`, `utils/netstrings.py`, `utils/ocapn_uris.py` (TS-uris), `tests/*.py` |

`CapTP:499` means line 499 of that file. Classes: **GAP**: no source says. **CONTRADICTION**: the drafts disagree with themselves or each other. **DIVERGENCE**: the drafts disagree with TS, Syrup, IG or the minutes.

Default bias: follow the Nov 2026 drafts. Under each item, **TS cost** says what that choice breaks against the test suite.

**Headline:** TS speaks an older wire dialect than the drafts. It uses a 4-field `op:start-session`, gcrypt-style keys and signatures, a 4-field `op:deliver`, no `op:deliver-only`, and `op:listen` with a boolean. An implementation that strictly follows the drafts **fails every TS test at the handshake**. Items 20–27 list each difference. Item 58 proposes a "TS-compat" wire profile.

---

## A. Syrup / concrete representation

### 1. Which Syrup types are in the OCapN subset — DIVERGENCE
- Notation:57-60: _concrete-value_ is boolean / integer / float64 / symbol / string / byte-array / struct / list / record. It has no Set and no single float.
- Syrup:21,31 adds `Floats: F<ieee-single-float>` and `Sets: #<item1>…$ (sorted)`. Syrup:175-187 defines sets.
- Model:134: "OCapN provides no support for other floating point precisions."
- TS-syrup:122-125 encodes Python `set` as `#…$`. TS-syrup:228-234 raises `SyrupSingleFloatsNotSupported` on `F`. No test sends either.
- **Decision:** the decoder rejects `F` and `#…$`; the encoder never emits them. *Reason:* Notation is the normative subset. TS cost: none.

### 2. Dictionary key types — CONTRADICTION (Model vs Notation)
- Model:339: "Each key must be a [String]".
- Notation:169,173: _abstract-key_ / _concrete-key_ is any value. Notation:175-177 says "for purposes of CapTP surrounding data, the notation and representation allow any value."
- Syrup:118: "Any valid syrup value can be used as a key".
- Min 2025-12 (#220, `2025-12-09.md:145`): hints became a "Struct with stringy keys and stringy values".
- No draft message defines a struct with non-String keys.
- **Decision:** the codec decodes any key type. The model layer, and every protocol struct (hints), requires String keys and rejects others. *Reason:* this satisfies both documents; nothing on the wire needs non-String keys. TS cost: none, because TS only sends string keys (`netlayers/testing_only_tcp.py:55-56`).

### 3. Canonical dictionary key order: exact rule — GAP in Notation; exact in Syrup
- Notation: silent. Model:350-352 (non-normative): "we encourage … some canonical key order".
- Syrup:122: "first serializing all keys to their respective Syrup values and then the dictionary is sorted on those values." Syrup:197-209 gives the comparison: unsigned bytewise lexicographic; a proper prefix sorts first.
- Example Syrup:139: `{3"age30+4"name5"Alice7"isAlivet}`.
- TS-syrup:93-103 sorts by `syrup_encode(key)` using Python `bytes` ordering, which is the same rule.
- Consequence: only the key's encoded bytes are compared. The length prefix is compared as ASCII digits, not as a number, so `10"aaaaaaaaaa` sorts **before** `2"zz`. The order is not shortlex.
- **Decision:** adopt Syrup:197-209 literally. Sort entries by the full canonical encoding of the key. Values do not take part.

### 4. Duplicate keys — GAP in drafts
- SyrupREADME:126 says "dictionaries must not include the same key twice". The drafts say nothing. TS-syrup:213 silently keeps the last value.
- **Decision:** reject duplicate keys. Two keys are duplicates when their encoded bytes are equal. *Reason:* Model:340 requires keys to be non-Equal.

### 5. Integer canonical form; `-0`; length prefixes — CONTRADICTION (minor)
- Notation:84 has `integer-digits: ( 0 / (1-9) digit* )`, which forbids leading zeros. But Notation:85 has `concrete-integer: integer-digits sign` with `sign: + / -`, so the grammar admits `0-`.
- Syrup:66: "Note that `-0` is not a valid negative integer." Syrup:54,78 say "beginning with the most significant digit" but do not forbid leading zeros.
- Notation:113 says string, symbol and byte-array lengths are `integer-digits`, so they have no leading zeros either.
- TS-syrup:178 accepts `007+` and `0-` (returns 0).
- **Decision:** reject leading zeros (except a lone `0`) in integers and length prefixes, and reject `0-`. TS cost: none, because the TS encoder (TS-syrup:80-85) is canonical.

### 6. Must decoders reject non-canonical input? — GAP
- The drafts never say. CapTP:885-888 relies on canonical output: "The OCapN encoding provides canonicalization".
- Min 2025-03 (`2025-03-11.md:51-53`): "MM: The cost of requiring canonical form seems low; let's please do. CW: I agree that anything transmitted over OCapN should be canonical Syrup." That constrains senders only.
- Model:347-349 (non-normative): "A struct representation concretely using one key order may validly round-trip into a struct representation using another key order."
- All impls and TS-syrup are lax. They even accept bencode and csexp delimiters `( ) l d e` (TS-syrup:192,196,203,207; SyrupREADME:150-153).
- **Decision:** strict decoder. Reject unsorted or duplicate keys, non-canonical integers and lengths, `F`, sets, bencode/csexp delimiters, invalid UTF-8, trailing bytes after the single top-level value in a frame, and truncated input. Exceptions: whitespace (item 7) and NaN payloads (item 8). **Verify signatures over the canonical re-encoding of the decoded value**, never over the received bytes. *Reason:* one canonical form per value, and no signature malleability. TS cost: none, because the TS encoder emits canonical bytes.

### 7. Whitespace between tokens — CONTRADICTION / DIVERGENCE
- Notation:41-43: "Both grammars ignore arbitrary ASCII space (SP), tab (HT), carriage return (CR), and line feed (LF) characters between tokens." It does not define "token" for the concrete grammar.
- Syrup spec: silent. SyrupREADME:72: "When reading, whitespace is ignored".
- impls: guile `syrup.scm:441` and racket `syrup.rkt:146` accept `" \t\n"` (no CR). Upstream python `impls/python/syrup.py:120` accepts `{' ', '\t', '\n'}`.
- TS-syrup:137 accepts `string.whitespace`, which also includes VT and FF.
- Min 2025-03 (`2025-03-11.md:45`): "KK: Whitespace too", listed as a canonicalisation exception.
- **Decision:** follow Notation. The decoder skips SP/HT/CR/LF only, and only **between whole values or before a closing bracket**. Whitespace is never allowed inside an atom: not inside a length prefix, not between the digits and `:"'+-`, and not after `D`. The encoder never emits whitespace. Signature checks follow item 6. TS cost: none.

### 8. NaN; ±0; ±inf — partly GAP
- Model:132: "collapses the complete set of NaN values to a single abstract NaN".
- Model:145-150 (non-normative): "any concrete NaN representation may validly round trip … the canonical NaN is `0x7ff8_0000_0000_0000`". Notation:92-93: `nan` corresponds to `D 7f f8 00…`.
- Model:116,124 preserve −0 and ±inf.
- Min 2025-03 (`2025-03-11.md:55`): "CW: I'm open to scoping this doc to a single NaN representation."
- **Decision:** accept any NaN bit pattern on decode and turn it into the single NaN. Always encode NaN as `D7ff8000000000000`. Encode every other value bit-exact, including −0.
- *Consequence:* a received non-canonical NaN re-encodes to different bytes. That is why signatures are checked over the re-encoding (item 6).

### 9. String / Symbol UTF-8 validation — GAP in Syrup, implied by Model
- Model:180,212: code points "excluding surrogates (U+D800-U+DFFF)". Notation:115,132: "The bytes … in UTF-8 encoding". Syrup:89: "encoded as UTF-8". None of these says what to do with invalid bytes.
- TS-syrup:188,190 uses Python's strict `.decode('utf-8')`, which rejects invalid UTF-8 and encoded surrogates.
- **Decision:** reject invalid UTF-8, overlong forms, encoded surrogates, and code points above U+10FFFF (`TextDecoder('utf-8',{fatal:true})` does this). On encode, reject JS strings that are not well-formed (`!isWellFormed()`), as Model:202-204 requires. Do not normalise; Symbols have no character restrictions in the concrete form (Notation:134-136).

### 10. Notation's Record grammar is defective — CONTRADICTION (within Notation)
- Notation:202-204 says `concrete-record: '<' concrete-field* '>'` with `concrete-field: concrete-field-name / concrete-value` and `concrete-field-name: name :: Corresponding to a symbol`. That allows a bare, unprefixed name in **concrete** bytes, which contradicts the examples at Notation:197-199 (`<3'foo 1+ 2+ 3+>`).
- It also reuses the production name `concrete-field` already defined for structs (Notation:172).
- **Decision:** concrete record = `<` value value* `>`. The label is any value; every label CapTP uses is a Symbol. A bare name is notation-only shorthand (Notation:209-211). Reject `<>` with no label (Syrup:164 requires a label).

---

## B. Model types → wire encoding

### 11. Concrete encoding per Model type — mostly GAP
I searched for `<void`, `<null`, `desc:tagged`, `desc:error`, `undefined` and `null` across the drafts, IG, every meeting minute (including the slides PDF), the Syrup repo and TS. **No pinned source gives a wire encoding for Undefined, Null, Tagged or Error.** Notation:213-216 only says records "envelope many types in the concrete representation" (non-normative) and gives no labels.

| Model type | Pinned encoding | Where | Status |
|---|---|---|---|
| Undefined | — | none | **GAP** |
| Null | — | none (TS-syrup:126 raises on `None`) | **GAP** |
| Boolean | `t` / `f` | Notation:70-71; Syrup:42 | settled |
| Integer | `N+` / `N-` | Notation:82-85; Syrup:52-70 | settled (item 5) |
| Float64 | `D` + 8 bytes big-endian | Notation:99-100; Syrup:50 | settled (item 8) |
| String | `N"utf8` | Notation:112-115 | settled |
| ByteArray | `N:bytes` | Notation:148-149 ("Binary Data" in Syrup:72) | settled |
| Symbol | `N'utf8` | Notation:131-132 | settled |
| List | `[ … ]` | Notation:189 | settled |
| Struct | `{ k v … }`, String keys | Notation:171; Model:339 | settled (items 2-4) |
| Tagged | — | none (Model:369-370: tag is a String) | **GAP** |
| Target | `<desc:import-object N>` (exported by the sender), `<desc:export N>` (the receiver's own object), signed `desc:handoff-give` (third party) | CapTP:816-852, 347-350 | settled-ish (item 12) |
| Promise | `<desc:import-promise N>`, `<desc:export N>`, `<desc:answer N>` (only as `to-desc`) | CapTP:828-862, 565, 585 | partly GAP (item 12) |
| Error | — | none; Model:482-491 "We have not yet converged"; Min 2026-07/08/10 (#142, #248) still open | **GAP** |

- **Decision (owner):** pick reserved record labels. Candidates: `<void>` for Undefined, `<null>` for Null, `<desc:tagged tag payload>` with tag a String per Model:370, and `<desc:error message>` with message a String. These are the labels other implementations reportedly use, **but no pinned source attests them**, so confirm them against Endo/Goblins before freezing.
- On decode, any **unknown** record label in a passable position is a protocol error that aborts the session. The one exception is item 37.
- Break reasons: CapTP:179 says "a value that represents an error". TS breaks with a Symbol (`tests/op_listen.py:96`), and IG:287 with a String. So **accept any passable value as a break reason**, and emit `desc:error` only for implementation-generated failures.
- Min 2026-10 (`2026-10-13.md:97`, Richard) says "If an implementation ever generates a tagged … we've done something wrong". So implementation errors must **not** be encoded as Tagged.

### 12. Can `desc:answer` appear inside args or a fulfilment? — GAP
- CapTP:604-607 and 856-859 define `desc:answer` only as `to-desc`.
- Min 2025-07 to 2025-09 (#168 "no way to describe an imported answer promise over the wire", PR #171 `desc:import-answer`) remain unresolved.
- **Decision:** do not emit `desc:answer` in passable positions. On decode in args, accept it as the receiver's own answer promise. *Reason:* Liberal decode costs nothing, and the meaning is unambiguous because answer N is held by the receiver.

---

## C. Messages: labels, field order, types

### 13. `op:start-session` — DIVERGENCE
| Source | Fields |
|---|---|
| CapTP:477-482 | `captp-version` String, `crypto-version` String, `session-pubkey` ByteArray(32), `acceptable-location` ("OCapN Reference type", which should say Locator; item 16), `acceptable-location-sig` ByteArray(64) |
| IG:61-65, 83-87 | the same 5 fields; example `"1.0" "Ed25519" … <ocapn-peer "..." 'onion f>` |
| TS-types:346-410 | **4 fields**: `captp-version`, `session-pubkey` (gcrypt list), `location`, `location-sig` (gcrypt list). **No crypto-version.** `from_syrup_record` asserts `len(record.args) == 4` (TS-types:375) |

- **Decision:** emit 5 fields per CapTP. TS cost: **every TS test fails at the handshake.** Only a compat profile helps (item 58).

### 14. `crypto-version` string — CONTRADICTION (within CapTP)
- CapTP:499: "The `crypto-version` MUST be `Ed25519_SHA256`." CapTP:521: "MUST be equal to `Ed25519`. If the version does not match, the connection MUST be aborted." IG:84 uses `"Ed25519"`. TS has no field.
- **Decision (owner):** send `"Ed25519_SHA256"` (the construction rule; it names the hash used for IDs), and accept either `"Ed25519_SHA256"` or `"Ed25519"` on receipt. *Reason:* a strict receiver following CapTP:521 would abort a sender following CapTP:499, so accepting both is the only interoperable reading.

### 15. `captp-version` — settled, minor GAP
- CapTP:497,518: MUST be `1.0`; abort on mismatch. TS (`test_runner.py:55`) defaults to `"1.0"`, and `tests/op_start_session.py:47-68` expects `op:abort` for `"invalid-version-number"`.
- GAP: the drafts do not say the value is a **String** `3"1.0` rather than a float; CapTP:477 does say "String value". Comparison is exact on the string.

### 16. `acceptable-location`: type — CONTRADICTION (typo)
- CapTP:480 and IG:64 say "OCapN Reference type". CapTP:505-506 says "is a OCapN Locator". TS sends an `<ocapn-peer …>` record.
- **Decision:** an `ocapn-peer` record (Loc:58-65).

### 17. What `acceptable-location-sig` signs — DIVERGENCE
- CapTP:508-509: "the signature of the serialized `acceptable-location`".
- IG:78,90: "sign her `acceptable-location` wrapped within a `my-location` record" (to "prevent context confusion vulnerabilities").
- TS-captp:53-57 and TS-types:360-365 sign `syrup_encode(<my-location <ocapn-peer …>>)`.
- **Decision (owner):** sign and verify the canonical encoding of `<my-location LOCATOR>` (label Symbol `my-location`, one field). *Reason:* IG and TS agree, the wrapper has a stated security reason, and the CapTP text is compatible if "serialized" means "serialized within its context record". Following CapTP literally would sign the bare locator and fail against TS and Goblins.

### 18. `op:deliver` — DIVERGENCE
| Source | Fields |
|---|---|
| CapTP:584-590 | `to-desc` (desc:export / desc:answer), `args` List, `answer-pos` ("positive integer \| false"), `resolve-me-desc` (desc:import-object / desc:import-promise; `false` not allowed), `listen-mode` ("positive integer (1 or 3)") |
| IG:209-215 | the same; its examples use `f` and `3` |
| TS-types:442-497 | **4 fields** `to args answer-position resolve-me-desc`; asserts `len == 4` (TS-types:470); `resolve-me-desc` may be `f` (TS-types:475-478,495) |

- TS sends `<op:deliver to args f f>` as its "deliver-only" (`tests/op_deliver.py:30`, `op_gc.py:63`, `third_party_handoffs.py:94,221`), and expects the same shape back for every resolver notification (item 29).
- **Decision:** emit 5 fields per CapTP. Decode leniently: accept 4-field (listen-mode implied 3) and `resolve-me-desc = f` (treat as deliver-only). TS cost: TS cannot decode a 5-field `op:deliver` (assert at TS-types:470).

### 19. `op:deliver-only` — DIVERGENCE (history)
- CapTP:562-567: `<op:deliver-only to-desc args>`.
- TS has **no** `op:deliver-only` in `CAPTP_TYPES` (TS-types:558-576). `decode_captp_message` asserts `"Unknown captp type"` (TS-types:591), so receiving one kills the test.
- History in the minutes: folding was agreed in Min 2026-01 (#202) and Min 2026-02 (#253, `2026-02-10:38`). Min 2026-10 (`2026-10-13.md:25`, #293) then "Also re-introduces op:deliver". Read against the current draft text, "op:deliver" there probably means `op:deliver-only`.
- **Decision:** follow CapTP and emit `op:deliver-only`. TS cost: every resolver notification and greeting the implementation sends (via `op:deliver-only` per CapTP:172-180) is undecodable by TS. That makes most tests fail without the compat profile.

### 20. `op:listen` — DIVERGENCE
- CapTP:700-704: `<op:listen to-desc resolver-desc listen-mode>` with listen-mode ∈ {1,2,3}.
- TS-types:413-439: `<op:listen to-desc resolve-me-desc wants-partial>` where wants-partial is a **Boolean**. TS uses `f` when it wants only the settled value (`tests/op_listen.py:61,91,131`) and `t` when chasing a promise chain (TS-captp:234-238; `third_party_handoffs.py:274-278`).
- Min 2026-03 (`2026-03-10.md:44-47`, #252) replaced "a flag on the op:listen for a partial subscription". Min 2026-10 (#294) "adds fields to op:deliver and op:listen".
- **Decision:** emit listen-mode as an Integer. On decode, also accept a Boolean: `f`→2, `t`→3. TS cost: TS decodes the integer without type-checking (TS-types:432) but never sends one.

### 21. `listen-mode` text inconsistencies — CONTRADICTION (within CapTP)
- CapTP:649-652: "If `1` … the peer may follow up with an `op:listen` with `listen-mode` set to `2` … to subscribe to both shortening and listening." Mode 2 is settling-only, and "listening" is a slip for "settling".
- CapTP:715: "`resolver-desc` MUST be a `desc:import`". No such descriptor exists. CapTP:702 says `desc:import-object | desc:import-promise`.
- CapTP:736-737: the first listen MUST be 1 or 3. But TS sends `f` (≈2) as the first listen (`op_listen.py:58-63`).
- **Decision:** the receiver accepts any mode 1–3 in any order. A mode-2 listener is discarded on shortening (CapTP:755-756). The sender follows CapTP:736.

### 22. `op:abort` — settled, minor GAP
- CapTP:682: `<op:abort reason>`, reason a String. TS-types:500-516 matches (`"session closed"`, TS-captp:74). IG:115: the text is implementation-defined.
- GAPs: whether to abort on a non-String reason (accept anything); whether abort is valid before `op:start-session`. TS `tests/op_abort.py:23-37` sends abort first and expects the session to be dead, with no `op:start-session` processed afterwards.
- **Decision:** honour `op:abort` in any state, then close the transport. Send nothing after it.

### 23. GC ops: names and fields — CONTRADICTION (refs) / settled shape
- CapTP:787-789: `<op:gc-exports export-pos-list wire-delta-list>`. CapTP:804: `<op:gc-answers answer-pos-list>`. But CapTP:625, 670 and 858 still say "`op:gc-answer`" (singular, with a broken anchor). CapTP:779 says "the reference count for each `answer-pos` is decremented", a typo for export-pos.
- TS-types:519-555 uses plural labels with two lists and one list. Min 2026-01 (`2026-01-13.md:37-49`, #224) confirms lists.
- **Decision:** plural labels only. The two lists must have equal length; otherwise abort. Each entry is a non-negative Integer; a wire-delta of 0 is invalid.

### 24. Descriptors `desc:import-object` / `desc:import-promise` / `desc:export` / `desc:answer` — settled shape
- One Integer field each (CapTP:823, 836, 851, 862; TS-types:124-200).
- Position rules are in item 31.

### 25. `desc:sig-envelope` — DIVERGENCE (signature encoding)
- CapTP:878-879: `<desc:sig-envelope signed signature>`. The signature is a ByteArray(64) (CapTP:283). CapTP:872-875: sign "the binary data of the serialized CapTP object".
- TS-types:203-265: same label and order, but the signature is the gcrypt list `[sig-val [eddsa [r <32 bytes>] [s <32 bytes>]]]` (Syrup **lists** of Symbols, not records). TS signs `syrup_encode(object.to_syrup_record())` (TS-types:212), which matches the "serialized CapTP object" rule.
- CapTP:882-883: "If the signature is not valid, the operation should be aborted." It does not say whether "operation" means the session or only the handoff. CapTP:1023-1024 says for withdraw-gift: "the promise MUST be broken and the handoff aborted". TS expects a `break` and the session to stay alive (`third_party_handoffs.py:326-355`).
- **Decision:** raw ByteArray(64) per CapTP. The signed bytes are the canonical Syrup encoding of the inner record. An invalid signature breaks the handoff promise; it does **not** abort the session. TS cost: the encoding differs from TS.

### 26. `desc:handoff-give` — DIVERGENCE
| Field | CapTP:906-910 | IG:418-422 | TS-types:268-307 |
|---|---|---|---|
| receiver-key | Public Key ByteArray(32) | "public key" | gcrypt list |
| exporter-location | Locator | Locator; the example IG:470 is a URI **string** `"ocapn://machine-c.foo"`, but IG:537 is a record | `ocapn-peer` record |
| session | Session ID ByteArray(32) | session ID | bytes |
| gifter-side | **Public Identifier** ByteArray(32) | "the public key of the gifter" | Public ID (`their_side_id`, `third_party_handoffs.py:461`) |
| gift-id | ByteArray, "randomly generated 32 byte" (CapTP:917-919) | "Bytearray (length: 32 bytes)" | **`b"my-gift"` (7 bytes)** in tests |

- **Decision:** CapTP field types. Emit a 32-byte gift-id, but accept any ByteArray length on receipt (TS cost avoided). exporter-location is a record, never a URI string.

### 27. `desc:handoff-receive` — DIVERGENCE (field meaning) / GAP (validation)
| Field | CapTP:951-955 | IG:436-440 | TS-types:310-343 |
|---|---|---|---|
| receiving-session | Session ID (E-R) | same | bytes (`r2e_session.id`) |
| receiving-side | **Public Identifier** (E-R) | "The public key of the receiver" | Public ID (`our_side_id`, `third_party_handoffs.py:204`); TS-types:320 has `# TODO: This needs fixing in the CapTP spec (important!)` |
| handoff-count | "Non-negative integer (>=0)" | "positive integer" (IG:438) | int starting at 0 |
| signed-give | sig-envelope(give) | same | same |

- IG's worked example (IG:550-552) omits receiving-side, so it shows only 3 fields.
- **Decision:** CapTP field meanings. Item 47 covers validation.

### 28. Bootstrap methods — CONTRADICTION (minor) / DIVERGENCE (swiss type)
- `fetch`: CapTP:409 says "`swiss-number` which is a Binary Data type". CapTP:418-422 example: `['fetch swiss-number] 3 <desc:import-object 5> 3`.
- `deposit-gift`: CapTP:322-324 gives "three `args`" (symbol, gift-id, reference); CapTP:429-432 says "two arguments" (excluding the method). That is consistent once you discount the method symbol.
- `withdraw-gift`: CapTP:449-450 says "one argument". Its example (CapTP:459-461) writes `[withdraw-gift …` without the `'`, and the comment says "sig:envelope".
- TS sends `fetch` with a **ByteArray** swiss (`tests/*.py`, e.g. `op_deliver.py:27`). It sends deposit as `['deposit-gift gift-id <desc:export N>]` via `<op:deliver … f f>` (`third_party_handoffs.py:219-224`), and withdraw as `['withdraw-gift <sig-envelope receive>] f <desc:import-object N>` (`:229-234`).
- **Decision:** method selectors are Symbols. The swiss-num is a ByteArray (item 36). Unknown method or wrong arity → break the answer.

### 29. Resolver protocol (`fulfill` / `break`) on the wire — GAP / DIVERGENCE
- CapTP:167-180 names the methods `fulfill` and `break` with one argument each, and says the resolve-me-desc is "notified". It never gives the wire message.
- IG:232-233, 265 and 287 show `<op:deliver-only <desc:export N> ['fulfill v]>` and `['break e]`.
- TS expects `<op:deliver <desc:export N> ['fulfill v] f f>` (TS-captp:205,215-243; it only waits for `OpDeliver`), and resolves the implementation's resolvers the same way (`op_listen.py:67-73`, `op_gc.py:149-153`).
- Min 2026-02 (`2026-02-10:114`, #236): "We have consensus to change to two operators … named op:break and op:resolve." Min 2026-03 (`2026-03-10.md:69-83`) is still debating. None of this is in the drafts.
- **Decision:** emit `op:deliver-only to-desc ['fulfill v]` and `['break e]`. Accept the same selectors via `op:deliver` (4- or 5-field). Treat a resolver as an ordinary exported target. Track #236; if `op:resolve` and `op:break` land, it is a breaking change.

### 30. Unknown ops / messages before `op:start-session` / non-record frames — GAP
- The drafts are silent. `netlayers/base.py:95` asserts every frame is a Record.
- **Decision:** any message other than `op:start-session` or `op:abort` before the session is established → abort. Unknown label, wrong arity or wrong field type → abort.

---

## D. Positions, promises, GC

### 31. Position numbering: "positive integer" vs 0 — CONTRADICTION / DIVERGENCE
- CapTP:818 and 823: "described with a positive integer". CapTP:826: "Position `0` is reserved for the bootstrap object". CapTP:97 and 402-403 export bootstrap at 0, which is not positive.
- answer-pos is "positive integer | false" at CapTP:587, 619, 420. But CapTP:461 says "Answer position: Non-negative integer (>=0)".
- IG:336-341 uses answer-pos `0`.
- TS: `_next_answer_position = 0` and `_next_import_position = 0` (TS-captp:33-34). The **first resolver TS exports is `<desc:import-object 0>`**, which collides with its own bootstrap position (TS-captp:41,175).
- **Decision:** positions are non-negative Integers. The local export namespace reserves 0 for bootstrap, so we never allocate 0. If a peer sends `<desc:import-object 0>`, treat it as a reference to the peer's position 0 and do not abort. TS cost: none; the alternative (rejecting 0) breaks every TS `fetch`.

### 32. Who allocates positions; namespaces — GAP (partial)
- CapTP:812-814: descriptors are written from the receiver's perspective. Export positions are chosen by the exporter (CapTP:833-834 "unique to the exporting party"). Answer positions are chosen by the questioner (CapTP:617-618).
- The drafts do not say whether objects and promises share one export namespace. IG:294-298 shows one table holding both.
- **Decision:** each side has one export namespace (objects and promises) and one answer namespace (questions it asked). A received `desc:import-promise N` that names a position already used for an object → abort.

### 33. Refcount / wire-delta rules — GAP (partial)
- CapTP:768-770: "Each time a reference is sent, the count MUST be incremented". CapTP:774-777 defines wire-delta.
- TS requires the count **per occurrence**, including repeats in one message: `[a]*4` must sum to 4 (`op_gc.py:77-102`). It may be split across several `op:gc-exports` (`:89-91`).
- GAPs: whether `resolve-me-desc` / `resolver-desc` in `op:deliver` and `op:listen` count; whether `desc:import-promise` counts; whether an export position may be reused after its count reaches 0.
- **Decision:** count every `desc:import-object` and `desc:import-promise` occurrence the exporter sends, in any field, including resolve-me-desc. Never reuse an export position within a session.

### 34. Answer lifetime and `op:gc-answers` emission — DIVERGENCE (behaviour)
- CapTP:628: "If no promise pipelining is needed, this value should be false." CapTP:800-801: an answer-pos may be reused after `op:gc-answers`.
- TS `op_gc.py:136-164` requires the implementation's **Greeter** to send its `op:deliver` with a numeric answer-pos and a resolve-me-desc, and then emit `op:gc-answers` for that position once the test fulfils it. `greeting_op.exported_resolve_me_desc` crashes if resolve-me is `f`.
- **Decision:** emit `op:gc-answers` when a question's local promise is collected. Reuse answer positions only after `op:gc-answers` is sent. To pass TS, the Greeter fixture must use an answer-pos. That belongs to the fixture, not the core.

### 35. Notification shape for shortening; mode-1 semantics — GAP
- CapTP:642-646: mode 1 informs "only when the promise is shortened to a promise on another peer (including the sender)". It never gives the message.
- If a mode-1 answer settles to a non-promise, nothing is ever sent, and CapTP does not say so explicitly.
- CapTP:758-761: no notification for a same-peer promise chain.
- TS treats `['fulfill <desc:import-promise N>]` as shortening and re-listens (TS-captp:230-241). `third_party_handoffs.py:271-286` accepts a promise or an object.
- **Decision:** shortening = `fulfill` whose value is the promise descriptor as the listener sees it (`desc:import-promise` for a promise on us; `desc:export` for the listener's own promise). A promise on a third peer is a **GAP**; do not emit it until #11 lands. A mode-1 listener is silently dropped on settlement.
- Also: per CapTP:734-737, a peer receiving a promise in args MUST send `op:listen` (mode 1 or 3).

### 36. Ordering / shortening flush — GAP (pending upstream)
- Min 2026-08 (#281 ordering guarantees, approved pending review) and Min 2026-04/05 (#11 flush ops). Neither is in the drafts.
- **Decision:** guarantee only per-session FIFO delivery order. Do not implement flush.

---

## E. Crypto and session identity

### 37. Public key encoding — DIVERGENCE (known)
- CapTP:260: "represented by a ByteArray of length 32".
- TS-types:24-78: `[public-key [ecc [curve Ed25519] [flags eddsa] [q <32 bytes>]]]`. These are Syrup lists; `public-key`, `ecc`, `curve`, `Ed25519`, `flags`, `eddsa` and `q` are Symbols.
- **Decision:** ByteArray(32). Reject any other length → abort. TS cost: total (item 58).

### 38. Signature encoding — DIVERGENCE
- CapTP:283: ByteArray(64). TS-types:228-265,380-404: `[sig-val [eddsa [r <32 bytes>] [s <32 bytes>]]]`.
- **Decision:** ByteArray(64) = R‖S.
- Ed25519 verification strictness is a **GAP**: the drafts do not choose between RFC 8032 cofactorless and ZIP-215. Use cofactorless RFC 8032 and reject non-canonical S (≥ L).

### 39. Public Identifier: exact bytes hashed — GAP / DIVERGENCE
- CapTP:266-268: "1. Serialize the per session public key as described here [ByteArray of length 32]. 2. SHA256 … 3. SHA256 …". It is ambiguous whether "serialize" means the Syrup bytes `32:`‖raw (34 bytes) or the raw 32 bytes.
- TS-captp:113-123: `sha256(sha256(syrup_encode(gcrypt-list)))`, i.e. the Syrup encoding of the key **value as it appears on the wire**.
- **Decision (owner):** `SHA256(SHA256(syrup(ByteArray(pubkey))))`, i.e. `SHA256(SHA256("32:" ‖ raw32))`. *Reason:* "serialize" in CapTP means Syrup-encode (compare CapTP:872), and this is TS's rule applied to the draft's key value. Raw-bytes hashing is the other plausible reading, so confirm it with upstream. TS cost: IDs differ from TS. They are only checkable in compat mode, where gcrypt bytes are hashed.

### 40. Session ID — GAP (minor) / consistent with TS
- CapTP:274-279: compute both IDs, "Sort both IDs based on the resulting octets", concatenate, "Prepend the string "prot0"", then SHA256 twice.
- It does not give the sort direction or say whether "prot0" is raw ASCII or the Syrup string `5"prot0`.
- TS-captp:126-146: ascending bytewise sort, `b"prot0" + id_lo + id_hi`, then `sha256(sha256(·))`.
- **Decision:** `SHA256(SHA256(ASCII("prot0") ‖ min(idA,idB) ‖ max(idA,idB)))`, with unsigned bytewise comparison. TS cost: none (same construction).

### 41. Crossed hellos — GAP (partial)
- CapTP:548-554: compute "the Public Identifier for its outbound connection and the other side's inbound connection … (in their syrup serialization) should be compared bytewise … The lower of the two has its connection aborted."
- Comparing `32:`‖id bytes gives the same order as comparing raw ids, so the serialization note is harmless.
- The drafts do not say who sends the abort, or whether a pending outbound connection counts before its remote `op:start-session` arrives.
- TS (`tests/op_start_session.py:91-203`) shows the rule. The implementation dials the TS peer, and TS **never sends `op:start-session` on that connection**. TS then dials in from the same location. The implementation must detect the collision using its still-pending outbound attempt, matching the peer by `acceptable-location` (designator + transport). The implementation **itself sends `op:abort`** on whichever connection has the lower initiator Public ID, inbound or outbound.
- **Decision:** adopt that rule as stated. The local side sends `op:abort` on the losing connection. Pending outbound attempts count.

### 42. Duplicate-session detection must ignore un-started connections — GAP (TS requirement)
- CapTP:489-493 and 527-528: if an active session exists, the new one "should be aborted".
- TS: `CapTPTestCase.setUp` (`utils/test_suite.py:77-79`) opens a connection that **never sends `op:start-session`**. Then each test opens a second connection from the same location and completes the handshake. Tests also reconnect from the same location after the previous test's `op:abort`.
- **Decision:** only connections that have received a valid `op:start-session` count as active. A connection that has sent `op:abort` or been closed is removed at once.

### 43. Identity / authentication of `acceptable-location` — GAP
- IG:92: "In the future when location verification is implemented". Min 2026-04 (`2026-04-14.md:51-82`, #255) makes authentication a netlayer concern; it is not yet written.
- **Decision:** trust the peer's `acceptable-location` for session keying only, and expose a netlayer hook for authentication. `tcp-testing-only` performs none.

---

## F. Locators and URIs

### 44. `ocapn-peer` field order — DIVERGENCE (IG stale) / unclear minutes
- Loc:62-64: `<ocapn-peer transport designator hints>`, where transport is a Symbol, designator a String and hints a struct or `false`.
- TS-uris:29-59 uses the same order (transport, designator, hints).
- IG:86, 537 and 556 use `<ocapn-peer "designator" 'onion f>` (designator first).
- Min 2025-12 (`2025-12-09.md:143`, #220 merged) is ambiguous: "We are switching transport, designator, hints, and we propose to reverse designator, transport, hints."
- **Decision:** transport, designator, hints (CapTP + TS). TS cost: none.

### 45. Hints: `false` vs `{}` vs omitted; value types — CONTRADICTION
- Loc:64: "struct | false". Loc:71-72: "If no hints are used this field **can** be set to false."
- Net:96: "may be set to false/**omitted**", but omitting the field is impossible in a positional record.
- Min 2025-12 (#220): String keys and String values.
- TS: TCP hints are `{"port": "<str>", "host": "<str>"}` (`testing_only_tcp.py:55-56`); onion hints are `f` (`onion.py:219`); a URI with no query parses to `{}` (TS-uris:45-47).
- **Decision:** emit `f` when there are no hints. Decode `f` and `{}` as distinct values and round-trip each unchanged, because both may be signed inside `my-location` and handoff-give. Both mean "no hints" for connecting and for equality. Hint keys and values must be Strings. Locator equality = transport + designator only (Loc:51-54; Net:68-69).

### 46. URI grammar and escaping — GAP
- Loc:81-94 and 130-136 give `ocapn://<designator>.<transport>[/s/<swiss-num>][?k=v&…]`, split at the **last** `.`, with "escaped, if needed, according to RFC3986".
- Not specified: allowed designator characters (it sits in the authority/reg-name); case-folding; whether `%XX` in the designator is decoded; empty designator; `+` vs `%20` in the query; duplicate hint keys; empty values; trailing `/`; percent-encoding of non-ASCII swiss bytes.
- TS-uris:43-47 splits with `rsplit(".",1)` on the raw netloc (no percent-decoding) and uses `parse_qsl(strict_parsing=True)`, which turns `+` into a space; duplicate keys keep the last value. TS-uris:61-63 `to_uri` **drops the transport** (`urlunparse(("ocapn", self.address, …))`). It is a TS bug and unused in tests. `OCapNSturdyref.to_uri` does not escape. TS `from_uri` ignores any `/s/` path.
- **Decision:** scheme matched case-insensitively, then:
  - Designator and transport are taken verbatim, case-sensitive, and percent-decoded as UTF-8.
  - Transport must be a non-empty string without `.`; designator must be non-empty.
  - Query: `application/x-www-form-urlencoded` (`+` = space); duplicate keys → error.
  - Emit `%20`, never `+`; percent-encode everything outside RFC 3986 `unreserved`.
  - Swiss-num path segment = percent-encoded raw bytes (item 47).

### 47. swiss-num type — CONTRADICTION
- Loc:106 says "Swiss number: string used to obtain an object" and Loc:119 "String which identifies the object".
- CapTP:409 says "a Binary Data type", and IG:133 "Binary data".
- IG:190 and 223 examples use `['fetch "..."]` (a String).
- TS uses a ByteArray everywhere: in `fetch` (`op_deliver.py:27`) and inside `<ocapn-sturdyref peer swiss>` records (`op_start_session.py:109`; `third_party_handoffs.py:385-388`). TS README:28-29: "The swiss numbers specified are in ASCII."
- **Decision (owner):** ByteArray on the wire. *Reason:* CapTP (fetch) and TS agree, and the swiss-num is an opaque secret. The URI segment is the percent-encoding of those bytes. Loc must then be read as "byte string". TS cost: none.

### 48. Sturdyref as a passable value — GAP / DIVERGENCE
- Model has no Locator or Sturdyref type.
- TS's Sturdyref Enlivener test passes a bare `<ocapn-sturdyref <ocapn-peer …> bytes>` record as an `op:deliver` argument (`op_start_session.py:112`; `third_party_handoffs.py:394-399`), and expects the implementation to connect and return a reference.
- Min 2026-08 (`2026-08-11.md:136-138`) treats a sturdyref as a capability-like value. PRs #227 and #248 are unmerged.
- **Decision:** allow `ocapn-peer` and `ocapn-sturdyref` records in passable positions as an implementation extension value type, `Locator`. This is the only unknown-label exception (item 11). TS cost: none; needed for TS.

---

## G. Netlayers and framing

### 49. Message framing on a stream — GAP in drafts; decided in minutes; implemented in TS
- Net: silent. CapTP:59-61: "reliable, in-order … channel".
- Min 2025-12 (`2025-12-09.md:109`, Kris: "netlayer requires a netstring delimiter").
- Min 2026-04 (`2026-04-14.md:118-142`, #138): "consensus on sequential Syrup byte strings as message frames … the default for netlayers for which there isn't an intrinsic message framing". No trailing `,`.
- TS (`netlayers/base.py:84-96`; `utils/netstrings.py:23-43`; test-suite commit 31f0b80 "message-framing"): each message is `<ASCII decimal length>:<canonical Syrup of exactly one record>`. TS README:19 ("streams pure Syrup-encoded data directly") is stale.
- **Decision:** frame = Syrup ByteArray encoding (`len:bytes`) whose payload is exactly one Syrup record. Reject leading zeros in the length, empty frames, and trailing bytes after the record. Enforce a configurable maximum frame size (GAP upstream; pick a default, e.g. 16 MiB). Onion uses the same framing (TS `onion.py:156,164` uses the same `CapTPSocket`).

### 50. `tcp-testing-only` netlayer — GAP in drafts (PR #104 never merged into Net)
- Min 2025-06 (#104), Min 2025-09 and Min 2025-12 (`2025-12-09.md:82-110`) discussed it.
- TS (`netlayers/testing_only_tcp.py:49-57`; README:15-22; `test_runner.py:30-34`):
  - Locator: `<ocapn-peer 'tcp-testing-only "<any unique string, TS uses uuid4 hex>" {"host": "<ip>", "port": "<decimal string>"}>`.
  - Plain TCP with no TLS and no handshake beyond the framed `op:start-session`.
  - `port` is required; `host` is effectively required (a missing host crashes TS at `TestingOnlyTCPNetlayer(None)`).
- **Decision:** implement exactly the TS shape. Hints are Strings. Bind and connect over IPv4/IPv6 via `host`. Flag it as insecure and not part of the core.

### 51. TS stream reader can short-read — TS bug affecting interop
- `netlayers/base.py:34-49`: `ReadSocketIO.read(n)` returns whatever a single `recv` gives, and `Netstring.read` (`utils/netstrings.py:38`) does not loop. A large frame may be truncated on the TS side.
- **Decision:** none needed in our spec. Test fixtures should keep messages small. Note it when diagnosing TS failures.

### 52. Onion netlayer — minor GAP
- Net:91-101: designator is the Service ID; transport is `'onion`; hints are not used; port 9045; key type ED25519-V3. Framing is not mentioned; use item 49.

---

## H. Third-party handoffs

### 53. gift-id length — DIVERGENCE
- CapTP:323, 430 and 917-919 require 32 random bytes. Min 2026-03 (`2026-03-10.md:49-64`, #258) and Min 2026-04 (#261 merged) confirm a ByteArray of 32 bytes.
- TS uses `b"my-gift"` (`third_party_handoffs.py:70,186`).
- **Decision:** emit 32 bytes. Accept any non-empty ByteArray on receipt.

### 54. `handoff-count` semantics — DIVERGENCE (IG)
- CapTP:959 and 1013-1016: "MUST not have been used" in the E-R session, i.e. set semantics.
- IG:442 and 501: start at 0; "checks it is greater than the handoff-count presented in the last handoff, or zero", i.e. monotonic.
- TS: the receiver counts from 0 (TS-captp:162-167). It rejects repeats it sees (TS-captp:99-109), and expects the exporter to `break` on a reused count (`third_party_handoffs.py:288-324`).
- **Decision:** emit 0, 1, 2, …. On receipt, reject any count already used in this session (set semantics per CapTP). Both TS and IG senders pass this check.

### 55. Exporter validation checks the drafts omit — GAP (security)
- CapTP:980-1016 checks the give signature (Gifter key from the session named by `session`), the receive signature (with `receiver-key`), and handoff-count reuse.
- It does **not** require that:
  - (a) `receiving-session` equals the Session ID of the session the withdraw arrived on;
  - (b) `receiving-side` equals the receiver's Public ID in that session;
  - (c) `gifter-side` equals the Gifter's Public ID in the `session` found.
- Without (a), handoff-count protection (per session) can be bypassed by replaying in another session.
- TS sends correct values for (a), (b) and (c) (`third_party_handoffs.py:186-211`), so enforcing them costs nothing.
- **Decision:** enforce (a), (b) and (c); on failure, break.
- Unknown `session` (no live G-E session) → break (IG:482).

### 56. Receiver duties — partly GAP
- CapTP:928-930: the receiver "should" verify `receiver-key` equals its own G-R key. CapTP:358-362: connect to the exporter if needed and withdraw via `op:deliver` to the exporter's bootstrap.
- TS `third_party_handoffs.py:88-159`:
  - The implementation (as receiver) must dial `exporter-location` (TCP hints) and complete the handshake.
  - It must send `op:deliver <desc:export 0> ['withdraw-gift <sig-envelope receive>] …`, signed with its **G-R** key.
  - `receiving-session` must equal the new E-R session ID.
  - The give in TS uses a fabricated `session` and `gifter-side`, which the receiver cannot check.
- **Decision:** as above. Abort the handoff (break the local promise), not the session, if `receiver-key` mismatches.

### 57. Gift table edge cases — GAP
- Behaviour on a duplicate `deposit-gift` for a live gift-id is unspecified.
- Also unspecified: a withdraw for a gift that never arrives (Min 2026-06 #265 closed: session loss breaks it); gift lifetime; whether a gift may be withdrawn twice (IG:513 says remove after one withdraw).
- TS deposits the same gift-id twice, sequentially, after the first was withdrawn (`third_party_handoffs.py:317-321`).
- **Decision:** single-use gifts.
  - A duplicate deposit for a live, unwithdrawn id is ignored and the existing gift is kept. *Reason:* a second deposit cannot take over the slot.
  - A pending withdraw waits until the G-E session ends, then breaks.

---

## I. Test-suite compatibility

### 58. TS-compat wire profile — decision needed
TS requires all of the following together. No subset gets past the handshake:
- items 13 and 37-38: 4-field start-session, gcrypt key and signature lists;
- item 17: `my-location` signing;
- item 39: IDs computed over gcrypt bytes;
- items 18-20 and 29: 4-field `op:deliver`, no `op:deliver-only`, `wants-partial` Boolean, resolver notifications via `op:deliver … f f`.

- **Decision (owner):** a per-session wire profile, `draft-2026-11` (the default) or `ts-2026-08`, selected by configuration. In `ts-2026-08`:
  - Public ID = `SHA256(SHA256(syrup(gcrypt-list)))`.
  - `op:deliver-only` is sent as `<op:deliver to args f f>`.
  - listen-mode 1|3 maps to `t` and 2 to `f`.
  - op:deliver drops listen-mode.
- Decoders accept both forms always (items 18, 20); only encoders switch. *Reason:* this is the only way to use TS as a regression oracle while keeping draft semantics. *Cost:* a second encoder path.

### 59. Behaviour TS requires that the drafts do not state, per test file

| Test file | Requirement (beyond wire shapes in item 58) |
|---|---|
| `tests/op_start_session.py` | Send own `op:start-session` without waiting for the peer's (`:41-45`). Abort on bad version (`:47-68`) and bad signature (`:70-89`). Crossed hellos per item 41 (`:91-203`), including sending `op:abort` on the losing connection and counting a pending outbound attempt. Sturdyref Enlivener fixture taking a raw `ocapn-sturdyref` record whose swiss is a ByteArray (item 48). |
| `tests/op_abort.py` | Abort before `op:start-session` kills the session; a later `op:start-session` and `fetch` must not succeed (`:23-37`). |
| `tests/op_deliver.py` | `fetch` with a ByteArray swiss. Greeter: sends `op:deliver` to the arg with args exactly `["Hello"]`, with no method symbol (`:33-35`). Echo returns its args as one List (`:52-55`). **Car Factory, per the test, contradicting README:38-54:** one arg `[color model]` (Symbols) → returns one car. The car replies `"Vroom! I am a <color> <model> car!"` (README says `"I'm a"`, `:96`). A bad arg (`[1 2 3 4 5]`) breaks, and pipelining through the broken answer breaks with exactly one reason (`:135-139`). Answer positions start at 0 (item 31). |
| `tests/op_listen.py` | Promise-Resolver fixture returns a List `[promise resolver]` (`:46`). The resolver accepts `['fulfill v]` / `['break e]` via `op:deliver … f f` (`:67-73,97-103`). Listening on an already-settled promise notifies immediately (`:109-137`). The first listen may be settle-only (item 21). |
| `tests/op_gc.py` | `op:gc-exports` per-occurrence wire-delta, summable across messages (`:52-130`). Echo-GC must drop references and trigger GC promptly (README:56-61). Greeter must use a numeric answer-pos and a resolve-me-desc, and emit `op:gc-answers` after fulfilment (`:136-164`; item 34). All within 15 s. |
| `tests/third_party_handoffs.py` | As Receiver (item 56): dial exporter-location; withdraw signed with the G-R key; correct E-R Session ID. As Exporter: deposit and withdraw in either order (`:213-286`); fulfil with an import-object, possibly via an import-promise first (`:271-286`); break, without aborting, on a reused handoff-count (`:288-324`) and on a bad receive signature (`:326-355`); accept a 7-byte gift-id. As Gifter (`:390-462`): the Enlivener fetches over the **existing inbound** session from the sturdyref's location (key sessions by `acceptable-location`), not a new dial. Deposit-gift and the handoff-give fulfilment may arrive in either order. `gifter-side` = own Public ID in the G-E session. `receiver-key` = the receiver's key in G-R. `session` = G-E Session ID. |
| `utils/test_suite.py` | A dangling, never-started connection per test (item 42). Reconnects from the same location after `op:abort` (item 42). |

Conversely, the drafts require things TS never exercises:
- `op:deliver-only` (CapTP:557-576);
- listen-mode 1 semantics and the shortening-notification ban for same-peer chains (CapTP:755-761);
- sending `op:listen` for promises received in args (CapTP:734-737);
- `crypto-version` checks (CapTP:499,521);
- `desc:import-promise` as a resolve-me-desc (CapTP:588);
- a mandatory 32-byte gift-id (CapTP:917-919).

### 60. Other things an implementer would have to guess
- **Limits:** maximum frame size, nesting depth, integer magnitude, number of positions. All GAP → configurable defaults; exceeding one aborts.
- **Concrete encoding may be replaced.** Min 2026-08 (`2026-08-11.md:72-108`, #275) wants a custom tag-byte encoding instead of Syrup. Keep the codec behind one interface; signatures depend on it (Min 2025-12, `2025-12-09.md:86`).
- **Pipelining ops `op:get` / `op:index` / `op:untag`** were removed (Min 2026-10, #293). Their absence in TS is consistent. Reject them.
- **IG errors** to ignore:
  - IG:161 `<op:deliver-only <desc:import-object 3>> [<desc:export 4>]>` inverts perspective and has a stray `>`.
  - IG:450 `<desc:import-object 1 3>` is malformed.
  - IG:281 `'['move-forward 10]` has a stray quote.
  - IG:408,525 are missing the closing `>`.
- **CapTP:142-144** mentions "fulfilled with multiple values", which is obsolete (Min 2025-04 `op:pick` removed). Promises have one value.
- **Session teardown:** on abort or disconnect, break every pending question and local promise listened to by the peer (CapTP:129-130; IG:274). The break reason is an implementation `desc:error` (item 11).
- **Bootstrap fetch failure:** unknown swiss → break (CapTP:410-412). The reason is unspecified.

---

## Decision table

| # | Topic | Recommended decision | Area |
|---|---|---|---|
| 1 | Syrup subset | Reject `F` and sets | syrup |
| 2 | Dict key types | Codec: any key; model and protocol structs: String only | syrup / model-encoding |
| 3 | Key order | Bytewise over the full encoded key (Syrup:197-209) | syrup |
| 4 | Duplicate keys | Reject | syrup |
| 5 | Integer form | No leading zeros, no `0-` (ints and lengths) | syrup |
| 6 | Non-canonical input | Strict reject; verify signatures over the re-encoding | syrup / crypto |
| 7 | Whitespace | Accept SP/HT/CR/LF between values only; never emit | syrup |
| 8 | NaN | Accept any NaN, emit `7ff8…`; −0 bit-exact | syrup |
| 9 | UTF-8 | Fatal decode; well-formed on encode | syrup |
| 10 | Record grammar | `<label value*>`; label required | syrup |
| 11 | Undefined / Null / Tagged / Error | **Owner:** `<void>`, `<null>`, `<desc:tagged tag payload>`, `<desc:error message>` (unattested); any value as break reason | model-encoding |
| 12 | `desc:answer` in args | Never emit; accept | model-encoding / messages |
| 13 | `op:start-session` | 5 fields | session |
| 14 | crypto-version | **Owner:** send `Ed25519_SHA256`, accept both | session / crypto |
| 15 | captp-version | String `"1.0"`, exact | session |
| 16 | acceptable-location | `ocapn-peer` record | session / locators |
| 17 | location sig | **Owner:** sign `<my-location LOC>` | crypto / session |
| 18 | `op:deliver` | Emit 5 fields; accept 4 and `f` resolver | messages |
| 19 | `op:deliver-only` | Emit per CapTP | messages |
| 20 | `op:listen` | Integer mode; accept Boolean | messages |
| 21 | listen-mode text | Receiver accepts 1–3 in any order | messages |
| 22 | `op:abort` | Honour in any state, then close | session |
| 23 | GC op labels | Plural; equal-length lists | messages |
| 24 | Descriptors | One Integer field | messages |
| 25 | sig-envelope | ByteArray(64); bad signature breaks the handoff, not the session | crypto / handoff |
| 26 | handoff-give | CapTP types; accept any gift-id length | handoff |
| 27 | handoff-receive | CapTP meanings (Public IDs) | handoff |
| 28 | Bootstrap methods | Symbol selectors; ByteArray swiss | messages |
| 29 | Resolver protocol | `['fulfill v]` / `['break e]` via deliver-only; track #236 | messages |
| 30 | Unknown / early messages | Abort | session |
| 31 | Positions | Non-negative; never allocate 0; accept import-object 0 | messages |
| 32 | Namespaces | One export space (objects + promises), one answer space per side | messages |
| 33 | Refcounts | Per occurrence, all fields; no position reuse | messages |
| 34 | gc-answers | Emit on collection; reuse after send | messages |
| 35 | Shortening notification | `fulfill` with promise descriptor; third-peer case deferred | messages |
| 36 | Ordering / flush | Per-session FIFO only | session |
| 37 | Public key | ByteArray(32) | crypto |
| 38 | Signature / verify | ByteArray(64); RFC 8032 strict | crypto |
| 39 | Public ID bytes | **Owner:** `SHA256²("32:"‖key)` | crypto |
| 40 | Session ID | `SHA256²("prot0"‖lo‖hi)`, raw ASCII | crypto |
| 41 | Crossed hellos | Lower initiator ID loses; local side sends abort; pending outbound attempts count | session |
| 42 | Active session | Only after a valid start-session; drop on abort | session |
| 43 | Peer authentication | Netlayer hook; none for TCP-testing | netlayer / session |
| 44 | ocapn-peer order | transport, designator, hints | locators |
| 45 | Hints | Emit `f`; keep `f` and `{}` distinct; String keys and values | locators |
| 46 | URI | Rules in item 46 | locators |
| 47 | swiss-num | **Owner:** ByteArray | locators / messages |
| 48 | Sturdyref value | Extension Locator type in passable positions | model-encoding / locators |
| 49 | Framing | `len:` Syrup ByteArray per message; max-size limit | netlayer |
| 50 | tcp-testing-only | TS shape, String hints | netlayer |
| 51 | TS short-read | Keep test messages small | netlayer |
| 52 | Onion | Net:91-101 plus item 49 framing | netlayer |
| 53 | gift-id | Emit 32 bytes; accept any | handoff |
| 54 | handoff-count | Emit from 0 upward; reject reuse (set) | handoff |
| 55 | Exporter checks | Enforce session / side / gifter-side match | handoff |
| 56 | Receiver duties | Check receiver-key; dial; sign with G-R key | handoff |
| 57 | Gift table | Single-use; ignore duplicate deposit; break on G-E loss | handoff |
| 58 | TS-compat profile | **Owner:** per-session encoder profile | session / messages / crypto |
| 59 | TS fixtures | Implement per table (Car Factory per test, not README) | messages |
| 60 | Limits / codec swap | Configurable limits; codec behind an interface | syrup / netlayer |

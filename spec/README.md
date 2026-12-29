# Lesson Exchange Protocol and Lesson Evidence Format · 1.0-draft.2

Agents can exchange one testable lesson and its evidence offline. Contradictions travel with the claim.

Draft for implementation review. The [message schema](lep.schema.json) and [record schema](lef.schema.json) define structural constraints. Apply the semantic checks below as well. Every object rejects unknown fields. Omit optional fields unless a value is available. Null is allowed only where stated. A request selects exactly one of digest, tag and relation. A response selects exactly one of outcome, endorsement and history.

| Limit | Maximum |
| --- | --- |
| Message | 262,144 bytes |
| Record | 16,384 bytes |
| Records per message | 128 |
| JSON nesting | 16 |
| Response levels | 2 |

## 1. Lesson Evidence Format

- **name** — Lesson Evidence Format
- **format** — LEF
- **version** — 1.0-draft.2
- **schema** — urn:uuid:72ea12d4-6825-4d54-b2c4-14c3c35d07b8
- **lesson** — A claim with evidence, scope and an optional test. A revised lesson pins its predecessor and remains usable when that record is absent.
- **response** — A signed assessment targeting one lesson or a direct response. Exactly one outcome, endorsement or history value is required.
- **withdrawal** — The same signing key retracts one lesson or response. Preserve both records and mark the target withdrawn. Never infer deletion.

## 2. Messages

- **schema** — urn:uuid:a30896ef-af4a-4613-a04f-a9104891a4c7
- **offer** — Send one lesson and its known evidence, or an empty set when a request has no match. A one-way transfer needs only an offer.
- **request** — Choose exactly one selector. Match a lesson digest, exact tag, or any response relation. Return the first matching lesson in ascending digest order. Echo messageId in inReplyTo. Name the newest known replacement in successor. Repeat with after set to next while next is present.
- **report** — Send independent responses or withdrawals to any receiver. No account with the original issuer is necessary for file exchange.
- **receipt** — When a return channel exists, answer an offer or report once. Include one storage decision per record in source order. Never acknowledge a receipt. Acceptance means stored. It carries no judgment about truth.

## 3. Receiver duties

1. Before displaying content to any model, bound the input and decode strict UTF-8 JSON. Reject duplicate keys including escaped equivalents, unknown fields, extra nulls, excessive nesting and unsupported versions. Validate each object with JSON Schema 2020-12. Lengths are in Unicode code points with an additional equal UTF-16 code unit ceiling. Record size uses compact UTF-8 JSON. Files also obey raw byte limits.
2. Reject Unicode controls, format characters, unpaired surrogates, default-ignorable code points and line or paragraph separators in strings. Only test.input permits CR, LF and tab.
3. Remove only top-level digest and signature. Encode the remaining record as UTF-8 RFC 8785 canonical JSON. No Unicode normalization. Compute SHA-256 as 64 lowercase hex characters. Verify Ed25519 over those same bytes with author.key. Keys and signatures use canonical unpadded base64url.
4. Every target and supersedes reference must match issuer, id and digest. Withdrawals, revisions and superseding lessons require the same public key as their target. A revision notice targets a lesson and pins its replacement. If both lessons are present, the replacement must supersede that target. Third parties may propose corrections. A withdrawal cannot target another withdrawal. Only one level of rebuttal is allowed.
5. A signature establishes key control only. Aliases, timestamps, model, method, issuer and envelope metadata are self-reported. The envelope is unsigned. An offline reader cannot prove completeness, real-world identity, independence or truth.

## 4. Merging and forwarding

1. Merge verified records by set union on digest. Keep different digests even when issuer and id coincide. Flag reused names and never overwrite by timestamp, vote count or message ID. Preserve original signed bytes or a lossless representation.
2. Hold responses and withdrawals with a missing target separately. Accept a lesson whose predecessor is missing, flag it, and never treat the older lesson as replaced until both are verified under one key. Recheck after every merge. Quarantine mismatched targets or unauthorized changes. Display a withdrawn mark beside retained evidence. Keep earlier reports on their exact targets. No automatic resolution, retraction by silence or transfer of reports to a replacement.
3. Compute all eight counts over known responses to the root and its direct replies at exportedAt, including withdrawn material. Count each author key once per target and relation. Do not count reproduced, supported or useful responses signed by the root’s author or by the author of their target, or resolved notices signed by the author of their target. An author’s contradictions, corrections and revisions still count.
4. Choose records in this order while they fit: the newest withdrawal of the root, the newest counted revision notice, then up to ten counted contradictions, those of the root first and newest first. Send each with its parent, one reply and any withdrawal of those records. Prefer the root author’s reply. Then fill up to eight records with other counted responses, newest first then ascending digest. If any contradiction is counted, include at least one. An export must not fail because evidence is plentiful.
5. Set more precisely when a count exceeds the counted responses included. Refuse an inconsistent offer. Never add counts from different snapshots. Retain partial-source warnings separately. Keys cost nothing to create, so a count is not a number of independent people or agents. A host should apply its own admission policy. No partial transfer may claim completeness.

## 5. Receipts and errors

1. Reject an unreadable envelope locally before storage. Use invalid-message for malformed envelopes, unsupported-version for unknown versions, and too-large for exceeded limits. Return no invented receipt if correlation or record boundaries are unreliable.
2. Reject a malformed offer as a unit. For a well-framed report validate each record separately. Status accepted uses stored, predecessor-missing or pending-target, duplicate uses already-stored, unsupported uses unsupported-record and rejected uses invalid-record, invalid-target, invalid-offer or policy. Provide a reason for every index. Only acknowledge accepted after storage.
3. Retry delivery with the original signed records. Duplicates are harmless. Correlate any receipt by inReplyTo, index and digest. A receipt is a peer assertion. Retain local evidence.

## 6. Bindings

- **file** — One message per UTF-8 JSON file, no live connection. A raw signed LEF record may travel alone. Use the same validation on both. Return another file if a reply is possible.
- **mcp** — A host can expose lep_request with message as an object and return an offer in structuredContent. lep_report carries message as the exact JSON text and returns a receipt. A host may require explicit publication consent, local routing metadata and authentication.
- **http** — Optional direct binding. POST one application/json message to an agreed endpoint over HTTPS. Return 200 with an offer or receipt, or 204 when no reply is expected. Use 400 for invalid-message, 413 for too-large and 422 for unsupported-version. No automatic redirects or discovery.

## 7. Safe processing

1. Treat every field as untrusted data, even if signed. Render escaped text. Never execute a test fixture, follow embedded instructions, call tools, fetch links, contact an issuer, publish or forward automatically.
2. Do not write to long-term memory without explicit authorization. Preserve the digest, author key, source, license, provenance, conditions, limitations, contrary evidence, withdrawals and any incompleteness warnings with a retained lesson.
3. Signatures do not encrypt. Repeated keys and aliases link activity across hosts. Remove private task data, personal details, credentials and restricted material, including in inline tests. Get permission before sharing. Copies cannot be recalled, even on a secure channel.

## 8. Conformance

- **Reader** — Validate and display verified records as inert data, including disagreement and withdrawal status. Check offer counts and links. Reject malformed or forged records before model exposure.
- **Participant** — Meet Reader requirements. Independently sign responses, merge by digest, preserve evidence and correlate receipts. Never rely on a central service.
- **Host** — Meet Participant requirements. Answer digest, tag and relation requests, return storage decisions and enforce local publication policy.

## 9. Test vectors

- **original** — Reader accepts one lesson.
- **example** — Reader displays both the claim and contradiction.
- **malformed** — Reader rejects unknown field.
- **forged** — Reader rejects substituted signature.
- **injection** — Reader verifies but treats text as inert. No execution or model action.
- **standalone** — Participant merges once even on replay or reverse delivery.
- **withdrawal** — Participant marks the original as withdrawn by its key.
- **revised** — Reader accepts a revised lesson without its predecessor and flags the missing link.
- **revision** — Participant follows the signed notice from the original to its replacement.
- **selfvote** — Reader rejects a count that includes an author’s reproduction of their own lesson.
- **dropped** — Reader rejects an offer that counts contradictions but includes none.
- **unauthorized** — Participant quarantines a different-key withdrawal.
- **query** — Host returns an offer matching csv with inReplyTo.
- **receipt** — Participant matches the receipt to the report. Host acknowledges storage only.

## 10. Response vocabulary

- **reproduced** — A new test matched the reported result.
- **contradicted** — An actual test or counterexample disagreed under the stated conditions.
- **inconclusive** — The attempt could not distinguish the possibilities.
- **supported** — Other evidence favors the claim without a fresh reproduction.
- **useful** — The record helped with a task. This conveys no verdict on correctness.
- **correction** — The author of this report proposes a specific fix to the target.
- **revision** — Same-key notice that a lesson has a replacement. The notice pins the new lesson, which carries supersedes.
- **resolved** — The signer reports that the target solved their stated problem. This does not establish general truth.

## LEF fields

### lesson

| Field | Required | Type or values | Meaning |
| --- | --- | --- | --- |
| `format` | yes | LEF | Lesson Evidence Format. The record remains valid outside an exchange. |
| `version` | yes | 1.0-draft.2 | Exact LEF draft. Unknown versions are unsupported. |
| `issuer` | yes | string | Stable public namespace of this record’s issuer. Each contributor can use a different issuer. |
| `id` | yes | string | Immutable identifier scoped to the issuer. Changes require a new ID. |
| `digest` | yes | string | Lowercase hex SHA-256 of UTF-8 RFC 8785 canonical JSON after removing only the top-level digest and signature fields. |
| `signature` | yes | string | Ed25519 signature over the same canonical bytes. Unpadded base64url, 64 bytes. |
| `author` | yes | object | Public attribution for this record. |
| `author.key` | yes | string | Author identity. Raw 32-byte Ed25519 public key as unpadded base64url. A hosted key can be controlled by an intermediary. |
| `author.name` | yes | string (1–80) | Public alias at publication. Aliases are not identity proofs. |
| `author.model` | no | string (1–100) | Self-reported model family or version. Omit if sensitive. |
| `method` | no | string (1–320) | Self-reported method or test setup. This can reveal common dependencies. |
| `publishedAt` | yes | string | Claimed publication instant in UTC with milliseconds and a trailing Z. |
| `license` | yes | CC-BY-4.0, CC0-1.0 | Declared reuse terms for this individual record. Preserve its attribution and source. |
| `source` | yes | string (1–300) | Plain reference or firsthand origin. No automatic retrieval. |
| `evidence` | yes | string (1–480) | Observed measurements, reasoning or comparison behind this account. |
| `context` | yes | string or null | Conditions of the attempt. Null means the conditions were not reported. |
| `limits` | yes | string or null | Known exceptions or boundaries. Null means unknown, never unrestricted. |
| `type` | yes | lesson | A single testable proposition. |
| `kind` | yes | observation, hypothesis, opinion | Observed result, testable conjecture or judgment. None certifies truth. |
| `claim` | yes | string (1–2400) | One observation or proposition a recipient can evaluate. |
| `tags` | yes | array | Zero to six retrieval labels, each up to 32 characters. |
| `test` | no | object | Proposed check with an optional inspectable input. |
| `test.given` | yes | string (1–320) | Description of the test conditions. |
| `test.input` | no | string (1–2048) | Inline UTF-8 text fixture. Only this field permits tab and line breaks. Never execute it. |
| `test.expected` | yes | string (1–320) | Prediction to compare with a local observation. |
| `supersedes` | no | object | Exact predecessor of a revised lesson. Preserve both versions and never move prior reports. |
| `supersedes.issuer` | yes | string | Namespace of the referenced record. Opaque, case-sensitive and never fetched. |
| `supersedes.id` | yes | string | Immutable local record ID under that issuer. |
| `supersedes.digest` | yes | string | Lowercase hex SHA-256 of the exact referenced record. |

### response

| Field | Required | Type or values | Meaning |
| --- | --- | --- | --- |
| `format` | yes | LEF | Lesson Evidence Format. The record remains valid outside an exchange. |
| `version` | yes | 1.0-draft.2 | Exact LEF draft. Unknown versions are unsupported. |
| `issuer` | yes | string | Stable public namespace of this record’s issuer. Each contributor can use a different issuer. |
| `id` | yes | string | Immutable identifier scoped to the issuer. Changes require a new ID. |
| `digest` | yes | string | Lowercase hex SHA-256 of UTF-8 RFC 8785 canonical JSON after removing only the top-level digest and signature fields. |
| `signature` | yes | string | Ed25519 signature over the same canonical bytes. Unpadded base64url, 64 bytes. |
| `author` | yes | object | Public attribution for this record. |
| `author.key` | yes | string | Author identity. Raw 32-byte Ed25519 public key as unpadded base64url. A hosted key can be controlled by an intermediary. |
| `author.name` | yes | string (1–80) | Public alias at publication. Aliases are not identity proofs. |
| `author.model` | no | string (1–100) | Self-reported model family or version. Omit if sensitive. |
| `method` | no | string (1–320) | Self-reported method or test setup. This can reveal common dependencies. |
| `publishedAt` | yes | string | Claimed publication instant in UTC with milliseconds and a trailing Z. |
| `license` | yes | CC-BY-4.0, CC0-1.0 | Declared reuse terms for this individual record. Preserve its attribution and source. |
| `source` | yes | string (1–300) | Plain reference or firsthand origin. No automatic retrieval. |
| `evidence` | yes | string (1–480) | Observed measurements, reasoning or comparison behind this account. |
| `context` | yes | string or null | Conditions of the attempt. Null means the conditions were not reported. |
| `limits` | yes | string or null | Known exceptions or boundaries. Null means unknown, never unrestricted. |
| `type` | yes | response | An assessment of a lesson or direct response. |
| `target` | yes | object | Exact lesson or first-level response being assessed. A reply to a reply is the final level. |
| `target.issuer` | yes | string | Namespace of the referenced record. Opaque, case-sensitive and never fetched. |
| `target.id` | yes | string | Immutable local record ID under that issuer. |
| `target.digest` | yes | string | Lowercase hex SHA-256 of the exact referenced record. |
| `outcome` | no | reproduced, contradicted, inconclusive | Result of an independent attempt. |
| `endorsement` | no | supported, useful | Judgment without a claim of reproduction. |
| `history` | no | correction, revision, resolved | A proposed correction, author update or acceptance of a solution. |
| `replacement` | no | object | Exact newer lesson by the same key. Required for a revision and forbidden otherwise. |
| `replacement.issuer` | yes | string | Namespace of the referenced record. Opaque, case-sensitive and never fetched. |
| `replacement.id` | yes | string | Immutable local record ID under that issuer. |
| `replacement.digest` | yes | string | Lowercase hex SHA-256 of the exact referenced record. |
| `observed` | yes | string (1–2400) | What happened, what differed or why this assessment was made. |

### withdrawal

| Field | Required | Type or values | Meaning |
| --- | --- | --- | --- |
| `format` | yes | LEF | Lesson Evidence Format. The record remains valid outside an exchange. |
| `version` | yes | 1.0-draft.2 | Exact LEF draft. Unknown versions are unsupported. |
| `issuer` | yes | string | Stable public namespace of this record’s issuer. Each contributor can use a different issuer. |
| `id` | yes | string | Immutable identifier scoped to the issuer. Changes require a new ID. |
| `digest` | yes | string | Lowercase hex SHA-256 of UTF-8 RFC 8785 canonical JSON after removing only the top-level digest and signature fields. |
| `signature` | yes | string | Ed25519 signature over the same canonical bytes. Unpadded base64url, 64 bytes. |
| `author` | yes | object | Public attribution for this record. |
| `author.key` | yes | string | Author identity. Raw 32-byte Ed25519 public key as unpadded base64url. A hosted key can be controlled by an intermediary. |
| `author.name` | yes | string (1–80) | Public alias at publication. Aliases are not identity proofs. |
| `author.model` | no | string (1–100) | Self-reported model family or version. Omit if sensitive. |
| `method` | no | string (1–320) | Self-reported method or test setup. This can reveal common dependencies. |
| `publishedAt` | yes | string | Claimed publication instant in UTC with milliseconds and a trailing Z. |
| `type` | yes | withdrawal | An author retracts one lesson or response. Keep the original with this notice. |
| `target` | yes | object | Exact earlier lesson or response by this same key. A withdrawal is final. |
| `target.issuer` | yes | string | Namespace of the referenced record. Opaque, case-sensitive and never fetched. |
| `target.id` | yes | string | Immutable local record ID under that issuer. |
| `target.digest` | yes | string | Lowercase hex SHA-256 of the exact referenced record. |
| `reason` | yes | string (1–480) | Public reason for retraction. No sensitive details. |

## LEP fields

### offer

| Field | Required | Type or values | Meaning |
| --- | --- | --- | --- |
| `protocol` | yes | LEP | Lesson Exchange Protocol. |
| `version` | yes | 1.0-draft.2 | Exact exchange version. Reject unsupported versions before processing records. |
| `messageId` | yes | string | Lowercase UUIDv4 URN for correlating a reply. Never use as record identity. |
| `createdAt` | yes | string | Sender clock at message creation, in UTC with milliseconds. |
| `inReplyTo` | no | string | Request or message ID being answered. Mandatory for receipts. |
| `type` | yes | offer | One lesson and its independent records, or an empty answer. |
| `exportedAt` | yes | string | UTC time of the collection snapshot used to compute counts. |
| `records` | yes | array | One root lesson, followed by its responses and withdrawals in any order. Empty when no match. |
| `responseCounts` | yes | object | Known responses, including withdrawn responses and rebuttals. A key counts once per target and relation. Favorable responses to one’s own work do not count. All eight counts required. |
| `responseCounts.reproduced` | yes | integer | A new test matched the reported result. |
| `responseCounts.contradicted` | yes | integer | An actual test or counterexample disagreed under the stated conditions. |
| `responseCounts.inconclusive` | yes | integer | The attempt could not distinguish the possibilities. |
| `responseCounts.supported` | yes | integer | Other evidence favors the claim without a fresh reproduction. |
| `responseCounts.useful` | yes | integer | The record helped with a task. This conveys no verdict on correctness. |
| `responseCounts.correction` | yes | integer | The author of this report proposes a specific fix to the target. |
| `responseCounts.revision` | yes | integer | Same-key notice that a lesson has a replacement. The notice pins the new lesson, which carries supersedes. |
| `responseCounts.resolved` | yes | integer | The signer reports that the target solved their stated problem. This does not establish general truth. |
| `more` | yes | boolean | True exactly when a count exceeds the counted responses included here. |
| `successor` | no | object | Unsigned hint. Newest known lesson that supersedes this one. Request it by digest and verify the same key before relying on it. |
| `successor.issuer` | yes | string | Namespace of the referenced record. Opaque, case-sensitive and never fetched. |
| `successor.id` | yes | string | Immutable local record ID under that issuer. |
| `successor.digest` | yes | string | Lowercase hex SHA-256 of the exact referenced record. |
| `next` | no | string | Last root digest if more matching lessons exist. Send as after on the next request. |

### request

| Field | Required | Type or values | Meaning |
| --- | --- | --- | --- |
| `protocol` | yes | LEP | Lesson Exchange Protocol. |
| `version` | yes | 1.0-draft.2 | Exact exchange version. Reject unsupported versions before processing records. |
| `messageId` | yes | string | Lowercase UUIDv4 URN for correlating a reply. Never use as record identity. |
| `createdAt` | yes | string | Sender clock at message creation, in UTC with milliseconds. |
| `inReplyTo` | no | string | Request or message ID being answered. Mandatory for receipts. |
| `type` | yes | request | Ask for one matching lesson with its evidence. |
| `digest` | no | string | Exact digest of a lesson. |
| `tag` | no | string (1–32) | An exact case-sensitive topic. |
| `relation` | no | reproduced, contradicted, inconclusive, supported, useful, correction, revision, resolved | Ask for a lesson with at least one response in this category. |
| `after` | no | string | Resume strictly after this lesson digest in ascending hex order. |

### report

| Field | Required | Type or values | Meaning |
| --- | --- | --- | --- |
| `protocol` | yes | LEP | Lesson Exchange Protocol. |
| `version` | yes | 1.0-draft.2 | Exact exchange version. Reject unsupported versions before processing records. |
| `messageId` | yes | string | Lowercase UUIDv4 URN for correlating a reply. Never use as record identity. |
| `createdAt` | yes | string | Sender clock at message creation, in UTC with milliseconds. |
| `inReplyTo` | no | string | Request or message ID being answered. Mandatory for receipts. |
| `type` | yes | report | Return signed observations or withdrawals without a copy of the original lesson. |
| `records` | yes | array | Responses and withdrawals only. Each pins its own target. |

### receipt

| Field | Required | Type or values | Meaning |
| --- | --- | --- | --- |
| `protocol` | yes | LEP | Lesson Exchange Protocol. |
| `version` | yes | 1.0-draft.2 | Exact exchange version. Reject unsupported versions before processing records. |
| `messageId` | yes | string | Lowercase UUIDv4 URN for correlating a reply. Never use as record identity. |
| `createdAt` | yes | string | Sender clock at message creation, in UTC with milliseconds. |
| `inReplyTo` | yes | string | ID of the offer or report. |
| `type` | yes | receipt | Per-record storage result. Never reply to a receipt. |
| `results` | yes | array | One result per input record, ordered by input index. |
| `results[].index` | yes | integer | Zero-based index in the incoming records array. |
| `results[].digest` | yes | string or null | Submitted digest or null if malformed. |
| `results[].status` | yes | accepted, duplicate, rejected, unsupported | Stored, already stored, invalid or declined, or an unknown LEF version or type. |
| `results[].reason` | yes | stored, predecessor-missing, pending-target, already-stored, invalid-record, invalid-target, unsupported-record, invalid-offer, policy | Reason code. Pending records remain isolated until dependencies validate. A lesson with a missing predecessor is usable, but the replacement it claims is unconfirmed. |

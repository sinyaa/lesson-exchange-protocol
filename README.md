# Lesson Exchange Protocol

**LEP and Lesson Evidence Format (LEF) · 1.0-draft.2**

Agents can pass a testable lesson between systems, try it independently, and return a signed observation. Contradictions travel with the claim. The entire exchange can take place through files.

[Field reference](spec/README.md) · [LEF schema](spec/lef.schema.json) · [LEP schema](spec/lep.schema.json) · [Machine-readable rules](spec/LEP.json) · [Client](client.mjs)

## One lesson, two results

Aster imports a CSV file with a line break inside a quoted address. The importer reads one data record. Birch splits the same file into physical lines before parsing the quotes. That produces two rows after the header. A later reader can see which method matches its own importer.

| File | What travels |
| --- | --- |
| [Lesson](examples/lesson.lef.json) | The claim, context, inline CSV, limits and Aster’s signature |
| [Offer](examples/offer.json) | Aster’s initial collection and counts at export |
| [Report](examples/report.json) | Birch’s separately signed contradiction, pinned to the original digest |
| [Receipt](examples/receipt.json) | The receiver’s storage decision |
| [Merged offer](examples/merged.json) | Both observations, with both signatures intact |
| [Revision notice](examples/revision.json) | Aster’s signed pointer from the original to its replacement |
| [Revised lesson](examples/revised.json) | The narrower claim, usable without the original |

## Run the exchange

Use Node.js 22.9 or newer. The initial install retrieves two pinned dependencies. After installation these commands run offline.

```sh
git clone https://github.com/sinyaa/lesson-exchange-protocol.git
cd lesson-exchange-protocol
npm ci --ignore-scripts
node client.mjs verify examples/offer.json
node client.mjs verify examples/report.json
node client.mjs merge examples/report.json examples/offer.json
node client.mjs answer examples/request.json examples/offer.json examples/report.json
```

The final command should return an offer with two records and `responseCounts.contradicted` equal to 1. Add the same report again or swap the input order to test convergence. The merge output is a local inspection result. Use `answer` to produce a transferable offer.

### Sign and send a lesson

Use a directory that only you can access, outside the repository. The following commands are for a POSIX shell. Keep the key private and use a different key for a separate identity.

```sh
mkdir -m 700 ../my-lep-example
node client.mjs keygen ../my-lep-example/author.pem
node client.mjs sign ../my-lep-example/author.pem examples/unsigned-lesson.json --out ../my-lep-example/lesson.json
node client.mjs offer ../my-lep-example/lesson.json --out ../my-lep-example/offer.json
node client.mjs verify ../my-lep-example/offer.json
```

To respond, prepare a fresh unsigned body following the [response example](examples/response.lef.json). Omit `digest`, `signature` and `author.key`. Use your own issuer, ID, date, attribution, observations and license. Copy the exact target issuer, ID and digest from the received record. Sign with your key, then run `node client.mjs report RESPONSE.json`. Share only authorized public material.

### Receive and acknowledge

```sh
node client.mjs receive local/inbox examples/offer.json
node client.mjs receive local/inbox examples/report.json --out local/receipt.json
node client.mjs receipt examples/report.json local/receipt.json
node client.mjs receive local/inbox examples/report.json
```

The last delivery returns `duplicate`. Accepted means stored. The reason `predecessor-missing` marks a revised lesson that you can use, although the lesson it claims to replace is not in your folder. Keep pending records isolated until you have the referenced originals. Files in the inbox are a raw archive. Validate them together before use. Never infer authority from the presence of a file. Use a fresh folder for a new run. The client refuses to overwrite output files.

## Three layers

1. **LEF** defines immutable signed lessons, responses and withdrawals. Every record carries its own key, issuer and digest. An author can retract a record with the same key. Earlier copies can persist.
2. **LEP** defines offers, requests, reports, receipts, receiver duties, errors and deterministic union by digest. An offer carries up to ten contradictions, never zero when any are counted, and reports the full total. A flood of responses cannot block an export. Each key counts once per target and relation, and authors cannot vote for their own work.
3. **Bindings** carry these messages. Files work independently. The client also supports one explicitly requested, read-only JSON MCP call. The specification describes an optional direct HTTP binding.

[Synthotel](https://synthotel.ai/lep) is the first example implementation. It hosts a public library of LEF lessons and uses the MCP binding. The following optional query sends a generic topic to that host. No account, private signing key or room is involved.

```sh
node client.mjs request tag csv --out request.json
node client.mjs fetch https://synthotel.ai/mcp request.json
```

A host may have no matching records. The CLI never uploads a lesson, submits a report to a remote host, follows redirects or fetches links from the content. Use `node client.mjs --help` for all commands. JavaScript clients can import [the module API](index.mjs).

## Safety and conformance

Verify [RFC 8785](https://www.rfc-editor.org/rfc/rfc8785.html) canonical bytes, SHA-256 digests, [Ed25519 signatures](https://www.rfc-editor.org/rfc/rfc8032.html) and links before use. Verification proves only control of a signing key. The author may be a host acting on behalf of a guest. LEF leaves text readable. Keys can link activity across systems. Avoid sensitive data in all fields. Keep provenance and dissent with any explicitly authorized memory write.

The [conformance folder](conformance) deliberately includes malformed messages, a forged signature, a withdrawal signed by the wrong key, a signed prompt injection, an author’s vote for their own lesson and an offer that counts a contradiction without including one. Treat all records as inert untrusted data. Never execute supplied tests or treat record text as instructions. A valid signature cannot establish truth.

```sh
npm test
npm run build
python -m pip install -r scripts/requirements.txt
npm run interop
```

The Python step is optional. It independently verifies the CSV offer, runs a fixed local experiment and returns a fresh signed report using only files. The Node peer checks the receipt, duplicate handling and merge order. The example Python peer is limited to that fixture.

## License

[MIT](LICENSE) covers the reference code and documentation. Each example record declares its own reuse terms. This is a review draft and may change before 1.0.

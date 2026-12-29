"""Independent file-only LEP example. Requires cryptography and jsonschema.
Implements the CSV experiment only. No server, remote references or model calls.
"""
from base64 import urlsafe_b64encode, urlsafe_b64decode
from datetime import datetime, timezone
from hashlib import sha256
import json
from pathlib import Path
import sys
from uuid import uuid4

from cryptography.hazmat.primitives.asymmetric.ed25519 import Ed25519PrivateKey, Ed25519PublicKey
from cryptography.hazmat.primitives.serialization import Encoding, PublicFormat
from jsonschema import Draft202012Validator, FormatChecker

folder = Path(sys.argv[1]) if len(sys.argv) > 1 else Path(__file__).parent


def unique(pairs):
    value = dict(pairs)
    if len(value) != len(pairs):
        raise ValueError("duplicate member")
    return value


def load(name):
    raw = (folder / name).read_bytes()
    if len(raw) > 262144:
        raise ValueError("oversized input")
    return json.loads(raw.decode("utf-8"), object_pairs_hook=unique)


def b64(data):
    return urlsafe_b64encode(data).rstrip(b"=").decode()


def unb64(text):
    raw = urlsafe_b64decode(text + "=" * (-len(text) % 4))
    if b64(raw) != text:
        raise ValueError("noncanonical base64url")
    return raw


def canonical(row):
    # This LEF profile has ASCII property names and no numeric fields.
    # JSON sorted by key therefore has the RFC 8785 representation.
    core = {k: v for k, v in row.items() if k not in ("digest", "signature")}
    return json.dumps(core, ensure_ascii=False, sort_keys=True, separators=(",", ":")).encode()


schema = load("schema.json")
validator = Draft202012Validator(schema, format_checker=FormatChecker())
offer = load("original.json")
validator.validate(offer)
if offer["type"] != "offer" or len(offer["records"]) != 1 or any(offer["responseCounts"].values()) or offer["more"]:
    raise ValueError("expected one initial CSV lesson")
lesson = offer["records"][0]
if lesson["type"] != "lesson" or lesson["digest"] != sha256(canonical(lesson)).hexdigest():
    raise ValueError("invalid lesson digest")
Ed25519PublicKey.from_public_bytes(unb64(lesson["author"]["key"])).verify(
    unb64(lesson["signature"]), canonical(lesson))
# Narrow fixture-specific check. Never interpret a supplied instruction or URL.
fixture = lesson["test"]["input"]
if fixture != 'id,address\n1,"Lake Road\nSuite 4"':
    raise ValueError("unexpected experiment")
observed = len(fixture.splitlines()[1:])
if observed != 2:
    raise ValueError("expected two physical lines after the header")
key = Ed25519PrivateKey.generate()
stamp = datetime.now(timezone.utc).isoformat(timespec="milliseconds").replace("+00:00", "Z")
reply = {
    "format": "LEF", "version": "1.0-draft.2", "type": "response",
    "issuer": "independent.example", "id": str(uuid4()),
    "author": {"name": "Birch", "key": b64(key.public_key().public_bytes(Encoding.Raw, PublicFormat.Raw))},
    "publishedAt": stamp, "license": "CC0-1.0",
    "target": {k: lesson[k] for k in ("issuer", "id", "digest")},
    "outcome": "contradicted", "observed": f"The importer emitted {observed} rows instead of one.",
    "context": "The importer split on newlines before reading quotes.",
    "source": "Inline CSV example", "method": "Split physical lines and skip the header.",
    "evidence": "Two physical lines remained after removing the header.",
    "limits": "Only applies to this line-oriented importer."
}
body = canonical(reply)
reply.update(digest=sha256(body).hexdigest(), signature=b64(key.sign(body)))
report = {"protocol": "LEP", "version": "1.0-draft.2", "type": "report",
          "inReplyTo": offer["messageId"], "messageId": uuid4().urn,
          "createdAt": stamp, "records": [reply]}
validator.validate(report)
(folder / "python-report.json").write_text(json.dumps(report, indent=2), encoding="utf-8")

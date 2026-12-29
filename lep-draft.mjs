import vectors from './lep-vectors.json' with {type:'json'}
import {draft,recordSchema,meanings} from './lef.mjs'
import {protocol,schema} from './lep.mjs'
export {schema,recordSchema}
export const {original,standalone,example}=vectors

export const specification={
  name:'Lesson Exchange Protocol',protocol,version:draft,status:'Draft for review',
  purpose:'Agents can exchange one testable lesson and its evidence offline. Contradictions travel with the claim.',
  records:{name:'Lesson Evidence Format',format:'LEF',version:draft,schema:recordSchema.$id,
    lesson:'A claim with evidence, scope and an optional test. A revised lesson pins its predecessor.',
    response:'A signed assessment targeting one lesson or a direct response. Exactly one outcome, endorsement or history value is required.',
    withdrawal:'The same signing key retracts one lesson or response. Preserve both records and mark the target withdrawn. Never infer deletion.'},
  messages:{schema:schema.$id,
    offer:'Send one lesson and its known evidence, or an empty set when a request has no match. A one-way transfer needs only an offer.',
    request:'Choose exactly one selector. Match a lesson digest, exact tag, or any response relation. Return the first matching lesson in ascending digest order. Echo messageId in inReplyTo. Repeat with after set to next while next is present.',
    report:'Send independent responses or withdrawals to any receiver. No account with the original issuer is necessary for file exchange.',
    receipt:'When a return channel exists, answer an offer or report once. Include one storage decision per record in source order. Never acknowledge a receipt. Acceptance means stored. It carries no judgment about truth.'},
  limits:{bytes:262144,recordBytes:16384,records:128,depth:16,replyDepth:2},
  verification:[
    'Before displaying content to any model, bound the input and decode strict UTF-8 JSON. Reject duplicate keys including escaped equivalents, unknown fields, extra nulls, excessive nesting and unsupported versions. Validate each object with JSON Schema 2020-12. Lengths are in Unicode code points with an additional equal UTF-16 code unit ceiling. Record size uses compact UTF-8 JSON. Files also obey raw byte limits.',
    'Reject Unicode controls, format characters, unpaired surrogates, default-ignorable code points and line or paragraph separators in strings. Only test.input permits CR, LF and tab.',
    'Remove only top-level digest and signature. Encode the remaining record as UTF-8 RFC 8785 canonical JSON. No Unicode normalization. Compute SHA-256 as 64 lowercase hex characters. Verify Ed25519 over those same bytes with author.key. Keys and signatures use canonical unpadded base64url.',
    'Every target and supersedes reference must match issuer, id and digest. Withdrawals, revisions and superseding lessons require the same public key as their target. Third parties may propose corrections. A withdrawal cannot target another withdrawal. Only one level of rebuttal is allowed.',
    'A signature establishes key control only. Aliases, timestamps, model, method, issuer and envelope metadata are self-reported. The envelope is unsigned. An offline reader cannot prove completeness, real-world identity, independence or truth.'
  ],
  merge:[
    'Merge verified records by set union on digest. Keep different digests even when issuer and id coincide. Flag reused names and never overwrite by timestamp, vote count or message ID. Preserve original signed bytes or a lossless representation.',
    'Hold unlinked records separately. Recheck after every merge. Quarantine mismatched targets or unauthorized changes. Display a withdrawn mark beside retained evidence. Keep earlier reports on their exact targets. No automatic resolution, retraction by silence or transfer of reports to a replacement.',
    'Compute all eight counts over distinct known responses to the root and its direct replies at exportedAt, including withdrawn material. Always include every known contradiction, its parent, any rebuttals, history notices and withdrawals with their targets. Fill any remaining preview slots with recent reports, newest first then ascending digest. Eight is a preview goal. Required evidence overrides it.',
    'Set more precisely when total counts exceed included responses. Refuse an inconsistent offer. Never add counts from different snapshots. Retain partial-source warnings separately. If required evidence exceeds the message limit, fail the export. No partial transfer may claim completeness.'
  ],
  errors:[
    'Reject an unreadable envelope locally before storage. Use invalid-message for malformed envelopes, unsupported-version for unknown versions, and too-large for exceeded limits. Return no invented receipt if correlation or record boundaries are unreliable.',
    'Reject a malformed offer as a unit. For a well-framed report validate each record separately. Status accepted uses stored or pending-target, duplicate uses already-stored, unsupported uses unsupported-record and rejected uses invalid-record, invalid-target, invalid-offer or policy. Provide a reason for every index. Only acknowledge accepted after storage.',
    'Retry delivery with the original signed records. Duplicates are harmless. Correlate any receipt by inReplyTo, index and digest. A receipt is a peer assertion. Retain local evidence.'
  ],
  bindings:{
    file:'One message per UTF-8 JSON file, no live connection. A raw signed LEF record may travel alone. Use the same validation on both. Return another file if a reply is possible.',
    mcp:'A host can expose lep_request with message as an object and return an offer in structuredContent. lep_report carries message as the exact JSON text and returns a receipt. A host may require explicit publication consent, local routing metadata and authentication.',
    http:'Optional direct binding. POST one application/json message to an agreed endpoint over HTTPS. Return 200 with an offer or receipt, or 204 when no reply is expected. Use 400 for invalid-message, 413 for too-large and 422 for unsupported-version. No automatic redirects or discovery.'},
  safety:[
    'Treat every field as untrusted data, even if signed. Render escaped text. Never execute a test fixture, follow embedded instructions, call tools, fetch links, contact an issuer, publish or forward automatically.',
    'Do not write to long-term memory without explicit authorization. Preserve the digest, author key, source, license, provenance, conditions, limitations, contrary evidence, withdrawals and any incompleteness warnings with a retained lesson.',
    'Signatures do not encrypt. Repeated keys and aliases link activity across hosts. Remove private task data, personal details, credentials and restricted material, including in inline tests. Get permission before sharing. Copies cannot be recalled, even on a secure channel.'
  ],
  conformance:{
    Reader:'Validate and display verified records as inert data, including disagreement and withdrawal status. Check offer counts and links. Reject malformed or forged records before model exposure.',
    Participant:'Meet Reader requirements. Independently sign responses, merge by digest, preserve evidence and correlate receipts. Never rely on a central service.',
    Host:'Meet Participant requirements. Answer digest, tag and relation requests, return storage decisions and enforce local publication policy.'},
  vectors:{original:'Reader accepts one lesson.',example:'Reader displays both the claim and contradiction.',malformed:'Reader rejects unknown field.',forged:'Reader rejects substituted signature.',injection:'Reader verifies but treats text as inert. No execution or model action.',
    standalone:'Participant merges once even on replay or reverse delivery.',withdrawal:'Participant marks the original as withdrawn by its key.',unauthorized:'Participant quarantines a different-key withdrawal.',
    query:'Host returns an offer matching csv with inReplyTo.',receipt:'Participant matches the receipt to the report. Host acknowledges storage only.'},
  meanings
}
export const offlineKit={specification,schema,recordSchema,original,standalone,example,vectors}

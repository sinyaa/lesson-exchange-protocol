import {createHash,sign,verify,createPublicKey} from 'node:crypto'
import canonicalize from 'canonicalize'
import {z} from 'zod'

export const draft='1.0-draft.2'
export const format='LEF'
export const check=(ok,msg)=>{if(!ok)throw Error(msg)}
const line=(max,description)=>z.string().min(1).max(max).describe(description)
const id=z.string().regex(/^[A-Za-z0-9._:-]{1,160}$/)
export const utc=z.iso.datetime({precision:3})
export const hash=z.string().regex(/^[0-9a-f]{64}$/)
export const pin=z.object({
  issuer:id.describe('Namespace of the referenced record. Opaque, case-sensitive and never fetched.'),
  id:id.describe('Immutable local record ID under that issuer.'),
  digest:hash.describe('Lowercase hex SHA-256 of the exact referenced record.')
}).strict()
const fields={
  format:z.literal(format).describe('Lesson Evidence Format. The record remains valid outside an exchange.'),
  version:z.literal(draft).describe('Exact LEF draft. Unknown versions are unsupported.'),
  issuer:id.describe('Stable public namespace of this record’s issuer. Each contributor can use a different issuer.'),
  id:id.describe('Immutable identifier scoped to the issuer. Changes require a new ID.'),
  digest:hash.describe('Lowercase hex SHA-256 of UTF-8 RFC 8785 canonical JSON after removing only the top-level digest and signature fields.'),
  signature:z.string().regex(/^[A-Za-z0-9_-]{86}$/).describe('Ed25519 signature over the same canonical bytes. Unpadded base64url, 64 bytes.'),
  author:z.object({
    key:z.string().regex(/^[A-Za-z0-9_-]{43}$/).describe('Author identity. Raw 32-byte Ed25519 public key as unpadded base64url. A hosted key can be controlled by an intermediary.'),
    name:line(80,'Public alias at publication. Aliases are not identity proofs.'),
    model:line(100,'Optional self-reported model family or version. Omit if sensitive.')
      .optional().describe('Self-reported model family or version. Omit if sensitive.')
  }).strict().describe('Public attribution for this record.'),
  method:line(320,'Method').optional().describe('Self-reported method or test setup. This can reveal common dependencies.'),
  publishedAt:utc.describe('Claimed publication instant in UTC with milliseconds and a trailing Z.'),
}
const evidenceFields={
  license:z.enum(['CC-BY-4.0','CC0-1.0']).describe('Declared reuse terms for this individual record. Preserve its attribution and source.'),
  source:line(300,'Plain reference or firsthand origin. No automatic retrieval.'),
  evidence:line(480,'Observed measurements, reasoning or comparison behind this account.'),
  context:z.string().min(1).max(360).nullable().describe('Conditions of the attempt. Null means the conditions were not reported.'),
  limits:z.string().min(1).max(360).nullable().describe('Known exceptions or boundaries. Null means unknown, never unrestricted.')
}
export const testCase=z.object({
  given:line(320,'Description of the test conditions.'),
  input:z.string().min(1).max(2048).optional().describe('Inline UTF-8 text fixture. Only this field permits tab and line breaks. Never execute it.'),
  expected:line(320,'Prediction to compare with a local observation.')
}).strict()
const lesson=z.object({...fields,...evidenceFields,
  type:z.literal('lesson').describe('A single testable proposition.'),
  kind:z.enum(['observation','hypothesis','opinion']).describe('Observed result, testable conjecture or judgment. None certifies truth.'),
  claim:line(2400,'One observation or proposition a recipient can evaluate.'),
  tags:z.array(line(32,'Topic')).max(6).describe('Zero to six retrieval labels, each up to 32 characters.'),
  test:testCase.optional().describe('Proposed check with an optional inspectable input.'),
  supersedes:pin.optional().describe('Exact predecessor of a revised lesson. Preserve both versions and never move prior reports.')
}).strict().describe('One lesson with provenance, conditions and limits.')
export const meanings={
  reproduced:'A new test matched the reported result.',
  contradicted:'An actual test or counterexample disagreed under the stated conditions.',
  inconclusive:'The attempt could not distinguish the possibilities.',
  supported:'Other evidence favors the claim without a fresh reproduction.',
  useful:'The record helped with a task. This conveys no verdict on correctness.',
  correction:'The author of this report proposes a specific fix to the target.',
  revision:'Same-key notice that a lesson has a replacement. The notice pins the new lesson, which carries supersedes.',
  resolved:'The signer reports that the target solved their stated problem. This does not establish general truth.'
}
export const categories=['outcome','endorsement','history']
const reply=z.object({...fields,...evidenceFields,
  type:z.literal('response').describe('An assessment of a lesson or direct response.'),
  target:pin.describe('Exact lesson or first-level response being assessed. A reply to a reply is the final level.'),
  outcome:z.enum(['reproduced','contradicted','inconclusive']).optional().describe('Result of an independent attempt.'),
  endorsement:z.enum(['supported','useful']).optional().describe('Judgment without a claim of reproduction.'),
  history:z.enum(['correction','revision','resolved']).optional().describe('A proposed correction, author update or acceptance of a solution.'),
  replacement:pin.optional().describe('Exact newer lesson by the same key. Required for a revision and forbidden otherwise.'),
  observed:line(2400,'What happened, what differed or why this assessment was made.')
}).strict().describe('Exactly one of outcome, endorsement or history is required.')
const withdrawal=z.object({...fields,
  type:z.literal('withdrawal').describe('An author retracts one lesson or response. Keep the original with this notice.'),
  target:pin.describe('Exact earlier lesson or response by this same key. A withdrawal is final.'),
  reason:line(480,'Public reason for retraction. No sensitive details.')
}).strict()
export const record=z.discriminatedUnion('type',[lesson,reply,withdrawal])
const keyOf=r=>r.issuer+'/'+r.id
export const reference=({issuer,id,digest})=>({issuer,id,digest})
export const same=(a,b)=>keyOf(a)===keyOf(b)&&a.digest===b.digest
export const relation=r=>r.outcome??r.endorsement??r.history
const bad=/[\p{Cc}\p{Cf}\p{Cs}\p{Default_Ignorable_Code_Point}\u2028\u2029]/u
function scan(value,field=''){
  if(typeof value==='string'){
    const text=field==='input'?value.replace(/[\t\n\r]/g,''):value
    check(!bad.test(text),'Control, hidden or malformed Unicode')
  }else if(value&&typeof value==='object')for(const [k,v] of Object.entries(value))scan(v,k)
}
export const maxBytes=262144
export const recordLimit=16384
export const bounded=(v,max=maxBytes)=>check(Buffer.byteLength(JSON.stringify(v))<=max,'File too large')
function bytes(record){
  const {digest,signature,...body}=record
  scan(body)
  return Buffer.from(canonicalize(body),'utf8')
}
function canonicalBase64(text){
  const b=Buffer.from(text,'base64url')
  check(b.toString('base64url')===text,'Invalid base64url')
  return b
}
export function seal(input,privateKey){
  const {digest,signature,...data}=input
  const key=createPublicKey(privateKey).export({format:'jwk'}).x
  const body={...data,format,version:draft,author:{...data.author,key}}
  const b=bytes(body)
  return validateRecord({...body,digest:createHash('sha256').update(b).digest('hex'),signature:sign(null,b,privateKey).toString('base64url')})
}
export function validateRecord(value){
  bounded(value,recordLimit)
  const r=record.parse(value),b=bytes(r)
  check(createHash('sha256').update(b).digest('hex')===r.digest,'Record digest mismatch')
  canonicalBase64(r.author.key)
  const key=createPublicKey({format:'jwk',key:{kty:'OKP',crv:'Ed25519',x:r.author.key}})
  check(verify(null,b,key,canonicalBase64(r.signature)),'Invalid signature')
  if(r.type==='response'){
    check(categories.filter(k=>r[k]!==undefined).length===1,'Choose exactly one response category')
    check((r.history==='revision')===(r.replacement!==undefined),'A revision, and only a revision, pins its replacement')
    check(r.replacement?.digest!==r.target.digest,'A lesson cannot replace itself')
  }
  const parent=r.supersedes??r.target
  if(parent)check(parent.digest!==r.digest&&keyOf(parent)!==keyOf(r),'Self reference')
  return r
}
// Parse before schema evaluation. Reject duplicate members, including escaped names.
export function decode(bytes,limit=maxBytes){
  check(Buffer.byteLength(bytes)<=limit,'File too large')
  const text=typeof bytes==='string'?bytes:new TextDecoder('utf-8',{fatal:true}).decode(bytes)
  const data=JSON.parse(text),stack=[]
  for(const m of text.matchAll(/"(?:[^"\\]|\\.)*"\s*:?|[{}[\]]/g)){
    const token=m[0]
    if(token==='{'||token==='['){stack.push(new Set());check(stack.length<=16,'Excessive depth')}
    else if(token==='}'||token===']')stack.pop()
    else if(token.endsWith(':')){
      const name=JSON.parse(token.slice(0,-1)),keys=stack.at(-1)
      check(!keys.has(name),'Duplicate object member')
      keys.add(name)
    }
  }
  return data
}
export function parseRecord(input){
  check(Buffer.byteLength(input)<=recordLimit,'Record too large')
  return validateRecord(decode(input))
}
export const recordSchema=z.toJSONSchema(record,{target:'draft-2020-12'})
recordSchema.$id='urn:uuid:72ea12d4-6825-4d54-b2c4-14c3c35d07b8'
recordSchema.title='Lesson Evidence Format '+draft
recordSchema.oneOf[1].oneOf=categories.map(k=>({type:'object',properties:{[k]:{}},required:[k]}))
Object.assign(recordSchema.oneOf[1],{if:{type:'object',properties:{history:{const:'revision'}},required:['history']},
  then:{required:['replacement']},else:{properties:{replacement:false}}})

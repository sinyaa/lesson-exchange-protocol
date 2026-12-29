// File binding. No network access, application state or model calls.
import {randomUUID} from 'node:crypto'
import {z} from 'zod'
import {draft,record,recordSchema,hash,pin,utc,check,meanings,relation,same,reference,validateRecord,decode,bounded,maxBytes} from './lef.mjs'
export const protocol='LEP'
const uuid=z.string().regex(/^urn:uuid:[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/)
const counters=z.object(Object.fromEntries(Object.keys(meanings).map(k=>[k,z.number().int().min(0).max(2147483647).describe(meanings[k])]))).strict()
const header={
  protocol:z.literal(protocol).describe('Lesson Exchange Protocol.'),
  version:z.literal(draft).describe('Exact exchange version. Reject unsupported versions before processing records.'),
  messageId:uuid.describe('Lowercase UUIDv4 URN for correlating a reply. Never use as record identity.'),
  createdAt:utc.describe('Sender clock at message creation, in UTC with milliseconds.'),
  inReplyTo:uuid.optional().describe('Request or message ID being answered. Mandatory for receipts.')
}
export const request=z.object({...header,
  type:z.literal('request').describe('Ask for one matching lesson with its evidence.'),
  digest:hash.optional().describe('Exact digest of a lesson.'),
  tag:z.string().min(1).max(32).optional().describe('An exact case-sensitive topic.'),
  relation:z.enum(Object.keys(meanings)).optional().describe('Ask for a lesson with at least one response in this category.'),
  after:hash.optional().describe('Resume strictly after this lesson digest in ascending hex order.')
}).strict()
const offer=z.object({...header,
  type:z.literal('offer').describe('One lesson and its independent records, or an empty answer.'),
  exportedAt:utc.describe('UTC time of the collection snapshot used to compute counts.'),
  records:z.array(record).max(128).describe('One root lesson, followed by its responses and withdrawals in any order. Empty when no match.'),
  responseCounts:counters.describe('Known responses, including withdrawn responses and rebuttals. A key counts once per target and relation. Favorable responses to one’s own work do not count. All eight counts required.'),
  more:z.boolean().describe('True exactly when a count exceeds the counted responses included here.'),
  successor:pin.optional().describe('Unsigned hint. Newest known lesson that supersedes this one. Request it by digest and verify the same key before relying on it.'),
  next:hash.optional().describe('Last root digest if more matching lessons exist. Send as after on the next request.')
}).strict()
const report=z.object({...header,
  type:z.literal('report').describe('Return signed observations or withdrawals without a copy of the original lesson.'),
  records:z.array(record).min(1).max(128).describe('Responses and withdrawals only. Each pins its own target.')
}).strict()
const result=z.object({
  index:z.number().int().min(0).max(127).describe('Zero-based index in the incoming records array.'),
  digest:hash.nullable().describe('Submitted digest or null if malformed.'),
  status:z.enum(['accepted','duplicate','rejected','unsupported']).describe('Stored, already stored, invalid or declined, or an unknown LEF version or type.'),
  reason:z.enum(['stored','predecessor-missing','pending-target','already-stored','invalid-record','invalid-target','unsupported-record','invalid-offer','policy']).describe('Reason code. Pending records remain isolated until dependencies validate. A lesson with a missing predecessor is usable, but the replacement it claims is unconfirmed.')
}).strict()
const receipt=z.object({...header,
  type:z.literal('receipt').describe('Per-record storage result. Never reply to a receipt.'),
  inReplyTo:header.inReplyTo.unwrap().describe('ID of the offer or report.'),
  results:z.array(result).max(128).describe('One result per input record, ordered by input index.')
}).strict()
const message=z.discriminatedUnion('type',[offer,request,report,receipt])
export const schema=z.toJSONSchema(message,{target:'draft-2020-12'})
schema.$id='urn:uuid:a30896ef-af4a-4613-a04f-a9104891a4c7'
schema.title='Lesson Exchange Protocol '+draft
schema.$defs={record:{oneOf:recordSchema.oneOf}}
for(const shape of [schema.oneOf[0],schema.oneOf[2]])shape.properties.records.items={$ref:'#/$defs/record'}
schema.oneOf[1].oneOf=['digest','tag','relation'].map(k=>({type:'object',properties:{[k]:{}},required:[k]}))
const head=(type,at=new Date().toISOString(),inReplyTo)=>({protocol,version:draft,type,messageId:'urn:uuid:'+randomUUID(),createdAt:at,...(inReplyTo?{inReplyTo}:{})})
const order=(a,b)=>a.digest<b.digest?-1:a.digest>b.digest?1:0
const recent=(a,b)=>a.publishedAt===b.publishedAt?order(a,b):a.publishedAt>b.publishedAt?-1:1
// Authors cannot raise the standing of their own work. Their contradictions,
// corrections and revisions still count.
function selfVote(r,root,store){
  const kind=relation(r),key=r.author.key
  if(!['reproduced','supported','useful','resolved'].includes(kind))return false
  return key===store.get(r.target.digest)?.author.key||kind!=='resolved'&&key===root.author.key
}
// The newest response for each key, target and relation, newest first.
function counted(root,rows){
  if(!root)return []
  const store=new Map([root,...rows].map(r=>[r.digest,r])),latest=new Map()
  for(const r of [...rows].sort(recent)){
    if(r.type!=='response'||selfVote(r,root,store))continue
    const name=[r.author.key,r.target.digest,relation(r)].join()
    if(!latest.has(name))latest.set(name,r)
  }
  return [...latest.values()]
}
const counts=rows=>{
  const values=Object.fromEntries(Object.keys(meanings).map(k=>[k,0]))
  for(const r of rows)values[relation(r)]++
  return values
}
// Resolve against the whole set every time, so missing dependencies never
// become permanent decisions just because a report arrived first.
export function resolveRecord(r,store,depth=0){
  if(depth>3)return 'invalid-target'
  const ref=r.target||r.supersedes
  if(!ref)return 'ready'
  const p=store.get(ref.digest)
  // A revised lesson stands on its own evidence. Only the link is unconfirmed.
  if(!p)return r.supersedes?'ready':'pending-target'
  if(!same(ref,p)||p.type==='withdrawal')return 'invalid-target'
  if((r.type==='withdrawal'||r.supersedes||r.history==='revision')&&r.author.key!==p.author.key)return 'invalid-target'
  if(r.supersedes)return p.type==='lesson'?'ready':'invalid-target'
  if(r.history==='revision'){
    const next=store.get(r.replacement.digest)
    if(p.type!=='lesson'||next&&!(same(r.replacement,next)&&replaces(next,p)))return 'invalid-target'
  }
  if(r.type==='response'&&p.type==='response'&&store.get(p.target.digest)?.type==='response')return 'invalid-target'
  return resolveRecord(p,store,depth+1)
}
const replaces=(next,old)=>next.type==='lesson'&&next.author.key===old.author.key&&!!next.supersedes&&same(next.supersedes,old)
const orphan=(r,store)=>!!r.supersedes&&!store.has(r.supersedes.digest)
export function validateFile(file){
  bounded(file)
  const m=message.parse(file)
  if(m.type==='request'){
    check(['digest','tag','relation'].filter(k=>m[k]!==undefined).length===1,'Use exactly one selector')
    check(!/[\p{C}\p{Default_Ignorable_Code_Point}\u2028\u2029]/u.test(m.tag||''),'Invalid tag')
  }else if(m.type==='receipt'){
    m.results.forEach((x,i)=>{
      check(x.index===i,'Receipt order')
      const status=({'stored':'accepted','predecessor-missing':'accepted','pending-target':'accepted','already-stored':'duplicate','unsupported-record':'unsupported'})[x.reason]||'rejected'
      check(x.status===status&&(x.digest!==null||['rejected','unsupported'].includes(status)),'Invalid receipt status')
    })
  }else{
    const set=new Map()
    for(const r of m.records)set.set(r.digest,validateRecord(r))
    if(m.type==='report'){
      check(!m.records.some(r=>r.type==='lesson'),'No lesson in report')
    }else{
      const [root,...rest]=m.records
      check(!root||root.type==='lesson'&&(!m.next||m.next===root.digest),'Invalid root')
      check(root||!m.next&&!m.more&&!m.successor,'Invalid empty offer')
      check(m.successor?.digest!==root?.digest||!root,'A lesson cannot replace itself')
      check(set.size===m.records.length,'Duplicate offer record')
      for(const r of rest)check(r.type!=='lesson'&&resolveRecord(r,set)==='ready','Invalid offer target')
      const seen=counts(counted(root,rest))
      for(const [k,v] of Object.entries(seen))check(m.responseCounts[k]>=v,'Inconsistent counts')
      check(!m.responseCounts.contradicted||seen.contradicted,'Missing contradiction')
      check(m.more===Object.keys(seen).some(k=>m.responseCounts[k]>seen[k]),'Inconsistent more flag')
    }
  }
  return m
}
export const parseFile=bytes=>validateFile(decode(bytes))
export const responseFile=(response,at,replyTo)=>validateFile({...head('report',at,replyTo),records:[response]})
// Contradictions come first, but no number of them can block an export.
// The first group always fits: ten maximum-size records use 160 KiB of 256.
export const contradictionLimit=10
const preview=8
export function snapshot(root,all,at=new Date().toISOString(),inReplyTo,next,successor){
  const rows=[...new Map(Array.from(all,r=>[r.digest,validateRecord(r)])).values()].sort(recent)
  const store=new Map(rows.map(r=>[r.digest,r]))
  if(root)store.set(root.digest,validateRecord(root))
  for(const r of rows)check(r.type!=='lesson'&&resolveRecord(r,store)==='ready','Missing or invalid target')
  const votes=counted(root,rows),totals=counts(votes),chosen=new Map(),withdrawn=new Map()
  for(const r of rows)if(r.type==='withdrawal'&&!withdrawn.has(r.target.digest))withdrawn.set(r.target.digest,r)
  const build=()=>{
    const seen=counts(counted(root,[...chosen.values()]))
    return {...head('offer',at,inReplyTo),exportedAt:at,records:root?[root,...[...chosen.values()].sort(recent)]:[],
      responseCounts:totals,more:Object.keys(seen).some(k=>totals[k]>seen[k]),...(next?{next}:{}),...(successor?{successor:reference(successor)}:{})}
  }
  const size=v=>Buffer.byteLength(JSON.stringify(v))+1
  let used=size(build())
  // A response travels with its parent and with any withdrawal of either.
  function bundle(r){
    const list=[]
    for(let x=r;x&&x.type!=='lesson';x=store.get(x.target.digest))list.push(x,withdrawn.get(x.digest))
    return list
  }
  function add(list){
    const fresh=[...new Set(list)].filter(r=>r&&!chosen.has(r.digest))
    const cost=fresh.reduce((n,r)=>n+size(r),0)
    if(chosen.size+fresh.length>127||used+cost>maxBytes)return false
    for(const r of fresh)chosen.set(r.digest,r)
    used+=cost
    return true
  }
  if(root){
    add([withdrawn.get(root.digest)])
    add(bundle(votes.find(r=>r.history==='revision')))
    const direct=r=>r.target.digest===root.digest
    const dissent=votes.filter(r=>r.outcome==='contradicted')
    for(const r of [...dissent.filter(direct),...dissent.filter(r=>!direct(r))].slice(0,contradictionLimit)){
      const replies=rows.filter(x=>x.type==='response'&&x.target.digest===r.digest)
      const reply=replies.find(x=>x.author.key===root.author.key)??replies[0]
      add([...bundle(r),...bundle(reply)])||add(bundle(r))
    }
    for(const r of votes){if(chosen.size>=preview)break;add(bundle(r))}
  }
  return validateFile(build())
}
// The envelope is structural. A valid report can contain individual records
// that fail verification, so a receiver can return precise storage results.
const incoming=z.discriminatedUnion('type',[offer.extend({records:z.array(z.unknown()).max(128)}),report.extend({records:z.array(z.unknown()).min(1).max(128)})])
export function receive(store,input,allow=()=>true){
  const file=typeof input==='string'||Buffer.isBuffer(input)?decode(input):input
  bounded(file)
  const m=incoming.parse(file)
  const badOffer=m.type==='offer'&&!validOffer(m)
  const staged=new Map(store)
  const results=m.records.map((v,index)=>{
    const digest=hash.safeParse(v?.digest).success?v.digest:null
    const item=(status,reason)=>({index,digest,status,reason})
    if(v&&typeof v==='object'&&v.type&&(!['response','withdrawal','lesson'].includes(v.type)||v.version!==draft||v.format!=='LEF'))return item('unsupported','unsupported-record')
    let r
    try{r=validateRecord(v)}catch{return item('rejected','invalid-record')}
    if(badOffer)return item('rejected','invalid-offer')
    if(m.type==='report'&&r.type==='lesson')return item('rejected','invalid-record')
    if(!allow(r))return item('rejected','policy')
    if(staged.has(digest))return item('duplicate','already-stored')
    staged.set(digest,r)
    return item('accepted','stored')
  })
  for(const item of results){
    if(item.status!=='accepted')continue
    const r=staged.get(item.digest),state=resolveRecord(r,staged)
    if(state==='invalid-target')Object.assign(item,{status:'rejected',reason:state})
    else{
      if(state==='pending-target')item.reason=state
      else if(orphan(r,staged))item.reason='predecessor-missing'
      store.set(item.digest,r)
    }
  }
  // Quarantine invalid late arrivals. Never activate invalid withdrawals.
  // Decide against the whole set before removing anything.
  const invalid=[...store].filter(([,r])=>resolveRecord(r,store)==='invalid-target')
  for(const [k] of invalid)store.delete(k)
  return validateFile({...head('receipt',undefined,m.messageId),results})
}
function validOffer(m){try{validateFile(m);return true}catch{return false}}
export function mergeFiles(inputs){
  const store=new Map()
  for(const input of inputs){
    const m=validateFile(input)
    check(m.records,'Only offers and reports can be merged')
    for(const r of m.records)if(!store.has(r.digest))store.set(r.digest,r)
  }
  const records=[],pending=[],quarantined=[]
  for(const r of [...store.values()].sort(order)){
    const state=resolveRecord(r,store)
    if(state==='ready')records.push(r)
    else if(state==='pending-target')pending.push(r)
    else quarantined.push(r)
  }
  const withdrawn=[...new Set(records.filter(r=>r.type==='withdrawal').map(r=>r.target.digest))]
  const missingPredecessors=records.filter(r=>orphan(r,store)).map(r=>r.digest)
  const byName=new Map(),conflicts=new Set()
  for(const r of records){
    const name=r.issuer+'/'+r.id
    if(byName.has(name))conflicts.add(name)
    byName.set(name,r.digest)
  }
  const partialSources=[...new Set(inputs.filter(f=>f.more).map(f=>f.messageId))].sort()
  return {records,pending,quarantined,withdrawn,missingPredecessors,partialSources,collisions:[...conflicts].sort()}
}
export function answer(input,records){
  const q=validateFile(input)
  check(q.type==='request','Expected request')
  const store=new Map(Array.from(records,r=>[r.digest,validateRecord(r)]))
  const roots=new Map()
  for(const r of store.values())if(r.type==='lesson'&&(!q.digest||r.digest===q.digest)&&(!q.after||r.digest>q.after)
    &&(!q.tag||r.tags.includes(q.tag))&&resolveRecord(r,store)==='ready')roots.set(r.digest,[])
  for(const r of store.values()){
    if(r.type==='lesson'||resolveRecord(r,store)!=='ready')continue
    let root=r
    while(root.target)root=store.get(root.target.digest)
    roots.get(root.digest)?.push(r)
  }
  const keys=[...roots.keys()].filter(k=>!q.relation||counted(store.get(k),roots.get(k)).some(r=>relation(r)===q.relation)).sort()
  const key=keys[0],root=store.get(key)
  const successor=root&&[...store.values()].filter(r=>replaces(r,root)).sort(recent)[0]
  return snapshot(root,roots.get(key)||[],undefined,q.messageId,keys.length>1?key:undefined,successor)
}
export function verifyReceipt(input,receipt){
  const ack=validateFile(receipt)
  check(ack.type==='receipt'&&input.messageId===ack.inReplyTo&&Array.isArray(input.records),'Wrong receipt')
  check(input.records.length===ack.results.length,'Receipt size mismatch')
  ack.results.forEach((result,i)=>{
    const digest=hash.safeParse(input.records[i]?.digest)
    check(result.digest===(digest.success?digest.data:null),'Wrong receipt digest')
  })
  return ack
}

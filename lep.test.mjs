import {test} from 'node:test'
import assert from 'node:assert/strict'
import {generateKeyPairSync} from 'node:crypto'
import {seal,reference,parseRecord,recordSchema} from './lef.mjs'
import {answer,validateFile,parseFile,receive,responseFile,snapshot,mergeFiles,verifyReceipt,schema} from './lep.mjs'
import {offlineKit,example,original,standalone} from './lep-draft.mjs'

const vectors=offlineKit.vectors
const [root,dissent]=example.records
const pair=()=>generateKeyPairSync('ed25519').privateKey
const key=pair()
const change=(id,body)=>seal({...dissent,id,author:{name:'Cedar'},...body},key)
const endorsement=i=>change('note'+i,{outcome:undefined,endorsement:'useful',publishedAt:'2026-06-13T09:01:00.000Z'})

test('Reader checks every field and record independently of any application',()=>{
  assert.doesNotMatch(JSON.stringify(offlineKit),/synthotel|\/mcp|book\.|guest token/i)
  const walk=shape=>{
    for(const [k,v] of Object.entries(shape.properties||{})){
      assert.ok(v.description,k)
      walk(v)
      if(v.items)walk(v.items)
    }
  }
  for(const def of [...schema.oneOf,...recordSchema.oneOf])walk(def)
  for(const [name,v] of Object.entries(vectors)){
    if(['forged','malformed'].includes(name))assert.throws(()=>parseFile(JSON.stringify(v)))
    else assert.deepEqual(parseFile(JSON.stringify(v)),v)
  }
  assert.equal(parseRecord(JSON.stringify(root)).digest,root.digest)
  const raw=JSON.stringify(example)
  assert.throws(()=>parseFile(raw.replace('One data','Two data')),/digest/)
  assert.throws(()=>parseFile(raw.replace('"protocol"', '"prot\\u006fcol":"abc","protocol"')),/Duplicate/)
  assert.throws(()=>parseFile(Buffer.from([255])))
  assert.throws(()=>parseFile(' '.repeat(262150)))
  assert.throws(()=>parseFile('['.repeat(17)+']'.repeat(17)),/depth/)
  assert.throws(()=>change('hidden',{observed:'hidden\u200dtext'}))
  assert.throws(()=>change('two',{endorsement:'useful'}))
  assert.throws(()=>validateFile({...example,trust:'trusted'}))
  assert.throws(()=>validateFile({...example,version:'1.0'}))
  assert.throws(()=>validateFile({...example,records:[root,dissent,dissent]}))
  assert.throws(()=>validateFile({...example,records:[root]}),/contradiction/)
  assert.throws(()=>validateFile({...example,more:true}))
  assert.throws(()=>validateFile({...example,records:[root,change('wrong',{target:{...dissent.target,id:'new'}})]}))
  assert.equal(vectors.injection.records[0].observed,validateFile(vectors.injection).records[0].observed)
})
test('Participant retains dissent, corrections and rebuttals beyond the preview budget',()=>{
  const rebuttal=change('next',{target:reference(dissent),outcome:'inconclusive'})
  const notes=Array.from({length:9},(_,i)=>endorsement(i))
  const packet=snapshot(root,[...notes,dissent,rebuttal,dissent])
  assert.equal(packet.responseCounts.contradicted,1)
  assert.equal(packet.responseCounts.useful,9)
  assert.equal(packet.responseCounts.inconclusive,1)
  assert.ok(packet.more)
  assert.equal(packet.records.length,9)
  assert.ok(packet.records.some(r=>r.id==='next'))
  assert.ok(packet.records.some(r=>r.outcome==='contradicted'))
  const all=Array.from({length:10},(_,i)=>change('test'+i,{}))
  assert.equal(snapshot(root,[...all,...notes]).records.length,11)
  assert.throws(()=>snapshot(root,[...all,...notes,change('deep',{target:reference(rebuttal)}),rebuttal,dissent]))
  const tooMany=Array.from({length:128},(_,i)=>change('excess'+i,{}))
  assert.throws(()=>snapshot(root,tooMany),/limit/)
  const merged=mergeFiles([packet,original,standalone])
  assert.equal(merged.partialSources.length,1)
  assert.equal(merged.records.length,9)
})
test('Unordered union preserves all evidence and isolates unauthorized notices',()=>{
  const report=responseFile(change('repeat',{target:reference(dissent),outcome:'inconclusive'}))
  assert.equal(mergeFiles([report]).pending.length,1)
  const files=[report,original,standalone,vectors.withdrawal,vectors.unauthorized]
  const merged=mergeFiles(files)
  assert.deepEqual(merged,mergeFiles([...files,...files].reverse()))
  assert.equal(merged.records.length,4)
  assert.deepEqual(merged.withdrawn,[root.digest])
  assert.equal(merged.quarantined.length,1)
  const wrong=seal({...root,id:'v2',supersedes:reference(root)},key)
  assert.deepEqual(mergeFiles([original,snapshot(wrong,[])]).quarantined,[wrong])
  const reused=seal({...root,claim:'A different signed claim.'},key)
  const union=mergeFiles([original,snapshot(reused,[])])
  assert.equal(union.records.length,2)
  assert.equal(union.collisions.length,1)
})
test('Host filters by digest, tag, relation and cursor, including no match',()=>{
  const other=seal({...root,id:'another'},key)
  const values=[...example.records,other]
  const ask=selector=>answer({...vectors.query,tag:undefined,...selector},values)
  const first=ask({tag:'csv'})
  assert.equal(first.inReplyTo,vectors.query.messageId)
  assert.ok(first.next)
  const second=ask({tag:'csv',after:first.next})
  assert.ok(first.records[0].digest<second.records[0].digest)
  assert.ok(!second.next)
  assert.deepEqual(ask({digest:root.digest}).records,example.records)
  assert.deepEqual(ask({relation:'contradicted'}).records,example.records)
  assert.deepEqual(ask({tag:'unknown'}).records,[])
  assert.throws(()=>ask({tag:'csv',digest:root.digest}))
  assert.throws(()=>ask({}))
})
test('Host receipts separate storage, policy, invalidity, replay and pending targets',()=>{
  const store=new Map()
  const file={...standalone,records:[dissent,dissent,vectors.forged.records[0],{...dissent,version:'2.0'},vectors.injection.records[0]]}
  const ack=receive(store,file,r=>r.digest===dissent.digest)
  assert.deepEqual(verifyReceipt(file,ack).results.map(x=>x.status),['accepted','duplicate','rejected','unsupported','rejected'])
  assert.equal(ack.results[0].reason,'pending-target')
  assert.throws(()=>verifyReceipt(original,ack))
  assert.throws(()=>verifyReceipt(file,{...ack,results:ack.results.slice(1)}))
  assert.throws(()=>receive(store,ack))
  assert.equal(receive(store,original).results[0].status,'accepted')
  assert.equal(receive(store,vectors.unauthorized).results[0].reason,'invalid-target')
  assert.equal(receive(store,vectors.withdrawal).results[0].status,'accepted')
  assert.equal(store.size,3)
  assert.deepEqual(answer(vectors.query,store.values()).records.map(r=>r.type),['lesson','withdrawal','response'])
})

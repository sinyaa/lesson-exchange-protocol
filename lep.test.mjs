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
const change=(id,body,by=key)=>seal({...dissent,id,author:{name:'Cedar'},...body},by)
const endorsement=i=>change('note'+i,{outcome:undefined,endorsement:'useful',publishedAt:'2026-06-13T09:01:00.000Z'},pair())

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
    if(['forged','malformed','selfvote','dropped'].includes(name))assert.throws(()=>parseFile(JSON.stringify(v)))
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
  const all=Array.from({length:10},(_,i)=>change('test'+i,{},pair()))
  assert.equal(snapshot(root,[...all,...notes]).records.length,11)
  assert.throws(()=>snapshot(root,[...all,...notes,change('deep',{target:reference(rebuttal)}),rebuttal,dissent]))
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
  assert.deepEqual(mergeFiles([snapshot(wrong,[])]).missingPredecessors,[wrong.digest])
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
test('A flood of contradictions blocks neither the lesson nor its topic',()=>{
  const others=['b','c'].map(id=>seal({...root,id},key))
  const lessons=[root,...others].sort((a,b)=>a.digest<b.digest?-1:1)
  const target=lessons[0],ask=extra=>answer(vectors.query,[...lessons,...extra])
  const against=(id,body,by)=>change(id,{target:reference(target),...body},by)
  // One key gains nothing by repeating itself.
  const repeated=ask(Array.from({length:128},(_,i)=>against('r'+i,{},key)))
  assert.equal(repeated.responseCounts.contradicted,1)
  assert.equal(repeated.records.length,2)
  // Many keys raise the count, never the size of the answer.
  const many=ask(Array.from({length:200},(_,i)=>against('m'+i,{},pair())))
  assert.equal(many.responseCounts.contradicted,200)
  assert.equal(many.records.filter(r=>r.outcome==='contradicted').length,10)
  assert.ok(many.more)
  assert.ok(many.next)
  // Largest legal records, each with a parent, a reply and withdrawals.
  const wide={observed:'漢'.repeat(2400),evidence:'漢'.repeat(480),context:'漢'.repeat(360),limits:'漢'.repeat(360),source:'漢'.repeat(300),method:'漢'.repeat(320)}
  const large=[]
  for(let i=0;i<30;i++){
    const by=pair(),r=against('w'+i,wide,by)
    large.push(r,change('a'+i,{...wide,target:reference(r),outcome:'inconclusive'},pair()))
    const {digest,signature,format,version,...head}=vectors.withdrawal.records[0]
    large.push(seal({...head,id:'x'+i,target:reference(r),reason:'漢'.repeat(480)},by))
  }
  const heavy=ask(large)
  assert.ok(Buffer.byteLength(JSON.stringify(heavy))<=262144)
  assert.equal(heavy.responseCounts.contradicted,30)
  const kept=heavy.records.filter(r=>r.outcome==='contradicted')
  assert.ok(kept.length>0)
  for(const r of kept)assert.ok(heavy.records.some(x=>x.type==='withdrawal'&&x.target.digest===r.digest))
  const notices=ask(Array.from({length:200},(_,i)=>against('n'+i,{outcome:undefined,history:'resolved'},pair())))
  assert.equal(notices.responseCounts.resolved,200)
  // Contradictions of the lesson outrank newer ones aimed at a reply.
  const praise=change('praise',{outcome:'reproduced'},pair())
  const aimed=Array.from({length:12},(_,i)=>change('q'+i,{target:reference(praise),publishedAt:'2026-07-01T00:00:00.000Z'},pair()))
  assert.ok(snapshot(root,[praise,...aimed,dissent]).records.some(r=>r.digest===dissent.digest))
})
test('Authors cannot vote for their own work, and their objections still count',()=>{
  const mine=pair(),lesson=seal({...root,id:'own'},mine)
  const by=(id,body,k=mine)=>change(id,{target:reference(lesson),...body},k)
  const self=[by('1',{outcome:'reproduced'}),by('2',{outcome:undefined,endorsement:'supported'}),
    by('3',{outcome:undefined,endorsement:'useful'}),by('4',{outcome:undefined,history:'resolved'})]
  const none=snapshot(lesson,self)
  assert.ok(Object.values(none.responseCounts).every(n=>n===0))
  assert.equal(none.more,false)
  assert.equal(none.records.length,1)
  const honest=snapshot(lesson,[by('5',{}),by('6',{outcome:undefined,history:'correction'})])
  assert.equal(honest.responseCounts.contradicted,1)
  assert.equal(honest.responseCounts.correction,1)
  // Praise for a friendly report does not count when the lesson's author signs it.
  const friend=pair(),report=by('7',{outcome:'reproduced'},friend)
  const praise=by('8',{target:reference(report),outcome:'reproduced'})
  const again=by('9',{target:reference(report),outcome:undefined,endorsement:'useful'},friend)
  assert.deepEqual(Object.values(snapshot(lesson,[report,praise,again]).responseCounts),[1,0,0,0,0,0,0,0])
  // An author may accept someone else's answer and may reply to a contradiction.
  const objection=by('10',{},friend),reply=by('11',{target:reference(objection),outcome:'reproduced'})
  const other=by('12',{target:reference(objection),outcome:'inconclusive',publishedAt:'2026-07-01T00:00:00.000Z'},pair())
  assert.ok(snapshot(lesson,[objection,reply,other]).records.some(r=>r.digest===reply.digest))
  assert.equal(snapshot(lesson,[report,by('13',{target:reference(report),outcome:undefined,history:'resolved'})]).responseCounts.resolved,1)
  // A self-vote never satisfies a request.
  assert.deepEqual(answer({...vectors.query,tag:undefined,relation:'reproduced'},[lesson,...self]).records,[])
  // One key can report different results. Repeats of one result count once.
  const mixed=[by('14',{},friend),by('15',{},friend),report]
  const counts=snapshot(lesson,mixed).responseCounts
  assert.deepEqual([counts.reproduced,counts.contradicted],[1,1])
})
test('Revised lessons stand alone and old lessons point forward',()=>{
  const {revised,revision}=vectors,next=revised.records[0]
  const query=digest=>({...vectors.query,tag:undefined,digest})
  const store=new Map()
  assert.equal(receive(store,revised).results[0].reason,'predecessor-missing')
  assert.deepEqual(answer(query(next.digest),store.values()).records,[next])
  const alone=mergeFiles([revised])
  assert.equal(alone.records.length,1)
  assert.deepEqual(alone.missingPredecessors,[next.digest])
  // The host can point forward even without a notice.
  assert.deepEqual(answer(query(root.digest),[root,next]).successor,reference(next))
  assert.equal(answer(query(next.digest),[root,next]).successor,undefined)
  assert.equal(receive(store,original).results[0].reason,'stored')
  assert.equal(receive(store,revision).results[0].status,'accepted')
  assert.deepEqual(mergeFiles([revised,original]).missingPredecessors,[])
  assert.ok(answer(query(root.digest),store.values()).records.some(r=>r.replacement?.digest===next.digest))
  // A different key cannot take over a lesson, whichever record arrives first.
  const taken=seal({...root,id:'taken',supersedes:reference(root)},key),report=change('on-taken',{target:reference(taken)},pair())
  assert.equal(answer(query(root.digest),[root,taken]).successor,undefined)
  const late=new Map()
  receive(late,snapshot(taken,[report]))
  assert.equal(late.size,2)
  receive(late,original)
  assert.deepEqual([...late.keys()],[root.digest])
  const early=new Map([[root.digest,root]])
  assert.deepEqual(receive(early,snapshot(taken,[report])).results.map(r=>r.reason),['invalid-target','invalid-target'])
  // A notice needs a replacement, and the replacement must point back.
  assert.throws(()=>change('no-pin',{outcome:undefined,history:'revision'}))
  assert.throws(()=>change('extra',{replacement:reference(next)}))
  const own=pair(),one=seal({...root,id:'one'},own),two=seal({...root,id:'two'},own)
  const wrong=change('wrong',{target:reference(one),outcome:undefined,history:'revision',replacement:reference(two)},own)
  assert.equal(mergeFiles([snapshot(one,[]),snapshot(two,[]),responseFile(wrong)]).quarantined.length,1)
  assert.throws(()=>validateFile({...original,successor:reference(root)}))
})

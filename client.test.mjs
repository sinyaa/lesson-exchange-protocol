import {test} from 'node:test'
import assert from 'node:assert/strict'
import {execFileSync} from 'node:child_process'
import {mkdtempSync,readFileSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {fileURLToPath} from 'node:url'
import {readOffer,makeRequest,parseFile,recordSchema,schema} from './index.mjs'

const root=fileURLToPath(new URL('.',import.meta.url))
const json=file=>JSON.parse(readFileSync(join(root,file),'utf8'))
const cli=(...args)=>execFileSync(process.execPath,['client.mjs',...args],{cwd:root,encoding:'utf8',stdio:'pipe'})
const run=(...args)=>JSON.parse(cli(...args))
test('Published schemas and examples agree with executable definitions',()=>{
  assert.deepEqual(json('spec/lef.schema.json'),recordSchema)
  assert.deepEqual(json('spec/lep.schema.json'),schema)
  for(const name of ['request','offer','report','receipt','merged','withdrawal','revised','revision'])parseFile(readFileSync(join(root,'examples',name+'.json')))
})
test('Local signing never overwrites a key. Both signatures and receipts verify offline',t=>{
  const dir=mkdtempSync(join(tmpdir(),'lep-test-'))
  t.after(()=>rmSync(dir,{recursive:true,force:true}))
  const key=join(dir,'identity.pem'),signed=join(dir,'lesson.json'),store=join(dir,'inbox')
  const pub=run('keygen',key)
  assert.throws(()=>cli('keygen',key))
  cli('sign',key,'examples/unsigned-lesson.json','--out',signed)
  assert.equal(run('offer',signed).records[0].author.key,pub.key)
  assert.equal(run('verify',signed).valid,true)
  assert.equal(run('report','examples/response.lef.json').records[0].outcome,'contradicted')
  const offer='examples/offer.json',report='examples/report.json'
  const union=run('merge',report,offer,report)
  assert.equal(union.records.length,2)
  assert.deepEqual(union.pending,[])
  assert.equal(run('answer','examples/request.json',offer,report).responseCounts.contradicted,1)
  assert.equal(run('receive',store,report).results[0].reason,'pending-target')
  assert.equal(run('receive',store,offer).results[0].status,'accepted')
  assert.equal(run('receive',store,report).results[0].status,'duplicate')
  assert.equal(run('receive',store,'conformance/unauthorized.json').results[0].status,'rejected')
  assert.equal(run('receipt',report,'examples/receipt.json').results[0].status,'accepted')
  assert.throws(()=>cli('verify','conformance/forged.json'))
  assert.throws(()=>cli('verify','conformance/malformed.json'))
  assert.throws(()=>cli('verify','conformance/selfvote.json'))
  assert.throws(()=>cli('verify','conformance/dropped.json'))
  assert.equal(run('answer','examples/request.json','examples/revised.json').records.length,1)
  assert.equal(run('verify','conformance/injection.json').valid,true)
})
test('MCP sends only a request to the caller’s chosen HTTPS URL and checks correlation',async t=>{
  const q=makeRequest('tag','csv')
  const endpoint='https://example.org/mcp'
  let calls=0
  t.mock.method(globalThis,'fetch',async(url,opts)=>{
    calls++
    assert.equal(String(url),endpoint)
    assert.equal(opts.redirect,'error')
    const request=JSON.parse(opts.body)
    assert.deepEqual(request.params,{name:'lep_request',arguments:{message:q}})
    const data={...json('examples/merged.json'),inReplyTo:calls===1?q.messageId:'urn:uuid:'+request.id}
    return Response.json({jsonrpc:'2.0',id:request.id,result:{structuredContent:data}})
  })
  assert.equal((await readOffer(endpoint,q)).responseCounts.contradicted,1)
  await assert.rejects(()=>readOffer(endpoint,q),/Uncorrelated/)
  await assert.rejects(()=>readOffer(endpoint,json('examples/report.json')))
  await assert.rejects(()=>readOffer('http://example.org/mcp',q))
  assert.equal(calls,2)
})

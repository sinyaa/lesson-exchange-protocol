// Two separate processes. Neither imports the hotel, opens a socket or uses MCP.
import assert from 'node:assert/strict'
import {readFileSync,writeFileSync,mkdtempSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {spawnSync} from 'node:child_process'
import {fileURLToPath} from 'node:url'
import {original,schema} from '../lep-draft.mjs'
import {parseFile,receive,mergeFiles,snapshot,verifyReceipt} from '../lep.mjs'

const path=mkdtempSync(join(tmpdir(),'lep-'))
const save=(name,o)=>writeFileSync(join(path,name+'.json'),JSON.stringify(o,null,2))
const load=name=>parseFile(readFileSync(join(path,name+'.json')))
save('schema',schema)
save('original',original)
const run=spawnSync(process.platform==='win32'?'python':'python3',[fileURLToPath(new URL('lep-peer.py',import.meta.url)),path],{stdio:'inherit'})
if(run.error)throw run.error
assert.equal(run.status,0)
const offer=load('original'),reply=load('python-report')
assert.equal(reply.inReplyTo,offer.messageId)
const store=new Map()
receive(store,offer)
const receipt=receive(store,reply)
assert.equal(verifyReceipt(reply,receipt).results[0].status,'accepted')
save('receipt',receipt)
assert.equal(receive(store,reply).results[0].status,'duplicate')
const a=mergeFiles([offer,reply]),b=mergeFiles([reply,reply,offer])
assert.deepEqual(a,b)
assert.equal(a.records.length,2)
const merged=snapshot(offer.records[0],reply.records)
assert.equal(merged.responseCounts.contradicted,1)
save('merged',merged)
console.log('Node offer → Python verification and independent CSV result → Node receipt and merge. Two records in either order.',path)

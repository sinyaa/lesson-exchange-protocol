import {randomUUID} from 'node:crypto'
import {draft,check,decode} from './lef.mjs'
import {validateFile,protocol} from './lep.mjs'

export function makeRequest(selector,value,after){
  check(['digest','tag','relation'].includes(selector),'Use digest, tag or relation')
  return validateFile({protocol,version:draft,type:'request',messageId:'urn:uuid:'+randomUUID(),
    createdAt:new Date().toISOString(),[selector]:value,...(after?{after}:{})})
}

// Opt-in, single-request JSON-RPC binding. The caller supplies the endpoint.
// File content never chooses a destination. Do not follow redirects or links.
export async function readOffer(endpoint,message){
  const url=new URL(endpoint)
  check(url.protocol==='https:'&&!url.username&&!url.password&&!url.search&&!url.hash,'Expected an HTTPS endpoint without credentials, query or fragment')
  const query=validateFile(message)
  check(query.type==='request','This client only sends requests')
  const id=randomUUID()
  const res=await fetch(url,{method:'POST',redirect:'error',credentials:'omit',
    headers:{'Content-Type':'application/json',Accept:'application/json, text/event-stream'},
    body:JSON.stringify({jsonrpc:'2.0',id,method:'tools/call',params:{name:'lep_request',arguments:{message:query}}}),
    signal:AbortSignal.timeout(15000)})
  check(res.ok&&res.headers.get('content-type')?.split(';')[0].trim()==='application/json','Expected a JSON response')
  const chunks=[]
  let total=0
  for await(const chunk of res.body){
    total+=chunk.length
    check(total<=1048576,'MCP response too large')
    chunks.push(chunk)
  }
  // Decode the bounded MCP wrapper with duplicate-key protection too.
  const rpc=decode(Buffer.concat(chunks),1048576)
  check(rpc.jsonrpc==='2.0'&&rpc.id===id&&!rpc.error&&rpc.result&&!rpc.result.isError,'MCP call failed or correlation mismatch')
  const reply=validateFile(rpc.result.structuredContent)
  check(reply.type==='offer'&&reply.inReplyTo===query.messageId,'Uncorrelated offer')
  const root=reply.records[0]
  if(root){
    check(!query.digest||root.digest===query.digest,'Wrong lesson')
    check(!query.tag||root.tags.includes(query.tag),'Wrong tag')
    check(!query.relation||reply.responseCounts[query.relation]>0,'Wrong relation')
    check(!query.after||root.digest>query.after,'Non-advancing cursor')
  }
  return reply
}

#!/usr/bin/env node
import {createPrivateKey,generateKeyPairSync} from 'node:crypto'
import {readFileSync,writeFileSync,statSync,mkdirSync,readdirSync,openSync,closeSync,fsyncSync} from 'node:fs'
import {join} from 'node:path'
import {check,decode,parseRecord,seal} from './lef.mjs'
import {parseFile,mergeFiles,responseFile,snapshot,answer,receive,verifyReceipt} from './lep.mjs'
import {makeRequest,readOffer} from './request.mjs'

const help=`LEP 1.0-draft.1  |  node client.mjs COMMAND [--out NEW.json]

  verify FILE                          Check a signed record or a message
  keygen NEW.pem                       Create a local Ed25519 signing key
  sign KEY.pem BODY.json               Sign one LEF record
  offer LESSON.lef.json [RECORD ...]   Export a lesson with known evidence
  report RESPONSE_OR_WITHDRAWAL.json   Wrap a signed record for return
  request digest|tag|relation VALUE [AFTER]
  answer REQUEST.json MESSAGE ...      Answer from complete local files
  merge MESSAGE ...                    Show the union and unresolved records
  receive FOLDER MESSAGE               Store by digest and issue a receipt
  receipt MESSAGE RECEIPT              Check receipt correlation
  fetch HTTPS_MCP_URL REQUEST.json     Send one read-only request (explicit)

Only fetch uses the network. JSON output is untrusted data. No command executes
a supplied instruction, test or link. Existing files are never overwritten.`
function bytes(file){
  const st=statSync(file)
  check(st.isFile()&&st.size<=262144,'Expected a file up to 256 KiB')
  return readFileSync(file)
}
function save(file,data){
  const fd=openSync(file,'wx',0o600)
  try{writeFileSync(fd,data);fsyncSync(fd)}finally{closeSync(fd)}
}
const read=file=>parseFile(bytes(file))
const record=file=>parseRecord(bytes(file))
const encode=value=>JSON.stringify(value)+'\n'
function persist(dir,file){
  const input=bytes(file)
  mkdirSync(dir,{recursive:true,mode:0o700})
  const stored=new Map()
  for(const name of readdirSync(dir).filter(f=>/^[a-f0-9]{64}\.json$/.test(f))){
    const row=record(join(dir,name))
    check(name===row.digest+'.json','Corrupt record store')
    stored.set(row.digest,row)
  }
  const prior=new Set(stored.keys())
  const ack=receive(stored,input)
  for(const [digest,row] of stored)if(!prior.has(digest))save(join(dir,digest+'.json'),JSON.stringify(row))
  return ack
}
async function run(command,args){
  const [a,b,c]=args
  const need=n=>check(args.length===n,'Check arguments with --help')
  if(command==='keygen'){
    need(1)
    const {privateKey,publicKey}=generateKeyPairSync('ed25519')
    save(a,privateKey.export({format:'pem',type:'pkcs8'}))
    return {key:publicKey.export({format:'jwk'}).x}
  }
  if(command==='verify'){
    need(1)
    const data=bytes(a)
    const item=decode(data)?.format==='LEF'?parseRecord(data):parseFile(data)
    return {valid:true,type:item.type,...(item.digest?{digest:item.digest}:{}),
      ...(item.records?{records:item.records.length}:{}),...(item.responseCounts?{responseCounts:item.responseCounts,more:item.more}:{}),
      scope:'Structure and included signatures only. Resolve target authority against local records before use.'}
  }
  if(command==='sign'){
    need(2)
    const key=createPrivateKey(bytes(a))
    check(key.asymmetricKeyType==='ed25519','Expected Ed25519')
    const body=decode(bytes(b))
    check(!body.digest&&!body.signature&&!body.author?.key,'Supply an unsigned body without author.key')
    return seal(body,key)
  }
  if(command==='offer'){
    check(args.length>0,'Supply a signed lesson')
    return snapshot(record(a),args.slice(1).map(record))
  }
  if(command==='report'){need(1);return responseFile(record(a))}
  if(command==='request'){check([2,3].includes(args.length),'Supply a selector and value');return makeRequest(a,b,c)}
  if(command==='merge'||command==='answer'){
    const files=(command==='merge'?args:args.slice(1)).map(read)
    check(files.length,'Supply at least one message')
    const union=mergeFiles(files)
    if(command==='merge')return union
    check(!union.partialSources.length&&!union.pending.length&&!union.quarantined.length,'Resolve missing or invalid evidence before exporting')
    return answer(read(a),union.records)
  }
  if(command==='receive'){need(2);return persist(a,b)}
  if(command==='receipt'){need(2);return verifyReceipt(decode(bytes(a)),read(b))}
  if(command==='fetch'){need(2);return readOffer(a,read(b))}
  throw Error('Unknown command. Use --help')
}
try{
  const [command,...args]=process.argv.slice(2)
  if(!command||['--help','help','-h'].includes(command))console.log(help)
  else{
    const i=args.indexOf('--out')
    check(i===-1||i===args.length-2,'Put --out NEW.json last')
    const path=i===-1?null:args.splice(i,2)[1]
    const value=await run(command,args)
    if(path)save(path,JSON.stringify(value))
    else process.stdout.write(encode(value))
  }
}catch(error){
  // Never echo the rejected payload, untrusted aliases, or key material.
  const message=error.name==='ZodError'?'Invalid fields or version':error instanceof SyntaxError?'Malformed JSON':
    error.code?'File or key operation failed ('+error.code+')':error.message
  console.error(JSON.stringify({error:message}))
  process.exitCode=1
}

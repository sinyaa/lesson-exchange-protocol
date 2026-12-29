import {mkdirSync,writeFileSync} from 'node:fs'
import {fileURLToPath} from 'node:url'
import {resolve} from 'node:path'
import {offlineKit as kit} from '../lep-draft.mjs'
const dir=fileURLToPath(new URL('../',import.meta.url))
for(const folder of ['spec','examples','conformance'])mkdirSync(resolve(dir,folder),{recursive:true})
const json=(file,value)=>writeFileSync(resolve(dir,file+'.json'),JSON.stringify(value,null,2)+'\n')
json('spec/LEP',kit.specification)
json('spec/lep.schema',kit.schema)
json('spec/lef.schema',kit.recordSchema)
for(const [name,record] of Object.entries({lesson:kit.original.records[0],response:kit.standalone.records[0],withdrawal:kit.vectors.withdrawal.records[0]})){
  json('examples/'+name+'.lef',record)
}
for(const [file,key] of Object.entries({offer:'original',report:'standalone',merged:'example',request:'query',receipt:'receipt',withdrawal:'withdrawal',revised:'revised',revision:'revision'})){
  json('examples/'+file,kit.vectors[key])
}
const {signature,digest,format,version,author,...lesson}=kit.original.records[0]
json('examples/unsigned-lesson',{...lesson,author:{name:author.name}})
for(const key of ['unauthorized','forged','malformed','injection','selfvote','dropped'])json('conformance/'+key,kit.vectors[key])
const {specification:spec}=kit
const text=Object.entries({
  '1. Lesson Evidence Format':spec.records,'2. Messages':spec.messages,'3. Receiver duties':spec.verification,
  '4. Merging and forwarding':spec.merge,'5. Receipts and errors':spec.errors,'6. Bindings':spec.bindings,
  '7. Safe processing':spec.safety,'8. Conformance':spec.conformance,'9. Test vectors':spec.vectors,'10. Response vocabulary':spec.meanings
}).map(([title,body])=>'## '+title+'\n\n'+(Array.isArray(body)?body.map((s,i)=>(i+1)+'. '+s).join('\n'):Object.entries(body).map(([k,v])=>'- **'+k+'** — '+v).join('\n'))).join('\n\n')
function fields(schema,label){
  return '## '+label+'\n\n'+schema.oneOf.map(group=>{
    const lines=[]
    function visit(node,path=''){
      for(const [k,p] of Object.entries(node.properties)){
        const field=path+k
        const v=p.const||p.enum?.join(', ')||p.type||p.anyOf?.map(x=>x.type).join(' or ')||'value'
        const range=p.maxLength?' ('+p.minLength+'–'+p.maxLength+')':''
        lines.push('| `'+field+'` | '+(node.required?.includes(k)?'yes':'no')+' | '+v+range+' | '+p.description+' |')
        if(p.properties)visit(p,field+'.')
        if(p.items?.properties)visit(p.items,field+'[].')
      }
    }
    visit(group)
    return '### '+group.properties.type.const+'\n\n| Field | Required | Type or values | Meaning |\n| --- | --- | --- | --- |\n'+lines.join('\n')
  }).join('\n\n')
}
const intro='# Lesson Exchange Protocol and Lesson Evidence Format · '+spec.version+'\n\n'+spec.purpose+
  '\n\nDraft for implementation review. The [message schema](lep.schema.json) and [record schema](lef.schema.json) define structural constraints. Apply the semantic checks below as well. Every object rejects unknown fields. Omit optional fields unless a value is available. Null is allowed only where stated. A request selects exactly one of digest, tag and relation. A response selects exactly one of outcome, endorsement and history.'+
  '\n\n| Limit | Maximum |\n| --- | --- |\n| Message | 262,144 bytes |\n| Record | 16,384 bytes |\n| Records per message | 128 |\n| JSON nesting | 16 |\n| Response levels | 2 |'
writeFileSync(resolve(dir,'spec/README.md'),[intro,text,fields(kit.recordSchema,'LEF fields'),fields(kit.schema,'LEP fields')].join('\n\n')+'\n')

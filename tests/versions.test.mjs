import test from 'node:test'
import assert from 'node:assert/strict'
import {suggest,replaceScore,restoreEdition,validEditions} from '../src/versions.ts'
const base={id:'a',title:'Sant Josep i la Mare de Déu',ref:'MD 7',favorite:true,shift:3,bpm:80,final:true,notes:'Tornada',xml:'original'}
test('Coincidència única normalitzada, sense triar entre arranjaments ni referències diferents',()=>{
 const incoming={...base,title:'Sant_Josep_i_la_Mare_de_Deu_revisada'}
 assert.equal(suggest(incoming,[base]).target,'a')
 assert.equal(suggest(incoming,[base,{...base,id:'b'}]).target,'')
 assert.equal(suggest({...incoming,ref:'MD 8'},[base]).target,'')
 assert.equal(suggest({...incoming,title:'Un altre cant'},[base]).target,'')
})
test('Substituir i recuperar conserva la fitxa, les metadades i les edicions',async()=>{
 const b=await replaceScore(base,{title:'Nova',xml:'segona',id:'b'})
 assert.equal(b.id,base.id);assert.equal(b.favorite,true);assert.equal(b.final,false)
 assert.equal(b.shift,3);assert.equal(b.bpm,80);assert.equal(b.notes,base.notes)
 assert.equal(b.history[0].final,true);assert.equal(base.history,undefined)
 const c=await replaceScore(b,{title:'Tercera',xml:'tercera'},true)
 const d=await restoreEdition(c,1)
 assert.equal(d.xml,base.xml);assert.equal(d.final,true)
 assert.deepEqual(d.history.map(x=>x.xml),['tercera','segona'])
})
test('L’historial PDF sobreviu a una còpia JSON i conserva els bytes',async()=>{
 const bytes=Uint8Array.from({length:90213},(_,i)=>i%256)
 const a={...base,pdf:new Blob([bytes]),xml:undefined}
 const updated=JSON.parse(JSON.stringify(await replaceScore(a,base)))
 assert.ok(validEditions(updated))
 const restored=await restoreEdition(updated,0)
 assert.deepEqual(new Uint8Array(await restored.pdf.arrayBuffer()),bytes)
 assert.equal(restored.xml,undefined)
 assert.equal(validEditions({...base,history:[{title:0}]}),false)
})

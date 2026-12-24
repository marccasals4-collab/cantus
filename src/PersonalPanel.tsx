import {inkSaved} from './Stand'
import {useEffect,useRef,useState} from 'react'
import {LockKeyhole,Download,Upload} from 'lucide-react'
import {applyPersonal,openPersonal,personalFile,readLocal} from './personal'
import {saveDocument} from './device'
import type {Library} from './music'
type Copy=NonNullable<Awaited<ReturnType<typeof readLocal>>>
const format=(t:number)=>new Date(t).toLocaleString('ca-ES',{dateStyle:'short',timeStyle:'short'})
export function PersonalPanel({data}:{data:Library}){
  const [mode,setMode]=useState(''), [key,change]=useState(''), [repeat,verify]=useState('')
  const [status,tell]=useState(''), [pending,wait]=useState(false)
  const [local,show]=useState<[string,Copy][]>([])
  const [loaded,load]=useState<Awaited<ReturnType<typeof openPersonal>>>()
  const input=useRef<HTMLInputElement>(null)
  async function list(){
    const choices:[string,Copy][]=[]
    for(const [k,title] of [['previous','Dia anterior'],['recent','Darrera còpia'],['undo','Abans de restaurar']]){
      const copy=await readLocal(k)
      if(copy)choices.push([title,copy])
    }
    show(choices)
  }
  useEffect(()=>{void list().catch(()=>tell('No s’han pogut llegir les còpies automàtiques.'))},[])
  function select(next:string){change('');verify('');load(undefined);setMode(next);tell('')}
  async function run(action:()=>Promise<void>){
    wait(true);tell('')
    try{await action()}catch(e){tell(e instanceof Error?e.message:'No s’ha pogut completar l’operació.')}
    finally{wait(false)}
  }
  async function recover(copy:Copy){
    if(!confirm('Recupera les anotacions i preferències del '+format(copy.at)+'? Se substituiran les que coincideixin. El repertori compartit es mantindrà intacte.'))return
    await applyPersonal(copy)
    await list()
    tell('Dades personals recuperades. Torna a obrir Cantus per aplicar totes les preferències.')
  }
  return <section className="personal">
    <h3><LockKeyhole/> Còpia personal</h3>
    <p>Les anotacions i les preferències es copien automàticament aquí. Per canviar de dispositiu, desa una còpia xifrada amb el repertori i les misses.</p>
    <div className="pair">
      <button className="btn primary" disabled={pending} onClick={()=>select('new')}><Download/> Desa</button>
      <button className="btn pale" disabled={pending} onClick={()=>select('read')}><Upload/> Recupera</button>
    </div>
    {mode && !loaded && <>
      {mode==='read'&&<input type="file" ref={input} aria-label="Fitxer de còpia personal"/>}
      <label>Clau de la còpia<input type="password" autoComplete="new-password" value={key} onChange={e=>change(e.target.value)}/></label>
      {mode==='new' && <>
        <label>Repeteix la clau<input type="password" autoComplete="new-password" value={repeat} onChange={e=>verify(e.target.value)}/></label>
        <p>Tria una clau pròpia de 10 caràcters o més i guarda-la. Sense aquesta clau no podràs recuperar el fitxer.</p>
      </>}
      <button className="btn primary" disabled={pending||!key} onClick={()=>run(async()=>{
        if(mode==='new'){
          if(key.trim().length<10)throw Error('La clau ha de tenir 10 caràcters com a mínim.')
          if(key!==repeat)throw Error('Les dues claus no coincideixen.')
          await inkSaved()
          const file=await personalFile(data,key)
          await saveDocument(file,'Cantus-personal-'+new Date().toISOString().slice(0,10)+'.cantus')
          select('')
        }else{
          const file=input.current?.files?.[0]
          if(!file)throw Error('Selecciona el fitxer .cantus.')
          load(await openPersonal(file,key));change('')
        }
      })}>{mode==='new'?'Desa la còpia xifrada':'Obre la còpia'}</button>
    </>}
    {loaded && <>
      <p>{format(loaded.personal.at)} · {loaded.personal.ink.length} pàgines amb anotacions</p>
      <button disabled={pending} className="btn primary" onClick={()=>run(()=>recover(loaded.personal))}>Recupera les dades personals</button>
      <button disabled={pending} className="btn pale" onClick={()=>run(()=>saveDocument(loaded.zip,'Cantus-recuperat.zip'))}>Extreu el repertori en ZIP</button>
      <p>El ZIP conté el repertori sense xifrar. Només cal importar-lo si vols substituir el repertori compartit.</p>
    </>}
    {mode&&<button disabled={pending} className="btn pale" onClick={()=>select('')}>Cancel·la</button>}
    {pending&&<small role="status">Preparant les dades…</small>}
    {status&&<p role="status">{status}</p>}
    {!!local.length&&<details><summary>Còpies d’aquest dispositiu</summary>
      {local.map(([title,copy])=><button key={title} disabled={pending} className="btn pale" onClick={()=>run(()=>recover(copy))}>{title} · {format(copy.at)}</button>)}
    </details>}
  </section>
}

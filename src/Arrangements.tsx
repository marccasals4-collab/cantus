import { useState } from 'react'
import type { Song } from './music'
import { suggest, replaceScore, restoreEdition, asSong } from './versions'
import { download } from './store'

export function Warnings({song}:{song:Song}){
  if(!song.warnings) return null
  return song.warnings.length ? <div className="scoreWarning" role="alert">
    <strong>Revisa la maquetació</strong>
    {song.warnings.map((w,i)=><div key={i}>{w}</div>)}
  </div> : <small>Maquetació · Sense incidències detectades en la prova automàtica.</small>
}
const date=(v:number)=>new Date(v).toLocaleString('ca-ES',{dateStyle:'medium',timeStyle:'short'})

export function Editions({song,onChange}:{song:Song;onChange:(s:Song)=>void}){
  const [busy,working]=useState(false)
  const list=song.history||[]
  return <section className="editionBox">
    <label className="editionFlag"><input type="checkbox" checked={!!song.final}
      onChange={e=>onChange({...song,final:e.target.checked})}/> Versió definitiva</label>
    {song.editionDate && <small>{song.editionTitle} · {date(song.editionDate)}</small>}
    <Warnings song={song}/>
    {!!list.length && <details>
      <summary>Historial de versions ({list.length})</summary>
      <p>En recuperar una versió, l’actual passarà a l’historial. Prem «Desa els canvis» per confirmar-ho.</p>
      {list.map((v,i)=><article key={i}>
        <strong>{v.title}</strong>
        <small>{v.xml?'MusicXML':'PDF'} · {date(v.at)}{v.final?' · Definitiva en arxivar-se':''}</small>
        <div className="row">
          <button type="button" className="btn pale" onClick={()=>{
            const old=asSong(song,v)
            download(old.pdf||new Blob([old.xml!],{type:'application/xml'}),'Cantus-'+(list.length-i)+(old.pdf?'.pdf':'.musicxml'))
          }}>Descarrega</button>
          <button type="button" className="btn primary" disabled={busy} onClick={async()=>{
            working(true)
            try{onChange(await restoreEdition(song,i))}
            catch{alert('No s’ha pogut recuperar la partitura.')}
            finally{working(false)}
          }}>Recupera</button>
        </div>
      </article>)}
    </details>}
  </section>
}

export function ImportReview({songs,pending,save,error}:{songs:Song[];pending:Song[];save:(songs:Song[],added:Song[],count:number)=>void;error:string}){
  const [busy,working]=useState(false)
  const [message,warn]=useState('')
  const [rows,setRows]=useState(()=>pending.map(s=>{
    const {possible,target}=s.xml||s.pdf?suggest(s,songs):{possible:[],target:''}
    return {s,possible,target,final:false}
  }))
  const ids=rows.map(r=>r.target).filter(x=>x && x!=='-')
  const duplicate=new Set(ids).size!==ids.length
  const choices=songs.filter(s=>s.xml||s.pdf)
  async function apply(){
    working(true);warn('')
    try{
      const changed=new Map<string,Song>(),added:Song[]=[]
      for(const {s,target,final} of rows){
        if(target==='-') continue
        if(!target){added.push({...s,final,editionDate:Date.now()});continue}
        const old=songs.find(x=>x.id===target)
        if(!old)throw Error()
        changed.set(target,await replaceScore(old,s,final))
      }
      save(songs.map(s=>changed.get(s.id)||s),added,changed.size)
    }catch{warn('No s’ha pogut conservar la versió anterior. No s’ha modificat el repertori.')}
    finally{working(false)}
  }
  return <div className="editionBox">
    <p>Substituir una partitura conserva els preferits, les misses i la versió anterior. Tria «Afegeix per separat» per mantenir dos arranjaments actius.</p>
    {error && <p role="alert">{error}</p>}
    {rows.map(({s,target,possible,final},i)=>{
      const old=songs.find(x=>x.id===target)
      const update=(patch:Partial<typeof rows[number]>)=>setRows(all=>all.map((r,j)=>i===j?{...r,...patch}:r))
      const option=(x:Song)=><option key={x.id} value={x.id}>{[x.ref,x.title,x.author,x.final?'Definitiva':''].filter(Boolean).join(' · ')}</option>
      return <article key={s.id}>
        <strong>{s.title}</strong>
        <Warnings song={s}/>
        <label>{old?'Substitueix aquest cant':possible.length?'Possibles coincidències':'Importació'}
          <select value={target} disabled={busy} onChange={e=>update({target:e.target.value,final:false})}>
            <option value="">Afegeix per separat</option>
            <option value="-">Omet aquest fitxer</option>
            {!!possible.length && <optgroup label="Coincidències">{possible.map(option)}</optgroup>}
            {!!(s.xml||s.pdf) && <optgroup label="Altres cants">{choices.filter(x=>!possible.includes(x)).map(option)}</optgroup>}
          </select>
        </label>
        {old?.final && <p className="scoreWarning">La versió definitiva actual passarà a l’historial.</p>}
        {target!=='-' && (s.xml||s.pdf) && <label className="editionFlag">
          <input type="checkbox" checked={final} disabled={busy} onChange={e=>update({final:e.target.checked})}/> Marca la nova com a definitiva
        </label>}
      </article>
    })}
    {duplicate && <p role="alert">Dues entrades substitueixen el mateix cant. Canvia’n una o omet-la.</p>}
    {message && <p role="alert">{message}</p>}
    <button className="btn primary" disabled={busy||duplicate} onClick={apply}>{busy?'Desant…':ids.length?'Confirma la substitució ('+ids.length+')':'Confirma la importació'}</button>
  </div>
}

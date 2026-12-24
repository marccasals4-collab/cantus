import type { Song } from './music.ts'

export type Edition = {
  title:string
  at:number
  final:boolean
  xml?:string
  pdfData?:string
  warnings?:string[]
}

const key = (s:string) => s.normalize('NFD').replace(/\p{M}/gu,'').toLowerCase()
  .replace(/[^a-z0-9]+/g,' ').trim()
  .replace(/(?:\s+(?:v\s*\d+|versio \d+|definitiv[ao]?|final|revisad[ao]?|revisat|corregid[ao]?|corregit|actualitzat|nova))+$/,'').trim()

export function suggest(s:Song, songs:Song[]) {
  const title=key(s.title), ref=key(s.ref)
  const possible=songs.filter(x => (x.xml || x.pdf) && ((title && key(x.title)===title) || (ref && key(x.ref)===ref)))
  const same=possible.filter(x=>key(x.title)===title && (!ref || !x.ref || key(x.ref)===ref))
  return {possible,target:same.length===1 ? same[0].id : ''}
}

async function snapshot(s:Song):Promise<Edition> {
  const old:Edition={title:s.editionTitle || s.title,at:s.editionDate || Date.now(),final:!!s.final,xml:s.xml,warnings:s.warnings}
  // Keep old PDFs in the JSON record so a sync via an older client preserves them.
  if(s.pdf){
    const bytes=new Uint8Array(await s.pdf.arrayBuffer())
    let encoded=''
    for(let i=0;i<bytes.length;i+=24576)
      encoded+=btoa(String.fromCharCode(...bytes.subarray(i,i+24576)))
    old.pdfData=encoded
  }
  return old
}

export async function replaceScore(current:Song,incoming:Song,final=false):Promise<Song>{
  if(!(current.xml||current.pdf) || !(incoming.xml||incoming.pdf)) throw Error('Cal triar una partitura.')
  const previous=await snapshot(current)
  return {...current,xml:incoming.xml,pdf:incoming.pdf,final,editionDate:Date.now(),
    editionTitle:incoming.title, warnings:incoming.warnings,history:[previous,...current.history||[]]}
}

export function asSong(s:Song,e:Edition):Song {
  const pdf=e.pdfData ? new Blob([Uint8Array.from(atob(e.pdfData),c=>c.charCodeAt(0))],{type:'application/pdf'}) : undefined
  return {...s,xml:e.xml,pdf,editionTitle:e.title,editionDate:e.at,final:e.final,warnings:e.warnings}
}

export async function restoreEdition(s:Song,i:number):Promise<Song>{
  const e=s.history?.[i]
  if(!e) throw Error('No s’ha trobat la versió.')
  const restored=asSong(s,e)
  return {...restored,history:[await snapshot(s),...s.history!.filter((_,j)=>i!==j)]}
}

export function validEditions(s:Song) {
  const warnings=(w:unknown)=>w===undefined || (Array.isArray(w)&&w.every(x=>typeof x==='string'))
  return (s.final===undefined || typeof s.final==='boolean') &&
    (s.editionTitle===undefined || typeof s.editionTitle==='string') &&
    (s.editionDate===undefined || Number.isFinite(s.editionDate)) && warnings(s.warnings) &&
    (s.history===undefined || (Array.isArray(s.history) && s.history.every(e=>e &&
      typeof e.title==='string' && typeof e.final==='boolean' && Number.isFinite(e.at) &&
      warnings(e.warnings) && ((typeof e.xml==='string' && e.xml.length>0 && !e.pdfData) ||
      (!e.xml && typeof e.pdfData==='string' && e.pdfData.length>0 && /^[A-Za-z0-9+/]+=*$/.test(e.pdfData))))))
}

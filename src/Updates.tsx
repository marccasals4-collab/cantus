import { useCallback, useEffect, useRef, useState } from 'react'
import { Download, RefreshCw } from 'lucide-react'
import { android, installedVersion, openUpdate } from './device'
import { findUpdate, releaseRepo, versionCode } from './releases'

const cacheKey = 'cantus:android-release'
const intervalMs = 6 * 3600000
type Installed = {name:string; code:number}
function cached(code:number) {
  try {
    const saved = JSON.parse(localStorage.getItem(cacheKey) || 'null')
    if (saved?.code === code && Number.isFinite(saved.time) && saved.time <= Date.now() &&
        (saved.version === '' || versionCode(saved.version) > code)) return saved as {time:number; version:string}
  } catch { /* Optional metadata only. */ }
}

export function useUpdates(paused:boolean) {
  const [current, setCurrent] = useState<Installed>()
  const [available, setAvailable] = useState('')
  const [checking, setChecking] = useState(false)
  const [downloading, setDownloading] = useState(false)
  const [message, setMessage] = useState('')
  const busy = useRef(false)
  const retryAfter=useRef(0)
  useEffect(() => {
    if (!android) return
    installedVersion().then(info => {
      setCurrent(info)
      setAvailable(cached(info.code)?.version || '')
    }).catch(() => setMessage('No s’ha pogut llegir la versió instal·lada.'))
  }, [])

  const check = useCallback(async (manual:boolean) => {
    if (!current || busy.current) return
    if (!manual && (document.hidden || !navigator.onLine || Date.now()<retryAfter.current || Date.now() - (cached(current.code)?.time || 0) < intervalMs)) return
    const abort = new AbortController()
    const timeout = setTimeout(() => abort.abort(), 10000)
    busy.current = true
    setChecking(true)
    setMessage('')
    try {
      const response = await fetch('https://api.github.com/repos/' + releaseRepo + '/releases?per_page=30', {
        signal:abort.signal, credentials:'omit', cache:'no-store', referrerPolicy:'no-referrer', redirect:'error',
      })
      if (!response.ok) throw Error()
      const releases = await response.json()
      const version = findUpdate(releases,current.code)
      if (!version && !findUpdate(releases,0)) {
        setAvailable("")
        if (manual) setMessage("Encara no hi ha cap versió d’Android publicada al canal de Cantus.")
        retryAfter.current=Date.now()+15*60000
        return
      }
      setAvailable(version)
      try { localStorage.setItem(cacheKey,JSON.stringify({code:current.code,time:Date.now(),version})) } catch {}
      if (manual && !version) setMessage('Ja tens la versió més recent disponible.')
    } catch {
      retryAfter.current=Date.now()+15*60000
      if (manual) setMessage('No s’han pogut consultar les versions. Comprova la connexió i torna-ho a provar.')
    } finally {
      clearTimeout(timeout)
      busy.current = false
      setChecking(false)
    }
  }, [current])

  useEffect(() => {
    if (!current || paused) return
    let timer:number
    const schedule = () => {
      clearTimeout(timer)
      timer = window.setTimeout(() => void check(false),6000)
    }
    schedule()
    window.addEventListener('online',schedule)
    document.addEventListener('visibilitychange',schedule)
    const interval = setInterval(schedule,15*60000)
    return () => {
      clearTimeout(timer)
      clearInterval(interval)
      window.removeEventListener('online',schedule)
      document.removeEventListener('visibilitychange',schedule)
    }
  }, [current,paused,check])

  return {current,available,checking,message,check,downloading,download:async () => {
    if (!available || busy.current || downloading) return
    setDownloading(true)
    setMessage('')
    try { await openUpdate(available); setMessage("Confirma la instal·lació a Android. Si l’has cancel·lada, pots tornar-ho a provar.") }
    catch (e) {setMessage(e instanceof Error ? e.message : 'No s’ha pogut instal·lar l’actualització.')}
    finally {setDownloading(false)}
  }}
}

export function Updates({state,blocked}:{state:ReturnType<typeof useUpdates>; blocked:boolean}) {
  const {current,available,checking,message,check,downloading,download} = state
  return <section className="appUpdates" aria-label="Actualitzacions de Cantus">
    <h3>Cantus per a Android {current && <small>v{current.name}</small>}</h3>
    {available && <>
      <p>{blocked ? 'Espera que se sincronitzin els canvis abans d’actualitzar.' :
        'Cantus baixarà i verificarà l’actualització. Si Android et demana permís per instal·lar des de Cantus, autoritza’l i confirma l’actualització.'}</p>
      <button className="btn primary" disabled={blocked || checking || downloading} onClick={download}>
        <Download/> {downloading ? 'Preparant l’actualització…' : 'Actualitza Cantus '+available}
      </button>
    </>}
    <button className="btn pale" disabled={!current || checking || downloading} onClick={()=>check(true)}>
      <RefreshCw/> {checking ? 'Comprovant la versió…' : 'Comprova si hi ha actualitzacions'}
    </button>
    {message && <p role="status">{message}</p>}
  </section>
}

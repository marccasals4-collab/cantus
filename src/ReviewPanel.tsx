import { useState } from 'react'
import { inspectScores } from './repertoireCheck'
import type { Song } from './music'

export function ReviewPanel({songs}:{songs:Song[]}) {
  const [result,setResult] = useState<{source:Song[];check:Awaited<ReturnType<typeof inspectScores>>}>()
  const [running,setRunning] = useState(false)
  const [error,setError] = useState(false)
  const check=result?.source===songs ? result.check : undefined
  async function inspect() {
    setRunning(true)
    setError(false)
    try { setResult({source:songs,check:await inspectScores(songs)}) }
    catch { setError(true) }
    finally { setRunning(false) }
  }
  return <section>
    <button className="btn pale" disabled={running} onClick={inspect}>
      {running?'Comparant les partitures…':'Comprova les versions'}
    </button>
    {error && <p role="alert">No s’han pogut comprovar els fitxers. Torna-ho a provar.</p>}
    {check && <div aria-live="polite">
      <p><strong>{check.count} de {check.total} partitures revisades localitzades</strong></p>
      {!!check.different.length && <details>
        <summary>Altres MusicXML ({check.different.length})</summary>
        <p>Poden ser cançons noves, edicions personals o versions diferents.</p>
        <ul>{check.different.map((s,i)=><li key={i}>{s}</li>)}</ul>
      </details>}
      {!!check.repeated.length && <details>
        <summary>Còpies repetides ({check.repeated.length})</summary>
        <ul>{check.repeated.map((s,i)=><li key={i}>{s}</li>)}</ul>
      </details>}
      {!!check.missing.length && <details>
        <summary>Sense coincidència ({check.missing.length})</summary>
        <p>Números de fila de la columna «ID» de la revisió 1.1.4</p>
        <p>{check.missing.join(', ')}</p>
      </details>}
      <p>Comparació local del MusicXML amb la selecció 1.1.4. No modifica cap fitxer.</p>
    </div>}
  </section>
}

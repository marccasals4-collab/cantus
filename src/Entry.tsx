import { android, nativeShell, credentials } from './device'
import { useEffect, useState } from 'react'
import { Eye, EyeOff, LockKeyhole } from 'lucide-react'
import { Logo } from './ui'
import { connect, type Session } from './repository'

function AndroidEntry({enter}:{enter:(s:Session)=>void}) {
  const [unavailable,fail] = useState(false)
  useEffect(()=>{
    let active=true
    async function signIn() {
      let error=''
      while (active) {
        const {ticket,remember}=await credentials(error)
        if (!active) return
        try {
          const session=await connect(ticket,remember)
          if (active) enter(session)
          return
        } catch (e) {
          error=e instanceof Error ? e.message : 'No s’ha pogut obrir el cançoner.'
        }
      }
    }
    void signIn().catch(()=>{if(active) fail(true)})
    return ()=>{active=false}
  },[enter])
  return unavailable ? <main className="entry"><section role="alert">Torna a obrir Cantus per iniciar la sessió.</section></main> : null
}

export function Entry({ enter }: { enter: (session: Session) => void }) {
  return nativeShell ? <AndroidEntry enter={enter}/> : <BrowserEntry enter={enter}/>
}

function BrowserEntry({ enter }: { enter: (session: Session) => void }) {
  const [pending, wait] = useState(false)
  const [error, fail] = useState('')
  const [visible, show] = useState(false)
  return (
    <main className="entry">
      <section>
        <div className="entryBrand">
          <Logo />
          <h1>Cantus</h1>
        </div>
        <p>Cançoner litúrgic compartit</p>
        <form
          onSubmit={async (e) => {
            e.preventDefault()
            if (pending) return
            const form = e.currentTarget
            wait(true)
            fail('')
            try {
              const data = new FormData(form)
              const session = await connect(String(data.get('password')), data.has('remember'))
              form.reset()
              enter(session)
            } catch (err) {
              fail(err instanceof Error ? err.message : 'No s’ha pogut accedir al repertori.')
              wait(false)
            }
          }}
        >
          <label htmlFor="password">Contrasenya</label>
          <div className="entryInput">
            <LockKeyhole />
            <input
              id="password"
              autoComplete="current-password"
              type={visible ? 'text' : 'password'}
              name="password"
              required
              maxLength={128}
              autoFocus
            />
            <button
              type="button"
              className="icon"
              aria-label={visible ? 'Amaga la contrasenya' : 'Mostra la contrasenya'}
              onClick={() => show(!visible)}
            >
              {visible ? <EyeOff /> : <Eye />}
            </button>
          </div>
          <label className="remember">
            <input type="checkbox" name="remember" defaultChecked={android} disabled={pending} />
            {android ? 'Mantén la sessió oberta' : 'Recorda’m durant 30 dies'}
          </label>
          {android && <p className="offlineHint">Mantén la sessió per obrir el cançoner sense connexió en aquest dispositiu.</p>}
          {error && <p role="alert">{error}</p>}
          <button type="submit" className="btn primary" disabled={pending}>
            {pending ? 'Obrint el repertori…' : 'Entra a Cantus'}
          </button>
        </form>
      </section>
    </main>
  )
}

import { useState } from 'react'
import { Eye, EyeOff, LockKeyhole } from 'lucide-react'
import { Logo } from './ui'
import { connect, type Session } from './repository'

export function Entry({ enter }: { enter: (session: Session) => void }) {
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
              const session = await connect(String(new FormData(form).get('password')))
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
          {error && <p role="alert">{error}</p>}
          <button type="submit" className="btn primary" disabled={pending}>
            {pending ? 'Obrint el repertori…' : 'Entra a Cantus'}
          </button>
        </form>
      </section>
    </main>
  )
}

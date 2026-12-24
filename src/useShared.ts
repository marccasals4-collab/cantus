import { android } from './device'
import { useEffect, useRef, useState } from 'react'
import type { Library } from './music'
import { merge, sameLibrary } from './merge'
import { checkpoint, keepsCopy, saveBase, Failure, type Session } from './repository'

export function useShared(session: Session, paused: boolean, leave: (discardEdits?: boolean) => void, performing = false) {
  const [data, render] = useState(session.data)
  const [problem, warn] = useState('')
  const [saving, savingState] = useState(false)
  const [conflict, conflictState] = useState(false)
  const [refreshing, refreshState] = useState(false)
  const [online, onlineState] = useState(!session.fromCache)
  const sync = useRef({
    data,
    revision: session.revision,
    dirty: session.dirty,
    base: session.base,
    sent: [] as Library[],
    writing: false,
    conflict: false,
    paused,
    performing, revoked:false,
    disposed: false,
    refresh: false,
    clock: 0,
    serial: 0,
    waiting: false,
    // The last edit known to be in the local copy.
    stored: session.dirty && session.fromCache && !session.copyIssue ? 0 : -1,
  }).current
  sync.paused = paused
  sync.performing = performing
  const [lastSync,stamp]=useState(0)
  function markSynced() { stamp(Date.now()) }
  async function keep(revision: string, dirty: boolean) {
    const serial = sync.serial
    if (!await checkpoint(sync.data, revision, dirty)) return
    sync.stored = serial
    if (sync.waiting && sync.dirty) explain()
  }
  // In a browser, tell the person that closing the tab is safe.
  function explain() {
    warn(!android && sync.stored === sync.serial
      ? 'No hi ha connexió. Els canvis queden desats en aquest navegador i s’enviaran quan torni.'
      : 'No hi ha connexió amb el repertori. Torna-ho a provar.')
  }
  function fail(e: unknown) {
    sync.waiting = e instanceof Failure && e.status === 0
    if (e instanceof Failure && e.status === 0) onlineState(false)
    if (e instanceof Failure && e.status === 401) {
      if (sync.performing) sync.revoked=true
      else if (!sync.disposed) leave()
      return
    }
    if (e instanceof Failure && e.status === 409) {
      sync.conflict = true
      conflictState(true)
    }
    if (sync.waiting && sync.dirty) explain()
    else warn(e instanceof Error ? e.message : 'Error de connexió.')
  }
  // Another device was faster, or the reply to an accepted write was lost.
  async function reconcile(): Promise<boolean> {
    if (sync.performing || sync.paused) return true
    const fresh = await session.read()
    // The server already has what this device sent.
    for (const sent of sync.sent)
      if (await sameLibrary(sent, fresh.data)) { sync.base = sent; break }
    if (!sync.base) return false
    for (;;) {
      // Never replace the score being played nor a song being edited.
      if (sync.disposed || sync.performing || sync.paused) return true
      const serial = sync.serial
      const joined = await merge(sync.base, sync.data, fresh.data)
      const pending = !joined.conflicts.length && !(await sameLibrary(joined.data, fresh.data))
      if (sync.serial !== serial) continue
      if (sync.disposed || sync.performing || sync.paused) return true
      if (joined.conflicts.length)
        throw new Failure(409, 'S’ha canviat també en un altre dispositiu: ' +
          joined.conflicts.slice(0, 3).join(', ') + (joined.conflicts.length > 3 ? '…' : '') +
          '. Baixa els teus canvis abans d’actualitzar.')
      const { selected, mass } = sync.data
      const songs = joined.data.songs, masses = joined.data.masses
      sync.base = fresh.data
      sync.sent = []
      sync.revision = fresh.revision
      sync.dirty = pending
      sync.data = {
        ...joined.data,
        selected: songs.some((s) => s.id === selected) ? selected : fresh.data.selected,
        mass: masses.some((m) => m.id === mass) ? mass : fresh.data.mass,
      }
      render(sync.data)
      if (pending) await saveBase(fresh.data, fresh.revision).catch(() => {})
      await keep(sync.revision, sync.dirty)
      return true
    }
  }
  async function flush() {
    if (sync.performing || sync.writing || sync.refresh || sync.conflict || !sync.dirty || sync.disposed) return
    sync.writing = true
    savingState(true)
    let clashes = 0
    try {
      while (sync.dirty && !sync.disposed && !sync.performing) {
        const serial = sync.serial
        const snapshot = sync.data
        let revision: string
        try {
          // Until a reply arrives, this may or may not be the shared copy.
          revision = await session.write(sync.revision, snapshot)
        } catch (e) {
          if (!(e instanceof Failure) || e.status !== 409 || ++clashes > 3) {
            if (e instanceof Failure && (e.status === 0 || e.status >= 500))
              sync.sent = [snapshot, ...sync.sent].slice(0, 20)
            throw e
          }
          const before = sync.revision
          if (!await reconcile()) throw e
          // Postponed until the mass or the open form is finished.
          if (sync.revision === before) return
          if (!sync.dirty) markSynced()
          onlineState(true)
          sync.waiting = false
          warn('')
          continue
        }
        sync.revision = revision
        sync.base = snapshot
        sync.sent = []
        if (sync.serial !== serial) await saveBase(snapshot, revision).catch(() => {})
        // A closed browser session must not leave a new copy behind.
        if (android || !sync.disposed) await keep(revision, sync.serial !== serial)
        sync.dirty = sync.serial !== serial
        if (!sync.dirty) markSynced()
        onlineState(true)
        sync.waiting = false
        warn('')
      }
    } catch (e) {
      fail(e)
    } finally {
      sync.writing = false
      savingState(false)
    }
  }
  function set(next: Library) {
    const changed = sync.data.songs !== next.songs || sync.data.masses !== next.masses
    const first = !sync.dirty
    sync.data = next
    render(next)
    if (!changed) return
    sync.dirty = true
    sync.serial++
    if (first && sync.base) void saveBase(sync.base, sync.revision).catch(() => {})
    void keep(sync.revision, true).catch(fail)
    if (sync.conflict) return
    savingState(true)
    clearTimeout(sync.clock)
    sync.clock = window.setTimeout(flush, 350)
  }
  async function refresh(force = false) {
    if (
      sync.writing ||
      sync.refresh ||
      sync.disposed ||
      (!force && (sync.paused || sync.dirty || document.hidden))
    )
      return
    if (
      sync.dirty &&
      !confirm(
        'Vols descartar els canvis pendents i obrir la darrera versió compartida? Pots baixar una còpia dels canvis abans.',
      )
    )
      return
    // A user-confirmed reload owns the pending revision until it finishes.
    // Avoid sending changes the user has just opted to discard.
    if (force) clearTimeout(sync.clock)
    sync.refresh = true
    const serial = sync.serial
    if (force) refreshState(true)
    try {
      if (!force && (await session.check()) === sync.revision) {
        markSynced()
        onlineState(true)
        return
      }
      if (sync.serial !== serial || sync.disposed || (!force && sync.paused)) return
      const fresh = await session.read()
      if (sync.serial !== serial || sync.disposed || (!force && sync.paused)) return
      await checkpoint(fresh.data, fresh.revision, false)
      if (sync.serial !== serial || sync.disposed || (!force && sync.paused)) return
      const { selected, mass } = sync.data
      sync.revision = fresh.revision
      sync.base = fresh.data
      sync.sent = []
      sync.dirty = sync.conflict = false
      sync.data = {
        ...fresh.data,
        selected: fresh.data.songs.some((x) => x.id === selected) ? selected : fresh.data.selected,
        mass: fresh.data.masses.some((x) => x.id === mass) ? mass : fresh.data.mass,
      }
      markSynced()
      render(sync.data)
      onlineState(true)
      conflictState(false)
      sync.waiting = false
      warn('')
    } catch (e) {
      if (force || (e instanceof Failure && e.status === 401)) fail(e)
      else onlineState(false)
    } finally {
      sync.refresh = false
      refreshState(false)
      if (!sync.disposed && sync.serial !== serial && sync.dirty && !sync.conflict) void flush()
      else if (!sync.writing) savingState(false)
    }
  }
  useEffect(()=>{
    if (paused || performing) return
    if (sync.revoked || Date.now()>=session.expiry) { leave(); return }
    if (!keepsCopy() && !session.fromCache) {
      if (sync.dirty && !sync.conflict) void flush()
      return
    }
    const timer=setTimeout(()=>{if(sync.dirty) void flush(); else void refresh()},350)
    return ()=>clearTimeout(timer)
  },[paused,performing])
  useEffect(() => {
    const tick = () => {
      if (sync.performing || sync.disposed) return
      if (Date.now() >= session.expiry) leave()
      else if (sync.dirty && !sync.paused && !document.hidden) void flush()
      else void refresh()
    }
    const disconnect = () => onlineState(false)
    window.addEventListener('online', tick)
    window.addEventListener('offline', disconnect)
    document.addEventListener('visibilitychange', tick)
    if (!session.fromCache) markSynced()
    const timer = setInterval(tick, android ? 15000 : 45000)
    // A 30-day delay exceeds the browser's signed 32-bit timer limit.
    let expiry: ReturnType<typeof setTimeout>
    const schedule = () => {
      const remaining = session.expiry - Date.now()
      if (remaining <= 0) { if (!sync.performing) leave() }
      else expiry = setTimeout(schedule, Math.min(remaining, 2147483647))
    }
    if (Number.isFinite(session.expiry)) schedule()
    const protect = (e: BeforeUnloadEvent) => {
      if (sync.dirty && (android || sync.stored !== sync.serial)) {
        e.preventDefault()
        e.returnValue = true
      }
    }
    window.addEventListener('beforeunload', protect)
    window.addEventListener('focus', tick)
    return () => {
      sync.disposed = true
      window.removeEventListener('online', tick)
      window.removeEventListener('offline', disconnect)
      document.removeEventListener('visibilitychange', tick)
      clearInterval(timer)
      clearTimeout(expiry)
      clearTimeout(sync.clock)
      window.removeEventListener('beforeunload', protect)
      window.removeEventListener('focus', tick)
    }
  }, [])
  return {
    data,
    set,
    lastSync,
    problem,
    conflict,
    saving,
    refreshing,
    online,
    flush,
    refresh,
    logout: () => {
      if (android && sync.dirty) {
        alert('Hi ha canvis locals pendents. Sincronitza’ls o desa’n una còpia i actualitza el repertori abans de sortir.')
        return
      }
      if (!sync.dirty || confirm('Queden canvis sense desar. Vols sortir i descartar-los?')) {
        clearTimeout(sync.clock)
        leave(sync.dirty)
      }
    },
  }
}

import { android } from './device'
import { useEffect, useRef, useState } from 'react'
import type { Library } from './music'
import { checkpoint, Failure, type Session } from './repository'

export function useShared(session: Session, paused: boolean, leave: () => void) {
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
    writing: false,
    conflict: false,
    paused,
    disposed: false,
    refresh: false,
    clock: 0,
    serial: 0,
  }).current
  sync.paused = paused
  function fail(e: unknown) {
    if (e instanceof Failure && e.status === 0) onlineState(false)
    if (e instanceof Failure && e.status === 401) return leave()
    if (e instanceof Failure && e.status === 409) {
      sync.conflict = true
      conflictState(true)
    }
    warn(e instanceof Error ? e.message : 'Error de connexió.')
  }
  async function flush() {
    if (sync.writing || sync.refresh || sync.conflict || !sync.dirty || sync.disposed) return
    sync.writing = true
    savingState(true)
    try {
      while (sync.dirty && !sync.disposed) {
        const serial = sync.serial
        const snapshot = sync.data
        const revision = await session.write(sync.revision, snapshot)
        sync.revision = revision
        await checkpoint(sync.data, revision, sync.serial !== serial)
        sync.dirty = sync.serial !== serial
        onlineState(true)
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
    sync.data = next
    render(next)
    if (!changed) return
    sync.dirty = true
    sync.serial++
    if (android) {
      void checkpoint(next, sync.revision, true).catch(fail)
    }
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
        onlineState(true)
        return
      }
      if (sync.serial !== serial || sync.disposed || (!force && sync.paused)) return
      const fresh = await session.read()
      if (sync.serial !== serial || sync.disposed || (!force && sync.paused)) return
      await checkpoint(fresh.data, fresh.revision, false)
      if (sync.serial !== serial || sync.disposed) return
      const { selected, mass } = sync.data
      sync.revision = fresh.revision
      sync.dirty = sync.conflict = false
      sync.data = {
        ...fresh.data,
        selected: fresh.data.songs.some((x) => x.id === selected) ? selected : fresh.data.selected,
        mass: fresh.data.masses.some((x) => x.id === mass) ? mass : fresh.data.mass,
      }
      render(sync.data)
      onlineState(true)
      conflictState(false)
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
  useEffect(() => {
    const tick = () => {
      if (Date.now() >= session.expiry) leave()
      else if (android && sync.dirty && !sync.paused && !document.hidden) void flush()
      else void refresh()
    }
    const disconnect = () => onlineState(false)
    if (android) {
      window.addEventListener('online', tick)
      window.addEventListener('offline', disconnect)
      document.addEventListener('visibilitychange', tick)
      if (session.fromCache) tick()
    }
    const timer = setInterval(tick, 45000)
    // A 30-day delay exceeds the browser's signed 32-bit timer limit.
    let expiry: ReturnType<typeof setTimeout>
    const schedule = () => {
      const remaining = session.expiry - Date.now()
      if (remaining <= 0) leave()
      else expiry = setTimeout(schedule, Math.min(remaining, 2147483647))
    }
    schedule()
    const protect = (e: BeforeUnloadEvent) => {
      if (sync.dirty) {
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
      if (!sync.dirty || confirm('Queden canvis sense desar. Vols sortir i descartar-los?')) leave()
    },
  }
}

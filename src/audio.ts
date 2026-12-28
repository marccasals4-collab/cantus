import { phrasing,timeline } from './phrasing'
import { useEffect, useRef, useState } from 'react'
import { createOrgan, type OrganVoice } from './organ'
import type { Tone } from './music'
let ctx: AudioContext
export const clock = (secs: number) =>
  Math.floor(secs / 60) + ':' + String(Math.floor(secs % 60)).padStart(2, '0')
export type Sound = OrganVoice | 'Piano'
export type Hands = 'Dues mans' | 'Mà dreta' | 'Mà esquerra'
let organ: ReturnType<typeof createOrgan>
let pianoWave: PeriodicWave
function pianoNote(bus: GainNode, midi: number, start: number, len: number, hand: number) {
  const osc = ctx.createOscillator(), envelope = ctx.createGain(), g = envelope.gain
  const parts = [0, 1, 0.42, 0.18, 0.11, 0.08, 0.04]
  pianoWave ??= ctx.createPeriodicWave(new Float32Array(parts.length), Float32Array.from(parts))
  osc.setPeriodicWave(pianoWave)
  osc.frequency.value = 440 * 2 ** ((midi - 69) / 12)
  const level = hand === 1 ? 0.26 : 0.125
  const stop = start + Math.max(0.025, len)
  g.setValueAtTime(0, start)
  g.linearRampToValueAtTime(level, start + Math.min(len / 3, 0.005))
  g.exponentialRampToValueAtTime(Math.max(0.001, level * Math.exp(-len * 1.8)), stop)
  g.exponentialRampToValueAtTime(0.0001, stop + 0.1)
  osc.connect(envelope).connect(bus)
  osc.start(start)
  osc.stop(stop + 0.11)
}
export function usePlayer(
  tones: Tone[],
  end: number,
  bpm: number,
  shift: number,
  hands: Hands,
  voice: Sound,
  volume: number,
  loop?: [number, number],
) {
  const [pos, setPos] = useState(0),
    [playing, setPlaying] = useState(false)
  // Registre d’orgue amb les mostres a punt.
  const [ready, setReady] = useState<Sound>()
  const at = useRef(0),
    bus = useRef<GainNode | null>(null)
  function seek(t: number) {
    at.current = Math.max(0, Math.min(end, t))
    setPos(at.current)
    restart((s) => s + 1)
  }
  const [version, restart] = useState(0)
  function toggle() {
    if (!playing) {
      ctx ||= new AudioContext({latencyHint:.12})
      void ctx.resume()
      if (at.current >= end) seek(0)
    }
    setPlaying((x) => !x)
  }
  function stop() {
    setPlaying(false)
    seek(0)
  }
  useEffect(() => {
    if (!playing || !tones.length) return
    if (voice !== 'Piano' && !(organ ??= createOrgan(ctx)).ready(voice)) {
      let cancelled = false
      organ.load(voice).then(() => {
        if (!cancelled) setReady(voice)
      }).catch(() => {
        if (cancelled) return
        setPlaying(false)
        alert('No s’ha pogut preparar l’orgue. Torna a obrir Cantus.')
      })
      return () => { cancelled = true }
    }
    const from = loop?.[0] || 0,
      to = loop?.[1] || end
    const start = at.current < from || at.current >= to ? from : at.current
    const speed = bpm / 60
    const out = (bus.current = ctx.createGain())
    out.gain.value = volume
    const stream = voice === 'Piano' ? undefined : organ.stream(out,voice,() => {
      setPlaying(false)
      alert('No s’ha pogut preparar l’orgue. Torna a obrir Cantus.')
    })
    if (!stream) out.connect(ctx.destination)
    let finished = false
    const audible=tones.filter(n=>hands==='Dues mans'||n.hand===(hands==='Mà dreta'?1:2))
    const events=voice==='Piano'?audible:phrasing(audible,speed)
    const begin=stream?0:ctx.currentTime+.06
    const schedule=timeline(events,start,from,to,speed,!!loop,begin,
      (note,time,duration)=>stream
        ? stream.play(note.midi+shift,time,duration,note.hand)
        : pianoNote(out,note.midi+shift,time,duration,note.hand))
    function tick() {
      const now=stream?stream.now():ctx.currentTime
      stream?.pump(until=>schedule(now,until))
      const beat=schedule(now,stream?0:undefined)
      if(beat===null){
        finished=true
        setPlaying(false)
        at.current=end
        setPos(end)
        return
      }
      at.current=beat
      setPos(beat)
    }
    tick()
    const timer = setInterval(tick, 40)
    return () => {
      clearInterval(timer)
      stream?.close()
      // Al final de la peça, la ressonància ja preparada s’apaga sola.
      if (!stream || !finished) {
        out.gain.cancelScheduledValues(ctx.currentTime)
        out.gain.setTargetAtTime(0, ctx.currentTime, finished ? .085 : stream ? .03 : .006)
      }
      setTimeout(() => out.disconnect(), finished ? (stream ? 4500 : 420) : stream ? 300 : 60)
      bus.current = null
    }
  }, [playing, ready, tones, end, bpm, shift, hands, voice, version, loop?.[0], loop?.[1]])
  useEffect(() => {
    if (bus.current) bus.current.gain.setTargetAtTime(volume, ctx.currentTime, 0.015)
  }, [volume])
  return { pos, playing, toggle, stop, seek, loading: playing && voice !== 'Piano' && !organ?.ready(voice) }
}

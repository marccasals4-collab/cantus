import { useEffect, useRef, useState } from 'react'
import type { Tone } from './music'
let ctx: AudioContext
export const clock = (secs: number) =>
  Math.floor(secs / 60) + ':' + String(Math.floor(secs % 60)).padStart(2, '0')
export type Sound = 'Orgue suau' | 'Orgue ple' | 'Piano'
export type Hands = 'Dues mans' | 'Mà dreta' | 'Mà esquerra'
const waves = new Map<Sound, PeriodicWave>()
function soundNote(bus: GainNode, midi: number, start: number, len: number, voice: Sound, hand: number) {
  const osc = ctx.createOscillator(),
    envelope = ctx.createGain(),
    g = envelope.gain
  if (!waves.has(voice)) {
    const parts =
      voice === 'Orgue suau'
        ? [0, 1, 0.26, 0.13, 0.06, 0.02, 0.01]
        : voice === 'Orgue ple'
          ? [0, 0.9, 0.55, 0.37, 0.31, 0.16, 0.09, 0.04, 0.05]
          : [0, 1, 0.42, 0.18, 0.11, 0.08, 0.04]
    waves.set(voice, ctx.createPeriodicWave(new Float32Array(parts.length), Float32Array.from(parts)))
  }
  osc.setPeriodicWave(waves.get(voice)!)
  osc.frequency.value = 440 * 2 ** ((midi - 69) / 12)
  const piano = voice === 'Piano',
    level = hand === 1 ? 0.26 : 0.125
  const stop = start + Math.max(0.025, len)
  g.setValueAtTime(0, start)
  g.linearRampToValueAtTime(level, start + Math.min(len / 3, piano ? 0.005 : 0.028))
  if (piano) g.exponentialRampToValueAtTime(Math.max(0.001, level * Math.exp(-len * 1.8)), stop)
  else g.setValueAtTime(level * 0.94, stop)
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
      ctx ||= new AudioContext()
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
    const from = loop?.[0] || 0,
      to = loop?.[1] || end
    const start = at.current < from || at.current >= to ? from : at.current
    const speed = bpm / 60
    const out = (bus.current = ctx.createGain())
    out.gain.value = volume
    out.connect(ctx.destination)
    let origin = ctx.currentTime + 0.035 - start / speed,
      index = 0,
      lower = start
    function tick() {
      const now = ctx.currentTime
      let beat = (now - origin) * speed
      if (beat >= to) {
        if (!loop) {
          setPlaying(false)
          at.current = end
          setPos(end)
          return
        }
        origin += (Math.floor((beat - from) / (to - from)) * (to - from)) / speed
        lower = from
        index = 0
        beat = (now - origin) * speed
      }
      at.current = Math.max(beat, lower)
      setPos(at.current)
      while (index < tones.length && tones[index].at < Math.min(to, beat + 0.15 * speed)) {
        const n = tones[index++]
        if ((hands === 'Mà dreta' && n.hand !== 1) || (hands === 'Mà esquerra' && n.hand !== 2)) continue
        const begin = Math.max(now, origin + Math.max(n.at, lower) / speed)
        const length = origin + Math.min(n.at + n.len, to) / speed - begin
        if (length > 0.005) soundNote(out, n.midi + shift, begin, length, voice, n.hand)
      }
    }
    tick()
    const timer = setInterval(tick, 25)
    return () => {
      clearInterval(timer)
      out.gain.cancelScheduledValues(ctx.currentTime)
      out.gain.setTargetAtTime(0, ctx.currentTime, 0.006)
      setTimeout(() => out.disconnect(), 60)
    }
  }, [playing, tones, end, bpm, shift, hands, voice, version, loop?.[0], loop?.[1]])
  useEffect(() => {
    if (bus.current) bus.current.gain.setTargetAtTime(volume, ctx.currentTime, 0.015)
  }, [volume])
  return { pos, playing, toggle, stop, seek }
}

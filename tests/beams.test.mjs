import test from 'node:test'
import assert from 'node:assert/strict'
import { beamGroups } from '../src/beams.ts'

function groups(levels, beats = 4, unit = 4, offset = 0) {
  let start = offset
  const notes = levels.map((level) => {
    const length = level === 2 ? 0.25 : 0.5
    const event = { start, length, level, tuplet: '', opens: false, closes: false }
    start += length
    return event
  })
  return beamGroups(notes, { beats, unit })
}
test('MD 351 · dues agrupacions de quatre i un silenci que talla la barra', () => {
  assert.deepEqual(groups([1, 1, 1, 1, 1, 1, 1, 1]), [
    [0, 1, 2, 3],
    [4, 5, 6, 7],
  ])
  assert.deepEqual(groups([1, 1, 1, 0, 1, 1, 0, 1]), [
    [0, 1, 2],
    [4, 5],
  ])
  assert.deepEqual(groups([1, 1, 1, 1], 4, 4, 1), [
    [0, 1],
    [2, 3],
  ])
  assert.deepEqual(groups([1], 4, 4, 3.5), [])
})
test('Agrupacions segons el compàs', () => {
  assert.deepEqual(groups([1, 1, 1, 1, 1, 1], 6, 8), [
    [0, 1, 2],
    [3, 4, 5],
  ])
  assert.deepEqual(groups([1, 1, 1], 3, 8), [[0, 1, 2]])
  assert.deepEqual(groups([1, 1, 1, 1, 1, 1], 3, 4), [
    [0, 1],
    [2, 3],
    [4, 5],
  ])
  assert.deepEqual(groups([1, 1, 1, 1], 2, 4), [[0, 1, 2, 3]])
  assert.deepEqual(groups([2, 2, 1, 2, 2, 2, 2]), [
    [0, 1, 2],
    [3, 4, 5, 6],
  ])
})
test('Els tresets consecutius es mantenen independents', () => {
  const notes = Array.from({ length: 6 }, (_, i) => ({
    start: i / 3,
    length: 1 / 3,
    level: 1,
    tuplet: '3',
    opens: i % 3 === 0,
    closes: i % 3 === 2,
  }))
  assert.deepEqual(beamGroups(notes, { beats: 4, unit: 4 }), [
    [0, 1, 2],
    [3, 4, 5],
  ])
})

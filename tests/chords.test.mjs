import test from 'node:test'
import assert from 'node:assert/strict'
import { chordNote } from '../src/chords.ts'
import { nextMass } from '../src/upcoming.ts'
const n = (at, staff = 1, main = true) => ({ at, staff, main })

test('L’acord va a la nota del seu temps, encara que comenci en una altra veu', () => {
  const bar = [n(0), n(2), n(4), n(6), n(8), n(0, 1, false), n(6, 1, false), n(0, 2), n(3, 2)]
  assert.equal(chordNote(bar, 6, 1), 3)
  assert.equal(chordNote(bar, 3, 1), 8)
  assert.equal(chordNote(bar, 7, 1), 3)
  assert.equal(chordNote([], 3, 1), -1)
})
test('Pròxima missa: avui compta, les passades i les buides no', () => {
  const m = (id, date, k = 1) => ({ id, date, name: id, slots: Array(k).fill({}) })
  const list = [m('c', '2027-01-06'), m('a', '2026-12-20'), m('b', '2026-12-25'), m('d', '2026-12-24', 0)]
  assert.equal(nextMass(list, '2026-12-24').id, 'b')
  assert.equal(nextMass(list, '2026-12-25').id, 'b')
  assert.equal(nextMass(list, '2027-02-01'), undefined)
})

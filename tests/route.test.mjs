import test from 'node:test'
import assert from 'node:assert/strict'
import { barOrder, unfold } from '../src/route.ts'
// Compassos numerats des d’1, com a la partitura.
const order = (count, marks, verses = 1) =>
  barOrder({ verses, marks: Array.from({ length: count }, (_, i) => marks[i + 1] || {}) }).map((n) => n + 1).join(' ')

test('Una partitura sense signes es toca un cop', () => {
  assert.equal(order(3, {}), '1 2 3')
  assert.equal(order(3, { 2: { words: ['2. Segona estrofa'] } }, 2), '1 2 3')
})
test('Repeticions, vegades i voltes', () => {
  assert.equal(order(4, { 2: { back: 0 }, 3: { forward: true }, 4: { back: 3 } }), '1 2 1 2 3 4 3 4 3 4')
  assert.equal(order(4, { 3: { volta: [1], back: 0 }, 4: { volta: [2] } }), '1 2 3 1 2 4')
  assert.equal(
    order(4, { 2: { forward: true }, 3: { volta: [1, 2, 3], back: 4 }, 4: { volta: [4] } }),
    '1 2 3 2 3 2 3 2 4',
  )
  assert.equal(order(5, { 2: { volta: [1], back: 0 }, 3: { volta: [2] }, 5: { back: 0 } }), '1 2 1 3 4 5 4 5')
})
test('D.C. i D.S. amb Fi, coda i estrofes', () => {
  assert.equal(order(4, { 2: { fine: true }, 4: { words: ['D.C. al Fine'] } }), '1 2 3 4 1 2')
  assert.equal(order(3, { 3: { dc: true } }, 3), '1 2 3 1 2 3 1 2 3')
  assert.equal(order(5, { 2: { segno: true }, 3: { fine: true }, 5: { ds: true } }), '1 2 3 4 5 2 3')
  assert.equal(
    order(4, { 1: { segno: true }, 2: { double: true }, 4: { words: ['D.S. — torneu a la tornada'] } }, 2),
    '1 2 3 4 1 2 3 4 1 2',
  )
  assert.equal(
    order(4, { 1: { segno: true }, 3: { words: ['Torneu al signe; després, CODA'] }, 4: { coda: true } }, 3),
    '1 2 3 1 2 3 1 2 3 4',
  )
  assert.equal(
    order(5, { 2: { toCoda: true }, 4: { dc: true }, 5: { coda: true } }),
    '1 2 3 4 1 2 5',
  )
})
test('Tornada entre estrofes escrites i voltes en tornar', () => {
  assert.equal(
    order(4, { 1: { segno: true }, 2: { words: ['Estrofa 1'], ds: true }, 3: { words: ['Estrofa 2'] }, 4: { ds: true } }),
    '1 2 1 3 4 1',
  )
  assert.equal(
    order(5, { 1: { segno: true }, 2: { volta: [1], back: 0 }, 3: { volta: [2], double: true }, 5: { ds: true } }),
    '1 2 1 3 4 5 1 3',
  )
  assert.equal(order(3, { 3: { words: ['Tornada: tornar als compassos 1–2'] } }, 1), '1 2 3 1 2')
})
test('El temps tocat i l’escrit es corresponen i un salt talla la nota lligada', () => {
  const n = (at, len, midi) => ({ at, len, midi, hand: 1 })
  const r = unfold({ bars: [0, 4, 8], end: 12, tones: [n(0, 4, 60), n(4, 8, 62), n(8, 4, 64)] }, [0, 1, 0, 1, 2])
  assert.equal(r.end, 20)
  assert.deepEqual(r.tones.map((t) => [t.at, t.len, t.midi]), [[0, 4, 60], [4, 4, 62], [8, 4, 60], [12, 8, 62], [16, 4, 64]])
  assert.equal(r.written(13), 5)
  assert.equal(r.played(5, 0), 5)
  assert.equal(r.played(5, 11), 13)
  assert.equal(r.written(20), 12)
})

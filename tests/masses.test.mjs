import test from 'node:test'
import assert from 'node:assert/strict'
import { copyMass, massFrom, placeSong, rowsOf, templateFrom, usualTemplate, validGaps, withRows, withoutSong, blankRow } from '../src/masses.ts'
import { nextMass } from '../src/upcoming.ts'
import { merge } from '../src/merge.ts'

const song = (id, moment, also) => ({ id, title: id, moment, also })
const slot = (id, moment, songId = '', note = '') => ({ id, moment, songId, note })
const view = (m) => rowsOf(m).map((r) => r.moment + ':' + r.songId)

test('Empty moments keep their place between the songs', () => {
  const rows = [slot('a', 'Entrada'), slot('b', 'Sant', 's1'), slot('c', 'Ofertori'), slot('d', 'Comunió'), slot('e', 'Final', 's2'), slot('f', 'Altres')]
  const mass = withRows({ id: 'm', name: 'M', date: '2027-01-01', slots: [] }, rows)
  assert.deepEqual(mass.slots.map((s) => s.songId), ['s1', 's2'])
  assert.deepEqual(rowsOf(mass), rows)
  assert.deepEqual(rowsOf(JSON.parse(JSON.stringify(mass))), rows)
  assert.ok(!('gaps' in withRows(mass, rows.filter((r) => r.songId))))
  // An older version may remove songs without knowing about the gaps.
  assert.equal(rowsOf({ ...mass, slots: [] }).length, 4)
})

test('A mass from a template has its own identifiers and is not a template', () => {
  const model = usualTemplate()
  assert.equal(model.slots.length, 0)
  const mass = massFrom(model, 'Diumenge', '2099-01-01')
  assert.equal(mass.template, undefined)
  assert.deepEqual(view(mass), view(model))
  assert.ok(!rowsOf(mass).some((r) => rowsOf(model).some((x) => x.id === r.id)))
  assert.notEqual(mass.id, model.id)
  assert.equal(copyMass(model, {}).template, true)
  assert.deepEqual(massFrom(undefined, 'X', '2099-01-01').slots, [])
})

test('A template keeps only the chosen songs and is never the next mass', () => {
  const mass = withRows({ id: 'm', name: 'M', date: '2099-01-01', slots: [] },
    [slot('a', 'Entrada', 's1', 'Estrofes 1 i 3'), slot('b', 'Sant', 's2', 'Dues vegades')])
  const model = templateFrom(mass, 'Model', new Set(['b']))
  assert.deepEqual(view(model), ['Entrada:', 'Sant:s2'])
  assert.deepEqual(rowsOf(model).map((r) => r.note), ['', 'Dues vegades'])
  assert.equal(nextMass([model], '2026-12-24'), undefined)
})

test('A song fills its moment before being added at the end', () => {
  let mass = massFrom(usualTemplate(), 'M', '2099-01-01')
  mass = placeSong(mass, song('c', 'Comunió'))
  mass = placeSong(mass, song('o', 'Altres', ['Ofertori']))
  mass = placeSong(mass, song('c2', 'Comunió'))
  assert.equal(rowsOf(mass).find((r) => r.moment === 'Comunió').songId, 'c')
  assert.equal(rowsOf(mass).find((r) => r.moment === 'Ofertori').songId, 'o')
  assert.equal(rowsOf(mass).at(-1).songId, 'c2')
})

test('A deleted song leaves its moment in the templates only', () => {
  const mass = { id: 'm', name: 'M', date: '2099-01-01', slots: [slot('a', 'Sant', 's'), slot('b', 'Final', 'x')] }
  assert.deepEqual(view(withoutSong(mass, 's')), ['Final:x'])
  assert.deepEqual(view(withoutSong({ ...mass, template: true }, 's')), ['Sant:', 'Final:x'])
  assert.equal(withoutSong(mass, 'none'), mass)
})

test('Gaps are checked and edits of different masses are joined', async () => {
  assert.ok(validGaps(undefined) && validGaps([{ id: 'a', moment: 'Sant', note: '', at: 0 }]))
  for (const bad of [null, {}, [null], [{ id: 'a', moment: 'Sant', note: '', at: -1 }], [{ id: 1, moment: 'Sant', note: '', at: 0 }]])
    assert.ok(!validGaps(bad))
  const mass = massFrom(usualTemplate(), 'M', '2099-01-01'), model = usualTemplate()
  const base = { songs: [song('s', 'Sant')], masses: [mass, model], selected: '', mass: '' }
  const mine = { ...base, masses: [withRows(mass, [...rowsOf(mass), blankRow('Credo')]), model] }
  const theirs = { ...base, masses: [mass, { ...model, name: 'Festes' }] }
  const joined = await merge(base, mine, theirs)
  assert.deepEqual(joined.conflicts, [])
  assert.equal(rowsOf(joined.data.masses[0]).at(-1).moment, 'Credo')
  assert.equal(joined.data.masses[1].name, 'Festes')
})

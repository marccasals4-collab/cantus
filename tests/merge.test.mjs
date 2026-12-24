import test from 'node:test'
import assert from 'node:assert/strict'
import { merge, sameLibrary } from '../src/merge.ts'
const song = (id, extra = {}) => ({ id, title: id, notes: '', ...extra })
const mass = (id, ...songs) => ({ id, name: id, date: '', slots: songs.map((songId) => ({ id: songId, songId, moment: '', note: '' })) })
const lib = (songs, masses = []) => ({ songs, masses, selected: '', mass: '' })
const ids = (l) => l.map((x) => x.id).join('')

test('Edicions, altes i baixes de cants diferents', async () => {
  const base = lib([song('a'), song('b'), song('c')], [mass('m', 'a')])
  const { data, conflicts } = await merge(base,
    lib([song('n'), song('a', { notes: 'meva' }), song('b'), song('c')], [mass('m', 'a')]),
    lib([song('x'), song('a'), song('b', { notes: 'seva' })], [mass('m', 'a', 'b')]))
  assert.deepEqual(conflicts, [])
  assert.equal(ids(data.songs), 'nxab')
  assert.equal(data.songs[2].notes, 'meva')
  assert.equal(data.songs[3].notes, 'seva')
  assert.equal(data.masses[0].slots.length, 2)
})
test('El mateix cant canviat o eliminat als dos llocs és un conflicte', async () => {
  const base = lib([song('a'), song('b')])
  const mine = lib([song('a', { notes: '1' }), song('b')])
  assert.deepEqual((await merge(base, mine, lib([song('a', { notes: '2' }), song('b')]))).conflicts, ['a'])
  assert.deepEqual((await merge(base, mine, lib([song('b')]))).conflicts, ['a'])
  assert.deepEqual((await merge(base, mine, lib([song('a', { notes: '1' }), song('b')]))).conflicts, [])
})
test('Una missa no pot quedar amb un cant eliminat en un altre dispositiu', async () => {
  const base = lib([song('a'), song('b')], [mass('m', 'a')])
  const { conflicts } = await merge(base, lib([song('a'), song('b')], [mass('m', 'a', 'b')]), lib([song('a')], [mass('m', 'a')]))
  assert.deepEqual(conflicts, ['m'])
})
test('Compara el contingut dels adjunts i ignora els camps buits', async () => {
  const pdf = (s) => new Blob([s])
  assert.ok(await sameLibrary(lib([song('a', { pdf: pdf('1'), audio: '' })]), lib([{ notes: '', title: 'a', id: 'a', pdf: pdf('1') }])))
  assert.ok(!(await sameLibrary(lib([song('a', { pdf: pdf('1') })]), lib([song('a', { pdf: pdf('2') })]))))
})

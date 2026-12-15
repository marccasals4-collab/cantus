import test from 'node:test'
import assert from 'node:assert/strict'
import { zipSync, strToU8 } from 'fflate'
import { readCollection, validLabels } from '../src/catalog.ts'

const path = 'grup/prova.musicxml'
const xml = '<score-partwise/>'
function read(scores) {
  const zip = zipSync({
    [path]: strToU8(xml),
    'repertori.json': strToU8(JSON.stringify({ version: 1, scores })),
  })
  return readCollection(new File([zip], 'prova.zip'), new Set([xml]), () => {})
}

test('El repertori omet el contingut idèntic i comprova l’índex abans d’importar', async () => {
  assert.deepEqual(await read([{ path }]), { list: [], skipped: 1 })
  await assert.rejects(read([]), /incomplet/)
  await assert.rejects(read([{ path: 'repertori.json' }]), /no vàlida/)
  await assert.rejects(read([{ path, sha256: 'abc' }]), /ha canviat/)
})

test('Els filtres addicionals han de ser llistes de moments o temps reconeguts', () => {
  assert.equal(validLabels({ also: ['Entrada'], times: ['Pasqua'] }), true)
  assert.equal(validLabels({ times: ['Entrada'] }), false)
  assert.equal(validLabels({ also: 'Entrada' }), false)
  assert.equal(validLabels({ collection: {} }), false)
})

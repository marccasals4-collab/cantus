import assert from 'node:assert/strict'
import test from 'node:test'
import { inspectScores } from '../src/repertoireCheck.ts'
import ids from '../src/reviewed.json' with { type: 'json' }
test('El catàleg té 124 partitures diferents , les seves edicions corregides i les dues dels goigs', () => {
  assert.equal(ids.length,124)
  assert.equal(ids.flat().length,180)
  assert.equal(new Set(ids.flat()).size,180)
})
test('Les partitures personals es conserven i els PDF queden fora de la comparació', async () => {
  const songs = [{title:'Cant nou',ref:'',xml:'<score-partwise/>'},{title:'PDF',ref:''}]
  const original = structuredClone(songs)
  const check = await inspectScores(songs)
  assert.equal(check.missing.length,124)
  assert.deepEqual(check.different,['Cant nou'])
  assert.deepEqual(songs,original)
})

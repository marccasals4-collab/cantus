import test from 'node:test'
import assert from 'node:assert/strict'
import { paginate } from '../src/pagination.ts'

test('Manté els sistemes sencers i té en compte la capçalera del primer full', () => {
  assert.deepEqual(paginate([220, 220, 220], 700, 760, 20), [3])
  assert.deepEqual(paginate([325, 330, 325], 650, 735, 18), [1, 3])
  assert.deepEqual(paginate([310, 310, 310, 310], 670, 725, 17), [2, 4])
})
test('Evita deixar un únic sistema a l’última pàgina quan hi cap un repartiment equilibrat', () => {
  assert.deepEqual(paginate([160, 160, 160, 160, 160], 700, 720, 15), [3, 5])
  assert.deepEqual(paginate([], 700, 720, 15), [])
})

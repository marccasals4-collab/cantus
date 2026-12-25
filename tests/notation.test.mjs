import test from 'node:test'
import assert from 'node:assert/strict'
import { reflow } from '../src/notation.ts'

test('Les línies tallades a mà s’ajunten, els versos no', () => {
  assert.equal(reflow('2. Canteu tots junts\namb gran alegria.\nQue la llum ens guiï.'),
    '2. Canteu tots junts amb gran alegria.\nQue la llum ens guiï.')
  assert.equal(reflow('2. Alceu la veu, /\nVeniu a la\nCasa gran.'), '2. Alceu la veu, / Veniu a la Casa gran.')
  assert.equal(reflow('2. Primer vers,\nsegon vers.\n\n3. Un altre vers'), '2. Primer vers,\nsegon vers.\n\n3. Un altre vers')
})

import test from 'node:test'
import assert from 'node:assert/strict'
import { pedal, targetPage, tapZone } from '../src/turns.ts'

test('Toc lateral i centre reservat als controls', () => {
  assert.deepEqual([.08,.29,.4,.5,.56,.6,.61,.75,.99].map(tapZone),[-1,-1,0,0,0,0,1,1,1])
})
test('Girs en vertical i en horitzontal, inclòs un últim full sol', () => {
  assert.equal(targetPage(0,1,false,1),null)
  assert.equal(targetPage(0,3,false,-1),null)
  assert.equal(targetPage(1,3,false,1),2)
  assert.equal(targetPage(1,3,true,1),2)
  assert.equal(targetPage(2,3,true,1),null)
  assert.equal(targetPage(3,4,true,-1),0)
})
test('Pedals HID i tecles de pas de pàgina', () => {
  for (const k of ['PageUp','ArrowLeft','ArrowUp']) assert.equal(pedal(k),-1)
  for (const k of ['PageDown','ArrowRight','ArrowDown',' ']) assert.equal(pedal(k),1)
  assert.equal(pedal('Enter'),0)
})

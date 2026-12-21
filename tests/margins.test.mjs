import {test} from 'node:test'
import assert from 'node:assert/strict'
import {bounds,whole} from '../src/margins.ts'

test('El retall conserva els marges amb notes o lletres, i els fulls en blanc',()=>{
  const width=400,height=620
  const pixels=new Uint8ClampedArray(width*height*4).fill(255)
  assert.deepEqual(bounds(pixels,width,height),whole)
  for(const [x,y] of [[72,80],[360,532]])pixels[(x+y*width)*4]=0
  const crop=bounds(pixels,width,height)
  assert.ok(crop.x>0&&crop.y>0&&crop.w<1&&crop.h<1)
  assert.ok(crop.x*width<72&&(crop.x+crop.w)*width>360)
  assert.ok(crop.y*height<80&&(crop.y+crop.h)*height>532)
  pixels[0]=0
  pixels[pixels.length-2]=100
  assert.deepEqual(bounds(pixels,width,height),whole)
})

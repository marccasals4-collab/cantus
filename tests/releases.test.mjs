import test from 'node:test'
import assert from 'node:assert/strict'
import {findUpdate, versionCode, releaseRepo} from '../src/releases.ts'

function published(v) {
  const name = 'Cantus-'+v+'.apk'
  const tag_name = 'android-v'+v
  const browser_download_url = 'https://github.com/'+releaseRepo+'/releases/download/'+tag_name+'/'+name
  return {tag_name, draft:false, prerelease:false, assets:[{state:'uploaded', name, browser_download_url}]}
}
test('Els codis de versió coincideixen amb Android i es comparen com a nombres', () => {
  for (const [v, code] of [['1.0.0',10000],['1.0.10',10010],['1.1.0',10100],['2.0.0',20000]]) assert.equal(versionCode(v),code)
  for (const v of ['2.0', '1.00.1', '0.1.1', '1.0.101','1.2.3-beta','../2.0.0',null,[]]) assert.equal(versionCode(v),0)
  assert.equal(findUpdate(['1.0.9','1.0.11','1.0.2'].map(published),10000),'1.0.11')
  assert.equal(findUpdate([published('1.0.1'),published('1.0.2')],10002),'')
})
test('Només s’ofereixen APK estables del repositori de Cantus', () => {
  const r = published('1.1.0')
  const [a] = r.assets
  const invalid = [{draft:true},{prerelease:true},{assets:[]},{tag_name:'v1.1.0'},
    {assets:[{...a,state:'new'}]},{assets:[{...a,browser_download_url:'https://example.org/'+a.name}]},
    {assets:[{...a,name:'Cantus-debug.apk'}]}]
  assert.equal(findUpdate([...invalid.map(i=>({...r,...i})),null,{},published('2.1.0/../')],10000),'')
  assert.equal(findUpdate([],10000),'')
  assert.throws(()=>findUpdate({message:'Not Found'},10000))
})

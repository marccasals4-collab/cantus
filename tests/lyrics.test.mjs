import test from 'node:test'
import assert from 'node:assert/strict'
import { compose, vocabulary } from '../src/lyrics.ts'

// Own sample texts. "|" separates bars, "-" joins syllables and {…} is a direction.
const line = (text, verse = 1, from = 0) => {
  const tokens = []
  text.split('|').forEach((bar, i) => bar.trim().split(/\s+(?![^{]*})/).filter(Boolean).forEach((w) => {
    if (w[0] === '{') tokens.push({ bar: from + i, verse, text: '', mark: w.slice(1, -1) })
    else w.split(/-(?=.)/).forEach((text, j, all) => tokens.push({
      bar: from + i, verse, text: text.replace('^', ''), open: j < all.length - 1 || w.endsWith('-'), later: w.includes('^'),
    }))
  }))
  return tokens
}
const text = (tokens, blocks = []) => compose({ tokens, blocks }).text

test('Syllables become words and punctuation ends the lines', () => {
  assert.equal(text(line('Can-|teu amb gran a-le-|gri-a, la llum del dia ens crida.')),
    'Canteu amb gran alegria,\nla llum del dia ens crida.')
  assert.equal(text(line('Mi-reu-me i do-neu-nos la pa-rau-la.')), 'Mireu-me i doneu-nos la paraula.')
})

test('The refrain and the numbered verses are separate', () => {
  assert.equal(text(line('{Tornada} Vi-ne amb no-|sal-tres. {Estrofa} 1. El camí és llarg. | {Tornada} Vi-ne amb no-sal-tres.')),
    'T. Vine amb nosaltres.\n\n1. El camí és llarg.')
  assert.equal(text([...line('El sol | surt. | {Tornada} Can-teu tots junts.'), ...line('El vent | bufa.', 2)]),
    '1. El sol surt.\n\nT. Canteu tots junts.\n\n2. El vent bufa.')
})

test('The part of the assembly starts after the phrase', () => {
  assert.equal(text(line('{Petit cor} Llum que ens gui-es al | {Tots} món, vi-ne a-vui.')),
    'S. Llum que ens guies al món,\nT. vine avui.')
})

test('The second ending is written once', () => {
  assert.equal(text(line('Tot és llum al cor del món. | ^cor ^del | món.')), 'Tot és llum al cor del món.')
})

test('The verses under the score keep their lines, without directions', () => {
  const block = 'Estrofes 2 i 3: repetiu la música.\n\n2. La mar és gran, / la barca és petita\n   i el port és lluny.\n\n3. Tornem a casa / quan es fa fosc. (Salm 1,1)'
  assert.equal(text(line('1. Sor-tim.'), [block]),
    '1. Sortim.\n\n2. La mar és gran,\nla barca és petita\ni el port és lluny.\n\n3. Tornem a casa\nquan es fa fosc.')
  assert.equal(text(line('Mal es-crit.'), ['LLETRA COMPLETA\nDesprés de cada estrofa, torneu.\n\n1. La bona.']), '1. La bona.')
})

test('Loose syllables are joined with the words of other songs', () => {
  const loose = 'La | bar ca de la ma re tor na | a ca sa.|La bar ca'
  const known = vocabulary([{ tokens: line('la bar-ca de la ma-re tor-na a ca-sa'), blocks: [] }])
  const result = compose({ tokens: line(loose), blocks: [] }, known)
  assert.equal(result.text, 'La barca de la mare torna a casa.\nLa barca')
  assert.ok(result.doubt)
})

test('A score without words is empty', () => assert.equal(text([]), ''))

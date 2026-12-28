import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { canChangeTextSize, changeTextSize, clearTextSize, readTextSize, textSize, textSizeKey, textSizeLabel, textSizes } from '../src/app/text-size.js'
import { textSizeControl } from '../src/app/layout.js'

const memory = () => { const map = new Map(); return { map, getItem: key => map.get(key) ?? null, setItem: (key, value) => map.set(key, value), removeItem: key => map.delete(key) } }

test('tamanho da letra começa no padrão e ignora valor salvo inválido', () => {
  const storage = memory()
  assert.equal(readTextSize(storage), 1)
  for (const invalid of ['9', 'abc', '', '-1']) { storage.setItem(textSizeKey, invalid); assert.equal(readTextSize(storage), 1) }
  assert.equal(readTextSize({ getItem: () => { throw new Error('bloqueado') } }), 1)
})

test('aumenta e diminui um passo por vez, para nos limites e fica salvo', () => {
  const storage = memory()
  clearTextSize(storage)
  while (canChangeTextSize(1)) assert.equal(changeTextSize(1, storage), true)
  assert.equal(textSize(), textSizes.at(-1))
  assert.equal(changeTextSize(1, storage), false)
  assert.equal(readTextSize(storage), textSizes.at(-1))
  assert.match(textSizeControl(), /data-text-size="1"[^>]*aria-disabled="true"/)
  while (canChangeTextSize(-1)) changeTextSize(-1, storage)
  assert.equal(textSizeLabel(), '85%')
  assert.match(textSizeControl(), /data-text-size="-1"[^>]*aria-disabled="true"/)
  assert.equal(changeTextSize(1, { setItem: () => { throw new Error('cheio') } }), true)
  clearTextSize(storage)
  assert.equal(textSize(), 1)
  assert.equal(storage.map.size, 0)
})

test('todo tamanho de letra em px ou rem segue a escala geral', () => {
  for (const file of ['app', 'responsive', 'refresh', 'report', 'goals', 'month-check', 'budget-overview', 'budget-categories', 'budget-planned-balance', 'cash-month-summary', 'data-overview', 'asset-allocation', 'financial-learning']) {
    const css = readFileSync(new URL(`../src/styles/${file}.css`, import.meta.url), 'utf8')
      // The control itself keeps a fixed size, so its buttons do not move while clicking.
      .replace(/^\.text-size-control button:.*$/gm, '')
    for (const [, value] of css.matchAll(/(?<![-\w])font-size:\s*([^;}]+)/g)) {
      if (/\d(px|rem|vw)\b/.test(value)) assert.match(value, /var\(--text-scale\)/, `${file}.css: font-size: ${value}`)
    }
  }
})

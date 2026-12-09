import test from 'node:test'
import assert from 'node:assert/strict'
import { doublingTime, ruleOf72, requiredAnnualReturn, realAnnualReturn } from '../src/domain/financial-learning.js'
import { renderContent } from '../src/features/content/content.js'
const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-8, `${a} ≠ ${b}`)
test('exact compound model checks the four claims, including APR ambiguity', () => {
  near((1.03) ** doublingTime(3), 2)
  near((1.1) ** doublingTime(10), 2)
  near((1 + requiredAnnualReturn(6) / 100) ** 6, 2)
  near((1.24) ** doublingTime(24), 2)
  near((1.02) ** (12 * doublingTime(24, 12)), 2)
  assert.ok(doublingTime(24, 12) < 3)
  assert.ok(doublingTime(24) > 3)
  near(ruleOf72(3), 24)
  near(ruleOf72(10), 7.2)
})
test('real return divides growth factors rather than subtracting rates', () => {
  near(realAnnualReturn(10, 3), (1.1 / 1.03 - 1) * 100)
  assert.ok(realAnnualReturn(2, 3) < 0)
  near(realAnnualReturn(0, 0), 0)
  assert.ok(realAnnualReturn(0, -2) > 0)
})
test('invalid values do not produce misleading finite growth times or percentages', () => {
  for (const value of [NaN, Infinity, -Infinity, 0, -2]) {
    assert.equal(doublingTime(value), null)
    assert.equal(ruleOf72(value), null)
    assert.equal(requiredAnnualReturn(value), null)
  }
  assert.equal(realAnnualReturn(10, -100), null)
  assert.equal(realAnnualReturn(-100, 3), null)
  assert.equal(doublingTime(10, 0), null)
  assert.equal(requiredAnnualReturn(0.0000001), null)
})
test('learning page exposes functional calculators, sources and planning assumptions', () => {
  const html = renderContent()
  assert.match(html, /23,45 anos/)
  assert.match(html, /7,27 anos/)
  assert.match(html, /12,25% ao ano/)
  assert.match(html, /3,22 anos/)
  assert.match(html, /2,92 anos/)
  assert.match(html, /data-learning-calculator="real"/)
  assert.match(html, /aria-live="polite"/)
  assert.match(html, /investor.gov/)
  assert.match(html, /consumerfinance.gov/)
  assert.doesNotMatch(html, /data-content-preview/)
})

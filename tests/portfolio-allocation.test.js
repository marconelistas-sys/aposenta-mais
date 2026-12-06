import test from 'node:test'
import assert from 'node:assert/strict'
import { allocationItemKey, allocationSelection, portfolioAllocation } from '../src/domain/portfolio-allocation.js'
import { renderAssetAllocation, resetAllocationCalculator } from '../src/shared/asset-allocation.js'

const fixture = () => ({ currency: 'CHF', valuesHidden: false, lastUpdatedAt: '2026-10-07T10:00:00Z', plan: { currentAssets: 10000, investments: [
  { id: 'bond', name: 'Títulos', assetClass: 'fixed-income', amount: 6000 },
  { id: 'equity', name: 'Ações', assetClass: 'equity', amount: 3000, currency: 'USD', nativeAmount: 3500 },
  { id: 'cash', name: 'Caixa', assetClass: 'cash', amount: 1000 }
] } })

test('classes conciliam em centavos e usam o valor na moeda do plano sem converter saldo estrangeiro novamente', () => {
  const state = fixture(), before = structuredClone(state)
  const model = portfolioAllocation(state.plan)
  assert.equal(model.total, 10000)
  assert.equal(model.rows.reduce((sum, row) => sum + row.amount, 0), 10000)
  assert.ok(Math.abs(model.rows.reduce((sum, row) => sum + row.share, 0) - 1) < 1e-12)
  assert.deepEqual(model.rows.filter(row => row.amount).map(row => [row.key, row.share]), [['fixed-income', .6], ['equity', .3], ['cash', .1]])
  assert.equal(model.rows.find(row => row.key === 'equity').items[0].amount, 3000)
  assert.equal(model.hasTarget, false)
  assert.deepEqual(state, before)
})

test('compara apenas o alvo válido cadastrado e inclui classes com alvo mas sem saldo', () => {
  const state = fixture()
  state.plan.targetAllocation = { shares: { 'fixed-income': .4, equity: .4, cash: .1, pension: .1 }, band: .05 }
  const model = portfolioAllocation(state.plan)
  const fixed = model.rows.find(row => row.key === 'fixed-income')
  assert.ok(Math.abs(fixed.deviation - .2) < 1e-10)
  assert.equal(fixed.status, 'above')
  assert.equal(model.rows.find(row => row.key === 'equity').status, 'below')
  assert.equal(model.rows.find(row => row.key === 'cash').status, 'within')
  assert.equal(model.rows.find(row => row.key === 'pension').status, 'below')
  assert.equal(model.outsideCount, 3)
  assert.match(renderAssetAllocation(state), /\+20 p.p./)
  assert.match(renderAssetAllocation(state), /3 classe\(s\) fora da banda cadastrada de 5 pontos percentuais/)
  state.plan.targetAllocation.shares.equity = .1
  assert.equal(portfolioAllocation(state.plan).hasTarget, false)
})

test('saldo agregado e classe desconhecida permanecem explícitos, sem inferir exposição de fundos ou previdência', () => {
  const state = fixture()
  state.plan.investments = []
  const aggregate = portfolioAllocation(state.plan)
  assert.equal(aggregate.total, 10000)
  assert.equal(aggregate.rows.find(row => row.key === 'other').share, 1)
  assert.match(renderAssetAllocation(state), /Patrimônio agregado, sem classificação/)
  state.plan.investments = [{ amount: 100, assetClass: 'unknown' }, { amount: 200, assetClass: 'fund' }, { amount: 300, assetClass: 'pension' }]
  const model = portfolioAllocation(state.plan)
  assert.equal(model.rows.find(row => row.key === 'other').amount, 100)
  assert.equal(model.rows.find(row => row.key === 'fixed-income').amount, 0)
})

test('saldo zero, valores inválidos e privacidade não produzem fatias nem dados confidenciais', () => {
  const state = fixture()
  state.plan.investments = [{ amount: NaN }, { amount: Infinity }, { amount: -100 }, { amount: 0 }]
  assert.equal(portfolioAllocation(state.plan).total, 0)
  assert.doesNotMatch(renderAssetAllocation(state), /<svg|NaN|Infinity/)
  state.plan = fixture().plan
  state.valuesHidden = true
  assert.doesNotMatch(renderAssetAllocation(state), /<svg|Títulos|Ações|60%|6.000/)
})

test('uma classe usa círculo completo e pequenas posições continuam acessíveis na pizza e na tabela', () => {
  const state = fixture()
  state.plan.investments = [{ id: 'single', name: 'Classe única', assetClass: 'cash', amount: 100 }]
  assert.match(renderAssetAllocation(state), /<circle cx="110" cy="110" r="96"/)
  state.plan.investments.push({ id: 'tiny', name: '<script>alert(1)</script>', assetClass: 'equity', amount: .01 })
  const html = renderAssetAllocation(state)
  assert.equal((html.match(/class="asset-allocation-slice"/g) || []).length, 2)
  assert.match(html, /data-allocation-class="equity"/)
  assert.match(html, /&lt;script&gt;/)
  assert.doesNotMatch(html, /<script/)
  assert.ok(portfolioAllocation(state.plan).rows.find(row => row.key === 'equity').share > 0)
})

test('calculadora soma em centavos só os investimentos marcados e ignora chaves que saíram da carteira', () => {
  const state = fixture()
  state.plan.investments.push({ id: 'bond2', name: 'Tesouro', assetClass: 'fixed-income', amount: 0.1 }, { name: 'Sem id', assetClass: 'equity', amount: 0.2 })
  const model = portfolioAllocation(state.plan)
  const equity = model.rows.find(row => row.key === 'equity')
  const noId = equity.items.findIndex(item => !item.id)
  assert.equal(allocationItemKey(equity, equity.items[noId], noId), `equity:${noId}`)
  const summary = allocationSelection(model, ['id:bond', 'id:bond2', `equity:${noId}`, 'id:removido'])
  assert.equal(summary.amount, 6000.3)
  assert.equal(summary.itemCount, 3)
  assert.equal(summary.rest, 4000)
  assert.ok(Math.abs(summary.share - 6000.3 / 10000.3) < 1e-12)
  assert.deepEqual(summary.classes.map(row => [row.key, row.amount, row.complete]), [['fixed-income', 6000.1, true], ['equity', 0.2, false]])
  assert.deepEqual(allocationSelection(model, []), { amount: 0, share: 0, rest: 10000.3, itemCount: 0, classes: [] })
})

test('calculadora aparece só quando pedida, com caixas acessíveis, centavos e nomes escapados', () => {
  resetAllocationCalculator()
  const state = fixture()
  assert.doesNotMatch(renderAssetAllocation(state), /data-allocation-sum|data-allocation-calculator/)
  state.plan.investments.push({ id: 'x"y', name: '<b>Fundo</b>', assetClass: 'equity', amount: 10.05 })
  const html = renderAssetAllocation(state, { calculator: true })
  assert.match(html, /data-allocation-calculator/)
  assert.match(html, /aria-label="Somar a classe Renda fixa"/)
  assert.match(html, /data-allocation-sum-item data-allocation-sum-of="equity" data-cents="1005" value="id:x&quot;y"/)
  assert.match(html, /&lt;b&gt;Fundo&lt;\/b&gt;/)
  assert.match(html, /Marque uma classe inteira ou investimentos específicos/)
  assert.match(html, /data-total-cents="1001005"/)
  // Classes com alvo mas sem saldo não ganham caixa de seleção.
  state.plan.targetAllocation = { shares: { 'fixed-income': .4, equity: .4, cash: .1, pension: .1 }, band: .05 }
  assert.doesNotMatch(renderAssetAllocation(state, { calculator: true }), /data-allocation-sum-class="pension"/)
  state.valuesHidden = true
  assert.doesNotMatch(renderAssetAllocation(state, { calculator: true }), /data-allocation-sum|data-cents/)
})

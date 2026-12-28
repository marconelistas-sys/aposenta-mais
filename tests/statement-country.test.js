import test from 'node:test'
import assert from 'node:assert/strict'
import { statementAccountCountry, statementItemCountry } from '../src/domain/statement-country.js'
import { linkActualExpensesToPlans } from '../src/domain/planned-expense-links.js'
import { mergeStatementItem } from '../src/domain/statement-batch.js'
import { loadStoredState, sanitizeCashFlowItem, storageKeys } from '../src/app/state-storage.js'

const imported = (patch = {}) => ({ id: 'x', type: 'expense', categoryId: 'groceries', amount: 10, currency: 'EUR', source: 'txt', recordKind: 'actual', startDate: '2026-08-02', description: 'Compra', ...patch })

test('the account of the statement tells the country of the bank', () => {
  for (const [account, country] of [
    ['CH9300762011623852957', 'CH'], ['DE89370400440532013000', 'DE'], ['CH93 0076 2011 6238 5295 7', 'CH'],
    ['BB:1234-5:6789-0', 'BR'], ['BB:Ourocard:1234', 'BR'], ['Inter:123', 'BR'], ['Rendimento:1:2', 'BR'], ['0341:123', 'BR'], ['001:123', 'BR'],
    ['LI21088100002324013AA', null], ['999:123', null], ['021000021:123', null], ['Minha conta', null], ['toString:1', null], ['', null], [undefined, null]
  ]) assert.equal(statementAccountCountry(account), country, String(account))
})

test('older entries use the import key or the reference, and typed entries are never guessed', () => {
  assert.equal(statementItemCountry(imported({ statementImportKey: 'account:CH9300762011623852957|transaction:a|1' })), 'CH')
  assert.equal(statementItemCountry(imported({ statementImportKey: 'reference:["BB:1:2","r"]' })), 'BR')
  assert.equal(statementItemCountry(imported({ statementReference: 'Yuh:abc:CHF:1' })), 'CH')
  assert.equal(statementItemCountry(imported()), null)
  assert.equal(statementItemCountry(imported({ source: 'manual', statementAccount: 'BB:1:2' })), null)
})

test('the country fills missing values, keeps a choice of the person and ignores the currency', () => {
  const account = { statementAccount: 'BB:1:2' }
  assert.equal(sanitizeCashFlowItem(imported(account)).country, 'BR')
  assert.equal(sanitizeCashFlowItem(imported({ ...account, country: 'unspecified' })).country, 'BR')
  assert.equal(sanitizeCashFlowItem(imported({ ...account, country: 'PT' })).country, 'PT')
  assert.equal('country' in sanitizeCashFlowItem(imported()), false)
  const again = mergeStatementItem(sanitizeCashFlowItem(imported(account)), imported(account))
  assert.equal(sanitizeCashFlowItem(again).country, 'BR')
})

test('opening a saved plan stores the countries once and changes nothing else', () => {
  const saved = { version: 10, plan: {}, lastUpdatedAt: '2026-12-01T00:00:00.000Z', cashFlow: { items: [imported({ statementAccount: 'BB:1:2', unknown: 'kept' }), imported({ id: 'y' })] } }
  const data = new Map([[storageKeys.current, JSON.stringify(saved)]])
  let writes = 0
  const storage = { getItem: key => data.get(key) ?? null, setItem: (key, value) => { writes++; data.set(key, value) }, removeItem: key => data.delete(key) }
  assert.equal(loadStoredState(storage).cashFlow.items[0].country, 'BR')
  const expected = structuredClone(saved)
  expected.cashFlow.items[0].country = 'BR'
  assert.deepEqual(JSON.parse(data.get(storageKeys.current)), expected)
  loadStoredState(storage)
  assert.equal(writes, 1)
  const readOnly = { ...storage, getItem: () => JSON.stringify(saved), setItem: () => { throw new Error('full') } }
  assert.equal(loadStoredState(readOnly).cashFlow.items[0].country, 'BR')
})

test('a recognized country keeps the link to a plan without country, never to another country', () => {
  const row = (id, patch) => ({ id, type: 'expense', categoryId: 'groceries', currency: 'CHF', budgetAmount: 10, isActive: true, description: id, frequency: 'monthly', recordKind: 'planned', ...patch })
  const actual = row('real', { recordKind: 'actual', frequency: 'occasional', startDate: '2026-08-02', country: 'CH' })
  const linked = items => linkActualExpensesToPlans([...items, actual]).at(-1).plannedExpenseLink?.id
  assert.equal(linked([row('none', {})]), 'none')
  assert.equal(linked([row('none', {}), row('ch', { country: 'CH' })]), 'ch')
  assert.equal(linked([row('br', { country: 'BR' })]), undefined)
})

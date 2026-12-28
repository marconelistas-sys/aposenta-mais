import assert from 'node:assert/strict'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createServer } from 'node:net'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { chromium } from 'playwright'

// Isolated database and profile. The user's saved plan is never opened.
const directory = await mkdtemp(join(tmpdir(), 'fin2-planned-balance-'))
const socket = createServer()
await new Promise((resolve, reject) => { socket.once('error', reject); socket.listen(0, '127.0.0.1', resolve) })
const port = socket.address().port
await new Promise(resolve => socket.close(resolve))
const server = spawn(process.execPath, ['scripts/dev-server.mjs'], {
  cwd: new URL('..', import.meta.url),
  env: { PATH: process.env.PATH, HOME: process.env.HOME, PORT: String(port), LOCAL_DB_PATH: join(directory, 'test.sqlite') },
  stdio: ['ignore', 'pipe', 'pipe']
})
let browser
try {
  await new Promise((resolve, reject) => {
    const timeout = setTimeout(() => reject(new Error('Servidor de teste não iniciou.')), 10000)
    server.stdout.on('data', chunk => { if (String(chunk).includes('disponível em')) { clearTimeout(timeout); resolve() } })
    server.once('exit', code => { clearTimeout(timeout); reject(new Error(`Servidor encerrou: ${code}`)) })
  })
  browser = await chromium.launch({ headless: true })
  const page = await browser.newPage({ viewport: { width: 1440, height: 1100 } })
  const errors = []
  page.on('pageerror', error => errors.push(error.message))
  await page.route('**/api/economic-indicators*', route => route.fulfill({ contentType: 'application/json', body: '{"countries":{}}' }))
  await page.route('**/api/exchange-rates*', route => route.fulfill({ contentType: 'application/json', body: '{"date":"2026-08-01","rates":{"EUR":1,"BRL":5,"CHF":1,"USD":1}}' }))
  await page.goto(`http://127.0.0.1:${port}`)
  await page.locator('[data-open-local]').click()
  await page.evaluate(async () => {
    const { state, updateCashFlow, setCurrency } = await import('/src/app/state.js')
    setCurrency('BRL')
    // This check compares countries in one currency.
    state.budgetCurrencyByCountry = false
    state.budgetFilterCountries = ['BR', 'CH', 'US']
    state.exchangeRates = { date: '2026-08-01', rates: { EUR: 1, BRL: 5, CHF: 1, USD: 1 } }
    const item = (id, type, categoryId, amount, country, extra = {}) => ({ id, description: id, type, categoryId, amount, country, currency: 'BRL', frequency: 'monthly', recordKind: 'planned', ...extra })
    updateCashFlow({ referenceMonth: '2026-08', annualGoals: [], commitments: [], consortia: [], items: [
      item('Salário Brasil', 'income', 'salary', 5000, 'BR'),
      item('Aluguel', 'expense', 'housing', 2000, 'BR', { endDate: '2026-08-31' }),
      item('Mercado', 'expense', 'groceries', 1000, 'BR', { statementAccount: 'Conta Brasil teste' }),
      item('Seguro anual', 'expense', 'insurance', 1200, 'BR', { frequency: 'annual' }),
      item('Salário Suíça', 'income', 'salary', 1000, 'CH', { currency: 'CHF' }),
      item('Mercado Suíça', 'expense', 'groceries', 300, 'CH', { currency: 'CHF' }),
      item('Viagem sem país', 'expense', 'travel', 120, undefined, { frequency: 'annual' }),
      item('Realizado não muda previsão', 'expense', 'shopping', 999999, 'BR', { recordKind: 'actual', frequency: 'occasional', startDate: '2026-08-05' })
    ] })
    state.valuesHidden = false
  })
  await page.locator('a[href^="/orcamento"]').filter({ visible: true }).first().click()
  await page.locator('[data-page-tab="orcamento:saldo"]').click()
  const analysis = page.locator('[data-budget-planned-balance]')
  const total = analysis.locator('[data-planned-balance-total]')
  const country = page.locator('[data-budget-country]')
  const category = () => analysis.locator('[data-planned-balance-category-filter]')
  assert.match(await total.innerText(), /5\.390,00/)
  assert.equal(new URL(page.url()).searchParams.get('aba'), 'saldo')
  assert.equal(await page.locator('[data-budget-country]').count(), 1)

  await country.selectOption('BR')
  assert.match(await total.innerText(), /1\.900,00/)
  assert.match(await analysis.locator('[data-planned-balance-expenses]').innerText(), /3\.100,00/)
  await category().selectOption('housing')
  assert.equal(await analysis.locator('[data-planned-balance-category]').count(), 1)
  assert.match(await analysis.locator('.planned-balance-selection').innerText(), /−R\$\s?2\.000,00/)
  assert.match(await total.innerText(), /1\.900,00/)
  assert.equal(await category().evaluate(element => document.activeElement === element), true)
  await analysis.locator('summary').filter({ hasText: 'Moradia' }).click()
  await analysis.getByRole('button', { name: 'Editar lançamento Aluguel', exact: true }).click()
  assert.equal(await page.locator('[data-cash-item-dialog]').evaluate(dialog => dialog.open), true)
  await page.keyboard.press('Escape')
  await country.selectOption('CH')
  assert.match(await total.innerText(), /3\.500,00/)
  assert.match(await analysis.innerText(), /Nenhum planejado nesta categoria/)
  await analysis.locator('[data-planned-balance-clear]').click()
  assert.equal(await category().inputValue(), 'all')
  await country.selectOption('BR')

  // One month selector updates the result and preserves the active tab.
  await page.getByRole('button', { name: 'Próximo mês', exact: true }).click()
  assert.match(await total.innerText(), /3\.900,00/)
  assert.equal(await page.locator('[data-page-tab="orcamento:saldo"]').getAttribute('aria-selected'), 'true')
  await page.getByRole('button', { name: 'Mês anterior', exact: true }).click()

  // Account country settings remain open and focused after updating a mapping.
  await page.locator('.budget-country-settings > summary').click()
  await page.getByText('Definir país das contas importadas', { exact: true }).click()
  const accountCountry = page.locator('[data-statement-account-country="Conta Brasil teste"]')
  await accountCountry.selectOption('CH')
  assert.match(await total.innerText(), /2\.900,00/)
  assert.equal(await accountCountry.isVisible(), true)
  assert.equal(await accountCountry.evaluate(element => document.activeElement === element), true)
  await accountCountry.selectOption('')
  assert.match(await total.innerText(), /1\.900,00/)
  await page.locator('.budget-country-settings > summary').click()

  // Review opens planned records even if the list previously showed actuals.
  await page.locator('[data-page-tab="orcamento:lancamentos"]').click()
  await page.locator('[data-budget-filters] [name="recordKind"]').selectOption('actual')
  await page.locator('[data-page-tab="orcamento:saldo"]').click()
  await analysis.locator('[data-review-month-records="planned"]').last().click()
  await page.waitForFunction(() => document.querySelector('[data-budget-filters] [name="recordKind"]')?.value === 'planned')
  assert.equal(await page.locator('[data-budget-filters] [name="recordKind"]').inputValue(), 'planned')
  assert.equal(await country.inputValue(), 'BR')
  await page.locator('[data-page-tab="orcamento:saldo"]').click()

  // Check the category control and expanders by keyboard, then the actual layouts.
  await category().focus()
  await page.keyboard.press('Tab')
  assert.equal(await page.evaluate(() => document.activeElement.tagName), 'SUMMARY')
  await page.keyboard.press('Enter')
  assert.equal(await analysis.locator('.planned-balance-category').first().getAttribute('open'), '')
  for (const width of [1440, 768, 390, 320]) {
    await page.setViewportSize({ width, height: 1100 })
    const layout = await analysis.evaluate(root => {
      const box = root.getBoundingClientRect()
      const select = root.querySelector('select').getBoundingClientRect()
      return { overflow: document.documentElement.scrollWidth - innerWidth, left: box.left, right: box.right, selectHeight: select.height, selectRight: select.right }
    })
    assert.ok(layout.overflow <= 1, `No page overflow at ${width}px: ${layout.overflow}`)
    assert.ok(layout.selectHeight >= 44 && layout.selectRight <= width, `Accessible category selector at ${width}px`)
    await analysis.screenshot({ path: `/tmp/fin2-planned-balance-${width}.png`, style: '.app-header, .mobile-nav, .toast-region, .skip-link { visibility: hidden !important; }' })
  }

  await page.locator('[data-toggle-values]').filter({ visible: true }).first().click()
  assert.match(await analysis.innerText(), /Valores ocultos/)
  assert.equal(await analysis.locator('[data-planned-balance-status], [data-planned-balance-total], select, details').count(), 0)
  assert.doesNotMatch(await analysis.innerText(), /1\.900|Sobra prevista|Falta prevista|%|Aluguel/)
  await page.locator('[data-toggle-values]').filter({ visible: true }).first().click()

  await page.setViewportSize({ width: 1440, height: 1100 })
  await country.selectOption('US')
  assert.match(await analysis.innerText(), /Nenhum lançamento planejado/)
  await analysis.getByRole('button', { name: 'Planejar o mês' }).click()
  assert.equal(await page.locator('[data-new-cash-item-dialog] [name="recordKind"]').inputValue(), 'planned')
  assert.equal(await page.locator('[data-new-cash-item-dialog] [name="country"]').inputValue(), 'US')
  assert.equal(await page.locator('[data-new-cash-item-dialog] [name="startDate"]').inputValue(), '2026-08-01')
  await page.keyboard.press('Escape')
  await country.selectOption('BR')

  // Change only synthetic planned income. Actual spending stays irrelevant.
  const setIncome = async amount => {
    await page.evaluate(async amount => {
      const { state, updateCashFlow } = await import('/src/app/state.js')
      updateCashFlow({ items: state.cashFlow.items.map(item => item.id === 'Salário Brasil' ? { ...item, amount } : item) })
    }, amount)
    await page.getByRole('button', { name: 'Próximo mês', exact: true }).click()
    await page.getByRole('button', { name: 'Mês anterior', exact: true }).click()
  }
  await setIncome(1000)
  assert.equal(await analysis.locator('[data-planned-balance-status]').getAttribute('data-planned-balance-status'), 'deficit')
  assert.match(await total.innerText(), /2\.100,00/)
  assert.match(await analysis.locator('.planned-balance-equation-total dd').innerText(), /−R\$\s?2\.100,00/)
  await setIncome(3100)
  assert.equal(await analysis.locator('[data-planned-balance-status]').getAttribute('data-planned-balance-status'), 'balanced')
  await page.evaluate(async () => {
    const { state, updateCashFlow } = await import('/src/app/state.js')
    updateCashFlow({ items: state.cashFlow.items.filter(item => item.id !== 'Salário Brasil') })
  })
  await page.getByRole('button', { name: 'Próximo mês', exact: true }).click()
  assert.equal(await analysis.locator('[data-planned-balance-status]').getAttribute('data-planned-balance-status'), 'incomplete')
  assert.match(await total.innerText(), /Complete o planejamento/)
  assert.doesNotMatch(await analysis.innerText(), /margem para gastos adicionais/)

  assert.equal(await page.locator('[data-page-tab="orcamento:saldo"]').getAttribute('aria-selected'), 'true')
  assert.deepEqual(errors, [])
  console.log('Saldo planejado: cálculos, filtros, edição, privacidade, teclado e layouts 320–1440 px verificados.')
} finally {
  await browser?.close()
  const exited = once(server, 'exit')
  server.kill('SIGTERM')
  await exited
  await rm(directory, { recursive: true, force: true })
}

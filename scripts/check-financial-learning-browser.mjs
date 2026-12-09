import assert from 'node:assert/strict'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createServer } from 'node:net'
import { spawn } from 'node:child_process'
import { chromium } from 'playwright'

const directory = await mkdtemp(join(tmpdir(), 'aposenta-learning-'))
const socket = createServer()
await new Promise(resolve => socket.listen(0, '127.0.0.1', resolve))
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
  const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } })
  await page.route('**/api/economic-indicators*', route => route.fulfill({ status: 200, contentType: 'application/json', body: '{"countries":{}}' }))
  const errors = []
  page.on('pageerror', error => errors.push(error.message))
  await page.goto(`http://127.0.0.1:${port}`)
  await page.locator('[data-open-local]').click()
  await page.locator('[data-navigation-menu] summary').click()
  await page.getByRole('link', { name: 'Aprender e calcular' }).click()
  await page.getByRole('heading', { name: 'Aprender e calcular', exact: true }).waitFor()
  const time = page.locator('[data-learning-calculator="time"]')
  assert.match(await time.innerText(), /7,27 anos/)
  await time.locator('[name="rate"]').fill('24')
  assert.match(await time.innerText(), /3,22 anos/)
  await time.locator('select').selectOption('12')
  assert.match(await time.innerText(), /2,92 anos/)
  await time.locator('[name="rate"]').fill('0')
  assert.match(await time.innerText(), /maior que zero/)
  await time.locator('[name="rate"]').fill('')
  assert.doesNotMatch(await time.innerText(), /NaN|Infinity/)
  await page.locator('[name="years"]').fill('10')
  assert.match(await page.locator('[data-learning-calculator="target"]').innerText(), /7,18%/)
  await page.locator('[name="nominal"]').fill('2')
  assert.match(await page.locator('[data-learning-calculator="real"]').innerText(), /poder de compra diminui/)
  await page.setViewportSize({ width: 390, height: 844 })
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'Mobile page should not overflow')
  await page.locator('[data-navigation-menu] summary').click()
  assert.ok(await page.getByRole('link', { name: /Aprender e calcular/ }).isVisible())
  await page.keyboard.press('Escape')
  assert.deepEqual(errors, [])
  console.log('Educação financeira: navegação, cálculos, campos vazios e mobile validados.')
} finally {
  await browser?.close()
  server.kill()
  await rm(directory, { recursive: true, force: true })
}

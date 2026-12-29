import { appendFileSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { expect, test } from '@playwright/test'
import { build, preview, type PreviewServer } from 'vite'
import { flatTools } from '../../src/config/tools'

// Only a production build has hashed entries, Vite preload events and a real service worker.
let server: PreviewServer
let origin: string
let html: string
const entry = /\/assets\/index-[\w-]+\.js/

test.beforeAll(async () => {
  const info = test.info()
  info.setTimeout(120_000)
  const outDir = join(info.project.outputDir, 'deploy-preview', 'dist')
  const config = { build: { outDir }, logLevel: 'error' as const }
  const env = process.env.NODE_ENV
  try {
    process.env.NODE_ENV = 'production'
    await build(config)
  } finally {
    if (env === undefined) delete process.env.NODE_ENV
    else process.env.NODE_ENV = env
  }
  html = readFileSync(join(outDir, 'index.html'), 'utf8')
  // SPA fallback would hide missing static entries for new tabs and page refreshes.
  server = await preview({ ...config, appType: 'mpa', preview: { host: '127.0.0.1', port: 0 } })
  origin = new URL(server.resolvedUrls!.local[0]!).origin
})

test.afterAll(async () => { await server?.close() })

test('serves every tool directly while missing assets still return 404', async ({ request }) => {
  for (const path of ['/home', '/tools', ...flatTools.map(tool => tool.path)]) {
    const response = await request.get(origin + path + '?source=sample', { maxRedirects: 0 })
    expect(response.status(), path).toBe(200)
    expect(await response.text(), path).toBe(html)
  }
  for (const path of ['/assets/expired.js', '/assets/expired.css', '/tools/unknown']) {
    expect((await request.get(origin + path)).status(), path).toBe(404)
  }
})

test('opens timeline messages in the formatter, builder and side-by-side diff', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto(origin + '/tools/log-timeline-analyzer')
  await page.getByRole('button', { name: '我知道了' }).click()
  await page.locator('input[accept=".log,.txt"]').setInputFiles({
    name: 'transfer.log',
    mimeType: 'text/plain',
    buffer: Buffer.from(`01:00:00 SEND S2F41 W
<L
  <A 'LOT123'>
  <L [0]>
>.
01:00:01 SEND S2F41 W
<L
  <A 'LOT456'>
  <L [0]>
>.`)
  })
  const selectAction = async (header: string, action: string) => {
    await page.locator('.cm-line').filter({ hasText: header }).click({ button: 'right' })
    await page.getByRole('menuitem', { name: action, exact: true }).click()
  }

  const formatterTab = page.waitForEvent('popup')
  await selectAction('01:00:00 SEND', '发送至SML格式化')
  const formatter = await formatterTab
  await expect(formatter.locator('.cm-content')).toContainText('LOT123')
  await expect(formatter).toHaveURL(origin + '/tools/secs-sml')
  await formatter.close()

  const builderTab = page.waitForEvent('popup')
  await selectAction('01:00:00 SEND', '发送至SML构造器')
  const builder = await builderTab
  await expect(builder.getByTestId('sml-source-input')).toHaveValue(/LOT123/)
  await expect(builder).toHaveURL(origin + '/tools/sml-builder')
  await builder.close()

  await selectAction('01:00:00 SEND', '记录至Diff-L')
  await selectAction('01:00:01 SEND', '记录至Diff-R')
  const diffTab = page.waitForEvent('popup')
  await page.getByRole('button', { name: '通用差异对比', exact: true }).click()
  const diff = await diffTab
  await expect(diff.getByRole('heading', { name: '差异结果' })).toBeVisible()
  await expect(diff).toHaveURL(origin + '/tools/general-diff-compare')
  await diff.getByRole('button', { name: '重新输入' }).click()
  await expect(diff.locator('.input-pane .cm-content')).toHaveText([/LOT123/, /LOT456/])
})

test('recovers a stale entry and keeps the tool URL, even without session storage', async ({ page }) => {
  await page.addInitScript(() => Object.defineProperty(window, 'sessionStorage', {
    get() { throw new Error('Storage disabled') }
  }))
  const url = origin + '/tools/json?mode=edit#input'
  const outdated = html.replace(entry, '/assets/expired.js')
  await page.route('**/tools/json*', route => route.fulfill({
    contentType: 'text/html', body: outdated
  }), { times: 1 })
  await page.route('**/assets/expired.js', route => route.fulfill({ status: 404 }))
  const missing = page.waitForRequest('**/assets/expired.js')
  await page.goto(url, { waitUntil: 'commit' })
  await missing
  await expect(page.getByText('原数据输入')).toBeVisible()
  await expect(page).toHaveURL(url)
  await expect(page.locator('#load-error')).toBeHidden()
})

test('does not cache HTML or auto-reload on a service worker update', async ({ page }, info) => {
  await page.goto(origin + '/home')
  await expect(page.getByTestId('home-page')).toBeVisible()
  const result = await page.evaluate(async () => {
    const registration = await navigator.serviceWorker.ready
    const entries = await Promise.all((await caches.keys()).map(async key => (await caches.open(key)).keys()))
    return {
      updateViaCache: registration.updateViaCache,
      paths: entries.flat().map(req => new URL(req.url).pathname)
    }
  })
  expect(result.updateViaCache).toBe('none')
  expect(result.paths.some(path => path.startsWith('/assets/'))).toBe(true)
  expect(result.paths).not.toContain('/index.html')
  expect(result.paths).not.toContain('/home')

  // Change the worker bytes in this test build and check that an existing tab keeps control.
  await page.reload()
  await page.waitForFunction(() => navigator.serviceWorker.controller !== null)
  appendFileSync(join(info.project.outputDir, 'deploy-preview', 'dist', 'sw.js'), '\n// next deploy')
  await page.evaluate(async () => {
    document.body.dataset.original = 'true'
    await (await navigator.serviceWorker.ready).update()
  })
  await expect.poll(() => page.evaluate(async () =>
    (await navigator.serviceWorker.ready).waiting?.state
  )).toBe('installed')
  await expect(page.locator('body')).toHaveAttribute('data-original', 'true')
})

test.describe('failed asset requests', () => {
  test.use({ serviceWorkers: 'block' })

  test('retries a failed lazy route once if the latest build has changed', async ({ page }) => {
    let navigations = 0
    await page.route('**/home*', async route => {
      navigations++
      await route.continue()
    })
    await page.route(origin + '/', route => route.fulfill({
      contentType: 'text/html',
      body: html.replace(entry, '/assets/new.js')
    }))
    await page.route('**/assets/HomePage-*.js', route => route.fulfill({
      contentType: 'text/html', body: html
    }), { times: 1 })
    await page.goto(origin + '/home', { waitUntil: 'commit' })
    await expect(page.getByTestId('home-page')).toBeVisible()
    expect(navigations).toBe(2)
  })

  test('stops after one retry if a stale document persists', async ({ page }) => {
    let navigations = 0
    await page.route('**/home*', async route => {
      navigations++
      await route.fulfill({
        contentType: 'text/html', body: html.replace(entry, '/assets/missing.js')
      })
    })
    await page.route('**/assets/missing.js', route => route.abort())
    await page.goto(origin + '/home', { waitUntil: 'commit' })
    await expect(page.getByRole('alert')).toContainText('加载失败')
    await expect(page.getByRole('button', { name: '重新加载' })).toBeVisible()
    expect(navigations).toBe(2)
  })

  test('offers manual retry when the build is unchanged', async ({ page }) => {
    await page.route('**/assets/index-*.js', route => route.abort(), { times: 1 })
    await page.goto(origin + '/home', { waitUntil: 'commit' })
    await expect(page.getByRole('alert')).toContainText('加载失败')
    await page.getByRole('button', { name: '重新加载' }).click()
    await expect(page.getByTestId('home-page')).toBeVisible()
  })

  test('does not reload an open editor after a navigation failure', async ({ page }) => {
    await page.goto(origin + '/tools/json')
    await page.getByRole('button', { name: '我知道了' }).click()
    const input = page.getByPlaceholder('在此输入或粘贴 JSON 数据...')
    await input.fill('unsaved')
    await page.route('**/assets/HomePage-*.js', route => route.abort())
    await page.locator('.el-breadcrumb').getByText('主页').click()
    await expect(page.getByRole('alert')).toContainText('请先保存')
    await page.getByRole('button', { name: '稍后处理' }).click()
    await expect(input).toHaveValue('unsaved')
  })
})

import { appendFileSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { expect, test } from '@playwright/test'
import { build, preview, type PreviewServer } from 'vite'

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
  server = await preview({ ...config, preview: { host: '127.0.0.1', port: 0 } })
  origin = new URL(server.resolvedUrls!.local[0]!).origin
})

test.afterAll(async () => { await server?.close() })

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

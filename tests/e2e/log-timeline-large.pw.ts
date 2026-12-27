import { expect, test } from '@playwright/test'

test('large local log keeps full search counts with sampled timeline markers', async ({ page }) => {
  test.skip(!process.env.TIMELINE_STRESS, 'Set TIMELINE_STRESS=1 to generate a 99 MiB test log')
  test.setTimeout(180_000)
  await page.goto('/tools/log-timeline-analyzer')
  const upload = page.locator('input[accept=".log,.txt"]')
  const start = Date.now()
  // Build the File inside the browser to avoid sending a 100 MiB payload over Playwright.
  const bytes = await upload.evaluate((input: HTMLInputElement) => {
    const body = ('<A "LOT001' + 'a'.repeat(103) + '">\n').repeat(499)
    const source = ('10:00:00 SEND S7F20\n' + body).repeat(1800).trimEnd()
    const file = new File([source], 'large.log')
    const transfer = new DataTransfer()
    transfer.items.add(file)
    input.files = transfer.files
    input.dispatchEvent(new Event('change', { bubbles: true }))
    return file.size
  })
  await expect(page.getByTestId('event-count')).toHaveText('1800 / 1800 个事件', { timeout: 90000 })
  const loaded = Date.now()
  await expect(page.getByText('命中较多，已关闭行高亮并采样滚动标记')).toBeVisible()
  await page.getByRole('button', { name: '查找' }).click()
  const field = page.getByRole('searchbox')
  await field.fill('LOT001')
  await expect(page.getByTestId('search-count')).toHaveText('1 / 898200', { timeout: 30000 })
  await expect(page.getByRole('search').getByText('1800 条报文')).toBeVisible()
  const counted = Date.now()
  await field.press('Shift+Enter')
  await expect(page.getByTestId('search-count')).toHaveText('898200 / 898200')
  await expect(page.locator('.log-match-current')).toHaveText('LOT001')
  const firstJump = Date.now()
  const dock = page.getByRole('region', { name: '分析面板' })
  await dock.getByText('搜索结果').click()
  await expect(dock.locator('[aria-current=true]')).toContainText('L900000')
  expect(await dock.locator('.result-row').count()).toBeLessThan(50)
  await dock.getByText('搜索结果').click()
  const replaceStart = Date.now()
  const nextWorker = page.waitForEvent('worker', worker => worker.url().includes('search.worker'))
  await field.fill('a')
  await expect(page.getByTestId('search-count')).toHaveText('搜索中…')
  await nextWorker
  await field.fill('S7F20')
  await expect(page.getByTestId('search-count')).toHaveText('1 / 1800', { timeout: 30000 })
  console.log({ bytes, loadMs: loaded - start, countMs: counted - loaded, lastMs: firstJump - counted, replaceMs: Date.now() - replaceStart })
  await page.getByTitle('正则表达式').click()
  await field.fill('LOT001|<A')
  await expect(page.getByTestId('search-count')).toHaveText('1 / 1796400', { timeout: 30000 })
  await dock.getByText('搜索结果').click()
  await field.press('Shift+Enter')
  await expect(dock.locator('[aria-current=true]')).toContainText('L900000')
  await expect(dock.locator('[aria-current=true]')).toBeInViewport()
  await expect(dock.locator('[aria-current=true]').getByTestId('result-index')).toHaveText('#1796400')
  await field.press('Enter')
  await expect(dock.locator('[aria-current=true]')).toContainText('L2')
  await expect(dock.locator('[aria-current=true]')).toBeInViewport()
})

test('reaches the final event of 1,000,000 in both modes and navigates the last message', async ({ page }) => {
  test.skip(!process.env.TIMELINE_STRESS, 'Set TIMELINE_STRESS=1 to generate 2 million lines')
  test.setTimeout(180_000)
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto('/tools/log-timeline-analyzer')
  await page.locator('input[accept=".json"]').setInputFiles('docs/log-timeline/legacy-rules.json')
  await expect(page.getByText('LotStart', { exact: true })).toBeVisible()
  await page.locator('input[accept=".log,.txt"]').evaluate((input: HTMLInputElement) => {
    const msg = '10:00:00.001 RECV S6F11 W\n<L,3 <U4 1>\n<U4 1001>\n<A "LOT001">>.\n'
    const dt = new DataTransfer()
    dt.items.add(new File([msg.repeat(500000).trimEnd()], 'dense.log'))
    input.files = dt.files
    input.dispatchEvent(new Event('change', { bubbles: true }))
  })
  await expect(page.getByText(/大文件可能需要较长时间/)).toBeVisible({ timeout: 30000 })
  await expect(page.getByTestId('event-count')).toHaveText('1000000 / 1000000 个事件', { timeout: 90000 })
  await expect(page.getByTestId('status-bar')).toContainText('500000 条命中报文')
  const parses: string[] = []
  page.on('worker', worker => { if (worker.url().includes('logTimeline.worker')) parses.push(worker.url()) })
  const start = Date.now()
  await page.getByRole('button', { name: '关注事件' }).click()
  const picker = page.getByRole('dialog', { name: '关注事件' })
  await picker.getByRole('checkbox', { name: /1001 LotStart/ }).locator('..').click()
  await expect(page.getByTestId('event-count')).toHaveText('500000 / 1000000 个事件')
  const filtered = Date.now()
  await picker.getByRole('checkbox', { name: /S6F11 EventReport/ }).locator('..').click()
  await expect(page.getByTestId('event-count')).toHaveText('1000000 / 1000000 个事件')
  await expect(page.getByTestId('status-bar')).toContainText('500000 条命中报文')
  console.log({ openAndFilterMs: filtered - start, unionMs: Date.now() - filtered })
  await picker.getByText('完成').click()
  await page.getByRole('button', { name: '重置筛选' }).click()
  expect(parses).toHaveLength(0)
  const list = page.getByRole('listbox', { name: 'SECS 日志时间线' })
  const sequence = page.getByTestId('timeline-item-sequence')
  const last = sequence.filter({ hasText: /^#1000000$/ })
  await list.evaluate(el => {
    const wrap = el.closest('.el-scrollbar__wrap')!
    wrap.scrollTop = wrap.scrollHeight
  })
  await expect(last).toBeInViewport()
  await last.click()
  await expect(page.getByTestId('status-bar')).toContainText('合并行 1999999')
  await list.press('ArrowUp')
  await expect(list.locator('[aria-selected=true]')).toContainText('#999999')
  await list.press('ArrowDown')
  await expect(last).toBeInViewport()
  for (const name of ['紧凑模式', '标准模式']) {
    await page.getByRole('button', { name }).click()
    await expect(last).toBeInViewport()
  }
  await list.evaluate(el => { el.closest('.el-scrollbar__wrap')!.scrollTop = 0 })
  await expect(sequence.first()).toHaveText('#1')
  await page.locator('.cm-line').filter({ hasText: '1001' }).last().dblclick()
  await expect(sequence.filter({ hasText: '#999999' })).toBeInViewport()
  expect(await sequence.count()).toBeLessThan(50)
})

test('rejects files over the byte or line ceiling', async ({ page }) => {
  test.skip(!process.env.TIMELINE_STRESS, 'Set TIMELINE_STRESS=1 for file limits')
  await page.goto('/tools/log-timeline-analyzer')
  for (const kind of ['bytes', 'lines']) {
    await page.locator('input[accept=".log,.txt"]').evaluate((input: HTMLInputElement, mode) => {
      const data = mode === 'bytes' ? new Uint8Array(250 * 1024 * 1024 + 1) : '\n'.repeat(2_000_000)
      const transfer = new DataTransfer()
      transfer.items.add(new File([data], 'too-large.txt'))
      input.files = transfer.files
      input.dispatchEvent(new Event('change', { bubbles: true }))
    }, kind)
    await expect(page.getByText(kind === 'bytes' ? /日志文件总大小超过限制/ : /日志总行数超过限制/)).toBeVisible()
    await expect(page.getByTestId('event-count')).toHaveText('0 / 0 个事件')
  }
})

test('changes decoration and sampling modes at their configured thresholds', async ({ page }) => {
  await page.goto('/tools/log-timeline-analyzer')
  for (const count of [800, 801, 1500, 1501]) {
    await page.locator('input[accept=".log,.txt"]').setInputFiles({
      name: 'threshold.log', mimeType: 'text/plain', buffer: Buffer.from('10:00:00 SEND S7F20\n'.repeat(count))
    })
    await expect(page.getByTestId('event-count')).toHaveText(count + ' / ' + count + ' 个事件')
    await expect(page.getByText(/命中较多/)).toHaveCount(count > 800 ? 1 : 0)
    await expect(page.getByText(/关闭行高亮/)).toHaveCount(count > 1500 ? 1 : 0)
    await expect(page.locator('.el-loading-mask')).toHaveCount(0)
  }
})

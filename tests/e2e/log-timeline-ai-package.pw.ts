import { expect, test, type Page } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import JSZip from 'jszip'

const open = async (page: Page) => {
  await page.getByRole('button', { name: '导出', exact: true }).click()
  const dialog = page.getByRole('dialog', { name: '导出时间线与报文' })
  await dialog.getByText('AI', { exact: true }).click()
  return dialog
}

async function download(page: Page) {
  const ready = page.waitForEvent('download')
  await page.getByRole('button', { name: '导出分析包' }).click()
  const file = await ready
  expect(file.suggestedFilename()).toMatch(/AI-.*\.zip$/)
  return JSZip.loadAsync(await readFile(await file.path()))
}

test('exports a traceable package with all messages and optional attachments', async ({ page }, info) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto('/tools/log-timeline-analyzer')
  await page.locator('input[accept=".json"]').setInputFiles('docs/log-timeline/focus-demo-rules.json')
  await expect(page.getByText(/LotStart · 批次开始/).first()).toBeVisible()
  await page.locator('input[accept=".log,.txt"]').setInputFiles('docs/log-timeline/focus-demo.txt')
  await expect(page.getByTestId('event-count')).toHaveText('56 / 56 个事件')
  const dialog = await open(page)
  await dialog.getByText('全部日志', { exact: true }).click()
  await expect(dialog.getByTestId('ai-summary')).toContainText('共 70 / 70 条报文')
  await dialog.screenshot({ path: info.outputPath('ai.png') })
  const zip = await download(page)
  const manifest = JSON.parse(await zip.file('manifest.json')!.async('text'))
  expect(manifest).toMatchObject({ role: 'unknown', entry: 'messages.txt', scope: 'all', mode: 'standard' })
  expect(await zip.file('messages.txt')!.async('text')).toContain('55|127000|<S6F11|report|main:1201|detail:3101')
  const index = (await zip.file('index.jsonl')!.async('text')).trim().split('\n')
  expect(index).toHaveLength(70)
  const { raw, lines } = JSON.parse(index[54]!)
  expect(lines).toEqual([570, 584])
  const original = (await readFile('docs/log-timeline/focus-demo.txt', 'utf8')).split(/\r?\n/)
  expect((await zip.file(raw.path)!.async('text')).split('\n').slice(raw.lines[0] - 1, raw.lines[1]))
    .toEqual(original.slice(569, 584))
  expect(JSON.parse(await zip.file('rules.json')!.async('text')).schemaVersion).toBe(3)
})

test('resets Golden on scope changes and preserves explicit role on a marked range', async ({ page }) => {
  await page.goto('/tools/log-timeline-analyzer')
  await page.locator('input[accept=".log,.txt"]').setInputFiles({
    name: 'test.log', mimeType: 'text/plain',
    buffer: Buffer.from('01:00:00 SEND S7F20\n<A "A">.\n01:00:01 SEND S1F1\n01:00:02 SEND S1F2\n')
  })
  await expect(page.getByTestId('timeline-item')).toHaveCount(1)
  for (const [sf, label] of [['S7F20', '标记区间起始点'], ['S1F1', '标记区间结束点']] as const) {
    await page.locator('.cm-line').filter({ hasText: sf }).click({ button: 'right' })
    await page.getByRole('menuitem', { name: label }).click()
  }
  await page.getByTestId('timeline-item').first().locator('.el-checkbox').click()
  const dialog = await open(page)
  await expect(dialog.getByRole('radio', { name: /仅已勾选/ })).toBeChecked()
  const golden = async () => {
    await dialog.getByText('未指定', { exact: true }).click()
    await page.getByRole('option', { name: /Golden Log/ }).click()
  }
  await golden()
  await dialog.getByText('标记区间', { exact: true }).click()
  await golden()
  await dialog.getByText('深度', { exact: true }).click()
  await dialog.getByText('附带原文').click()
  await dialog.getByText('附带规则').click()
  await dialog.locator('summary').click()
  await dialog.getByPlaceholder('作业配方').fill('R1')
  const zip = await download(page)
  expect(JSON.parse(await zip.file('manifest.json')!.async('text'))).toMatchObject({
    role: 'golden', core: [[1, 2]], gaps: [[3, 3]], recipe: 'R1', mode: 'deep'
  })
  expect(zip.file('details.jsonl')).toBeTruthy()
  expect(zip.file('rules.json')).toBeNull()
  expect(zip.file(/^raw\//)).toHaveLength(0)
  await expect(dialog).toBeHidden()
  await open(page)
  await expect(dialog.getByText('未指定', { exact: true })).toBeVisible()
})

test('allows standard export when no rule matches and prevents empty minimal export', async ({ page }) => {
  await page.goto('/tools/log-timeline-analyzer')
  await page.locator('input[accept=".log,.txt"]').setInputFiles({
    name: 'empty.log', mimeType: 'text/plain', buffer: Buffer.from('08:00:00 SEND S99F77')
  })
  const dialog = await open(page)
  await expect(dialog.getByRole('radio', { name: '全部日志' })).toBeChecked()
  await dialog.getByText('极简', { exact: true }).click()
  await expect(dialog.getByRole('button', { name: '导出分析包' })).toBeDisabled()
  await dialog.getByText('标准', { exact: true }).click()
  const zip = await download(page)
  expect(await zip.file('messages.txt')!.async('text')).toContain('1|0|>S99F77')
})

for (const [messages, lineSize] of [[1800, 116], [4000, 131]] as const) {
  test('cancels and retries a large analysis package of ' + messages * 500 + ' lines', async ({ page }) => {
    test.skip(!process.env.TIMELINE_STRESS, 'Set TIMELINE_STRESS=1 for large packages')
    test.setTimeout(180000)
    await page.goto('/tools/log-timeline-analyzer')
    const bytes = await page.locator('input[accept=".log,.txt"]').evaluate((input: HTMLInputElement, [n, size]) => {
      const row = '<A "' + 'a'.repeat(size! - 7) + '">\n'
      const block = '10:00:00 SEND S7F20\n' + row.repeat(499)
      const transfer = new DataTransfer()
      const file = new File([block.repeat(n).trimEnd()], 'stress.log')
      transfer.items.add(file)
      input.files = transfer.files
      input.dispatchEvent(new Event('change', { bubbles: true }))
      return file.size
    }, [messages, lineSize])
    await expect(page.getByTestId('event-count')).toHaveText(messages + ' / ' + messages + ' 个事件', { timeout: 90000 })
    const dialog = await open(page)
    await dialog.getByText('全部日志', { exact: true }).click()
    const downloads: string[] = []
    page.on('download', f => downloads.push(f.suggestedFilename()))
    const started = page.waitForEvent('worker', w => w.url().includes('package.worker'))
    await dialog.getByRole('button', { name: '导出分析包' }).click()
    const worker = await started
    const closed = worker.waitForEvent('close')
    await dialog.getByRole('button', { name: '取消' }).click()
    await closed
    await expect(dialog).toBeHidden()
    await open(page)
    await dialog.getByText('全部日志', { exact: true }).click()
    const readHeap = () => page.evaluate(() =>
      (performance as Performance & { memory?: { usedJSHeapSize: number } }).memory?.usedJSHeapSize ?? 0)
    let peak = await readHeap()
    const timer = setInterval(() => {
      void readHeap().then(bytes => { peak = Math.max(peak, bytes) }).catch(() => clearInterval(timer))
    }, 100)
    const start = Date.now()
    const zip = await download(page).finally(() => clearInterval(timer))
    const elapsed = Date.now() - start
    expect(downloads).toHaveLength(1)
    const index = (await zip.file('index.jsonl')!.async('text')).trim().split('\n')
    expect(index).toHaveLength(messages)
    expect(JSON.parse(index[messages - 1]!).lines[1]).toEqual(messages * 500)
    console.log({ bytes, elapsed, pageHeapMiB: Math.round(peak / 2 ** 20), parts: zip.file(/^raw\//).length })
  })
}

test('exports only the checked message with zero context and protects the selection in a narrow dialog', async ({ page }) => {
  await page.goto('/tools/log-timeline-analyzer')
  await page.locator('input[accept=".log,.txt"]').setInputFiles({
    name: 'narrow.log', mimeType: 'text/plain',
    buffer: Buffer.from('08:00:00 SEND S7F20\n08:00:01 SEND S7F20\n08:00:02 SEND S7F20')
  })
  await expect(page.getByTestId('timeline-item')).toHaveCount(3)
  await page.getByTestId('timeline-item').nth(1).locator('.el-checkbox').click()
  const dialog = await open(page)
  await dialog.getByRole('spinbutton').fill('0')
  await dialog.getByText('极简', { exact: true }).click()
  await expect(dialog.getByTestId('ai-summary')).toContainText('共 1 / 3 条报文')
  await page.setViewportSize({ width: 390, height: 760 })
  await expect(dialog.getByRole('button', { name: '导出分析包' })).toBeInViewport()
  expect(await dialog.locator('form').evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true)
  const zip = await download(page)
  expect(JSON.parse(await zip.file('manifest.json')!.async('text'))).toMatchObject({
    scope: 'checked', context: 0, core: [[2, 2]], mode: 'minimal'
  })
  expect(await zip.file('raw/part-0001.log')!.async('text')).toBe('08:00:01 SEND S7F20\n')
})

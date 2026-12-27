import { expect, test } from '@playwright/test'
import { readFile } from 'node:fs/promises'

test('limits drag feedback and imports to the active rule card and log viewer', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto('/tools/log-timeline-analyzer')
  const rules = page.getByRole('tabpanel', { name: '规则' })
  const logs = page.getByTestId('log-pane')
  const count = page.getByTestId('event-count')
  const overlay = page.locator('.drop-overlay')
  const config = await readFile('docs/log-timeline/legacy-rules.json', 'utf8')
  const sample = await readFile('docs/log-timeline/mixed-events.txt', 'utf8')
  const transfer = (files: string[][]) => page.evaluateHandle(items => {
    const data = new DataTransfer()
    for (const [name, body] of items) data.items.add(new File([body!], name!))
    return data
  }, files)
  const json = { dataTransfer: await transfer([['demo.JSON', config]]) }
  const text = { dataTransfer: await transfer([['demo.txt', sample]]) }
  await logs.dispatchEvent('dragenter', text)
  await expect(overlay).toContainText('导入日志')
  await expect(overlay).toHaveCSS('pointer-events', 'none')
  expect(await overlay.boundingBox()).toEqual(await logs.boundingBox())
  await rules.getByText('管理来源').dispatchEvent('dragover', text)
  await expect(overlay).toContainText('导入规则')
  await rules.dispatchEvent('dragleave', text)
  await expect(overlay).toHaveCount(0)
  await rules.dispatchEvent('drop', json)
  await expect(rules.getByText('LotStart')).toBeVisible()
  await logs.dispatchEvent('drop', text)
  await expect(count).toHaveText('4 / 4 个事件')
  await expect(page.locator('.el-loading-mask')).toHaveCount(0)
  await logs.locator('.cm-content').dispatchEvent('drop', json)
  await expect(page.getByText(/日志区仅支持/)).toBeVisible()
  await rules.dispatchEvent('drop', text)
  await expect(page.getByText(/请在规则区拖入单个/)).toBeVisible()
  await rules.dispatchEvent('drop', { dataTransfer: await transfer([['bad.json', '{}']]) })
  await expect(page.getByText(/读取配置文件失败/)).toBeVisible()
  await page.getByRole('tab', { name: '文件', exact: true }).click()
  const files = page.getByRole('tabpanel', { name: '文件' })
  await page.getByRole('button', { name: '查找' }).click()
  const dock = page.getByRole('region', { name: '分析面板' })
  for (const other of [files, count, dock]) {
    await other.dispatchEvent('dragover', text)
    await expect(overlay).toHaveCount(0)
    await other.dispatchEvent('drop', text)
    await expect(count).toHaveText('4 / 4 个事件')
  }
  await expect(files).toContainText('demo.txt')
  const two = { dataTransfer: await transfer([['b.LOG', sample], ['a.txt', sample]]) }
  await logs.locator('.cm-content').dispatchEvent('drop', two)
  await expect(count).toHaveText('8 / 8 个事件')
  await expect(files).toContainText('1. a.txt')
  await page.getByRole('tab', { name: '规则', exact: true }).click()
  const updated = config.replace('LotStart', 'NewStart')
  await rules.dispatchEvent('drop', { dataTransfer: await transfer([['next.json', updated]]) })
  await expect(page.getByTestId('timeline-item').filter({ hasText: 'NewStart' })).toHaveCount(2)
  await expect(count).toHaveText('8 / 8 个事件')
})

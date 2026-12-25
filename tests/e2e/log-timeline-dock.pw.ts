import { test, expect } from '@playwright/test'

test.use({ viewport: { width: 1440, height: 900 } })
test.beforeEach(async ({ page }) => {
  await page.goto('/tools/log-timeline-analyzer')
  await page.locator('input[accept=".json"]').setInputFiles('docs/log-timeline/legacy-rules.json')
  await page.locator('input[accept=".log,.txt"]').setInputFiles('docs/log-timeline/mixed-events.txt')
  await expect(page.getByTestId('event-count')).toHaveText('4 / 4 个事件')
})

test('groups search results, jumps to a hit and inspects all rules on that message', async ({ page }) => {
  await page.getByRole('button', { name: '查找' }).click()
  await page.getByRole('searchbox').fill('LOT001')
  const dock = page.getByRole('region', { name: '分析面板' })
  await dock.getByText('搜索结果').click()
  await dock.getByRole('button', { name: '最大化面板' }).click()
  await dock.getByText('报文 L1 · 2/2').click()
  await expect(page.getByTestId('search-count')).toHaveText('2 / 4')
  await expect(page.getByTestId('status-bar')).toContainText('合并行 10')
  await dock.getByText('报文详情').click()
  await expect(dock).toContainText('同报文 2 个事件')
  await expect(dock).toContainText('[0][1]')
  await dock.getByText('搜索结果').click()
  await dock.getByText('报文 L45 · 1/1').click()
  await expect(page.getByTestId('status-bar')).toContainText('合并行 47')
  await dock.getByText('报文详情').click()
  await expect(dock).toContainText('没有命中')
})

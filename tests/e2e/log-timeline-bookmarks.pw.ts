import { expect, test } from '@playwright/test'

test('keeps reusable search scenes but discards saved ranges on reimport', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto('/tools/log-timeline-analyzer')
  const upload = page.locator('input[accept=".log,.txt"]')
  const load = async () => {
    await upload.setInputFiles('docs/log-timeline/mixed-events.txt')
    await expect(page.getByTestId('event-count')).toHaveText('1 / 1 个事件')
  }
  await load()
  for (const [time, name] of [['10:00:00.001', '标记区间起始点'], ['10:00:02.003', '标记区间结束点']] as const) {
    await page.locator('.cm-line').filter({ hasText: time }).click({ button: 'right' })
    await page.getByRole('menuitem', { name }).click()
  }
  await page.getByRole('button', { name: '查找' }).click()
  await page.getByRole('searchbox').fill('LOT001')
  const dock = page.getByRole('region', { name: '分析面板' })
  await dock.getByText('场景与区间').click()
  await dock.getByLabel('保存名称').fill('样本范围')
  await dock.getByRole('button', { name: '保存区间' }).click()
  await dock.getByLabel('保存名称').fill('批次查找')
  await dock.getByText('保存场景').click()
  await expect(dock).toContainText('样本范围')
  await load()
  await expect(page.getByRole('searchbox')).toBeHidden()
  await dock.getByText('场景与区间').click()
  await expect(dock).not.toContainText('样本范围')
  await dock.getByText('应用').click()
  await expect(page.getByTestId('search-count')).toHaveText('1 / 4')
})

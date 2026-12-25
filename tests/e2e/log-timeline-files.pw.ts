import { test, expect } from '@playwright/test'

test('traces sorted files to their original lines and toggles compact events', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto('/tools/log-timeline-analyzer')
  await page.locator('input[accept=".log,.txt"]').setInputFiles(['b', 'a'].map(name => ({
    name: name + '.log', mimeType: 'text/plain', buffer: Buffer.from('10:00:00 SEND S7F20\n<L>')
  })))
  const bar = page.getByTestId('status-bar')
  await expect(bar).toContainText('2 事件 · 2 条命中报文')
  await page.getByRole('navigation', { name: '工作区布局' }).getByText('文件').click()
  await page.getByRole('button', { name: /b.log.*选择顺序 1/ }).click()
  await expect(bar).toContainText('b.log · 原行 1 · 合并行 3')
  await page.getByRole('button', { name: '紧凑模式' }).click()
  await page.getByTestId('timeline-item').first().click()
  await expect(bar).toContainText('a.log · 原行 1 · 合并行 1')
  await page.getByRole('button', { name: '标准模式' }).click()
  await expect(page.getByTestId('timeline-item').first()).toHaveAttribute('aria-selected', 'true')
})

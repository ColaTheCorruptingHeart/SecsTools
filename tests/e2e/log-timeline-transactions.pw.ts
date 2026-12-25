import { expect, test } from '@playwright/test'

test('jumps across a known transaction and applies a context filter', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto('/tools/log-timeline-analyzer')
  await page.locator('input[accept=".log,.txt"]').setInputFiles({
    name: 'pair.log', mimeType: 'text/plain',
    buffer: Buffer.from('10:15:00 [Session=1] [System Bytes=12] SEND S2F41 W\n<L,1 <A "START">>\n10:15:00.012 [Session=1] [System Bytes=12] RECV S2F42\n10:15:01 SEND S7F20')
  })
  const dock = page.getByRole('region', { name: '分析面板' })
  await expect(page.getByTestId('event-count')).toHaveText('2 / 2 个事件')
  await dock.getByText('报文详情').click()
  await dock.getByText('响应 L3 · 12 ms').click()
  await expect(dock.getByText('请求 L1 · 12 ms')).toBeVisible()
  await page.getByTestId('timeline-item').first().click({ button: 'right' })
  await page.getByRole('menuitem', { name: '仅看相同关键值' }).click()
  await expect(page.getByTestId('event-count')).toHaveText('1 / 2 个事件')
  await dock.getByText('统计', { exact: true }).click()
  await expect(dock).toContainText('可见 1 个事件')
  await dock.getByText('事务耗时').click()
  await expect(dock).toContainText('平均 12.0 ms')
  await dock.getByText('L2', { exact: true }).click()
  await expect(page.getByTestId('status-bar')).toContainText('合并行 2')
})

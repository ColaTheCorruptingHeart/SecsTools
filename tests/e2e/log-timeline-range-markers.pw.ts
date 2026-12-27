import { expect, test } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import JSZip from 'jszip'

const rangeMarkerLog = `01:00:00 SEND S2F41 W
<L,2
  <A 'START'>
  <L,0
  >
>.

01:00:01 SEND S1F1 W
<L,0
>.`

test('syncs range points to existing and virtual timeline nodes', async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto('/tools/log-timeline-analyzer')
  await page.waitForLoadState('networkidle')

  await page.locator('input[type="file"][accept=".log,.txt"]').setInputFiles({
    name: 'range-markers.log',
    mimeType: 'text/plain',
    buffer: Buffer.from(rangeMarkerLog)
  })

  await expect(page.locator('.el-loading-mask')).toHaveCount(0)
  const businessItem = page.getByTestId('timeline-item').filter({ hasText: 'RCMD: START' })
  await expect(businessItem).toBeVisible()

  await page.locator('.cm-line').filter({ hasText: 'SEND S2F41' }).click({ button: 'right' })
  await page.getByRole('menuitem', { name: '标记区间起始点' }).click()
  await expect(businessItem).toHaveAttribute('data-range-markers', 'start')
  await expect(businessItem.getByText('起点', { exact: true })).toBeVisible()

  await page.locator('.cm-line').filter({ hasText: 'SEND S1F1' }).click({ button: 'right' })
  await page.getByRole('menuitem', { name: '标记区间结束点' }).click()

  const virtualItem = page.getByTestId('timeline-item').filter({ hasText: '区间结束点' })
  await expect(virtualItem).toBeVisible()
  await expect(virtualItem).toHaveAttribute('data-timeline-item-type', 'RangeMarker')
  await expect(virtualItem).toHaveAttribute('data-range-markers', 'end')
  await expect(virtualItem.locator('input[type="checkbox"]')).toHaveCount(0)
  await expect(page.getByTestId('timeline-item').locator('input[type="checkbox"]')).toHaveCount(1)

  await page.screenshot({ path: testInfo.outputPath('range-markers-desktop.png'), fullPage: true })

  await page.setViewportSize({ width: 390, height: 844 })
  await page.getByRole('button', { name: '展开时间线' }).click()
  await virtualItem.scrollIntoViewIfNeeded()
  await expect(virtualItem).toBeVisible()
  const horizontalOverflow = await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth)
  expect(horizontalOverflow).toBe(false)
  await page.screenshot({ path: testInfo.outputPath('range-markers-mobile.png'), fullPage: true })
})

test('uses traceable names for matched-log and command-set downloads', async ({ page }, info) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto('/tools/log-timeline-analyzer')
  await page.waitForLoadState('networkidle')

  await page.locator('input[type="file"][accept=".log,.txt"]').setInputFiles({
    name: 'equipment-log-20260916.log',
    mimeType: 'text/plain',
    buffer: Buffer.from(rangeMarkerLog)
  })
  await expect(page.locator('.el-loading-mask')).toHaveCount(0)
  await expect(page.getByTestId('timeline-item').filter({ hasText: 'RCMD: START' })).toBeVisible()

  const trigger = page.getByRole('button', { name: '导出', exact: true })
  await expect(page.getByText('保留时间行')).toBeHidden()
  await trigger.click()
  const logDialog = page.getByRole('dialog', { name: '导出时间线与报文' })
  await expect(logDialog).toBeVisible()
  await logDialog.locator('.el-select input').fill('EQ/01')
  await page.getByRole('option', { name: 'EQ/01', exact: true }).click()
  await logDialog.locator('.el-form-item').filter({ hasText: '批次号' }).locator('input').fill('LOT 42')
  await expect(logDialog.getByText(/^EQ-01_LOT-42_2026-09-16_[A-F0-9]{12}\.log$/)).toBeVisible()
  await page.screenshot({ path: info.outputPath('export-log.png') })

  const logDownloadPromise = page.waitForEvent('download')
  await logDialog.getByRole('button', { name: '导出日志' }).click()
  const logDownload = await logDownloadPromise
  expect(logDownload.suggestedFilename()).toMatch(/^EQ-01_LOT-42_2026-09-16_[A-F0-9]{12}\.log$/)

  const log = await readFile(await logDownload.path(), 'utf8')
  expect(log).toContain('01:00:00 SEND S2F41 W')
  expect(log).not.toContain('S1F1')
  await trigger.click()
  await logDialog.getByText('ZIP', { exact: true }).click()
  await logDialog.getByText('保留时间行').click()
  await expect(logDialog.getByText(/^timeline-command-set_2026-09-16_[A-F0-9]{12}\.zip$/)).toBeVisible()

  const zipDownloadPromise = page.waitForEvent('download')
  await logDialog.getByRole('button', { name: '导出压缩包' }).click()
  const zipDownload = await zipDownloadPromise
  expect(zipDownload.suggestedFilename()).toMatch(/^timeline-command-set_2026-09-16_[A-F0-9]{12}\.zip$/)
  const zip = await JSZip.loadAsync(await readFile(await zipDownload.path()))
  expect(Object.keys(zip.files)).toHaveLength(1)
  const text = await Object.values(zip.files)[0]!.async('string')
  expect(text).toMatch(/^S2F41 W\n/)
  expect(text).toContain('START')
})

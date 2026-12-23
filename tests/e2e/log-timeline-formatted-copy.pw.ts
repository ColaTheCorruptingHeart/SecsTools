import { expect, test } from '@playwright/test'

const eventReportLog = `18:01:51.759 RECV S6F11:EventReportSend W [D=0] [len=47] [SB=100868]
                    <L,3
                        <U4,1  '2028'>
                        <U4,1  '5'>
                        <L,1 [RPTIDCOUNT]
                            <L,2
                                <U4,1  '1000'>
                                <L,2 [VCOUNT]
                                    <U4,1  '1'>
                                    <A,3 [V] 'LP1'>
                                >
                            >
                        >
                    >.`

const expectedFormattedMessage = `S6F11 W
<L
    <U4 '2028'>
    <U4 '5'>
    <L
        <L
            <U4 '1000'>
            <L
                <U4 '1'>
                <A 'LP1'>
            >
        >
    >
>.`

test('copies a timeline message without length indicators, matching the SML formatter', async ({ page, context, baseURL }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await context.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: baseURL })
  const readClipboardText = () => page.evaluate(async () =>
    (await navigator.clipboard.readText()).replace(/\r\n/g, '\n')
  )
  await page.goto('/tools/log-timeline-analyzer')
  await page.waitForLoadState('networkidle')

  await page.locator('input[type="file"][accept=".log,.txt"]').setInputFiles({
    name: 'event-report.log',
    mimeType: 'text/plain',
    buffer: Buffer.from(eventReportLog)
  })
  await expect(page.locator('.el-loading-mask')).toHaveCount(0)

  const header = page.locator('.cm-line').filter({ hasText: 'RECV S6F11' })
  const menu = page.getByRole('menu', { name: '消息块操作' })
  await header.click({ button: 'right' })
  await menu.getByRole('menuitem', { name: '复制消息块', exact: true }).click()
  await expect.poll(readClipboardText).toBe(eventReportLog)

  await header.click({ button: 'right' })
  await menu.getByRole('menuitem', { name: '复制格式化消息块', exact: true }).click()
  await expect.poll(readClipboardText).toBe(expectedFormattedMessage)

  await page.goto('/tools/secs-sml')
  await page.locator('textarea[placeholder="请输入原始日志..."]').fill(eventReportLog)
  await page.getByRole('button', { name: '格式化', exact: true }).click()
  await page.evaluate(() => navigator.clipboard.writeText(''))
  await page.getByRole('button', { name: '复制结果', exact: true }).click()
  await expect.poll(readClipboardText).toBe(expectedFormattedMessage)
})

import { readFileSync } from 'node:fs'
import { expect, test } from '@playwright/test'
import { parseReleaseNotes, RELEASE_ACKNOWLEDGEMENT_STORAGE_KEY } from '../../src/config/releaseNotes'

const releases = parseReleaseNotes(readFileSync('CHANGELOG.md', 'utf8'))
const latestRelease = releases[0]

test.use({ storageState: { cookies: [], origins: [] } })

test('shows the latest release once and keeps it manually accessible', async ({ page }) => {
  await page.goto('/home')
  await page.waitForLoadState('networkidle')

  const dialog = page.getByRole('dialog', { name: '版本更新内容' })
  await expect(dialog).toBeVisible()
  await expect(dialog.getByText(latestRelease.title)).toBeVisible()
  await expect(dialog.getByText(`v${latestRelease.version}`, { exact: true })).toBeVisible()

  await dialog.getByRole('button', { name: '我知道了' }).click()
  await expect(dialog).toBeHidden()

  await page.reload()
  await page.waitForLoadState('networkidle')
  await expect(dialog).toBeHidden()

  await page.getByRole('button', { name: '查看版本更新' }).click()
  await expect(dialog).toBeVisible()
})

test('shows the release again when the user chooses a later reminder', async ({ page }) => {
  await page.goto('/home')
  await page.waitForLoadState('networkidle')

  const dialog = page.getByRole('dialog', { name: '版本更新内容' })
  await expect(dialog).toBeVisible()
  await dialog.getByRole('button', { name: '稍后提醒' }).click()
  await expect(dialog).toBeHidden()

  await page.reload()
  await page.waitForLoadState('networkidle')
  await expect(dialog).toBeVisible()
})

test('browses every release and acknowledges only the current version', async ({ page }) => {
  await page.goto('/home')
  const dialog = page.getByRole('dialog', { name: '版本更新内容' })
  const versions = dialog.getByRole('navigation', { name: '版本历史' })
  const article = dialog.getByRole('article')
  await expect(dialog.getByRole('combobox')).toHaveCount(0)
  await expect(versions.getByRole('button')).toHaveCount(releases.length)
  for (const release of releases) {
    const button = versions.getByRole('button', { name: 'v' + release.version })
    await button.click()
    await expect(button).toHaveAttribute('aria-current', 'true')
    await expect(button).toContainText(release.date)
    await expect(article.getByRole('heading', { level: 2 })).toHaveText(release.title)
    await expect(article.locator('p')).toHaveText(release.summary)
    await expect(article.getByRole('heading', { level: 3 })).toHaveText(release.sections.map(s => s.title))
    await expect(article.getByRole('listitem')).toHaveText(release.sections.flatMap(s => s.items))
    await expect(article).toHaveJSProperty('scrollTop', 0)
    await article.evaluate(el => { el.scrollTop = el.scrollHeight })
  }

  const acknowledged = () => page.evaluate(key => localStorage.getItem(key), RELEASE_ACKNOWLEDGEMENT_STORAGE_KEY)
  expect(await acknowledged()).toBeNull()
  await dialog.getByRole('button', { name: '我知道了' }).click()
  await expect(dialog).toBeHidden()
  expect(await acknowledged()).toBe(latestRelease.version)
  await page.getByRole('button', { name: '查看版本更新' }).click()
  await expect(article.getByRole('heading', { level: 2 })).toHaveText(latestRelease.title)
  await expect(article).toHaveJSProperty('scrollTop', 0)
})

test('keeps only the version picker on narrow screens', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 630 })
  await page.goto('/home')
  const dialog = page.getByRole('dialog', { name: '版本更新内容' })
  const picker = dialog.getByRole('combobox', { name: '选择版本' })
  await expect(dialog.getByRole('combobox')).toHaveCount(1)
  await expect(dialog.getByRole('heading', { name: latestRelease.title })).toBeInViewport()
  await picker.selectOption({ index: releases.length - 1 })
  await expect(dialog.getByRole('heading', { name: '首个带版本号的 SECS 工具箱' })).toBeInViewport()
  await expect(dialog.getByRole('button', { name: '我知道了' })).toBeInViewport()
  expect(await dialog.evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true)
})

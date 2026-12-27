export interface ReleaseNoteSection {
  title: string
  items: readonly string[]
}

export interface ReleaseNote {
  version: string
  date: string
  title: string
  summary: string
  sections: readonly ReleaseNoteSection[]
}

export const RELEASE_ACKNOWLEDGEMENT_STORAGE_KEY = 'secs-tools:last-acknowledged-release'

// CHANGELOG.md is also the in-app copy. Only versioned sections go into the dialog.
export function parseReleaseNotes(markdown: string): [ReleaseNote, ...ReleaseNote[]] {
  const releases: ReleaseNote[] = []
  for (const block of markdown.split(/^## /m).slice(1)) {
    const [header, ...lines] = block.split(/\r?\n/).map(line => line.trim()).filter(Boolean)
    if (header === '未发布') continue

    const [, version, date] = header?.match(/^(\d+\.\d+\.\d+) - (\d{4}-\d{2}-\d{2})$/) ?? []
    const title = lines.shift()?.match(/^\*\*(.+)\*\*$/)?.[1]
    const summary = lines.shift()
    if (!version || !date || !title || !summary || summary.startsWith('#')) {
      throw new Error('CHANGELOG.md 缺少版本、日期、标题或摘要：' + header)
    }
    const previous = releases[releases.length - 1]
    if (previous && previous.version.localeCompare(version, 'en', { numeric: true }) <= 0) {
      throw new Error('CHANGELOG.md 版本须从新到旧且不得重复：' + version)
    }

    const sections: ReleaseNoteSection[] = []
    let items: string[] | undefined
    for (const line of lines) {
      if (line.startsWith('### ')) {
        items = []
        sections.push({ title: line.slice(4), items })
      } else if (items && line.startsWith('- ')) {
        items.push(line.slice(2))
      } else {
        throw new Error('CHANGELOG.md 需要分类标题或列表项：' + line)
      }
    }
    if (!sections.length || sections.some(section => !section.items.length)) {
      throw new Error('CHANGELOG.md 缺少分类或更新条目：' + version)
    }
    releases.push({ version, date, title, summary, sections })
  }

  const [latest, ...history] = releases
  if (!latest) throw new Error('CHANGELOG.md 缺少已发布版本')
  return [latest, ...history]
}

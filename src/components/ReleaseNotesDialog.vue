<template>
  <el-dialog
    v-model="visible"
    class="release-notes-dialog"
    title="版本更新内容"
    width="min(900px, calc(100vw - 24px))"
    align-center
    append-to-body
    destroy-on-close
  >
    <template #header>
      <div class="flex items-center gap-2">
        <el-icon class="text-primary" :size="19"><Clock /></el-icon>
        <span class="text-base font-semibold text-fg">版本更新</span>
        <span class="text-xs text-fg-regular">共 {{ releases.length }} 个版本</span>
      </div>
    </template>

    <div class="release-reader">
      <nav aria-label="版本历史" class="release-list">
        <button
          v-for="release in releases"
          :key="release.version"
          type="button"
          :aria-current="selected === release ? 'true' : undefined"
          class="release-link"
          @click="selected = release"
        >
          <span class="font-mono text-sm font-semibold">v{{ release.version }}</span>
          <span v-if="release === latestRelease" class="ml-2 text-xs">当前</span>
          <time class="block text-xs tabular-nums text-fg-regular">{{ release.date }}</time>
        </button>
      </nav>

      <select v-model="selected" aria-label="选择版本" class="release-picker">
        <option v-for="release in releases" :key="release.version" :value="release">
          v{{ release.version }} · {{ release.date }}{{ release === latestRelease ? '（当前）' : '' }}
        </option>
      </select>

      <article
        :key="selected.version"
        class="release-content"
        tabindex="0"
        :aria-label="'v' + selected.version + ' 更新内容'"
      >
        <h2 aria-live="polite" class="m-0 text-xl leading-7 font-semibold text-fg">
          {{ selected.title }}
        </h2>
        <p class="mt-2 mb-0 text-sm leading-6 text-fg-regular">{{ selected.summary }}</p>

        <section
          v-for="section in selected.sections"
          :key="section.title"
          class="mt-5 border-t border-border-lighter pt-4"
        >
          <h3 class="m-0 text-[15px] leading-6 font-semibold text-fg">{{ section.title }}</h3>
          <ul class="mt-2 mb-0 list-disc space-y-2 pl-4 text-sm leading-6 text-fg-regular marker:text-primary">
            <li v-for="item in section.items" :key="item" class="pl-1">{{ item }}</li>
          </ul>
        </section>
      </article>
    </div>

    <template #footer>
      <div class="flex items-center justify-end">
        <el-button @click="visible = false">稍后提醒</el-button>
        <el-button type="primary" @click="acknowledge">我知道了</el-button>
      </div>
    </template>
  </el-dialog>
</template>

<script setup lang="ts">
import { onMounted, ref, shallowRef } from 'vue'
import { Clock } from '@element-plus/icons-vue'
import changelog from '../../CHANGELOG.md?raw'
import { appVersion } from '../config/appVersion'
import { parseReleaseNotes, RELEASE_ACKNOWLEDGEMENT_STORAGE_KEY } from '../config/releaseNotes'

const releases = parseReleaseNotes(changelog)
const latestRelease = releases[0]
const selected = shallowRef(latestRelease)
const visible = ref(false)

const readAcknowledgedVersion = () => {
  try {
    return localStorage.getItem(RELEASE_ACKNOWLEDGEMENT_STORAGE_KEY)
  } catch {
    return null
  }
}

const acknowledge = () => {
  try {
    localStorage.setItem(RELEASE_ACKNOWLEDGEMENT_STORAGE_KEY, latestRelease.version)
  } catch {
    // The dialog can still be closed when browser storage is unavailable.
  }
  visible.value = false
}

const open = () => {
  selected.value = latestRelease
  visible.value = true
}

onMounted(() => {
  if (latestRelease.version === appVersion && readAcknowledgedVersion() !== appVersion) {
    open()
  }
})

defineExpose({ open })
</script>

<style>
.release-notes-dialog.el-dialog {
  padding: 0;
  overflow: hidden;
}

.release-notes-dialog .el-dialog__header {
  padding: 14px 44px 14px 20px;
  border-bottom: 1px solid var(--el-border-color-lighter);
}

.release-notes-dialog .el-dialog__headerbtn {
  top: 4px;
}

.release-notes-dialog .el-dialog__footer {
  padding: 12px 20px;
  border-top: 1px solid var(--el-border-color-lighter);
}

.release-reader {
  display: grid;
  grid-template-columns: 168px minmax(0, 1fr);
  grid-template-rows: minmax(0, 1fr);
  height: min(610px, 74dvh, 100dvh - 136px);
}

.release-picker {
  display: none;
}

.release-list,
.release-content {
  overflow-y: auto;
  overscroll-behavior: contain;
  scrollbar-width: thin;
}

.release-list {
  background: var(--el-fill-color-lighter);
  border-right: 1px solid var(--el-border-color-lighter);
  padding: 10px 8px;
}

.release-link {
  position: relative;
  width: 100%;
  padding: 10px 0 10px 32px;
  text-align: left;
  color: var(--el-text-color-primary);
  border-radius: 6px;
  cursor: pointer;
}

.release-link::before,
.release-link::after {
  content: '';
  position: absolute;
  background: var(--el-border-color-darker);
}

.release-link::before {
  top: 0;
  bottom: 0;
  left: 15px;
  width: 1px;
}

.release-link:first-child::before { top: 21px; }
.release-link:last-child::before { bottom: calc(100% - 21px); }

.release-link::after {
  left: 12px;
  top: 18px;
  width: 7px;
  height: 7px;
  border-radius: 50%;
}

.release-link:hover { background: var(--el-fill-color); }

.release-link[aria-current] {
  background: var(--el-color-primary-light-9);
  color: var(--el-color-primary-dark-2);
}

.release-link[aria-current]::after {
  background: var(--el-color-primary);
  box-shadow: 0 0 0 3px var(--el-color-primary-light-7);
}

.release-content {
  padding: 24px 28px;
  overflow-wrap: anywhere;
}

.release-reader :focus-visible {
  outline: 2px solid var(--el-color-primary);
  outline-offset: -2px;
}

@media (max-width: 680px) {
  .release-reader {
    grid-template-columns: minmax(0, 1fr);
    grid-template-rows: auto minmax(0, 1fr);
  }

  .release-list { display: none; }

  .release-picker {
    display: block;
    margin: 12px 16px 4px;
    padding: 7px 10px;
    color: var(--el-text-color-primary);
    background: var(--el-fill-color-lighter);
    border: 1px solid var(--el-border-color);
    border-radius: 4px;
  }

  .release-content { padding: 12px 16px 20px; }
}
</style>

// 浏览器会截断超长元素。压缩可滚动距离，保留视口尺寸，首尾仍能精确对齐。
const MAX_TRACK = 16_000_000

export function virtualScroll(total: number, viewport: number) {
  const track = Math.min(total, MAX_TRACK)
  const scale = total <= track ? 1 : (total - viewport) / Math.max(1, track - viewport)
  return { track, scale }
}

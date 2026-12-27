// 导入上限按所有文件合计。渲染阈值只控制装饰，不影响分析和计数。
export const LOG_TIMELINE_LIMITS = {
  importMaxBytes: 250 * 1024 * 1024,
  importMaxLines: 2_000_000,
  highlightDecorationMaxCount: 1_500,
  scrollMarkerSampleMaxCount: 800
} as const

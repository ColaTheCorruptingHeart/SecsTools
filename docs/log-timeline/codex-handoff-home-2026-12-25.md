# SECS 日志时间线分析 · 回家续接

2026-12-25 ｜ `SecsTools` ｜ `refactoring` ｜ `/tools/log-timeline-analyzer`

**先核对家里仓库是否包含 `fcd2cc9`。** 公司端已完成第二轮七个阶段、桌面布局调整、来源专属字典和 200 万行优化。[旧交接](codex-handoff.md)下半部分的阶段规划和移动端建议已过时。当前没有未完成的开发指令。用户最后询问了悬浮蓝线的设计意图，已答复，尚未要求修复。

## 1. 换机先核对版本

在家里仓库根目录运行以下只读命令。

```powershell
git status --short --branch
git branch -vv
git log -15 --oneline --decorate
git branch -a --contains fcd2cc9
```

写本文前，公司端工作区干净，功能提交为 `fcd2cc96df4935b2912ad0754bf0f559924fc42b`，比本机记录的 `origin/refactoring`（`1f0e86a`）多 12 个提交。本文另作本地提交。这个快照无法说明用户离开公司后是否已经推送。

- 若本地 `refactoring` 已包含该功能提交，保留后续提交和未提交改动。若查不到，可用 `git fetch origin` 刷新远端引用，再核对分支。若只有远端包含该提交、两端分叉或仍缺提交，向用户说明具体差异，保留现场，避免在旧版上重复开发。
- 用户允许在 `refactoring` 分阶段本地提交。**不要合并、执行 `git pull` 或推送，也不要逐次请求推送授权。** 用户会统一推送。
- 用户只需要桌面端。日志在浏览器本地处理，测试和提交仅用合成或脱敏数据。操作说明见 [README](../../README.md)，开发约定见[贡献指南](../../CONTRIBUTING.md)。

## 2. 最近一次讨论的蓝线

用户截图中，鼠标悬停在多行 S6F3 报文上时，整块浅蓝底、左侧 3 px 蓝色竖条是预期效果。块内还出现了间距不一的蓝色细横线，部分仅在右端出现一截。这些横线没有设计用途。原图在公司端临时目录，未放入仓库。

[页面入口](../../src/views/tools/LogTimelineAnalyzer.vue) 的 `getHoverBlockExtension` 逐行应用 `Decoration.line`。`.cm-log-hover-block` 使用浅蓝背景和 `box-shadow: inset 3px 0 0 var(--el-color-primary)`。可在 `3530c49`、`246accc` 追溯这套高亮。分数行高或缩放造成逐行阴影接缝只是推测，尚未稳定复现或确认原因。多文件拼接处的红线由 `.cm-file-boundary::before` 单独绘制，应保留。

若用户要求排查，可导入[混合日志](mixed-events.txt)，悬停第 15–21 行的 S6F3 和首条较长报文，在 Edge 的 100%、125%、150% 缩放下对比。记录实际行高和 `devicePixelRatio`，在开发者工具里临时关闭该阴影，观察横线是否随之消失。若调整样式，复核左侧竖条连续、选区和搜索高亮可见、文件分界正常，且行高和定位不变。

## 3. 现在的工作区与实现

| 范围 | 当前行为与关键入口 |
| --- | --- |
| 工作区（`b589ff7`、`429d106`、`132c01d`） | 进入页面隐藏面包屑栏，退出恢复。左侧文件与规则 Tab，默认规则。中间日志，右侧时间线。左右可折至 32 px，底部分析面板可折叠、调高、最大化。布局保存至 `secs.timeline.layout.v3`。日志保留定制滚动条，其余使用 Element Plus。 |
| 搜索与分析（`ed0aba3` 至 `7263b65`） | 搜索结果按报文分组、按命中位置连续编号。底部含报文详情、诊断、SML 树、样本预览、上下文和统计。请求响应只在同文件内依据明确事务字段配对。筛选预设和搜索场景在当前页面复用，重新导入清空命名区间。 |
| 文件与规则（`8ad05ed`） | 按文件名合并、分文件切分报文。[文件分界](../../src/views/tools/log-timeline/fileBoundaries.ts)只加行装饰。规则区三个面板可折叠、调高。[字典索引](../../src/views/tools/log-timeline/rules.ts)按来源 ID 和 CEID 查找，专属优先，缺项回退 Public。Public 无 `dictionaryId`，专属用 `ceidExtractors[].id`，含专属条目时导出 v3，兼容旧版和 v2。 |
| 大日志（`fcd2cc9`） | [总上限](../../src/views/tools/log-timeline/config.ts)为 250 MiB 且合并后至多 2,000,000 行。大文件分 4 MiB 解码，保留跨块 UTF-8 和 CRLF。[分段构建 CodeMirror Text](../../src/views/tools/log-timeline/logDocument.ts)，Worker [分批回传](../../src/views/tools/log-timeline/workerBatches.ts)，收齐后更新。时间线和底部列表共用[虚拟滚动](../../src/views/tools/log-timeline/virtualScroll.ts)，物理高度上限 1,600 万像素。 |

后续改动要分别核对报文、事件、命中位置三种计数。筛选后再搜索，联动时间线不能反向缩小搜索范围。当前定位与勾选独立，导出按报文去重。换文件或离开页面要停止旧任务，不能让过期结果覆盖新数据。调整布局、搜索、筛选、改色无需重新解析。

## 4. 换机验证

使用 Node.js `^20.19.0` 或 `>=22.12.0`、npm 10+。缺少依赖时执行 `npm ci`。手动检查用 `npm run dev`，打开 `http://localhost:63897/tools/log-timeline-analyzer`。自动化由 [Playwright](../../playwright.config.ts) 启动或复用服务，Windows 默认使用 Edge。

手动检查时先导入[旧规则](legacy-rules.json)，再导入[混合日志](mixed-events.txt)。初始应有 4 个事件，额外启用 S6F3 和自定义 S6F13 后应有 6 个事件、5 条命中报文。清空筛选，全文搜索 `LOT001` 应有 4 处、3 条报文，分别定位到第 9、10、28、47 行。

```powershell
npm test -- log-timeline sml-consumers secs-log/
npm run type-check
npm run test:e2e -- log-timeline --workers=1
npm run build
git diff --check
```

按需在单独的 PowerShell 窗口运行[大日志回归](../../tests/e2e/log-timeline-large.pw.ts)。启用的三项高内存用例覆盖 90 万行搜索、200 万行末尾定位、超出字节或行数上限。200 万行用例生成 50 万条报文和 100 万个事件，检查两种时间线模式、方向键和原文双击定位。

```powershell
$env:TIMELINE_STRESS = '1'
npm run test:e2e -- log-timeline-large --workers=1
```

### 公司端历史结果

- 相关单测 69 项通过。全量 `npm test` 为 89/91，已有两项 SML 构造器失败，涉及模板严格解析及复制格式化。换机后以实际输出为准。
- 生产构建每组独立运行三轮。对比 `8ad05ed`（仅测试时临时放宽限制）与 `fcd2cc9`，200 万行 91.45 MiB 单文件加载中位数从 1,158 ms 降至 572 ms，50 万条 CEID 场景从 5,826 ms 降至 3,848 ms，后者最长主线程任务中位数从 1,190 ms 降至 81 ms。
- 同时达到两项上限的 CRLF 样本加载中位数为 1,080 ms，渲染进程私有内存采样峰值最高为 1,586 MiB。计时从选中文件到完整事件计数出现后两帧，排除样本生成和磁盘读取。以上均为合成数据，尚未用现场大日志复测。换机时用功能断言验收，机器间耗时仅供参考。

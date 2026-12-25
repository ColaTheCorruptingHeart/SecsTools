# SECS Tools

一款专为半导体设备联机、调试与现场排障打造的 SECS/GEM 工具箱，由 FAB 一线 EAP 工程师以 Vibe Coding 开发。

SECS Tools 将常用的 SML 报文处理、SECS 日志分析、SVID 提取、Slot Map 转换和 RecipeBody 分析能力集中在一个 Web 应用中。项目采用纯前端架构，业务数据直接在浏览器内处理，无需配套后端服务，适合本地运行、内网部署或托管为静态站点。


## 为什么使用 SECS Tools

- **贴近工程现场**：围绕设备接入、报文联调、日志定位等真实场景设计，而不是通用工具的简单集合。
- **数据留在本地**：报文、日志与配方数据在浏览器端完成解析；偏好设置和少量历史记录保存在 `localStorage`。
- **兼容多种输入**：SML 解析器支持类型别名、计数写法、字段标签、注释、多根节点和常见日志包装格式。
- **大输入更流畅**：格式化、日志分析、语义对比和 RecipeBody 分析等重任务通过 Web Worker 执行。
- **便于私有化部署**：构建产物为静态文件，并提供 PWA 支持，可安装为桌面式 Web 应用。

## 内置工具

| 分类 | 工具 | 能力 |
| --- | --- | --- |
| 通用数据处理 | JSON 格式化 | 校验、格式化与压缩 JSON 数据 |
| 通用数据处理 | 进制转换 | 批量进行进制转换，并保留本地历史记录 |
| 通用数据处理 | ASCII / Hex 转换 | 大块文本、ASCII 与十六进制数据互转 |
| 通用数据处理 | 通用差异对比 | 左右并排比较文本，支持大文本按需渲染 |
| SECS 报文 | SML 构造器 | 通过参数表、结构树或 GEM 模板创建 SML，支持严格校验、长度标识和节点上下文操作 |
| SECS 报文 | SECS SML 格式化 | 格式化原始报文，提供宽松/严格解析、诊断定位和层级路径点选 |
| SECS 报文 | S1F12 SVID 提取 | 从 S1F12 中提取 SVID、SVNAME 和 UNITS，支持备注编辑与结构化命名的 CSV 导出 |
| SECS 报文 | S1F3 生成器 | 根据 SVID 列表生成指定数据格式的 S1F3 W 命令 |
| SECS 报文 | S1F4 解析 | 将 S1F4 返回值与 SVNAME 映射顺序对齐展示 |
| SECS 报文 | Slot 转换工具 | 在 25 槽位、数字映射、map、U1 List、反相结果和区间表达式之间转换 |
| SECS 报文 | RecipeBody 分析器 | 统一分析 PPBODY、Hex、字节数组和文件输入，并支持无损导出 |
| 日志分析 | SECS 日志时间线分析 | 支持 CEID 多来源、日志搜索与报文计数、组合筛选、区间标记和去重导出 |
| 日志分析 | SECS 日志语义差异 | 按消息块、字段路径与关键语义比较两份 SECS/SML 作业日志 |

## 日志时间线分析

在“场景与区间”中为筛选、分析场景（筛选与搜索选项）或已标记区间命名。应用区间后可按原流程导出。换文件后仅保留筛选和场景，刷新页面后全部清空。

报文详情支持前后跳转。同一文件内，头部明确给出 Session、System Bytes、方向及请求 W 位时，尝试匹配唯一的相邻功能号请求与响应。时间倒退且无日期时耗时未确定，仅显式 TIMEOUT 标记表示超时。右键时间线可快速筛选同类事件。

“诊断”可跳至规则解析时报告的行列。“SML 树”按需解析当前报文，点击节点定位原文。“规则预览”可用当前报文或自填样本检查已启用的规则，区分解析失败、路径缺失与未命中。

底部“搜索结果”按报文分组，点击命中片段定位原文。“报文详情”展示当前报文的全部事件、规则来源、路径与取值。面板支持收起和最大化。

通过工作区活动栏查看文件选择顺序、合并行范围并跳转。状态栏显示原文件行号、报文数、可见事件、命中报文及诊断数。时间线可切换标准和紧凑模式。

工作区顶部可切换规则栏和时间线，拖动分隔条或聚焦后用左右方向键调整宽度，按住 Shift 加大步长。窄屏通过顶部按钮切换面板。浏览器记住栏宽和折叠偏好，右上角可恢复默认布局。

1. 在左栏导入规则，或在“CEID 事件字典”中按每行 `1001=LotStart` 的格式导入事件。打开“管理来源”，勾选 S6F11、S6F3，或填写自定义报文和从 0 开始的路径。多个来源可以同时启用。相同报文的相同 CEID 只显示一次，将指针停在事件描述上可查看来源和行号。
2. 加载日志后，按 `Ctrl+F` 或点击“查找”。计数器显示当前位置和总处数，旁边单列涉及的报文数。用 `Enter` 或 `F3` 前进，按住 `Shift` 反向跳转，`Esc` 关闭。支持区分大小写、全词和正则，零长度命中不计数。
3. 右侧可分别多选 SxFy、CEID、关键值和规则来源。打开下拉框，点击“包含 ⇄”切换排除。每项内匹配任一值，不同条件同时生效。点击标签上的叉号移除单个条件。
4. 选择“当前筛选报文”可在符合右侧条件的完整报文中查找。勾选“仅显示命中报文”可让时间线只保留搜索命中报文的已有事件。关闭搜索会保留原筛选条件。筛选隐藏的勾选会保留，导出只使用当前可见事件，同一报文只导出一次。

可使用[旧版规则样本](docs/log-timeline/legacy-rules.json)和[合成日志](docs/log-timeline/mixed-events.txt)试用。旧配置会保留原启用模式。新版导出包含 `schemaVersion: 2` 和 `ceidExtractors`，需要使用旧版工具时请保留原配置文件。

## 快速开始

### 环境要求

- Node.js `^20.19.0` 或 `>=22.12.0`
- npm 10 或更高版本

### 本地开发

```bash
git clone https://github.com/ColaTheCorruptingHeart/SecsTools.git
cd SecsTools
npm install
npm run dev
```

开发服务器默认运行在 <http://localhost:63897>。

### 构建与预览

```bash
npm run build
npm run preview
```

生产构建输出到 `dist/`。`npm run build` 会先执行 Vue/TypeScript 类型检查，再生成构建产物。

## 常用命令

| 命令 | 说明 |
| --- | --- |
| `npm run dev` | 启动 Vite 开发服务器 |
| `npm run build` | 执行类型检查并构建生产版本 |
| `npm run build-only` | 仅执行 Vite 构建 |
| `npm run type-check` | 执行 Vue 与 TypeScript 类型检查 |
| `npm run lint` | 使用 Oxlint 和 ESLint 检查并自动修复代码 |
| `npm test` | 运行 Vitest 单元测试与集成测试 |
| `npm run test:watch` | 以监听模式运行 Vitest |
| `npm run test:e2e` | 运行 Playwright 端到端测试 |
| `npm run preview` | 本地预览生产构建 |

首次运行端到端测试时，可能需要安装 Playwright 浏览器：

```bash
npx playwright install chromium
```

## 部署

`dist/` 可以部署到任意静态文件服务。项目使用 Vue Router 的 History 模式，部署时需要将无法匹配的前端路由回退到 `index.html`；否则直接访问 `/tools/...` 地址时可能返回 404。

若要启用完整的 PWA 安装与缓存能力，生产环境应通过 HTTPS 提供服务（`localhost` 除外）。

## 技术栈

- [Vue 3](https://vuejs.org/) + [TypeScript](https://www.typescriptlang.org/)
- [Vite](https://vite.dev/) + [Vue Router](https://router.vuejs.org/)
- [Element Plus](https://element-plus.org/) + [Tailwind CSS](https://tailwindcss.com/)
- [CodeMirror 6](https://codemirror.net/)
- [Vitest](https://vitest.dev/) + [Playwright](https://playwright.dev/)
- [vite-plugin-pwa](https://vite-pwa-org.netlify.app/)

界面状态与交互色以 Element Plus 语义色为准，Tailwind CSS 主要负责布局和语义类映射。SML 数据类型、日志规则和差异标记保留独立的业务辨识色。

## 项目结构

```text
SecsTools/
├─ src/
│  ├─ components/        通用组件
│  ├─ composables/       可复用的组合式逻辑
│  ├─ config/            工具清单、版本与更新说明
│  ├─ layout/            应用布局
│  ├─ router/            路由配置
│  └─ views/tools/       工具页面、领域逻辑与 Web Worker
├─ tests/e2e/            Playwright 端到端测试
├─ docs/                 设计与解析能力文档
├─ public/               静态资源
└─ vite.config.ts        构建、开发服务器与 PWA 配置
```

工具入口集中配置在 `src/config/tools.ts`。新增工具时，在 `src/views/tools/` 中实现页面并在该配置文件中注册，路由与导航会自动生成。

## 文档与协作

- [SML 解析器说明](docs/sml-parser.md)：支持的语法、日志包装格式、诊断契约与资源限制。
- [更新日志](CHANGELOG.md)：版本功能与修复记录。
- [贡献指南](CONTRIBUTING.md)：开发约定、提交流程与 Pull Request 要求。
- [安全策略](SECURITY.md)：安全问题的报告方式。

欢迎通过 [Issue](https://github.com/ColaTheCorruptingHeart/SecsTools/issues) 提交问题或建议，也欢迎发起 Pull Request。提交现场日志或报文样本前，请务必移除设备标识、客户信息、账号及其他敏感数据。

## License

本项目基于 [MIT License](LICENSE) 开源。

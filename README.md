<p align="center">
    <a href="https://github.com/sav7ng/dbx-plugin-xxl-job" target="_blank" rel="noopener noreferrer">
        <img width="96" src="./assets/plugin.svg" alt="dbx-plugin-xxl-job logo" />
    </a>
</p>

<p align="center"><b>dbx-plugin-xxl-job</b>，面向 XXL-JOB 2.4.0+（兼容 2.3.x / 3.x）的 DBX 控制面板与发版编排 MCP 桥接插件。</p>
<p align="center">
<a href="https://github.com/sav7ng/dbx-plugin-xxl-job/releases"><img alt="GitHub release" src="https://img.shields.io/github/release/sav7ng/dbx-plugin-xxl-job.svg?style=flat-square&include_prereleases" /></a>
<a href="https://github.com/sav7ng/dbx-plugin-xxl-job/commits"><img alt="GitHub last commit" src="https://img.shields.io/github/last-commit/sav7ng/dbx-plugin-xxl-job.svg?style=flat-square" /></a>
<a href="https://github.com/sav7ng/dbx-plugin-xxl-job/actions"><img alt="GitHub Workflow Status" src="https://img.shields.io/github/actions/workflow/status/sav7ng/dbx-plugin-xxl-job/ci.yml?branch=main&style=flat-square" /></a>
<a href="./LICENSE"><img alt="License" src="https://img.shields.io/github/license/sav7ng/dbx-plugin-xxl-job.svg?style=flat-square" /></a>
<img alt="XXL-JOB 2.4.0+" src="https://img.shields.io/badge/XXL--JOB-2.4.0%2B-0d9488?style=flat-square" />
<img alt="MCP 27 Tools" src="https://img.shields.io/badge/MCP-27%20Tools-0ea5e9?style=flat-square" />
<br />
<a href="https://dbxio.com">DBX 官网</a> ·
<a href="https://github.com/t8y2/dbx-store">DBX 插件商店</a> ·
<a href="#sav7ng-dbx-插件矩阵">sav7ng 插件矩阵</a> ·
<a href="https://github.com/sav7ng/dbx-plugin-xxl-job/releases">Releases</a> ·
<a href="https://github.com/sav7ng/dbx-plugin-xxl-job/issues">提交反馈</a>
</p>

---

## dbx-plugin-xxl-job 是什么？

`dbx-plugin-xxl-job` 是一款专为 [DBX](https://dbxio.com) 打造的开源 XXL-JOB 原生插件，通过零外部依赖的 **Go Native Sidecar** 采用会话 Cookie 认证并统一解码 **XXL-JOB 2.x / 3.x** 响应格式。无需离开 DBX，即可在可视化控制面板中完成集群监控、任务调度、实时日志排障与 GLUE 脚本维护，并通过 **DBX MCP Server** 将调度能力安全暴露给 Claude Code、Cursor、Windsurf 等外部 AI 客户端、DBX 内置 AI 助手，以及后续串联 SQL / Nacos / XXL-JOB / ZenTao 的发版编排控制者（Release Manager）插件。

- **Plugin ID**：`io.github.sav7ng.xxljob`
- **External MCP Prefix**：`dbx_xxljob__*`
- **Publisher**：`sav7ng`

## 界面预览

<table>
  <tr>
    <td align="center" width="50%">
      <img src="./docs/images/preview-light.png" alt="运行报表 · 浅色主题" width="100%" />
      <br /><sub><b>运行报表 · 浅色主题</b></sub>
    </td>
    <td align="center" width="50%">
      <img src="./docs/images/preview-dark.png" alt="运行报表 · 深色主题" width="100%" />
      <br /><sub><b>运行报表 · 深色主题</b></sub>
    </td>
  </tr>
  <tr>
    <td align="center" width="50%">
      <img src="./docs/images/preview-cron-tips.png" alt="任务管理 · Cron 下次运行 Tips" width="100%" />
      <br /><sub><b>任务管理 · Cron 下次运行 Tips</b></sub>
    </td>
    <td align="center" width="50%">
      <img src="./docs/images/preview-cron-editor.png" alt="任务编辑 · Cron 可视化与自动预览" width="100%" />
      <br /><sub><b>任务编辑 · Cron 可视化与自动预览</b></sub>
    </td>
  </tr>
</table>

<p align="center"><sub>点击任意预览图可查看高清原图。</sub></p>

## 快速开始

### 1. 安装插件

在 **DBX 插件中心（DBX Marketplace）** 中搜索 `sav7ng` 或 `XXL-JOB` 一键安装正式签名版本，或前往 [GitHub Releases](https://github.com/sav7ng/dbx-plugin-xxl-job/releases) 下载对应平台与架构的 `.dbxp` 安装包：

| 平台 | 安装包目标 |
| :--- | :--- |
| Windows x64 | `windows-x64` |
| macOS Apple Silicon | `darwin-arm64` |
| macOS Intel | `darwin-x64` |
| Linux x64 | `linux-x64` |
| Linux ARM64 | `linux-arm64` |

**导入本地未签名开发包时，请先在 DBX 插件中心开启「允许安装未签名开发包」。请务必选择与当前操作系统匹配的 `.dbxp` 包，避免跨平台二进制无法启动。**

### 2. 配置 XXL-JOB 连接

在 DBX 侧边栏新建 **XXL-JOB** 连接：

- **主机或 URL**：填写主机名/IP，或直接粘贴完整的 XXL-JOB Admin 地址（支持点击「自动探测 XXL-JOB 路径」自动识别 `/xxl-job-admin` 与 `/`）。
- **协议与端口**：默认 `https` / `443` 以加密传输凭据；明文 `http` 仅限可信内网使用。
- **账号 / 密码**：推荐使用，Sidecar 会自动通过 `/login`（兼容 3.x `/auth/doLogin` 回退）建立会话；所有凭据均加密托管在 DBX Secret Store 中。
- **会话 Cookie（可选）**：适用于启用了 SSO 或网关认证的部署，粘贴已登录的 `XXL_JOB_LOGIN_IDENTITY` Cookie 即可复用会话。
- **跳过 TLS 校验**：仅在选择 `https` 时显示，用于内网自签名证书场景（默认关闭）。

### 3. 接入外部 AI（MCP）

在 DBX **设置 → MCP → 能力** 中找到 `XXL-JOB` 插件，按需勾选工具组并授权 `read` / `write` / `full` 权限后，外部 AI 客户端即可通过 DBX MCP 直接调用 `dbx_xxljob__*` 工具：

- 巡检与报表：`dbx_xxljob__get_dashboard_overview`、`dbx_xxljob__get_chart_info`、`dbx_xxljob__list_executors`、`dbx_xxljob__list_logs`、`dbx_xxljob__get_log_detail`
- 任务与脚本：`dbx_xxljob__list_jobs`、`dbx_xxljob__get_next_trigger_time`、`dbx_xxljob__trigger_job`、`dbx_xxljob__save_glue_code`
- 发版编排原语：`dbx_xxljob__check_executor_health`、`dbx_xxljob__upsert_job`、`dbx_xxljob__batch_job_action`、`dbx_xxljob__trigger_and_wait`

## 核心功能

**控制面板（Workbench）**：基于 React 18 + Ant Design 5 构建，运行在 DBX 沙箱工作台中

- [x] **运行报表（Dashboard）**：集群 KPI 卡片、调度结果环形图与每日调度趋势图；采用内存 + `host.storage` SWR 本地缓存，进入页面即刻呈现缓存并在右上角以低存在感样式展示缓存时间；概览与短窗口日志（失败 6 小时、运行中 1 小时）解耦异步刷新，局部超时不影响整体展示；内置 Kuboard 风格紧凑多列执行器网格与内联筛选，无需频繁横向滑动
- [x] **任务管理（Jobs）**：支持执行器/状态/描述/Handler/负责人多条件筛选与列排序，固定显式列宽并结合 `scroll.x` 与省略提示防止长文本挤压变形；覆盖 CRUD、复制、批量启停、执行一次（支持参数覆盖、在线节点选择并跳转实时日志）与 GLUE 代码编辑；内置交互式 Quartz 6/7 位 `CronEditor` 可视化构建器（自动维护 `?` 互斥与 5 次触发时间防抖预览）以及带 30 秒缓存的 `NextTriggerPopover` 下次运行时间 Tips
- [x] **调度日志、执行器与用户管理**：调度日志默认带入当日 `filterTime` 索引窗口，调度/执行备注经 DOMPurify 安全渲染，内置远程实时增量日志追尾终端（暂停、复制、下载 `.log`、终止运行任务）及 9 档历史日志清理；执行器管理支持自动/手动注册配置与在线节点告警；用户管理支持管理员维护执行器权限，普通账号自动友好降级
- [x] **安全与主题适配**：高影响/删除操作均配备 Ant Design 确认弹窗（无浏览器原生弹窗）；内置主题亮度极性校验（仅在 `auto` 模式下透传宿主颜色变量），杜绝浅色宿主混入深色模式导致的黑白拼接错乱；实时响应 DBX 浅色/深色主题与 `zh-CN` / `en` 双语切换，左下角展示版本号与开源仓库入口

**MCP 能力（6 Toolsets · 27 Tools）**：严格按最小权限分级，凭据永不经过模型

- [x] **只读（`read` · 11 个）**：标记 `readOnlyHint: true`，涵盖运行报表、图表、执行器查询与健康门禁、任务列表与触发时间预览、日志查询/详情与用户目录
- [x] **读写流转（`write` · 13 个）**：支持执行器/任务/用户创建与编辑、任务启停与触发、GLUE 代码保存、终止运行任务，以及发版编排幂等与同步等待原语
- [x] **高危删除（`full` · 3 个）**：涵盖 `delete_executor`、`delete_job`、`clear_log`，标记 `destructiveHint: true`，默认受 DBX 高危权限管控

| Toolset | 说明 | 工具数量 |
| :--- | :--- | :---: |
| `dashboard` | 集群概览 KPI、执行器在线统计与趋势图表数据 | 2 |
| `executors` | 执行器 CRUD 与 `check_executor_health` 在线节点门禁 | 6 |
| `jobs` | 任务 CRUD、启停/触发、下次运行预览、幂等更新与批量快照操作 | 10 |
| `logs` | 日志查询、增量追尾、终止任务、清理历史日志与同步等待 | 6 |
| `glue` | GLUE 脚本源码与修订备注保存 | 1 |
| `users` | XXL-JOB 管理员用户目录与权限维护（入参使用 `userPassword`） | 2 |

**发版编排原语（面向未来 Manager 控制者插件）**：

| MCP 工具名 | 权限 | 用途 |
| :--- | :---: | :--- |
| `dbx_xxljob__check_executor_health` | `read` | 按 `appname` / ID 校验在线节点数是否达到阈值，作为发版上线门禁 |
| `dbx_xxljob__upsert_job` | `write` | 按执行器与任务标识（`executorHandler` / `jobDesc`）幂等创建或更新任务 |
| `dbx_xxljob__batch_job_action` | `write` | 批量启停任务并返回变更前 `previousStates` 快照，支持发版后精准回滚恢复 |
| `dbx_xxljob__trigger_and_wait` | `write` | 触发任务并在受限 `filterTime` 窗口内轮询终态，返回耗时、最终状态与日志摘要 |

**XXL-JOB 2.x / 3.x 兼容、性能与安全架构**：零硬编码真实 IP 与凭据

- [x] **会话认证与协议兼容**：基于 `XXL_JOB_LOGIN_IDENTITY` Cookie 会话并兼容 3.x `/auth/doLogin` 回退，遇 `/toLogin` 302 在互斥锁保护下自动重登一次；统一 `Envelope` 解码兼容 2.x `ReturnT.content` 与 3.x `Response.data`，`FlexTime` 避免无时区时间偏移；优先使用 DBX 传入的 `runtime.host` / `runtime.port` 透明支持 SSH/代理隧道
- [x] **生产日志索引优化**：针对大表 `xxl_job_log`，所有 `/joblog/pageList` 查询均强制携带受限 `filterTime` 命中 `I_trigger_time` 索引，结合 Dashboard SWR 缓存与解耦短窗口异步刷新显著降低超时风险
- [x] **沙箱与安全加固**：默认 `https:443` 并提示内网 `http` 风险；HTTP 客户端强制同源 `CheckRedirect`（最多 10 跳），跨源跳转剥离敏感头并拒绝跟随；错误与 `stderr` 日志严格先 `Redact`（含运行时 `Set-Cookie`）再 `truncate`；前端采用 `MemoryRouter` 与相对路径 `base: "./"`，外部 HTML 经 `SafeHtml`（`dompurify` 3.5.2 + `DOMParser` + `new URL()` 严格白名单）清洗渲染

## sav7ng DBX 插件矩阵

`sav7ng` 出品的 DBX 插件遵循统一的设计与工程规范：**统一的「珠白陶瓷 × 同心微距光边」家族视觉规范**、**原生融合 DBX 浅/深色极简主题**、**纯 Go Native Sidecar 架构**、**最小权限分级的 MCP 工具集**，开箱即用并支持通过 AI 客户端跨插件联动编排，构建一站式研发协作与运维工作台。

| Logo | 插件 | 适用平台 | 核心能力 | MCP 工具 | 状态 |
| :---: | :--- | :--- | :--- | :---: | :---: |
| <a href="https://github.com/sav7ng/dbx-plugin-zentao"><img src="https://raw.githubusercontent.com/sav7ng/dbx-plugin-zentao/main/assets/plugin.svg" width="32" height="32" alt="dbx-plugin-zentao" /></a> | **[dbx-plugin-zentao](https://github.com/sav7ng/dbx-plugin-zentao)** | ZenTao 20.4+ | 我的地盘、工作报告、消息中心、需求/项目/执行/任务工时、Bug 跟踪 | 40 | 已上架 DBX Store |
| <a href="https://github.com/sav7ng/dbx-plugin-xxl-job"><img src="./assets/plugin.svg" width="32" height="32" alt="dbx-plugin-xxl-job" /></a> | **[dbx-plugin-xxl-job](https://github.com/sav7ng/dbx-plugin-xxl-job)**（当前项目） | XXL-JOB 2.3.x / 2.4.0 / 3.x | 可视化控制台、任务调度与实时日志查看、AI 发版编排 | 27 | 已上架 DBX Store |
| <a href="https://github.com/sav7ng/dbx-plugin-jenkins"><img src="https://raw.githubusercontent.com/sav7ng/dbx-plugin-jenkins/main/assets/plugin.svg" width="32" height="32" alt="dbx-plugin-jenkins" /></a> | **[dbx-plugin-jenkins](https://github.com/sav7ng/dbx-plugin-jenkins)** | Jenkins 2.x LTS / Weekly | Folder/Multibranch、参数化构建、Pipeline 阶段、实时增量日志、发版门禁与波次触发 | 24 | 已上架 DBX Store |
| <a href="https://github.com/sav7ng/dbx-plugin-kubernetes"><img src="https://raw.githubusercontent.com/sav7ng/dbx-plugin-kubernetes/main/assets/plugin.svg" width="32" height="32" alt="dbx-plugin-kubernetes" /></a> | **[dbx-plugin-kubernetes](https://github.com/sav7ng/dbx-plugin-kubernetes)** | Kubernetes 1.24+ | 集群概览、工作负载/回滚/HPA、节点驱逐与标签、Pod 分页与指标/实时日志与终端、本机端口转发、ConfigMap 增删改/TLS 预警、Quotas/RBAC/NetworkPolicy、CRD/Helm v3 只读、YAML 新建与 Diff、发版门禁 | 38 | 开源发布 |
| 🧩 | **更多研发 / 运维插件** | — | 持续按同一视觉与 MCP 联动规范扩展 | — | Coming Soon |

> **跨插件 AI 联动示例**：在 DBX AI 助手或 Claude Code / Cursor 中同时启用 `dbx-plugin-zentao`、`dbx-plugin-jenkins`、`dbx-plugin-kubernetes` 与 `dbx-plugin-xxl-job` 后，可一句话串联**「查询禅道待发布任务 → 触发 Jenkins 发版流水线并等待构建终态 → 在 Kubernetes 执行集群就绪门禁与安全滚动更新 → 检查执行器健康度并启停/触发 XXL-JOB 任务、追踪实时日志 → 回写禅道任务状态、工时与今日工作日报」**。

关注 [github.com/sav7ng](https://github.com/sav7ng) 获取后续同系列 DBX 插件更新。

## 本地开发与打包

```bash
# 1. Go Sidecar 单元测试与静态检查
cd backend && go test -v -race ./... && go vet ./...

# 2. 安装、校验并构建 React 工作台（输出到 ui/ 并打印 DBX_UI_BUILD_SUCCESS）
pnpm --dir ui-src install
pnpm --dir ui-src run typecheck
pnpm --dir ui-src run test
pnpm --dir ui-src run build

# 3. 启动 DBX Dev-Host 本地调试
npx @dbx-app/plugin-cli dev --path . --port 5190

# 4. 打包当前平台的未签名候选 .dbxp 包
npx @dbx-app/plugin-cli package .

# 5. 在 macOS/Linux 上交叉打包 Windows x64 本地测试包
node scripts/package-target.mjs --target windows-x64
```

**说明：`@dbx-app/plugin-cli package .` 仅构建当前宿主机平台包；正式提交 DBX Store 时通过 `.github/workflows/plugin-release.yml` 在各原生 OS Runner 上分别构建。**

## 生态与相关资源

- **DBX 宿主仓库**：[t8y2/dbx](https://github.com/t8y2/dbx)
- **DBX 官方插件商店**：[t8y2/dbx-store](https://github.com/t8y2/dbx-store)
- **DBX 插件开发文档**：<https://dbxio.com/cn/docs/plugin-development>
- **XXL-JOB 官方文档**：<https://www.xuxueli.com/xxl-job/>

## 许可证

[![license](https://img.shields.io/github/license/sav7ng/dbx-plugin-xxl-job.svg?style=flat-square)](./LICENSE)

`dbx-plugin-xxl-job` 使用 [Apache-2.0](./LICENSE) 协议开源，请遵守开源协议。

## 贡献

欢迎通过 [Issues](https://github.com/sav7ng/dbx-plugin-xxl-job/issues) 反馈问题或提交 Pull Request。提交改动前请确保以下校验全部通过：

1. `cd backend && go test -v -race ./... && go vet ./...`
2. `pnpm --dir ui-src run typecheck && pnpm --dir ui-src run test && pnpm --dir ui-src run build`
3. 严禁提交任何真实 IP/内网地址、真实账号、密码、Token 或 Cookie

<a href="https://github.com/sav7ng/dbx-plugin-xxl-job/graphs/contributors"><img src="https://contrib.rocks/image?repo=sav7ng/dbx-plugin-xxl-job" alt="Contributors" /></a>

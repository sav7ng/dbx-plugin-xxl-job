<p align="center">
    <a href="https://github.com/sav7ng/dbx-plugin-xxl-job" target="_blank" rel="noopener noreferrer">
        <img width="96" src="./assets/plugin.svg" alt="dbx-plugin-xxl-job logo" />
    </a>
</p>

<p align="center"><b>dbx-plugin-xxl-job</b>，面向 XXL-JOB 2.4.0（兼容 2.3.x / 3.x）的 DBX 控制台与发版编排 MCP 插件。</p>

- **Plugin ID**：`io.github.sav7ng.xxljob`
- **External MCP Prefix**：`dbx_xxljob__*`
- **Publisher**：`sav7ng`

---

## 核心功能

**可视化控制台（Workbench）**：与 `dbx-plugin-zentao` 保持一致的 React 18 + Ant Design 5 主题体系（浅色/深色自适应、中英双语）

- **运行报表**：集群 KPI 卡片、调度结果环形图、每日调度趋势图、执行器在线率与任务构成、执行器横轨快捷下钻、近期失败与进行中日志快速处置
- **任务管理**：执行器/状态/描述/Handler/负责人筛选、列排序、CRUD、复制任务、Cron 常用模板与未来 5 次执行时间预览、批量启停、执行一次（支持覆盖参数、选择在线节点并自动打开实时日志）、GLUE 代码编辑
- **调度日志**：执行器与任务联动筛选、调度/执行备注安全渲染（DOMPurify）、远程实时日志增量追尾终端（支持暂停、复制、下载 `.log`、终止运行中任务）、9 档历史日志清理
- **执行器管理**：AppName / 名称筛选、自动/手动注册配置、在线节点列表与状态告警、一键下钻任务
- **用户管理**：管理员用户与执行器权限管理（普通用户自动友好降级）
- **连接与 MCP**：连接健康诊断、会话刷新与 27 个 MCP 工具检索表

**发版编排原语（面向未来 Manager 控制者插件）**：

| MCP 工具名 | 权限 | 用途 |
| :--- | :---: | :--- |
| `dbx_xxljob__check_executor_health` | `read` | 按 `appname`/ID 校验在线节点数 >= 阈值，作为发版上线门禁 |
| `dbx_xxljob__upsert_job` | `write` | 按 `jobGroup + executorHandler`（或 `jobDesc`）幂等创建或更新任务 |
| `dbx_xxljob__batch_job_action` | `write` | 批量启停任务并返回 `previousStates` 快照，支持发版后精准恢复 |
| `dbx_xxljob__trigger_and_wait` | `write` | 触发任务并轮询等待终态，返回耗时、最终状态与 `logTail` 摘要 |

## MCP 工具清单（6 Toolsets · 27 Tools）

| Toolset | 数量 | 工具 |
| :--- | :---: | :--- |
| `dashboard` | 2 | `get_dashboard_overview`, `get_chart_info` |
| `executors` | 6 | `list_executors`, `get_executor`, `check_executor_health`, `create_executor`, `update_executor`, `delete_executor` |
| `jobs` | 10 | `list_jobs`, `get_next_trigger_time`, `create_job`, `update_job`, `upsert_job`, `start_job`, `stop_job`, `trigger_job`, `batch_job_action`, `delete_job` |
| `logs` | 6 | `list_logs`, `get_log_detail`, `list_jobs_by_group`, `trigger_and_wait`, `kill_log`, `clear_log` |
| `glue` | 1 | `save_glue_code` |
| `users` | 2 | `list_users`, `save_user` |

## 本地开发与打包

```bash
# 1. Go Sidecar 单元测试与静态检查
cd backend && go test -v -race ./... && go vet ./...

# 2. 安装并构建 React 工作台
pnpm --dir ui-src install
pnpm --dir ui-src run typecheck
pnpm --dir ui-src run test
pnpm --dir ui-src run build

# 3. 打包未签名候选 .dbxp 包（示例：darwin-arm64）
node scripts/package-target.mjs --target darwin-arm64
```

## 许可证

本项目使用 [Apache-2.0](./LICENSE) 协议开源。

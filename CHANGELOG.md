# Changelog

## 0.3.1 — 2026-11-27

- **shell 动作的超时上限可配置**：字段上限从硬编码 `600000`（10 分钟）改为 `maxShellTimeoutMs` 配置项
  （默认 1 小时，绝对上限 24 小时）。`automation_save` / 面板保存长任务的 `timeoutMs` 不再被静默夹回 10 分钟；
  面板输入框的 `max` 与保存时的夹取都取这个配置，预览与落盘一致。
- 超时的运行记录写明当前上限与对应配置键（`maxShellTimeoutMs`），不用再翻代码判断该调哪里。
- 修复：超时终止进程后若 `taskkill` 没能结束进程树，运行会在 5 秒宽限后记为 `timeout`，
  不再可能让串行执行队列永久等待一条杀不掉的命令。
- 修复：`lib/version.js` 与 `package.json` 脱节（面板仍显示 `0.2.0`），现统一为 `0.3.1`。
- 自检增至 23 项（长超时保留/按配置夹取、存储重载、面板 catalog 上限、超时消息）。
- 注意：旧版本已经保存的规则，其 `timeoutMs` 被旧上限夹成了 `600000`，需要在面板里重新保存一次才会用上新上限。

## 0.3.0 — 2026-11-23

- **「定时任务」页可管理内置任务**：新增 `POST /api/dsh-automations/schedules/update|delete`，面板里能改名、改指令、改运行时间（`daily` / `weekly` / `every` / `cron` / `at`；延迟型 `after` 只能改名与指令）、删除（带确认）。宿主先读 `catalog()` 取最新记录再做 compare-and-update，面板从不自带快照。
- **单页模式**：官方「自动化任务」页是封闭组件（无插槽、同 id 注册被静默忽略），要一个入口就在 profile 里 `- id: ui-schedule` + `disabled: true`。此时本插件的侧栏名与页面标题自动变成「自动化任务」，两批任务在同一页管理；官方任务页/会话行提醒标记/`schedule_create` 对话卡片会消失，但到点投递与 `schedule_*` 工具不受影响。
- 面板新增「定时任务」tab 汇总内置任务（标题/频率/下次运行/状态/来源会话/上次投递/指令预览）；统计条多一格「内置定时任务」。
- 内置 `schedule` 服务按 `ctx.inject(["schedule"])` 可选注入；未挂载时给明确说明，读取有 2 秒上限，失败单独报错。
- 新增配置项 `sidebarVisible`（默认 `true`）：设 `false` 不注册侧栏入口；页面、HTTP API 与 `automation_*` 工具照常。客户端读不到 `/config` 时失败开门。
- 系统提示同步更新：定时任务页可改名/改时间/删除，新建仍走 `schedule_create`。
- 自检 19 项；`test/client-check.mjs` 覆盖槽位注册/撤回、任务行渲染、失败开门。

## 0.2.0 — 2026-11-06

- 面板拆成「规则 / 运行」两个 tab：规则页只放规则卡片与模板，运行页展示完整运行历史（含触发类型、退出码、可展开输出），tab 选择记在 `localStorage`。
- shell 动作的工作目录有了默认值：规则里留空时使用 `defaultCwd` 配置，未配置则用**用户主目录**（不再落到宿主进程目录）。新建规则时表单会**预填**这个默认路径。
- 新增配置项 `defaultCwd`。
- 自检增至 14 项（默认工作目录、面板视图的 `defaultCwd`）。

## 0.1.0 — 2026-11-06

首个版本。

- 9 种触发时机：`startup`、`session-start`、`session-idle`、`session-end`、`user-message`、`tool-after`、`daily`、`interval`、`manual`。
- 3 种动作：本地 `shell` 命令（超时 + 进程树终止 + 有界输出）、`http` 请求、`log` 记录。
- 左侧栏「生命周期自动化」页面：规则卡片、启停、立即运行、编辑器（按 catalog 动态生成字段）、试运行、最近运行输出。
- 5 个模型工具：`automation_list` / `automation_save` / `automation_run` / `automation_remove` / `automation_runs`。
- 规则持久化到 `$DSH_HOME/storages/dsh-automations/`，含调度记忆（daily 当天去重、interval 计时）。
- 同一 turn 的多条 `user/message` 事件按 turn 去重，一条用户消息只触发一次。
- 中性命令串行执行队列（上限 200），触发侧 cooldown。
- 12 项离线自检（`node test/selftest.mjs`）。


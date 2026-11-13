# 验证记录

> 只记录实测过的证据；没测过的不写。

## 0.3.0（未发布）— 真机 UI + 宿主 API

> 临时 profile：复制 `desktop` 层（package.json / cordis.patch.yml / cordis.yml / pnpm-workspace.yaml）
> + `mklink /J node_modules`，`DSH_HOME` 指到仓库外的临时目录，`dsh verify --no-open --port 0` 真起 Web；
> 用本机 Chrome 156 + `playwright-core`（`~/.dsh-browser`）无头驱动，跑完已删临时目录。
> 内置任务用一份 **v1** `schedule.json` 夹具：CLI 自带的 `dsh-schedule` 只认 `version: 1`，桌面版存储是 v2，
> 直接把真 `schedule.json` 拷进去会 `stored version 2 != expected 1`。

**面板（真实渲染）**

- 侧栏「生命周期自动化」入口存在且可点开；主区标题「生命周期自动化」，三个 tab：`规则 0 / 定时任务 2 / 运行 0`。
- 统计条五格：`规则总数 0 / 已启用 0 / 今日运行 0 / 最近运行 — / 内置定时任务 2`。
- 「定时任务」tab 两行，来自内置 `schedule` 服务（不是本插件的规则）：
  - `验证用日报 · 每天 09:00 · 已开启`，meta `下次 09:00 · 7 小时 41 分后 · 上次投递 16 小时前 · 会话 …erify-0001 · Asia/Shanghai`；
  - `每 90 分钟探活 · 每 90 分钟 · 未运行`，meta `已停止，不再投递 · 会话 …erify-0001`（整行降透明度）。
- 浏览器 `consoleErrors` 为空；截图见 `out/`（未入库）。

**空目录**

不放夹具时同一 tab 显示「内置『自动化任务』里还没有任务。在对话里让模型 schedule_create 一条…」，
统计格 `内置定时任务 0`，tab 徽标 `0`。

**侧边栏开关**

- `--patch` 注入 `sidebarVisible: false` 重启后：`button[aria-label="生命周期自动化"]` 计数 **0**（截图里该行消失，
  内置「自动化任务」与「插件 / Superagent / 更多」仍在）；`GET /api/dsh-automations/config` 返回
  `{"ok":true,"value":{"sidebarVisible":false}}`。
- 默认配置下同一入口计数 1，`/config` 返回 `true`。

**离线**

```powershell
node test/selftest.mjs       # PASS: 18/18 checks
node test/client-check.mjs   # PASS: 槽位注册/撤回 + 定时任务行渲染（含失败开门）
node --check lib/*.js        # 全部通过
```

**这次验证的边界**

- 临时组合里 18 个桌面插件因 `@deepseek-ai/*` peer 解析失败未激活（npm CLI 的模块图与桌面 app 不同），
  但本插件与内置 `schedule` 服务均正常装载 —— 上面 UI 证据不受影响。
- `--dump-config-schema` 里没有本插件 schema（`schemastery` 在 CLI 布局下解析不到），配置值走代码侧
  `DEFAULTS` 兜底；`--dump-config` 能看到合成后的 `sidebarVisible: true`。

## 发布坐标

| 项 | 值 |
|---|---|
| npm | `dsh-automations@0.2.1`（2026-11-07，兼容 DSH 0.2.1-rc.1 / 0.2.2-rc.1；0.2.0 为首个双 tab 版） |
| npm shasum | `52b2bce1f4075130405f25285e369d5fcf61d3f4`（0.2.1） |
| npm integrity | `sha512-vFj/+pTxPrKdNO1Pi1DumxDt0ZReNU8H9zIN1V/ukrQ8oxJ2cK6ntKLQ5DMZO5sswFFmkn6FeG6BsINaKEFoAg==`（0.2.1） |
| GitHub | `439436269-ctrl/dsh-automations`，tag `v0.1.0` / `v0.2.0` |
| CI | `ci #1`（2d79c71）、`ci #2`（ddfd5a5）均 success，Node 22/24 矩阵 |
| 市场 | `awesome-dsh-plugin` PR #12792（已合并；`check` 与 `Submission gate` 均 success） |

## 离线自检

```powershell
cd dsh-automations
node test/selftest.mjs
# PASS: 14/14 checks
```

覆盖：规则归一化与拒绝、存储往返与损坏文件自愈、冷却、命令超时、默认工作目录、HTTP、触发器接线（startup / session-start / user-message 去重）。

## 界面（隔离 profile + Playwright）

- 侧栏入口「生命周期自动化」可点开，`main` 面板渲染。
- 规则 / 运行两个 tab：规则页 3 张卡、0 条运行；运行页 3 条运行、0 张卡；展开显示触发与退出码。
- 编辑器：选 shell 时工作目录预填 `C:\Users\Lenovo`；换 action 为 http 时字段整组切换。
- 运行按钮产生新运行记录并弹 toast；无 console error。

## 生命周期（真实会话）

新建会话发一条消息后：

- `session-start` 1 次；
- `user-message` 1 次（同一 turn 的多条 `user/message` 事件已去重）；
- `tool-after` 每次工具调用 1 次；
- `session-idle` 在最后事件后 30 秒触发 1 次。

## 宿主热重载与规则实测

- 对 `include:dsh-automations` 先停用再启用，Host 半重新 import；空 `cwd` 的 shell 动作输出从 `~/.dsh/profiles/desktop` 变为 `C:\Users\Lenovo`。
- 0.2.0 产物：本地 `pnpm pack` 与 registry tarball **逐字节一致**，`dist.shasum` / `dist.integrity` 重算一致。
- 本机运营规则「dsh-superagent 随 DSH 启动」实测：`exit=0`、`already running (PID …); no duplicate started`。

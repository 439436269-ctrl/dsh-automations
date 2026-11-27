# 验证记录

> 只记录实测过的证据；没测过的不写。

## 0.3.1 — shell 超时上限可配置

**离线（2026-11-27，本机 Node v24.22.1）**

```powershell
node test/selftest.mjs       # PASS: 24/24 checks
node test/client-check.mjs   # PASS: 槽位注册/撤回 + 定时任务行渲染
node --check lib/*.js        # 全部通过
```

新增断言（都走真实代码路径，不是恒等式）：

- `normalizeAction`：`timeoutMs: 5_400_000` 原样保留（不再被夹到 600000）；传 `maxShellTimeoutMs: 600_000` 时夹到 600000；`99_999_999` 夹到绝对上限 86400000；未指定时仍是 60000；http 动作不受影响（仍 300000）。
- `resolveConfig`：默认 3600000；显式 7200000 生效；`999999999` 夹到 86400000；`0` / `"abc"` 回退默认。
- 存储往返：`maxShellTimeoutMs: 7_200_000` 下写入 5_400_000，重载后仍 5_400_000；把配置收紧到 600_000 后同一份 `rules.json` 加载结果为 600000。
- `automation_save`：请求 5_400_000、上限 3_600_000 时落盘 3600000 且输出 `note` 指名 `maxShellTimeoutMs`；上限 7_200_000 时落盘 5_400_000 且无 `note`。
- 面板 payload（`buildView`）：shell `timeoutMs` 字段的 `max` = 配置值（7200000），http 仍为 300000。
- 超时运行记录的 `error` 含阈值与 `maxShellTimeoutMs`（用 1.2s 超时 + 30s 睡眠命令实测）。

**未做（不写进结论）**

- 宿主级 `--dump-config` / `Config` schema 实测：`dsh --profile desktop --dump-config` 被 Electron 独占拒绝
  （`profile "desktop" is managed exclusively by the Electron application`），而 `schemastery` 只在 app.asar 里，
  CLI 侧解析不到。新增的 `maxShellTimeoutMs` 走代码侧 `DEFAULTS`/`resolveConfig`，schema 缺失时按既有设计回退，行为不受影响。
- 真机等满 >10 分钟的长任务：代价过高，用上表「上限 600000 / 7200000 两档夹取 + 保留」等效覆盖同一分支。
- 面板界面截图：本次只改 catalog payload 数值，未起临时 profile 重跑 Playwright。

## 0.3.0（未发布）— 真机 UI + 宿主 API

> 临时 profile：复制 `desktop` 层 + `mklink /J node_modules`，`DSH_HOME` 指到仓库外的临时目录，
> `dsh verify --no-open --port 0` 真起 Web；本机 Chrome + `playwright-core`（`~/.dsh-browser`）无头驱动；
> 用后删除临时目录。内置任务用 **v1** `schedule.json` 夹具（CLI 自带的 `dsh-schedule` 只认 v1；
> 桌面版存储是 v2，直接拷真文件会 `stored version 2 != expected 1`）。

**单页模式（官方页 `disabled: true` + 本插件 `mergedPage: true`）**

- 侧栏只剩 **1** 个入口，`aria-label` 为「自动化任务」；页面标题「自动化任务」。
- tab：`规则 0 / 定时任务 2 / 运行 0`；统计条 `内置定时任务 2`。
- 任务行：`验证用日报 · 每天 09:00 · 已开启`、`每 90 分钟探活 · 每 90 分钟 · 未运行`，各带「编辑 / 删除」。
- **编辑**：把名称改成「改名后的日报」→ 保存后行文本立即变成新名字（走 `schedules/update`，宿主先读 catalog 再 CAS）。
- **删除**：对第二行点删除（确认框自动接受）→ 行数 2 → 1，页面弹「定时任务已删除」。
- `consoleErrors` 为空。

**两入口模式（官方页 `disabled: false` + `mergedPage: false`）**

- 侧栏两个入口：`自动化任务`（官方）+ `生命周期自动化`（本插件），名字不重复；
  本插件页面标题仍是「生命周期自动化」，「定时任务」tab 里同样能改名/改时间/删除。

**`sidebarVisible: false`（mergedPage 打开时同测）**

- 只注入 `config: { mergedPage: true, sidebarVisible: false }` 重启后，侧栏里
  `生命周期自动化` / `自动化任务` 都不出现（`aria-label` 清单里没有）；页面/API/工具照常。
- `GET /api/dsh-automations/config` 返回 `{"sidebarVisible":false,...}`；默认配置下返回 `true`。

**离线**

```powershell
node test/selftest.mjs       # PASS: 19/19 checks
node test/client-check.mjs   # PASS: 槽位注册/撤回 + 定时任务行渲染（含失败开门）
node --check lib/*.js        # 全部通过
```

**边界**

- 临时组合里 20 个桌面插件因 `@deepseek-ai/*` peer 解析失败未激活，本插件与内置 `schedule` 服务正常装载；
  上面证据不受影响。
- `--dump-config-schema` 里没有本插件 schema（`schemastery` 在 CLI 布局下解析不到），配置值走代码侧 `DEFAULTS`；
  `--dump-config` 能看到合成后的 `sidebarVisible: true` 与 `ui-schedule: disabled: true`。

## 发布坐标

| 项 | 值 |
|---|---|
| npm | `dsh-automations@0.3.1`（2026-11-27；0.3.0 未单独发布，本版是其上加 shell 超时修复的首个发布版） |
| npm shasum | `4cb857f86b5be467697eb14e100095c28f4267a9`（0.3.1，与本地 pack 逐字节一致） |
| npm integrity | `sha512-A2X53vx+HvQqYkBf2fnV7y15biLkqHSyYKQRIEJOpKRdC82U+aKzMBtM+Suyjv0hHt8LmMUAWirWEqjc4Wdf6w==`（0.3.1） |
| GitHub | `439436269-ctrl/dsh-automations`，tag `v0.1.0` / `v0.2.0` / `v0.3.1`；main `8bcff5c` |
| CI | `ci #46004172824`（8bcff5c）success，Node 22/24 矩阵 |
| 市场 | `awesome-dsh-plugin` PR #12792（已合并；`check` 与 `Submission gate` 均 success） |

- 本次推送时 `github.com:443` 直连被拦（解析到 20.205.243.166 超时，`api.github.com` / `codeload` 正常）：
  用本地 CONNECT 隧道把 `github.com` 固定到可达 IP（20.27.177.113）后 `git push`，**未改系统 hosts**。
  隧道脚本在 `%TEMP%\gh-tunnel.mjs`，用完即关。
- 本地历史与远端曾有平行提交（内容相同的 `e2940b9`/`150cbc8` 对上远端 `536facd`/`4509f5d`），
  以远端为准合并（仅 `package.json` 版本行冲突，取本地 0.3.1），合并后工作树与合并前逐字节一致。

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

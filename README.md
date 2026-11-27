# dsh-automations

[![npm](https://img.shields.io/npm/v/dsh-automations.svg)](https://www.npmjs.com/package/dsh-automations)
[![ci](https://github.com/439436269-ctrl/dsh-automations/actions/workflows/ci.yml/badge.svg)](https://github.com/439436269-ctrl/dsh-automations/actions/workflows/ci.yml)
[![license](https://img.shields.io/npm/l/dsh-automations.svg)](LICENSE)

> DSH 自带的「自动化任务」按**时间**触发（每天 / 每周 / cron / 间隔）。
> 这个插件补上另一半：因为**发生了什么**而触发 —— DSH 启动、会话开始 / 空闲 / 结束、
> 收到用户消息、某个工具执行完 —— 再加上每天 / 固定间隔，动作可以是本机命令、
> HTTP 请求或一条运行记录。

左侧栏新增 **生命周期自动化**（英文界面为 **Automations**）入口，打开就是规则管理页：
建规则、启停、立即运行、看最近运行输出。同一批规则也能由模型用工具读写。

同一页面里的 **「定时任务」tab** 汇总 DSH 内置的「自动化任务」（`schedule` 服务：
`schedule_create` 那一套），并能**改名 / 改时间 / 删除**；两种自动化因此能在一处看全、在一处管。
新建内置任务仍走 `schedule_create`（在对话里让模型建）。

### 想只留一个入口？「单页模式」

官方「自动化任务」页是**封闭组件**（没有插槽，同 id 注册会被静默忽略），插件无法往里加内容。
所以「生命周期自动化」与「自动化任务」默认是两个入口。要合成一个，就在 profile 的
`cordis.patch.yml` 里把官方那半关掉，并把本插件切到 `mergedPage: true`（它只负责改显示名）：

```yaml
- id: ui-schedule
  name: "@deepseek-ai/dsh-client-ui-schedule"
  disabled: true

- id: dsh-automations
  name: dsh-automations
  config:
    mergedPage: true        # 让本面板自称「自动化任务」
```

关掉之后：侧栏只留下一个 **自动化任务**（就是本插件），里面同时是生命周期规则与内置定时任务。
任务是存在宿主里的，**到点投递、`schedule_*` 工具都不受影响**；代价是官方的任务页、会话行的
提醒标记、`schedule_create` 的对话卡片、右侧任务页不再出现。想还原就把 `disabled` 改回 `false`
并去掉 `mergedPage`。

---

## 1. 触发时机（triggers）

| 类型 | 什么时候触发 | 参数 |
|---|---|---|
| `startup` | 宿主进程启动后一次（热重载不会重复） | `delayMs` 额外延迟 |
| `session-start` | 会话建立 / 恢复 / 清空 / 压缩后 | `source`：`any`/`startup`/`resume`/`clear`/`compact` |
| `session-idle` | 会话超过 N 秒没有任何新事件 | `idleSeconds`（≥30） |
| `session-end` | 会话被释放，或 DSH 退出 | — |
| `user-message` | 用户发来消息 | `mode`：`any` / `first-of-session` / `first-of-day`；`match` 子串过滤 |
| `tool-after` | 任意工具执行完成 | `tool` 工具名（`*` 全部）；`when`：`always`/`success`/`error` |
| `daily` | 本地时间每天 HH:MM | `time`、`weekdays`（1=周一…7=周日，空=每天） |
| `interval` | 每隔 N 分钟 | `minutes`（1–1440） |
| `manual` | 只在面板/工具里点「运行」 | — |

**语义细节（实测过的）：**

- 一次用户消息会产生多条 `user/message` 事件（消息本体 + 上下文）。插件按
  **turn** 去重，一条消息只触发一次。
- `daily` 错过窗口后会在启动后**补跑一次**（窗口 4 小时），不会再补更早的。
- `interval` 的计时从规则首次被看到时开始，持久化在 `meta.json`，重启后继续。
- `session-end` 在 DSH 正常退出时也会触发；此时动作可能来不及写盘，长命令不要挂在这里。
- `startup` 的「一次」是按**进程**算的：插件被 HMR 重载不会重复执行。

## 2. 动作（actions）

| 类型 | 做什么 | 说明 |
|---|---|---|
| `shell` | 起一个**非交互**子进程 | `command`、`cwd`、`shell`（`auto`/`powershell`/`cmd`/`bash`）、`timeoutMs`。捕获 stdout+stderr 尾部与退出码；超时会杀掉整个进程树。**`timeoutMs` 上限由配置 `maxShellTimeoutMs` 决定（默认 1 小时，绝对上限 24 小时）**，长扫描把该配置调大即可。**`cwd` 留空 = `defaultCwd`（默认用户主目录）** |
| `http` | 发一个 HTTP 请求 | `url`、`method`、`headers`（JSON 对象字符串）、`body`、`timeoutMs`。适合 webhook、飞书机器人、本地探活 |
| `log` | 只写一条运行记录 | 无副作用，用来验证「时机到底有没有命中」 |

shell 动作会拿到这些环境变量，脚本里可以直接用：

```text
DSH_AUTOMATION_RULE_ID     规则 id
DSH_AUTOMATION_RULE_NAME   规则名
DSH_AUTOMATION_TRIGGER     触发类型
DSH_AUTOMATION_SESSION_ID  触发时的会话（可能为空）
DSH_AUTOMATION_TOOL        触发时的工具名（tool-after）
DSH_AUTOMATION_CONTEXT     一行 JSON（kind/sessionId/tool/source/at）
```

> ⚠️ `shell` 会以**当前用户权限**执行任意命令。规则文件在 `$DSH_HOME/storages/dsh-automations/`，
> 面板 API 走宿主已鉴权的 `/api` 通道（会话 cookie + Host/Origin 校验），但能改规则的人
> 本来就能在这台机器上执行命令 —— 请像对待 `~/.bashrc` 一样对待它。

## 3. 面板

- 左栏图标 → 主区页面：统计条 + **「规则 / 定时任务 / 运行」三个 tab**。
- **规则** tab：规则卡片（启停 / 运行 / 编辑 / 删除）；空面板时给三个模板（启动写日志、每天 08:30 探活、会话空闲记录）。
- **定时任务** tab：汇总内置「自动化任务」的定时提醒 —— 标题、频率、下次运行、状态（已开启 / 未运行）、
  来源会话、上次投递、指令预览；**编辑**可改名、改指令、改运行时间（`daily`/`weekly`/`every`/`cron`/`at`；
  延迟型 `after` 只能改名与指令），**删除**用行尾垃圾桶（有确认框）。统计条里另有一格「内置定时任务」
  （任务总数，未运行的也算）。内置 `schedule` 服务未挂载的极简组合显示 `—` 与说明；读取失败单独报错，
  不会伪装成空列表。
- **单页模式**下（`mergedPage: true`，配官方页 `disabled`，见上文）本页就叫 **自动化任务**，页面标题与侧栏名称随之切换。
- **运行** tab：完整运行历史（时间 / 规则 / 触发类型 / 状态 / 耗时），点一行展开输出，展开头部带触发与退出码。
- tab 选择记在 `localStorage`，刷新后停在上次那个 tab。
- 「新建规则」用同一份 **catalog** 动态生成表单：选触发时机后只出现相关字段，换动作同理；shell 规则的**工作目录会预填默认路径**（见下节）。
- 「试运行」不保存也能执行一次，便于调命令。

界面文案跟随 DSH 的语言（中文 / English）。

> **两种自动化怎么分工**：需要在**某个时刻**让 agent 收到一句话（「12:00 检查一下这批图」）→ 用内置
> 自动化任务（`schedule_create`）；需要在**发生了某事**之后跑一条确定性命令/HTTP（启动、会话结束、工具失败）
> → 用本插件。本插件没有「给 agent 发 prompt」的动作，这一半是有意留给内置任务的。

## 4. 给模型的工具

| 工具 | 用途 |
|---|---|
| `automation_list` | 列出规则（含触发/动作摘要、上次状态） |
| `automation_save` | 新建或按 id 更新规则；`triggerType` + `trigger` 字段包、`actionType` + `action` 字段包 |
| `automation_run` | 立即执行并返回输出/退出码 |
| `automation_remove` | 删除规则 |
| `automation_runs` | 查看最近运行，可只查一条规则 |

系统提示里加了一段短说明，因此用户说「每次 DSH 启动时帮我把 X 起起来」「每天 8:30 提醒我」
时，模型会建规则而不是每次手动执行。

## 5. 存储

```text
$DSH_HOME/storages/dsh-automations/
  rules.json   规则（原子写，损坏时另存 .broken-<ts> 并从空开始）
  runs.json    最近运行（上限 maxRunHistory）
  meta.json    调度记忆：今天哪些 daily 已跑、interval 上次时间、最近用户消息日
```

`stateDir` 配置项可以整体改到别处。

## 6. 配置（cordis.patch.yml）

```yaml
- id: dsh-automations
  name: dsh-automations
  config:
    enabled: true
    stateDir: ""              # 空 = $DSH_HOME/storages/dsh-automations
    maxRunHistory: 200
    maxOutputChars: 8000
    defaultTimeoutMs: 120000
    maxShellTimeoutMs: 3600000  # 单条 shell 命令最长运行时间；长任务扫描调大（绝对上限 86400000）
    defaultCwd: ""            # shell 规则的默认工作目录；空 = 用户主目录
    startupDelayMs: 2000
    tickSeconds: 15
    promptEnabled: true
    promptOrder: 62
    sidebarVisible: true      # false = 只隐藏左侧栏图标，页面/API/工具照常
    mergedPage: false         # true = 本面板自称「自动化任务」（配单页模式）
```

`patch` 对 `config` 是整块替换：想改一个键，就把要保留的键一起写上。

> **长任务**：单条 shell 命令默认最长 1 小时（`maxShellTimeoutMs`，绝对上限 24 小时）。几十分钟的全盘扫描
> 把该键调到例如 `7200000` 即可；规则里的 `timeoutMs` 上限随之放宽，面板输入框的上限也会跟着变。
> 旧规则保存时被旧上限夹过的值不会自动变大，需要在面板重新保存一次。超时的运行记录会写明当前上限与对应的配置键。

`sidebarVisible: false` 只撤回左侧栏那个入口；页面仍然注册（从上次打开的入口可以回到它），
`/api/dsh-automations/*` 与 `automation_*` 工具都不受影响。客户端启动时会读一次
`GET /api/dsh-automations/config`；读不到就保留入口（失败开门），不会因为接口一时不通把面板藏掉。

`mergedPage: true` 只改**显示名**（侧栏与页面标题变「自动化任务」）；要真正只剩一个入口，
还得按上文把 `ui-schedule` 关掉。两个开关分开，是因为关官方页是有取舍的决定，不该由本插件替用户做。

## 7. 安装

```powershell
# 从 npm 安装（推荐）
node "<dsh>/lib/bin.js" plugin --profile <profile> add dsh-automations
```

然后把 `dsh-automations` 加进该 profile `package.json` 的 `dsh.profile.bundles`，
重启宿主（或让插件管理器热加载）。

开发时可以直接链到源码目录，改完重启宿主即生效：

```powershell
node "<dsh>/lib/bin.js" plugin --profile <profile> add "link:D:\path\to\dsh-automations"
```

> `<dsh>` 指 `@deepseek-ai/dsh` 的安装目录（其 `lib/bin.js`）。桌面版则由插件页「安装」完成，
> 等价于上面的 pnpm 命令。

## 8. 兼容性

- DSH `0.2.0-rc.2` / `0.2.1-rc.3` 实测；宿主靠 `peerDependencies` 做真正的兼容门。
- Node `>=22`（用到全局 `fetch`、`AbortController`）。
- 面板通过客户端的 `slots` + `locale` 服务注册；没有这两个服务的极简组合只加载宿主半（工具与触发器仍可用）。
- `@deepseek-ai/schemastery` 是可选依赖：拿不到时插件照常加载，配置回落到代码内默认值。

## 9. 验证

```powershell
cd dsh-automations
node test/selftest.mjs     # 模型归一化 / 存储 / 引擎 / 触发器接线 / 内置任务汇总，18 项
node test/client-check.mjs # 浏览器半：槽位注册与 sidebarVisible 的注册/撤回，失败开门
```

真机验证（本仓库作者的流程）：临时 profile + `--no-open --port 0` 起 Web，用输出的
`?token=` 换 cookie 调 `/api/dsh-automations/state`，再用 Playwright 点侧栏入口、
跑规则、开编辑器；生命周期触发则新建一个会话发一条消息，检查
`session-start` / `user-message` / `tool-after` / `session-idle` 的运行记录。

## 10. 已知边界

- 没有「给 agent 发 prompt」的动作：本插件只做确定性动作（命令/HTTP/日志）。
  需要 agent 参与的定时任务，继续用自带的 `schedule` 工具/面板；它们会出现在本面板的
  **「定时任务」tab** 里（可改名/改时间/删除，不是本插件的规则）。
- **官方任务页无法被插件扩展**：它是封闭组件，同 id 注册会被静默忽略。要一个入口只能用
  「单页模式」（关掉 `ui-schedule`，见上文），代价是官方的会话行提醒标记与对话卡片一并消失。
- 同一时刻的命令串行执行（队列上限 200），避免两条规则同时动同一个文件/端口。
- 规则由面板或工具修改；直接手改 `rules.json` 需要重启宿主才会读到。
- `session-end` 在进程退出路径上，动作可能来不及完成。

## 11. 反馈

- 仓库：<https://github.com/439436269-ctrl/dsh-automations>
- 问题与建议：<https://github.com/439436269-ctrl/dsh-automations/issues>
- npm：<https://www.npmjs.com/package/dsh-automations>

MIT License。

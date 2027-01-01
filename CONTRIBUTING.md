# 贡献与交接规则（CONTRIBUTING）

> 读者：后来的贡献者，以及接手这个仓库的 AI。
> 读完这一份就能接手。**接手前必须先读并遵守 §0.1 接手硬规则、§1.1 目录地图、§1.2 现行代码逻辑标准**；
> 细节分布在 `readme.md`（给用户）、`不上传的文件夹/验收清单.md`（给测试者）、
> `核心补丁.md`（补丁）；历史只追加在 `交接历史.md`，不需要先读它。

## 0. 三分钟上手

```bash
# 测试（改完必跑）。必须给 glob：直接传 development/tests 目录会被当成模块加载而整体失败
"G:/SystemFiles/Desktop1/DSH远程协作/.tmp/node-real/node-v24.9.0-win-x64/node.exe" \
  --test development/tests/*.test.mjs

# 构建（版本号取自 development/src/package.json；同名目录已存在会拒绝，不做覆盖）
"G:/SystemFiles/Desktop1/DSH远程协作/.tmp/node-real/node-v24.9.0-win-x64/node.exe" \
  development/tools/build/build.mjs
```

- 插件源码 `development/src`，测试 `development/tests`，产物 `build/<版本>/`（bundle + tgz + SHA256SUMS）。
- 本机没有全局 node/`ELECTRON_RUN_AS_NODE` 依赖，用上面这个便携 node（`.tmp/node-real/`）；构建核心补丁时要把它的目录加到 `PATH`，否则补丁子进程报 `'node' is not recognized`。
- 本机装插件要**同时改三处**：profile 的 `package.json`、`pnpm-lock.yaml`、`node_modules` 链接。只改链接，下次 pnpm 一跑就退回旧版（0.8.12–0.8.17 全体退回 0.8.11 就是这么来的）。
- **不要** `git commit`/`push`、不要删 `build/*` 或 `patched-core-backup/*`、不要重启用户正在用的 DSH（它承载当前会话）。

## 0.1 接手硬规则（必读，不得跳过）

接手后先把 **§1.1 目录地图** 和 **§1.2 现行代码逻辑标准** 读完；这两节是下一位接手者的强制工作规范，不是参考资料。

- **文件必须放对位置**：运行时源码只进 `development/src/`，测试只进 `development/tests/`，构建/补丁脚本只进 `development/tools/`，不向仓库顶层或 C 盘散落临时文件。临时文件只允许放 `.tmp/`，用完清理。
- **不得另起一套实现**：先找现有模块、helper 和状态约定再改；已有统一入口（裁剪、传输、会话、文件、持久化、DSH 0.3 适配）不得绕过或复制第二份。
- **不得重排目录或改名**：`development/src`、`development/tests`、`development/tools`、`build/<版本>`、`不上传的文件夹` 的现有职责和路径是构建、测试、安装脚本与文档共同依赖的契约。
- **改代码前先确认边界**：浏览器端 `client.js` 不碰 Node/文件系统/进程环境；宿主端 `.mjs`/`index.js` 做文件、网络、凭据和 DSH 宿主服务；协议与权限只在 `collaboration.mjs`、`transport.mjs`、`workspace-files.mjs` 对应层处理。
- **保留兼容和权限底线**：DSH 0.2.2 核心补丁路径与 DSH 0.3.x 客户端适配路径都要能工作；提示词审批、工具限制、裁剪范围、TLS pin、远程管理身份校验不得为省事放宽。
- **每次改动形成闭环**：行为改动配测试 → 五处版本号一致 → `发行版本.md` 六要素 → `交接历史.md` 追加 → 构建 → 备份并三处安装 → 明确报告已验证与未验证项。

## 1. 文档分工：一句话该写哪儿

| 文件 | 写给谁 | 只写什么 |
|---|---|---|
| `readme.md` | 用户 | 能做什么、怎么装、怎么连、限制 |
| `发行版本.md` | 升级的人 | 每个版本**实际改了什么**，顶部插入新段落 |
| `核心补丁.md` | 要装补丁的人 | 改了哪些接口、11 个文件的哈希、校验与回退 |
| `不上传的文件夹/验收清单.md` | 测试者 | 能照着点的步骤与判定标准 |
| `CONTRIBUTING.md`（本文件） | 接手的人／AI | 规则、现状、待决、手册 |
| `交接历史.md` | 想翻旧账的人 | 历史条目，只追加不改写 |

打包时会改名，别按原名去找：

- `不上传的文件夹/验收清单.md` → 包内 `ACCEPTANCE.md`（`build.mjs:42` 复制）。
- `核心补丁.md` → 包内 `CORE-PATCH.md`。**进包文件必须 ASCII 名**，Windows 的 `tar` 会把中文名写成乱码条目，解压出来是个打不开的文件。
- 包内文档只有三份：`README.md`、`CORE-PATCH.md`、`ACCEPTANCE.md`（见 `development/src/package.json` 的 `files`）。本文件与 `发行版本.md`、`交接历史.md` 只留在仓库，不打进安装包。

**不要把"当前状态"写进 readme，也不要把使用说明写进本文件。**

## 1.1 目录地图：文件只能放在这里

下面是本仓库的固定目录契约。新文件先按职责归位，再写代码；找不到合适位置时先在现有模块里复用，不要自创顶层文件或平行目录。

```text
DSH远程协作/
├─ readme.md                         用户文档（功能、安装、连接、限制）
├─ 发行版本.md                       版本说明，顶部插入新版本（发布脚本读取）
├─ CONTRIBUTING.md                   本文件：规则、现状、待决、手册（接手者入口）
├─ 核心补丁.md                       DSH 0.2.2-rc.5 核心补丁文件表/哈希/回退
├─ 交接历史.md                       历史记录，只追加条目，不改写旧条目
├─ ICON.png / LICENSE / NOTICE       仓库资源与许可声明
├─ development/
│  ├─ src/                           唯一运行时源码目录（打包时进入 bundle）
│  │  ├─ index.js                    宿主插件入口：DSH 服务注入、管理控制路由、生命周期
│  │  ├─ client.js                   浏览器端客户端：面板/侧栏 UI、DSH 0.3 客户端适配层、会话流客户端
│  │  ├─ collaboration.mjs           协作协议核心：房间、设备配对/权限、动作分发、审批队列、SSE 流、持久化编排
│  │  ├─ sessions.mjs                宿主会话桥：DSH sessionController 读取、历史页、缓存、提示词/命令/停止/附件/模型
│  │  ├─ wire-cut.mjs                唯一裁剪模块：历史/水位/直播统一上限与正文/推理/图片引用输出规则
│  │  ├─ transport.mjs               HTTP/TLS/SSE 传输、地址判定、JSON/SSE 编解码、problem() 错误模型、callPeer
│  │  ├─ workspace-files.mjs         受限工作区文件操作：分页、文本、上传下载、修订号、路径与链接防线
│  │  ├─ persistence.mjs             凭据服务的房间/设备/主机身份持久化
│  │  ├─ core-patch.mjs              DSH 版本/ASAR 探测与 0.2.2 核心补丁安装/状态
│  │  ├─ overlay-identity.mjs        虚拟组网网卡身份/证书相关辅助
│  │  ├─ log-path.mjs                调试日志路径、写入状态与候选位置
│  │  ├─ package.json                插件清单（版本号唯一来源；exports/dsh.client/files）
│  │  ├─ cordis.patch.yml            DSH 插件 bundle 注册片段
│  │  ├─ locale/en.json / zh.json    插件包元数据（locale 元信息）
│  │  ├─ icon.png                    插件图标（导出给 DSH，≤ 256 KiB）
│  │  ├─ README.md                   包内给用户的简短说明（随包分发）
│  │  └─ LICENSE                     包内许可
│  ├─ tests/                         全部自动化测试（*.test.mjs，node:test）
│  └─ tools/                         开发/构建/发布脚本（不进入插件运行时）
│     ├─ build/build.mjs             构建 bundle + tgz + SHA256SUMS（同名版本拒绝覆盖）
│     ├─ build/publish-npm.mjs       npm 发布辅助
│     ├─ core-patch/                 核心补丁生成/安装/载荷白名单/源码还原
│     ├─ sync-versions.sh            版本同步/发布提交辅助
│     └─ download-*.mjs / tailscale/ 下载与工具资料
├─ build/<版本>/                     历史构建产物；构建脚本生成，禁止手改，禁止删除/覆盖
│  ├─ bundle/                        该版本可加载插件目录（profile 的 link 指向这里）
│  ├─ dsh-shared-workspaces-<版本>.tgz
│  └─ SHA256SUMS.txt
├─ 不上传的文件夹/                   本地未入库/未打包资料，不进入 npm 包
│  ├─ 验收清单.md                    测试者照做的验收步骤（构建时改名为包内 ACCEPTANCE.md）
│  ├─ 备份/                          每次安装前 profile 的 package.json / pnpm-lock.yaml / 链接备份
│  ├─ patched-core-backup/           0.2.2 核心补丁安装前的旧文件备份（只增不删）
│  ├─ dsh-core-remote-session/       0.2.2 核心补丁的独立源码工作树，不并入本仓库
│  └─ 对dsh-mobile-plugin的分析/     参考分析资料（只读参考，不当作本项目运行时）
└─ .tmp/                             便携 node/pnpm、下载缓存、一次性诊断脚本（用完清理）
```

**目录规矩（强制）**

1. **运行时只改 `development/src/`**。不要在仓库根目录新建 `.js`/`.mjs`/测试/HTML；不要直接把临时脚本塞进 `development/src`。
2. **测试只放 `development/tests/`**，命名用 `<主题>.test.mjs`，与已有测试主题保持一致；不要把测试脚本混进 `src/` 或 `.tmp/` 当正式测试。
3. **构建、补丁、下载、版本同步工具只放 `development/tools/`**；核心补丁载荷白名单只有 `development/tools/core-patch/payload.mjs` 一处。
4. **不手改 `build/<版本>/`**；构建内容只能由 `development/tools/build/build.mjs` 和 `core-patch` 工具生成。构建已存在就升版本，禁止删目录绕过。
5. **新运行时文件必须同步清单**：加入 `development/src/package.json` 的 `files`，并在 `development/tools/build/build.mjs` 的复制列表和 `exports`（若需被 DSH 加载）中登记；否则打包后会缺文件。
6. **临时文件和下载物只放 `.tmp/`**；非必要不放 C 盘，不留在仓库根目录或用户桌面。
7. **文档各归其位**：用户看 `readme.md`；接手者看 `CONTRIBUTING.md`；版本看 `发行版本.md`；历史只追加到 `交接历史.md`；测试者看 `不上传的文件夹/验收清单.md`；补丁看 `核心补丁.md`。不要把当前状态抄进 `readme.md`，也不要把使用说明抄进 `CONTRIBUTING.md`。

**按改动类型找文件**

| 要改什么 | 先看/只改哪里 | 不要改哪里 |
|---|---|---|
| 面板/侧栏视觉、按钮、文案、弹窗、DSH 0.3 客户端适配 | `development/src/client.js`（文案另看 `ui-strings` 约定与 `locale/`） | 不要另写聊天 UI；不要把宿主逻辑塞进 `client.js` |
| 房间/配对/权限/审批/动作/SSE 帧/能力握手 | `development/src/collaboration.mjs`；帧编解码在 `transport.mjs` | 不要在 UI 层自行判断权限或绕过审批 |
| DSH 宿主会话读取、历史页、提示词、命令、停止、附件、模型、缓存 | `development/src/sessions.mjs`；裁剪规则在 `wire-cut.mjs` | 不要在 `collaboration.mjs` 里重复写第二套会话裁剪/调用 |
| 历史、水位、实时流的内容输出边界 | `development/src/wire-cut.mjs`（`WIRE_LIMITS`） | 不要在 `sessions.mjs`/`collaboration.mjs` 各写一套裁剪 |
| TLS/HTTP/SSE/地址/超时/错误结构 | `development/src/transport.mjs` | 不要新开裸流端口或绕过 pin/认证 |
| 文件浏览、文本读写、上传下载、路径防线 | `development/src/workspace-files.mjs` | 不要在 `client.js` 直接读本机文件；不要绕过根目录/链接检查 |
| 房间持久化、主机身份、配对凭据 | `development/src/persistence.mjs` | 不要明文记录管理员密钥/凭据 |
| DSH 版本探测、0.2.2 核心补丁 | `development/src/core-patch.mjs` + `development/tools/core-patch/`；文档 `核心补丁.md` | 不要写入 `app.asar` 或把未加载的 `resources/app` 当可写目标 |
| 构建/打包/版本同步 | `development/tools/build/build.mjs`、`sync-versions.sh` | 不要手工复制 `build/` 或改 tgz |
| 行为测试/回归测试 | `development/tests/<主题>.test.mjs` | 不要删旧测试或用低覆盖测试替换回归测试 |

## 1.2 现行代码逻辑标准（必须沿这套架构改）

下面这些不是建议，是当前代码已经采用、后续改动必须延续的架构与写法。新增功能先在这套结构里找落点；确实需要改变结构时，先在本文件记录原因并说明兼容方案，不能悄悄另起一套。

### 1.2.1 两端边界（宿主 / 客户端严格分开）

- **宿主端**：`index.js`、`collaboration.mjs`、`sessions.mjs`、`workspace-files.mjs`、`transport.mjs`、`persistence.mjs`、`core-patch.mjs`、`log-path.mjs`、`overlay-identity.mjs` 运行在 DSH 宿主 Node 环境，可以使用 `node:fs`/`node:path`/`node:net`/`node:tls` 和 DSH 的 `ctx` 服务。
- **浏览器端**：`client.js` 运行在 DSH 客户端模块加载器内，**禁止**引入 `node:*`、`process`、`fs`、`path` 或读取本机环境；需要宿主能力时只能通过 `callControl()`、既有本地 HTTP/SSE 控制路由、或 DSH 客户端服务完成。
- **协议数据**：`collaboration.mjs` 运行在宿主端，房间/配对逻辑只依赖传入的 `sessions`/`files`/`persistence` 等接口；工作区文件操作统一走 `workspace-files.mjs`，凭据读写统一走 `persistence.mjs`，不要在该文件另起一套文件/凭据读写路径（现有调试日志写入除外）。跨模块共享的序列化、裁剪、错误码保持既有字段名。
- **客户端依赖**：`client.js` 只使用已注入的 DSH 服务（`sessions`、`uiWorkspace`、`modelDirectories`、`remoteAccess`、`commandUi`、`slots`、`locale`、`layout` 等）与已打包的 React/原语组件；不要新增第三方依赖或重造 DSH 已有组件。

### 1.2.2 各模块职责与不可越过的调用规则

- **`index.js`**：只做插件接线和入口。管理路由（`/api/shared-workspaces/control`）的身份校验、调试日志转发、调用 `createSessions/createPersistence/createCollaboration` 和生命周期清理在这里；业务判断放到对应模块。不要在这里复制会话/文件/协议逻辑。
- **`collaboration.mjs`**：所有房间、配对、授权、动作分发、审批队列、SSE 会话流入口、能力握手和持久化编排都在这里。错误统一用 `problem(status, message)`；文本/页码/大小校验复用本文件 helper。所有需要审批的提示词先过 `guard/assertApproved`，自动审批必须重新核对信任状态和速率限制；成功回执保持幂等并长期保留（受上限裁剪）。
- **`sessions.mjs`**：宿主会话能力的唯一适配层。所有 `ctx.sessionController`、`ctx.agents`、`ctx.tools`、`ctx.llm`、`ctx.typertGateway` 调用收口在这里；共享会话必须走 `restricted` + 工具限制 `ctx.tools.guard` / `restrict({ allow: [] })`；模型目录优先 `modelController.catalog()` 并保留 0.2 回退；列表/快照带 TTL 与在途合流（5 秒缓存、15 秒上限、5 分钟陈旧回退）。不要把会话逻辑散落到 `index.js` 或 `collaboration.mjs`。
- **`wire-cut.mjs`**：所有对外输出的唯一裁剪入口（历史页、`visibleMessages`、`head` 水位、原生条目、直播增量、图片引用）。只允许正文、按设备权限的推理、带 `attachmentId` 的图片引用；工具调用参数/结果、非图片文件块、diff、内联图片 data 一律不离开主机。上限集中在 `WIRE_LIMITS`，不要在其他文件复制数字。
- **`transport.mjs`**：所有监听、TLS/pin、地址判定、超时、SSE 编解码、`problem()`/`errorResponse()` 和 `callPeer/callPeerStream()` 都在这里。不要绕过 `listen()`/`callPeer()` 直接开新端口或裸 socket；新协议帧必须能 JSON 往返并由 `parseSseBlock/formatSseFrame` 处理。
- **`workspace-files.mjs`**：文件系统唯一入口。所有操作先做根目录包含校验、Windows 保留名/ADS/遍历检查、符号链接/硬链接/特殊文件拒绝；文本 10 MiB、二进制 500 MiB、两种文件均按 1 MiB 分块，revision 校验、上传暂存和原子提交保持现有语义。大型二进制上传/提交核对 revision 时按 64 KiB 顺序读取并计算哈希，不把整份旧文件读入内存；下载前核对也走这条路径。不要为了省事放宽路径或链接检查。
- **`persistence.mjs`**：只通过 DSH `credentials` 服务存取房间/设备/主机身份；不把密钥写入普通文件或日志；旧快照保留兼容读取。
- **`core-patch.mjs`**：版本判断以 DSH harness manifest 为准；DSH 0.3+ 必须通过 `original-fs`/`process.noAsar` 读 `app.asar` 并返回 `client-adapter`，绝不把未加载的 `resources/app` 当可写目标。核心补丁文件表只来自 `tools/core-patch/payload.mjs`。
- **`client.js`**：负责 DSH 原生界面接入、面板/侧栏和 0.3 客户端适配层；不要重写原生聊天渲染。改 UI 用 `h()` + 官方原语/样式对象，文案同时补齐中英文；改适配层必须保留下面 1.2.3 的 rc.4 约定。

### 1.2.3 DSH 0.3.0-rc.4 客户端适配层约定（改这一段前先读完）

DSH 0.3.x 把运行时装在 `app.asar`，没有原生 `sessions.registerExternalSession`，所以插件在**客户端运行时**给现有服务补齐外部会话能力。当前适配层针对 `0.3.0-rc.4`，已经踩过并修好的契约如下，回退任何一条都会让原生界面退化：

1. **外部会话表**：`dsh03.external` 是外部会话登记表；`createExternalRecord` 建立 `session/projections/eventSource`，`retainExternalSession` 用 `shiftDshRetention` 维护引用计数，引用归零调用 `retireExternalScope` 释放 scope/重置记录。不要直接绕过引用计数释放；原生近期会话也可能持有同一外部会话。注销时先关闭仍由主视图持有的会话（`workspace.clearMain`），再从外部表删除并通知列表监听，让原生近期会话释放引用，最后才回收引用已归零的记录；不要先清空登记表，否则原生无法按 id 找到并释放对应引用。保留旧版没有 `clearMain` 时的显式清理分支。
2. **列表快照**：`installDshListOverlay` 必须同时保留 `sessions.list` 的 `ids` 与 `byId`。rc.4 的工作区侧栏/搜索按 `ids` 遍历，外部行必须同时出现在两处；宿主更新列表时 `store.set` 要先剥离旧外部行，`getSnapshot` 再合并，避免宿主覆盖或残留。外部行字段保留 `id/title/displayTitle/running/retainedBy/blank:false/updatedAt/external/readOnly`（可选 `cwd`）。
3. **投影形状**：`modelSelection` 必须是 `{ lastUsed, next }`（初始均 `null`，模型目录更新后同步写入当前选择）；`inbox` 必须是 `{ 'next-turn': [], 'next-step': [] }`。不要写回 0.3.0-rc.2 时期的单层选择对象或缺失 `next`/`lastUsed`。
4. **提交结算**：`record.session.beginSubmission` 记录 `{ input, settled }`；`record.finishSubmission` 保证 `onAccept` / `onRetire({ reason: 'failed' })` 只触发一次；`abandon()` 和失败/异常路径都走 `failed` 结算，成功只走 `onAccept`。上层 rc.4 用 `Promise.race` 等 `acceptance.promise`，重复或漏发回调会造成草稿附件残留/发送状态卡住。
5. **队列接口**：`updateQueue` 对共享外部会话返回 `{ ok: false, error: { code: 'session/queue-item-not-found', ... } }`，配合 rc.4 `ConversationController` 对 `steer` 的静默跳过；不要把 `session/not-found` 当成队列错误抛出。
6. **命令目录旁路**：`installDshCommandsAdapter` 通过 `ctx.inject(['commandUi'])` 安装，对 `dsh03.external` 中的会话短路 `directory.ensureReady/warm/refresh`，返回空命令列表；不得让 rc.4 的 `commandUi` 对 `shared:...` 调用本机 `commands.list/execute`。`/model`、`/file` 等由本机插件注册的 contribution 仍由 `commandUi` 正常展示；其他手输 `/命令` 会落到 `source.prompt`，经共享提示词桥交给主机 `sessions.command`（`commands.execute`），这是有意设计。
7. **访问控制与会话切换**：`remoteAccess.source('session', externalId, action)` 只在可写且 `action === 'session/prompt'` 返回允许，其余（fork/rename/archive/cancel/status 等）返回拒绝，让原生菜单隐藏不支持的项；`whenResourceAccess` 在外部会话允许时直接通过 effect 执行回调，拒绝返回空 disposer，绝不能等本机授权表（外部会话不在 host 授权表里）。不要覆盖 `workspace.openSession`；让它用新版原生 `replaceMain` 同时维护主引用、当前选择和近期会话，外部行仍由列表与投影覆盖层提供。适配器只记录原生服务，退出外部会话时若它是当前主视图，优先调用原生 `clearMain`；旧版才使用 `mainReference`、`selection`、`recentViews` 的兼容清理。不要自行释放仍被近期会话持有的引用。
8. **适配安装门**：每个适配函数先用 `unwrapDshService` 取原生服务，若 DSH 0.2 已经自带 `registerExternalSession` 则立即跳过；`__dshSharedWorkspacesAdapter` / `__dshSwPatched` 防止重复包装。新增 DSH 0.2/0.3 兼容改动时要同时跑 `dsh03-client-adapter.test.mjs` 和 `dsh03-core-compat.test.mjs`。
9. **实时更新的序号**：外部会话的 `visibleMessages` 可能没有 `seq`，不能用它推断实时流游标。`conversationWatch` 先用宿主会话的 `latestSeq(id)` 取最后序号，只有旧版没有该能力时才回退到可见消息的 `seq`；没有合法整数就按原逻辑等待。

### 1.2.4 协议、安全与输出不变量

- **能力协商兼容旧对端**：`hello` 返回协议版本和 capabilities；新增字段/帧/动作一律向后兼容（旧对端忽略未知字段，缺能力时回退长轮询/普通消息）。不要删除或改名已有动作名、字段名。
- **审批先于写入**：提交提示词必须先经过房间权限/审批守卫；未授予「可以在主机对话」的请求只能进审批队列，自动审批要在提交前重新核对信任状态和限流；取消/停止同样按权限和评审路径处理。
- **工具限制**：共享会话内通过 `ctx.tools.guard`/`restrict({ allow: [] })` 禁用工具，任何新会话入口（新建、恢复、命令）都不能绕过这层。
- **裁剪不变量**：工具参数/结果、文件块（非图片）、diff、图片内联字节、未授权推理绝不离开主机；只允许 `wire-cut.mjs` 定义的正文/推理/图片引用。改历史页、直播流、附件或图片逻辑时必须补/跑 `wire-cut.test.mjs`。
- **文件防线**：只对共享工作区根内普通文件操作；拒绝符号链接、硬链接、特殊文件、ADS、保留名、路径穿越；写文件必须校验 revision 并原子落盘；错误信息脱敏。
- **网络与凭据**：连接先验证 pin 再发凭据；overlay 只接受选定网卡/私网范围；远程管理只允许已认证 owner（`peer.principal.kind === 'owner'`），本机也校验 owner；日志只写调试事件，不写管理员密钥、pin、token 或文件内容。
- **SSE 流**：`/v1/collaboration/stream` 使用 `entries/stream/running/resync/heartbeat/error` 帧；15 秒心跳、4/16 MB 软硬背压、单主机 8 条流上限、游标续传与 `resync` 保持；草稿合帧 200ms/1KB、`frameBatch` 40ms/8 条；旧对端或流失败回退长轮询，不能把长轮询路径删掉。

### 1.2.5 代码风格与实现习惯

- `.mjs` 用 ESM（`import`/`export`）；`client.js` 保持模块加载器工厂结构和 2 空格缩进；使用单引号、通常省略分号；多行对象/数组带尾逗号；优先 `const`、`async/await`、早返回。
- 标识符、函数名、协议字段用英文；用户可见文案用中文（面板英文/中文两套字典都要补）；注释解释“为什么这样做/约束是什么”，不要逐行翻译代码。
- 优先小函数、局部 helper；复用现有 `problem()`、`logDebug()`、校验器、响应封装；不要复制大体量逻辑。改动保持最小，不顺手重排/格式化无关代码。
- 错误处理分层：宿主/协议抛 `problem(status, message)` 或 `RemoteError`，HTTP/TLS 用 `errorResponse/formatSseFrame`；浏览器端只在 `logDebug` 记诊断，不把原始堆栈当用户提示，不静默吞掉会破坏状态机的错误。
- 订阅/定时器/AbortController 必须在组件/适配卸载时清理（`ctx.effect`、`subscribe` 返回的 disposer）；不要制造挂在全局的定时器或未关闭的流。
- 不新增不必要依赖；能用的已有工具直接使用（便携 node、DSH 自带 Electron/Node、系统 tar/PowerShell）。

### 1.2.6 测试与文档同步标准

- 每处行为改动配测试；修 bug 先写能复现 bug 的回归用例；测试数量只增不减。测试文件放 `development/tests/`，使用 `node:test` + `node:assert/strict`，按主题归入现有文件或同目录新文件。
- 改完运行完整 glob：`...node.exe --test development/tests/*.test.mjs`（不要只跑单个文件后就算过；网络测试在无虚拟网卡时允许按需跳过，但其余必须通过）。
- 测试夹具不要依赖真实用户 DSH/真实密钥；需要真实 Electron/ASAR 验证时用 `ELECTRON_RUN_AS_NODE=1` 和本机 DSH 可执行文件，并在 `发行版本.md` 写明证据。
- 版本号五处同步：`development/src/package.json`、`development/src/client.js` 的 `PLUGIN_VERSION`、`development/src/README.md` 标题、`readme.md` 当前发布、本文件「当前状态」；外加 `发行版本.md` 对应段和 `不上传的文件夹/验收清单.md` 的版本提示。
- 纯文档改动也升版本（记录在 `发行版本.md`，构建/安装流程按当前规则执行），否则打包内容、版本号和说明会漂移。
- `docs.test.mjs`、`patch-gate.test.mjs`、`ui-strings.test.mjs`、`listener-layout.test.mjs`、`panel-navigation.test.mjs` 等防漂移测试是全绿门槛，不能为了让改动过而删断言或放宽正则。

### 1.2.7 不要做的事（负面清单）

- 不要绕开 `wire-cut.mjs` 直接把 DSH 原始事件/工具内容下发。
- 不要绕过 `sessions.mjs` 直接调用 `ctx.sessionController` 写会话或把共享会话工具权限放开。
- 不要在 `client.js` 引入 Node/文件系统/环境变量，或伪造一个绕开 DSH 0.3 适配层的自绘对话窗口。
- 不要用本机 `remote.commands` 对 `shared:...` 外部会话执行命令/补列表；不要移除 rc.4 的列表 `ids` 合并或把 `modelSelection` 改回单层对象。
- 不要直接改 `build/<版本>/`、删除历史构建或 `patched-core-backup/`、把临时脚本留在仓库根目录或 C 盘。
- 不要自动重启用户正在用的 DSH；不要 `git commit`/`push`；不要未经说明改动与本任务无关的模块。

## 2. 一次变更必须写清六件事

任何进入 `发行版本.md` 的段落，按这六项写，缺一项读者就得猜：

1. **现象**：用户看到什么（原话最好）。
2. **原因**：哪行代码、哪种假设导致。
3. **改动**：动了什么，怎么动。
4. **影响面**：哪些行为会变，哪些**故意没变**。
5. **验证**：跑了什么、结果如何；**没验证的必须写"没验证"**。
6. **版本**：为什么是这个版本号（见第 3 节）。

## 3. 版本号与发布纪律

`0.大版本.小版本`：大版本＝大量改代码、修严重 bug、动主流程或加跨端能力（小版本归零）；小版本＝小修小改、既有能力上加小功能。

每次出新版本，同步在 `发行版本.md` 顶部**插入** `## x.y.z`（`sync-versions.sh` 会读它生成提交信息与 Release 正文，缺条目会 WARN）。纯文档改动也升版本，否则包内内容与版本号对不上。

**发布纪律**：

- `build/x.y.z` 一旦发布过就**不能删除**；构建脚本本身拒绝覆盖已有目录，不要用 `rm -rf` 绕过。要改内容就升版本号。
- **所有历史存档一律保留**（`build/*`、`patched-core-backup/*`）；删除只能由用户明确指示。
- 每一版只写**该版本实际改了什么**，不要复制上一版文字充数。
- **安装新版本不能只手改符号链接**：`~/.dsh/profiles/<profile>/pnpm-lock.yaml` 记着 `link:` 目标，DSH 启动或插件管理器跑一次 pnpm 就按 lock 改回去。三处一起改，或直接用插件管理器装 tgz 让它写 lock。
- **判断当前跑的是哪一版**：面板标题右侧的 `v<版本>`。客户端包只在 DSH **完整重启**后重新合成，关窗口不算退出。
- 发布（提交 + 打标签 + Release + npm）由用户的发布脚本/AI 做（`development/tools/sync-versions.sh`、`不上传的文件夹/发布到npm*.cmd`）。接手方只负责把代码、文档、`build/<版本>/` 准备好。

## 4. 代码与测试约定

- §1.2 是现行架构与实现的总则，本节是提交前的核对清单；两者冲突时按更严格、且不破坏现有兼容与安全边界的那一条执行。
- **每处行为改动都要有测试**。修 bug 加"复现该 bug"的用例；删功能同步删它的测试，并在版本说明里写明。
- 测试数量只增不减。当前基线写在「当前状态」里，数字对不上先确认是不是自己删掉了别人的用例。
- **三项网络测试需要虚拟网卡在线**（`authenticated room operations over a real Windows overlay address`、`real TLS rejects an incorrect pin`、`virtual network compresses large text`）。没开虚拟网卡时会显示 `skipped`，不算失败；当前基线是 **353 项 / 0 失败**（本轮无活动虚拟网卡，350 通过、3 跳过；其他环境如启用网卡应运行并核对三项网络用例）。全套请用标准 Node；用桌面版可执行文件的 `ELECTRON_RUN_AS_NODE` 跑核心补丁/asar 安装测试会因只读 `process.resourcesPath` 与 Electron 版本探测出现 5 项环境误报，不能据此判定产品回归。
- 防漂移测试会替你报警：
  - `docs.test.mjs`：**五处版本号**必须一致（`development/src/package.json`、`client.js` 的 `PLUGIN_VERSION`、`development/src/README.md` 标题、`readme.md` 的「当前发布」、本文件「当前状态」）；`发行版本.md` 必须有当前版本段；`核心补丁.md` 的哈希表必须与产物一致；图标存在且 ≤ 256 KiB。
  - `patch-gate.test.mjs`：不许出现自动安装、按钮必须绑定检测结果、远程浏览器放行规则。
  - `ui-strings.test.mjs`：用到的文案键与样式键必须存在。
  - `listener-layout.test.mjs` / `panel-navigation.test.mjs`：面板布局与跳转不回退。
- **客户端包只在 DSH 完整重启后重新合成**。改完 `client.js` 看不到效果，先怀疑没重启，不是代码没生效。
- **宿主与客户端有明确分界**：`client.js` 不读 `process.env`、不碰文件系统；一切"看机器"的事由宿主做，客户端只发请求。
- **写配置文件禁止 BOM**：PowerShell 的 `-Encoding utf8` 会加 BOM，Node 解析 `package.json` 直接失败。用 `UTF8Encoding($false)`。
- 补丁载荷的白名单只有一处：`development/tools/core-patch/payload.mjs` 的 `PACKAGES`（6 包 / 11 文件）。`build.mjs` 与 `make-core-patch.mjs` 都从它取，别在别处再抄一份列表。

## 5. 常见任务手册

**发一个新版本（7 步）**

1. 改代码 → 跑测试到全绿。
2. 五处版本号同步（见第 4 节 `docs.test` 清单）。
3. `发行版本.md` 顶部插入 `## x.y.z`（按第 2 节六要素）。
4. 本文件「当前状态」的版本号与测试数一起改。
5. 构建：`build/<版本>/` 生成 bundle、tgz、`SHA256SUMS.txt`。
6. 每次新版本测试、构建和校验通过后，默认备份并安装到本机 DSH 桌面版，不另问是否安装。核对依赖、锁文件、插件链接和实际版本；不自动重启 DSH。
7. 告诉用户「装哪个文件、要不要重装补丁、要不要重启」。

**装本机（三处）**

```bash
TARGET="$HOME/.dsh/profiles/desktop/node_modules/dsh-shared-workspaces"
rm -rf "$TARGET" && ln -s "<仓库>/build/<版本>/bundle" "$TARGET"
# 再改 ~/.dsh/profiles/desktop/package.json 的 dependencies 与 pnpm-lock.yaml 的 specifier/version
readlink "$TARGET"   # 必须指向 build/<版本>/bundle
```

**只改文案**：改 `client.js` 里 `en`/`zh` 字典 → 跑 `ui-strings` 测试 → 升小版本 → 构建。

**改补丁源码**：在 `不上传的文件夹/dsh-core-remote-session`（基线 `9c2670d3`）改源码 → 更新 `source.diff` → `node development/tools/core-patch/regenerate.mjs --write`。这个脚本会：核对「基线 + `source.diff` 能否还原工作树」→ 构建 → **逐文件语义比对**（CSS 去掉注释/空白/单位后才比字节，所以重建天然有差异不会误报）→ 内容真有不同就退出 1 且不写回。改完同步 `核心补丁.md` 的哈希表（`docs.test` 对账）→ 两台机器重装补丁。

**补丁"装不上"的三种原因**（先分辨再动手）：

| 面板写什么 | 含义 | 处理 |
|---|---|---|
| 只支持官方版 DSH …，这台不是 | 版本不符 | 换官方版，或按该版本重做补丁 |
| 没找到 DSH 安装目录 + 已查找列表 | 目录没认出来 | 面板手填目录，或设环境变量 |
| 这个目录不是 DSH 安装目录 | 填错了层级 | 填到 `…\resources\app` 或 `…\resources\app\dsh` |

**找 DSH 目录的顺序**：环境变量（`DSH_INSTALL_ROOT` / `DSH_ROOT` / `DSH_APP_ROOT` / `DSH_DESKTOP_ROOT`）→ 按 `@deepseek-ai` 包位置反推 → 运行中 DSH 的 `resources\app[dsh]` → 程序位置往上三层 → `%LOCALAPPDATA%` 标准位置。面板显示目录**来自哪里**。

## 6. 故障速查

| 症状 | 先查这个 |
|---|---|
| 改了 `client.js` 但界面没变 | DSH 是否**完整退出**重启；面板标题的 `v<版本>` 对不对 |
| 版本号自己退回去了 | `pnpm-lock.yaml` 是否还钉在旧版本（三处规则） |
| 按钮点了没反应、面板停在「已停止」 | 监听是否真的起来了；`查看最近日志` 最后 20 行 |
| 协作者看不到对话 | 这台机器核心补丁 `11/11` 了没；对面是不是同一插件版本 |
| 补丁面板一直转圈 | 宿主 `corePatchStatus` 走的是只读路由，检查 `DSH_HOME` 是否可写 |
| 测试报 `ENOTDIR` / 模块找不到 | 测试命令是否漏了 `*.test.mjs` glob |

## 7. 原生界面接口（按阶段接入）

侧栏和主面板已接入。DSH Web 的 seed.ts 预载 ui-primitives，插件直接复用 Button、Input 和 Modal。

| 接口 | 作用 | 官方先例 |
|---|---|---|
| `ctx.slots.register({ name: 'main', key, ... })` + `ctx.layout.selectPanel(key)` | 注册一个整页主面板 | 「插件」页 |
| `ctx.slots.register({ name: 'sidebar.panellist', id, order, label })` | 在侧栏「更多」里加一行入口 | 同上 |
| `ctx.slots.register({ name: 'settings.section' })` | 设置页里加一节 | 「模型」「联网搜索」 |
| `shell.overlay` | 右下角 toast | 官方到处在用 |
| `@deepseek-ai/dsh-client-ui-*` 各包 | 官方按钮/输入/列表/分节/对话框组件，可直接当 React 组件用 | — |

**已选方案**：原生主面板与设置页结合。0.13.0 先交付首页、创建和加入；后续按成员展开权限，再迁移设置。

房间 state 在界面可见时仍每三秒轮询，供主动打开的面板刷新；在线状态改由每个打开页面独立上报：可见时每五秒续期，切到后台仍算在线但不轮询房间状态，正常离页立即通知主机离线。管理详情由 `shell.overlay` 中的原生抽屉承载，抽屉顶部避开 DSH 原生窗口标题栏的安全区域。共享工作区设置同时注册到 `plugins.row.config` 和 `settings.section`，两处都用宿主注入的 `configForms` 取得同一个原生配置表单，走原生修订号和托管保存，插件不直接改 profile 或配置文件，也不另存一份设置。

## 当前状态 · 0.35.0（2027-01-01）

- **本轮重点** 按用户要求适配本机最新官方 DSH `0.4.0-rc.2`。插件 `0.34.1` 虽仍能加载，但对照实际安装包源码确认：新版扩展了客户端会话接口，移除了工作区旧的关闭方法，并新增独立的图片上传和空闲候补恢复流程。本轮补齐这些真实差异，保留旧版 DSH 的行为。
- **具体改动** `development/src/client.js`：为外部共享会话补齐 `workingDirectory`、`executionWorkingDirectory`、`resumeQueue` 与 `imageLimits` 投影；`session/cancel` 只对可写共享开放，`session/resumeQueue` 只在主机握手公布 `native-conversation-resume` 时开放。离开共享对话时不再调用 DSH 0.4 已移除的 `workspace.closeSession`，改走原生 `clearMain`；旧版仍调用原方法。新增 `fileUpload` 适配：共享外部会话的图片上传只在内存中接受专用回执，按共享协议提前检查数量与大小，发送时由既有 prompt 桥转成主机可接收的图片块；主机拒绝时保留回执供重试，接受后立即释放。普通文件不进入本地上传器，本机普通会话的图片和文件上传仍原样转发。`development/src/sessions.mjs`、`collaboration.mjs`：新增只对受限共享会话开放的 `resumeQueue`，调用原生控制器前先解析 Agent 并套用继承工具屏蔽，权限在调用前后各校验一次；通过 `native-conversation-resume` 能力握手和 `resumeQueue` 控制操作接入，旧宿主默认不开放。
- **验证结果** 先新增 8 项回归并确认旧实现全红：DSH 0.4 会话目录、停止与恢复成员，旧宿主不显示恢复，图片上传回执桥接与失败重试、内联图片回归，工具调用基线流重连，返回共享对话时的工作区清理，主机空闲候补恢复及协议能力转发。定向客户端、队列与协议测试 90 项全通过。标准 Node 全量自动化测试 367 项：364 通过、0 失败、3 项因本机没有活动虚拟 IPv4 网卡跳过。自动测试只验证隔离接口和协议行为，真实窗口与双机联动仍按验收清单 6.11 节人工确认。
- **兼容性** 0.35.0 对齐官方 DSH 0.4.0-rc.2 实际安装包；旧版 DSH 与旧对端按能力回退。未修改原生 DSH 安装，无新增依赖，权限定义、存档格式和既有协议字段不变。
- **构建产物** `build/0.35.0/dsh-shared-workspaces-0.35.0.tgz`：1,336,842 字节，SHA-256 `cc5ccd7e931278c2cfafd1589e211f9f4907418b1869b2c0f8980720cb7e8f97`，与随附校验文件一致；归档内 manifest、客户端版本、内置说明和验收清单均为 0.35.0，共 70 个普通文件。
- **本机安装** 在 DSH 0.4.0-rc.2 中调用原生 `plugin_manager install_bundle` 一次成功：包管理退出码 0，`changed: true`、`application: "applied"`、`enabled: true`、`version: "0.35.0"`、`warnings: []`。桌面配置的本地包指向 0.35.0，锁文件记录的 SHA-512 完整性摘要与归档一致；从最终归档解包到暂存后，与已安装目录各 70 个普通文件逐个 SHA-256 比对无差异。未主动重启或升级 DSH；已打开的窗口可能仍在运行旧客户端脚本，需要完整退出重开。
- **待人工验收** 请两端都更新到官方 DSH 0.4.0-rc.2 与插件 0.35.0，完整退出重开后按 `不上传的文件夹/验收清单.md` 6.11 节检查返回共享对话、文字与停止、附加图片与失败重试、普通文件拒绝、恢复候补队列以及旧版混用。真实双机行为未在本次自动化中执行。

## 历史状态 · 0.34.1（2026-12-29）

- 修复右侧「管理」与房间详情页签点击切换时的亮白边：页签不再跟随通用过渡，选中立即使用柔和灰底，按下反馈与键盘焦点提示保留。全量 359 项中 353 通过、6 项因当时缺少对应虚拟网卡跳过；最终包 1,333,145 字节。完整记录见[发行版本](发行版本.md) 0.34.1 段及历史存档。

## 历史状态 · 0.34.0（2026-12-28）

- 为插件自有控件补充克制的悬停、按下与短暂淡入反馈，遵循触屏及「减少动态效果」设置；全量 358 项中 355 通过、3 项跳过；最终包 1,332,584 字节。完整记录见[发行版本](发行版本.md) 0.34.0 段及历史存档。

## 历史状态 · 0.33.1（2026-12-28）

- 修复右侧「管理」与房间详情的页签焦点外观：鼠标或触摸点击后只保留选中样式，键盘切换保留主题化细提示。全量353项中350通过、3项跳过；最终包1,330,959字节。完整记录见[发行版本](发行版本.md)0.33.1段及历史存档。

## 历史状态 · 0.33.0（2026-12-25）

- **本轮重点** 按用户对权限页的反馈重做协作者可见的概览外观：去掉居中的大号亮绿色标签，改成简洁的两栏权限状态清单，窄窗口自动一栏；标题右侧显示实际已允许的数量。仅改善界面，权限含义、按角色和设备的授予、暂停与实时更新规则全部沿用。
- **具体改动** 英文和中文都增加六个短权限名称及允许数量文案；每项用「名称—符号与状态文字」对齐，对勾/空心圆附带隐藏的辅助语义，已允许/未允许同时有文字，不只靠颜色。清单使用 DSH 原生主题变量、细边框、分隔线与原生按钮，桌面两栏、窄屏一栏，长名称可换行且状态不被挤出。协作者概览页脚只保留右侧风格低调的「离开工作区」，移除该页重复的「进入对话」「返回共享工作区」；左下角共享对话入口不动，主机自己的暂停、删除和其它管理页不动。
- **兼容性** 不增加依赖、权限、接口、核心补丁或持久化字段，不修改真实 DSH 安装。旧版服务端/对端照常显示原有权限页，不因新增文案或布局失败；暂停、撤销权限或没有查看权限时不显示为已允许。
- **本轮验证** 标准 Node 全量自动化测试 351 项：348 通过、0 失败、3 项因本机没有活动虚拟 IPv4 网卡跳过。新增 `permission-overview.test.mjs` 5 项，加上短文案和面板导航等定向回归合计 37 项全部通过；覆盖默认拒绝、实时权限与允许数、角色和暂停条件、原生清单语义、两栏/单列响应式、主题变量、低调离开按钮、移除两个页脚入口、保留主机操作和原有按钮调用。真实窗口的浅深色、窄窗与双机视觉尚未人工验收。
- **构建与本机安装** 最终包 `build/0.33.0/dsh-shared-workspaces-0.33.0.tgz`：1,330,386 字节，SHA-256 `7c54185823656a43cdd8a1d70a904b98da998da6d0884385b08b2114c5a7588e`，与随附校验文件一致，归档内声明、内置说明及验收清单均为 0.33.0。先用 DSH 原生插件管理器安装工作区最终包，一次成功：`application: applied`、`enabled: true`、`changed: true`、`warnings: []`、版本 0.33.0、包管理退出码 0；再次查询原生管理器，确认仍启用且运行状态为 active。安装前把桌面配置清单与锁文件备份到工作区临时目录；清单共 26 项依赖，只有本插件的本地包指向从 0.32.0 变为 0.33.0；锁文件行数不变，6 行替换为 6 行，仅涉及本插件路径、版本与完整性等记录。归档内 70 个普通文件与安装目录逐个比对 SHA-256 全部一致。真实 DSH 仍为 0.3.0-rc.5，未重启、未升级或改真实安装，未提交或推送 Git；临时核验目录、日志和备份在交付前清理。
- **待人工验收** 请完整退出并重开 DSH（只关窗口不算），按 `不上传的文件夹/验收清单.md` 6.7 节检查宽窗两栏、窄窗一栏、长名称换行、深浅主题、符号与文字状态、已允许数量随权限更新、页脚仅右侧离开、左下入口正常，以及主机管理不受影响。真实双机仍需人工确认。

## 历史状态 · 0.32.0（2026-12-24）

- **本轮重点** 按用户反馈把共享对话里真人消息的署名从气泡上方移到右侧时间后面、复制按钮前面，使用 DSH 原生消息操作栏，不修改真实 DSH、不重绘消息。只给真人新消息显示；AI、工具、审批与等待中的回执不显示。升级前没有归属记录的旧消息不补写，0.31.0 已署名的消息移到新位置。
- **对应与同步** 沿用按房间保存的有界发送归属，并在真实消息进入会话后把记录对应到它自己的消息编号；缺少编号的旧记录在加载时通过 DSH 只读历史分页补查，查不到时仍按回执编号兼容显示。三种改名入口、权限、暂停规则和按稳定发送者同步所有历史名字都不变，不把显示名写死进正文。
- **兼容性** 旧版对端不显示新版署名而照常聊天；查询依赖官方会话接口且失败不阻断载入。不新增权限、核心补丁或原生存档修改，清理历史查询临时日志。
- **本轮验证** 标准 Node 全量自动化测试 345 项：342 通过、0 失败、3 项因本机没有活动虚拟 IPv4 网卡跳过。`room-protocol.test.mjs`、`queue-projection.test.mjs` 与原生客户端适配层合计 82 项全部通过；覆盖新操作栏位置、原生显隐样式、只显示真人、编号优先且无编号兼容、每会话分页补查、乱序分页、重启迁移后改名和查询失败降级。最终包 `build/0.32.0/dsh-shared-workspaces-0.32.0.tgz`：1,328,936 字节，SHA-256 `7dee61535ce927e10373a85bf070ea8ecc1c0412a3b50382c3168b2803c60f65`，与随附校验文件一致，归档内声明、内置说明及验收清单均为 0.32.0。
- **本机安装** 先用 DSH 原生插件管理器安装工作区最终包，一次成功：`application: applied`、`enabled: true`、`changed: true`、`warnings: []`、版本 0.32.0、包管理退出码 0；随后用原生管理器确认插件仍启用且运行。安装前把桌面配置清单与锁文件备份到工作区临时目录。清单共 26 项依赖，只有本插件的本地包指向从 0.31.0 变为 0.32.0；锁文件同为 2,129 行，6 增 6 删仅涉及本插件路径、版本与完整性等记录。归档内 70 个普通文件与安装目录逐个比对 SHA-256 全部一致。真实 DSH 仍为 0.3.0-rc.5，未重启、未升级或改真实安装，未提交或推送 Git；临时核验目录、日志和备份在交付前清理。
- **待人工验收** 完整退出重开后按 `不上传的文件夹/验收清单.md` 6.6 节，核对实际右侧时间与复制按钮之间的小字、悬停/聚焦显隐、长名字和窄窗、浅深色、仅真人、旧消息不补写、三种改名以及双端重启同步；真实双机仍需人工确认。

## 历史状态 · 0.31.0（2026-12-24）

- **本轮重点** 给共享对话中的真人消息署名，并提供主机改自己、协作者改自己、主机给已批准协作者改名三个入口。只用 DSH 原生 `conversation.chat.user.before` 插槽在用户气泡上方显示右对齐小字，不重绘聊天内容；只给真人消息显示小字，AI、工具及系统提示不署名，升级前的旧消息不猜测作者。
- **身份与同步** 宿主以房间为单位保存有界的发送归属，绑定稳定发送者身份（主机或已批准设备）而非只存显示名。宿主直接发言从原生持久用户消息确认；访客发言在提交前预留、收到真实原生消息后确认，失败或未进入会话则撤回。改名沿既有原生表单更新房间显示名或已批准设备名，同时更新该发送者的所有历史署名；客户端订阅房间状态，原生插槽随新名字重绘，旧署名不会保留旧名。持久化只存本房间会话编号、消息回执编号、发送者身份与名称；旧快照缺少归属字段仍可加载，不补写旧消息。
- **兼容性** 新能力随协作握手提供并按原生流插槽可用性降级；旧版对端仍能正常聊天和查看消息，只是不显示新版署名。无新权限、无新核心补丁，沿用设备审批与发言权限；暂停时禁用设备改名入口。
- **本轮验证** 新增协议回归与适配层断言后，标准 Node 全量自动化测试 342 项：339 通过、0 失败、3 项因本机没有活动虚拟 IPv4 网卡跳过；`room-protocol.test.mjs` 63 项全部通过，含发送归属、主机/协作者/设备三种改名、旧署名随改、暂停与撤权边界、拒发/未确认消息不写署名、旧快照兼容和重启后持久恢复。最终构建 `build/0.31.0/dsh-shared-workspaces-0.31.0.tgz`，大小 1,327,098 字节，SHA-256 为 `62b84b0a7cc8b0cdd9982ed395f53f3505d49e4b31ef7b24ff331d51143cb156`，与随附校验文件一致，归档内声明、内置说明及验收清单均为 0.31.0。
- **本机安装** 安装前在工作区临时备份桌面的插件清单与锁文件。用 DSH 原生插件管理器移除旧包返回 `application: applied`、`changed: true`、`warnings: []`、包管理退出码 0；首次安装因另一个插件的下载超时失败，重试原生安装成功，返回 `application: applied`、`enabled: true`、`changed: true`、`warnings: []`、版本 0.31.0、包管理退出码 0。与原清单比较仅共享插件依赖的本地包路径变化；锁文件同为 2,129 行，6 增 6 删仅涉及该插件的路径、版本、完整性等记录。安装清单、客户端常量、内置说明及验收清单均为 0.31.0，归档 70 个普通文件与安装目录逐个比对 SHA-256 全部一致。真实 DSH 仍为 0.3.0-rc.5，未重启、未升级、未改真实安装，未提交或推送 Git。
- **待人工验收** 完整退出重开后按 `不上传的文件夹/验收清单.md` 6.6 节，核对实际原生气泡上方署名、仅真人署名、旧消息不补写、三种改名入口以及双端同步和重启保持；真实双机、浅深色与窄窗口仍需人工确认。

## 历史状态 · 0.30.0（2026-12-24）

- **本轮重点** 让共享对话里的技能真正可用。主机通过 DSH 原生技能目录筛选公开技能，协作者在原生斜杠菜单选用；主机未公开但协作者本机已有的用户技能，可在输入框手动写 `/技能名 …`，由协作者本机读取说明并转交主机模型。不修改 DSH 安装、原生斜杠界面或协作存档格式。
- **公开范围与安全边界** 主机只列最终生效、允许用户手动调用、来源为个人或当前工作区目录的技能，最多 256 项；只给名称、清理为单行的简短说明和是否允许模型自动选用，不传正文、位置、提供者、资源目录或私有技能名。主机的共享技能继续由主机原生展开和加载；以 `/私有名` 调用未公开的主机技能会被拒绝。协作者本地技能只允许相同来源白名单、允许用户手动调用、说明不超过 64,000 字符；发送时去掉开头技能名并包成 DSH 风格的文字说明，同时跳过主机命令路由。它只是文本，不携带脚本或资源，也不能让主机读取协作者电脑。待批时主机只显示本地技能名，正文保存在待审内存中并随审批交给 DSH，不写入协作存档。
- **兼容性** 新增 `shared-skills` 握手能力，只在主机原生目录可读时声明；旧版对端不显示共享技能，仍按原发言、命令和审批流程工作。原生斜杠菜单中新来源使用 DSH 的注册接口，保留下方本机来源；本机技能在桌面输入框手动输入即可，不新增设置、按钮、协议版本或核心补丁。
- **本轮验证** 标准 Node 全量自动化测试 338 项：335 通过、0 失败、3 项因本机没有活动虚拟 IPv4 网卡跳过。定向检查覆盖主机公开目录筛选与不泄露正文/路径、本地技能来源与长度限制、三类审批路径的正文包装、错误名称/超长输入拒绝、主机命令不误执行、旧能力回退，以及原生斜杠来源不替换本机技能；真实双机与窗口菜单视觉效果仍需人工验收。最终构建 `build/0.30.0/dsh-shared-workspaces-0.30.0.tgz`，大小 1,321,149 字节，SHA-256 为 `72518e0d948c6846f8557f8992f000b863fb5ea6c84d7fe359c68cdb581bab36`，与随附校验文件一致，归档内声明、内置说明及验收清单均为 0.30.0。
- **本机安装** 安装前在工作区临时备份桌面的插件清单与锁文件。用 DSH 原生插件管理器移除旧包，返回 `application: applied`、`changed: true`、`warnings: []`、包管理退出码 0；再安装本地 0.30.0 包，返回 `application: applied`、`enabled: true`、`changed: true`、`warnings: []`、版本 0.30.0、包管理退出码 0。与原清单比较仅共享插件依赖的本地包路径变化；锁文件同为 2,129 行，差异仅该插件的路径、版本、完整性等记录。原生列表确认已启用且运行中；安装清单、客户端常量、内置说明及验收清单均为 0.30.0，归档 70 个普通文件与安装目录逐个比对 SHA-256 全部一致。真实 DSH 仍为 0.3.0-rc.5，未重启、未升级、未改真实安装，未提交或推送 Git。
- **待人工验收** 完整退出重开后，按 `不上传的文件夹/验收清单.md` 6.5 节核对主机公开技能、私有技能拦截、协作者本地技能手动转交、人工审批提示、旧版回退与浅深色窄窗口。真实模型是否按技能说明执行、资源需求与双机结果需人工确认，自动测试不替代实机。

## 历史状态 · 0.29.0（2026-12-24）

- **本轮重点** 修复共享对话在主机回复期间发出的消息没有原生候补回显的问题，并接通原生候补栏的修改、删除、立即转向。复用 DSH 原生会话队列和界面，不改真实 DSH 安装，也不改共享对话之外的操作。旧版对端继续原流程。
- **多文件夹规则** 插件把当前工作区的全部目录做成文件页顶部标签，顺序与 DSH 一致，下面显示所选目录内的相对位置与条目。标签用不透明编号与名称标识，不把主机绝对路径发给协作者。每次操作只使用所选目录；上传、下载和断点续传记住发起时的目录，其他目录中同名文件互不影响。主机修改目录列表后，已批准协作者下次刷新自动更新；旧标签或撤销的目录立即失去访问。新增、删除、重命名、保存、上传、下载与续传各自重新检查权限及目录有效性，暂停与恢复沿用原有审批流程，恢复时以当前目录列表为准。
- **兼容边界** 旧版或未提供目录列表的主机只呈现一个隐含标签，旧版协作者也能继续访问新版主机的首个目录；新版主机的房间状态才含目录元数据，恢复旧主机状态时会清掉先前缓存的多余标签，旧存档和邀请继续可用。兼容范围是 DSH `>=0.2.2-rc.5 <0.4.0` 及 `>=0.4.0-alpha.1 <0.5.0`；后续真实 rc.4、rc.5、0.4.0-alpha.1 机器仍需各自验收，遇到与隔离包不同的实际行为另开方案。
- **设置与既有能力** 设置页、邀请策略、自动共享新建对话、在线状态、退出后自动重连、恢复后权限重置为只读、设置自动保存及原生单层输入框规则均沿用 0.26.9；这些历史规则详见 `交接历史.md` 与 `发行版本.md`，不因多文件夹改动。
- **本轮验证** 标准 Node 全量自动化测试 332 项：329 通过、0 失败、3 项因本机没有活动虚拟 IPv4 网卡跳过。候补投影、协作协议、原生客户端桥接和文档定向回归 75 项全部通过；覆盖候补投影只同步用户条目且不泄露内部字段、三类操作的权限/状态/参数检查、临时回显到真实候补的无重复衔接、失败撤回、成功只确认一次与旧主机静默回退。最终构建 `build/0.29.0/dsh-shared-workspaces-0.29.0.tgz`，大小 1,316,619 字节，SHA-256 为 `c9c5abd45b947850b2f6d245112c1242dc340fa07c7f5f44cb065deac4077707`，与随附校验文件一致。
- **本机安装** 安装前在工作区临时备份并比对 profile 清单与锁文件，核对后已清理；用 DSH 原生插件管理器移除旧包并安装本地 0.29.0 包，返回 `application: applied`、`enabled: true`、`changed: true`、`warnings: []`，pnpm 退出码为 0。对比备份确认依赖只改 `dsh-shared-workspaces` 的本地包路径，锁文件只有该插件的路径、版本与完整性记录随包更新。安装清单、客户端常量、内置说明及验收清单均为 0.29.0；归档内 70 个普通文件与安装目录逐个比对 SHA-256 无差异。真实 DSH 仍为 0.3.0-rc.5，未升级、未自动重启、未提交或推送 Git。
- **待人工验收** 完整退出重开 DSH 后，按 `不上传的文件夹/验收清单.md` 6.4 节核对真实候补回显、修改、删除、立即转向、失败提示、浅深色与窄窗口；需要 rc.5 双端同版本及 rc.4、旧版对端回归。0.28.0 的多文件夹界面验收和 0.4.0-alpha.1 真机双机验收仍单列，不把自动测试当作实机通过。
- **核心补丁与兼容实现** 核心补丁 6 包 / 11 文件仍只针对官方 DSH Desktop `0.2.2-rc.5`，与备份中的官方产物逐字节一致；DSH 0.3 不需也不修改 `app.asar`。当前插件通过原生工作区信息与文件访问接口取得目录，保留旧版数据形状，避免依赖私有布局；多文件夹只在新版工作区报告多个资源时启用。
- **能力清单** 原生设置页与插件配置同步、每页面在线状态、自动共享新开对话、共享对话原生界面、邀请有效期／单设备／待批上限／主动停用与待审批、模型菜单、消息审批状态/撤回/幂等、文件分页与目录操作、文本读写、二进制分块上传下载、IPv6 直连、远程 Web 管理、管理抽屉、设置卡片与自动重连；0.28.0 增加工作区全部文件夹的共享与自动跟随；0.29.0 恢复共享对话原生候补回显并接通修改、删除、立即转向。

## 8. 待决（等用户拍板，不要自行选定）

- **尚待决定**：是否进一步按成员展开和管理权限；0.26.1 已按房主／协作者角色区分房间页签；0.26.2 已交付共享工作区邀请设置，0.26.3 修正抽屉的标题栏避让，0.26.4 已交付共享开启时自动共享新建对话，0.26.5 已交付按页面统计在线状态，0.26.6 已交付 DSH 设置独立「共享工作区」页面并与原插件配置入口同步，0.26.7 已交付退出 DSH 后自动重连，0.26.8 已交付卡片式设置页、问号说明、自动保存与恢复默认自动保存，0.26.9 修正两个数字输入框的重复边框，0.28.0 已预适配多文件夹，0.29.0 已恢复共享对话的原生候补回显并接通修改、删除与立即转向。
- **基准版本**：补丁/安装流程要回到哪一版的做法（现按 0.9.1 手动按钮流程实现）。
- **按钮呈现方式**：补丁已装时按钮文字是否改成「已安装」。
- **路径展示方式**：面板里的路径显示完整绝对路径，还是省略用户名。
- **降级模式范围**：没有补丁的机器，是否提供"只读看对话"的自绘列表。

## 9. 已知未修（有意保留，附原因）

- 主动打开的房间界面仍每三秒请求一次房间状态，相同快照跳过通知，本版没有调整主动界面的轮询周期；在线状态已改由各页面每五秒独立上报，不再由该轮询续期。
- `transport.mjs` 的 overlay 来源校验接受任意私网地址：收紧到「与所选网卡同网段」需要掩码信息，当前靠邀请校验、房主审批 + proof 兜底；改成同网段会误伤部分虚拟组网拓扑。
- Windows 上 `O_NOFOLLOW`/`O_NONBLOCK` 为 `undefined`，`?? 0` 让这层防御归零；实际靠打开后 `sameFileState` 兜底，属纵深防御缺口而非逃逸。
- exFAT/SMB 上 `nlink`/`ino` 取值未验证，硬链接检测与目录链校验在非 NTFS 卷上可能整体失效，需要相应夹具。

## 10. 沟通与协作偏好

- 对用户说话用普通话，不用术语：说「文件页会多一行提示」，不说「返回 skipped 计数并渲染提示行」。技术细节留在代码注释、`发行版本.md` 和这份交接里。
- 用户不参与技术决策，遇到取舍自己判断并说明结果；但**方案类问题（如界面改造）要先给选项再动手**。
- 报告里**分开写「已验证」和「没验证」**；没有真机验证的部分不许说"已通过"。

## 11. 环境与工作区

- 便携 node：`.tmp/node-real/node-v24.9.0-win-x64/node.exe`；pnpm：`.tmp/pnpm-bootstrap/package/bin/pnpm.mjs`（须用上面的 node 跑）。
- 核心源码在独立工作树 `不上传的文件夹/dsh-core-remote-session`（分支 `feat/remote-readonly-session`，基线 `dsh-v0.2.2-rc.5` / `9c2670d3`）。不要把它并进插件仓库。
- 本机 DSH 安装目录：`G:\DeepSeek Harness\DSH`，运行目录 `resources\app\dsh`。
- 隔离验证：`DSH_HOME=.tmp/dsh-native-home ... dsh --profile web --host 127.0.0.1 --port 63xx --no-open`；注意启动时打印的 token 近期被 401 拒过，浏览器侧渲染因此常常只能靠用户实机确认。
- 日志：`$DSH_HOME/shared-workspaces-debug.log`（桌面版通常 `C:\Users\<你>\.dsh\`），面板「查看最近日志」可直接看。

## 12. 接手 AI 的工作顺序

1. 先读 §0.1、§1.1 目录地图、§1.2 现行代码逻辑标准；再读第 0–6 节，需要用户视角时读 `readme.md`。不遵循目录归属和现行架构的改动不要提交。
2. 跑一次测试确认基线（数字对得上「当前状态」）。
3. 只改用户要求范围内的东西；**没要求的功能不要顺手做**。
4. 每处改动配测试，并在 `发行版本.md` 按六要素写清。
5. 升版本 → 构建 → 装本机 → 告诉用户装什么、要不要重装补丁、要不要重启。
6. 报告里分开写「已验证」和「没验证」。

历次改动见 [`交接历史.md`](交接历史.md)。

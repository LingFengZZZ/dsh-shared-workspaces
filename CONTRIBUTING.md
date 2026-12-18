# 贡献与交接规则（CONTRIBUTING）

> 读者：后来的贡献者，以及接手这个仓库的 AI。
> 读完这一份就能接手。细节分布在 `readme.md`（给用户）、`不上传的文件夹/验收清单.md`（给测试者）、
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

- **每处行为改动都要有测试**。修 bug 加"复现该 bug"的用例；删功能同步删它的测试，并在版本说明里写明。
- 测试数量只增不减。当前基线写在「当前状态」里，数字对不上先确认是不是自己删掉了别人的用例。
- **三项网络测试需要虚拟网卡在线**（`authenticated room operations over a real Windows overlay address`、`real TLS rejects an incorrect pin`、`virtual network compresses large text`）。没开 Tailscale 等组网软件时会显示 `skipped`，不算失败；全套基线是 **230 项 / 0 失败**（其中 3 项按需跳过，另有 1 项公网 IPv6 测试在无地址时跳过）。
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

管理详情现由独立组件管理状态；房间 state 仍每三秒轮询，本版没有更改轮询周期。

## 当前状态 · 0.21.0（2026-12-18）

- 插件 0.21.0：完成第二阶段。`streamConversation` 将正文增量按 200ms / 1KB 合帧；传输层支持 `frameBatch:true` 的 40ms / 8 条 `batch` 信封，控制帧先冲刷批次；客户端解包 `batch`。回放预算扩大到 12 个 DSH 消息页 / 500 条 / 512KB，超限发 `resync`。0.20.0 的 `wire-cut` 统一裁剪、水位探针、长期回执，以及 0.18/0.19 的 SSE 流、快照缓存、queue/steer、主机命令与内联图片保持。
- 验证：全量测试 230 项（227 通过、3 项无虚拟网卡按需跳过、0 失败），docs 测试 6 项通过；新增 `frameBatch` 真实 TLS 批量、草稿合帧和客户端解包测试。0.21.0 已构建并安装到桌面 profile（备份在 `不上传的文件夹/备份/desktop-before-0210-20261218-150152`）。未自动重启 DSH，实机验收待重启后完成。
- 核心补丁 6 包 / 11 文件，与官方 DSH `0.2.2-rc.5` 产物逐字节一致；旧文件备份在 `patched-core-backup/` 下带时间戳的目录。
- 能力：共享对话原生界面、逐字流式、模型菜单、消息审批状态/撤回/幂等、文件分页与目录操作、文本读写、二进制分块上传下载、IPv6 直连（短邀请码）、web 版远程管理。
- **双机实机验收尚未完成**，以 `不上传的文件夹/验收清单.md` 为准（连不上、看不到对话、权限不生效，都还不算已验证）。
- 核心补丁只支持官方 DSH Desktop `0.2.2-rc.5`；DSH 0.3.0-rc.2 使用插件内置客户端适配层，不需要也不修改 `app.asar`。

## 8. 待决（等用户拍板，不要自行选定）

- 后续按成员展开权限，主机和协作者分别检查房间详情。
- **基准版本**：补丁/安装流程要回到哪一版的做法（现按 0.9.1 手动按钮流程实现）。
- **按钮呈现方式**：补丁已装时按钮文字是否改成「已安装」。
- **路径展示方式**：面板里的路径显示完整绝对路径，还是省略用户名。
- **降级模式范围**：没有补丁的机器，是否提供"只读看对话"的自绘列表。
- **房间名单刷新**：现在 15 秒轮询，是否改成跟随页面刷新（会多耗请求）。
- **邀请码倒计时**：是否显示"还剩几分钟"。

## 9. 已知未修（有意保留，附原因）

- 房间状态仍每 3 秒请求；相同快照跳过通知，本版没有调整轮询机制。
- `transport.mjs` 的 overlay 来源校验接受任意私网地址：收紧到「与所选网卡同网段」需要掩码信息，当前靠一次性邀请 + proof 兜底；改成同网段会误伤部分虚拟组网拓扑。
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

1. 读本文件第 0–6 节；需要用户视角时再读 `readme.md`。
2. 跑一次测试确认基线（数字对得上「当前状态」）。
3. 只改用户要求范围内的东西；**没要求的功能不要顺手做**。
4. 每处改动配测试，并在 `发行版本.md` 按六要素写清。
5. 升版本 → 构建 → 装本机 → 告诉用户装什么、要不要重装补丁、要不要重启。
6. 报告里分开写「已验证」和「没验证」。

历次改动见 [`交接历史.md`](交接历史.md)。

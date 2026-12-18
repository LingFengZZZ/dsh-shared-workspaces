# 核心补丁 · DSH 0.2.2-rc.5

> 仅适用于 DSH 0.2.2-rc.5。DSH 0.3.0-rc.2 的运行时打包在 `app.asar` 内，插件改为在客户端运行时安装共享会话适配层，不需要也不能安装这份核心补丁；面板会显示「已就绪」。

共享对话之所以能是**原生界面**而不是插件自绘的窗口，靠的不是插件本身，而是 DSH 客户端里一层原本不存在的接口：**外部会话**。这个补丁就是把这层接口补进 DSH。

补丁随插件包分发（`bundle/core-patch/`，6 个包 / 11 个文件，附 `manifest.json` 与逐文件 SHA-256），不需要另下文件。面板「管理 → 核心补丁」可一键安装，`build/core-patch-<版本>.zip` 只用于「还没装插件、想先打补丁」的场合，两者是同一份 payload。

## 为什么必须打

原版 `0.2.2-rc.5` 的 `sessions` 只认识本机会话：会话必须属于 Host 的成员列表，事件页只能由 Host 自己产生。插件想让协作者看到主机的**真实会话**，只有两条路——自己画一个聊天窗口（老版本的做法，排版、代码块、思考块、滚动都得重写一遍），或者让 DSH 承认「有一个会话的内容由插件提供」。补丁做的是后者：给 Session 加一类**由 Client 持有、授权由插件管理**的事件源，它的事件页和实时更新进入与本地会话**同一套 Conversation assembler**。于是原生排版免费拿到，插件只负责喂数据。

不打补丁时插件不会崩，会在打开共享对话前探测到接口缺失，明确提示「需要核心补丁」，见 `0.8.14`。

## 补了什么

### 1. 外部会话登记 — `dsh-api-session-controller`

- `sessions.registerExternalSession(source)`：登记一个外部事件源。**登记本身不读历史、不把会话塞进 Host 列表成员**；只有视图 `retain` 该 Session id 后才真的去读。返回可 `dispose` 的句柄。
- `ExternalSessionSource`：`open(signal)` 取第一页、`loadOlder({beforeSeq, cursor, throughSeq, maxMessages, minTurns}, signal)` 向上翻页、`watch(signal)` 给实时更新、`prompt` 承接发言。
- `ExternalSessionUpdate` 三种更新：

  | 种类 | 用途 |
  |---|---|
  | `{kind:'append', entries, running?}` | 追加已落库的事件页 |
  | `{kind:'replace', page}` | 整页替换（游标断了才用） |
  | `{kind:'stream', frame}` | 非耐久的助手流式帧，`0.8.26` 起才有，逐字显示靠它 |

- `readOnly: true` 的原生效果：**不渲染** composer、输入区、接管、fork、消息操作按钮，只读会话的手势不派发，Markdown 里的本地路径与本地图片不解析。
- 外部会话**拒绝**本地 rename、queue、stop、command、attachment、fork 与投影操作——协作者改不了主机的会话状态。
- 注销会中止在途读取、清空窗口、回收 Session generation；撤权时必须先注销，再接受后续事件页。
- `uiWorkspace.closeSession(id)` 只清理**仍匹配**的外部主视图引用，外部会话 id 不写进本机持久 selection，所以关掉共享对话不会污染主机自己的"上次打开"。

### 2. 原生只读渲染 — `dsh-client-ui-chat`、`dsh-client-ui-conversation`

- 只读会话下，composer、输入 dock、turn tail、header actions、标签页切换一律不渲染；`dispatchInteraction` 直接返回 `null`。
- 只读会话不给 Markdown 挂本地文件触发器与图片解析，避免协作者点到主机的本地路径。

### 3. 导航 — `dsh-client-ui-workspace`、`dsh-client-ui-session`

- `openNavigation` 对非对话视图（面板、文件夹）也能正确跳转，不再被当成"打不开这个对话"（`0.7.7`–`0.8.12` 的老 bug 就在这层）。
- 外部会话不出现在本机工作区选择里，侧栏共享图标走 `sidebar.session.row.leading`。

### 4. 模型菜单 — `dsh-client-ui-model-selection`

- 外部会话契约新增 `models()` 与 `selectModel()`：主人（主机）回答"有哪些模型、现在用哪个、切成这个"。
- 模型选择器（输入框旁的座位与 `/model` 弹层）遇到 `external` 会话时改问 `sessions.externalModelWire()`，不再查本机目录——共享对话的模型在主机上，本机目录只会列出协作者自己那台没有的模型。
- 切换只改这一个会话的下一轮选择，**不会**顺带把主机的默认模型改掉。

## 包里的源码（可核对）

补丁不只是几个编译好的 `.js`。`bundle/core-patch/` 里还带着它自己的源码，安装器不会读这些文件，它们只用来核对与追溯：

| 文件 | 内容 |
|---|---|
| `source.diff` | 相对 `9c2670d3`（`dsh-v0.2.2-rc.5`）的完整 diff，改了什么一行不少 |
| `source/` | 被改动源码文件的当前内容，保留原始相对路径 |
| `source.json` | 改动清单（状态 + 路径）与 diff 字节数 |
| `manifest.json` | 真正会被装进 DSH 的 11 个产物文件及各自 SHA-256 |

想看某一处改动：`git apply --stat source.diff` 或直接打开 `source/` 里对应文件。想按新的 DSH 版本重做一份：在对应版本的 DSH 源码工作树里应用 `source.diff`，跑一次构建，再把 `PACKAGES` 清单与哈希重算。

## 目标版本

| 项 | 值 |
|---|---|
| DSH | `0.2.2-rc.5` |
| 插件 `engines.dsh` | `>=0.2.2-rc.5 <0.3.0` |
| 六个包版本 | 必须都是 `0.2.2-rc.5` |
| 核心基线提交 | `9c2670d3`（`dsh-v0.2.2-rc.5`） |
| payload 生成时间 | `2026-12-08T22:58:53Z` |

安装前宿主会先核对 DSH 版本与这六个包的版本，**任一项不符就整体拒绝，一个字节都不写**。

支持范围写在补丁清单里（`manifest.json` 的 `dshVersion`），代码里没有第二个版本常量：这台 DSH 的 harness 版本与清单一致才装，不一致就整体拒绝并在面板写明「补丁针对 X，这台是 Y」。

**换 DSH 版本时**：不是去改代码里的常量，而是把核心源码树切到新基线、重新生成补丁（`node development/tools/core-patch/regenerate.mjs --write`），再发布一版插件。补丁清单、`核心补丁.md` 的哈希表、面板文案都会跟着变。

## 文件清单

| 包 | 文件 | 字节 | SHA-256 |
|---|---|---|---|
| `dsh-api-session-controller` | `lib/client.js` | 103055 | `11c6cba6b4fb91beca1815e62275f410e898f10c6e10486cd5a43b5513d2ba39` |
| `dsh-api-session-controller` | `lib/typert.host.js` | 380903 | `346a84ef6e276b4d6f903caa668925d7fdbfe513d8d7e4e8e4c422be17148c4b` |
| `dsh-api-session-controller` | `lib/typert.remote-client.js` | 216235 | `9de5c3d690c25d9c8236d095872210baed443da855fe9cfaa52d3de890509eec` |
| `dsh-api-session-controller` | `lib/types/client/sessions/session.js` | 54338 | `9ec935719684521def0e71d7f36559cd00f6e45937c73a6f5fd7cba045ec232e` |
| `dsh-api-session-controller` | `lib/types/client/sessions/service.js` | 26554 | `a531b02c0d8727f5fbc50f94b54254bac90ea8a7ddb7842edc7f7f72915ffa9a` |
| `dsh-api-session-controller` | `lib/types/client/sessions/manager.js` | 39586 | `1e821ac59e986f6ed39d3c4f8e8a932e86cd4d51f554f89fd06769586a1305e5` |
| `dsh-client-ui-chat` | `lib/client.js` | 509793 | `eff462964541dc73e64fc35ce24e3f46c86515a423c4a86616a2966b099c3dff` |
| `dsh-client-ui-conversation` | `lib/client.js` | 704556 | `6d37277a756fa7dbe3a25700013e852eef1bc0f826183c723c14783166f40002` |
| `dsh-client-ui-workspace` | `lib/client.js` | 205405 | `6e1bf42db4da28fe3699b98170e9e6b57e0e6e130e0db2ebd1957d0fa5e9fa96` |
| `dsh-client-ui-session` | `lib/client.js` | 24738 | `233edca6157f2282b18c1b3f9fd6927baa4ba910e392d2938b6009ab32601bd7` |
| `dsh-client-ui-model-selection` | `lib/client.js` | 63633 | `c1e2291cd7b6a0c690766e51934e3cf403dd349b2f34fb9f8b833b4507041282` |

这张表与 `bundle/core-patch/manifest.json` 由测试逐行对账，改补丁忘了改文档会直接失败。

产物由 `development/tools/core-patch/regenerate.mjs` 从核心源码树（基线 `9c2670d3` + `source.diff`）构建后生成，不再从装好的 DSH 里复制；重跑构建得到的是同一批文件。

## 安装

打开「共享工作区 → 管理 → 核心补丁」，用里面的按钮：

- 状态是「本机已安装（11/11）」时按钮是灰的——已经装好，没有可做的事；
- 状态是「尚未安装（x/11）」时按钮可点，点完提示重启 DSH；
- 状态是「这台机器装不了」时按钮同样不可点，面板写明原因并列出找过的目录；版本不符时会把**检测到的版本与补丁针对的版本一起写出**，方便判断是升级了 DSH 还是装错了包；
- 如果那台 DSH 自己就带 `registerExternalSession`（新版可能内置），面板会直接说「已自带所需接口，不需要装补丁」，不会让你白装。

每次进入「管理」页以及刚装完都会重新读一次磁盘，所以状态不会停留在旧值。

装完要**完全退出 DSH 再启动**（任务管理器确认没有 `DSH.exe` / `DeepSeek Harness.exe`）：客户端包只在完整重启后重新合成，关窗口不算退出。

宿主侧流程：核对版本 → 备份被替换的文件到 `<DSH 目录>\core-patch-backup-<时间戳>\` → 覆盖 → 逐个文件比 SHA-256 → 任一步失败自动回滚。已经装好的机器再点不会重复写，也不会多出备份目录。

装在非常规位置时，可以在「管理 → 核心补丁」里直接填写 DSH 目录（形如 `E:\deepseek\DSH Desktop\resources\app` 或 `…\resources\app\dsh`），也可以设环境变量后重启 DSH：`DSH_INSTALL_ROOT`、`DSH_ROOT`、`DSH_APP_ROOT`、`DSH_DESKTOP_ROOT`（四者等价，可指向 DSH 目录或其上层）。手填的目录会先核对里面有没有 `package.json` 与 `@deepseek-ai/dsh-api-session-controller`，不是 DSH 目录就拒绝，绝不往里写。

安装目录的查找顺序：`DSH_INSTALL_ROOT` → 运行中的 `resources/app/dsh` 与 `resources/app` → 可执行文件往上三层里的同名位置；命中条件是该目录下同时有 `package.json` 与 `node_modules/@deepseek-ai/dsh-api-session-controller`。

## 校验

面板「管理 → 环境自检」里的「核心补丁」一行是**逐文件比对 SHA-256 得出的 `已装/总数`**，不是"看有没有备份目录"：

- `11/11` —— 装全了；
- `x/11`（x 是部分数字）—— 只装了一半，面板会提示重装；
- `版本不匹配` —— DSH 或包版本与 payload 不符，面板直接说明原因，不写任何文件。

手动核对（`<DSH 目录>` 即 `resources/app/dsh`）：

```bash
sha256sum "<DSH 目录>/node_modules/@deepseek-ai/dsh-api-session-controller/lib/client.js"
# 期望 11c6cba6b4fb91beca1815e62275f410e898f10c6e10486cd5a43b5513d2ba39
```

本机 2026-12-09 实测：安装目录该文件 103055 字节、哈希与上表一致（0.9.0 版补丁，含模型菜单与流式契约）。

## 回退

把 `<DSH 目录>\core-patch-backup-<时间戳>\` 里的文件按相同相对路径复制回去，重启 DSH。备份按 `<包名>/<文件路径>` 存放，正好就是上表那 11 个文件，直接覆盖即可。

只想临时验证也可以把 payload 目录里的同名文件复制回去——它和已经装上的内容逐字节相同。

## DSH 升级之后

补丁是**逐字节绑定** `0.2.2-rc.5` 这六个包的。DSH 一升级，包版本变了，安装会因版本核对失败而整体拒绝（这是设计好的保护，不会把旧补丁盖到新客户端上）。

升级后的正常路径：等插件出新版、带对应版本的新 payload，再装一次。不要手工把旧文件复制过去——客户端契约可能已经变了，症状会是难以定位的会话异常。

## 边界

- 补丁只动 `lib/` 下的构建产物，不改 DSH 源码、不加新依赖、不联网。
- 它补的是**接口**，不改变 DSH 原有的本机会话行为：本机会话的权限、工具、渲染路径一行未动。
- 外部会话不支持 rename、queue、stop、command、attachment、fork、投影；这些是被明确拒绝，不是"没实现所以报错"。
- 补丁由本项目自行维护，不属 DSH 官方发布；DSH 后续版本若自带等价接口，插件会优先用原生能力，届时可不再打补丁。

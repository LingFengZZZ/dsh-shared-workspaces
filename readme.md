# DSH 共享工作区

Windows 双端插件。主电脑保存项目文件和对话。支持 Tailscale、Astral 和 MCTier 虚拟组网。当前对照 DSH Desktop `0.2.2-rc.5` 开发。

## 安装与联机

1. 两台电脑加入同一个 Tailscale 网络、Astral 网络或 MCTier 大厅。建议两端用同一个组网工具。
2. 两端在 DSH 的「插件」中添加 `build/0.2.4/bundle` 本地目录，再从左侧栏打开「共享工作区」。
3. 主电脑在「管理」选择「内网穿透」使用 Tailscale，或选择「虚拟组网」使用 Astral / MCTier。虚拟组网需选择本机虚拟 IPv4，再启动监听。选择工作区并复制一次性邀请，默认端口为 TCP `47821`，邀请有效期为 10 分钟。
4. 协作者在「加入」粘贴邀请并填写显示名。如果是 Astral / MCTier 邀请，再选择自己的虚拟 IPv4。主电脑一侧核对虚拟地址并批准，按需开启该设备的文件写入权限。
5. 协作者可浏览目录，读取和保存不超过 1 MiB 的 UTF-8 文件，以及新建对话。修改冲突时保留编辑内容，先重新读取和比对。问题由主电脑一侧确认后才发送给 AI，共享对话禁用工具调用。

## 范围

- 共享前请选专用的本地 NTFS 项目目录，移出含凭据的文件，避免云盘占位文件、特殊重解析点和不受信任的本机写入进程。只给可信设备写入权限，运行对方改动的脚本或代码前先审阅。
- 只显示本次共享中新建的共享对话及其中的用户与 AI 文本。主电脑上的原生 DSH 会话会保留。邀请、设备授权及共享记录保存在进程内，重启或停止共享后需要重新建立。
- 主电脑休眠、DSH 退出或组网工具断开时，共享不可用。Astral 和 MCTier 使用虚拟 IPv4。

## 构建

在 DSH 内置 Bash 中运行。已有同版本目录时脚本会退出，保留历史构建。

```bash
ELECTRON_RUN_AS_NODE=1 "$DSH_NODE_EXECUTABLE" --test development/tests/*.test.mjs
ELECTRON_RUN_AS_NODE=1 "$DSH_NODE_EXECUTABLE" development/tools/build/build.mjs
```

预发行版本采用 `0.大版本.小版本`。大功能、大改动或严重缺陷修复升大版本，小改动或小修复升小版本。

## 许可证

本项目以 [PolyForm Noncommercial License 1.0.0](LICENSE) 授权。个人使用、学习、研究、教学、慈善用途与评估可免费使用、修改和分享；商业用途需另行授权，可通过 GitHub Issue 联系维护者。这不是 OSI 认可的开源许可。

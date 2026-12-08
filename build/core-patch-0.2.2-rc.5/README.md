# DSH 核心补丁 · 0.2.2-rc.5

「共享工作区」打开共享对话，靠的是 DSH 客户端里的 `sessions.registerExternalSession`。原版 DSH `0.2.2-rc.5` 没有这个接口——插件调用它会直接抛错，界面显示「打不开这个对话 [register]」，而新建对话、看文件仍然正常。

这个补丁把本机 DSH 客户端换成带该接口的版本，两台电脑都要装，装完必须重启 DSH。

## 安装步骤

1. **完全退出 DSH**：关掉窗口后打开任务管理器，确认没有 `DSH.exe` 残留进程。
2. 解压本目录，在解压出的文件夹里打开 PowerShell：

   ```powershell
   powershell -ExecutionPolicy Bypass -File .\install-core-patch.ps1
   ```

   如果自动找不到安装目录，手动指定：

   ```powershell
   powershell -ExecutionPolicy Bypass -File .\install-core-patch.ps1 -DshRoot "D:\DSH"
   ```

   只想先检查不改文件，加 `-DryRun`。
3. 重新启动 DSH，打开「共享工作区 → 加入」，点房间里的「对话」。

## 脚本会做什么

- 核对本机 DSH 版本必须是 `0.2.2-rc.5`，五个包版本一致，否则直接拒绝，不动任何文件。
- 把要替换的 10 个文件备份到 `<DSH 目录>\core-patch-backup-<时间戳>\`，保持相对路径。
- 覆盖后逐个校验 SHA-256，不一致立即报错退出。

## 回退

把 `core-patch-backup-<时间戳>` 里的文件按同样的相对路径复制回 `resources\app\dsh\node_modules\@deepseek-ai\`，重启 DSH。

## 说明

- 兼容性绑定版本：换 DSH 版本后补丁文件不再适用，需要重新出对应版本的补丁。
- 补丁只改客户端渲染与前端会话控制，不碰 DSH 的宿主服务、账号与模型配置。
- `manifest.json` 记录了每个文件的来源包、大小与 SHA-256，安装器逐项核对。

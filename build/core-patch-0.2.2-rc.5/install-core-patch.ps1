# DSH 核心补丁安装器
#
# 作用：把本机 DSH 0.2.2-rc.5 的客户端替换成带 registerExternalSession 的版本，
# 否则「共享工作区」无法打开共享对话（会报「打不开这个对话 [register]」）。
#
# 用法：
#   powershell -ExecutionPolicy Bypass -File .\install-core-patch.ps1
#   powershell -ExecutionPolicy Bypass -File .\install-core-patch.ps1 -DshRoot "D:\DSH"
#   加 -DryRun 只检查不写入。
#
# 安装前必须完全退出 DSH（任务管理器里不能有 DSH.exe 残留）。原始文件会自动备份，
# 需要回退时把备份目录里的文件覆盖回去即可。

param(
  [string]$DshRoot = '',
  [switch]$DryRun,
  [switch]$AllowRunning
)

$ErrorActionPreference = 'Stop'
$here = Split-Path -Parent $MyInvocation.MyCommand.Path
$manifest = Get-Content (Join-Path $here 'manifest.json') -Raw -Encoding UTF8 | ConvertFrom-Json

function Write-Step($text) { Write-Host "  $text" }
function Fail($text) { Write-Host ""; Write-Host "失败：$text" -ForegroundColor Red; exit 1 }

Write-Host ""
Write-Host "DSH 核心补丁  $($manifest.dshVersion)" -ForegroundColor Cyan
Write-Host "目标：让这台电脑能打开共享对话（原生会话接口）"
Write-Host ""

# 1. 定位 DSH 安装目录
if (-not $DshRoot) {
  $candidates = @()
  if ($env:DSH_INSTALL_ROOT) { $candidates += $env:DSH_INSTALL_ROOT }
  if ($env:LOCALAPPDATA) { $candidates += (Join-Path $env:LOCALAPPDATA 'Programs\DSH') }
  $candidates += 'C:\Program Files\DSH'
  $candidates += 'C:\Program Files (x86)\DSH'
  foreach ($drive in @('C', 'D', 'E', 'F', 'G')) { $candidates += "${drive}:\DeepSeek Harness\DSH" }
  foreach ($candidate in $candidates) {
    if ($candidate -and (Test-Path (Join-Path $candidate 'resources\app\dsh\node_modules\@deepseek-ai'))) { $DshRoot = $candidate; break }
  }
}
if (-not $DshRoot -or -not (Test-Path (Join-Path $DshRoot 'resources\app\dsh\node_modules\@deepseek-ai'))) {
  Fail "没找到 DSH 安装目录。请用 -DshRoot 指定，例如：-DshRoot `"D:\DSH`"（该目录下应有 resources\app\dsh\node_modules）"
}
Write-Step "DSH 目录：$DshRoot"

$modules = Join-Path $DshRoot 'resources\app\dsh\node_modules\@deepseek-ai'

# 2. DSH 必须完全退出
$running = Get-Process -ErrorAction SilentlyContinue | Where-Object { $_.ProcessName -eq 'DSH' }
if ($running -and -not $AllowRunning) {
  Fail "DSH 还在运行。请完全退出 DSH（任务管理器确认没有 DSH.exe），再运行本脚本。"
}
if ($running) { Write-Step "DSH 正在运行（-AllowRunning：已跳过进程检查）" } else { Write-Step "DSH 未在运行" }

# 3. 版本核对
$localVersion = (Get-Content (Join-Path $DshRoot 'resources\app\dsh\package.json') -Raw -Encoding UTF8 | ConvertFrom-Json).version
Write-Step "本机 DSH 版本：$localVersion"
if ($localVersion -ne $manifest.dshVersion) {
  Fail "版本不匹配：补丁是给 $($manifest.dshVersion) 做的，这台机器是 $localVersion。请换用同版本的补丁，或先把 DSH 升级/降级到 $($manifest.dshVersion)。"
}
foreach ($package in $manifest.packages.PSObject.Properties) {
  $packageJson = Join-Path $modules "$($package.Name)\package.json"
  if (-not (Test-Path $packageJson)) { Fail "缺少安装包：$($package.Name)" }
  $version = (Get-Content $packageJson -Raw -Encoding UTF8 | ConvertFrom-Json).version
  if ($version -ne $package.Value) {
    Fail "$($package.Name) 版本不匹配：期望 $($package.Value)，实际 $version"
  }
}
Write-Step "5 个包版本一致"

# 4. 备份目录
$stamp = Get-Date -Format 'yyyyMMdd-HHmmss'
$backup = Join-Path $DshRoot "core-patch-backup-$stamp"
if (-not $DryRun) { New-Item -ItemType Directory -Path $backup -Force | Out-Null }
Write-Host ""
Write-Step "备份目录：$backup"

# 5. 逐文件备份 + 覆盖 + 校验
$copied = 0
foreach ($file in $manifest.files) {
  $target = Join-Path $modules (Join-Path $file.package $file.path)
  $source = Join-Path $here (Join-Path 'files' (Join-Path $file.package $file.path))
  if (-not (Test-Path $source)) { Fail "补丁文件缺失：$($file.package)/$($file.path)" }
  if (-not (Test-Path $target)) { Fail "目标文件不存在：$target" }

  if ($DryRun) { Write-Step "将覆盖 $($file.package)/$($file.path)"; continue }

  $backupFile = Join-Path $backup (Join-Path $file.package $file.path)
  New-Item -ItemType Directory -Path (Split-Path -Parent $backupFile) -Force | Out-Null
  Copy-Item -Path $target -Destination $backupFile -Force

  Copy-Item -Path $source -Destination $target -Force

  $actual = (Get-FileHash -Algorithm SHA256 -Path $target).Hash.ToLower()
  if ($actual -ne $file.sha256.ToLower()) { Fail "校验失败：$target（期望 $($file.sha256)，实际 $actual）" }
  $copied++
}
Write-Step "已覆盖 $copied 个文件"

Write-Host ""
if ($DryRun) {
  Write-Host "DryRun 完成，没有写入任何文件。" -ForegroundColor Yellow
} else {
  Write-Host "完成。请重新启动 DSH，然后打开「共享工作区 → 加入 → 对话」。" -ForegroundColor Green
  Write-Host "回退：把 $backup 里的文件按同样的相对路径复制回去，再重启 DSH。" -ForegroundColor DarkGray
}
Write-Host ""

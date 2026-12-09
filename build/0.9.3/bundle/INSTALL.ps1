# 一键安装 / 更新 dsh-shared-workspaces。
# 做的事和「插件管理器 → 添加本地目录 → 启用」完全一样：把插件放进一个固定位置，
# 在 desktop profile 里登记依赖、同步 pnpm-lock、建立 node_modules 链接。
# 三个文件都会被备份成 *.bak-<时间戳>，出问题直接换回去。
$ErrorActionPreference = 'Stop'
try { [Console]::OutputEncoding = [Text.Encoding]::UTF8 } catch { }

function Fail([string]$message) {
  Write-Host ''
  Write-Host "失败：$message" -ForegroundColor Red
  Write-Host ''
  exit 1
}

function Info([string]$message) { Write-Host "  $message" }
function Step([string]$message) { Write-Host ''; Write-Host "· $message" -ForegroundColor Cyan }

$here = Split-Path -Parent $MyInvocation.MyCommand.Path

# ── 1. 找到插件包 ───────────────────────────────────────────────
# 三种摆放都支持：脚本本身在 bundle 里 / 脚本旁边有 bundle 文件夹 / 仓库根目录（取最新构建）。
$bundle = $null
if (Test-Path (Join-Path $here 'package.json')) {
  $manifestHere = Get-Content (Join-Path $here 'package.json') -Raw | ConvertFrom-Json
  if ($manifestHere.name -eq 'dsh-shared-workspaces') { $bundle = $here }
}
if (-not $bundle -and (Test-Path (Join-Path $here 'bundle\package.json'))) {
  $bundle = Join-Path $here 'bundle'
}
if (-not $bundle) {
  $build = Join-Path $here 'build'
  if (Test-Path $build) {
    $best = Get-ChildItem $build -Directory |
      Where-Object { $_.Name -match '^\d+\.\d+\.\d+$' -and (Test-Path (Join-Path $_.FullName 'bundle\package.json')) } |
      Sort-Object { [version]$_.Name } -Descending | Select-Object -First 1
    if ($best) { $bundle = Join-Path $best.FullName 'bundle' }
  }
}
if (-not $bundle) { Fail '找不到插件包。请把本脚本放在解压出来的 bundle 文件夹里，或和 bundle 文件夹并排。' }

$manifest = Get-Content (Join-Path $bundle 'package.json') -Raw | ConvertFrom-Json
$name = [string]$manifest.name
$version = [string]$manifest.version
Step "插件 $name $version"
Info "来源：$bundle"

# ── 2. 复制到固定位置 ───────────────────────────────────────────
# 不直接指向下载目录或仓库：以后删了下载文件夹、挪了仓库，插件都不能坏。
$home0 = if ($env:DSH_HOME) { $env:DSH_HOME } else { Join-Path $env:USERPROFILE '.dsh' }
$store = Join-Path $home0 "plugins\$name\$version"
if (Test-Path $store) { Remove-Item $store -Recurse -Force }
New-Item -ItemType Directory -Path $store -Force | Out-Null
Copy-Item (Join-Path $bundle '*') $store -Recurse -Force
$linkTarget = $store -replace '\\', '/'
Info "已复制到 $store"

# ── 3. 找 profile ──────────────────────────────────────────────
$profilesRoot = Join-Path $home0 'profiles'
if (-not (Test-Path $profilesRoot)) { Fail '没找到 DSH 配置目录（.dsh\profiles）。先打开一次 DSH 再运行本脚本。' }
$profileDir = $null
$desktop = Join-Path $profilesRoot 'desktop'
if (Test-Path (Join-Path $desktop 'package.json')) {
  $profileDir = $desktop
} else {
  $first = Get-ChildItem $profilesRoot -Directory | Where-Object { Test-Path (Join-Path $_.FullName 'package.json') } | Select-Object -First 1
  if ($first) { $profileDir = $first.FullName }
}
if (-not $profileDir) { Fail "在 $profilesRoot 下没找到可用的 profile。" }
Info "目标 profile：$profileDir"

$pkgPath = Join-Path $profileDir 'package.json'
$lockPath = Join-Path $profileDir 'pnpm-lock.yaml'
$stamp = Get-Date -Format 'yyyyMMdd-HHmmss'
Copy-Item $pkgPath "$pkgPath.bak-$stamp" -Force
if (Test-Path $lockPath) { Copy-Item $lockPath "$lockPath.bak-$stamp" -Force }

# ── 4. package.json：依赖 + 启用清单 ───────────────────────────
$pkgText = Get-Content $pkgPath -Raw
$depEntry = '"' + $name + '": "link:' + $linkTarget + '"'
$escapedName = [regex]::Escape($name)

if ($pkgText -match ('"' + $escapedName + '"\s*:')) {
  $pkgText = [regex]::Replace($pkgText, '"' + $escapedName + '"\s*:\s*"[^"]*"', $depEntry, 1)
} else {
  $pkgText = [regex]::Replace($pkgText, '("dependencies"\s*:\s*\{)', "`$1`r`n    $depEntry,", 1)
}

if ($pkgText -notmatch ('"' + $escapedName + '"\s*[,\]]')) {
  # bundles 里没有就加到末尾，否则 DSH 知道有包也不会加载。
  $pkgText = [regex]::Replace($pkgText, '(?s)("bundles"\s*:\s*\[)(.*?)(\])', {
      param($m)
      $inner = $m.Groups[2].Value.TrimEnd()
      $inner = if ($inner.EndsWith(',')) { $inner } else { "$inner," }
      return $m.Groups[1].Value + $inner + "`r`n        `"$name`"`r`n      " + $m.Groups[3].Value
    }, 1)
}
# Windows PowerShell 的 -Encoding utf8 会带 BOM，Node 解析 package.json 会直接失败——必须写无 BOM 的 UTF-8。
$utf8NoBom = New-Object System.Text.UTF8Encoding($false)
[System.IO.File]::WriteAllText($pkgPath, $pkgText, $utf8NoBom)
try { Get-Content $pkgPath -Raw | ConvertFrom-Json | Out-Null } catch { Copy-Item "$pkgPath.bak-$stamp" $pkgPath -Force; Fail '改完的 package.json 不是合法 JSON，已还原。' }
Info 'package.json 已更新（依赖 + 启用清单）'

# ── 5. pnpm-lock.yaml：specifier 与 version ────────────────────
# 只改 node_modules 链接不改 lock 是不行的：下次插件管理器跑一次 pnpm 就会按 lock 改回去。
if (Test-Path $lockPath) {
  $lock = Get-Content $lockPath -Raw
  $block = "      ${name}:`r`n        specifier: link:$linkTarget`r`n        version: link:$linkTarget"
  $pattern = '(?ms)^[ ]*' + $escapedName + ':\r?\n[ ]*specifier: [^\r\n]*\r?\n[ ]*version: [^\r\n]*'
  if ($lock -match $pattern) {
    $lock = [regex]::Replace($lock, $pattern, $block, 1)
  } else {
    $lock = [regex]::Replace($lock, '(?m)^( {6}dependencies:\r?\n)', "`$1$block`r`n", 1)
  }
  [System.IO.File]::WriteAllText($lockPath, $lock, $utf8NoBom)
  Info 'pnpm-lock.yaml 已更新'
}

# ── 6. node_modules 链接 ───────────────────────────────────────
$nodeModules = Join-Path $profileDir 'node_modules'
New-Item -ItemType Directory -Path $nodeModules -Force | Out-Null
$linkPath = Join-Path $nodeModules $name
if (Test-Path $linkPath) {
  # 只删链接本身，绝不递归删除——递归会把链接指向的真实目录一起清空。
  $item = Get-Item $linkPath -Force
  if ($item.LinkType) { $item.Delete() } else { Remove-Item $linkPath -Recurse -Force }
}
cmd /c mklink /J "$linkPath" "$store" | Out-Null
if (-not (Test-Path (Join-Path $linkPath 'package.json'))) { Fail '建立 node_modules 链接失败。' }
Info 'node_modules 链接已建立'

# ── 7. 收尾 ───────────────────────────────────────────────────
Write-Host ''
Write-Host '装好了。' -ForegroundColor Green
Write-Host '下一步：完全退出 DSH（任务管理器确认没有 DSH.exe / DeepSeek Harness.exe），再启动。'
Write-Host '重启后面板标题右边应显示 v'"$version"'；「管理 → 核心补丁」会显示补丁是否已自动装好。'
Write-Host ''
Write-Host "如需还原：把 $pkgPath.bak-$stamp 和 $lockPath.bak-$stamp 换回去，再重建 node_modules 链接。"

#!/usr/bin/env bash
# 把 build/ 下尚未打标签的版本同步到 GitHub（提交 + 标签 + Release + 安装包）。
#
# 用法：
#   bash development/tools/sync-versions.sh            # 同步所有新版本
#   bash development/tools/sync-versions.sh --dry-run  # 只列出将要同步的版本
#   bash development/tools/sync-versions.sh --no-push  # 只做本地提交与标签
#
# 输出：NO_CHANGE（构建目录与上次相同）、NO_NEW（有变化但无待同步版本，仅记录快照）、
#       NO_READY（安装包未就绪）、COMMITTED/RELEASED/DONE（已处理）、ERROR（失败）。
# 没有待同步版本时只做文件系统检查，不调用 gh、不走网络。
#
# 可选环境变量（也可写在仓库根目录的 .tmp/sync.env 里）：
#   PROXY         HTTP(S) 代理，默认 http://127.0.0.1:7890，设为空字符串则不使用
#   GH_BIN        gh 可执行文件路径，默认 .tmp/gh/bin/gh.exe，其次 PATH 中的 gh
#   GH_CONFIG_DIR gh 配置目录，默认 .tmp/gh-config
set -uo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
cd "$ROOT" || exit 2

[ -f "$ROOT/.tmp/sync.env" ] && . "$ROOT/.tmp/sync.env"

PROXY="${PROXY-http://127.0.0.1:7890}"
GH_BIN="${GH_BIN:-$ROOT/.tmp/gh/bin/gh.exe}"
GH_CONFIG_DIR="${GH_CONFIG_DIR:-$ROOT/.tmp/gh-config}"
STATE="${SYNC_STATE_DIR:-$ROOT/.sync}"
mkdir -p "$STATE" 2>/dev/null || true
[ -f "$STATE/sync.env" ] && . "$STATE/sync.env"
LOG="$STATE/sync.log"
DRY=0
NOPUSH="${NOPUSH:-0}"
case "${1:-}" in
  --dry-run) DRY=1 ;;
  --no-push) NOPUSH=1 ;;
esac

export GH_CONFIG_DIR
if [ -n "$PROXY" ]; then export HTTPS_PROXY="$PROXY" HTTP_PROXY="$PROXY"; fi

log() { printf '%s %s\n' "$(date +%F_%T)" "$*" >> "$LOG"; }
say() { printf '%s\n' "$*"; log "$*"; }
die() { say "ERROR: $*"; exit 2; }

# 先做纯文件系统检查：没有新版本时立即返回，不调用 gh、不走网络
PENDING=()
for d in build/*/; do
  v="$(basename "$d")"
  case "$v" in .stage-*) continue ;; esac
  git rev-parse -q --verify "refs/tags/v$v" >/dev/null 2>&1 && continue
  [ -d "build/$v/bundle" ] || continue
  [ -f "build/$v/dsh-shared-workspaces-$v.tgz" ] || continue
  [ -f "build/$v/SHA256SUMS.txt" ] || continue
  PENDING+=("$v")
done
if [ ${#PENDING[@]} -gt 1 ]; then
  mapfile -t PENDING < <(printf '%s\n' "${PENDING[@]}" | sort -V)
fi

if [ ${#PENDING[@]} -eq 0 ]; then
  CUR="$( { ls -1 build 2>/dev/null; find build -maxdepth 2 -name 'SHA256SUMS.txt' -printf '%p %s %T@\n' 2>/dev/null; } | sha256sum | cut -d' ' -f1 )"
  PREV="$(cat "$STATE/build-snapshot.txt" 2>/dev/null || echo none)"
  if [ "$CUR" = "$PREV" ]; then
    echo "NO_CHANGE"
  else
    printf '%s\n' "$CUR" > "$STATE/build-snapshot.txt"
    echo "NO_NEW"
  fi
  exit 0
fi

# 确有待同步版本时才需要 gh 与网络
GH="$GH_BIN"
[ -x "$GH" ] || GH="$(command -v gh 2>/dev/null || true)"
[ -n "$GH" ] || die "未找到 gh，可设置 GH_BIN 环境变量"
"$GH" auth token >/dev/null 2>&1 || die "gh 未登录，请先运行 gh auth login"

# 校验安装包完整且与 SHA256SUMS 一致；正在写入的构建跳过，下次再处理
READY=()
for v in "${PENDING[@]}"; do
  tgz="build/$v/dsh-shared-workspaces-$v.tgz"
  s1="$(stat -c %s "$tgz" 2>/dev/null || echo 0)"
  sleep 2
  s2="$(stat -c %s "$tgz" 2>/dev/null || echo 0)"
  if [ "$s1" != "$s2" ] || [ "$s1" = "0" ]; then
    say "SKIP $v（安装包仍在写入）"
    continue
  fi
  want="$(awk '{print $1}' "build/$v/SHA256SUMS.txt" | head -1)"
  have="$(sha256sum "$tgz" | cut -d' ' -f1)"
  if [ "$want" != "$have" ]; then
    say "SKIP $v（校验和不一致）"
    continue
  fi
  READY+=("$v")
done

if [ ${#READY[@]} -eq 0 ]; then
  echo "NO_READY"
  exit 0
fi

say "待同步: ${READY[*]}"
if [ "$DRY" = "1" ]; then
  exit 0
fi

# 提交在独立 worktree 里完成，避免打断正在被编辑的工作区
HIST="$STATE/sync-worktree"
rm -rf "$HIST"
git worktree prune
git worktree add "$HIST" -b "sync-$(date +%s)" HEAD >/dev/null 2>&1 || die "无法创建 worktree"

cleanup() {
  cd "$ROOT" || return
  git worktree remove "$HIST" --force >/dev/null 2>&1 || true
  git branch --list 'sync-*' | sed 's/^[* ]*//' | while read -r b; do git branch -D "$b" >/dev/null 2>&1 || true; done
}
trap cleanup EXIT

cd "$HIST" || exit 2

# 从 发行版本.md 中抽取指定版本的说明，用于提交信息与 Release 说明
release_notes() {
  local v="$1"
  awk -v ver="## $v" '
    $0 == ver { f = 1; next }
    f && /^## / { exit }
    f && NF && $0 != "" { print }
  ' "$ROOT/发行版本.md"
}

for v in "${READY[@]}"; do
  rm -rf development/src "build/$v"
  mkdir -p development/src
  cp -r "$ROOT/build/$v/bundle/." development/src/
  # bundle 里可能含构建期注入的产物（核心补丁载荷与补丁文档），它们不是源码
  rm -rf development/src/core-patch development/src/CORE-PATCH.md development/src/ACCEPTANCE.md
  cp -r "$ROOT/build/$v" "build/$v"
  cp "$ROOT/readme.md" "$ROOT/交接历史.md" "$ROOT/CONTRIBUTING.md" "$ROOT/发行版本.md" .
  cp "$ROOT/development/tests/"*.mjs development/tests/

  NOTES="$(release_notes "$v")"
  if [ -n "$NOTES" ]; then
    FIRST="$(printf '%s\n' "$NOTES" | head -1 | sed 's/^[-*] //')"
    SUBJECT="$v：$FIRST"
  else
    SUBJECT="$v"
    NOTES="（未在 发行版本.md 中提供说明）"
    say "WARN $v 缺少发行说明，请在 发行版本.md 补充条目"
  fi

  git add -A
  git commit -q -F - <<EOF || die "提交 $v 失败"
$SUBJECT

$NOTES
EOF
  git tag -a "v$v" -m "$v

$NOTES"
  say "COMMITTED $v"
done

if [ "$NOPUSH" = "1" ]; then
  say "LOCAL_ONLY ${READY[*]}（已提交并打标签于临时 worktree，未推送）"
  exit 0
fi

git -c http.proxy="${PROXY:-}" -c http.version=HTTP/1.1 \
    -c "http.https://github.com/.extraheader=AUTHORIZATION: basic $(printf 'x:%s' "$(GH_CONFIG_DIR="$GH_CONFIG_DIR" "$GH" auth token)" | base64 -w0)" \
    push origin HEAD:master --tags 2>&1 | tail -5
[ "${PIPESTATUS[0]}" = "0" ] || die "推送失败"

NEW_SHA="$(git rev-parse HEAD)"
cd "$ROOT" || exit 2
git update-ref refs/heads/master "$NEW_SHA"
git reset -q

for v in "${READY[@]}"; do
  NOTES="$(release_notes "$v")"
  sha="$(sha256sum "build/$v/dsh-shared-workspaces-$v.tgz" | cut -d' ' -f1)"
  {
    printf '%s\n\n' "$NOTES"
    printf '**依赖**：DSH Desktop `0.2.2-rc.5`（`engines.dsh`：`>=0.2.2-rc.5 <0.3.0`）。\n\n'
    printf '**安装**：解压附件 `dsh-shared-workspaces-%s.tgz`，在 DSH「插件」中添加其中的 `bundle` 目录。安装前先卸载旧版本。\n\n' "$v"
    printf '**校验**：`%s  dsh-shared-workspaces-%s.tgz`\n' "$sha" "$v"
  } > "$STATE/notes-$v.md"
  "$GH" release create "v$v" "build/$v/dsh-shared-workspaces-$v.tgz" \
      --title "$v" --notes-file "$STATE/notes-$v.md" >/dev/null 2>&1 \
      && say "RELEASED $v" || say "RELEASE_FAILED $v"
  sleep 1
done

say "DONE ${READY[*]}"

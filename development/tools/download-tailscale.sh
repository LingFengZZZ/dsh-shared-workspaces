#!/usr/bin/env bash
set -euo pipefail
folder=development/tools/tailscale
installer=tailscale-setup-1.106.4-amd64.msi
mkdir -p -- "$folder"
cd -- "$folder"
if test -f "$installer"; then exit 0; fi
part=$(mktemp "$installer.part.XXXXXX")
checksum=$(mktemp "$installer.sha256.part.XXXXXX")
trap 'rm -f -- "$part" "$checksum"' EXIT
url="https://pkgs.tailscale.com/stable/$installer"
curl.exe --proto '=https' --proto-redir '=https' --fail --location --silent --show-error --max-time 120 --output "$part" "$url"
curl.exe --proto '=https' --proto-redir '=https' --fail --location --silent --show-error --max-time 30 --output "$checksum" "$url.sha256"
read -r expected _ < <(tr -d '\r' < "$checksum"; printf '\n')
actual=$(sha256sum -- "$part")
actual=${actual%% *}
[[ "$expected" =~ ^[0-9a-f]{64}$ && "$expected" == "$actual" ]]
mv -- "$part" "$installer"
printf 'Verified Tailscale MSI SHA-256: %s\n' "$actual"

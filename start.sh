#!/usr/bin/env bash
set -euo pipefail
umask 077

tap_root="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$tap_root"
if [[ "${1:-}" =~ ^[0-9]+$ ]]; then
  set -- --port "$1" "${@:2}"
fi
tap_listen="${TAP_LISTEN:-127.0.0.1:8787}"
tap_port=''
tap_args=("$@")
for ((tap_i=0; tap_i<${#tap_args[@]}; tap_i++)); do
  case "${tap_args[$tap_i]}" in
    --listen|-listen) tap_i=$((tap_i+1)); tap_listen="${tap_args[$tap_i]:-}" ;;
    --listen=*|-listen=*) tap_listen="${tap_args[$tap_i]#*=}" ;;
    --port|-port|-p) tap_i=$((tap_i+1)); tap_port="${tap_args[$tap_i]:-}"; [ -n "$tap_port" ] || { echo '请填写端口。' >&2; exit 1; } ;;
    --port=*|-port=*|-p=*) tap_port="${tap_args[$tap_i]#*=}" ;;
  esac
done
if [ -n "$tap_port" ]; then
  if ! [[ "$tap_port" =~ ^[0-9]{1,5}$ ]] || ((10#$tap_port < 1 || 10#$tap_port > 65535)); then
    echo '端口须为 1–65535。' >&2
    exit 1
  fi
  tap_listen="${tap_listen%:*}:$((10#$tap_port))"
fi
export TAP_LISTEN="$tap_listen"
tap_data_dir="${COOKIETAP_DATA_DIR:-$tap_root/.local}"
tap_binary="$tap_data_dir/cookietap"
tap_token_file="$tap_data_dir/tap-token"

if ! command -v go >/dev/null 2>&1; then
  echo '请先安装 Go，再运行此脚本。' >&2
  exit 1
fi
mkdir -p "$tap_data_dir"
CGO_ENABLED=0 go build -trimpath -o "$tap_binary" ./cmd/cookietap

# 重启沿用接入密码，避免每次测试都要重新配置扩展。
if [ -z "${TAP_TOKEN:-}" ]; then
  if [ ! -s "$tap_token_file" ]; then
    "$tap_binary" token > "$tap_token_file"
  fi
  chmod 600 "$tap_token_file"
  TAP_TOKEN="$(cat "$tap_token_file")"
fi
export TAP_TOKEN
export TAP_AUDIT_DB="${TAP_AUDIT_DB:-$tap_data_dir/audit.db}"

printf '服务端地址：http://%s\nTAP_TOKEN：%s\n审计文件：%s\n按 Ctrl+C 停止。\n' "$TAP_LISTEN" "$TAP_TOKEN" "$TAP_AUDIT_DB"
exec "$tap_binary" "$@"

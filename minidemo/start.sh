#!/usr/bin/env bash
# 本地起一个静态服务给 PWA 用。
# Service Worker 只在 localhost / https 下生效，所以别用局域网 IP 打开。
set -e
DIR="$(cd "$(dirname "$0")" && pwd)"
PORT="${1:-8787}"
echo "PWA demo → http://localhost:${PORT}/"
echo "（按 Ctrl+C 停止）"
cd "$DIR"
exec python3 -m http.server "$PORT" --bind 127.0.0.1

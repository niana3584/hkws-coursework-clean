#!/usr/bin/env bash
set -euo pipefail
# 保留旧入口，统一转到独立作业部署配置。
APP_DIR="$(cd "$(dirname "$0")/.." && pwd)"
exec bash "$APP_DIR/deploy/deploy-coursework.sh" "$@"

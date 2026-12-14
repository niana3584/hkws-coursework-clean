#!/usr/bin/env bash
set -euo pipefail

APP_DIR="$(cd "$(dirname "$0")/.." && pwd -P)"
if [[ "$(git -C "$APP_DIR" rev-parse --show-toplevel 2>/dev/null || true)" != "$APP_DIR" ]]; then
  echo "作业目录必须使用自己的 Git 仓库。" >&2
  exit 1
fi

check_url() {
  case "$1" in
    https://github.com/niana3584/hkws-coursework-clean.git|git@github.com:niana3584/hkws-coursework-clean.git|ssh://git@github.com/niana3584/hkws-coursework-clean.git) ;;
    *) echo "远端核查失败：作业只允许使用 niana3584/hkws-coursework-clean。" >&2; exit 1 ;;
  esac
}

check_url "$(git -C "$APP_DIR" remote get-url --all origin)"
check_url "$(git -C "$APP_DIR" remote get-url --push --all origin)"
if [[ "$(git -C "$APP_DIR" remote)" != "origin" ]]; then
  echo "请移除作业仓库中额外的远端配置。" >&2
  exit 1
fi

echo "origin 核查通过：niana3584/hkws-coursework-clean"

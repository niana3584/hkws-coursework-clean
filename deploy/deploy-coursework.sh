#!/usr/bin/env bash
set -euo pipefail

APP_DIR="$(cd "$(dirname "$0")/.." && pwd)"
cd "$APP_DIR"

bash "$APP_DIR/deploy/check-origin.sh"

if [[ ! -f .env ]]; then
  (umask 077; cp .env.example .env)
  echo "已创建 .env。请填写 APP_ACCESS_CODE（至少 12 位）、SESSION_SECRET（openssl rand -hex 32），以及启用 AI 所需的模型密钥，然后重新运行。"
  exit 1
fi

if ! command -v docker >/dev/null 2>&1; then
  echo "未检测到 Docker Engine。" >&2
  exit 1
fi
if ! docker compose version >/dev/null 2>&1; then
  echo "作业部署需要 Docker Compose v2。" >&2
  exit 1
fi
compose=(docker compose --project-name hkws-coursework-clean --project-directory "$APP_DIR" --file "$APP_DIR/docker-compose.yml")

for file in tenant.json catalog.json scripts-presets.json \
    rules/company-profile.md rules/quoting-rules.md rules/script-rules.md; do
  if [[ ! -s "server/data/$file" ]]; then
    echo "缺少业务数据或文件为空：server/data/$file" >&2
    exit 1
  fi
done

echo "[1/3] 验证 Compose 配置并构建镜像"
"${compose[@]}" config --quiet
"${compose[@]}" build --pull

echo "[2/3] 验证生产环境变量及只读挂载"
"${compose[@]}" run --rm --no-deps backend node -e "require('./dist/app').createApp()"
"${compose[@]}" up -d --no-build

echo "[3/3] 正在验证 Nginx 到后端的健康检查"
published="$("${compose[@]}" port frontend 80)"
health_host="${published%:*}"
health_port="${published##*:}"
if [[ "$health_host" == "0.0.0.0" ]]; then
  health_host=127.0.0.1
fi
health_url="http://$health_host:$health_port/api/health"

for ((attempt=0; attempt<30; attempt++)); do
  if command -v curl >/dev/null 2>&1; then
    body="$(curl --noproxy '*' -fsS --max-time 3 "$health_url" 2>/dev/null || true)"
  elif command -v wget >/dev/null 2>&1; then
    body="$(wget --no-proxy -qO- --timeout=3 --tries=1 "$health_url" 2>/dev/null || true)"
  else
    body="$("${compose[@]}" exec -T frontend busybox wget -qO- -T 3 http://127.0.0.1/api/health 2>/dev/null || true)"
  fi
  if [[ "$body" == *'"status":"ok"'* ]]; then
    echo "前后端健康检查通过。Web 监听 $published，后端端口仅在 Docker 网络内可用。"
    exit 0
  fi
  sleep 2
done

echo "网关健康检查超时。请运行 '${compose[*]} ps' 和 '${compose[*]} logs --tail=50' 排查。" >&2
exit 1
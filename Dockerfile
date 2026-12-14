# 阶段 1：使用阿里云 npmmirror 镜像编译纯净前端静态产物（零服务端密钥注入）
FROM node:24-alpine AS builder
WORKDIR /app

COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund

COPY index.html postcss.config.js tailwind.config.js tsconfig.json tsconfig.app.json tsconfig.node.json vite.config.ts ./
COPY src ./src
# 产品展台图（/catalog-images/<id>.jpg）随 public/ 由 Vite 原样拷入 dist；缺少这一步时 Nginx 会把图片请求兜底成 index.html
COPY public ./public
RUN npm run build && test -n "$(ls dist/catalog-images 2>/dev/null)"

# 阶段 2：轻量高安全 Nginx 网关与静态服务镜像
FROM nginx:1.31-alpine
COPY deploy/nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=builder /app/dist /var/www/hkws-coursework-clean/dist

EXPOSE 80
CMD ["nginx", "-g", "daemon off;"]

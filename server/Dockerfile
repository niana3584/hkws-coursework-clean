# 阶段 1：TypeScript 编译阶段
FROM node:24-alpine AS builder
WORKDIR /app

COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund

COPY tsconfig.json ./
COPY src ./src
RUN npm run build

# 阶段 2：最小化生产运行镜像（强制非 root 用户运行）
FROM node:24-alpine AS runner
WORKDIR /app

ENV NODE_ENV=production
ENV NODE_OPTIONS=--max-old-space-size=1024
RUN apk add --no-cache ffmpeg poppler-utils

COPY package.json package-lock.json ./
RUN npm ci --omit=dev --no-audit --no-fund && npm cache clean --force

COPY --from=builder /app/dist ./dist
COPY data ./data
RUN mkdir -p /app/quote-storage /app/attachments && chown node:node /app/quote-storage /app/attachments && chmod 700 /app/quote-storage /app/attachments

USER node

EXPOSE 3001

CMD ["node", "dist/index.js"]

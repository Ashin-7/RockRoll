FROM node:20-alpine AS builder
WORKDIR /app

COPY package.json package-lock.json ./
RUN npm ci

COPY index.html vite.config.ts tsconfig.json ./
COPY public ./public
COPY src ./src
COPY server/tsconfig.json ./server/tsconfig.json
COPY server/src ./server/src

RUN npm run build && npm run server:build

FROM node:20-alpine AS runtime
WORKDIR /app
ENV NODE_ENV=production

COPY package.json package-lock.json ./
RUN npm ci --omit=dev && npm cache clean --force

COPY --from=builder /app/dist ./dist
COPY --from=builder /app/server/dist ./server/dist

RUN mkdir -p /app/data/files && chown -R node:node /app/data

USER node

ENV ROCKROLL_API_HOST=0.0.0.0
ENV ROCKROLL_API_PORT=8787
ENV ROCKROLL_WEB_DIR=/app/dist
ENV ROCKROLL_FILES_DIR=/app/data/files

EXPOSE 8787

HEALTHCHECK --interval=30s --timeout=5s --start-period=15s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:8787/health').then((r) => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))"

CMD ["node", "server/dist/index.js"]

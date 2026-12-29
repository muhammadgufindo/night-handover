# Build the browser view with Bun, run the API with Node (the brief asks for a Node backend).
FROM oven/bun:1.3 AS web
WORKDIR /app/frontend
COPY frontend/package.json frontend/bun.lock ./
RUN bun install --frozen-lockfile
COPY frontend/ ./
RUN bun run build

FROM oven/bun:1.3 AS deps
WORKDIR /app/backend
COPY backend/package.json backend/bun.lock ./
RUN bun install --frozen-lockfile --production

FROM node:24-alpine
WORKDIR /app
ENV NODE_ENV=production PORT=8395 DATA_DIR=/app/data STATIC_DIR=/app/frontend/dist
COPY --from=deps /app/backend/node_modules backend/node_modules
COPY backend/package.json backend/
COPY backend/src backend/src
COPY data data
COPY --from=web /app/frontend/dist frontend/dist
USER node
EXPOSE 8395
CMD ["node", "--disable-warning=ExperimentalWarning", "backend/src/main.ts"]

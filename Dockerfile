# syntax=docker/dockerfile:1
# Multi-stage build for the Verified-zkEVM dashboard (TanStack Start + Nitro).
# Stage 1 installs deps with the frozen lockfile and runs the Vite/Nitro build;
# stage 2 ships only the self-contained Nitro server output.

FROM node:24-slim AS build
WORKDIR /app
RUN corepack enable
COPY package.json pnpm-lock.yaml ./
RUN corepack prepare pnpm@10.7.1 --activate && pnpm install --frozen-lockfile
COPY . .
RUN pnpm build

FROM node:24-slim AS runtime
WORKDIR /app
ENV NODE_ENV=production
ENV PORT=3000
# .output is a standalone Nitro server (deps bundled) — no node_modules needed.
COPY --from=build /app/.output ./.output
EXPOSE 3000
CMD ["node", ".output/server/index.mjs"]

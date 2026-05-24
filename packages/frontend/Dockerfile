# syntax=docker/dockerfile:1.7
# Multi-stage build for the Fortnite Islands frontend.
# Stage 1: vite build. Stage 2: serve via nginx with /api/* reverse-proxied
# to the backend container.

FROM node:25-alpine AS build
WORKDIR /repo

COPY package.json package-lock.json tsconfig.base.json ./
COPY packages/shared/package.json packages/shared/
COPY packages/frontend/package.json packages/frontend/
RUN npm ci --workspaces --include-workspace-root --no-audit --no-fund

COPY packages/shared packages/shared
COPY packages/frontend packages/frontend
RUN npm run build --workspace @fn/frontend

# ----- runtime -----
FROM nginx:1.27-alpine AS runtime
COPY packages/frontend/nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /repo/packages/frontend/dist /usr/share/nginx/html
EXPOSE 3100
HEALTHCHECK --interval=30s --timeout=5s --retries=5 \
  CMD wget -qO- http://localhost:3100/ >/dev/null 2>&1 || exit 1

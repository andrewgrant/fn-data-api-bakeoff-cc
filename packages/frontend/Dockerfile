# syntax=docker/dockerfile:1.7
# Multi-stage build for the Fortnite Islands frontend.
# Stage 1: vite build. Stage 2: serve via nginx. The nginx config is rendered
# at container start from env (see docker-entrypoint.sh) so the same image runs
# both behind docker-compose (proxying /api -> backend:3101) and on split
# hosting (static only, SPA calls the backend's public URL via VITE_API_BASE).

FROM node:25-alpine AS build
WORKDIR /repo

# VITE_API_BASE is inlined into the bundle at build time. Leave empty for the
# proxy setup (relative /api); set to the backend's public origin + /api for
# split hosting.
ARG VITE_API_BASE=""
ENV VITE_API_BASE=$VITE_API_BASE

COPY package.json package-lock.json tsconfig.base.json ./
COPY packages/shared/package.json packages/shared/
COPY packages/frontend/package.json packages/frontend/
RUN npm ci --workspaces --include-workspace-root --no-audit --no-fund

COPY packages/shared packages/shared
COPY packages/frontend packages/frontend
RUN npm run build --workspace @fn/frontend

# ----- runtime -----
FROM nginx:1.27-alpine AS runtime
COPY --from=build /repo/packages/frontend/dist /usr/share/nginx/html
COPY packages/frontend/docker-entrypoint.sh /render-conf.sh
RUN chmod +x /render-conf.sh
ENV PORT=3100
EXPOSE 3100
# Our entrypoint renders /etc/nginx/conf.d/default.conf from env, then execs
# nginx. Replaces the base image's default entrypoint flow.
ENTRYPOINT ["/render-conf.sh"]

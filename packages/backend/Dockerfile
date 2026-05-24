# syntax=docker/dockerfile:1.7
# Multi-stage build for the Fortnite Islands backend.
# Stage 1: install deps + compile TS. Stage 2: minimal runtime image.

FROM node:25-alpine AS build
WORKDIR /repo

# better-sqlite3 ships native bindings; alpine needs a build toolchain.
RUN apk add --no-cache python3 make g++ libc6-compat

# Install dependencies based on the workspace root manifest so the same
# package-lock.json drives both prod and dev installs.
COPY package.json package-lock.json tsconfig.base.json ./
COPY packages/shared/package.json packages/shared/
COPY packages/backend/package.json packages/backend/
RUN npm ci --workspaces --include-workspace-root --no-audit --no-fund

# Compile the backend; this also runs the post-build asset copy.
COPY packages/shared packages/shared
COPY packages/backend packages/backend
RUN npm run build --workspace @fn/backend

# ----- runtime -----
FROM node:25-alpine AS runtime
WORKDIR /app

# Native module needs libstdc++ at runtime; everything else is JS.
RUN apk add --no-cache libstdc++

ENV NODE_ENV=production \
    PORT=3101 \
    HOST=0.0.0.0 \
    DATABASE_PATH=/app/data/app.sqlite

# Copy compiled output + production node_modules.
COPY --from=build /repo/packages/backend/dist /app/dist
COPY --from=build /repo/packages/shared/src /app/shared/src
COPY --from=build /repo/packages/backend/package.json /app/package.json
COPY --from=build /repo/node_modules /app/node_modules

# Create the data dir up-front so the bind/volume target exists. The
# image's USER must own the path.
RUN mkdir -p /app/data && chown -R node:node /app
USER node

EXPOSE 3101

# boot.js runs migrations idempotently, then launches Fastify. This means
# `docker compose up` works against a fresh volume with no manual steps.
CMD ["node", "/app/dist/scripts/boot.js"]

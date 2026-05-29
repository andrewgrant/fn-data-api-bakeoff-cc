#!/bin/sh
# Render the nginx config from environment at container start.
#
#   PORT             port nginx listens on (default 3100; Railway injects this)
#   BACKEND_UPSTREAM host:port to proxy /api to. UNSET/empty => the /api proxy
#                    block is omitted entirely (split hosting: the SPA calls
#                    the backend's public URL directly via VITE_API_BASE).
#                    docker-compose sets this to "backend:3101" explicitly.
set -eu

PORT="${PORT:-3100}"
BACKEND_UPSTREAM="${BACKEND_UPSTREAM:-}"
CONF=/etc/nginx/conf.d/default.conf

{
  echo "server {"
  echo "  listen ${PORT};"
  echo "  server_name _;"
  echo "  root /usr/share/nginx/html;"
  echo "  index index.html;"
  echo ""
  echo "  location / {"
  echo "    try_files \$uri \$uri/ /index.html;"
  echo "  }"
  echo ""
  if [ -n "${BACKEND_UPSTREAM}" ]; then
    echo "  location /api/ {"
    echo "    proxy_pass http://${BACKEND_UPSTREAM};"
    echo "    proxy_http_version 1.1;"
    echo "    proxy_set_header Host \$host;"
    echo "    proxy_set_header X-Real-IP \$remote_addr;"
    echo "    proxy_set_header X-Forwarded-For \$proxy_add_x_forwarded_for;"
    echo "    proxy_set_header X-Forwarded-Proto \$scheme;"
    echo "    proxy_read_timeout 60s;"
    echo "  }"
    echo ""
  fi
  echo "  location ~* \\.(?:js|css|woff2|svg|png|jpg|ico)\$ {"
  echo "    expires 1y;"
  echo "    add_header Cache-Control \"public, immutable\";"
  echo "    try_files \$uri =404;"
  echo "  }"
  echo "  location = /index.html {"
  echo "    add_header Cache-Control \"no-cache\";"
  echo "  }"
  echo "}"
} > "$CONF"

echo "[entrypoint] nginx listening on ${PORT}; api proxy -> '${BACKEND_UPSTREAM:-<none, SPA uses VITE_API_BASE>}'"
exec nginx -g 'daemon off;'

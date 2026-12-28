# syntax=docker/dockerfile:1

FROM node:24-bookworm-slim AS build
WORKDIR /app

COPY client/web-client/package.json client/web-client/package-lock.json ./
RUN npm ci

COPY client/web-client/ ./

# Vite env vars are baked at build time. Use a host-accessible API URL (not a Docker-internal hostname).
ARG VITE_API_BASE_URL=http://localhost:4000
ARG VITE_API_TOKEN=
ARG VITE_SUPABASE_URL=
ARG VITE_SUPABASE_PUBLISHABLE_KEY=
ENV VITE_API_BASE_URL=${VITE_API_BASE_URL} \
    VITE_API_TOKEN=${VITE_API_TOKEN} \
    VITE_SUPABASE_URL=${VITE_SUPABASE_URL} \
    VITE_SUPABASE_PUBLISHABLE_KEY=${VITE_SUPABASE_PUBLISHABLE_KEY}

# If public Supabase values weren't passed as build args, fall back to client/web-client/.env
# (public browser keys only). This supports Docker builds when values live in that file.
RUN set -eu; \
  if [ -z "${VITE_SUPABASE_URL}" ] && [ -f ".env" ]; then VITE_SUPABASE_URL="$(grep -E '^SUPABASE_URL=' .env | tail -n1 | cut -d= -f2- || true)"; fi; \
  if [ -z "${VITE_SUPABASE_PUBLISHABLE_KEY}" ] && [ -f ".env" ]; then VITE_SUPABASE_PUBLISHABLE_KEY="$(grep -E '^SUPABASE_PUBLISHABLE_KEY=' .env | tail -n1 | cut -d= -f2- || true)"; fi; \
  if [ -z "${VITE_SUPABASE_URL}" ] && [ -f ".env" ]; then VITE_SUPABASE_URL="$(grep -E '^VITE_SUPABASE_URL=' .env | tail -n1 | cut -d= -f2- || true)"; fi; \
  if [ -z "${VITE_SUPABASE_PUBLISHABLE_KEY}" ] && [ -f ".env" ]; then VITE_SUPABASE_PUBLISHABLE_KEY="$(grep -E '^VITE_SUPABASE_PUBLISHABLE_KEY=' .env | tail -n1 | cut -d= -f2- || true)"; fi; \
  export VITE_SUPABASE_URL VITE_SUPABASE_PUBLISHABLE_KEY; \
  test -n "${VITE_SUPABASE_URL}" || (echo "Missing VITE_SUPABASE_URL/SUPABASE_URL for web build" >&2; exit 1); \
  test -n "${VITE_SUPABASE_PUBLISHABLE_KEY}" || (echo "Missing VITE_SUPABASE_PUBLISHABLE_KEY/SUPABASE_PUBLISHABLE_KEY for web build" >&2; exit 1); \
  npm run build

FROM nginx:1.27-alpine AS runtime
COPY client/web-client/nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/dist /usr/share/nginx/html

EXPOSE 80

HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD wget -q -O /dev/null http://127.0.0.1/ || exit 1

CMD ["nginx", "-g", "daemon off;"]

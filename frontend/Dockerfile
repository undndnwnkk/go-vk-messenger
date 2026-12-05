FROM node:24.23.0-alpine AS build

WORKDIR /app/frontend

COPY frontend/package.json frontend/package-lock.json ./
RUN npm ci --no-audit --no-fund

COPY backend/api/openapi.yaml /app/backend/api/openapi.yaml
COPY docs/design/handoff/tokens.css /app/docs/design/handoff/tokens.css
COPY frontend/ ./

ARG VITE_API_URL=""
ENV VITE_API_URL=$VITE_API_URL
RUN npm run build

FROM nginxinc/nginx-unprivileged:1.31.7-alpine3.24 AS web
USER root
RUN apk upgrade --no-cache

ENV API_UPSTREAM=app:8080

COPY frontend/nginx/default.conf.template /etc/nginx/templates/default.conf.template
COPY --from=build --chown=101:101 /app/frontend/dist /usr/share/nginx/html

USER 101:101
EXPOSE 8080

HEALTHCHECK --interval=10s --timeout=3s --retries=5 \
  CMD wget -q -O /dev/null http://127.0.0.1:8080/healthz || exit 1

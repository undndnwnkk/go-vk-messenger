# 0010. Frontend container and same-origin proxy

Status: accepted (2026-12-04)

## Context

The whole system should start with one `docker compose up`. The SPA calls REST
and the WebSocket; served from a different port than the API it would need CORS,
an allowlisted origin for the WebSocket handshake, and an API URL baked into the
bundle at build time.

## Decision

- `frontend/Dockerfile` builds with Node and serves `dist/` from
  `nginxinc/nginx-unprivileged` as UID 101 on port 8080. The build context is the
  repository root because the build reads `backend/api/openapi.yaml` (type
  generation) and `docs/design/handoff/tokens.css`; `frontend/Dockerfile.dockerignore`
  keeps the context to those files and the frontend sources.
- The bundle is built with an empty `VITE_API_URL`, so it calls `/api/...` and
  `ws(s)://<page host>/api/v1/ws` on its own origin. nginx proxies `/api/` and
  `/api/v1/ws` (with `Upgrade` headers and a long read timeout) to `app`. It
  forwards the original `Host` with its port, which the WebSocket origin check
  compares against `Origin`. The upstream is set at start from `API_UPSTREAM`.
- nginx falls back to `index.html` for client routes, caches hashed `/assets/`
  for a year, never caches `index.html`, and sends a CSP that allows only the app
  itself plus Google Fonts, `nosniff`, `DENY` framing and a strict referrer policy.
- Compose reads `backend/.env.example` and then `backend/.env` if it exists, so a
  fresh clone starts without setup. `web` waits for `app`'s new healthcheck on
  `/ready`. Fixed `container_name`s were removed so parallel stacks (`-p`) work,
  which the e2e suite needs.

## Consequences

- `CORS_ALLOWED_ORIGINS` is only needed for the Vite dev server or a frontend on
  another origin.
- Existing local containers get compose-generated names
  (`go-vk-messenger-app-1` instead of `go-messenger-app`) on the next `up`.

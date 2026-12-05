# 0011. End-to-end tests against the compose stack

Status: accepted (2026-12-05)

## Context

Component tests mock REST and the WebSocket with MSW, so they cannot catch
problems in the real path: nginx proxying and the WebSocket upgrade, the server's
origin check, migrations, fan-out between two users, idempotent resends after a
reconnect. These need the production build talking to the real backend.

## Decision

- Playwright tests live in `frontend/e2e` and run against the same images as
  `docker compose up`: nginx serving the built bundle in front of `app`, `db` and
  `redis`. There is no mocking and no test-only API.
- `make e2e` starts a separate compose project (`plover-e2e`) on its own host
  ports (web 18088, API 18080, PostgreSQL 15432), waits with `--wait` for every
  healthcheck, runs `npx playwright test`, prints `app` and `web` logs if a test
  failed and always removes the stack with its volumes. `make e2e-up`,
  `e2e-run` and `e2e-down` split the steps for debugging; `E2E_ARGS` is passed to
  Playwright.
- Each test signs up fresh users with random names in separate browser contexts,
  so tests run in parallel on a shared database and never depend on each other.
- A network drop is simulated with `BrowserContext.setOffline`. Chromium keeps an
  already open WebSocket alive under that emulation, which exposed that the app
  ignored the browser's `offline` event and waited for the ping timeout; the client
  now drops the socket on `offline` (ADR 0007), and the test relies on that.
- Only Chromium runs; the scenarios check protocol and state, not rendering.
- `@playwright/test` is pinned to an exact version so the browser build it
  downloads matches across machines and CI.

## Consequences

- The suite needs Docker and a Playwright browser
  (`npx playwright install chromium`), and the first run builds the images.
- The e2e TypeScript project (`tsconfig.e2e.json`) is part of `npm run typecheck`
  but not of the image build, which checks only the app and Vite config.

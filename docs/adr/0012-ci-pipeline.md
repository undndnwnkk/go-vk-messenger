# 0012. CI pipeline: path-scoped workflows, image scanning and GHCR

Status: accepted (2026-12-05)

## Context

The repository holds a Go backend, a React frontend and the compose deployment.
A change to one should not wait for the other's checks, the images that ship must
be the ones the end-to-end suite tested, and a third-party action must not be able
to change under us: in 2026 attackers rewrote the version tags of a widely used
scanning action to point at malicious code.

## Decision

- Three workflows with `paths` filters: `backend.yml` (Go tests, race, vet,
  integration and two-replica smoke), `frontend.yml` (lint, typecheck, unit tests,
  build) and `containers.yml` (images, scan, e2e, publish). Each runs on pull
  requests to `main` and pushes to `main`; a new push to a pull request cancels
  its previous run, pushes to `main` are never cancelled.
- Every action outside the repository is pinned to a full commit SHA with the
  version in a comment. Workflows default to `contents: read`; only the publish
  job gets `packages: write`. Checkouts do not keep the token.
- `containers.yml`:
  - `scan` builds `app`, `migrate` and `web` with Buildx and the GitHub Actions
    cache (one scope per image), always pulling the base image, and fails on
    HIGH or CRITICAL findings that have a fixed version (Trivy, pinned version).
    Unfixable findings are not actionable and would only train people to ignore
    the check.
  - `e2e` rebuilds the same images from that cache, loads them under the names
    compose expects and runs `make e2e E2E_BUILD=--no-build`, so the suite tests
    exactly those layers. npm and Playwright browsers are cached; on failure the
    Playwright report and traces are uploaded.
  - `publish` runs only for pushes to `main` after `scan` and `e2e` pass, and
    pushes `ghcr.io/<owner>/go-vk-messenger-{app,migrate,web}` tagged
    `sha-<commit>` and `latest` from the same cache.
  - A weekly scheduled run builds without the cache, because a cached
    `apk upgrade` layer would otherwise hide fixes released after it was built.
- Runtime images run `apk upgrade` on top of a current Alpine base (`alpine:3.24`
  for the backend, `nginx-unprivileged:1.31.7-alpine3.24` for the web image), which
  took the scan from 2 (backend) and 71 (web) fixable findings to none.

## Consequences

- Pull requests that touch only one side run only that side's checks plus the
  container job; required status checks must allow skipped workflows.
- Updating an action means updating its SHA; Dependabot or Renovate can do that.
- A new fixable CVE in a base image turns the scan red until the image is rebuilt,
  which is the intended signal.

# 0005. Frontend access token storage and 401 handling

Status: accepted (2026-11-18)

## Context

The backend issues a short-lived JWT (`JWT_TTL`, default 15m) and has no refresh
endpoint. The REST API reads it from `Authorization: Bearer`, the WebSocket from a
`bearer.<JWT>` subprotocol (ADR 0002), so cookies are not an option without
backend changes.

## Decision

- `AuthProvider` keeps `access_token` in `localStorage` when "Keep me signed in" is
  checked and in `sessionStorage` otherwise. Storage errors (private mode, blocked
  site data) are ignored; the user simply stays signed out after a reload.
- An `openapi-fetch` middleware adds the header to every request. If a request
  that carried a token gets 401, the provider clears the token and the query
  cache, and `RequireAuth` redirects to `/login`, remembering the page to return to.
  A 401 on a request without a token (wrong password on `/auth/login`) is shown as
  a form error and does not sign anyone out.

## Consequences

- A token in Web Storage is readable by any script on the page, so XSS means token
  theft. Keep third-party scripts off the app and add a CSP before production.
- Users are signed out when the token expires. Silent renewal needs a refresh
  endpoint on the backend.

## Review (2026-12-24)

- Sign-up always keeps the user signed in (`localStorage`); sign-in follows the
  "Keep me signed in" checkbox.
- The CSP asked for above is in place: the web container sends a policy that
  allows scripts, styles and connections only from the app's origin plus Google
  Fonts (ADR 0010), which limits what injected markup can load or send.
- After a reload the app waits for `/me` before rendering. A 401 there signs the
  user out as before; any other failure shows an error page with Try again and
  Sign out instead of rendering with an unknown user (ADR 0013).
- The trade-off is unchanged: tokens in Web Storage remain exposed to XSS until
  the backend offers HttpOnly refresh cookies.

## Review (2026-12-25)

- The default `JWT_TTL` is now 12h instead of 15m. Without a refresh endpoint the
  short lifetime signed people out in the middle of a conversation, all the more
  since the server closes the WebSocket when the token expires (ADR 0002).
- 12 hours covers a working day. It is also how long a stolen token stays useful,
  because the server cannot revoke one; changing `JWT_SECRET` signs everyone out.
- A public deployment should get a short access token with a revocable refresh
  token in an HttpOnly cookie instead of a longer `JWT_TTL`.

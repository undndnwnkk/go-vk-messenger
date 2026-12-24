# 0013. Accessibility checks and error states

Status: accepted (2026-12-24)

## Context

The UI should reach a Lighthouse accessibility score of 100 and every request
should have a visible, recoverable failure state. A one-off Lighthouse run does not
stop regressions, and a review of the error handling found gaps: a failed
background refetch (for example after a reconnect) replaced the chat list or the
open conversation with a full error screen; a failed older-history page set
`isError` on the whole infinite query, so the feed vanished and the in-feed retry
was never shown; a failed `/me` was ignored, which left `currentUserId` empty and
drew your own messages as someone else's; and a render error fell through to
React Router's default page.

## Decision

- Full error screens use `isLoadingError` (nothing to show yet). A failed refetch
  (`isRefetchError`) keeps the data and adds a `RefreshNotice` bar with Retry above
  the chat list or the conversation. Older-page failures stay in the feed. A
  `chat_not_found` answer still replaces the chat, because the user lost access.
- `RequireAuth` waits for `/me` before rendering the app and shows an error page
  with the reason, Try again and Sign out if it fails. A 401 still signs out.
- A root `errorElement` shows a recovery page with Reload and Back to chats (a
  document navigation, so a broken cache is dropped). The chat route has its own,
  so a crash in one conversation keeps the sidebar.
- Lighthouse audits accessibility with axe-core, so the regression check is axe:
  `@axe-core/playwright` runs WCAG 2.2 A/AA and best-practice rules in the e2e suite
  on sign in/up with errors, not found, the empty list, the new chat dialog, a
  conversation with reactions, the message menu, in-chat search, group info, a
  confirmation dialog and the error pages, in light and dark themes and on a
  phone viewport. Each test asserts the active theme class, so contrast is really
  checked in both. axe's CSS preload is off: it fetches the font stylesheet over
  XHR, which the app's CSP correctly blocks.
- Landmarks and headings: auth pages put the logo and footer in `header` and
  `footer`; the chats screen is one `main` with a visually hidden `h1` "Chats",
  the list in `nav`, the conversation in a labelled `section` and its title as
  `h2`, so a phone, where only one pane is displayed, still has a main landmark
  and a level-one heading. State panels default to `h2`; full-page states use
  `h1` inside `main`.

## Consequences

- Lighthouse (v13, accessibility only) scores 100 on sign in, sign up, not found,
  the chat list, a direct chat and a group chat, with both the desktop and the
  mobile preset. Running it needs a signed-in browser profile, so it is a manual
  check; axe in CI guards the same rules.
- The app shell renders only after `/me` answers, which adds one round trip to the
  first paint after a reload.

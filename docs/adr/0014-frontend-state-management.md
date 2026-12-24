# 0014. Frontend state management

Status: accepted (2026-12-24)

## Context

The web client shows data owned by the server (account, chats, messages, members,
read positions, reactions), changes it through REST and the WebSocket, and keeps
a little state of its own: messages that are not sent yet, the open chat, drafts,
open menus and dialogs, the theme and the session. Several of these change from
outside the page: other people's messages, edits and reads arrive over the
socket, and a reconnect means some events were missed.

A global client store (Redux, Zustand) would duplicate the server data, needs
hand-written loading, error and invalidation logic, and would have to be kept in
sync with the socket anyway.

## Decision

Each kind of state has exactly one owner:

| State | Owner |
| --- | --- |
| Server data | TanStack Query cache, keys under `["me"]`, `["users", …]`, `["chats", …]` (`src/api/queries.ts`) |
| Unsent messages | `Outbox` in `src/realtime`, outside React and outside the cache |
| Connection status | `RealtimeClient`, read with `useSyncExternalStore` |
| Session token | `AuthProvider` plus Web Storage (ADR 0005) |
| Theme | `ThemeProvider` plus `localStorage`, defaulting to the system setting |
| Open chat | the URL (`/chats/:id`); the sidebar highlights the matching row |
| Drafts, composer mode, menus, dialogs, search | local `useState` in the component that renders them |

- Queries own fetching, retries (none for 4xx), loading and error states. Chat
  history is an infinite query paged with `before_id`.
- Mutations write the server's answer into the cache instead of guessing
  (edit, delete, react, mute, mark read); reactions and mute carry a version, so
  an older answer never overwrites a newer event. Creating chats and changing
  members invalidate the affected queries instead, because the answer does not
  contain the full new state.
- Server events go through pure merge helpers in `src/api/cache.ts`: insert or
  merge messages by id, deletions are final, the newer `edited_at` wins, read
  positions only move forward. The same helpers apply mutation results, so REST
  and the socket cannot disagree.
- After a reconnect everything under `["chats"]` is invalidated and refetched;
  missed events are recovered from REST, not replayed (ADR 0007).
- The feed is derived on render: cached history plus outbox entries for the chat,
  turned into rows by `buildFeed`. Nothing derived is stored.
- Signing in or out clears the whole cache, so no data crosses accounts.

## Consequences

- There is no store to wire up or reset; tests render the app with a fresh
  `QueryClient` and mock the network with MSW.
- Every new server-backed feature needs a query key under the right prefix so the
  reconnect refetch covers it, and server events for it need a merge helper.
- Pending messages survive refetches, but not a page reload; persisting the outbox
  would be the next step if that matters.

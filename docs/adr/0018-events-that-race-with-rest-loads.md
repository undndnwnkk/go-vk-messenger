# 0018. Replay events that race with REST loads

Status: accepted (2026-12-24)

## Context

Server events are applied to the query cache in place (ADR 0007). Three timings
lost messages until the next reload:

- An event arrived while a chat query was being refetched. The event changed the
  cache, then the response, read from the database before the event, replaced it.
  Loading an older history page did the same, because it rewrites all pages.
- An event arrived during the first load. There was no cached data to change, so it
  was dropped, and the response did not contain it either.
- A message was created after the first load and before the socket opened for the
  first time. Only reconnects reloaded the data.

## Decision

- `createEventSync` remembers the events that arrive while a `["chats", …]` query is
  fetching and applies them again when that fetch succeeds. An ack counts as an
  event too, so the user's own message is protected in the same way.
- Applying an event twice must be harmless. Messages merge by ID, reactions and mute
  compare versions, read positions only grow, and the unread counter of each
  cached chat skips messages it has already counted.
- Every socket open reloads the chats, not only a reconnect. `reloadChats` cancels
  running requests first, because `invalidateQueries` does not restart a first load
  that is still in flight.

Refetching after every event would also be correct, but costs a history request per
message in a busy chat.

## Consequences

- New event handlers have to stay idempotent.
- Opening the app can load the chats twice when REST wins the race against the
  handshake.

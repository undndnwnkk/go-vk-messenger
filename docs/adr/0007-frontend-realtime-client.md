# 0007. Frontend realtime client and send queue

Status: accepted (2026-12-04)

## Context

The chat window sends messages over the WebSocket (`send_message` → `message_ack`)
and applies server events to cached REST data. The server has no offline event
queue, so a client that was disconnected must reload what it has cached. The
design asks for optimistic `sending` / `sent` / `failed` states and a
"Reconnecting…" banner during which the composer keeps working.

## Decision

- `src/realtime/RealtimeClient.ts` is plain TypeScript with no React. It owns the
  socket, status (`connecting`, `open`, `reconnecting`, `stopped`), reconnects with
  exponential backoff and equal jitter (half the ceiling plus a random half; 1 s
  base, 30 s cap, reset after a successful open), pings every 25 s and drops the
  socket when 10 s pass without any frame. The socket factory, random source and
  timings are injectable so unit tests use a fake socket and fake timers.
- The provider follows the browser's network events: `offline` drops the socket
  at once, so the banner shows and new messages wait in the queue instead of
  going into a dead socket until the ping timeout; `online` skips the remaining
  backoff and reconnects right away.
- Every send carries a `client_message_id` (ADR 0008): the outbox entry's random
  ID. Acks and errors are matched to sends by that ID; frames without one fall
  back to FIFO order. Sends waiting for an ack are rejected with `connection_lost`
  when the socket drops.
- `src/realtime/Outbox.ts` holds unsent messages and drives the UI states. Messages
  written while offline are queued and sent in order once connected. A server error
  marks a message `failed`; Retry sends it again with the same ID and Discard drops
  it. A message whose ack was lost goes back to the queue and is resent with the
  same ID after reconnecting; the server returns the copy it already saved, so the
  message never appears twice.
- Server events update the TanStack Query cache in place (`src/api/cache.ts`):
  messages are inserted or merged by id, deletions are final, the newer `edited_at`
  wins, reactions and mute keep the higher version. The chat list gets the new
  preview, unread count and order without a refetch when the sender's name is known
  (self, direct peer, or the cached member list); otherwise the list is refetched.
- After a reconnect every `["chats", …]` query is invalidated, which refetches the
  list, open chat details, members and every loaded history page.
- Pending messages live in the outbox, not in the query cache, so a refetch can
  never drop them; the feed renders cached history followed by pending entries.

## Consequences

- Resends are always safe, so the client needs no history matching after a
  reconnect.
- A replayed send triggers a second `message_created` for the same ID; the cache
  merges messages by ID, so nothing is duplicated.

## Update (2026-12-24)

Browsers hide the HTTP status of a failed WebSocket handshake, so an expired token
looked like a network problem and the client showed "Reconnecting…" forever. When a
socket closes before it ever opened, `AuthProvider` now refetches `/me`. A 401
signs the user out (ADR 0005); any other result leaves the backoff running. A new
refused attempt does not cancel a `/me` request that is still running.

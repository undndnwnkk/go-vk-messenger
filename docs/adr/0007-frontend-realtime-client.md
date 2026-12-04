# 0007. Frontend realtime client and send queue

Status: accepted (2026-12-04)

## Context

The chat window sends messages over the WebSocket (`send_message` → `message_ack`)
and applies server events to cached REST data. The protocol has no client message
id: an ack or an error does not say which `send_message` it answers. The server has
no offline event queue, so a client that was disconnected must reload what it has
cached. The design asks for optimistic `sending` / `sent` / `failed` states and a
"Reconnecting…" banner during which the composer keeps working.

## Decision

- `src/realtime/RealtimeClient.ts` is plain TypeScript with no React. It owns the
  socket, status (`connecting`, `open`, `reconnecting`, `stopped`), reconnects with
  exponential backoff and equal jitter (half the ceiling plus a random half; 1 s
  base, 30 s cap, reset after a successful open), pings every 25 s and drops the
  socket when 10 s pass without any frame. The socket factory, random source and
  timings are injectable so unit tests use a fake socket and fake timers.
- Acks are matched to sends in FIFO order. The server reads one frame at a time
  per connection and answers each `send_message` with exactly one `message_ack` or
  `error`, and the client only sends `ping` besides `send_message`, so the order is
  reliable. Sends waiting for an ack are rejected with `connection_lost` when the
  socket drops.
- `src/realtime/Outbox.ts` holds unsent messages and drives the UI states. Messages
  written while offline are queued and sent in order once connected. A server error
  marks a message `failed`; Retry queues it again. A message whose ack was lost is
  kept as `sending`; after reconnecting, the outbox reloads that chat's history and
  treats the message as delivered if an own message with the same text and a newer
  id than the history had at send time exists, otherwise it sends it again. Queued
  messages wait until this check finishes so order is kept.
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

- If a lost-ack message was saved and more than one page of newer messages arrived
  before the reconnect, it may be sent twice. A `client_message_id` echoed by the
  server would make this exact; it needs a protocol change.
- Two identical texts sent back to back with lost acks are matched to the two
  oldest matching saved messages, which is the expected outcome.

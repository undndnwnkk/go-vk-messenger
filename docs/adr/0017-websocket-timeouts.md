# 0017. WebSocket pings and event timeouts

Status: accepted (2026-12-24)

## Context

After the upgrade no HTTP server timeout applies to a WebSocket. A peer that
vanished without closing TCP (laptop lid, lost mobile network) stayed in the hub
with its goroutines until the kernel gave up on the connection. A `send_message`
blocked in the database had no deadline either, and because events are handled in
the read loop, the server did not even notice that the client had left.

The web client pings the server every 25 seconds, but the server cannot rely on
that: the JSON `ping` is optional and other clients may never send it.

## Decision

- The server sends a protocol-level ping every 30 seconds and drops the connection
  when no pong comes within 15 seconds. Browsers answer these pings themselves.
- Handling one event is limited to 10 seconds. The client gets `internal_error`
  with its `client_message_id` and can safely retry (ADR 0008).
- The ping timeout is longer than the event timeout on purpose: pongs are read by
  the same loop that handles events, so a slow but live handler must not look
  like a dead peer.
- Internal errors of WebSocket sends are logged, as REST errors already were.

## Consequences

- A dead peer is removed after at most 45 seconds.
- The ping also bounds a write to a peer that stopped reading, because it waits
  for the same write lock.

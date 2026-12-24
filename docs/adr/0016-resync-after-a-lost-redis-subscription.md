# 0016. Close local WebSockets after a lost Redis subscription

Status: accepted (2026-12-24)

## Context

Replicas exchange events through Redis Pub/Sub, which delivers at most once. When
a replica loses its subscription connection, go-redis reconnects and subscribes
again on its own, but everything published in between is gone. The publishing
replica sees no error, and the clients of the affected replica keep an open
socket, so nothing tells them to reload history. They miss messages until the
next refetch.

## Decision

- `RedisRelay` reads `ChannelWithSubscriptions`. `NewRedisRelay` consumes the first
  confirmation, so a later `subscribe` confirmation means the subscription was lost
  and restored.
- The replica then closes its local WebSockets with 1012 (service restart). Clients
  already reload their data after a reconnect (ADR 0007), so no new event type is
  needed and non-browser clients get the same signal.

Options considered: a `resync` event (needs support in every client), Redis Streams
with a stored offset (replays missed events, but adds trimming and per-replica
state), a transactional outbox (much larger change).

## Consequences

- A Redis restart makes all clients reconnect. The web client spreads this with
  backoff and jitter.
- An event is still lost if the publishing replica cannot reach Redis while the
  others can. That is counted in `messenger_redis_publish_errors_total`.

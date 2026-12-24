# Architecture decision records

One short file per decision that is not obvious from the code: the context, what
was decided and what it costs. Newer records can review or extend older ones.

| ADR | Decision |
| --- | --- |
| [0001](0001-cors-exact-origin-allowlist.md) | CORS: exact-origin allowlist, no credentials |
| [0002](0002-websocket-auth-via-subprotocol.md) | WebSocket auth: JWT in a `bearer.<JWT>` subprotocol |
| [0003](0003-frontend-design-tokens.md) | Frontend design tokens: import the handoff file, map it into Tailwind |
| [0004](0004-frontend-generated-api-client.md) | Frontend API client generated at build time |
| [0005](0005-frontend-access-token-handling.md) | Frontend access token storage and 401 handling |
| [0006](0006-chat-list-summaries-and-user-search.md) | Chat list summaries and user search |
| [0007](0007-frontend-realtime-client.md) | Frontend realtime client and send queue |
| [0008](0008-leaving-groups-and-idempotent-sends.md) | Leaving groups and idempotent message sends |
| [0009](0009-frontend-message-actions.md) | Message actions, search and group info in the web client |
| [0010](0010-frontend-container-and-same-origin-proxy.md) | Frontend container and same-origin proxy |
| [0011](0011-e2e-tests-against-compose.md) | End-to-end tests against the compose stack |
| [0012](0012-ci-pipeline.md) | CI pipeline: path-scoped workflows, image scanning and GHCR |
| [0013](0013-accessibility-and-error-states.md) | Accessibility checks and error states |
| [0014](0014-frontend-state-management.md) | Frontend state management |
| [0015](0015-broadcasts-outlive-the-request.md) | Broadcasts outlive the request that caused them |
| [0016](0016-resync-after-a-lost-redis-subscription.md) | Close local WebSockets after a lost Redis subscription |
| [0017](0017-websocket-timeouts.md) | WebSocket pings and event timeouts |
| [0018](0018-events-that-race-with-rest-loads.md) | Replay events that race with REST loads |
| [0019](0019-login-attempt-limits.md) | Limit login attempts per username and client address |

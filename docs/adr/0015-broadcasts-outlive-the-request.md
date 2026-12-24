# 0015. Broadcasts outlive the request that caused them

Status: accepted (2026-12-24)

## Context

After saving a message the handler loaded the chat members with the request
context and through the access check of the sender. If the sender's connection
dropped after the commit, the context was cancelled, the member query failed and
nobody got `message_created`. The other members saw the message only after their
next refetch. The same happened to edits, deletions, reactions and read
positions, and to a sender who was removed from the chat right after the insert.

## Decision

- `MessageNotifier` detaches from the caller with `context.WithoutCancel` and sets
  its own 5 second timeout. Request values stay available, cancellation does not
  propagate.
- Recipients come from `ChatService.ListRecipients`, which has no access check.
  The write already checked access; the event goes to whoever is a member now.
- The saving query still uses the request context, so work that nobody waits for
  is cancelled before the commit.

## Consequences

- A handler can run up to 5 seconds longer after its client is gone.
- A process that dies between the commit and the broadcast still loses the event.
  Closing that gap needs a transactional outbox; clients recover by reloading
  history after a reconnect.

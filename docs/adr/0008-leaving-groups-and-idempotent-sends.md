# 0008. Leaving groups and idempotent message sends

Status: accepted (2026-12-04)

## Context

The group info design has "Leave group", an Owner badge and per-member actions
that are hidden for the owner. The API refused `DELETE /members/{self}` with
`cannot_remove_self` and had no notion of an owner beyond `chats.created_by`.

`send_message` had no correlation key. A client that lost its connection before
the ack could not tell whether the message was saved, and the web client had to
guess by comparing text in the reloaded history (ADR 0007).

## Decision

- `DELETE /chats/{chatID}/members/{userID}` with your own ID leaves the group.
  Any member can leave; direct chats still return `cannot_modify_direct`. The
  delete and the successor check run in one transaction that locks the chat row:
  when the last admin leaves, the earliest-joined remaining member becomes admin,
  so a group with members always has an admin.
- The owner is `chats.created_by`; no new role was added. Admins cannot remove the
  owner (`403 cannot_remove_owner`), but the owner may leave like anyone else.
  The UI shows "Owner" only while that user is still a member.
- Messages get an optional `client_message_id` (1 to 64 of `[A-Za-z0-9_-]`), unique
  per sender through a partial unique index. A send with an ID that already exists
  for that sender returns the saved message instead of inserting, before the rate
  limiter, so a retry is never rejected as `rate_limited`. Two concurrent sends
  with the same ID are resolved by the unique index. Reusing an ID in another chat
  is `409 client_message_id_conflict`.
- The WebSocket echoes the ID in `message_ack.data.client_message_id` and as a
  top-level `client_message_id` on the `error` for that send, so clients match
  replies by ID instead of by order.

## Consequences

- A replayed send broadcasts `message_created` again for the same message ID.
  Clients already merge messages by ID, so this is harmless and keeps the handler
  simple.
- `cannot_remove_self` is gone from the API.

## Update (2026-12-24)

- A replay is answered only after the same access check as a new send. Before, a
  removed member could repeat an old `client_message_id` and get the saved message
  with its current reactions and the current text of the message it replied to,
  including edits made after the removal.
- Sending, editing, deleting and reacting check membership in the statement (or
  transaction) that writes, with `FOR KEY SHARE` on the member row. A separate
  check followed by a write let a member who was removed in between still write.
  Removing the member takes a conflicting lock, so one of the two waits. Read
  updates do not conflict; a mute of the same member waits for the write.
- `LeaveGroup` locks the chat row with `FOR NO KEY UPDATE` instead of `FOR UPDATE`.
  Inserting a message takes `FOR KEY SHARE` on the chat for its foreign key, and
  with `FOR UPDATE` a user sending and leaving at the same time could deadlock.
- Adding, removing and leaving run in the same kind of transaction: lock the chat
  row, change the member, promote a successor if no admin is left. Removing a
  member did not take the lock before. If it ran while the last admin was leaving,
  it could delete the successor who had just been promoted, and the group stayed
  without an admin. Adding someone to a group that was becoming empty had the same
  result.

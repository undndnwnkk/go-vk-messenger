# 0009. Message actions, search and group info in the web client

Status: accepted (2026-12-04)

## Context

Step 4 adds reply, edit, delete, reactions, in-chat search, group info with
member management and read receipts. A few details in the design handoff do not
match the API or leave room for choice.

## Decision

- Reactions use the six types the API accepts (`like`, `heart`, `laugh`, `wow`,
  `sad`, `angry`, shown as 👍 ❤️ 😂 😮 😢 😠) instead of the design's sample row,
  which included emoji the backend rejects.
- One menu serves every input: right-click, long-press on touch, the hover
  "Message actions" button, and Enter, the ContextMenu key or Shift+F10 on a
  focused message. It is a popover on desktop and a bottom sheet under 760px, with
  the quick reactions inside the same `role="menu"` so arrow keys reach them.
- Deleting a message and removing or leaving a group ask for confirmation in an
  `alertdialog`; these actions cannot be undone.
- Edit and reply reuse the composer with a context strip. Unchanged edits close
  without a request, Escape cancels, and ArrowUp in an empty composer edits your
  last message.
- Search calls `GET /messages/search`, numbers matches from the newest, and
  "Next match" moves to older ones. When a match is outside the loaded history,
  the feed loads older pages until the match is present, then scrolls to it.
- Read receipts come from the member list's `last_read_message_id` plus
  `read_updated` events: an own message shows a double check when another member
  has read it, with "Read by …" names in groups.
- The owner badge and the "cannot manage" rule use `created_by` (ADR 0008).
- The feed is an ordered list of focusable `article`s with a roving tab stop;
  ArrowUp/ArrowDown/Home/End move between messages, Escape returns to the
  composer, and new incoming messages are announced through a polite live region.
  The chat list supports the same arrow keys between rows.

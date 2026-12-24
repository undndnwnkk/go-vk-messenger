import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";

import type { ChatMember, Message } from "../../api/types";
import { writeToken } from "../../auth/tokenStore";
import type { RealtimeOverrides } from "../../realtime/RealtimeProvider";
import { alice, bob, makeChat, makeMessage, me } from "../../test/fixtures";
import { mockChatApi } from "../../test/chatApi";
import { apiUrl } from "../../test/http";
import { realtimeServer } from "../../test/realtime";
import { renderApp } from "../../test/renderApp";
import { server } from "../../test/server";

const direct = makeChat({
  id: "88888888-8888-4888-8888-888888888888",
  type: "direct",
  peer: bob,
  last_read_message_id: 12,
});

function feed() {
  return screen.getByRole("list", { name: "Messages" });
}

async function openDirectChat(messages: Message[] = [], realtime?: RealtimeOverrides) {
  mockChatApi(direct, () => ({ messages }));
  const view = renderApp(`/chats/${direct.id}`, realtime);
  await screen.findByRole("heading", { name: "bob" });
  await waitFor(() => {
    expect(realtimeServer.clients.size).toBe(1);
  });
  return view;
}

beforeEach(() => {
  writeToken("valid-jwt", true);
});

test("sending shows the message as sending until the server acknowledges it", async () => {
  const user = userEvent.setup();
  realtimeServer.autoAck = false;
  await openDirectChat([makeMessage({ id: 12, chat_id: direct.id, sender_id: bob.id })]);

  const input = screen.getByRole("textbox", { name: "Message" });
  const send = screen.getByRole("button", { name: "Send message" });
  expect(send).toBeDisabled();
  await user.type(input, "  Hi Bob  ");
  await user.click(send);

  expect(input).toHaveValue("");
  const pending = await within(feed()).findByText("Hi Bob");
  expect(within(pending.closest("li") as HTMLElement).getByText("Sending")).toBeInTheDocument();
  expect(realtimeServer.sentMessages()).toEqual([
    { chat_id: direct.id, content: "Hi Bob", reply_to_message_id: null },
  ]);

  realtimeServer.releaseHeld((frame) => realtimeServer.ackEvent(frame));

  await waitFor(() => {
    expect(within(feed()).getByText("Sent")).toBeInTheDocument();
  });
  expect(within(feed()).getAllByText("Hi Bob")).toHaveLength(1);
  expect(within(feed()).queryByText("Sending")).not.toBeInTheDocument();
});

test("Enter sends and Shift+Enter adds a new line", async () => {
  const user = userEvent.setup();
  await openDirectChat();

  const input = screen.getByRole("textbox", { name: "Message" });
  await user.type(input, "line one{Shift>}{Enter}{/Shift}line two{Enter}");

  await waitFor(() => {
    expect(realtimeServer.sentMessages()).toEqual([
      { chat_id: direct.id, content: "line one\nline two", reply_to_message_id: null },
    ]);
  });
  expect(input).toHaveValue("");
});

test("a rejected message shows Not sent and Retry sends it again", async () => {
  const user = userEvent.setup();
  realtimeServer.autoAck = false;
  await openDirectChat();

  await user.type(screen.getByRole("textbox", { name: "Message" }), "Too fast{Enter}");
  await waitFor(() => {
    expect(realtimeServer.sentMessages()).toHaveLength(1);
  });
  realtimeServer.releaseHeld((frame) =>
    realtimeServer.errorEvent(frame, "rate_limited", "too many messages"),
  );

  expect(await within(feed()).findByText("Not sent")).toBeInTheDocument();
  realtimeServer.autoAck = true;
  await user.click(within(feed()).getByRole("button", { name: "Retry" }));

  await waitFor(() => {
    expect(within(feed()).getByText("Sent")).toBeInTheDocument();
  });
  expect(within(feed()).queryByText("Not sent")).not.toBeInTheDocument();
  expect(realtimeServer.sentMessages()).toHaveLength(2);
});

test("incoming messages appear live and the chat is marked read", async () => {
  let readBody: unknown = null;
  await openDirectChat([makeMessage({ id: 12, chat_id: direct.id, sender_id: bob.id })]);
  server.use(
    http.post(apiUrl("/api/v1/chats/:id/read"), async ({ request }) => {
      readBody = await request.json();
      return HttpResponse.json({ chat_id: direct.id, user_id: me.id, last_read_message_id: 13 });
    }),
  );

  realtimeServer.push({
    type: "message_created",
    data: makeMessage({ id: 13, chat_id: direct.id, sender_id: bob.id, content: "Are you there?" }),
  });

  expect(await within(feed()).findByText("Are you there?")).toBeInTheDocument();
  await waitFor(() => {
    expect(readBody).toEqual({ message_id: 13 });
  });
  const row = await screen.findByRole("link", { name: /bob/ });
  expect(within(row).getByText("Are you there?")).toBeInTheDocument();
});

test("edits, deletions and reactions update the feed in place", async () => {
  await openDirectChat([
    makeMessage({ id: 12, chat_id: direct.id, sender_id: bob.id, content: "Original" }),
    makeMessage({ id: 11, chat_id: direct.id, sender_id: bob.id, content: "Doomed" }),
  ]);
  await within(feed()).findByText("Original");

  realtimeServer.push({
    type: "message_edited",
    data: makeMessage({
      id: 12,
      chat_id: direct.id,
      sender_id: bob.id,
      content: "Corrected",
      edited: true,
      edited_at: new Date().toISOString(),
    }),
  });
  realtimeServer.push({
    type: "message_deleted",
    data: makeMessage({
      id: 11,
      chat_id: direct.id,
      sender_id: bob.id,
      content: "",
      deleted: true,
    }),
  });
  realtimeServer.push({
    type: "reactions_updated",
    data: {
      chat_id: direct.id,
      message_id: 12,
      reactions_version: 1,
      reactions: [{ reaction: "like", count: 2, user_ids: [me.id, bob.id] }],
    },
  });

  expect(await within(feed()).findByText("Corrected")).toBeInTheDocument();
  expect(within(feed()).getByText("edited")).toBeInTheDocument();
  expect(within(feed()).getByText("This message was deleted")).toBeInTheDocument();
  expect(within(feed()).queryByText("Doomed")).not.toBeInTheDocument();
  const reactions = await within(feed()).findByRole("list", { name: "Reactions" });
  expect(
    within(reactions).getByRole("button", { name: "👍 2", pressed: true }),
  ).toBeInTheDocument();
});

test("a dropped connection shows the banner, keeps the composer and catches up", async () => {
  const user = userEvent.setup();
  let history = [makeMessage({ id: 12, chat_id: direct.id, sender_id: bob.id, content: "Before" })];
  mockChatApi(direct, () => ({
    messages: [
      ...realtimeServer.sentFrames().map((frame) => realtimeServer.message(frame)),
      ...history,
    ],
  }));
  renderApp(`/chats/${direct.id}`, { backoff: { baseMs: 600, maxMs: 600 } });
  await within(await screen.findByRole("list", { name: "Messages" })).findByText("Before");
  await waitFor(() => {
    expect(realtimeServer.clients.size).toBe(1);
  });

  history = [
    makeMessage({ id: 13, chat_id: direct.id, sender_id: bob.id, content: "Missed while away" }),
    ...history,
  ];
  realtimeServer.dropAll();

  expect(
    await screen.findByText("Reconnecting… Messages will send when you are back online."),
  ).toBeInTheDocument();
  const input = screen.getByRole("textbox", { name: "Message" });
  expect(input).toBeEnabled();
  await user.type(input, "Queued{Enter}");

  await waitFor(() => {
    expect(realtimeServer.connections).toBe(2);
  });
  await waitFor(() => {
    expect(screen.queryByText(/Reconnecting/)).not.toBeInTheDocument();
  });
  expect(await within(feed()).findByText("Missed while away")).toBeInTheDocument();
  await waitFor(() => {
    expect(realtimeServer.sentMessages()).toEqual([
      { chat_id: direct.id, content: "Queued", reply_to_message_id: null },
    ]);
  });
  await waitFor(() => {
    expect(within(feed()).getByText("Sent")).toBeInTheDocument();
  });
});

test("a message whose ack was lost is resent with the same id and shown once", async () => {
  const user = userEvent.setup();
  let history: Message[] = [];
  mockChatApi(direct, () => ({ messages: history }));
  realtimeServer.autoAck = false;
  renderApp(`/chats/${direct.id}`);
  await screen.findByText(/No messages yet/);
  await waitFor(() => {
    expect(realtimeServer.clients.size).toBe(1);
  });

  await user.type(screen.getByRole("textbox", { name: "Message" }), "Saved anyway{Enter}");
  await waitFor(() => {
    expect(realtimeServer.sentFrames()).toHaveLength(1);
  });
  const [frame] = realtimeServer.sentFrames();
  if (frame === undefined) {
    throw new Error("no frame");
  }
  history = [realtimeServer.saveWithoutAck(frame)];
  realtimeServer.autoAck = true;
  realtimeServer.dropAll();

  await waitFor(() => {
    expect(realtimeServer.connections).toBe(2);
  });
  await waitFor(() => {
    expect(within(feed()).getByText("Sent")).toBeInTheDocument();
  });
  expect(within(feed()).getAllByText("Saved anyway")).toHaveLength(1);
  const ids = realtimeServer.sentFrames().map((sent) => sent.data.client_message_id);
  expect(ids).toHaveLength(2);
  expect(new Set(ids).size).toBe(1);
});

test("older messages load from the cursor", async () => {
  const user = userEvent.setup();
  const cursors: (string | null)[] = [];
  mockChatApi(direct, () => ({ messages: [] }));
  server.use(
    http.get(apiUrl("/api/v1/chats/:id/messages"), ({ request }) => {
      const before = new URL(request.url).searchParams.get("before_id");
      cursors.push(before);
      if (before === null) {
        return HttpResponse.json({
          messages: [makeMessage({ id: 60, chat_id: direct.id, content: "Newest" })],
          next_cursor: 60,
        });
      }
      return HttpResponse.json({
        messages: [makeMessage({ id: 59, chat_id: direct.id, content: "Oldest" })],
      });
    }),
  );
  renderApp(`/chats/${direct.id}`);

  await screen.findByText("Newest");
  await user.click(screen.getByRole("button", { name: "Load older messages" }));

  expect(await screen.findByText("Oldest")).toBeInTheDocument();
  expect(cursors).toEqual([null, "60"]);
  expect(screen.queryByRole("button", { name: "Load older messages" })).not.toBeInTheDocument();
  const items = within(feed()).getAllByText(/Newest|Oldest/);
  expect(items.map((item) => item.textContent)).toEqual(["Oldest", "Newest"]);
});

test("group messages show sender names from the member list", async () => {
  const group = makeChat({
    id: "99999999-9999-4999-8999-999999999999",
    type: "group",
    title: "Team",
  });
  const members: ChatMember[] = [me, alice, bob].map((person, index) => ({
    chat_id: group.id,
    user_id: person.id,
    username: person.username,
    role: index === 0 ? "admin" : "member",
    joined_at: "2026-12-01T09:00:00Z",
  }));
  mockChatApi(group, () => ({
    messages: [
      makeMessage({ id: 3, chat_id: group.id, sender_id: bob.id, content: "From bob" }),
      makeMessage({ id: 2, chat_id: group.id, sender_id: alice.id, content: "Second from alice" }),
      makeMessage({ id: 1, chat_id: group.id, sender_id: alice.id, content: "First from alice" }),
    ],
  }));
  server.use(http.get(apiUrl("/api/v1/chats/:id/members"), () => HttpResponse.json(members)));
  renderApp(`/chats/${group.id}`);

  expect(await screen.findByText("3 members")).toBeInTheDocument();
  await within(feed()).findByText("alice");
  expect(within(feed()).getAllByText("alice")).toHaveLength(1);
  expect(within(feed()).getByText("bob")).toBeInTheDocument();
});

test("losing the network drops the socket at once and reconnects when it is back", async () => {
  await openDirectChat([], { backoff: { baseMs: 60_000, maxMs: 60_000 } });

  window.dispatchEvent(new Event("offline"));

  expect(
    await screen.findByText("Reconnecting… Messages will send when you are back online."),
  ).toBeInTheDocument();

  window.dispatchEvent(new Event("online"));

  await waitFor(() => {
    expect(realtimeServer.connections).toBe(2);
  });
  await waitFor(() => {
    expect(screen.queryByText(/Reconnecting/)).not.toBeInTheDocument();
  });
});

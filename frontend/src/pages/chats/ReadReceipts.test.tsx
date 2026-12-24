import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";

import { writeToken } from "../../auth/tokenStore";
import { member, mockChatApi } from "../../test/chatApi";
import { alice, bob, makeChat, makeMessage, me } from "../../test/fixtures";
import { apiUrl } from "../../test/http";
import { realtimeServer } from "../../test/realtime";
import { renderApp } from "../../test/renderApp";
import { server } from "../../test/server";

const direct = makeChat({
  id: "12121212-1212-4121-8121-121212121212",
  type: "direct",
  peer: bob,
  last_read_message_id: 21,
});

function feed() {
  return screen.getByRole("list", { name: "Messages" });
}

function articleOf(node: HTMLElement): HTMLElement {
  const article = node.closest("article");
  if (article === null) {
    throw new Error("message is not inside an article");
  }
  return article;
}

beforeEach(() => {
  writeToken("valid-jwt", true);
});

test("own messages show Read once the peer has read them, live", async () => {
  mockChatApi(
    direct,
    () => ({
      messages: [
        makeMessage({ id: 21, chat_id: direct.id, sender_id: me.id, content: "Second" }),
        makeMessage({ id: 20, chat_id: direct.id, sender_id: me.id, content: "First" }),
      ],
    }),
    () => [member(direct, me), member(direct, bob, { last_read_message_id: 20 })],
  );
  renderApp(`/chats/${direct.id}`);
  await within(await screen.findByRole("list", { name: "Messages" })).findByText("Second");

  const first = articleOf(within(feed()).getByText("First"));
  const second = articleOf(within(feed()).getByText("Second"));
  await waitFor(() => {
    expect(within(first).getByText("Read")).toBeInTheDocument();
  });
  expect(within(second).getByText("Sent")).toBeInTheDocument();

  await waitFor(() => {
    expect(realtimeServer.clients.size).toBe(1);
  });
  realtimeServer.push({
    type: "read_updated",
    data: { chat_id: direct.id, user_id: bob.id, last_read_message_id: 21 },
  });

  await waitFor(() => {
    expect(within(second).getByText("Read")).toBeInTheDocument();
  });
});

test("group messages say who has read them", async () => {
  const group = makeChat({
    id: "13131313-1313-4131-8131-131313131313",
    type: "group",
    title: "Team",
  });
  mockChatApi(
    group,
    () => ({
      messages: [makeMessage({ id: 5, chat_id: group.id, sender_id: me.id, content: "Agenda" })],
    }),
    () => [
      member(group, me, { role: "admin" }),
      member(group, alice, { last_read_message_id: 5 }),
      member(group, bob, { last_read_message_id: 4 }),
    ],
  );
  renderApp(`/chats/${group.id}`);
  const agenda = await within(await screen.findByRole("list", { name: "Messages" })).findByText(
    "Agenda",
  );

  const article = articleOf(agenda);
  await waitFor(() => {
    expect(within(article).getByText("Read by alice")).toBeInTheDocument();
  });
  expect(within(article).getByTitle("Read by alice")).toBeInTheDocument();
});

test("the chat list supports arrow key navigation", async () => {
  const user = userEvent.setup();
  const chats = ["One", "Two", "Three"].map((title, index) =>
    makeChat({
      id: `0000000${index.toString()}-0000-4000-8000-000000000000`,
      type: "group",
      title,
    }),
  );
  server.use(
    http.get(apiUrl("/api/v1/me"), () => HttpResponse.json(me)),
    http.get(apiUrl("/api/v1/chats"), () => HttpResponse.json(chats)),
  );
  renderApp("/chats");

  const one = await screen.findByRole("link", { name: /One/ });
  const two = screen.getByRole("link", { name: /Two/ });
  const three = screen.getByRole("link", { name: /Three/ });
  one.focus();
  await user.keyboard("{ArrowDown}");
  expect(two).toHaveFocus();
  await user.keyboard("{End}");
  expect(three).toHaveFocus();
  await user.keyboard("{ArrowDown}");
  expect(three).toHaveFocus();
  await user.keyboard("{Home}");
  expect(one).toHaveFocus();
  await user.keyboard("{ArrowUp}");
  expect(one).toHaveFocus();
});

test("incoming messages are announced to screen readers", async () => {
  mockChatApi(
    direct,
    () => ({ messages: [] }),
    () => [member(direct, me), member(direct, bob)],
  );
  renderApp(`/chats/${direct.id}`);
  await screen.findByRole("heading", { name: "bob" });
  await waitFor(() => {
    expect(realtimeServer.clients.size).toBe(1);
  });

  realtimeServer.push({
    type: "message_created",
    data: makeMessage({ id: 30, chat_id: direct.id, sender_id: bob.id, content: "Ping" }),
  });

  expect(await screen.findByText("New message from bob: Ping")).toBeInTheDocument();
});

import { act, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";

import type { Message } from "../api/types";
import { writeToken } from "../auth/tokenStore";
import { mockChatApi, type HistoryPage } from "../test/chatApi";
import { bob, makeChat, makeMessage } from "../test/fixtures";
import { apiUrl } from "../test/http";
import { realtimeServer } from "../test/realtime";
import { renderApp } from "../test/renderApp";
import { server } from "../test/server";
import type { SocketHandlers } from "./RealtimeClient";

const chat = makeChat({
  id: "88888888-8888-4888-8888-888888888888",
  type: "direct",
  peer: bob,
  last_read_message_id: 12,
});

function fromBob(id: number, content: string): Message {
  return makeMessage({ id, chat_id: chat.id, sender_id: bob.id, content });
}

const fresh = fromBob(13, "Fresh");

function holdHistory(respond: (request: Request) => HistoryPage) {
  let release: () => void = () => undefined;
  const released = new Promise<void>((resolve) => {
    release = resolve;
  });
  const state = {
    requests: 0,
    release: () => {
      release();
    },
  };
  server.use(
    http.get(apiUrl("/api/v1/chats/:id/messages"), async ({ request }) => {
      state.requests += 1;
      const snapshot = respond(request);
      await released;
      return HttpResponse.json(snapshot);
    }),
  );
  return state;
}

function feed() {
  return within(screen.getByRole("list", { name: "Messages" }));
}

async function feedText(text: string) {
  await waitFor(() => {
    expect(feed().getByText(text)).toBeInTheDocument();
  });
}

async function socketOpen() {
  await waitFor(() => {
    expect(realtimeServer.clients.size).toBe(1);
  });
}

beforeEach(() => {
  writeToken("valid-jwt", true);
});

test("a message that arrives during a history reload survives the older response", async () => {
  mockChatApi(chat, () => ({ messages: [fromBob(12, "Before reload")] }));
  const { queryClient } = renderApp(`/chats/${chat.id}`);
  await feedText("Before reload");
  await socketOpen();

  const history = holdHistory(() => ({ messages: [fromBob(12, "After reload")] }));
  act(() => {
    void queryClient.invalidateQueries({ queryKey: ["chats", chat.id, "messages"] });
  });
  await waitFor(() => {
    expect(history.requests).toBe(1);
  });
  realtimeServer.push({ type: "message_created", data: fresh });
  await feed().findByText("Fresh");
  history.release();

  await feedText("After reload");
  expect(feed().getByText("Fresh")).toBeInTheDocument();
});

test("an own message acknowledged during a history reload survives the older response", async () => {
  const user = userEvent.setup();
  mockChatApi(chat, () => ({ messages: [fromBob(12, "Before reload")] }));
  const { queryClient } = renderApp(`/chats/${chat.id}`);
  await feedText("Before reload");
  await socketOpen();

  const history = holdHistory(() => ({ messages: [fromBob(12, "After reload")] }));
  act(() => {
    void queryClient.invalidateQueries({ queryKey: ["chats", chat.id, "messages"] });
  });
  await waitFor(() => {
    expect(history.requests).toBe(1);
  });
  await user.type(screen.getByRole("textbox", { name: "Message" }), "Mine{Enter}");
  await feed().findByText("Sent");
  history.release();

  await feedText("After reload");
  expect(feed().getByText("Mine")).toBeInTheDocument();
});

test("a message that arrives during the first load is shown with the history", async () => {
  mockChatApi(chat, () => ({ messages: [] }));
  const { router } = renderApp("/chats");
  await socketOpen();
  const history = holdHistory(() => ({ messages: [fromBob(12, "History")] }));
  await act(() => router.navigate(`/chats/${chat.id}`));
  await waitFor(() => {
    expect(history.requests).toBe(1);
  });
  realtimeServer.push({ type: "message_created", data: fresh });
  await screen.findAllByText("Fresh");
  history.release();

  await feedText("History");
  expect(feed().getByText("Fresh")).toBeInTheDocument();
});

test("a message that arrives while older history loads stays in the feed", async () => {
  mockChatApi(chat, () => ({ messages: [fromBob(12, "Recent")], next_cursor: 12 }));
  const { queryClient } = renderApp(`/chats/${chat.id}`);
  await feedText("Recent");
  await socketOpen();

  const history = holdHistory(() => ({ messages: [fromBob(11, "Older")] }));
  act(() => {
    screen.getByRole("button", { name: "Load older messages" }).click();
  });
  await waitFor(() => {
    expect(history.requests).toBe(1);
  });
  realtimeServer.push({ type: "message_created", data: fresh });
  await feed().findByText("Fresh");
  history.release();

  await feedText("Older");
  expect(feed().getByText("Fresh")).toBeInTheDocument();
  expect(queryClient.isFetching({ queryKey: ["chats", chat.id, "messages"] })).toBe(0);
});

test("history loaded before the socket first opened is loaded again", async () => {
  let messages = [fromBob(12, "History")];
  mockChatApi(chat, () => ({ messages }));
  let socket: SocketHandlers | null = null;
  renderApp(`/chats/${chat.id}`, {
    createSocket: (_url, _protocols, handlers) => {
      socket = handlers;
      return { send: () => undefined, close: () => undefined };
    },
  });
  await feedText("History");

  messages = [fresh, ...messages];
  act(() => {
    socket?.onOpen();
  });

  expect(await feed().findByText("Fresh")).toBeInTheDocument();
});

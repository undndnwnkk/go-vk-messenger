import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";

import type { Chat } from "../../api/types";
import { writeToken } from "../../auth/tokenStore";
import { bob, makeChat, makeMessage, me } from "../../test/fixtures";
import { apiError, apiUrl } from "../../test/http";
import { renderApp } from "../../test/renderApp";
import { server } from "../../test/server";

const chat = makeChat({
  id: "88888888-8888-4888-8888-888888888888",
  type: "direct",
  peer: bob,
  unread_count: 2,
});

function useChatApi(current: Chat = chat) {
  server.use(
    http.get(apiUrl("/api/v1/me"), () => HttpResponse.json(me)),
    http.get(apiUrl("/api/v1/chats"), () => HttpResponse.json([current])),
    http.get(apiUrl("/api/v1/chats/:id"), () => HttpResponse.json(current)),
    http.get(apiUrl("/api/v1/chats/:id/messages"), () =>
      HttpResponse.json({
        messages: [
          makeMessage({ id: 12, chat_id: current.id, sender_id: bob.id, content: "Second" }),
          makeMessage({ id: 11, chat_id: current.id, sender_id: me.id, content: "First" }),
        ],
      }),
    ),
    http.post(apiUrl("/api/v1/chats/:id/read"), () =>
      HttpResponse.json({ chat_id: current.id, user_id: me.id, last_read_message_id: 12 }),
    ),
  );
}

beforeEach(() => {
  writeToken("valid-jwt", true);
});

test("opening a chat marks it read up to the newest message", async () => {
  useChatApi();
  let readBody: unknown = null;
  server.use(
    http.post(apiUrl("/api/v1/chats/:id/read"), async ({ request }) => {
      readBody = await request.json();
      return HttpResponse.json({ chat_id: chat.id, user_id: me.id, last_read_message_id: 12 });
    }),
  );
  renderApp(`/chats/${chat.id}`);

  expect(await screen.findByRole("heading", { name: "bob" })).toBeInTheDocument();
  expect(await screen.findByText("Second")).toBeInTheDocument();
  await waitFor(() => {
    expect(readBody).toEqual({ message_id: 12 });
  });
});

test("an unknown chat shows Chat not found with a way back", async () => {
  useChatApi();
  server.use(
    http.get(apiUrl("/api/v1/chats/:id"), () => apiError(404, "chat_not_found", "chat not found")),
    http.get(apiUrl("/api/v1/chats/:id/messages"), () =>
      apiError(404, "chat_not_found", "chat not found"),
    ),
  );
  renderApp(`/chats/${chat.id}`);

  expect(await screen.findByRole("heading", { name: "Chat not found" })).toBeInTheDocument();
  expect(screen.getByRole("link", { name: "Back to chats" })).toHaveAttribute("href", "/chats");
});

test("failed messages show an error and load on retry", async () => {
  useChatApi();
  let calls = 0;
  server.use(
    http.get(apiUrl("/api/v1/chats/:id/messages"), () => {
      calls += 1;
      return calls === 1
        ? apiError(500, "internal_error")
        : HttpResponse.json({
            messages: [makeMessage({ id: 3, chat_id: chat.id, content: "Back online" })],
          });
    }),
  );
  const user = userEvent.setup();
  renderApp(`/chats/${chat.id}`);

  expect(await screen.findByRole("heading", { name: "Messages didn't load" })).toBeInTheDocument();
  await user.click(screen.getByRole("button", { name: "Retry" }));
  expect(await screen.findByText("Back online")).toBeInTheDocument();
});

test("muting and unmuting from the chat menu updates the header and the list", async () => {
  useChatApi();
  const sent: unknown[] = [];
  server.use(
    http.patch(apiUrl("/api/v1/chats/:id/mute"), async ({ request }) => {
      const body = (await request.json()) as { muted: boolean };
      sent.push(body);
      return HttpResponse.json({ chat_id: chat.id, muted: body.muted, mute_version: sent.length });
    }),
  );
  const user = userEvent.setup();
  renderApp(`/chats/${chat.id}`);

  const header = (await screen.findByRole("heading", { name: "bob" })).closest("header");
  if (header === null) {
    throw new Error("chat header not found");
  }
  const list = screen.getByRole("navigation", { name: "Chats" });
  await user.click(within(header).getByRole("button", { name: "More options" }));
  await user.click(screen.getByRole("menuitem", { name: "Mute notifications" }));

  expect(await within(header).findByText("Muted")).toBeInTheDocument();
  expect(await within(list).findByText("Muted")).toBeInTheDocument();

  await user.click(within(header).getByRole("button", { name: "More options" }));
  await user.click(screen.getByRole("menuitem", { name: "Unmute notifications" }));

  await waitFor(() => {
    expect(within(header).queryByText("Muted")).not.toBeInTheDocument();
  });
  expect(within(list).queryByText("Muted")).not.toBeInTheDocument();
  expect(sent).toEqual([{ muted: true }, { muted: false }]);
});

test("a failed mute shows a dismissible error and keeps the chat unmuted", async () => {
  useChatApi();
  server.use(http.patch(apiUrl("/api/v1/chats/:id/mute"), () => apiError(500, "internal_error")));
  const user = userEvent.setup();
  renderApp(`/chats/${chat.id}`);

  await user.click(await screen.findByRole("button", { name: "More options" }));
  await user.click(screen.getByRole("menuitem", { name: "Mute notifications" }));

  const alert = await screen.findByRole("alert");
  expect(alert).toHaveTextContent("Couldn't update notifications.");
  expect(screen.queryByText("Muted")).not.toBeInTheDocument();

  await user.click(within(alert).getByRole("button", { name: "Dismiss" }));
  expect(screen.queryByRole("alert")).not.toBeInTheDocument();
});

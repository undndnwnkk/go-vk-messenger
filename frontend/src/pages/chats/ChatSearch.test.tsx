import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";

import { writeToken } from "../../auth/tokenStore";
import { mockChatApi } from "../../test/chatApi";
import { bob, makeChat, makeMessage, me } from "../../test/fixtures";
import { apiUrl } from "../../test/http";
import { renderApp } from "../../test/renderApp";
import { server } from "../../test/server";

const chat = makeChat({
  id: "66666666-6666-4666-8666-666666666666",
  type: "direct",
  peer: bob,
  last_read_message_id: 30,
});

const newest = makeMessage({
  id: 30,
  chat_id: chat.id,
  sender_id: me.id,
  content: "Writing the rollout notes",
});
const middle = makeMessage({ id: 29, chat_id: chat.id, sender_id: bob.id, content: "Lunch?" });
const oldest = makeMessage({
  id: 10,
  chat_id: chat.id,
  sender_id: bob.id,
  content: "Rollout is at 40%",
});

function feed() {
  return screen.getByRole("list", { name: "Messages" });
}

beforeEach(() => {
  writeToken("valid-jwt", true);
});

function mockHistoryWithOlderPage() {
  const cursors: (string | null)[] = [];
  mockChatApi(chat, () => ({ messages: [] }));
  server.use(
    http.get(apiUrl("/api/v1/chats/:id/messages"), ({ request }) => {
      const before = new URL(request.url).searchParams.get("before_id");
      cursors.push(before);
      return before === null
        ? HttpResponse.json({ messages: [newest, middle], next_cursor: 29 })
        : HttpResponse.json({ messages: [oldest] });
    }),
  );
  return cursors;
}

test("search highlights matches, counts them and loads older pages to reach one", async () => {
  const user = userEvent.setup();
  const cursors = mockHistoryWithOlderPage();
  const queries: string[] = [];
  server.use(
    http.get(apiUrl("/api/v1/chats/:id/messages/search"), ({ request }) => {
      queries.push(new URL(request.url).searchParams.get("q") ?? "");
      return HttpResponse.json([newest, oldest]);
    }),
  );
  renderApp(`/chats/${chat.id}`);
  await within(await screen.findByRole("list", { name: "Messages" })).findByText("Lunch?");

  await user.click(screen.getByRole("button", { name: "Search in conversation" }));
  const input = screen.getByRole("searchbox", { name: "Search in conversation" });
  expect(input).toHaveFocus();
  await user.type(input, "rollout");

  expect(await screen.findByText("1 of 2")).toBeInTheDocument();
  expect(queries.at(-1)).toBe("rollout");
  const current = within(feed()).getByText("rollout", { selector: "mark" });
  expect(current).toHaveClass("bg-hl-current");

  await user.click(screen.getByRole("button", { name: "Next match" }));
  expect(await screen.findByText("2 of 2")).toBeInTheDocument();
  const older = await within(feed()).findByText("Rollout", { selector: "mark" });
  expect(older).toHaveClass("bg-hl-current");
  expect(within(feed()).getByText("rollout", { selector: "mark" })).toHaveClass("bg-hl");
  expect(cursors).toEqual([null, "29"]);

  await user.keyboard("{Shift>}{Enter}{/Shift}");
  expect(screen.getByText("1 of 2")).toBeInTheDocument();
  await user.keyboard("{Enter}{Enter}");
  expect(screen.getByText("1 of 2")).toBeInTheDocument();

  await user.click(screen.getByRole("button", { name: "Close search" }));
  expect(screen.getByRole("heading", { name: "bob" })).toBeInTheDocument();
  expect(within(feed()).queryByText("rollout", { selector: "mark" })).not.toBeInTheDocument();
});

test("a search without matches says so and Escape closes it", async () => {
  const user = userEvent.setup();
  mockChatApi(chat, () => ({ messages: [newest] }));
  server.use(http.get(apiUrl("/api/v1/chats/:id/messages/search"), () => HttpResponse.json([])));
  renderApp(`/chats/${chat.id}`);
  await screen.findByRole("heading", { name: "bob" });

  await user.click(screen.getByRole("button", { name: "Search in conversation" }));
  await user.type(screen.getByRole("searchbox", { name: "Search in conversation" }), "zebra");

  expect(await screen.findByText("No results")).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Next match" })).toBeDisabled();
  await user.keyboard("{Escape}");
  expect(screen.getByRole("button", { name: "Search in conversation" })).toHaveFocus();
  await waitFor(() => {
    expect(
      screen.queryByRole("searchbox", { name: "Search in conversation" }),
    ).not.toBeInTheDocument();
  });
});

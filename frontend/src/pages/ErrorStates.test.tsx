import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";

import { writeToken } from "../auth/tokenStore";
import { mockChatApi } from "../test/chatApi";
import { bob, makeChat, makeMessage, me } from "../test/fixtures";
import { apiError, apiUrl } from "../test/http";
import { renderApp } from "../test/renderApp";
import { server } from "../test/server";

const chat = makeChat({
  id: "77777777-7777-4777-8777-777777777777",
  type: "direct",
  peer: bob,
  last_read_message_id: 3,
});

const newest = makeMessage({ id: 3, chat_id: chat.id, sender_id: bob.id, content: "Newest" });
const middle = makeMessage({ id: 2, chat_id: chat.id, sender_id: me.id, content: "Middle" });
const oldest = makeMessage({ id: 1, chat_id: chat.id, sender_id: bob.id, content: "Oldest" });

function feed() {
  return screen.getByRole("list", { name: "Messages" });
}

beforeEach(() => {
  writeToken("valid-jwt", true);
});

test("a failed older page keeps the conversation and offers to try again", async () => {
  const user = userEvent.setup();
  let olderFails = true;
  mockChatApi(chat, () => ({ messages: [] }));
  server.use(
    http.get(apiUrl("/api/v1/chats/:id/messages"), ({ request }) => {
      if (new URL(request.url).searchParams.get("before_id") === null) {
        return HttpResponse.json({ messages: [newest, middle], next_cursor: 2 });
      }
      return olderFails
        ? apiError(500, "internal_error")
        : HttpResponse.json({ messages: [oldest] });
    }),
  );
  renderApp(`/chats/${chat.id}`);
  await within(await screen.findByRole("list", { name: "Messages" })).findByText("Newest");

  await user.click(screen.getByRole("button", { name: "Load older messages" }));

  const retry = await screen.findByRole("button", {
    name: "Couldn't load older messages. Try again",
  });
  expect(within(feed()).getByText("Newest")).toBeInTheDocument();
  expect(screen.queryByText("Messages didn't load")).not.toBeInTheDocument();

  olderFails = false;
  await user.click(retry);
  expect(await within(feed()).findByText("Oldest")).toBeInTheDocument();
});

test("a failed refresh keeps the chat list and the open chat on screen", async () => {
  const user = userEvent.setup();
  let failing = false;
  mockChatApi(chat, () => ({ messages: [newest, middle] }));
  server.use(
    http.get(apiUrl("/api/v1/chats"), () =>
      failing ? apiError(503, "service_unavailable") : HttpResponse.json([chat]),
    ),
    http.get(apiUrl("/api/v1/chats/:id"), () =>
      failing ? apiError(503, "service_unavailable") : HttpResponse.json(chat),
    ),
    http.get(apiUrl("/api/v1/chats/:id/messages"), () =>
      failing
        ? apiError(503, "service_unavailable")
        : HttpResponse.json({ messages: [newest, middle] }),
    ),
  );
  const view = renderApp(`/chats/${chat.id}`);
  await within(await screen.findByRole("list", { name: "Messages" })).findByText("Newest");

  failing = true;
  await view.queryClient.invalidateQueries({ queryKey: ["chats"] });

  const chats = screen.getByRole("navigation", { name: "Chats" });
  expect(await within(chats).findByRole("alert")).toHaveTextContent("Couldn't refresh chats.");
  expect(within(chats).getByRole("link", { name: /bob/ })).toBeInTheDocument();
  const main = screen.getByRole("region", { name: "Conversation" });
  expect(await within(main).findByRole("alert")).toHaveTextContent("Couldn't refresh this chat.");
  expect(within(feed()).getByText("Newest")).toBeInTheDocument();
  expect(screen.getByRole("textbox", { name: "Message" })).toBeEnabled();

  failing = false;
  await user.click(within(main).getByRole("button", { name: "Retry" }));
  await waitFor(() => {
    expect(within(main).queryByRole("alert")).not.toBeInTheDocument();
  });
  await user.click(within(chats).getByRole("button", { name: "Retry" }));
  await waitFor(() => {
    expect(within(chats).queryByRole("alert")).not.toBeInTheDocument();
  });
});

test("an account that fails to load shows why and can be retried", async () => {
  const user = userEvent.setup();
  let meFails = true;
  server.use(
    http.get(apiUrl("/api/v1/me"), () =>
      meFails ? apiError(503, "service_unavailable") : HttpResponse.json(me),
    ),
    http.get(apiUrl("/api/v1/chats"), () => HttpResponse.json([chat])),
  );
  renderApp("/chats");

  expect(
    await screen.findByRole("heading", { name: "Couldn't load your account" }),
  ).toBeInTheDocument();
  expect(
    screen.getByText("The service is temporarily unavailable. Try again shortly."),
  ).toBeInTheDocument();
  expect(screen.queryByRole("navigation", { name: "Chats" })).not.toBeInTheDocument();

  meFails = false;
  await user.click(screen.getByRole("button", { name: "Try again" }));
  expect(await screen.findByRole("link", { name: /bob/ })).toBeInTheDocument();
});

test("an unexpected crash shows a recovery page instead of a blank screen", async () => {
  vi.spyOn(console, "error").mockImplementation(() => undefined);
  server.use(
    http.get(apiUrl("/api/v1/me"), () => HttpResponse.json(me)),
    http.get(apiUrl("/api/v1/chats"), () => HttpResponse.json({ unexpected: true })),
  );
  renderApp("/chats");

  expect(await screen.findByRole("heading", { name: "Something went wrong" })).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Reload" })).toBeInTheDocument();
  expect(screen.getByRole("link", { name: "Back to chats" })).toHaveAttribute("href", "/chats");
});

test("a crash inside one chat keeps the chat list usable", async () => {
  vi.spyOn(console, "error").mockImplementation(() => undefined);
  mockChatApi(chat, () => ({ messages: [] }));
  server.use(
    http.get(apiUrl("/api/v1/chats/:id/messages"), () =>
      HttpResponse.json({ messages: "not a list" }),
    ),
  );
  renderApp(`/chats/${chat.id}`);

  expect(await screen.findByRole("heading", { name: "Something went wrong" })).toBeInTheDocument();
  expect(
    within(screen.getByRole("navigation", { name: "Chats" })).getByRole("link", { name: /bob/ }),
  ).toBeInTheDocument();
});

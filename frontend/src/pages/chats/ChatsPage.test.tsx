import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { delay, http, HttpResponse } from "msw";

import { API_URL } from "../../api/client";
import type { Chat } from "../../api/types";
import { writeToken } from "../../auth/tokenStore";
import { alice, bob, makeChat, me } from "../../test/fixtures";
import { apiError, apiUrl } from "../../test/http";
import { renderApp } from "../../test/renderApp";
import { server } from "../../test/server";

const now = new Date().toISOString();

const groupChat = makeChat({
  id: "44444444-4444-4444-8444-444444444444",
  type: "group",
  title: "Platform team",
  unread_count: 3,
  last_message: {
    id: 9,
    sender_id: bob.id,
    sender_username: "bob",
    content: "Deploy is green",
    deleted: false,
    created_at: now,
  },
});

const directChat = makeChat({
  id: "55555555-5555-4555-8555-555555555555",
  type: "direct",
  peer: alice,
  muted: true,
  unread_count: 1,
  last_message: {
    id: 8,
    sender_id: alice.id,
    sender_username: "alice",
    content: "",
    deleted: true,
    created_at: now,
  },
});

function useApi(chats: Chat[]) {
  server.use(
    http.get(`${API_URL}/api/v1/me`, () => HttpResponse.json(me)),
    http.get(`${API_URL}/api/v1/chats`, () => HttpResponse.json(chats)),
    http.get(`${API_URL}/api/v1/users/search`, ({ request }) => {
      const q = new URL(request.url).searchParams.get("q") ?? "";
      const people = q === "" ? [bob] : [alice, bob].filter((user) => user.username.startsWith(q));
      return HttpResponse.json(people);
    }),
    http.get(`${API_URL}/api/v1/chats/:id`, ({ params }) =>
      HttpResponse.json(makeChat({ id: String(params.id), type: "direct", peer: alice })),
    ),
    http.get(`${API_URL}/api/v1/chats/:id/messages`, () => HttpResponse.json({ messages: [] })),
  );
}

beforeEach(() => {
  writeToken("valid-jwt", true);
});

test("chat list shows titles, previews, unread and muted state", async () => {
  useApi([groupChat, directChat]);
  renderApp("/chats");

  const list = await screen.findByRole("navigation", { name: "Chats" });
  const rows = await within(list).findAllByRole("link");
  expect(rows.map((row) => row.getAttribute("href"))).toEqual([
    `/chats/${groupChat.id}`,
    `/chats/${directChat.id}`,
  ]);
  const [groupRow, directRow] = rows as [HTMLElement, HTMLElement];
  expect(groupRow).toHaveTextContent("Platform team");
  expect(groupRow).toHaveTextContent("bob: Deploy is green");
  expect(groupRow).toHaveTextContent("Unread messages: 3");
  expect(directRow).toHaveTextContent("alice");
  expect(directRow).toHaveTextContent("Message deleted");
  expect(directRow).toHaveTextContent("Muted");
});

test("starting a direct chat searches people and opens the new chat", async () => {
  useApi([]);
  let createdWith: unknown = null;
  server.use(
    http.post(`${API_URL}/api/v1/chats/direct`, async ({ request }) => {
      createdWith = await request.json();
      return HttpResponse.json(
        makeChat({ id: "66666666-6666-4666-8666-666666666666", type: "direct", peer: alice }),
      );
    }),
  );
  const user = userEvent.setup();
  const { router } = renderApp("/chats");

  await user.click(await screen.findByRole("button", { name: "New chat" }));
  const dialog = await screen.findByRole("dialog", { name: "New chat" });
  expect(await within(dialog).findByText("Contacts")).toBeInTheDocument();
  expect(await within(dialog).findByText("@bob")).toBeInTheDocument();

  const search = within(dialog).getByRole("searchbox", { name: "Search people" });
  expect(search).toHaveFocus();
  await user.type(search, "al");
  await user.click(await within(dialog).findByRole("button", { name: /alice/ }));

  await waitFor(() => {
    expect(router.state.location.pathname).toBe("/chats/66666666-6666-4666-8666-666666666666");
  });
  expect(createdWith).toEqual({ user2_id: alice.id });
  await waitFor(() => {
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });
});

test("creating a group sends the title and selected members", async () => {
  useApi([]);
  let createdWith: unknown = null;
  server.use(
    http.post(`${API_URL}/api/v1/chats/group`, async ({ request }) => {
      createdWith = await request.json();
      return HttpResponse.json(
        makeChat({ id: "77777777-7777-4777-8777-777777777777", type: "group", title: "Q4" }),
        { status: 201 },
      );
    }),
  );
  const user = userEvent.setup();
  const { router } = renderApp("/chats");

  await user.click(await screen.findByRole("button", { name: "Create group" }));
  const dialog = await screen.findByRole("dialog", { name: "New group" });
  const create = within(dialog).getByRole("button", { name: "Create group" });
  expect(create).toBeDisabled();

  const groupName = within(dialog).getByRole("textbox", { name: "Group name" });
  expect(groupName).toHaveFocus();
  await user.type(groupName, "  Q4 ");
  await user.type(within(dialog).getByRole("searchbox", { name: "Add members" }), "a");
  await user.click(await within(dialog).findByRole("checkbox", { name: "Select alice" }));
  expect(within(dialog).getByText("1 member selected")).toBeInTheDocument();
  expect(within(dialog).getByRole("button", { name: "Remove alice" })).toBeInTheDocument();

  await user.click(create);

  await waitFor(() => {
    expect(router.state.location.pathname).toBe("/chats/77777777-7777-4777-8777-777777777777");
  });
  expect(createdWith).toEqual({ title: "Q4", user_ids: [alice.id] });
});

test("shows skeleton rows while loading, then the empty state", async () => {
  useApi([]);
  server.use(
    http.get(apiUrl("/api/v1/chats"), async () => {
      await delay(50);
      return HttpResponse.json([]);
    }),
  );
  renderApp("/chats");

  const list = await screen.findByRole("navigation", { name: "Chats" });
  expect(list).toHaveAttribute("aria-busy", "true");
  expect(await within(list).findByText("No chats yet")).toBeInTheDocument();
  expect(list).toHaveAttribute("aria-busy", "false");
});

test("a failed chat list shows the status and recovers on retry", async () => {
  useApi([]);
  let calls = 0;
  server.use(
    http.get(apiUrl("/api/v1/chats"), () => {
      calls += 1;
      return calls === 1
        ? apiError(503, "service_unavailable", "dependency unavailable")
        : HttpResponse.json([groupChat]);
    }),
  );
  const user = userEvent.setup();
  renderApp("/chats");

  const list = await screen.findByRole("navigation", { name: "Chats" });
  expect(await within(list).findByText("Couldn't load chats")).toBeInTheDocument();
  expect(within(list).getByText("Request failed (503)")).toBeInTheDocument();

  await user.click(within(list).getByRole("button", { name: "Try again" }));

  expect(await within(list).findByRole("link", { name: /Platform team/ })).toBeInTheDocument();
  expect(calls).toBe(2);
});

test("a failed direct chat creation keeps the dialog open with the error", async () => {
  useApi([]);
  server.use(
    http.post(apiUrl("/api/v1/chats/direct"), () =>
      apiError(404, "user_not_found", "target user not found"),
    ),
  );
  const user = userEvent.setup();
  const { router } = renderApp("/chats");

  await user.click(await screen.findByRole("button", { name: "New chat" }));
  const dialog = await screen.findByRole("dialog", { name: "New chat" });
  await user.click(await within(dialog).findByRole("button", { name: /bob/ }));

  expect(await within(dialog).findByRole("alert")).toHaveTextContent(
    "This user doesn't exist anymore.",
  );
  expect(router.state.location.pathname).toBe("/chats");
});

test("a rejected group shows the API error in the dialog", async () => {
  useApi([]);
  server.use(
    http.post(apiUrl("/api/v1/chats/group"), () =>
      apiError(400, "invalid_title", "title must contain 1 to 100 characters after trimming"),
    ),
  );
  const user = userEvent.setup();
  renderApp("/chats");

  await user.click(await screen.findByRole("button", { name: "Create group" }));
  const dialog = await screen.findByRole("dialog", { name: "New group" });
  await user.type(within(dialog).getByRole("textbox", { name: "Group name" }), "Team");
  await user.click(within(dialog).getByRole("button", { name: "Create group" }));

  expect(await within(dialog).findByRole("alert")).toHaveTextContent(
    "Use 1 to 100 characters for the group name.",
  );
});

test("people search errors are shown instead of results", async () => {
  useApi([]);
  server.use(http.get(apiUrl("/api/v1/users/search"), () => apiError(500, "internal_error")));
  const user = userEvent.setup();
  renderApp("/chats");

  await user.click(await screen.findByRole("button", { name: "New chat" }));
  const dialog = await screen.findByRole("dialog", { name: "New chat" });

  expect(await within(dialog).findByRole("status")).toHaveTextContent(
    "Something went wrong on our side.",
  );
});

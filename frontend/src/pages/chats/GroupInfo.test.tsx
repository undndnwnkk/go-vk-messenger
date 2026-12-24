import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";

import type { Chat, ChatMember } from "../../api/types";
import { writeToken } from "../../auth/tokenStore";
import { member, mockChatApi } from "../../test/chatApi";
import { alice, bob, makeChat, makeMessage, me } from "../../test/fixtures";
import { apiError, apiUrl } from "../../test/http";
import { renderApp } from "../../test/renderApp";
import { server } from "../../test/server";

const carol = { id: "44444444-4444-4444-8444-444444444444", username: "carol" };

const group = makeChat({
  id: "55555555-5555-4555-8555-555555555555",
  type: "group",
  title: "Platform team",
  created_by: alice.id,
  created_at: "2026-09-03T10:00:00Z",
});

function roster(chat: Chat, myRole: ChatMember["role"]): ChatMember[] {
  return [
    member(chat, alice, { role: "admin" }),
    member(chat, me, { role: myRole }),
    member(chat, bob),
  ];
}

async function openGroupInfo(members: () => ChatMember[]) {
  const user = userEvent.setup();
  mockChatApi(
    group,
    () => ({ messages: [makeMessage({ id: 1, chat_id: group.id, content: "Hi team" })] }),
    members,
  );
  const view = renderApp(`/chats/${group.id}`);
  await screen.findByText("3 members");
  await user.click(screen.getByRole("button", { name: "Group members" }));
  const panel = screen.getByRole("complementary", { name: "Group info" });
  await within(panel).findByText("Created Sep 3 · 3 members");
  return { user, panel, view };
}

function memberRow(panel: HTMLElement, name: string): HTMLElement {
  const rows = within(within(panel).getByRole("list", { name: "Members" })).getAllByRole(
    "listitem",
  );
  const row = rows.find((item) => item.textContent.includes(name));
  if (row === undefined) {
    throw new Error(`no member ${name}`);
  }
  return row;
}

beforeEach(() => {
  writeToken("valid-jwt", true);
});

test("group info lists members with the owner, admins and you", async () => {
  const { user, panel } = await openGroupInfo(() => roster(group, "admin"));

  expect(within(memberRow(panel, "alice")).getByText("Owner")).toBeInTheDocument();
  expect(within(memberRow(panel, "sam")).getByText("sam (you)")).toBeInTheDocument();
  expect(within(memberRow(panel, "sam")).getByText("Admin")).toBeInTheDocument();
  expect(
    within(memberRow(panel, "alice")).queryByRole("button", { name: /Manage/ }),
  ).not.toBeInTheDocument();
  expect(
    within(memberRow(panel, "sam")).queryByRole("button", { name: /Manage/ }),
  ).not.toBeInTheDocument();
  expect(within(panel).getByRole("button", { name: "Manage bob" })).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Group members" })).toHaveAttribute(
    "aria-expanded",
    "true",
  );

  await user.click(within(panel).getByRole("button", { name: "Close group info" }));
  expect(screen.queryByRole("complementary", { name: "Group info" })).not.toBeInTheDocument();
});

test("members who are not admins cannot add or manage people", async () => {
  const { panel } = await openGroupInfo(() => roster(group, "member"));

  expect(within(panel).queryByRole("button", { name: "Add" })).not.toBeInTheDocument();
  expect(within(panel).queryByRole("button", { name: /Manage/ })).not.toBeInTheDocument();
  expect(within(panel).getByRole("button", { name: "Leave group" })).toBeInTheDocument();
});

test("the mute switch updates the group", async () => {
  let muted = false;
  server.use(
    http.patch(apiUrl("/api/v1/chats/:id/mute"), async ({ request }) => {
      muted = ((await request.json()) as { muted: boolean }).muted;
      return HttpResponse.json({ chat_id: group.id, muted, mute_version: 1 });
    }),
  );
  const { user, panel } = await openGroupInfo(() => roster(group, "member"));

  const toggle = within(panel).getByRole("switch", { name: "Mute notifications" });
  expect(toggle).toHaveAttribute("aria-checked", "false");
  await user.click(toggle);

  await waitFor(() => {
    expect(toggle).toHaveAttribute("aria-checked", "true");
  });
  expect(muted).toBe(true);
});

test("an admin removes a member after confirming", async () => {
  let members = roster(group, "admin");
  let removed: string | null = null;
  server.use(
    http.delete(apiUrl("/api/v1/chats/:id/members/:userId"), ({ params }) => {
      removed = String(params.userId);
      members = members.filter((item) => item.user_id !== removed);
      return new HttpResponse(null, { status: 204 });
    }),
  );
  const { user, panel } = await openGroupInfo(() => members);

  await user.click(within(panel).getByRole("button", { name: "Manage bob" }));
  await user.click(screen.getByRole("menuitem", { name: "Remove from group" }));
  const dialog = screen.getByRole("alertdialog", { name: "Remove bob?" });
  await user.click(within(dialog).getByRole("button", { name: "Remove" }));

  await waitFor(() => {
    expect(within(panel).queryByText("bob")).not.toBeInTheDocument();
  });
  expect(removed).toBe(bob.id);
  expect(within(panel).getByText("Members · 2")).toBeInTheDocument();
});

test("a failed removal stays in the dialog with the reason", async () => {
  server.use(
    http.delete(apiUrl("/api/v1/chats/:id/members/:userId"), () =>
      apiError(403, "cannot_remove_owner", "the group owner cannot be removed"),
    ),
  );
  const { user, panel } = await openGroupInfo(() => roster(group, "admin"));

  await user.click(within(panel).getByRole("button", { name: "Manage bob" }));
  await user.click(screen.getByRole("menuitem", { name: "Remove from group" }));
  const dialog = screen.getByRole("alertdialog", { name: "Remove bob?" });
  await user.click(within(dialog).getByRole("button", { name: "Remove" }));

  expect(await within(dialog).findByRole("alert")).toHaveTextContent(
    "The group owner can't be removed.",
  );
});

test("an admin adds people from search", async () => {
  let members = roster(group, "admin");
  let added: string | null = null;
  server.use(
    http.get(apiUrl("/api/v1/users/search"), () => HttpResponse.json([bob, carol])),
    http.post(apiUrl("/api/v1/chats/:id/members/:userId"), ({ params }) => {
      added = String(params.userId);
      members = [...members, member(group, carol)];
      return new HttpResponse(null, { status: 204 });
    }),
  );
  const { user, panel } = await openGroupInfo(() => members);

  await user.click(within(panel).getByRole("button", { name: "Add" }));
  const dialog = screen.getByRole("dialog", { name: "Add members" });
  const people = await within(dialog).findByRole("list", { name: "People" });
  expect(within(people).getByText("In group")).toBeInTheDocument();
  await user.click(within(people).getByRole("button", { name: "Add carol" }));

  await waitFor(() => {
    expect(within(panel).getByText("Members · 4")).toBeInTheDocument();
  });
  expect(added).toBe(carol.id);
  expect(within(people).getAllByText("In group")).toHaveLength(2);
});

test("leaving the group removes it and returns to the chat list", async () => {
  let left: string | null = null;
  server.use(
    http.delete(apiUrl("/api/v1/chats/:id/members/:userId"), ({ params }) => {
      left = String(params.userId);
      return new HttpResponse(null, { status: 204 });
    }),
  );
  const { user, panel, view } = await openGroupInfo(() => roster(group, "member"));
  server.use(http.get(apiUrl("/api/v1/chats"), () => HttpResponse.json([])));

  await user.click(within(panel).getByRole("button", { name: "Leave group" }));
  const dialog = screen.getByRole("alertdialog", { name: "Leave Platform team?" });
  await user.click(within(dialog).getByRole("button", { name: "Leave" }));

  await waitFor(() => {
    expect(view.router.state.location.pathname).toBe("/chats");
  });
  expect(left).toBe(me.id);
  expect(screen.queryByRole("link", { name: /Platform team/ })).not.toBeInTheDocument();
});

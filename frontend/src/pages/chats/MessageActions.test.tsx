import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";

import type { Message } from "../../api/types";
import { writeToken } from "../../auth/tokenStore";
import { mockChatApi } from "../../test/chatApi";
import { bob, makeChat, makeMessage, me } from "../../test/fixtures";
import { apiError, apiUrl } from "../../test/http";
import { realtimeServer } from "../../test/realtime";
import { renderApp } from "../../test/renderApp";
import { server } from "../../test/server";

const chat = makeChat({
  id: "77777777-7777-4777-8777-777777777777",
  type: "direct",
  peer: bob,
  last_read_message_id: 12,
});

const theirs = makeMessage({ id: 12, chat_id: chat.id, sender_id: bob.id, content: "Ship it?" });
const mine = makeMessage({ id: 11, chat_id: chat.id, sender_id: me.id, content: "Draft ready" });

function feed() {
  return screen.getByRole("list", { name: "Messages" });
}

function article(text: string): HTMLElement {
  const node = within(feed()).getByText(text).closest("article");
  if (node === null) {
    throw new Error(`no article for ${text}`);
  }
  return node;
}

async function openChat(history: Message[] = [theirs, mine]) {
  mockChatApi(chat, () => ({ messages: history }));
  renderApp(`/chats/${chat.id}`);
  await within(await screen.findByRole("list", { name: "Messages" })).findByText("Ship it?");
  await waitFor(() => {
    expect(realtimeServer.clients.size).toBe(1);
  });
}

beforeEach(() => {
  writeToken("valid-jwt", true);
});

test("right-click opens the message menu and Reply sends a reply", async () => {
  const user = userEvent.setup();
  realtimeServer.autoAck = false;
  await openChat();

  await user.pointer({ keys: "[MouseRight]", target: within(feed()).getByText("Ship it?") });
  const menu = screen.getByRole("menu", { name: "Message actions" });
  expect(within(menu).queryByRole("menuitem", { name: "Edit" })).not.toBeInTheDocument();
  expect(within(menu).queryByRole("menuitem", { name: "Delete" })).not.toBeInTheDocument();
  await user.click(within(menu).getByRole("menuitem", { name: "Reply" }));

  expect(screen.queryByRole("menu", { name: "Message actions" })).not.toBeInTheDocument();
  expect(screen.getByText("Replying to bob")).toBeInTheDocument();
  const input = screen.getByRole("textbox", { name: "Message" });
  expect(input).toHaveFocus();
  await user.type(input, "Yes{Enter}");

  await waitFor(() => {
    expect(realtimeServer.sentMessages()).toEqual([
      { chat_id: chat.id, content: "Yes", reply_to_message_id: 12 },
    ]);
  });
  expect(screen.queryByText("Replying to bob")).not.toBeInTheDocument();
  const pending = article("Yes");
  expect(within(pending).getByText("Ship it?")).toBeInTheDocument();
  expect(within(pending).getByText("Sending")).toBeInTheDocument();
});

test("a reply can be cancelled with the button or Escape", async () => {
  const user = userEvent.setup();
  await openChat();

  await user.pointer({ keys: "[MouseRight]", target: within(feed()).getByText("Ship it?") });
  await user.click(screen.getByRole("menuitem", { name: "Reply" }));
  await user.click(screen.getByRole("button", { name: "Cancel reply" }));
  expect(screen.queryByText("Replying to bob")).not.toBeInTheDocument();

  await user.pointer({ keys: "[MouseRight]", target: within(feed()).getByText("Ship it?") });
  await user.click(screen.getByRole("menuitem", { name: "Reply" }));
  await user.keyboard("{Escape}");
  expect(screen.queryByText("Replying to bob")).not.toBeInTheDocument();
});

test("editing from the keyboard saves the new text", async () => {
  const user = userEvent.setup();
  let body: unknown = null;
  await openChat();
  server.use(
    http.patch(apiUrl("/api/v1/chats/:id/messages/:messageId"), async ({ request }) => {
      body = await request.json();
      return HttpResponse.json({
        ...mine,
        content: "Draft ready, v2",
        edited: true,
        edited_at: new Date().toISOString(),
      });
    }),
  );

  article("Draft ready").focus();
  await user.keyboard("{Enter}");
  const menu = screen.getByRole("menu", { name: "Message actions" });
  expect(within(menu).getByRole("menuitem", { name: "Reply" })).toHaveFocus();
  await user.keyboard("{ArrowDown}{ArrowDown}{Enter}");

  const input = screen.getByRole("textbox", { name: "Edit message" });
  expect(input).toHaveValue("Draft ready");
  expect(screen.getByText("Editing message")).toBeInTheDocument();
  await user.type(input, ", v2{Enter}");

  expect(await within(feed()).findByText("Draft ready, v2")).toBeInTheDocument();
  expect(body).toEqual({ content: "Draft ready, v2" });
  expect(within(feed()).getByText("edited")).toBeInTheDocument();
  expect(screen.getByRole("textbox", { name: "Message" })).toHaveValue("");
});

test("ArrowUp in an empty composer edits the last own message and Escape cancels", async () => {
  const user = userEvent.setup();
  await openChat();

  await user.click(screen.getByRole("textbox", { name: "Message" }));
  await user.keyboard("{ArrowUp}");
  expect(screen.getByRole("textbox", { name: "Edit message" })).toHaveValue("Draft ready");
  await user.keyboard("{Escape}");
  expect(screen.getByRole("textbox", { name: "Message" })).toHaveValue("");
});

test("a failed edit keeps the editor open with the reason", async () => {
  const user = userEvent.setup();
  await openChat();
  server.use(
    http.patch(apiUrl("/api/v1/chats/:id/messages/:messageId"), () =>
      apiError(404, "message_not_found", "message not found"),
    ),
  );

  await user.click(screen.getByRole("textbox", { name: "Message" }));
  await user.keyboard("{ArrowUp}");
  await user.type(screen.getByRole("textbox", { name: "Edit message" }), "!{Enter}");

  expect(await screen.findByRole("alert")).toHaveTextContent(
    "Couldn't save the edit. This message no longer exists.",
  );
  expect(screen.getByRole("textbox", { name: "Edit message" })).toHaveValue("Draft ready!");
});

test("deleting asks for confirmation and shows the placeholder", async () => {
  const user = userEvent.setup();
  let deleted = false;
  await openChat();
  server.use(
    http.delete(apiUrl("/api/v1/chats/:id/messages/:messageId"), () => {
      deleted = true;
      return HttpResponse.json({
        ...mine,
        content: "",
        deleted: true,
        deleted_at: mine.created_at,
      });
    }),
  );

  await user.pointer({ keys: "[MouseRight]", target: within(feed()).getByText("Draft ready") });
  await user.click(screen.getByRole("menuitem", { name: "Delete" }));
  const dialog = screen.getByRole("alertdialog", { name: "Delete message?" });
  await user.click(within(dialog).getByRole("button", { name: "Cancel" }));
  expect(deleted).toBe(false);
  expect(within(feed()).getByText("Draft ready")).toBeInTheDocument();

  await user.pointer({ keys: "[MouseRight]", target: within(feed()).getByText("Draft ready") });
  await user.click(screen.getByRole("menuitem", { name: "Delete" }));
  await user.click(
    within(screen.getByRole("alertdialog", { name: "Delete message?" })).getByRole("button", {
      name: "Delete",
    }),
  );

  expect(await within(feed()).findByText("This message was deleted")).toBeInTheDocument();
  expect(deleted).toBe(true);
  expect(within(feed()).queryByText("Draft ready")).not.toBeInTheDocument();
});

test("quick reactions add a reaction and the chip toggles it off", async () => {
  const user = userEvent.setup();
  const calls: string[] = [];
  await openChat();
  server.use(
    http.put(apiUrl("/api/v1/chats/:id/messages/:messageId/reactions/:reaction"), ({ params }) => {
      calls.push(`PUT ${String(params.reaction)}`);
      return HttpResponse.json({
        chat_id: chat.id,
        message_id: 12,
        reactions_version: 1,
        reactions: [{ reaction: "like", count: 1, user_ids: [me.id] }],
      });
    }),
    http.delete(
      apiUrl("/api/v1/chats/:id/messages/:messageId/reactions/:reaction"),
      ({ params }) => {
        calls.push(`DELETE ${String(params.reaction)}`);
        return HttpResponse.json({
          chat_id: chat.id,
          message_id: 12,
          reactions_version: 2,
          reactions: [],
        });
      },
    ),
  );

  await user.pointer({ keys: "[MouseRight]", target: within(feed()).getByText("Ship it?") });
  await user.click(screen.getByRole("menuitem", { name: "React with 👍" }));

  const chip = await within(feed()).findByRole("button", { name: "👍 1", pressed: true });
  await user.click(chip);

  await waitFor(() => {
    expect(within(feed()).queryByRole("button", { name: "👍 1" })).not.toBeInTheDocument();
  });
  expect(calls).toEqual(["PUT like", "DELETE like"]);
});

test("a failed reaction shows a dismissible alert", async () => {
  const user = userEvent.setup();
  await openChat();
  server.use(
    http.put(apiUrl("/api/v1/chats/:id/messages/:messageId/reactions/:reaction"), () =>
      apiError(404, "message_not_found", "message not found"),
    ),
  );

  await user.pointer({ keys: "[MouseRight]", target: within(feed()).getByText("Ship it?") });
  await user.click(screen.getByRole("menuitem", { name: "React with ❤️" }));

  const alert = await screen.findByRole("alert");
  expect(alert).toHaveTextContent("Couldn't update the reaction. This message no longer exists.");
  await user.click(within(alert).getByRole("button", { name: "Dismiss" }));
  expect(screen.queryByRole("alert")).not.toBeInTheDocument();
});

test("the menu is keyboard operable and Escape returns focus to the message", async () => {
  const user = userEvent.setup();
  await openChat();

  const target = article("Ship it?");
  target.focus();
  await user.keyboard("{Shift>}{F10}{/Shift}");
  const menu = screen.getByRole("menu", { name: "Message actions" });
  const items = within(menu).getAllByRole("menuitem");
  expect(items.map((item) => item.getAttribute("aria-label") ?? item.textContent)).toEqual([
    "React with 👍",
    "React with ❤️",
    "React with 😂",
    "React with 😮",
    "React with 😢",
    "React with 😠",
    "Reply",
    "React…",
  ]);
  await user.keyboard("{ArrowDown}");
  expect(within(menu).getByRole("menuitem", { name: "React…" })).toHaveFocus();
  await user.keyboard("{Enter}");
  expect(within(menu).getByRole("menuitem", { name: "React with 👍" })).toHaveFocus();
  await user.keyboard("{End}");
  expect(within(menu).getByRole("menuitem", { name: "React…" })).toHaveFocus();

  await user.keyboard("{Escape}");
  expect(screen.queryByRole("menu", { name: "Message actions" })).not.toBeInTheDocument();
  expect(target).toHaveFocus();
});

test("clicking outside closes the menu", async () => {
  const user = userEvent.setup();
  await openChat();

  await user.pointer({ keys: "[MouseRight]", target: within(feed()).getByText("Ship it?") });
  expect(screen.getByRole("menu", { name: "Message actions" })).toBeInTheDocument();
  await user.click(screen.getByRole("heading", { name: "bob" }));

  expect(screen.queryByRole("menu", { name: "Message actions" })).not.toBeInTheDocument();
});

test("arrow keys move through messages and Escape jumps to the composer", async () => {
  const user = userEvent.setup();
  await openChat();

  const newest = article("Ship it?");
  const older = article("Draft ready");
  expect(newest).toHaveAttribute("tabindex", "0");
  expect(older).toHaveAttribute("tabindex", "-1");

  newest.focus();
  await user.keyboard("{ArrowUp}");
  expect(older).toHaveFocus();
  expect(older).toHaveAttribute("tabindex", "0");
  await user.keyboard("{ArrowDown}");
  expect(newest).toHaveFocus();
  await user.keyboard("{Home}");
  expect(older).toHaveFocus();
  await user.keyboard("{Escape}");
  expect(screen.getByRole("textbox", { name: "Message" })).toHaveFocus();
});

test("saving an edit without changes closes the editor without a request", async () => {
  const user = userEvent.setup();
  let patched = false;
  await openChat();
  server.use(
    http.patch(apiUrl("/api/v1/chats/:id/messages/:messageId"), () => {
      patched = true;
      return HttpResponse.json(mine);
    }),
  );

  await user.click(screen.getByRole("textbox", { name: "Message" }));
  await user.keyboard("{ArrowUp}");
  await user.click(screen.getByRole("button", { name: "Save changes" }));

  expect(screen.getByRole("textbox", { name: "Message" })).toBeInTheDocument();
  expect(screen.queryByText("Editing message")).not.toBeInTheDocument();
  expect(patched).toBe(false);
});

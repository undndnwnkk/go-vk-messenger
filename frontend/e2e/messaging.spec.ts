import {
  expect,
  feed,
  messageArticle,
  openChat,
  openMessageMenu,
  sendMessage,
  startDirectChat,
  test,
} from "./fixtures";

test("a message sent in one browser arrives in the other in real time", async ({ signUp }) => {
  const alice = await signUp("alice");
  const bob = await signUp("bob");
  const chat = await startDirectChat(alice, bob);
  await openChat(bob, chat, alice.username);

  await sendMessage(alice, "Hi Bob, are you there?");
  await expect(feed(bob.page).getByText("Hi Bob, are you there?")).toBeVisible();

  await sendMessage(bob, "Right here");
  await expect(feed(alice.page).getByText("Right here")).toBeVisible();
  await expect(
    messageArticle(alice.page, "Hi Bob, are you there?").getByText("Read"),
  ).toBeAttached();

  await expect(bob.page.getByRole("link", { name: new RegExp(alice.username) })).toBeVisible();
});

test("edits and reactions show up for both people", async ({ signUp }) => {
  const alice = await signUp("alice");
  const bob = await signUp("bob");
  const chat = await startDirectChat(alice, bob);
  await openChat(bob, chat, alice.username);

  await sendMessage(alice, "Lunch at noon");
  await expect(feed(bob.page).getByText("Lunch at noon")).toBeVisible();

  const menu = await openMessageMenu(alice, "Lunch at noon");
  await menu.getByRole("menuitem", { name: "Edit" }).click();
  const editor = alice.page.getByRole("textbox", { name: "Edit message" });
  await expect(editor).toHaveValue("Lunch at noon");
  await editor.fill("Lunch at 1pm");
  await editor.press("Enter");

  for (const member of [alice, bob]) {
    const edited = messageArticle(member.page, "Lunch at 1pm");
    await expect(edited).toBeVisible();
    await expect(edited.getByText("edited")).toBeVisible();
    await expect(feed(member.page).getByText("Lunch at noon")).toHaveCount(0);
  }

  const bobMenu = await openMessageMenu(bob, "Lunch at 1pm");
  await bobMenu.getByRole("menuitem", { name: "React with 👍" }).click();

  for (const member of [alice, bob]) {
    await expect(
      messageArticle(member.page, "Lunch at 1pm").getByRole("button", { name: "👍 1" }),
    ).toBeVisible();
  }
  await expect(
    messageArticle(bob.page, "Lunch at 1pm").getByRole("button", { name: "👍 1" }),
  ).toHaveAttribute("aria-pressed", "true");
  await expect(
    messageArticle(alice.page, "Lunch at 1pm").getByRole("button", { name: "👍 1" }),
  ).toHaveAttribute("aria-pressed", "false");
});

test("messages survive a dropped connection on either side", async ({ signUp }) => {
  const alice = await signUp("alice");
  const bob = await signUp("bob");
  const chat = await startDirectChat(alice, bob);
  await openChat(bob, chat, alice.username);
  await sendMessage(alice, "Before the outage");
  await expect(feed(bob.page).getByText("Before the outage")).toBeVisible();

  const reconnecting = (member: typeof alice) =>
    member.page.getByRole("status").getByText(/Reconnecting/);

  await bob.context.setOffline(true);
  await expect(reconnecting(bob)).toBeVisible();
  await sendMessage(alice, "Sent while Bob was offline");
  await sendMessage(alice, "And one more");
  await bob.context.setOffline(false);
  await expect(reconnecting(bob)).toBeHidden();
  for (const text of ["Sent while Bob was offline", "And one more"]) {
    await expect(feed(bob.page).getByText(text, { exact: true })).toHaveCount(1);
  }

  await alice.context.setOffline(true);
  await expect(reconnecting(alice)).toBeVisible();
  await sendMessage(alice, "Queued while Alice was offline");
  await expect(
    messageArticle(alice.page, "Queued while Alice was offline").getByText("Sending"),
  ).toBeAttached();
  await alice.context.setOffline(false);
  await expect(reconnecting(alice)).toBeHidden();
  await expect(
    messageArticle(alice.page, "Queued while Alice was offline").getByText("Sending"),
  ).toHaveCount(0);
  await expect(feed(bob.page).getByText("Queued while Alice was offline")).toHaveCount(1);

  await bob.page.reload();
  await expect(bob.page.getByRole("heading", { name: alice.username })).toBeVisible();
  for (const text of [
    "Before the outage",
    "Sent while Bob was offline",
    "And one more",
    "Queued while Alice was offline",
  ]) {
    await expect(feed(bob.page).getByText(text, { exact: true })).toHaveCount(1);
  }
});

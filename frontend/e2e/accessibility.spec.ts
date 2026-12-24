import AxeBuilder from "@axe-core/playwright";
import type { Page } from "@playwright/test";

import {
  expect,
  feed,
  openChat,
  openMessageMenu,
  sendMessage,
  startDirectChat,
  test,
  type Member,
} from "./fixtures";

const rules = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa", "best-practice"];

async function expectTheme(page: Page, scheme: "light" | "dark"): Promise<void> {
  await expect(page.locator("html")).toHaveClass(new RegExp(`\\bpl-${scheme}\\b`));
}

async function expectAccessible(page: Page, screen: string): Promise<void> {
  const results = await new AxeBuilder({ page })
    .withTags(rules)
    .options({ preload: false })
    .analyze();
  const violations = results.violations.map(
    (violation) =>
      `${violation.id} (${violation.impact ?? "unknown"}): ${violation.nodes
        .map((node) => node.target.join(" "))
        .join(", ")}`,
  );
  expect(violations, `${screen} has accessibility violations`).toEqual([]);
}

async function startGroup(owner: Member, title: string, people: Member[]): Promise<void> {
  const { page } = owner;
  await page.getByRole("button", { name: "New chat" }).first().click();
  const dialog = page.getByRole("dialog", { name: "New chat" });
  await dialog.getByRole("button", { name: "Group" }).click();
  const group = page.getByRole("dialog", { name: "New group" });
  await group.getByRole("textbox", { name: "Group name" }).fill(title);
  for (const person of people) {
    await group.getByRole("searchbox", { name: "Add members" }).fill(person.username);
    await group.getByRole("checkbox", { name: `Select ${person.username}` }).check();
  }
  await group.getByRole("button", { name: "Create group" }).click();
  await expect(page.getByRole("heading", { name: title })).toBeVisible();
}

for (const colorScheme of ["light", "dark"] as const) {
  test.describe(`${colorScheme} theme`, () => {
    test.use({ colorScheme });

    test("sign-in, sign-up and not-found pages", async ({ page }) => {
      await page.goto("/login");
      await expect(page.getByRole("button", { name: "Sign in" })).toBeVisible();
      await expectTheme(page, colorScheme);
      await expectAccessible(page, "sign in");

      await page.getByRole("textbox", { name: "Username" }).fill("nobody_here");
      await page.getByLabel("Password", { exact: true }).fill("wrong-password");
      await page.getByRole("button", { name: "Sign in" }).click();
      await expect(page.getByRole("alert")).toBeVisible();
      await expectAccessible(page, "sign in with an error");

      await page.goto("/register");
      await page.getByRole("textbox", { name: "Username" }).fill("ab");
      await page.getByLabel("Password", { exact: true }).fill("short");
      await page.getByRole("button", { name: "Create account" }).click();
      await expect(page.getByText(/3 to 32/).first()).toBeVisible();
      await expectAccessible(page, "sign up with validation errors");

      await page.goto("/no-such-page");
      await expect(page.getByRole("heading", { name: "Page not found" })).toBeVisible();
      await expectAccessible(page, "not found");
    });

    test("chat list, new chat dialog and a conversation", async ({ signUp }) => {
      const alice = await signUp("alice");
      const bob = await signUp("bob");
      for (const member of [alice, bob]) {
        await member.page.emulateMedia({ colorScheme });
      }

      await expect(alice.page.getByRole("heading", { name: "No chats yet" })).toBeVisible();
      await expectTheme(alice.page, colorScheme);
      await expectAccessible(alice.page, "empty chat list");

      await alice.page.getByRole("button", { name: "New chat" }).first().click();
      await alice.page
        .getByRole("dialog", { name: "New chat" })
        .getByRole("searchbox", { name: "Search people" })
        .fill(bob.username);
      await expect(
        alice.page.getByRole("dialog").getByRole("button", { name: new RegExp(bob.username) }),
      ).toBeVisible();
      await expectAccessible(alice.page, "new chat dialog");
      await alice.page.getByRole("dialog").getByRole("button", { name: "Close" }).click();

      const chat = await startDirectChat(alice, bob);
      await openChat(bob, chat, alice.username);
      await sendMessage(alice, "Morning! Ready for the demo?");
      await sendMessage(bob, "Almost, five minutes");
      const menu = await openMessageMenu(alice, "Almost, five minutes");
      await menu.getByRole("menuitem", { name: "React with 👍" }).click();
      await expect(alice.page.getByRole("button", { name: "👍 1" })).toBeVisible();
      await expectAccessible(alice.page, "conversation");

      await openMessageMenu(alice, "Almost, five minutes");
      await expectAccessible(alice.page, "message menu");
      await alice.page.keyboard.press("Escape");

      await alice.page.getByRole("button", { name: "Search in conversation" }).click();
      await alice.page.getByRole("searchbox", { name: "Search in conversation" }).fill("demo");
      await expect(alice.page.getByText("1 of 1")).toBeVisible();
      await expectAccessible(alice.page, "search in conversation");
    });

    test("group info and a confirmation dialog", async ({ signUp }) => {
      const owner = await signUp("owner");
      const guest = await signUp("guest");
      await owner.page.emulateMedia({ colorScheme });
      await expectTheme(owner.page, colorScheme);

      await startGroup(owner, "Design review", [guest]);
      await sendMessage(owner, "Agenda is in the doc");
      await owner.page.getByRole("button", { name: "Group members" }).click();
      const panel = owner.page.getByRole("complementary", { name: "Group info" });
      await expect(panel.getByText(guest.username, { exact: true })).toBeVisible();
      await expectAccessible(owner.page, "group info");

      await panel.getByRole("button", { name: `Manage ${guest.username}` }).click();
      await owner.page.getByRole("menuitem", { name: "Remove from group" }).click();
      await expect(
        owner.page.getByRole("alertdialog", { name: `Remove ${guest.username}?` }),
      ).toBeVisible();
      await expectAccessible(owner.page, "remove member confirmation");
    });
  });
}

test.describe("phone layout", () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true });

  test("chat list and a conversation", async ({ signUp }) => {
    const alice = await signUp("alice");
    const bob = await signUp("bob");
    await expect(alice.page.getByRole("heading", { name: "No chats yet" })).toBeVisible();
    await expectAccessible(alice.page, "phone chat list");

    const chat = await startDirectChat(alice, bob);
    await sendMessage(alice, "On my phone today");
    await expect(alice.page.getByRole("navigation", { name: "Chats" })).toBeHidden();
    await expectAccessible(alice.page, "phone conversation");

    await openChat(bob, chat, alice.username);
    await expect(feed(bob.page).getByText("On my phone today")).toBeVisible();
  });
});

test("error states are accessible and recover", async ({ signUp }) => {
  const alice = await signUp("alice");
  const { page } = alice;
  const unavailable = {
    status: 503,
    json: { error: { code: "service_unavailable", message: "service unavailable" } },
  };

  await page.route("**/api/v1/me", (route) => route.fulfill(unavailable));
  await page.reload();
  await expect(page.getByRole("heading", { name: "Couldn't load your account" })).toBeVisible();
  await expect(
    page.getByText("The service is temporarily unavailable. Try again shortly."),
  ).toBeVisible();
  await expectAccessible(page, "account error");

  await page.unroute("**/api/v1/me");
  await page.route("**/api/v1/chats", (route) => route.fulfill(unavailable));
  await page.getByRole("button", { name: "Try again" }).click();
  await expect(page.getByRole("heading", { name: "Couldn't load chats" })).toBeVisible();
  await expectAccessible(page, "chat list error");

  await page.unroute("**/api/v1/chats");
  await page.getByRole("button", { name: "Try again" }).click();
  await expect(page.getByRole("heading", { name: "No chats yet" })).toBeVisible();
});

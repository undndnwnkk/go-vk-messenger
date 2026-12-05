import {
  test as base,
  expect,
  type BrowserContext,
  type Locator,
  type Page,
} from "@playwright/test";

export interface Member {
  context: BrowserContext;
  page: Page;
  username: string;
}

const password = "e2e-password-123";

function uniqueUsername(prefix: string): string {
  const suffix = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
  return `${prefix}_${suffix}`.slice(0, 32);
}

export const test = base.extend<{ signUp: (prefix: string) => Promise<Member> }>({
  signUp: async ({ browser }, provide) => {
    const contexts: BrowserContext[] = [];
    await provide(async (prefix) => {
      const context = await browser.newContext();
      contexts.push(context);
      const page = await context.newPage();
      const username = uniqueUsername(prefix);
      await page.goto("/register");
      await page.getByRole("textbox", { name: "Username" }).fill(username);
      await page.getByLabel("Password", { exact: true }).fill(password);
      await page.getByRole("button", { name: "Create account" }).click();
      await expect(page).toHaveURL(/\/chats$/);
      return { context, page, username };
    });
    await Promise.all(contexts.map((context) => context.close()));
  },
});

export { expect };

export function feed(page: Page): Locator {
  return page.getByRole("list", { name: "Messages" });
}

export function messageArticle(page: Page, text: string): Locator {
  return feed(page)
    .getByRole("article")
    .filter({ has: page.getByText(text, { exact: true }) });
}

export async function startDirectChat(owner: Member, peer: Member): Promise<string> {
  const { page } = owner;
  await page.getByRole("button", { name: "New chat" }).first().click();
  const dialog = page.getByRole("dialog", { name: "New chat" });
  await dialog.getByRole("searchbox", { name: "Search people" }).fill(peer.username);
  await dialog.getByRole("button", { name: new RegExp(peer.username) }).click();
  await expect(page).toHaveURL(/\/chats\/[0-9a-f-]{36}$/);
  await expect(page.getByRole("heading", { name: peer.username })).toBeVisible();
  return new URL(page.url()).pathname;
}

export async function openChat(member: Member, path: string, title: string): Promise<void> {
  await member.page.goto(path);
  await expect(member.page.getByRole("heading", { name: title })).toBeVisible();
  await expect(member.page.getByRole("textbox", { name: "Message" })).toBeEnabled();
}

export async function sendMessage(member: Member, text: string): Promise<void> {
  const composer = member.page.getByRole("textbox", { name: "Message" });
  await composer.fill(text);
  await composer.press("Enter");
  await expect(composer).toHaveValue("");
}

export async function openMessageMenu(member: Member, text: string): Promise<Locator> {
  await messageArticle(member.page, text).click({ button: "right" });
  const menu = member.page.getByRole("menu", { name: "Message actions" });
  await expect(menu).toBeVisible();
  return menu;
}

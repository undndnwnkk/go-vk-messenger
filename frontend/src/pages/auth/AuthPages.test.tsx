import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";

import { me } from "../../test/fixtures";
import { apiError, apiUrl } from "../../test/http";
import { renderApp } from "../../test/renderApp";
import { server } from "../../test/server";

const TOKEN_KEY = "plover.access_token";

async function fillCredentials(username: string, password: string) {
  const user = userEvent.setup();
  await user.type(await screen.findByRole("textbox", { name: "Username" }), username);
  await user.type(screen.getByLabelText("Password"), password);
  return user;
}

describe("sign in", () => {
  test("wrong credentials show the API error and keep the user signed out", async () => {
    server.use(
      http.post(apiUrl("/api/v1/auth/login"), () =>
        apiError(401, "invalid_credentials", "invalid credentials"),
      ),
    );
    const { router } = renderApp("/login");
    const user = await fillCredentials("sam", "wrong-password");
    await user.click(screen.getByRole("button", { name: "Sign in" }));

    expect(await screen.findByRole("alert")).toHaveTextContent("Wrong username or password.");
    expect(router.state.location.pathname).toBe("/login");
    expect(localStorage.getItem(TOKEN_KEY)).toBeNull();
  });

  test("too many failed sign-ins tell the user when to try again", async () => {
    server.use(
      http.post(apiUrl("/api/v1/auth/login"), () =>
        apiError(429, "too_many_login_attempts", "too many login attempts"),
      ),
    );
    renderApp("/login");
    const user = await fillCredentials("sam", "password-123");
    await user.click(screen.getByRole("button", { name: "Sign in" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Too many failed sign-ins. Try again in 15 minutes.",
    );
    expect(localStorage.getItem(TOKEN_KEY)).toBeNull();
  });

  test("a network failure shows a connection message", async () => {
    server.use(http.post(apiUrl("/api/v1/auth/login"), () => HttpResponse.error()));
    renderApp("/login");
    const user = await fillCredentials("sam", "password-123");
    await user.click(screen.getByRole("button", { name: "Sign in" }));

    expect(await screen.findByRole("alert")).toHaveTextContent("Can't reach the server");
  });

  test("without Keep me signed in the token lives only for the session", async () => {
    let body: unknown = null;
    server.use(
      http.post(apiUrl("/api/v1/auth/login"), async ({ request }) => {
        body = await request.json();
        return HttpResponse.json({ access_token: "session-jwt", token_type: "Bearer" });
      }),
      http.get(apiUrl("/api/v1/me"), () => HttpResponse.json(me)),
      http.get(apiUrl("/api/v1/chats"), () => HttpResponse.json([])),
    );
    const { router } = renderApp("/login");
    const user = await fillCredentials("  sam ", "password-123");
    await user.click(screen.getByRole("checkbox", { name: "Keep me signed in" }));
    await user.click(screen.getByRole("button", { name: "Sign in" }));

    await waitFor(() => {
      expect(router.state.location.pathname).toBe("/chats");
    });
    expect(body).toEqual({ username: "sam", password: "password-123" });
    expect(sessionStorage.getItem(TOKEN_KEY)).toBe("session-jwt");
    expect(localStorage.getItem(TOKEN_KEY)).toBeNull();
  });
});

describe("create account", () => {
  test("a taken username is reported next to the username field", async () => {
    server.use(
      http.post(apiUrl("/api/v1/auth/register"), () =>
        apiError(409, "user_exists", "user already exists"),
      ),
    );
    renderApp("/register");
    const user = await fillCredentials("Sam", "password-123");
    await user.click(screen.getByRole("button", { name: "Create account" }));

    const username = screen.getByRole("textbox", { name: "Username" });
    await waitFor(() => {
      expect(username).toHaveAttribute("aria-invalid", "true");
    });
    expect(username).toHaveAccessibleDescription("That username is taken.");
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  test("a rejected password is reported next to the password field", async () => {
    server.use(
      http.post(apiUrl("/api/v1/auth/register"), () =>
        apiError(400, "invalid_password", "password too short"),
      ),
    );
    renderApp("/register");
    const user = await fillCredentials("sam", "short");
    await user.click(screen.getByRole("button", { name: "Create account" }));

    const password = screen.getByLabelText("Password");
    await waitFor(() => {
      expect(password).toHaveAttribute("aria-invalid", "true");
    });
    expect(password).toHaveAccessibleDescription("Use 8 to 72 characters.");
  });
});

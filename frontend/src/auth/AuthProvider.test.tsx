import { screen } from "@testing-library/react";
import { delay, http, HttpResponse } from "msw";

import { API_URL } from "../api/client";
import { me } from "../test/fixtures";
import { server } from "../test/server";
import { renderApp } from "../test/renderApp";
import { readToken, writeToken } from "./tokenStore";

const invalidToken = HttpResponse.json(
  { error: { code: "invalid_token", message: "invalid token" } },
  { status: 401 },
);

test("signs the user out and opens the login page when the API answers 401", async () => {
  writeToken("expired-jwt", true);
  const seenAuthorization: (string | null)[] = [];
  server.use(
    http.get(`${API_URL}/api/v1/me`, ({ request }) => {
      seenAuthorization.push(request.headers.get("Authorization"));
      return invalidToken.clone();
    }),
    http.get(`${API_URL}/api/v1/chats`, () => invalidToken.clone()),
  );

  const { router } = renderApp("/chats");

  expect(await screen.findByRole("heading", { name: "Welcome back" })).toBeInTheDocument();
  expect(router.state.location.pathname).toBe("/login");
  expect(readToken()).toBeNull();
  expect(seenAuthorization).toContain("Bearer expired-jwt");
});

test("signs the user out when the server refuses the WebSocket because the token expired", async () => {
  writeToken("expiring-jwt", true);
  let expired = false;
  server.use(
    http.get(`${API_URL}/api/v1/me`, async () => {
      if (!expired) {
        return HttpResponse.json(me);
      }
      await delay(200);
      return invalidToken.clone();
    }),
    http.get(`${API_URL}/api/v1/chats`, () => HttpResponse.json([])),
  );
  const { router } = renderApp("/chats", {
    backoff: { baseMs: 20, maxMs: 40 },
    createSocket: (_url, _protocols, handlers) => {
      setTimeout(handlers.onClose, 0);
      return { send: () => undefined, close: () => undefined };
    },
  });
  expect(await screen.findByText(/Reconnecting/)).toBeInTheDocument();
  expect(router.state.location.pathname).toBe("/chats");

  expired = true;

  expect(await screen.findByRole("heading", { name: "Welcome back" })).toBeInTheDocument();
  expect(readToken()).toBeNull();
});

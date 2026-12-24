import { QueryClient } from "@tanstack/react-query";
import { render } from "@testing-library/react";
import { createMemoryRouter, RouterProvider } from "react-router";

import { AppProviders } from "../AppProviders";
import type { RealtimeOverrides } from "../realtime/RealtimeProvider";
import { routes } from "../routes";

const testRealtime: RealtimeOverrides = {
  backoff: { baseMs: 20, maxMs: 40 },
  pingIntervalMs: 60_000,
};

export function renderApp(path: string, realtime: RealtimeOverrides = testRealtime) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  const router = createMemoryRouter(routes, { initialEntries: [path] });
  const view = render(
    <AppProviders queryClient={queryClient} realtime={realtime}>
      <RouterProvider router={router} />
    </AppProviders>,
  );
  return { ...view, router, queryClient };
}

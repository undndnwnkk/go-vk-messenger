import { QueryClientProvider, type QueryClient } from "@tanstack/react-query";
import type { ReactNode } from "react";

import { AuthProvider } from "./auth/AuthProvider";
import { RealtimeProvider, type RealtimeOverrides } from "./realtime/RealtimeProvider";
import { ThemeProvider } from "./theme/ThemeProvider";

interface AppProvidersProps {
  queryClient: QueryClient;
  realtime?: RealtimeOverrides;
  children: ReactNode;
}

export function AppProviders({ queryClient, realtime, children }: AppProvidersProps) {
  return (
    <QueryClientProvider client={queryClient}>
      <ThemeProvider>
        <AuthProvider>
          <RealtimeProvider overrides={realtime}>{children}</RealtimeProvider>
        </AuthProvider>
      </ThemeProvider>
    </QueryClientProvider>
  );
}

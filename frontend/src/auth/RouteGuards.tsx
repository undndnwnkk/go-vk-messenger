import { useQuery } from "@tanstack/react-query";
import { Navigate, Outlet, useLocation } from "react-router";

import { errorMessage } from "../api/errors";
import { meQuery } from "../api/queries";
import { Button } from "../components/Button";
import { ErrorState } from "../components/ErrorState";
import { Icon } from "../components/Icon";
import { useAuth } from "./useAuth";

interface RedirectState {
  from?: string;
}

export function RequireAuth() {
  const { isAuthenticated } = useAuth();
  const location = useLocation();
  if (!isAuthenticated) {
    const state: RedirectState = { from: location.pathname + location.search };
    return <Navigate to="/login" replace state={state} />;
  }
  return <SessionGate />;
}

function SessionGate() {
  const { logout } = useAuth();
  const me = useQuery(meQuery);

  if (me.isPending) {
    return (
      <main aria-busy="true" className="flex h-full items-center justify-center bg-bg-app">
        <div role="status" className="flex items-center gap-2.5 text-base text-text-2">
          <Icon name="spinner" size={20} strokeWidth={2} className="animate-spin" />
          <span>Loading your account…</span>
        </div>
      </main>
    );
  }
  if (me.isLoadingError) {
    return (
      <main className="flex h-full flex-col bg-bg-app">
        <ErrorState
          headingLevel="h1"
          title="Couldn't load your account"
          description={errorMessage(me.error)}
          error={me.error}
          onRetry={() => void me.refetch()}
        >
          <Button variant="secondary" onClick={logout}>
            Sign out
          </Button>
        </ErrorState>
      </main>
    );
  }
  return <Outlet />;
}

export function GuestOnly() {
  const { isAuthenticated } = useAuth();
  const location = useLocation();
  if (isAuthenticated) {
    const state = location.state as RedirectState | null;
    return <Navigate to={state?.from ?? "/chats"} replace />;
  }
  return <Outlet />;
}

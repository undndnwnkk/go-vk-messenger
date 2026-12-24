import { Link } from "react-router";

import { Button } from "./Button";
import { Icon } from "./Icon";
import { StatePanel } from "./StatePanel";

interface AppErrorPageProps {
  scope: "app" | "chat";
}

function ErrorPanel({ scope }: AppErrorPageProps) {
  return (
    <StatePanel
      headingLevel={scope === "app" ? "h1" : "h2"}
      title="Something went wrong"
      description="This page hit an unexpected error. Reload to continue."
      visual={
        <div className="flex size-14 items-center justify-center rounded-full bg-danger-soft text-danger">
          <Icon name="alert" size={28} strokeWidth={1.8} />
        </div>
      }
    >
      <Button
        icon={<Icon name="retry" size={18} />}
        onClick={() => {
          window.location.reload();
        }}
      >
        Reload
      </Button>
      <Link
        to="/chats"
        reloadDocument
        className="inline-flex h-touch items-center justify-center rounded-md border border-border-input bg-surface font-semibold text-text no-underline"
      >
        Back to chats
      </Link>
    </StatePanel>
  );
}

export function AppErrorPage({ scope }: AppErrorPageProps) {
  if (scope === "chat") {
    return <ErrorPanel scope={scope} />;
  }
  return (
    <main className="flex h-full flex-col bg-bg-app">
      <ErrorPanel scope={scope} />
    </main>
  );
}

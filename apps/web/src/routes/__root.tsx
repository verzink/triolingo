import { useQuery } from "@tanstack/react-query";
import { createRootRoute, Link, Outlet, useBlocker } from "@tanstack/react-router";
import { settingsQuery } from "../api/queries";
import { Conversation } from "../conversation/context";
import { conversationStatus } from "../conversation/machine";
import { useDocumentSettings } from "../document-settings";
import { useBackgroundChecks } from "../pronunciation/background-checks";

export const Route = createRootRoute({
  component: RootLayout,
  notFoundComponent: NotFoundPage,
});

const navLinks = [
  { to: "/", label: "Home" },
  { to: "/stats", label: "Stats" },
  { to: "/settings", label: "Settings" },
] as const;

const keepPage = () => true;

function RootLayout() {
  const { data: settings } = useQuery(settingsQuery);
  useDocumentSettings(settings);
  const busy = Conversation.useSelector((snapshot) => {
    const status = conversationStatus(snapshot);
    return status !== "idle" && status !== "ended";
  });
  useBlocker({ shouldBlockFn: keepPage, disabled: !busy });
  useBackgroundChecks(busy);

  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-12 px-6 py-8">
      <Header busy={busy} />
      <main>
        <Outlet />
      </main>
    </div>
  );
}

function Header({ busy }: { busy: boolean }) {
  return (
    <header className="flex items-center justify-between">
      <p className="text-lg font-semibold tracking-tight">triolingo</p>
      <MainNav hidden={busy} />
    </header>
  );
}

function MainNav({ hidden }: { hidden: boolean }) {
  return (
    <nav aria-label="Main" className={hidden ? "invisible" : undefined}>
      <ul className="flex gap-6 text-sm">
        {navLinks.map(({ to, label }) => (
          <li key={to}>
            <Link
              to={to}
              className="rounded-sm text-muted transition-colors hover:text-ink aria-[current=page]:font-medium aria-[current=page]:text-ink"
            >
              {label}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}

function NotFoundPage() {
  return (
    <>
      <title>Page not found · triolingo</title>
      <h1 className="text-2xl font-semibold tracking-tight">Page not found</h1>
      <p className="mt-4">
        <Link
          to="/"
          className="rounded-sm text-muted underline underline-offset-4 transition-colors hover:text-ink"
        >
          Back to Home
        </Link>
      </p>
    </>
  );
}

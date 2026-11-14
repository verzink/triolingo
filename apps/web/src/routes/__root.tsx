import { useQuery } from "@tanstack/react-query";
import {
  createRootRoute,
  Link,
  Outlet,
  useBlocker,
  useLinkProps,
  useRouter,
} from "@tanstack/react-router";
import { ChartNoAxesColumn, House, Settings, User } from "lucide-react";
import { useEffect } from "react";
import { settingsQuery } from "../api/queries";
import { Conversation } from "../conversation/context";
import { conversationStatus } from "../conversation/machine";
import { useDocumentSettings } from "../document-settings";
import { useBackgroundChecks } from "../pronunciation/background-checks";
import { glassButton } from "../ui/glass-button";
import { PageHeading } from "../ui/PageHeading";

export const Route = createRootRoute({
  component: RootLayout,
  notFoundComponent: NotFoundPage,
});

const navLinks = [
  { to: "/", label: "Home", Icon: House },
  { to: "/stats", label: "Stats", Icon: ChartNoAxesColumn },
  { to: "/settings", label: "Settings", Icon: Settings },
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
  useFocusPageHeading();

  return (
    <div className="mx-auto flex min-h-dvh max-w-6xl flex-col p-4 sm:p-6">
      <div
        className={`flex flex-1 flex-col sm:glass-frame sm:px-10 sm:pt-6 ${busy ? "gap-6 sm:pb-8" : "gap-10 sm:pb-12"}`}
      >
        <Header busy={busy} />
        <main className="flex flex-1 flex-col">
          <Outlet />
        </main>
      </div>
    </div>
  );
}

function useFocusPageHeading() {
  const router = useRouter();

  useEffect(
    () =>
      router.subscribe("onRendered", ({ fromLocation, pathChanged }) => {
        const heading = document.querySelector("main h1");
        if (fromLocation !== undefined && pathChanged && heading instanceof HTMLElement) {
          heading.focus({ preventScroll: true });
        }
      }),
    [router],
  );
}

function Header({ busy }: { busy: boolean }) {
  return (
    <header className="grid grid-cols-[1fr_auto] items-center gap-y-4 sm:grid-cols-[1fr_auto_1fr]">
      <p className="text-xl font-bold tracking-tight">Triolingo</p>
      <MainNav hidden={busy} />
      <ProfileLink hidden={busy} />
    </header>
  );
}

function MainNav({ hidden }: { hidden: boolean }) {
  return (
    <nav
      aria-label="Main"
      className={`col-span-2 row-start-2 sm:col-span-1 sm:col-start-2 sm:row-start-1 ${hidden ? "invisible max-sm:hidden" : ""}`}
    >
      <ul className="flex justify-center gap-1 sm:gap-2">
        {navLinks.map(({ to, label, Icon }) => (
          <li key={to}>
            <Link
              to={to}
              className="flex items-center gap-2 rounded-full border border-transparent px-4 py-2 text-sm font-semibold text-muted transition-colors hover:text-ink aria-[current=page]:border-white/8 aria-[current=page]:bg-pill aria-[current=page]:text-ink forced-colors:border-[Canvas] forced-colors:aria-[current=page]:border-[Highlight]"
            >
              <Icon aria-hidden className="size-4" />
              {label}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}

// Not a <Link>: on /settings it would mark itself current next to the nav's Settings link.
function ProfileLink({ hidden }: { hidden: boolean }) {
  const link = useLinkProps({ to: "/settings", hash: "about-you" });

  return (
    <a
      {...link}
      aria-current={undefined}
      className={`col-start-2 row-start-1 grid size-10 place-items-center justify-self-end rounded-full border border-line bg-raised transition-colors hover:bg-pill sm:col-start-3 ${hidden ? "invisible" : ""}`}
    >
      <User aria-hidden className="size-5" />
      <span className="sr-only">About you</span>
    </a>
  );
}

function NotFoundPage() {
  return (
    <>
      <title>Page not found · Triolingo</title>
      <div className="flex flex-1 flex-col items-center justify-center gap-8 py-16 text-center">
        <PageHeading title="Page not found" subline="There's no page at this address." />
        <Link to="/" className={glassButton}>
          <House aria-hidden className="size-4" />
          Back to Home
        </Link>
      </div>
    </>
  );
}

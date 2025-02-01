import { createRootRoute, Link, Outlet } from "@tanstack/react-router";

export const Route = createRootRoute({
  component: RootLayout,
});

const navLinks = [
  { to: "/", label: "Home" },
  { to: "/stats", label: "Stats" },
  { to: "/settings", label: "Settings" },
] as const;

function RootLayout() {
  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-12 px-6 py-8">
      <Header />
      <main>
        <Outlet />
      </main>
    </div>
  );
}

function Header() {
  return (
    <header className="flex items-center justify-between">
      <p className="text-lg font-semibold tracking-tight">triolingo</p>
      <MainNav />
    </header>
  );
}

function MainNav() {
  return (
    <nav aria-label="Main">
      <ul className="flex gap-6 text-sm">
        {navLinks.map(({ to, label }) => (
          <li key={to}>
            <Link
              to={to}
              className="text-stone-600 transition-colors hover:text-stone-900 aria-[current=page]:font-medium aria-[current=page]:text-stone-900"
            >
              {label}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}

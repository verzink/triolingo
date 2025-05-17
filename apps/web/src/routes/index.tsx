import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/")({
  component: HomePage,
});

function HomePage() {
  return (
    <>
      <title>triolingo</title>
      <h1 className="text-2xl font-semibold tracking-tight">Home</h1>
    </>
  );
}

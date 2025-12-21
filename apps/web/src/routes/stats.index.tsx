import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/stats/")({
  component: StatsPage,
});

function StatsPage() {
  return (
    <>
      <title>Stats · triolingo</title>
      <h1 className="text-2xl font-semibold tracking-tight">Stats</h1>
    </>
  );
}

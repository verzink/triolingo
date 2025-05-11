import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/settings")({
  component: SettingsPage,
});

function SettingsPage() {
  return (
    <>
      <title>Settings · triolingo</title>
      <h1 className="text-2xl font-semibold tracking-tight">Settings</h1>
    </>
  );
}

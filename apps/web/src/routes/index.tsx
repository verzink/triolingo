import { createFileRoute } from "@tanstack/react-router";
import type { AudioLevels } from "../audio/level";
import { Avatar } from "../avatar/Avatar";

export const Route = createFileRoute("/")({
  component: HomePage,
});

const silent: AudioLevels = { microphone: () => 0, partner: () => 0 };

function HomePage() {
  return (
    <>
      <title>triolingo</title>
      <h1 className="text-2xl font-semibold tracking-tight">Home</h1>
      <div className="mx-auto mt-10 w-64 max-w-full">
        <Avatar status="idle" levels={silent} />
      </div>
    </>
  );
}

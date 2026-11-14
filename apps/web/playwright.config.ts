import { defineConfig } from "@playwright/test";

export default defineConfig({
  testDir: "e2e",
  use: {
    channel: "chrome",
    launchOptions: {
      args: ["--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream"],
    },
  },
  projects: [
    {
      name: "mocked",
      use: { baseURL: "http://localhost:4173" },
      testIgnore: ["journey.spec.ts", "install.spec.ts"],
    },
    {
      name: "full stack",
      use: { baseURL: "http://localhost:4174" },
      testMatch: ["journey.spec.ts", "install.spec.ts"],
      workers: 1,
    },
  ],
  webServer: [
    {
      command: "vite build && vite preview --port 4173 --strictPort",
      url: "http://localhost:4173",
    },
    {
      command: "bun --no-env-file ../server/src/test-server.ts",
      url: "http://localhost:4174/api/health",
      gracefulShutdown: { signal: "SIGTERM", timeout: 5000 },
    },
  ],
});

import babel from "@rolldown/plugin-babel";
import tailwindcss from "@tailwindcss/vite";
import { tanstackRouter } from "@tanstack/router-plugin/vite";
import react, { reactCompilerPreset } from "@vitejs/plugin-react";
import { fileURLToPath } from "node:url";
import { loadEnv } from "vite";
import { defineConfig } from "vitest/config";

const repoRoot = fileURLToPath(new URL("../..", import.meta.url));

export default defineConfig(({ mode }) => ({
  plugins: [
    tanstackRouter({ autoCodeSplitting: mode !== "test" }),
    react(),
    babel({ presets: [reactCompilerPreset()] }),
    tailwindcss(),
  ],
  optimizeDeps: {
    include: ["onnxruntime-web/webgpu"],
  },
  server: {
    port: Number(loadEnv(mode, repoRoot, "TRIOLINGO_").TRIOLINGO_WEB_PORT || 5173),
    strictPort: true,
    proxy: {
      "/api": { target: "http://127.0.0.1:8787", ws: true },
    },
  },
  preview: {
    proxy: {},
  },
  test: {
    environment: "jsdom",
    include: ["src/**/*.test.{ts,tsx}"],
  },
}));

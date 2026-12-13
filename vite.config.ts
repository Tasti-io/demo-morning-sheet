/// <reference types="vitest/config" />
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig, loadEnv } from "vite";
import { vercelApi } from "./dev/vite-api.ts";

// The variables the functions read. Locally they may come from .env.local (git-ignored);
// on Vercel they are project environment variables.
const SERVER_ENV = ["DEMO_SOURCE", "SQUARE_SANDBOX_TOKEN", "DEMO_LIVE_WEATHER", "ANTHROPIC_API_KEY"] as const;

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, import.meta.dirname, "");
  for (const key of SERVER_ENV)
    if (process.env[key] === undefined && env[key] !== undefined) process.env[key] = env[key];

  return {
    plugins: [react(), tailwindcss(), vercelApi()],
    server: { port: 3010 },
    preview: { port: 4173 },
    build: { target: "es2022", sourcemap: true },
    test: {
      include: ["src/**/*.test.ts", "server/**/*.test.ts", "api/**/*.test.ts"],
      environment: "node",
    },
  };
});

import { defineConfig } from "vitest/config";
import path from "node:path";

export default defineConfig({
  resolve: { alias: { "@": path.resolve(import.meta.dirname, "src") } },
  test: {
    environment: "node",
    globalSetup: ["./tests/global-setup.ts"],
    env: {
      DATABASE_URL: "file:./test.db",
      APP_URL: "http://localhost:3000",
      EMAIL_TRANSPORT: "memory",
      DISABLE_SCHEDULER: "1",
      ANTHROPIC_API_KEY: "",
    },
    fileParallelism: false, // tests share one SQLite test database
    testTimeout: 120_000,
  },
});

import { defineConfig } from "vitest/config";
import path from "node:path";

export default defineConfig({
  resolve: { alias: { "@": path.resolve(import.meta.dirname, "src") } },
  test: {
    environment: "node",
    globalSetup: ["./tests/global-setup.ts"],
    env: {
      DATABASE_URL: process.env.TEST_DATABASE_URL || "postgresql://santa:santa@localhost:5432/santa_test",
      DIRECT_URL: process.env.TEST_DATABASE_URL || "postgresql://santa:santa@localhost:5432/santa_test",
      APP_URL: "http://localhost:3000",
      EMAIL_TRANSPORT: "memory",
      DISABLE_SCHEDULER: "1",
      ANTHROPIC_API_KEY: "",
    },
    fileParallelism: false, // tests share one test database
    testTimeout: 120_000,
  },
});

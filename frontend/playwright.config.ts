import { defineConfig } from "@playwright/test";
import { mkdtempSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

// Every run uses a new isolated database, never the user's demo database.
const temp = mkdtempSync(join(tmpdir(), "el-valle-e2e-"));
const root = resolve(import.meta.dirname, "..");
const python =
  process.platform === "win32"
    ? resolve(root, ".venv/Scripts/python.exe")
    : resolve(root, ".venv/bin/python");
const chrome =
  process.platform === "win32" &&
  existsSync("C:/Program Files/Google/Chrome/Application/chrome.exe");
export default defineConfig({
  testDir: "./e2e",
  testMatch: "**/*.e2e.ts",
  workers: 1,
  retries: 0,
  timeout: 60000,
  use: {
    baseURL: "http://127.0.0.1:5174",
    actionTimeout: 15000,
    viewport: { width: 1440, height: 1000 },
    channel: chrome ? "chrome" : undefined,
    trace: "retain-on-failure",
  },
  webServer: [
    {
      command: `"${python}" -m uvicorn backend.main:app --app-dir "${root}" --host 127.0.0.1 --port 8001`,
      url: "http://127.0.0.1:8001/api/health",
      reuseExistingServer: false,
      env: {
        DB_PATH: join(temp, "case.db"),
        JWT_SECRET: "test-only-not-for-production-123456789012345678901234",
        DEMO_PASSWORD: "Local-e2e-test-123456!",
        GROQ_API_KEY: "",
      },
    },
    {
      command:
        "node node_modules/vite/bin/vite.js --host 127.0.0.1 --port 5174 --strictPort",
      url: "http://127.0.0.1:5174",
      reuseExistingServer: false,
      env: { API_PROXY_TARGET: "http://127.0.0.1:8001" },
    },
  ],
});

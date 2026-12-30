import { randomUUID } from "node:crypto";
import type { E2EConfig } from "e2e";
import { web } from "@e2e-dev/web";

// The server and browser independently evaluate this config. Both use the same test-only fixture.
const passkey = "isolated-test-worker-only-fixture-0001";

export default {
  actionTimeout: 10000,
  // Chromium shutdown can exceed the default timeout on Windows.
  cleanupTimeout: 90000,
  secrets: { passkey, local: randomUUID() },
  targets: [{
    engine: web(),
    app: {
      url: "http://127.0.0.1:0",
      command: {
        executable: process.execPath,
        args: ["tests/serve.mjs", "{port}"],
        env: { TEST_PASSKEY: passkey },
        log: ".e2e/logs/app.log",
      },
    },
  }],
} satisfies E2EConfig;

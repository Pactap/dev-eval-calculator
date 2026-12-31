import { fakeNamespace } from "../worker/storage.fake.mjs";
import { createServer } from "vite";
import worker, { SharedState } from "../worker/worker.js";

const stores = new Map();
const preview = process.argv[3] === "--preview";

const server = await createServer({
  envFile: false,
  cacheDir: preview ? "node_modules/.vite-preview" : ".e2e/vite",
  define: { "import.meta.env.VITE_CONFIG_API": preview ? JSON.stringify("/api/preview") : "window.testApi" },
  server: { host: "127.0.0.1", port: Number(process.argv[2]), strictPort: true, open: false, watch: { ignored: ["**/.e2e/**"] }, hmr: false },
  plugins: [{
    name: "isolated-worker",
    configureServer(vite) {
      // Each browser test gets its own namespace, even when tests run concurrently.
      vite.middlewares.use("/api", async (req, res, next) => {
        try {
          const [, namespace, ...path] = req.url.split("/");
          if (!stores.has(namespace)) {
            const env = {
              ADMIN_PASSKEY: process.env.TEST_PASSKEY,
              ALLOWED_ORIGINS: "http://127.0.0.1:" + process.argv[2],
              CONFIG: { get: () => null },
              AUTH_LIMITER: { limit: async () => ({ success: true }) },
            };
            env.SHARED_STATE = fakeNamespace(SharedState, env);
            stores.set(namespace, env);
          }
          const chunks = [];
          for await (const chunk of req) chunks.push(chunk);
          const request = new Request("http://localhost/" + path.join("/"), {
            method: req.method, headers: req.headers,
            body: chunks.length ? Buffer.concat(chunks) : undefined,
          });
          const response = await worker.fetch(request, stores.get(namespace));
          res.writeHead(response.status, Object.fromEntries(response.headers));
          res.end(await response.text());
        } catch (error) { next(error); }
      });
    },
  }],
});
await server.listen();

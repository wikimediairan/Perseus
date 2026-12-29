import { serve } from "@hono/node-server";
import { loadConfig } from "./config.js";
import { MariaStore } from "./db/mariaStore.js";
import { createApp } from "./http/app.js";
import { errorCode, log } from "./util/log.js";

async function main(): Promise<void> {
  const config = loadConfig();
  const store = new MariaStore(config);
  await store.init();

  const app = createApp({ store, config });
  const server = serve({
    fetch: app.fetch,
    hostname: "0.0.0.0",
    port: config.port,
  });

  const shutdown = (signal: string): void => {
    log("api", "info", "shutdown", { signal });
    server.close(() => {
      void store.close().finally(() => process.exit(0));
    });
  };

  process.on("SIGTERM", () => shutdown("SIGTERM"));
  process.on("SIGINT", () => shutdown("SIGINT"));

  log("api", "info", "started", { port: config.port });
}

main().catch((error) => {
  log("api", "error", "fatal", { code: errorCode(error) });
  process.exitCode = 1;
});

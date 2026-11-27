#!/usr/bin/env node
import { BRIDGE_VERSION, startBridgeServer } from "./server.js";

startBridgeServer()
  .then(({ port }) => {
    process.stdout.write(
      `PS5 Payload Hub Bridge v${BRIDGE_VERSION} listening on http://127.0.0.1:${port}\n`,
    );
  })
  .catch((err) => {
    process.stderr.write(
      `Failed to start PS5 Payload Hub Bridge: ${err instanceof Error ? err.message : String(err)}\n`,
    );
    process.exitCode = 1;
  });

import http from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  DEFAULT_ELFLDR_PORT,
  DownloadError,
  MAX_PAYLOAD_BYTES,
  PayloadTooLargeError,
  downloadAllowedPayload,
  isAllowedDownloadUrl,
  isAllowedLanHost,
  sendBufferToElfldr,
  testPs5Connection,
  validatePort,
  verifySha256,
} from "./core.js";

export const BRIDGE_VERSION = "0.1.0";
export const DEFAULT_BRIDGE_PORT = 47921;
const MAX_JSON_BODY_BYTES = 64 * 1024;

const LOCALHOST_ORIGIN_RE = /^http:\/\/(?:localhost|127\.0\.0\.1)(?::\d{1,5})?$/;
const VERCEL_ORIGIN_RE = /^https:\/\/(?:[a-z0-9-]+\.)+vercel\.app$/i;

export interface BridgeServerOptions {
  port?: number;
  hubOrigin?: string;
  downloadPayload?: (url: string) => Promise<Buffer>;
}

interface TestPs5Body {
  host?: unknown;
  port?: unknown;
}

interface SendPayloadBody {
  host?: unknown;
  port?: unknown;
  downloadUrl?: unknown;
  expectedSha256?: unknown;
  assetName?: unknown;
}

/**
 * Checks whether an HTTP Origin header is authorized to access the local bridge.
 */
export function isAllowedCorsOrigin(origin: string, hubOriginEnv?: string): boolean {
  if (LOCALHOST_ORIGIN_RE.test(origin) || VERCEL_ORIGIN_RE.test(origin)) {
    return true;
  }

  if (hubOriginEnv) {
    const allowed = hubOriginEnv
      .split(",")
      .map((entry) => entry.trim())
      .filter(Boolean);
    if (allowed.includes(origin)) {
      return true;
    }
  }

  return false;
}

function sendJson(
  res: http.ServerResponse,
  statusCode: number,
  payload: unknown,
  corsOrigin?: string,
): void {
  const body = JSON.stringify(payload);
  const headers: Record<string, string> = {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
  };

  if (corsOrigin) {
    headers["Access-Control-Allow-Origin"] = corsOrigin;
    headers["Vary"] = "Origin";
  }

  res.writeHead(statusCode, headers);
  res.end(body);
}

function readJsonBody<T>(req: http.IncomingMessage): Promise<T> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let totalBytes = 0;

    req.on("data", (chunk: Buffer) => {
      totalBytes += chunk.byteLength;
      if (totalBytes > MAX_JSON_BODY_BYTES) {
        req.destroy();
        reject(new Error("Request body too large."));
        return;
      }
      chunks.push(chunk);
    });

    req.on("end", () => {
      try {
        const raw = Buffer.concat(chunks).toString("utf8");
        if (!raw.trim()) {
          reject(new Error("Empty JSON request body."));
          return;
        }
        resolve(JSON.parse(raw) as T);
      } catch {
        reject(new Error("Invalid JSON request body."));
      }
    });

    req.on("error", (err) => {
      reject(err);
    });
  });
}

function resolveBridgePort(overridePort?: number): number {
  if (overridePort !== undefined) {
    return overridePort;
  }
  const envPort = process.env.BRIDGE_PORT;
  if (!envPort) {
    return DEFAULT_BRIDGE_PORT;
  }
  const parsed = Number(envPort);
  return validatePort(parsed);
}

/**
 * Creates the local HTTP bridge server for PS5 Payload Hub.
 */
export function createBridgeServer(options: BridgeServerOptions = {}): http.Server {
  const configuredPort = resolveBridgePort(options.port);
  const downloader = options.downloadPayload ?? ((url: string) => downloadAllowedPayload(url, MAX_PAYLOAD_BYTES));

  const server = http.createServer(async (req, res) => {
    const originHeader = req.headers.origin;
    const hubOriginEnv = options.hubOrigin ?? process.env.HUB_ORIGIN;
    const corsAllowed = originHeader ? isAllowedCorsOrigin(originHeader, hubOriginEnv) : true;
    const corsOrigin = originHeader && corsAllowed ? originHeader : undefined;

    if (req.method === "OPTIONS") {
      if (!corsAllowed) {
        res.writeHead(403, { "Content-Type": "application/json; charset=utf-8" });
        res.end(JSON.stringify({ error: "Origin not allowed." }));
        return;
      }

      const headers: Record<string, string> = {
        "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
        "Access-Control-Allow-Headers": "Content-Type",
        "Access-Control-Allow-Private-Network": "true",
        "Vary": "Origin",
      };
      if (corsOrigin) {
        headers["Access-Control-Allow-Origin"] = corsOrigin;
      }
      res.writeHead(204, headers);
      res.end();
      return;
    }

    if (originHeader && !corsAllowed) {
      sendJson(res, 403, { error: "Origin not allowed." });
      return;
    }

    const requestUrl = new URL(req.url ?? "/", "http://127.0.0.1");

    if (req.method === "GET" && requestUrl.pathname === "/health") {
      const addr = server.address();
      const activePort = addr && typeof addr !== "string" ? addr.port : configuredPort;
      sendJson(
        res,
        200,
        { ok: true, version: BRIDGE_VERSION, port: activePort },
        corsOrigin,
      );
      return;
    }

    if (req.method === "POST" && requestUrl.pathname === "/test-ps5") {
      let body: TestPs5Body;
      try {
        body = await readJsonBody<TestPs5Body>(req);
      } catch (err) {
        sendJson(
          res,
          400,
          { error: err instanceof Error ? err.message : "Invalid request body." },
          corsOrigin,
        );
        return;
      }

      const host = typeof body.host === "string" ? body.host : "";
      if (!isAllowedLanHost(host)) {
        sendJson(
          res,
          400,
          { error: "Invalid PS5 host: expected a private LAN IPv4 address or .local hostname." },
          corsOrigin,
        );
        return;
      }

      let port = DEFAULT_ELFLDR_PORT;
      if (body.port !== undefined) {
        if (typeof body.port !== "number") {
          sendJson(res, 400, { error: "Invalid port: expected a number." }, corsOrigin);
          return;
        }
        try {
          port = validatePort(body.port);
        } catch (err) {
          sendJson(
            res,
            400,
            { error: err instanceof Error ? err.message : "Invalid port." },
            corsOrigin,
          );
          return;
        }
      }

      try {
        const result = await testPs5Connection(host, port);
        sendJson(res, 200, result, corsOrigin);
      } catch (err) {
        sendJson(
          res,
          500,
          { error: err instanceof Error ? err.message : "Connection test failed." },
          corsOrigin,
        );
      }
      return;
    }

    if (req.method === "POST" && requestUrl.pathname === "/send-payload") {
      let body: SendPayloadBody;
      try {
        body = await readJsonBody<SendPayloadBody>(req);
      } catch (err) {
        sendJson(
          res,
          400,
          { error: err instanceof Error ? err.message : "Invalid request body." },
          corsOrigin,
        );
        return;
      }

      const host = typeof body.host === "string" ? body.host : "";
      if (!isAllowedLanHost(host)) {
        sendJson(
          res,
          400,
          { error: "Invalid PS5 host: expected a private LAN IPv4 address or .local hostname." },
          corsOrigin,
        );
        return;
      }

      let port = DEFAULT_ELFLDR_PORT;
      if (body.port !== undefined) {
        if (typeof body.port !== "number") {
          sendJson(res, 400, { error: "Invalid port: expected a number." }, corsOrigin);
          return;
        }
        try {
          port = validatePort(body.port);
        } catch (err) {
          sendJson(
            res,
            400,
            { error: err instanceof Error ? err.message : "Invalid port." },
            corsOrigin,
          );
          return;
        }
      }

      const downloadUrl = typeof body.downloadUrl === "string" ? body.downloadUrl : "";
      if (!isAllowedDownloadUrl(downloadUrl)) {
        sendJson(
          res,
          400,
          { error: "Invalid downloadUrl: only official GitHub HTTPS release URLs are permitted." },
          corsOrigin,
        );
        return;
      }

      const assetName = typeof body.assetName === "string" ? body.assetName.trim() : "";
      if (!assetName) {
        sendJson(res, 400, { error: "Missing assetName." }, corsOrigin);
        return;
      }

      const expectedSha256 =
        typeof body.expectedSha256 === "string" ? body.expectedSha256.trim() : "";

      let payloadBuffer: Buffer;
      try {
        payloadBuffer = await downloader(downloadUrl);
      } catch (err) {
        if (err instanceof PayloadTooLargeError) {
          sendJson(res, 413, { error: err.message }, corsOrigin);
          return;
        }
        if (err instanceof DownloadError) {
          sendJson(res, 502, { error: err.message }, corsOrigin);
          return;
        }
        sendJson(
          res,
          502,
          { error: err instanceof Error ? err.message : "Failed to download payload." },
          corsOrigin,
        );
        return;
      }

      const sha256Verified = expectedSha256.length > 0;
      if (sha256Verified && !verifySha256(payloadBuffer, expectedSha256)) {
        sendJson(
          res,
          422,
          { error: `SHA-256 checksum mismatch for ${assetName}. Transfer aborted before connecting to PS5.` },
          corsOrigin,
        );
        return;
      }

      try {
        const { bytesSent } = await sendBufferToElfldr(host, port, payloadBuffer);
        sendJson(res, 200, { ok: true, bytesSent, sha256Verified }, corsOrigin);
      } catch (err) {
        sendJson(
          res,
          502,
          { error: err instanceof Error ? err.message : "Failed to send payload to elfldr." },
          corsOrigin,
        );
      }
      return;
    }

    sendJson(res, 404, { error: "Not found." }, corsOrigin);
  });

  return server;
}

/**
 * Starts the HTTP bridge server listening strictly on 127.0.0.1.
 */
export function startBridgeServer(
  options: BridgeServerOptions = {},
): Promise<{ server: http.Server; port: number }> {
  const port = resolveBridgePort(options.port);
  const server = createBridgeServer({ ...options, port });

  return new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(port, "127.0.0.1", () => {
      server.removeListener("error", reject);
      const addr = server.address();
      const boundPort = addr && typeof addr !== "string" ? addr.port : port;
      resolve({ server, port: boundPort });
    });
  });
}

const isDirectEntry =
  typeof process.argv[1] === "string" &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isDirectEntry) {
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
}

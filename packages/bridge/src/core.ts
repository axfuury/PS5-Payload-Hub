import crypto from "node:crypto";
import net from "node:net";

export const DEFAULT_ELFLDR_PORT = 9021;
export const DEFAULT_TCP_TIMEOUT_MS = 10_000;
export const MAX_PAYLOAD_BYTES = 100 * 1024 * 1024;
const MAX_REDIRECTS = 5;

const ALLOWED_DOWNLOAD_HOSTS = new Set([
  "github.com",
  "objects.githubusercontent.com",
  "release-assets.githubusercontent.com",
]);

const IPV4_OCTET_RE = /^(0|[1-9]\d{0,2})$/;
const MDNS_LABEL_RE = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/i;

/**
 * Validates that the target host is an allowed private LAN IPv4 address
 * (`192.168.x.x`, `10.x.x.x`, `172.16-31.x.x`, `127.0.0.1`) or a valid `.local` hostname.
 */
export function isAllowedLanHost(host: string): boolean {
  if (typeof host !== "string" || host.length === 0 || host !== host.trim()) {
    return false;
  }

  const parts = host.split(".");
  if (parts.length === 4 && parts.every((part) => IPV4_OCTET_RE.test(part))) {
    const octets = parts.map((part) => Number(part));
    if (octets.some((octet) => octet < 0 || octet > 255)) {
      return false;
    }

    const [a, b, c, d] = octets;
    if (a === 127 && b === 0 && c === 0 && d === 1) {
      return true;
    }
    if (a === 10) {
      return true;
    }
    if (a === 192 && b === 168) {
      return true;
    }
    if (a === 172 && b >= 16 && b <= 31) {
      return true;
    }
    return false;
  }

  const lower = host.toLowerCase();
  if (!lower.endsWith(".local") || host.length > 253) {
    return false;
  }

  const withoutSuffix = lower.slice(0, -".local".length);
  if (withoutSuffix.length === 0) {
    return false;
  }

  const labels = withoutSuffix.split(".");
  return labels.every((label) => MDNS_LABEL_RE.test(label));
}

/**
 * Validates that a payload download URL uses HTTPS and points exclusively
 * to an official GitHub release or release-asset CDN host.
 */
export function isAllowedDownloadUrl(url: string): boolean {
  if (typeof url !== "string" || url.length === 0 || url !== url.trim()) {
    return false;
  }

  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return false;
  }

  if (parsed.protocol !== "https:") {
    return false;
  }
  if (parsed.username !== "" || parsed.password !== "") {
    return false;
  }
  if (parsed.port !== "") {
    return false;
  }
  if (!ALLOWED_DOWNLOAD_HOSTS.has(parsed.hostname.toLowerCase())) {
    return false;
  }
  return parsed.pathname.length > 1;
}

/**
 * Performs a timing-safe, case-insensitive SHA-256 verification against expected hex.
 */
export function verifySha256(buffer: Buffer, expectedHex: string): boolean {
  if (!Buffer.isBuffer(buffer) || typeof expectedHex !== "string") {
    return false;
  }

  const normalized = expectedHex.trim().toLowerCase();
  if (!/^[0-9a-f]{64}$/.test(normalized)) {
    return false;
  }

  const actual = crypto.createHash("sha256").update(buffer).digest();
  const expected = Buffer.from(normalized, "hex");
  return actual.length === expected.length && crypto.timingSafeEqual(actual, expected);
}

/**
 * Validates a TCP port number in the inclusive range 1..65535.
 */
export function validatePort(port: number): number {
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error(`Invalid TCP port "${String(port)}": expected an integer between 1 and 65535.`);
  }
  return port;
}

/**
 * Connects to elfldr over TCP on the local network and streams the payload buffer.
 */
export function sendBufferToElfldr(
  host: string,
  port: number = DEFAULT_ELFLDR_PORT,
  payload: Buffer,
  timeoutMs: number = DEFAULT_TCP_TIMEOUT_MS,
): Promise<{ bytesSent: number }> {
  if (!isAllowedLanHost(host)) {
    return Promise.reject(
      new Error(`Host "${host}" is not an allowed private LAN IPv4 address or .local hostname.`),
    );
  }

  try {
    validatePort(port);
  } catch (err) {
    return Promise.reject(err);
  }

  if (!Buffer.isBuffer(payload)) {
    return Promise.reject(new Error("Payload must be a Buffer."));
  }

  return new Promise((resolve, reject) => {
    const socket = net.createConnection({ host, port });
    let settled = false;
    let writeFinished = false;

    const cleanup = (): void => {
      socket.setTimeout(0);
    };

    const fail = (err: Error): void => {
      if (settled) return;
      settled = true;
      cleanup();
      socket.destroy();
      reject(err);
    };

    const succeed = (): void => {
      if (settled) return;
      settled = true;
      cleanup();
      resolve({ bytesSent: payload.byteLength });
    };

    socket.setTimeout(timeoutMs);

    socket.once("timeout", () => {
      fail(new Error(`TCP connection to ${host}:${port} timed out after ${timeoutMs}ms.`));
    });

    socket.once("error", (err) => {
      fail(new Error(`Failed to send payload to ${host}:${port}: ${err.message}`));
    });

    socket.once("close", (hadError) => {
      if (!settled && !writeFinished) {
        fail(
          new Error(
            hadError
              ? `TCP socket to ${host}:${port} closed with an error before transfer finished.`
              : `TCP socket to ${host}:${port} closed before transfer finished.`,
          ),
        );
      }
    });

    socket.once("connect", () => {
      socket.write(payload, (writeErr) => {
        if (writeErr) {
          fail(new Error(`Failed to write payload bytes to ${host}:${port}: ${writeErr.message}`));
          return;
        }
        socket.end(() => {
          writeFinished = true;
          succeed();
        });
      });
    });
  });
}

/**
 * Tests TCP reachability to a PS5 elfldr endpoint and measures connection latency in ms.
 */
export function testPs5Connection(
  host: string,
  port: number = DEFAULT_ELFLDR_PORT,
  timeoutMs: number = 3000,
): Promise<{ reachable: boolean; latencyMs: number }> {
  if (!isAllowedLanHost(host)) {
    return Promise.reject(
      new Error(`Host "${host}" is not an allowed private LAN IPv4 address or .local hostname.`),
    );
  }

  try {
    validatePort(port);
  } catch (err) {
    return Promise.reject(err);
  }

  return new Promise((resolve) => {
    const startedAt = performance.now();
    const socket = net.createConnection({ host, port });
    let settled = false;

    const finish = (reachable: boolean): void => {
      if (settled) return;
      settled = true;
      socket.setTimeout(0);
      socket.destroy();
      const latencyMs = Math.max(0, Math.round(performance.now() - startedAt));
      resolve({ reachable, latencyMs });
    };

    socket.setTimeout(timeoutMs);
    socket.once("connect", () => finish(true));
    socket.once("timeout", () => finish(false));
    socket.once("error", () => finish(false));
  });
}

export class PayloadTooLargeError extends Error {
  constructor(limitBytes: number) {
    super(`Downloaded payload exceeds maximum allowed size of ${limitBytes} bytes.`);
    this.name = "PayloadTooLargeError";
  }
}

export class DownloadError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "DownloadError";
  }
}

/**
 * Downloads a release asset from an allowlisted GitHub HTTPS URL, enforcing
 * redirect allowlisting and a hard byte limit.
 */
export async function downloadAllowedPayload(
  initialUrl: string,
  maxBytes: number = MAX_PAYLOAD_BYTES,
): Promise<Buffer> {
  let currentUrl = initialUrl;

  for (let redirects = 0; redirects <= MAX_REDIRECTS; redirects += 1) {
    if (!isAllowedDownloadUrl(currentUrl)) {
      throw new DownloadError(`Disallowed download URL host: "${currentUrl}".`);
    }

    const response = await fetch(currentUrl, {
      method: "GET",
      redirect: "manual",
      headers: {
        "User-Agent": "ps5-payload-hub-bridge/0.1.0",
      },
    });

    if (response.status >= 300 && response.status < 400) {
      const location = response.headers.get("location");
      if (!location) {
        throw new DownloadError(`Redirect (${response.status}) missing Location header.`);
      }
      const nextUrl = new URL(location, currentUrl).toString();
      if (!isAllowedDownloadUrl(nextUrl)) {
        throw new DownloadError(`Redirect target is not an allowlisted GitHub host: "${nextUrl}".`);
      }
      currentUrl = nextUrl;
      continue;
    }

    if (!response.ok) {
      throw new DownloadError(`GitHub download failed with HTTP ${response.status}.`);
    }

    const contentLengthHeader = response.headers.get("content-length");
    if (contentLengthHeader) {
      const declaredSize = Number(contentLengthHeader);
      if (Number.isFinite(declaredSize) && declaredSize > maxBytes) {
        throw new PayloadTooLargeError(maxBytes);
      }
    }

    if (!response.body) {
      const ab = await response.arrayBuffer();
      if (ab.byteLength > maxBytes) {
        throw new PayloadTooLargeError(maxBytes);
      }
      return Buffer.from(ab);
    }

    const reader = response.body.getReader();
    const chunks: Buffer[] = [];
    let totalBytes = 0;

    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!value) continue;

      totalBytes += value.byteLength;
      if (totalBytes > maxBytes) {
        await reader.cancel().catch(() => undefined);
        throw new PayloadTooLargeError(maxBytes);
      }
      chunks.push(Buffer.from(value));
    }

    return Buffer.concat(chunks, totalBytes);
  }

  throw new DownloadError(`Exceeded maximum redirect count (${MAX_REDIRECTS}).`);
}

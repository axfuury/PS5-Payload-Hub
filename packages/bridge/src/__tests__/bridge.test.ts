// @vitest-environment node
import crypto from "node:crypto";
import http from "node:http";
import net from "node:net";
import { afterEach, describe, expect, it } from "vitest";
import {
  isAllowedDownloadUrl,
  isAllowedLanHost,
  sendBufferToElfldr,
  testPs5Connection,
  verifySha256,
} from "../core.js";
import { createBridgeServer } from "../server.js";

function listenTcpServer(
  onConnection?: (socket: net.Socket, chunks: Buffer[]) => void,
): Promise<{ server: net.Server; port: number; received: () => Buffer }> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    const server = net.createServer((socket) => {
      if (onConnection) {
        onConnection(socket, chunks);
        return;
      }
      socket.on("data", (chunk) => chunks.push(chunk));
    });
    server.on("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const addr = server.address();
      if (!addr || typeof addr === "string") {
        reject(new Error("Expected numeric TCP server address"));
        return;
      }
      resolve({
        server,
        port: addr.port,
        received: () => Buffer.concat(chunks),
      });
    });
  });
}

function closeServer(server: net.Server | http.Server): Promise<void> {
  return new Promise((resolve) => {
    server.close(() => resolve());
  });
}

describe("isAllowedLanHost", () => {
  it("accepts private IPv4 ranges, 127.0.0.1, and .local hostnames", () => {
    expect(isAllowedLanHost("192.168.1.50")).toBe(true);
    expect(isAllowedLanHost("192.168.0.1")).toBe(true);
    expect(isAllowedLanHost("10.0.0.1")).toBe(true);
    expect(isAllowedLanHost("10.255.255.254")).toBe(true);
    expect(isAllowedLanHost("172.16.0.1")).toBe(true);
    expect(isAllowedLanHost("172.31.255.254")).toBe(true);
    expect(isAllowedLanHost("127.0.0.1")).toBe(true);
    expect(isAllowedLanHost("ps5.local")).toBe(true);
    expect(isAllowedLanHost("my-ps5.local")).toBe(true);
    expect(isAllowedLanHost("PS5-LivingRoom.local")).toBe(true);
  });

  it("rejects public IPs, invalid octets, non-.local domains, and malformed inputs", () => {
    expect(isAllowedLanHost("")).toBe(false);
    expect(isAllowedLanHost("   ")).toBe(false);
    expect(isAllowedLanHost("8.8.8.8")).toBe(false);
    expect(isAllowedLanHost("1.1.1.1")).toBe(false);
    expect(isAllowedLanHost("172.15.255.255")).toBe(false);
    expect(isAllowedLanHost("172.32.0.1")).toBe(false);
    expect(isAllowedLanHost("127.0.0.2")).toBe(false);
    expect(isAllowedLanHost("192.168.1.256")).toBe(false);
    expect(isAllowedLanHost("192.168.01.1")).toBe(false);
    expect(isAllowedLanHost("192.168.1")).toBe(false);
    expect(isAllowedLanHost("example.com")).toBe(false);
    expect(isAllowedLanHost(".local")).toBe(false);
    expect(isAllowedLanHost("-bad.local")).toBe(false);
    expect(isAllowedLanHost("ps5.local:9021")).toBe(false);
    expect(isAllowedLanHost("http://192.168.1.10")).toBe(false);
  });
});

describe("isAllowedDownloadUrl", () => {
  it("accepts HTTPS URLs from official GitHub release hosts", () => {
    expect(
      isAllowedDownloadUrl(
        "https://github.com/ps5-payload-dev/elfldr/releases/download/v0.19/elfldr-ps5.elf",
      ),
    ).toBe(true);
    expect(
      isAllowedDownloadUrl(
        "https://objects.githubusercontent.com/github-production-release-asset-2e65be/12345?X-Amz-Signature=abc",
      ),
    ).toBe(true);
    expect(
      isAllowedDownloadUrl(
        "https://release-assets.githubusercontent.com/github-production-release-asset/67890",
      ),
    ).toBe(true);
  });

  it("rejects non-HTTPS, non-GitHub hosts, ports, credentials, and invalid URLs", () => {
    expect(isAllowedDownloadUrl("http://github.com/owner/repo/releases/download/v1/a.elf")).toBe(
      false,
    );
    expect(isAllowedDownloadUrl("https://evil.example.com/a.elf")).toBe(false);
    expect(isAllowedDownloadUrl("https://github.com.evil.com/a.elf")).toBe(false);
    expect(isAllowedDownloadUrl("https://user:pass@github.com/owner/repo")).toBe(false);
    expect(isAllowedDownloadUrl("https://github.com:8443/owner/repo")).toBe(false);
    expect(isAllowedDownloadUrl("https://github.com/")).toBe(false);
    expect(isAllowedDownloadUrl("file:///tmp/payload.elf")).toBe(false);
    expect(isAllowedDownloadUrl("")).toBe(false);
    expect(isAllowedDownloadUrl("not a url")).toBe(false);
  });
});

describe("verifySha256", () => {
  const payload = Buffer.from("ps5-elfldr-test-binary-v1");
  const digestHex = crypto.createHash("sha256").update(payload).digest("hex");

  it("returns true for matching lowercase and uppercase SHA-256 hex", () => {
    expect(verifySha256(payload, digestHex.toLowerCase())).toBe(true);
    expect(verifySha256(payload, digestHex.toUpperCase())).toBe(true);
    expect(verifySha256(payload, `  ${digestHex}  `)).toBe(true);
  });

  it("returns false for mismatched or malformed SHA-256 hex", () => {
    const flipped = (digestHex[0] === "a" ? "b" : "a") + digestHex.slice(1);
    expect(verifySha256(payload, flipped)).toBe(false);
    expect(verifySha256(payload, "deadbeef")).toBe(false);
    expect(verifySha256(payload, "")).toBe(false);
    expect(verifySha256(payload, "z".repeat(64))).toBe(false);
  });
});

describe("sendBufferToElfldr & testPs5Connection", () => {
  const openServers: Array<net.Server | http.Server> = [];

  afterEach(async () => {
    while (openServers.length > 0) {
      const srv = openServers.pop();
      if (srv) {
        await closeServer(srv);
      }
    }
  });

  it("sends the full payload buffer to a TCP elfldr server on localhost", async () => {
    const { server, port, received } = await listenTcpServer();
    openServers.push(server);

    const payload = Buffer.from([0x7f, 0x45, 0x4c, 0x46, 0x01, 0x02, 0x03, 0x04]);
    const result = await sendBufferToElfldr("127.0.0.1", port, payload, 3000);

    expect(result).toEqual({ bytesSent: payload.byteLength });
    await new Promise((r) => setTimeout(r, 20));
    expect(received().equals(payload)).toBe(true);
  });

  it("rejects disallowed host or invalid port before opening a socket", async () => {
    const payload = Buffer.from("elf");
    await expect(sendBufferToElfldr("8.8.8.8", 9021, payload)).rejects.toThrow();
    await expect(sendBufferToElfldr("127.0.0.1", 0, payload)).rejects.toThrow();
    await expect(sendBufferToElfldr("127.0.0.1", 70000, payload)).rejects.toThrow();
  });

  it("reports reachable true when TCP server accepts and false when port is closed", async () => {
    const { server, port } = await listenTcpServer();
    openServers.push(server);

    const reachable = await testPs5Connection("127.0.0.1", port, 2000);
    expect(reachable.reachable).toBe(true);
    expect(reachable.latencyMs).toBeGreaterThanOrEqual(0);

    await closeServer(server);
    openServers.pop();

    const unreachable = await testPs5Connection("127.0.0.1", port, 1000);
    expect(unreachable.reachable).toBe(false);
    expect(unreachable.latencyMs).toBeGreaterThanOrEqual(0);
  });
});

describe("bridge HTTP server", () => {
  const openServers: Array<net.Server | http.Server> = [];

  afterEach(async () => {
    while (openServers.length > 0) {
      const srv = openServers.pop();
      if (srv) {
        await closeServer(srv);
      }
    }
  });

  it("serves GET /health with CORS headers for localhost origins", async () => {
    const server = createBridgeServer({ port: 0 });
    openServers.push(server);

    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", () => resolve()));
    const addr = server.address();
    if (!addr || typeof addr === "string") {
      throw new Error("Expected numeric HTTP port");
    }

    const res = await fetch(`http://127.0.0.1:${addr.port}/health`, {
      headers: { Origin: "http://localhost:3000" },
    });
    expect(res.status).toBe(200);
    expect(res.headers.get("access-control-allow-origin")).toBe("http://localhost:3000");
    const json = (await res.json()) as { ok: boolean; version: string; port: number };
    expect(json.ok).toBe(true);
    expect(json.version).toBe("0.1.0");
  });

  it("returns 422 before touching PS5 when expectedSha256 mismatches downloaded bytes", async () => {
    let ps5Touched = false;
    const tcpServer = await listenTcpServer((socket) => {
      ps5Touched = true;
      socket.destroy();
    });
    openServers.push(tcpServer.server);

    const fakePayload = Buffer.from("malicious-or-corrupt-elf");
    const server = createBridgeServer({
      port: 0,
      downloadPayload: async () => fakePayload,
    });
    openServers.push(server);

    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", () => resolve()));
    const addr = server.address();
    if (!addr || typeof addr === "string") {
      throw new Error("Expected numeric HTTP port");
    }

    const res = await fetch(`http://127.0.0.1:${addr.port}/send-payload`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Origin: "https://ps5-hub.vercel.app",
      },
      body: JSON.stringify({
        host: "127.0.0.1",
        port: tcpServer.port,
        downloadUrl: "https://github.com/ps5-payload-dev/elfldr/releases/download/v0.19/elfldr-ps5.elf",
        expectedSha256: "0".repeat(64),
        assetName: "elfldr-ps5.elf",
      }),
    });

    expect(res.status).toBe(422);
    expect(res.headers.get("access-control-allow-origin")).toBe("https://ps5-hub.vercel.app");
    expect(ps5Touched).toBe(false);
  });

  it("downloads, verifies SHA-256, and streams payload to elfldr on POST /send-payload", async () => {
    const tcpServer = await listenTcpServer();
    openServers.push(tcpServer.server);

    const validPayload = Buffer.from("valid-ps5-elf-binary");
    const validSha = crypto.createHash("sha256").update(validPayload).digest("hex");

    const server = createBridgeServer({
      port: 0,
      downloadPayload: async () => validPayload,
    });
    openServers.push(server);

    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", () => resolve()));
    const addr = server.address();
    if (!addr || typeof addr === "string") {
      throw new Error("Expected numeric HTTP port");
    }

    const res = await fetch(`http://127.0.0.1:${addr.port}/send-payload`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        host: "127.0.0.1",
        port: tcpServer.port,
        downloadUrl: "https://github.com/ps5-payload-dev/elfldr/releases/download/v0.19/elfldr-ps5.elf",
        expectedSha256: validSha,
        assetName: "elfldr-ps5.elf",
      }),
    });

    expect(res.status).toBe(200);
    const json = (await res.json()) as { ok: boolean; bytesSent: number; sha256Verified: boolean };
    expect(json).toEqual({
      ok: true,
      bytesSent: validPayload.byteLength,
      sha256Verified: true,
    });
    await new Promise((r) => setTimeout(r, 20));
    expect(tcpServer.received().equals(validPayload)).toBe(true);
  });
});

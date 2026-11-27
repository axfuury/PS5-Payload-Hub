const BRIDGE_CONFIG_KEY = "ps5_hub_bridge_config";

export const DEFAULT_BRIDGE_PORT = 47921;
export const DEFAULT_PS5_PORT = 9021;

export interface BridgeConfig {
  ps5Host: string;
  ps5Port: number;
  bridgePort: number;
}

export interface BridgeHealthResult {
  online: boolean;
  version?: string;
  port?: number;
}

export interface Ps5ReachabilityResult {
  ok: boolean;
  reachable: boolean;
  latencyMs?: number;
  error?: string;
}

export interface SendPayloadParams {
  host: string;
  port?: number;
  downloadUrl: string;
  expectedSha256?: string;
  assetName: string;
  bridgePort?: number;
}

export interface SendPayloadResult {
  ok: boolean;
  bytesSent?: number;
  sha256Verified?: boolean;
  error?: string;
}

const IPV4_OCTET_RE = /^(0|[1-9]\d{0,2})$/;
const MDNS_LABEL_RE = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/i;

/**
 * Validates whether a host string is a private LAN IPv4 address or `.local` hostname.
 */
export function isValidLanHost(host: string): boolean {
  const trimmed = host.trim();
  if (!trimmed || trimmed !== host) return false;

  const parts = trimmed.split(".");
  if (parts.length === 4 && parts.every((part) => IPV4_OCTET_RE.test(part))) {
    const octets = parts.map((p) => Number(p));
    if (octets.some((o) => o < 0 || o > 255)) return false;
    const [a, b, c, d] = octets;
    if (a === 127 && b === 0 && c === 0 && d === 1) return true;
    if (a === 10) return true;
    if (a === 192 && b === 168) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    return false;
  }

  const lower = trimmed.toLowerCase();
  if (!lower.endsWith(".local") || trimmed.length > 253) return false;
  const base = lower.slice(0, -".local".length);
  if (!base) return false;
  return base.split(".").every((label) => MDNS_LABEL_RE.test(label));
}

function sanitizePort(port: unknown, fallback: number): number {
  const num = typeof port === "number" ? port : Number(port);
  if (Number.isInteger(num) && num >= 1 && num <= 65535) {
    return num;
  }
  return fallback;
}

const DEFAULT_BRIDGE_CONFIG: BridgeConfig = {
  ps5Host: "",
  ps5Port: DEFAULT_PS5_PORT,
  bridgePort: DEFAULT_BRIDGE_PORT,
};

let cachedBridgeConfig: BridgeConfig | null = null;
const bridgeConfigListeners = new Set<() => void>();

function notifyBridgeConfigListeners(): void {
  for (const listener of bridgeConfigListeners) {
    listener();
  }
}

export function subscribeBridgeConfig(listener: () => void): () => void {
  bridgeConfigListeners.add(listener);
  if (typeof window !== "undefined") {
    const onStorage = (event: StorageEvent) => {
      if (event.key === BRIDGE_CONFIG_KEY) {
        cachedBridgeConfig = null;
        listener();
      }
    };
    window.addEventListener("storage", onStorage);
    return () => {
      bridgeConfigListeners.delete(listener);
      window.removeEventListener("storage", onStorage);
    };
  }
  return () => {
    bridgeConfigListeners.delete(listener);
  };
}

export function getBridgeConfigServerSnapshot(): BridgeConfig {
  return DEFAULT_BRIDGE_CONFIG;
}

export function getBridgeConfigSnapshot(): BridgeConfig {
  if (typeof window === "undefined") {
    return DEFAULT_BRIDGE_CONFIG;
  }
  if (!cachedBridgeConfig) {
    cachedBridgeConfig = loadBridgeConfig();
  }
  return cachedBridgeConfig;
}

export function getDefaultBridgeConfig(): BridgeConfig {
  return DEFAULT_BRIDGE_CONFIG;
}

/**
 * Loads persisted PS5 & local bridge settings from localStorage.
 */
export function loadBridgeConfig(): BridgeConfig {
  const defaults = getDefaultBridgeConfig();
  if (typeof window === "undefined") {
    return defaults;
  }

  try {
    const raw = window.localStorage.getItem(BRIDGE_CONFIG_KEY);
    if (!raw) return defaults;
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return defaults;
    }
    const obj = parsed as Record<string, unknown>;
    return {
      ps5Host: typeof obj.ps5Host === "string" ? obj.ps5Host.trim() : "",
      ps5Port: sanitizePort(obj.ps5Port, DEFAULT_PS5_PORT),
      bridgePort: sanitizePort(obj.bridgePort, DEFAULT_BRIDGE_PORT),
    };
  } catch {
    return defaults;
  }
}

/**
 * Persists PS5 & local bridge settings to localStorage.
 */
export function saveBridgeConfig(config: BridgeConfig): BridgeConfig {
  const clean: BridgeConfig = {
    ps5Host: config.ps5Host.trim(),
    ps5Port: sanitizePort(config.ps5Port, DEFAULT_PS5_PORT),
    bridgePort: sanitizePort(config.bridgePort, DEFAULT_BRIDGE_PORT),
  };

  cachedBridgeConfig = clean;

  if (typeof window !== "undefined") {
    try {
      window.localStorage.setItem(BRIDGE_CONFIG_KEY, JSON.stringify(clean));
    } catch {
      // Ignore storage errors
    }
  }

  notifyBridgeConfigListeners();
  return clean;
}

function bridgeBaseUrl(bridgePort?: number): string {
  const port = sanitizePort(bridgePort, DEFAULT_BRIDGE_PORT);
  return `http://127.0.0.1:${port}`;
}

async function fetchWithTimeout(
  url: string,
  init: RequestInit,
  timeoutMs: number,
): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, {
      ...init,
      signal: controller.signal,
    });
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Checks whether the local bridge daemon is running on `127.0.0.1`.
 */
export async function checkBridgeHealth(bridgePort?: number): Promise<BridgeHealthResult> {
  try {
    const res = await fetchWithTimeout(
      `${bridgeBaseUrl(bridgePort)}/health`,
      { method: "GET", cache: "no-store" },
      1200,
    );

    if (!res.ok) {
      return { online: false };
    }

    const data = (await res.json()) as { ok?: boolean; version?: string; port?: number };
    return {
      online: Boolean(data.ok),
      version: typeof data.version === "string" ? data.version : undefined,
      port: typeof data.port === "number" ? data.port : undefined,
    };
  } catch {
    return { online: false };
  }
}

/**
 * Tests TCP reachability to the PS5 loader port via the local bridge.
 */
export async function testPs5Reachability(
  host: string,
  port: number = DEFAULT_PS5_PORT,
  bridgePort?: number,
): Promise<Ps5ReachabilityResult> {
  try {
    const res = await fetchWithTimeout(
      `${bridgeBaseUrl(bridgePort)}/test-ps5`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          host: host.trim(),
          port: sanitizePort(port, DEFAULT_PS5_PORT),
        }),
      },
      5000,
    );

    const data = (await res.json().catch(() => ({}))) as {
      reachable?: boolean;
      latencyMs?: number;
      error?: string;
    };

    if (!res.ok) {
      return {
        ok: false,
        reachable: false,
        error: data.error ?? "Não foi possível testar a conexão com o console.",
      };
    }

    return {
      ok: true,
      reachable: Boolean(data.reachable),
      latencyMs: typeof data.latencyMs === "number" ? data.latencyMs : undefined,
    };
  } catch {
    return {
      ok: false,
      reachable: false,
      error: "Ponte local indisponível. Inicie o serviço local neste computador e tente novamente.",
    };
  }
}

/**
 * Instructs the local bridge to download, verify SHA-256 (when available), and stream a payload to the PS5.
 */
export async function sendPayloadViaBridge(
  params: SendPayloadParams,
): Promise<SendPayloadResult> {
  try {
    const res = await fetchWithTimeout(
      `${bridgeBaseUrl(params.bridgePort)}/send-payload`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          host: params.host.trim(),
          port: sanitizePort(params.port, DEFAULT_PS5_PORT),
          downloadUrl: params.downloadUrl,
          expectedSha256: params.expectedSha256 ?? "",
          assetName: params.assetName,
        }),
      },
      30000,
    );

    const data = (await res.json().catch(() => ({}))) as {
      ok?: boolean;
      bytesSent?: number;
      sha256Verified?: boolean;
      error?: string;
    };

    if (!res.ok || !data.ok) {
      return {
        ok: false,
        error: data.error ?? "Não foi possível enviar o payload para o console.",
      };
    }

    return {
      ok: true,
      bytesSent: typeof data.bytesSent === "number" ? data.bytesSent : undefined,
      sha256Verified: Boolean(data.sha256Verified),
    };
  } catch {
    return {
      ok: false,
      error: "Tempo esgotado ou ponte local desconectada durante o envio.",
    };
  }
}

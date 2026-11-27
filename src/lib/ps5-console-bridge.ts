"use client";

import { useEffect, useState } from "react";

export interface ConsoleBridgeStatus {
  active: boolean;
  version?: string;
  elfldrPort?: number;
  storageDir?: string;
}

export interface ConsolePayloadRequest {
  url: string;
  sha256?: string;
  name?: string;
}

export interface ConsoleActionResponse {
  ok: boolean;
  action: "executed" | "installed";
  name: string;
  bytes?: number;
  path?: string;
  sha256?: string;
}

export function isPs5ConsoleLocation(loc: { hostname: string; port: string }): boolean {
  const host = loc.hostname.toLowerCase();
  return (host === "127.0.0.1" || host === "localhost") && loc.port === "9077";
}

export function isExecutablePayloadAsset(name?: string, kind?: string): boolean {
  if (kind === "elf" || kind === "bin") return true;
  if (!name) return false;
  const lower = name.trim().toLowerCase().split("?")[0];
  return lower.endsWith(".elf") || lower.endsWith(".bin");
}

export async function fetchConsoleBridgeStatus(
  fetchFn: typeof fetch = globalThis.fetch,
): Promise<ConsoleBridgeStatus> {
  try {
    const res = await fetchFn("/api/local/status", {
      method: "GET",
      cache: "no-store",
      signal: AbortSignal.timeout(1200),
    });
    if (!res.ok) return { active: false };
    const data = (await res.json()) as Record<string, unknown>;
    if (data.ok === true && data.mode === "ps5-console") {
      return {
        active: true,
        version: typeof data.version === "string" ? data.version : undefined,
        elfldrPort: typeof data.elfldrPort === "number" ? data.elfldrPort : undefined,
        storageDir: typeof data.storageDir === "string" ? data.storageDir : undefined,
      };
    }
    return { active: false };
  } catch {
    return { active: false };
  }
}

async function postConsoleAction(
  endpoint: "/api/local/execute" | "/api/local/install",
  payload: ConsolePayloadRequest,
  fetchFn: typeof fetch = globalThis.fetch,
): Promise<ConsoleActionResponse> {
  const res = await fetchFn(endpoint, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      url: payload.url,
      ...(payload.sha256 ? { sha256: payload.sha256 } : {}),
      ...(payload.name ? { name: payload.name } : {}),
    }),
    signal: AbortSignal.timeout(45_000),
  });

  let parsed: Record<string, unknown> | null = null;
  try {
    parsed = (await res.json()) as Record<string, unknown>;
  } catch {
    parsed = null;
  }

  if (!res.ok || !parsed || parsed.ok !== true) {
    const message =
      parsed && typeof parsed.error === "string"
        ? parsed.error
        : "Não foi possível completar a operação no console.";
    throw new Error(message);
  }

  return {
    ok: true,
    action: parsed.action === "installed" ? "installed" : "executed",
    name: typeof parsed.name === "string" ? parsed.name : (payload.name ?? "payload.elf"),
    bytes: typeof parsed.bytes === "number" ? parsed.bytes : undefined,
    path: typeof parsed.path === "string" ? parsed.path : undefined,
    sha256: typeof parsed.sha256 === "string" ? parsed.sha256 : undefined,
  };
}

export async function executePayloadOnConsole(
  payload: ConsolePayloadRequest,
  fetchFn: typeof fetch = globalThis.fetch,
): Promise<ConsoleActionResponse> {
  return await postConsoleAction("/api/local/execute", payload, fetchFn);
}

export async function savePayloadToManager(
  payload: ConsolePayloadRequest,
  fetchFn: typeof fetch = globalThis.fetch,
): Promise<ConsoleActionResponse> {
  return await postConsoleAction("/api/local/install", payload, fetchFn);
}

export function usePs5ConsoleBridge(): ConsoleBridgeStatus {
  const [status, setStatus] = useState<ConsoleBridgeStatus>({ active: false });

  useEffect(() => {
    if (typeof window === "undefined" || !isPs5ConsoleLocation(window.location)) {
      return;
    }

    let cancelled = false;
    void fetchConsoleBridgeStatus().then((next) => {
      if (!cancelled) {
        setStatus(next);
      }
    });

    return () => {
      cancelled = true;
    };
  }, []);

  return status;
}

"use client";

import { useCallback, useEffect, useState } from "react";

export interface ConsoleBridgeStatus {
  active: boolean;
  version?: string;
  storageDir?: string;
  installedSlots: string[];
  refreshInstalledSlots: () => Promise<void>;
}

export interface ConsolePayloadRequest {
  url: string;
  sha256?: string;
  name?: string;
  slotName?: string;
}

export interface ConsoleInstallResponse {
  ok: boolean;
  action: "installed";
  slotSlug?: string;
  slotKey?: string;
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

export function computeSlotSlug(raw: string): string {
  const clean = raw
    .trim()
    .toLowerCase()
    .replace(/\.(elf|bin)$/i, "");
  let out = "";
  let lastDash = true;
  for (let i = 0; i < clean.length; i += 1) {
    const ch = clean[i];
    if (/[a-z0-9]/.test(ch)) {
      out += ch;
      lastDash = false;
    } else if ((ch === "." || ch === "_") && out.length > 0 && !out.endsWith(".")) {
      out += ch;
      lastDash = false;
    } else if (!lastDash) {
      out += "-";
      lastDash = true;
    }
  }
  out = out.replace(/[-._]+$/g, "");
  return out || "payload";
}

export async function fetchConsoleBridgeStatus(
  fetchFn: typeof fetch = globalThis.fetch,
): Promise<{ active: boolean; version?: string; storageDir?: string }> {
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
        storageDir: typeof data.storageDir === "string" ? data.storageDir : undefined,
      };
    }
    return { active: false };
  } catch {
    return { active: false };
  }
}

export async function fetchInstalledSlots(
  fetchFn: typeof fetch = globalThis.fetch,
): Promise<string[]> {
  try {
    const res = await fetchFn("/api/local/installed", {
      method: "GET",
      cache: "no-store",
      signal: AbortSignal.timeout(1500),
    });
    if (!res.ok) return [];
    const data = (await res.json()) as Record<string, unknown>;
    if (data.ok === true && Array.isArray(data.slots)) {
      return data.slots.filter((s): s is string => typeof s === "string");
    }
    return [];
  } catch {
    return [];
  }
}

export async function installPayloadToManager(
  payload: ConsolePayloadRequest,
  fetchFn: typeof fetch = globalThis.fetch,
): Promise<ConsoleInstallResponse> {
  const res = await fetchFn("/api/local/install", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      url: payload.url,
      ...(payload.sha256 ? { sha256: payload.sha256 } : {}),
      ...(payload.name ? { name: payload.name } : {}),
      ...(payload.slotName ? { slotName: payload.slotName } : {}),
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
        : "Não foi possível instalar o payload no Payload Manager.";
    throw new Error(message);
  }

  return {
    ok: true,
    action: "installed",
    slotSlug: typeof parsed.slotSlug === "string" ? parsed.slotSlug : undefined,
    slotKey: typeof parsed.slotKey === "string" ? parsed.slotKey : undefined,
    name: typeof parsed.name === "string" ? parsed.name : (payload.name ?? "payload.elf"),
    bytes: typeof parsed.bytes === "number" ? parsed.bytes : undefined,
    path: typeof parsed.path === "string" ? parsed.path : undefined,
    sha256: typeof parsed.sha256 === "string" ? parsed.sha256 : undefined,
  };
}

export function usePs5ConsoleBridge(): ConsoleBridgeStatus {
  const [active, setActive] = useState(false);
  const [version, setVersion] = useState<string | undefined>(undefined);
  const [storageDir, setStorageDir] = useState<string | undefined>(undefined);
  const [installedSlots, setInstalledSlots] = useState<string[]>([]);

  const refreshInstalledSlots = useCallback(async () => {
    const slots = await fetchInstalledSlots();
    setInstalledSlots(slots);
  }, []);

  useEffect(() => {
    if (typeof window === "undefined" || !isPs5ConsoleLocation(window.location)) {
      return;
    }

    let cancelled = false;
    void fetchConsoleBridgeStatus().then(async (next) => {
      if (cancelled) return;
      setActive(next.active);
      setVersion(next.version);
      setStorageDir(next.storageDir);
      if (next.active) {
        const slots = await fetchInstalledSlots();
        if (!cancelled) {
          setInstalledSlots(slots);
        }
      }
    });

    return () => {
      cancelled = true;
    };
  }, []);

  return {
    active,
    version,
    storageDir,
    installedSlots,
    refreshInstalledSlots,
  };
}

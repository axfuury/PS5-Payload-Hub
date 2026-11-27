"use client";

import { useCallback, useEffect, useState } from "react";

export interface ConsoleInstalledItem {
  slot: string;
  filename?: string;
  sha256?: string;
  versionTag?: string;
  canonicalSlug?: string;
  originDetail?: string;
}

export interface ConsoleBridgeStatus {
  active: boolean;
  version?: string;
  storageDir?: string;
  installedSlots: string[];
  installedItems: ConsoleInstalledItem[];
  slotsLoaded: boolean;
  refreshInstalledSlots: () => Promise<void>;
}

export interface ConsolePayloadRequest {
  url: string;
  sha256?: string;
  name?: string;
  slotName?: string;
  versionTag?: string;
  canonicalSlug?: string;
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

const EXPLICIT_PS5_ASSET_RE = /(?:^|[-_.])ps5(?:[-_.]|$)/i;
const EXPLICIT_PS4_ASSET_RE = /(?:^|[-_.])ps4(?:[-_.]|$)/i;
const INSTALLER_WRAPPER_RE = /(?:^|[-_.])install(?:[-_.]|$)/i;

/**
 * Keeps only console-executable `.elf` and `.bin` release assets, prioritizes PS5 binaries,
 * and hides explicit `-ps4` duplicates whenever a `-ps5` binary is in the same release.
 */
export function filterConsoleReleaseAssets<T extends { name: string; kind?: string }>(
  assets: readonly T[],
): T[] {
  const executable = assets.filter((asset) => isExecutablePayloadAsset(asset.name, asset.kind));
  if (executable.length === 0) return [];

  const stripExt = (name: string) => name.replace(/\.(elf|bin)$/i, "");
  const hasExplicitPs5 = executable.some((asset) => EXPLICIT_PS5_ASSET_RE.test(stripExt(asset.name)));

  const filtered = hasExplicitPs5
    ? executable.filter((asset) => {
        const base = stripExt(asset.name);
        return !EXPLICIT_PS4_ASSET_RE.test(base) || EXPLICIT_PS5_ASSET_RE.test(base);
      })
    : executable;

  return [...filtered].sort((a, b) => {
    const aBase = stripExt(a.name);
    const bBase = stripExt(b.name);
    const aPs5 = EXPLICIT_PS5_ASSET_RE.test(aBase) ? 0 : EXPLICIT_PS4_ASSET_RE.test(aBase) ? 2 : 1;
    const bPs5 = EXPLICIT_PS5_ASSET_RE.test(bBase) ? 0 : EXPLICIT_PS4_ASSET_RE.test(bBase) ? 2 : 1;
    if (aPs5 !== bPs5) return aPs5 - bPs5;

    const aInst = INSTALLER_WRAPPER_RE.test(aBase) ? 1 : 0;
    const bInst = INSTALLER_WRAPPER_RE.test(bBase) ? 1 : 0;
    if (aInst !== bInst) return aInst - bInst;

    return a.name.localeCompare(b.name);
  });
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

export interface ConsoleInstalledInventory {
  slots: string[];
  items: ConsoleInstalledItem[];
}

function parseInstalledItem(raw: unknown): ConsoleInstalledItem | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const obj = raw as Record<string, unknown>;
  const slot = typeof obj.slot === "string" ? obj.slot.trim() : "";
  if (!slot) return null;

  return {
    slot,
    ...(typeof obj.filename === "string" && obj.filename.trim()
      ? { filename: obj.filename.trim() }
      : {}),
    ...(typeof obj.sha256 === "string" && obj.sha256.trim()
      ? { sha256: obj.sha256.trim().toLowerCase() }
      : {}),
    ...(typeof obj.versionTag === "string" && obj.versionTag.trim()
      ? { versionTag: obj.versionTag.trim() }
      : {}),
    ...(typeof obj.canonicalSlug === "string" && obj.canonicalSlug.trim()
      ? { canonicalSlug: obj.canonicalSlug.trim().toLowerCase() }
      : {}),
    ...(typeof obj.originDetail === "string" && obj.originDetail.trim()
      ? { originDetail: obj.originDetail.trim() }
      : {}),
  };
}

export async function fetchInstalledInventory(
  fetchFn: typeof fetch = globalThis.fetch,
): Promise<ConsoleInstalledInventory> {
  try {
    const res = await fetchFn("/api/local/installed", {
      method: "GET",
      cache: "no-store",
      signal: AbortSignal.timeout(2500),
    });
    if (!res.ok) return { slots: [], items: [] };
    const data = (await res.json()) as Record<string, unknown>;
    if (data.ok !== true) return { slots: [], items: [] };

    const slots = Array.isArray(data.slots)
      ? data.slots.filter((s): s is string => typeof s === "string")
      : [];
    const items = Array.isArray(data.items)
      ? data.items
          .map(parseInstalledItem)
          .filter((item): item is ConsoleInstalledItem => item !== null)
      : [];

    return { slots, items };
  } catch {
    return { slots: [], items: [] };
  }
}

export async function fetchInstalledSlots(
  fetchFn: typeof fetch = globalThis.fetch,
): Promise<string[]> {
  const inventory = await fetchInstalledInventory(fetchFn);
  return inventory.slots;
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
      ...(payload.versionTag ? { versionTag: payload.versionTag } : {}),
      ...(payload.canonicalSlug ? { canonicalSlug: payload.canonicalSlug } : {}),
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
  const [installedItems, setInstalledItems] = useState<ConsoleInstalledItem[]>([]);
  const [slotsLoaded, setSlotsLoaded] = useState(false);

  const refreshInstalledSlots = useCallback(async () => {
    const inventory = await fetchInstalledInventory();
    setInstalledSlots(inventory.slots);
    setInstalledItems(inventory.items);
    setSlotsLoaded(true);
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
        const inventory = await fetchInstalledInventory();
        if (!cancelled) {
          setInstalledSlots(inventory.slots);
          setInstalledItems(inventory.items);
          setSlotsLoaded(true);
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
    installedItems,
    slotsLoaded,
    refreshInstalledSlots,
  };
}

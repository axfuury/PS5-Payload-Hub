const WATCHLIST_STORAGE_KEY = "ps5_hub_watchlist";

export interface WatchlistEntry {
  lastSeenTag: string;
}

export type WatchlistMap = Record<string, WatchlistEntry>;

const EMPTY_WATCHLIST: WatchlistMap = {};
let cachedWatchlist: WatchlistMap | null = null;
const watchlistListeners = new Set<() => void>();

function notifyWatchlistListeners(): void {
  for (const listener of watchlistListeners) {
    listener();
  }
}

export function subscribeWatchlist(listener: () => void): () => void {
  watchlistListeners.add(listener);
  if (typeof window !== "undefined") {
    const onStorage = (event: StorageEvent) => {
      if (event.key === WATCHLIST_STORAGE_KEY) {
        cachedWatchlist = null;
        listener();
      }
    };
    window.addEventListener("storage", onStorage);
    return () => {
      watchlistListeners.delete(listener);
      window.removeEventListener("storage", onStorage);
    };
  }
  return () => {
    watchlistListeners.delete(listener);
  };
}

export function getWatchlistServerSnapshot(): WatchlistMap {
  return EMPTY_WATCHLIST;
}

export function getWatchlistSnapshot(): WatchlistMap {
  if (typeof window === "undefined") {
    return EMPTY_WATCHLIST;
  }
  if (!cachedWatchlist) {
    cachedWatchlist = loadWatchlist();
  }
  return cachedWatchlist;
}

function normalizeSlug(slug: string): string {
  return slug.trim().toLowerCase();
}

/**
 * Loads the persisted watchlist map `{ [canonicalSlug]: { lastSeenTag } }` from localStorage.
 */
export function loadWatchlist(): WatchlistMap {
  if (typeof window === "undefined") {
    return {};
  }

  try {
    const raw = window.localStorage.getItem(WATCHLIST_STORAGE_KEY);
    if (!raw) return {};

    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return {};
    }

    const clean: WatchlistMap = {};
    for (const [key, value] of Object.entries(parsed)) {
      const slug = normalizeSlug(key);
      if (!slug || !value || typeof value !== "object") continue;
      const lastSeenTag =
        "lastSeenTag" in value && typeof value.lastSeenTag === "string"
          ? value.lastSeenTag
          : "";
      clean[slug] = { lastSeenTag };
    }
    return clean;
  } catch {
    return {};
  }
}

function saveWatchlist(watchlist: WatchlistMap): void {
  cachedWatchlist = watchlist;
  if (typeof window !== "undefined") {
    try {
      window.localStorage.setItem(WATCHLIST_STORAGE_KEY, JSON.stringify(watchlist));
    } catch {
      // Ignore storage quota or private browsing errors
    }
  }
  notifyWatchlistListeners();
}

/**
 * Adds or removes a repository slug from the local watchlist.
 */
export function toggleWatchlistItem(
  slug: string,
  latestTag?: string,
): { watchlist: WatchlistMap; added: boolean } {
  const normalized = normalizeSlug(slug);
  const current = loadWatchlist();

  if (!normalized) {
    return { watchlist: current, added: false };
  }

  if (Object.prototype.hasOwnProperty.call(current, normalized)) {
    const next = { ...current };
    delete next[normalized];
    saveWatchlist(next);
    return { watchlist: next, added: false };
  }

  const next: WatchlistMap = {
    ...current,
    [normalized]: { lastSeenTag: latestTag ?? "" },
  };
  saveWatchlist(next);
  return { watchlist: next, added: true };
}

/**
 * Updates the last seen release tag for a watched repository.
 */
export function markWatchlistSeen(slug: string, latestTag: string): WatchlistMap {
  const normalized = normalizeSlug(slug);
  const current = loadWatchlist();
  if (!normalized) return current;

  const next: WatchlistMap = {
    ...current,
    [normalized]: { lastSeenTag: latestTag },
  };
  saveWatchlist(next);
  return next;
}

/**
 * Checks whether a watched repository has a newer release tag than last seen.
 */
export function hasWatchlistUpdate(
  watchlist: WatchlistMap,
  slug: string,
  latestTag?: string,
): boolean {
  const normalized = normalizeSlug(slug);
  const entry = watchlist[normalized];
  if (!entry || !latestTag) return false;
  return entry.lastSeenTag !== latestTag;
}

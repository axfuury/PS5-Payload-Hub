export type DescriptionLanguage = "en" | "pt" | "es" | "fr";

export interface DescriptionLanguageOption {
  value: DescriptionLanguage;
  label: string;
  shortLabel: string;
}

export const DESCRIPTION_LANGUAGE_OPTIONS: readonly DescriptionLanguageOption[] = [
  { value: "en", label: "Original (EN)", shortLabel: "EN" },
  { value: "pt", label: "Português", shortLabel: "PT" },
  { value: "es", label: "Español", shortLabel: "ES" },
  { value: "fr", label: "Français", shortLabel: "FR" },
];

const LANG_STORAGE_KEY = "ps5-hub-desc-lang";
const CACHE_STORAGE_KEY = "ps5-hub-desc-cache-v1";
const LANG_EVENT = "ps5-hub:desc-lang-change";
const MAX_CACHE_ENTRIES = 250;

const memoryCache = new Map<string, string>();
let sessionLoaded = false;

export function isDescriptionLanguage(value: string | null | undefined): value is DescriptionLanguage {
  return value === "en" || value === "pt" || value === "es" || value === "fr";
}

export function hashDescriptionText(text: string): string {
  const normalized = text.trim();
  let hash = 0x811c9dc5;
  for (let i = 0; i < normalized.length; i += 1) {
    hash ^= normalized.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(16);
}

export function makeTranslationCacheKey(lang: Exclude<DescriptionLanguage, "en">, text: string): string {
  return `${lang}:${hashDescriptionText(text)}`;
}

export function getDescriptionLanguage(): DescriptionLanguage {
  if (typeof window === "undefined") return "en";
  try {
    const raw = window.localStorage.getItem(LANG_STORAGE_KEY);
    return isDescriptionLanguage(raw) ? raw : "en";
  } catch {
    return "en";
  }
}

export function setDescriptionLanguage(lang: DescriptionLanguage): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(LANG_STORAGE_KEY, lang);
  } catch {
    // Ignore storage quota or private-mode restrictions cleanly
  }
  window.dispatchEvent(new Event(LANG_EVENT));
}

export function subscribeDescriptionLanguage(callback: () => void): () => void {
  if (typeof window === "undefined") return () => {};
  const onStorage = (event: StorageEvent) => {
    if (event.key === LANG_STORAGE_KEY) callback();
  };
  window.addEventListener("storage", onStorage);
  window.addEventListener(LANG_EVENT, callback);
  return () => {
    window.removeEventListener("storage", onStorage);
    window.removeEventListener(LANG_EVENT, callback);
  };
}

function hydrateSessionCache(): void {
  if (sessionLoaded || typeof window === "undefined") return;
  sessionLoaded = true;
  try {
    const raw = window.sessionStorage.getItem(CACHE_STORAGE_KEY);
    if (!raw) return;
    const parsed: unknown = JSON.parse(raw);
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
      for (const [key, value] of Object.entries(parsed)) {
        if (typeof value === "string") {
          memoryCache.set(key, value);
        }
      }
    }
  } catch {
    // Ignore corrupt sessionStorage entries
  }
}

function persistSessionCache(): void {
  if (typeof window === "undefined") return;
  try {
    while (memoryCache.size > MAX_CACHE_ENTRIES) {
      const oldestKey = memoryCache.keys().next().value;
      if (oldestKey === undefined) break;
      memoryCache.delete(oldestKey);
    }
    const obj: Record<string, string> = {};
    for (const [k, v] of memoryCache.entries()) {
      obj[k] = v;
    }
    window.sessionStorage.setItem(CACHE_STORAGE_KEY, JSON.stringify(obj));
  } catch {
    // Ignore storage limits on constrained console browsers
  }
}

export function getCachedDescription(
  lang: DescriptionLanguage,
  originalText: string,
): string | undefined {
  if (lang === "en") return originalText;
  hydrateSessionCache();
  return memoryCache.get(makeTranslationCacheKey(lang, originalText));
}

export function setCachedDescriptions(
  entries: ReadonlyArray<{ cacheKey: string; translatedText: string }>,
): void {
  hydrateSessionCache();
  let updated = false;
  for (const entry of entries) {
    if (!entry.translatedText.trim()) continue;
    memoryCache.set(entry.cacheKey, entry.translatedText);
    updated = true;
  }
  if (updated) {
    persistSessionCache();
  }
}

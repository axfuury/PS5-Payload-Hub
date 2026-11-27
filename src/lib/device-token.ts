const DEVICE_TOKEN_KEY = "ps5_hub_device_token";

let cachedClientToken: string | null = null;

function generateToken(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  if (typeof crypto !== "undefined" && typeof crypto.getRandomValues === "function") {
    const bytes = new Uint8Array(24);
    crypto.getRandomValues(bytes);
    return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
  }
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}-${Math.random().toString(36).slice(2)}`.padEnd(32, "0");
}

/**
 * Returns a persistent anonymous device token (>= 32 chars) from localStorage.
 * Safe to call during SSR (returns an empty string on the server).
 */
export function getOrCreateDeviceToken(): string {
  if (typeof window === "undefined") {
    return "";
  }
  if (cachedClientToken) {
    return cachedClientToken;
  }

  try {
    const existing = window.localStorage.getItem(DEVICE_TOKEN_KEY);
    if (existing && existing.trim().length >= 32) {
      cachedClientToken = existing.trim();
      return cachedClientToken;
    }

    const token = generateToken();
    window.localStorage.setItem(DEVICE_TOKEN_KEY, token);
    cachedClientToken = token;
    return token;
  } catch {
    cachedClientToken = generateToken();
    return cachedClientToken;
  }
}

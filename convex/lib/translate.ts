export type TargetDescriptionLanguage = "pt" | "es" | "fr";

export interface TranslateInputItem {
  key: string;
  text: string;
}

export interface TranslateOutputItem {
  key: string;
  translatedText: string;
  translated: boolean;
}

export interface TranslateBatchResult {
  translations: TranslateOutputItem[];
  partial: boolean;
}

const MAX_ITEMS_PER_BATCH = 50;
const MAX_TEXT_LENGTH = 600;
const REQUEST_TIMEOUT_MS = 4500;
const CONCURRENCY_LIMIT = 8;

const TARGET_LANG_CODE: Record<TargetDescriptionLanguage, string> = {
  pt: "pt",
  es: "es",
  fr: "fr",
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/**
 * Extracts translated text segments from the JSON shape returned by the public GTX endpoint.
 */
export function parseGoogleTranslateGtxJson(raw: unknown): string | null {
  if (!Array.isArray(raw) || !Array.isArray(raw[0])) {
    return null;
  }

  let combined = "";
  for (const segment of raw[0]) {
    if (Array.isArray(segment) && typeof segment[0] === "string") {
      combined += segment[0];
    }
  }

  const trimmed = combined.trim();
  return trimmed ? trimmed : null;
}

async function translateViaOfficialV2(
  texts: readonly string[],
  targetLang: TargetDescriptionLanguage,
  apiKey: string,
  fetchFn: typeof fetch,
): Promise<string[] | null> {
  try {
    const endpoint = `https://translation.googleapis.com/language/translate/v2?key=${encodeURIComponent(apiKey)}`;
    const response = await fetchFn(endpoint, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        q: texts,
        target: TARGET_LANG_CODE[targetLang],
        format: "text",
      }),
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });

    if (!response.ok) return null;
    const json: unknown = await response.json();
    if (!isRecord(json) || !isRecord(json.data) || !Array.isArray(json.data.translations)) {
      return null;
    }

    const translated: string[] = [];
    for (const entry of json.data.translations) {
      if (!isRecord(entry) || typeof entry.translatedText !== "string") {
        return null;
      }
      translated.push(entry.translatedText.trim());
    }

    return translated.length === texts.length ? translated : null;
  } catch {
    return null;
  }
}

async function translateSingleViaGtx(
  text: string,
  targetLang: TargetDescriptionLanguage,
  fetchFn: typeof fetch,
): Promise<string | null> {
  try {
    const tl = TARGET_LANG_CODE[targetLang];
    const url = `https://translate.googleapis.com/translate_a/single?client=gtx&sl=auto&tl=${encodeURIComponent(tl)}&dt=t&q=${encodeURIComponent(text)}`;
    const response = await fetchFn(url, {
      method: "GET",
      headers: {
        Accept: "application/json",
        "User-Agent": "PS5-Payload-Hub/1.0",
      },
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });

    if (!response.ok) return null;
    const json: unknown = await response.json();
    return parseGoogleTranslateGtxJson(json);
  } catch {
    return null;
  }
}

/**
 * Translates a bounded batch of short repository descriptions without persistence.
 * Never throws; returns original text with `translated: false` on partial failures.
 */
export async function translateTextsBatch(params: {
  targetLang: TargetDescriptionLanguage;
  items: readonly TranslateInputItem[];
  apiKey?: string;
  fetchFn?: typeof fetch;
}): Promise<TranslateBatchResult> {
  const fetchFn = params.fetchFn ?? globalThis.fetch;
  const boundedItems = params.items.slice(0, MAX_ITEMS_PER_BATCH).map((item) => ({
    key: item.key,
    rawText: item.text,
    trimmed: item.text.trim().slice(0, MAX_TEXT_LENGTH),
  }));

  const uniqueTexts: string[] = [];
  const seenTexts = new Set<string>();
  for (const item of boundedItems) {
    if (!item.trimmed || seenTexts.has(item.trimmed)) continue;
    seenTexts.add(item.trimmed);
    uniqueTexts.push(item.trimmed);
  }

  const resolvedMap = new Map<string, string>();
  let partial = false;

  if (uniqueTexts.length > 0 && params.apiKey?.trim()) {
    const v2Result = await translateViaOfficialV2(
      uniqueTexts,
      params.targetLang,
      params.apiKey.trim(),
      fetchFn,
    );
    if (v2Result) {
      uniqueTexts.forEach((source, index) => {
        const value = v2Result[index];
        if (value) {
          resolvedMap.set(source, value);
        }
      });
    }
  }

  const remainingTexts = uniqueTexts.filter((text) => !resolvedMap.has(text));
  for (let i = 0; i < remainingTexts.length; i += CONCURRENCY_LIMIT) {
    const chunk = remainingTexts.slice(i, i + CONCURRENCY_LIMIT);
    const chunkResults = await Promise.all(
      chunk.map(async (text) => ({
        text,
        translated: await translateSingleViaGtx(text, params.targetLang, fetchFn),
      })),
    );

    for (const entry of chunkResults) {
      if (entry.translated) {
        resolvedMap.set(entry.text, entry.translated);
      } else {
        partial = true;
      }
    }
  }

  const translations: TranslateOutputItem[] = boundedItems.map((item) => {
    if (!item.trimmed) {
      return {
        key: item.key,
        translatedText: item.rawText,
        translated: false,
      };
    }

    const hit = resolvedMap.get(item.trimmed);
    if (hit) {
      return {
        key: item.key,
        translatedText: hit,
        translated: true,
      };
    }

    return {
      key: item.key,
      translatedText: item.rawText,
      translated: false,
    };
  });

  return {
    translations,
    partial,
  };
}

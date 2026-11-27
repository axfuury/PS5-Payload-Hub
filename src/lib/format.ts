export type RepoCategory =
  | "tools"
  | "game_patches"
  | "loaders"
  | "servers"
  | "homebrew"
  | "other";

export type SortOption = "recommended" | "stars" | "votes" | "recent";

export const CATEGORY_LABELS: Record<RepoCategory, string> = {
  tools: "Ferramentas",
  game_patches: "Patches de Jogos",
  loaders: "Loaders",
  servers: "Servidores",
  homebrew: "Homebrew",
  other: "Outros",
};

export const CATEGORY_FILTER_OPTIONS: ReadonlyArray<{
  value: "all" | RepoCategory;
  label: string;
}> = [
  { value: "all", label: "Todos" },
  { value: "tools", label: "Ferramentas" },
  { value: "game_patches", label: "Patches de Jogos" },
  { value: "loaders", label: "Loaders" },
  { value: "servers", label: "Servidores" },
  { value: "homebrew", label: "Homebrew" },
];

export const SUGGEST_CATEGORY_OPTIONS: ReadonlyArray<{
  value: RepoCategory;
  label: string;
}> = [
  { value: "tools", label: "Ferramentas" },
  { value: "game_patches", label: "Patches de Jogos" },
  { value: "loaders", label: "Loaders" },
  { value: "servers", label: "Servidores" },
  { value: "homebrew", label: "Homebrew" },
  { value: "other", label: "Outros" },
];

export const FIRMWARE_FILTER_OPTIONS: ReadonlyArray<string> = [
  "Todos",
  "3.xx",
  "4.03",
  "4.50",
  "4.51",
  "5.xx",
];

export const SORT_OPTIONS: ReadonlyArray<{ value: SortOption; label: string }> = [
  { value: "recommended", label: "Recomendados" },
  { value: "stars", label: "Mais Estrelados" },
  { value: "votes", label: "Mais Votados" },
  { value: "recent", label: "Recentes" },
];

export function getCategoryLabel(category: RepoCategory): string {
  return CATEGORY_LABELS[category] ?? "Outros";
}

export function formatBytes(bytes?: number | null): string {
  if (typeof bytes !== "number" || !Number.isFinite(bytes) || bytes < 0) {
    return "—";
  }
  if (bytes === 0) return "0 B";
  const units = ["B", "KB", "MB", "GB"];
  const idx = Math.min(units.length - 1, Math.floor(Math.log(bytes) / Math.log(1024)));
  const value = bytes / Math.pow(1024, idx);
  return `${value >= 100 || idx === 0 ? Math.round(value) : value.toFixed(1)} ${units[idx]}`;
}

export function formatCompactNumber(value: number): string {
  if (!Number.isFinite(value)) return "0";
  if (Math.abs(value) < 1000) return String(Math.round(value));
  return new Intl.NumberFormat("pt-BR", {
    notation: "compact",
    maximumFractionDigits: 1,
  }).format(value);
}

export function formatRelativeDate(ms?: number | null): string {
  if (typeof ms !== "number" || !Number.isFinite(ms)) {
    return "—";
  }

  const diffMs = Date.now() - ms;
  const diffMin = Math.floor(diffMs / 60_000);
  if (diffMin < 1) return "agora";
  if (diffMin < 60) return `há ${diffMin} min`;

  const diffHours = Math.floor(diffMin / 60);
  if (diffHours < 24) return `há ${diffHours} h`;

  const diffDays = Math.floor(diffHours / 24);
  if (diffDays < 30) return `há ${diffDays} d`;

  return new Intl.DateTimeFormat("pt-BR", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  }).format(new Date(ms));
}

export function getAssetExtensionBadge(assetName?: string): string | null {
  if (!assetName) return null;
  const lower = assetName.trim().toLowerCase();
  if (lower.endsWith(".elf")) return ".elf";
  if (lower.endsWith(".bin")) return ".bin";
  if (lower.endsWith(".tar.gz")) return ".tar.gz";
  const dotIdx = lower.lastIndexOf(".");
  if (dotIdx > 0 && lower.length - dotIdx <= 8) {
    return lower.slice(dotIdx);
  }
  return null;
}

"use client";

import { Bookmark, ShieldCheck } from "lucide-react";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  CATEGORY_FILTER_OPTIONS,
  FIRMWARE_FILTER_OPTIONS,
  SORT_OPTIONS,
  type RepoCategory,
  type SortOption,
} from "@/lib/format";
import { cn } from "@/lib/utils";

interface FilterBarProps {
  category: "all" | RepoCategory;
  onCategoryChange: (category: "all" | RepoCategory) => void;
  firmware: string;
  onFirmwareChange: (firmware: string) => void;
  recommendedOnly: boolean;
  onRecommendedOnlyChange: (value: boolean) => void;
  watchlistOnly: boolean;
  onWatchlistOnlyChange: (value: boolean) => void;
  unreadWatchlistCount: number;
  watchlistCount: number;
  sortBy: SortOption;
  onSortByChange: (sortBy: SortOption) => void;
}

export function FilterBar({
  category,
  onCategoryChange,
  firmware,
  onFirmwareChange,
  recommendedOnly,
  onRecommendedOnlyChange,
  watchlistOnly,
  onWatchlistOnlyChange,
  unreadWatchlistCount,
  watchlistCount,
  sortBy,
  onSortByChange,
}: FilterBarProps) {
  const currentSortLabel =
    SORT_OPTIONS.find((option) => option.value === sortBy)?.label ?? "Recomendados";

  return (
    <section
      aria-label="Filtros do catálogo"
      className="flex flex-col gap-3 border-b border-zinc-800/70 pb-4"
    >
      <div className="flex flex-wrap items-center gap-1.5">
        {CATEGORY_FILTER_OPTIONS.map((option) => {
          const active = category === option.value;
          return (
            <button
              key={option.value}
              type="button"
              onClick={() => onCategoryChange(option.value)}
              className={cn(
                "min-h-[34px] rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors duration-150",
                active
                  ? "border-sky-500/40 bg-sky-500/15 text-sky-300"
                  : "border-zinc-800 bg-zinc-900/50 text-zinc-400 hover:border-zinc-700 hover:text-zinc-200",
              )}
            >
              {option.label}
            </button>
          );
        })}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => onRecommendedOnlyChange(!recommendedOnly)}
            aria-pressed={recommendedOnly}
            className={cn(
              "inline-flex min-h-[34px] items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors duration-150",
              recommendedOnly
                ? "border-emerald-500/40 bg-emerald-500/15 text-emerald-300"
                : "border-zinc-800 bg-zinc-900/50 text-zinc-400 hover:border-zinc-700 hover:text-zinc-200",
            )}
          >
            <ShieldCheck className="size-3.5" />
            <span>Recomendados</span>
          </button>

          <button
            type="button"
            onClick={() => onWatchlistOnlyChange(!watchlistOnly)}
            aria-pressed={watchlistOnly}
            className={cn(
              "inline-flex min-h-[34px] items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors duration-150",
              watchlistOnly
                ? "border-sky-500/40 bg-sky-500/15 text-sky-300"
                : "border-zinc-800 bg-zinc-900/50 text-zinc-400 hover:border-zinc-700 hover:text-zinc-200",
            )}
          >
            <Bookmark className="size-3.5" />
            <span>Acompanhados</span>
            {unreadWatchlistCount > 0 ? (
              <span className="inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-sky-500 px-1 font-mono text-[10px] font-semibold text-zinc-950 tabular-nums">
                {unreadWatchlistCount}
              </span>
            ) : watchlistCount > 0 ? (
              <span className="font-mono text-[11px] text-zinc-500 tabular-nums">
                ({watchlistCount})
              </span>
            ) : null}
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1.5">
            <span className="text-xs text-zinc-500">Firmware</span>
            <Select
              value={firmware}
              onValueChange={(value) => {
                if (typeof value === "string") {
                  onFirmwareChange(value);
                }
              }}
            >
              <SelectTrigger
                aria-label="Filtrar por firmware"
                className="h-8.5 min-w-[104px] border-zinc-800 bg-zinc-900/70 text-xs text-zinc-200 tabular-nums"
              >
                <SelectValue>{firmware}</SelectValue>
              </SelectTrigger>
              <SelectContent align="end" className="border-zinc-800 bg-zinc-900 text-zinc-100">
                {FIRMWARE_FILTER_OPTIONS.map((fw) => (
                  <SelectItem key={fw} value={fw} className="text-xs tabular-nums">
                    {fw}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="flex items-center gap-1.5">
            <span className="text-xs text-zinc-500">Ordenar</span>
            <Select
              value={sortBy}
              onValueChange={(value) => {
                if (
                  value === "recommended" ||
                  value === "stars" ||
                  value === "votes" ||
                  value === "recent"
                ) {
                  onSortByChange(value);
                }
              }}
            >
              <SelectTrigger
                aria-label="Ordenar catálogo"
                className="h-8.5 min-w-[146px] border-zinc-800 bg-zinc-900/70 text-xs text-zinc-200"
              >
                <SelectValue>{currentSortLabel}</SelectValue>
              </SelectTrigger>
              <SelectContent align="end" className="border-zinc-800 bg-zinc-900 text-zinc-100">
                {SORT_OPTIONS.map((option) => (
                  <SelectItem key={option.value} value={option.value} className="text-xs">
                    {option.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>
      </div>
    </section>
  );
}

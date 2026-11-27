"use client";

import { ArrowUpCircle } from "lucide-react";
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
  sortBy: SortOption;
  onSortByChange: (sortBy: SortOption) => void;
  updatesCount?: number;
  onlyUpdates?: boolean;
  onOnlyUpdatesChange?: (onlyUpdates: boolean) => void;
}

export function FilterBar({
  category,
  onCategoryChange,
  firmware,
  onFirmwareChange,
  sortBy,
  onSortByChange,
  updatesCount = 0,
  onlyUpdates = false,
  onOnlyUpdatesChange,
}: FilterBarProps) {
  const currentSortLabel =
    SORT_OPTIONS.find((option) => option.value === sortBy)?.label ?? "Recomendados";

  return (
    <section
      aria-label="Filtros do catálogo"
      className="flex flex-col justify-between gap-3 xl:flex-row xl:items-center"
    >
      <nav aria-label="Categorias" className="flex flex-wrap items-center gap-2">
        {CATEGORY_FILTER_OPTIONS.map((option) => {
          const active = category === option.value;
          return (
            <button
              key={option.value}
              type="button"
              aria-pressed={active}
              onClick={() => onCategoryChange(option.value)}
              className={cn(
                "inline-flex min-h-[40px] shrink-0 items-center whitespace-nowrap rounded-full border px-4 py-2 text-[13px] font-semibold transition-all duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 focus-visible:ring-offset-2 focus-visible:ring-offset-[#060a14]",
                active
                  ? "border-sky-400/60 bg-[#0070D1] text-white shadow-[0_8px_22px_-6px_rgba(0,112,209,0.75)]"
                  : "border-slate-800/90 bg-[#0c1424] text-slate-300 hover:border-sky-500/40 hover:bg-[#111c33] hover:text-white",
              )}
            >
              {option.label}
            </button>
          );
        })}

        {(updatesCount > 0 || onlyUpdates) && onOnlyUpdatesChange ? (
          <button
            type="button"
            aria-pressed={onlyUpdates}
            onClick={() => onOnlyUpdatesChange(!onlyUpdates)}
            className={cn(
              "inline-flex min-h-[40px] shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border px-4 py-2 text-[13px] font-semibold tabular-nums transition-all duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400 focus-visible:ring-offset-2 focus-visible:ring-offset-[#060a14]",
              onlyUpdates
                ? "border-amber-400/70 bg-amber-500 text-slate-950 shadow-[0_8px_22px_-6px_rgba(245,158,11,0.75)]"
                : "border-amber-500/35 bg-amber-500/10 text-amber-300 hover:border-amber-400/60 hover:bg-amber-500/20 hover:text-amber-200",
            )}
          >
            <ArrowUpCircle className="size-3.5" />
            <span>Atualizações ({updatesCount})</span>
          </button>
        ) : null}
      </nav>

      <div className="flex flex-wrap items-center gap-2">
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
            className="h-10 data-[size=default]:h-10 min-w-[126px] rounded-full border-slate-800/90 bg-[#0c1424] px-4 text-xs font-semibold text-slate-200 tabular-nums transition-colors hover:border-sky-500/40 hover:bg-[#111c33] focus-visible:ring-2 focus-visible:ring-sky-400"
          >
            <span className="text-slate-400">FW:</span>
            <SelectValue>{firmware}</SelectValue>
          </SelectTrigger>
          <SelectContent
            align="end"
            className="min-w-[152px]"
          >
            {FIRMWARE_FILTER_OPTIONS.map((fw) => (
              <SelectItem key={fw} value={fw} className="text-xs tabular-nums">
                {fw}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>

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
            className="h-10 data-[size=default]:h-10 min-w-[168px] rounded-full border-slate-800/90 bg-[#0c1424] px-4 text-xs font-semibold text-slate-200 transition-colors hover:border-sky-500/40 hover:bg-[#111c33] focus-visible:ring-2 focus-visible:ring-sky-400"
          >
            <SelectValue>{currentSortLabel}</SelectValue>
          </SelectTrigger>
          <SelectContent
            align="end"
            className="min-w-[196px]"
          >
            {SORT_OPTIONS.map((option) => (
              <SelectItem key={option.value} value={option.value} className="text-xs">
                {option.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
    </section>
  );
}

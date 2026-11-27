"use client";

import { useEffect, useRef } from "react";
import { Gamepad2, Loader2, Search, X } from "lucide-react";
import { CountryFlag } from "@/components/country-flag";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  DESCRIPTION_LANGUAGE_OPTIONS,
  isDescriptionLanguage,
  type DescriptionLanguage,
} from "@/lib/translation-cache";

interface HubHeaderProps {
  search: string;
  onSearchChange: (value: string) => void;
  descriptionLang: DescriptionLanguage;
  onDescriptionLangChange: (lang: DescriptionLanguage) => void;
  isTranslating?: boolean;
}

export function HubHeader({
  search,
  onSearchChange,
  descriptionLang,
  onDescriptionLangChange,
  isTranslating = false,
}: HubHeaderProps) {
  const searchInputRef = useRef<HTMLInputElement>(null);
  const currentLangLabel =
    DESCRIPTION_LANGUAGE_OPTIONS.find((opt) => opt.value === descriptionLang)?.label ??
    "Original (EN)";

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "/" || event.metaKey || event.ctrlKey || event.altKey) {
        return;
      }

      const target = event.target as HTMLElement | null;
      const tagName = target?.tagName?.toLowerCase();
      if (
        tagName === "input" ||
        tagName === "textarea" ||
        tagName === "select" ||
        target?.isContentEditable
      ) {
        return;
      }

      event.preventDefault();
      searchInputRef.current?.focus();
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, []);

  return (
    <header className="sticky top-0 z-30 border-b border-slate-800/70 bg-[#060a14]/95">
      <div className="mx-auto flex w-full max-w-7xl flex-col gap-3 px-4 py-3.5 sm:px-6 md:h-16 md:flex-row md:items-center md:justify-between md:gap-6 md:py-0">
        <div className="flex items-center gap-3">
          <div className="flex size-10 shrink-0 items-center justify-center rounded-2xl border border-sky-400/30 bg-[#0070D1]/20 text-sky-300 shadow-[0_0_24px_-8px_rgba(0,112,209,0.85)]">
            <Gamepad2 className="size-5" />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <h1 className="truncate text-base font-bold tracking-tight text-white">
                PS5 Payload Hub
              </h1>
              <span className="rounded-full border border-sky-400/25 bg-sky-500/10 px-2 py-0.5 font-mono text-[10px] font-semibold text-sky-300">
                PS5
              </span>
            </div>
            <p className="truncate text-xs text-slate-400">
              Catálogo comunitário de payloads, patches e homebrew
            </p>
          </div>
        </div>

        <div className="flex w-full items-center gap-2 md:max-w-xl">
          <div className="relative min-w-0 flex-1">
            <Search className="pointer-events-none absolute top-1/2 left-4 size-4 -translate-y-1/2 text-slate-400" />
            <input
              ref={searchInputRef}
              type="search"
              value={search}
              onChange={(e) => onSearchChange(e.target.value)}
              placeholder="Buscar payloads, patches ou autores..."
              aria-label="Buscar payloads"
              className="h-11 w-full rounded-full border border-slate-800/90 bg-[#0c1424] pr-11 pl-10 text-base text-slate-100 placeholder:text-slate-500 transition-all duration-150 focus:border-sky-400/70 focus:bg-[#101a30] focus:outline-none focus:ring-2 focus:ring-sky-400/25 md:text-sm"
            />
            {search ? (
              <button
                type="button"
                onClick={() => onSearchChange("")}
                aria-label="Limpar busca"
                className="absolute top-1/2 right-3 flex size-7 -translate-y-1/2 items-center justify-center rounded-full text-slate-400 transition-colors hover:bg-slate-800 hover:text-white focus-visible:ring-2 focus-visible:ring-sky-400"
              >
                <X className="size-3.5" />
              </button>
            ) : (
              <kbd className="pointer-events-none absolute top-1/2 right-3.5 hidden -translate-y-1/2 rounded-full border border-slate-700/80 bg-slate-900/90 px-2 py-0.5 font-mono text-[10px] text-slate-400 md:inline-flex">
                /
              </kbd>
            )}
          </div>

          <Select
            value={descriptionLang}
            onValueChange={(value) => {
              if (isDescriptionLanguage(value)) {
                onDescriptionLangChange(value);
              }
            }}
          >
            <SelectTrigger
              aria-label={`Idioma das descrições: ${currentLangLabel}`}
              title={`Idioma das descrições: ${currentLangLabel}`}
              className="h-11 data-[size=default]:h-11 w-auto shrink-0 rounded-full border-slate-800/90 bg-[#0c1424] px-3 text-slate-200 transition-colors hover:border-sky-500/40 focus-visible:ring-2 focus-visible:ring-sky-400"
            >
              <SelectValue className="flex-none items-center justify-center">
                {isTranslating ? (
                  <Loader2 className="size-5 shrink-0 animate-spin text-sky-400" />
                ) : (
                  <CountryFlag lang={descriptionLang} />
                )}
              </SelectValue>
            </SelectTrigger>
            <SelectContent
              align="end"
              alignItemWithTrigger={false}
              sideOffset={6}
              className="min-w-[184px]"
            >
              {DESCRIPTION_LANGUAGE_OPTIONS.map((option) => (
                <SelectItem key={option.value} value={option.value} className="text-xs">
                  <span className="inline-flex items-center gap-2.5">
                    <CountryFlag lang={option.value} className="size-4" />
                    <span>{option.label}</span>
                  </span>
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>
    </header>
  );
}

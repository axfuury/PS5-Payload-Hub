"use client";

import { useEffect, useRef } from "react";
import { Check, Copy, Plus, Search, Terminal, Wifi, WifiOff, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";
import type { BridgeConfig } from "@/lib/bridge-client";

interface HubHeaderProps {
  search: string;
  onSearchChange: (value: string) => void;
  bridgeConfig: BridgeConfig;
  bridgeOnline: boolean;
  ps5VerifiedReachable: boolean;
  onOpenSetup: () => void;
  onOpenSuggest: () => void;
  copiedFeed: boolean;
  onCopyFeedSuccess: () => void;
}

export function HubHeader({
  search,
  onSearchChange,
  bridgeConfig,
  bridgeOnline,
  ps5VerifiedReachable,
  onOpenSetup,
  onOpenSuggest,
  copiedFeed,
  onCopyFeedSuccess,
}: HubHeaderProps) {
  const searchInputRef = useRef<HTMLInputElement>(null);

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

  const handleCopyFeed = async () => {
    const feedUrl = `${window.location.origin}/api/payloads.json`;
    try {
      await navigator.clipboard.writeText(feedUrl);
      onCopyFeedSuccess();
      toast.success("Feed JSON copiado para a área de transferência.");
    } catch {
      toast.error("Não foi possível copiar o endereço do feed.");
    }
  };

  const hasHost = Boolean(bridgeConfig.ps5Host);
  const isReady = bridgeOnline && hasHost;

  let statusDotClass = "bg-zinc-500";
  let statusText = "PS5: Desconectado";
  if (isReady) {
    statusDotClass = "bg-emerald-500";
    statusText = ps5VerifiedReachable
      ? `${bridgeConfig.ps5Host} • Pronto`
      : `${bridgeConfig.ps5Host} • Ponte Ativa`;
  } else if (hasHost && !bridgeOnline) {
    statusDotClass = "bg-amber-500";
    statusText = `${bridgeConfig.ps5Host} • Ponte Offline`;
  } else if (bridgeOnline) {
    statusDotClass = "bg-sky-500";
    statusText = "Configurar PS5";
  }

  return (
    <header className="sticky top-0 z-30 border-b border-zinc-800/80 bg-zinc-950/95">
      <div className="mx-auto flex w-full max-w-7xl flex-col gap-3 px-4 py-3 sm:px-6 md:flex-row md:items-center md:justify-between md:gap-4">
        <div className="flex items-center justify-between gap-3">
          <div className="flex min-w-0 items-center gap-2.5">
            <div className="flex size-8 shrink-0 items-center justify-center rounded-lg border border-zinc-800 bg-zinc-900 text-sky-400">
              <Terminal className="size-4" />
            </div>
            <div className="min-w-0">
              <h1 className="truncate text-sm font-semibold tracking-tight text-zinc-100 sm:text-base">
                PS5 Payload Hub
              </h1>
              <p className="hidden truncate text-[11px] text-zinc-400 sm:block">
                Catálogo curado com envio direto na rede local
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 md:hidden">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={handleCopyFeed}
              aria-label="Copiar Feed JSON"
              className="min-h-[36px] border-zinc-800 bg-zinc-900/80 px-2.5 text-zinc-200 hover:bg-zinc-800"
            >
              {copiedFeed ? <Check className="size-3.5 text-emerald-400" /> : <Copy className="size-3.5" />}
            </Button>

            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={onOpenSetup}
              className={cn(
                "min-h-[36px] max-w-[148px] border-zinc-800 bg-zinc-900/80 px-2.5 text-xs text-zinc-200 hover:bg-zinc-800",
                isReady && "border-emerald-500/30 bg-emerald-500/10 text-emerald-300",
              )}
            >
              <span className={cn("size-2 shrink-0 rounded-full", statusDotClass)} />
              <span className="truncate tabular-nums">
                {hasHost ? bridgeConfig.ps5Host : "PS5"}
              </span>
            </Button>

            <Button
              type="button"
              size="sm"
              onClick={onOpenSuggest}
              aria-label="Sugerir Repositório"
              className="min-h-[36px] bg-sky-500 px-2.5 text-zinc-950 hover:bg-sky-400"
            >
              <Plus className="size-4" />
            </Button>
          </div>
        </div>

        <div className="relative w-full md:max-w-md md:flex-1">
          <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-zinc-500" />
          <input
            ref={searchInputRef}
            type="search"
            value={search}
            onChange={(e) => onSearchChange(e.target.value)}
            placeholder="Buscar payloads, loaders ou autores..."
            aria-label="Buscar payloads"
            className="h-9 w-full rounded-lg border border-zinc-800 bg-zinc-900/70 pr-14 pl-9 text-base text-zinc-100 placeholder:text-zinc-500 transition-colors focus:border-sky-500/60 focus:outline-none focus:ring-2 focus:ring-sky-500/20 md:text-sm"
          />
          {search ? (
            <button
              type="button"
              onClick={() => onSearchChange("")}
              aria-label="Limpar busca"
              className="absolute top-1/2 right-2.5 flex size-6 -translate-y-1/2 items-center justify-center rounded text-zinc-400 transition-colors hover:bg-zinc-800 hover:text-zinc-100"
            >
              <X className="size-3.5" />
            </button>
          ) : (
            <kbd className="pointer-events-none absolute top-1/2 right-2.5 hidden -translate-y-1/2 rounded border border-zinc-700/80 bg-zinc-800/80 px-1.5 py-0.5 font-mono text-[10px] text-zinc-400 md:inline-flex">
              /
            </kbd>
          )}
        </div>

        <div className="hidden items-center gap-2 md:flex">
          <Tooltip>
            <TooltipTrigger
              render={
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={handleCopyFeed}
                  className="h-9 border-zinc-800 bg-zinc-900/70 text-zinc-200 hover:border-zinc-700 hover:bg-zinc-800/80"
                />
              }
            >
              {copiedFeed ? (
                <Check className="size-3.5 text-emerald-400" />
              ) : (
                <Copy className="size-3.5 text-zinc-400" />
              )}
              <span>Copiar Feed JSON</span>
            </TooltipTrigger>
            <TooltipContent>Copiar URL do feed compatível com gerenciadores de payload</TooltipContent>
          </Tooltip>

          <Tooltip>
            <TooltipTrigger
              render={
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={onOpenSetup}
                  className={cn(
                    "h-9 border-zinc-800 bg-zinc-900/70 text-zinc-200 hover:border-zinc-700 hover:bg-zinc-800/80",
                    isReady &&
                      "border-emerald-500/35 bg-emerald-500/10 text-emerald-300 hover:border-emerald-500/50 hover:bg-emerald-500/15",
                  )}
                />
              }
            >
              {isReady ? (
                <Wifi className="size-3.5 text-emerald-400" />
              ) : (
                <WifiOff className="size-3.5 text-zinc-400" />
              )}
              <span className={cn("size-2 rounded-full", statusDotClass)} />
              <span className="tabular-nums">{statusText}</span>
            </TooltipTrigger>
            <TooltipContent>Configurar IP do PS5 e ponte de envio local</TooltipContent>
          </Tooltip>

          <Button
            type="button"
            size="sm"
            onClick={onOpenSuggest}
            className="h-9 bg-sky-500 font-medium text-zinc-950 hover:bg-sky-400"
          >
            <Plus className="size-4" />
            <span>Sugerir Repositório</span>
          </Button>
        </div>
      </div>
    </header>
  );
}

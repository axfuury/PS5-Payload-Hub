"use client";

import {
  AlertTriangle,
  Bookmark,
  PackageSearch,
  RefreshCw,
  ShieldCheck,
  Star,
  ThumbsDown,
  ThumbsUp,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import {
  formatCompactNumber,
  formatRelativeDate,
  getAssetExtensionBadge,
  getCategoryLabel,
} from "@/lib/format";
import { cn } from "@/lib/utils";
import { hasWatchlistUpdate, type WatchlistMap } from "@/lib/watchlist";
import type { PublicRepoCard, RepositoryId } from "@/lib/types";

interface PayloadGridProps {
  repos: PublicRepoCard[] | undefined;
  isLoading: boolean;
  hasError?: boolean;
  hasActiveFilters: boolean;
  myVotes: Record<string, "up" | "down">;
  votingRepoId: string | null;
  watchlist: WatchlistMap;
  onSelectRepo: (canonicalSlug: string) => void;
  onVote: (repoId: RepositoryId, direction: "up" | "down") => void;
  onToggleWatchlist: (canonicalSlug: string, latestTag?: string) => void;
  onClearFilters: () => void;
  onOpenSuggest: () => void;
  onRetry?: () => void;
}

function getRepoMonogram(name: string): string {
  const clean = name.replace(/[^a-zA-Z0-9]/g, "");
  if (!clean) return "P5";
  return clean.slice(0, 2).toUpperCase();
}

function PayloadGridSkeleton() {
  return (
    <div
      aria-label="Carregando catálogo"
      className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3"
    >
      {Array.from({ length: 6 }).map((_, index) => (
        <div
          key={index}
          className="flex min-h-[184px] flex-col justify-between gap-3 rounded-xl border border-zinc-800/80 bg-zinc-900/50 p-4 animate-pulse"
        >
          <div className="space-y-3">
            <div className="flex items-start gap-3">
              <div className="size-8 shrink-0 rounded-lg bg-zinc-800" />
              <div className="flex-1 space-y-1.5">
                <div className="h-4 w-36 rounded bg-zinc-800" />
                <div className="h-3 w-44 rounded bg-zinc-800/80" />
              </div>
            </div>
            <div className="space-y-1.5">
              <div className="h-3 w-full rounded bg-zinc-800/80" />
              <div className="h-3 w-4/5 rounded bg-zinc-800/70" />
            </div>
            <div className="h-3.5 w-48 rounded bg-zinc-800/70" />
          </div>
          <div className="flex items-center justify-between border-t border-zinc-800/70 pt-3">
            <div className="h-3.5 w-28 rounded bg-zinc-800" />
            <div className="h-7 w-24 rounded-md bg-zinc-800" />
          </div>
        </div>
      ))}
    </div>
  );
}

export function PayloadGrid({
  repos,
  isLoading,
  hasError,
  hasActiveFilters,
  myVotes,
  votingRepoId,
  watchlist,
  onSelectRepo,
  onVote,
  onToggleWatchlist,
  onClearFilters,
  onOpenSuggest,
  onRetry,
}: PayloadGridProps) {
  if (isLoading) {
    return <PayloadGridSkeleton />;
  }

  if (hasError) {
    return (
      <div className="flex flex-col items-center justify-center rounded-xl border border-zinc-800/80 bg-zinc-900/40 px-6 py-14 text-center">
        <div className="mb-3 flex size-10 items-center justify-center rounded-lg border border-red-500/30 bg-red-500/10 text-red-400">
          <AlertTriangle className="size-5" />
        </div>
        <h2 className="text-sm font-semibold text-zinc-100">
          Não foi possível carregar o catálogo
        </h2>
        <p className="mt-1 max-w-sm text-xs text-zinc-400">
          Verifique sua conexão e tente atualizar a listagem.
        </p>
        {onRetry ? (
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={onRetry}
            className="mt-4 border-zinc-800 bg-zinc-900 text-zinc-200 hover:bg-zinc-800"
          >
            <RefreshCw className="size-3.5" />
            <span>Tentar Novamente</span>
          </Button>
        ) : null}
      </div>
    );
  }

  if (!repos || repos.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center rounded-xl border border-zinc-800/80 bg-zinc-900/40 px-6 py-14 text-center">
        <div className="mb-3 flex size-10 items-center justify-center rounded-lg border border-zinc-800 bg-zinc-900 text-zinc-400">
          <PackageSearch className="size-5" />
        </div>
        <h2 className="text-sm font-semibold text-zinc-100">Nenhum payload encontrado</h2>
        <p className="mt-1 max-w-sm text-xs text-zinc-400">
          {hasActiveFilters
            ? "Nenhum item corresponde aos filtros selecionados."
            : "Ainda não há repositórios indexados nesta visualização."}
        </p>
        <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
          {hasActiveFilters ? (
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={onClearFilters}
              className="border-zinc-800 bg-zinc-900 text-zinc-200 hover:bg-zinc-800"
            >
              Limpar Filtros
            </Button>
          ) : null}
          <Button
            type="button"
            size="sm"
            onClick={onOpenSuggest}
            className="bg-zinc-100 font-medium text-zinc-950 hover:bg-white"
          >
            Sugerir Repositório
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
      {repos.map((repo) => {
        const activeVote = myVotes[repo._id];
        const isWatched = Boolean(watchlist[repo.canonicalSlug.toLowerCase()]);
        const isUpdated = hasWatchlistUpdate(watchlist, repo.canonicalSlug, repo.latestTag);
        const extBadge = getAssetExtensionBadge(repo.latestAssetName);
        const isVoting = votingRepoId === repo._id;
        const firmwareSummary =
          repo.firmwares.length > 0 && repo.firmwares[0] !== "Todos"
            ? `FW ${repo.firmwares.slice(0, 3).join(", ")}${repo.firmwares.length > 3 ? ` +${repo.firmwares.length - 3}` : ""}`
            : "Todos FWs";

        return (
          <article
            key={repo._id}
            className="group relative flex flex-col justify-between gap-3 rounded-xl border border-zinc-800/80 bg-zinc-900/45 p-4 transition-colors duration-150 hover:border-zinc-700 hover:bg-zinc-900/80"
          >
            <div className="space-y-3">
              <div className="flex items-start justify-between gap-2.5">
                <div className="flex min-w-0 flex-1 items-start gap-2.5">
                  <div className="flex size-8 shrink-0 items-center justify-center rounded-lg border border-zinc-800 bg-zinc-950 font-mono text-[11px] font-semibold text-zinc-300">
                    {getRepoMonogram(repo.displayName)}
                  </div>
                  <div className="min-w-0 flex-1">
                    <button
                      type="button"
                      onClick={() => onSelectRepo(repo.canonicalSlug)}
                      className="block w-full truncate text-left text-[15px] leading-snug font-semibold tracking-tight text-zinc-100 transition-colors group-hover:text-white focus:outline-none after:absolute after:inset-0 after:rounded-xl"
                    >
                      {repo.displayName}
                    </button>
                    <p className="truncate font-mono text-[11px] text-zinc-500">
                      {repo.canonicalSlug}
                    </p>
                  </div>
                </div>

                <Tooltip>
                  <TooltipTrigger
                    render={
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onToggleWatchlist(repo.canonicalSlug, repo.latestTag);
                        }}
                        aria-label={
                          isWatched
                            ? `Remover ${repo.displayName} dos acompanhados`
                            : `Acompanhar atualizações de ${repo.displayName}`
                        }
                        className={cn(
                          "relative z-10 flex size-7 shrink-0 items-center justify-center rounded-md transition-colors duration-150",
                          isWatched
                            ? "bg-sky-500/15 text-sky-300 hover:bg-sky-500/25"
                            : "text-zinc-500 hover:bg-zinc-800/80 hover:text-zinc-200",
                        )}
                      />
                    }
                  >
                    <Bookmark className={cn("size-3.5", isWatched && "fill-current")} />
                  </TooltipTrigger>
                  <TooltipContent>
                    {isWatched ? "Remover dos acompanhados" : "Acompanhar atualizações"}
                  </TooltipContent>
                </Tooltip>
              </div>

              <p className="line-clamp-2 min-h-[2.5rem] text-[13px] leading-relaxed text-zinc-400">
                {repo.description}
              </p>

              <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] text-zinc-400">
                <span className="font-medium text-zinc-300">
                  {getCategoryLabel(repo.category)}
                </span>

                {repo.latestTag ? (
                  <>
                    <span className="text-zinc-700">·</span>
                    <span className="font-mono text-zinc-300 tabular-nums">{repo.latestTag}</span>
                  </>
                ) : null}

                {extBadge ? (
                  <>
                    <span className="text-zinc-700">·</span>
                    <span className="font-mono font-medium text-sky-400">{extBadge}</span>
                  </>
                ) : null}

                <span className="text-zinc-700">·</span>
                <span className="font-mono text-zinc-500 tabular-nums">{firmwareSummary}</span>

                {repo.isRecommended ? (
                  <Badge
                    variant="outline"
                    className="ml-auto h-5 border-emerald-500/35 bg-emerald-500/10 px-1.5 text-[10px] font-medium text-emerald-300"
                  >
                    <ShieldCheck className="size-3" />
                    Recomendado
                  </Badge>
                ) : null}

                {isUpdated ? (
                  <Badge
                    variant="outline"
                    className="h-5 border-sky-500/40 bg-sky-500/15 px-1.5 text-[10px] font-medium text-sky-300"
                  >
                    Atualizado
                  </Badge>
                ) : null}
              </div>
            </div>

            <div className="flex items-center justify-between gap-2 border-t border-zinc-800/60 pt-3">
              <div className="flex min-w-0 items-center gap-2 text-xs text-zinc-400">
                <span className="inline-flex items-center gap-1 font-mono text-[11px] font-medium text-zinc-300 tabular-nums">
                  <Star className="size-3 text-amber-400/90" />
                  {formatCompactNumber(repo.stars)}
                </span>

                {repo.latestReleaseAt ? (
                  <>
                    <span className="text-zinc-700">·</span>
                    <span className="truncate text-[11px] text-zinc-500 tabular-nums">
                      {formatRelativeDate(repo.latestReleaseAt)}
                    </span>
                  </>
                ) : repo.syncStatus === "queued" || repo.syncStatus === "syncing" ? (
                  <>
                    <span className="text-zinc-700">·</span>
                    <span className="text-[11px] text-zinc-500">Na fila</span>
                  </>
                ) : null}

                {repo.latestAssetSha256 ? (
                  <Tooltip>
                    <TooltipTrigger
                      render={
                        <span className="relative z-10 inline-flex items-center gap-0.5 text-[11px] text-emerald-400/90" />
                      }
                    >
                      <ShieldCheck className="size-3.5" />
                    </TooltipTrigger>
                    <TooltipContent>SHA-256 verificado na release</TooltipContent>
                  </Tooltip>
                ) : null}
              </div>

              <div className="relative z-10 inline-flex items-center divide-x divide-zinc-800 overflow-hidden rounded-md border border-zinc-800 bg-zinc-950/70">
                <button
                  type="button"
                  disabled={isVoting}
                  onClick={(e) => {
                    e.stopPropagation();
                    onVote(repo._id, "up");
                  }}
                  aria-label={`Votar positivo em ${repo.displayName}`}
                  aria-pressed={activeVote === "up"}
                  className={cn(
                    "inline-flex h-7 items-center gap-1 px-2 font-mono text-[11px] tabular-nums transition-colors duration-150 disabled:opacity-50",
                    activeVote === "up"
                      ? "bg-emerald-500/15 text-emerald-300"
                      : "text-zinc-400 hover:bg-zinc-900 hover:text-zinc-200",
                  )}
                >
                  <ThumbsUp className="size-3" />
                  <span>{repo.upVotes}</span>
                </button>

                <button
                  type="button"
                  disabled={isVoting}
                  onClick={(e) => {
                    e.stopPropagation();
                    onVote(repo._id, "down");
                  }}
                  aria-label={`Votar negativo em ${repo.displayName}`}
                  aria-pressed={activeVote === "down"}
                  className={cn(
                    "inline-flex h-7 items-center gap-1 px-2 font-mono text-[11px] tabular-nums transition-colors duration-150 disabled:opacity-50",
                    activeVote === "down"
                      ? "bg-red-500/15 text-red-300"
                      : "text-zinc-400 hover:bg-zinc-900 hover:text-zinc-200",
                  )}
                >
                  <ThumbsDown className="size-3" />
                  <span>{repo.downVotes}</span>
                </button>
              </div>
            </div>
          </article>
        );
      })}
    </div>
  );
}

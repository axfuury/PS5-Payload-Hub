"use client";

import { useRef, type KeyboardEvent, type PointerEvent } from "react";
import {
  AlertTriangle,
  ArrowUpCircle,
  CheckCircle2,
  PackageSearch,
  RefreshCw,
  ShieldCheck,
  Star,
  ThumbsDown,
  ThumbsUp,
} from "lucide-react";
import type { PayloadInstallStatus } from "@/lib/installed-payloads";
import { RepoAvatar } from "@/components/repo-avatar";
import { VerifiedBadge } from "@/components/verified-badge";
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
import type { PublicRepoCard, RepositoryId } from "@/lib/types";

interface PayloadGridProps {
  repos: PublicRepoCard[] | undefined;
  isLoading: boolean;
  hasError?: boolean;
  hasActiveFilters: boolean;
  myVotes: Record<string, "up" | "down">;
  votingRepoId: string | null;
  installStatusBySlug?: Record<string, PayloadInstallStatus>;
  onSelectRepo: (canonicalSlug: string) => void;
  onVote: (repoId: RepositoryId, direction: "up" | "down") => void;
  onClearFilters: () => void;
  onRetry?: () => void;
  resolveDescription?: (rawDescription: string) => string;
}

function PayloadGridSkeleton() {
  return (
    <div
      aria-label="Carregando catálogo"
      className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3"
    >
      {Array.from({ length: 6 }).map((_, index) => (
        <div
          key={index}
          className="flex min-h-[204px] flex-col justify-between gap-3 rounded-2xl border border-slate-800/80 bg-[#0c1424] p-5 animate-pulse"
        >
          <div className="space-y-3">
            <div className="h-5 w-24 rounded-md bg-slate-800" />
            <div className="flex items-start gap-3">
              <div className="size-[42px] shrink-0 rounded-sm bg-slate-800" />
              <div className="flex-1 space-y-2">
                <div className="h-4 w-36 rounded-full bg-slate-800" />
                <div className="h-3 w-44 rounded-full bg-slate-800/80" />
              </div>
            </div>
            <div className="space-y-2">
              <div className="h-3 w-full rounded-full bg-slate-800/80" />
              <div className="h-3 w-4/5 rounded-full bg-slate-800/70" />
            </div>
          </div>
          <div className="flex items-center justify-between border-t border-slate-800/70 pt-3">
            <div className="h-3.5 w-28 rounded-full bg-slate-800" />
            <div className="flex gap-2">
              <div className="h-8 w-16 rounded-full bg-slate-800" />
              <div className="h-8 w-16 rounded-full bg-slate-800" />
            </div>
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
  installStatusBySlug,
  onSelectRepo,
  onVote,
  onClearFilters,
  onRetry,
  resolveDescription,
}: PayloadGridProps) {
  const gridRef = useRef<HTMLDivElement>(null);

  const handleCardPointerMove = (event: PointerEvent<HTMLElement>) => {
    if (event.pointerType !== "mouse") return;
    const card = event.currentTarget;
    const rect = card.getBoundingClientRect();
    card.style.setProperty("--ps5-x", `${event.clientX - rect.left}px`);
    card.style.setProperty("--ps5-y", `${event.clientY - rect.top}px`);
  };

  const handleCardPointerLeave = (event: PointerEvent<HTMLElement>) => {
    if (event.pointerType !== "mouse") return;
    const card = event.currentTarget;
    card.style.removeProperty("--ps5-x");
    card.style.removeProperty("--ps5-y");
  };

  const handleCardKeyDown = (event: KeyboardEvent<HTMLButtonElement>, index: number) => {
    const key = event.key;
    if (key !== "ArrowRight" && key !== "ArrowLeft" && key !== "ArrowDown" && key !== "ArrowUp") {
      return;
    }

    const container = gridRef.current;
    if (!container) return;

    const triggers = Array.from(
      container.querySelectorAll<HTMLButtonElement>("[data-card-trigger='true']"),
    );
    if (triggers.length === 0) return;

    const computedCols = getComputedStyle(container).gridTemplateColumns.split(" ").filter(Boolean).length;
    const cols = Math.max(1, computedCols);

    let nextIndex = index;
    if (key === "ArrowRight") nextIndex = index + 1;
    else if (key === "ArrowLeft") nextIndex = index - 1;
    else if (key === "ArrowDown") nextIndex = index + cols;
    else if (key === "ArrowUp") nextIndex = index - cols;

    if (nextIndex >= 0 && nextIndex < triggers.length) {
      event.preventDefault();
      triggers[nextIndex]?.focus();
    }
  };

  if (isLoading) {
    return <PayloadGridSkeleton />;
  }

  if (hasError) {
    return (
      <div className="flex flex-col items-center justify-center rounded-3xl border border-slate-800/80 bg-[#0c1424]/80 px-6 py-14 text-center">
        <div className="mb-3 flex size-12 items-center justify-center rounded-2xl border border-rose-500/30 bg-rose-500/10 text-rose-400">
          <AlertTriangle className="size-5" />
        </div>
        <h2 className="text-sm font-semibold text-white">
          Não foi possível carregar o catálogo
        </h2>
        <p className="mt-1 max-w-sm text-xs text-slate-400">
          Verifique sua conexão e tente novamente.
        </p>
        {onRetry ? (
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={onRetry}
            className="mt-4 min-h-[40px] rounded-full border-slate-700 bg-slate-900 px-4 text-slate-200 hover:bg-slate-800"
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
      <div className="flex flex-col items-center justify-center rounded-3xl border border-slate-800/80 bg-[#0c1424]/80 px-6 py-14 text-center">
        <div className="mb-3 flex size-12 items-center justify-center rounded-2xl border border-slate-800 bg-slate-900 text-slate-400">
          <PackageSearch className="size-5" />
        </div>
        <h2 className="text-sm font-semibold text-white">Nenhum payload encontrado</h2>
        <p className="mt-1 max-w-sm text-xs text-slate-400">
          {hasActiveFilters
            ? "Nenhum item corresponde aos filtros selecionados."
            : "Ainda não há repositórios indexados nesta visualização."}
        </p>
        {hasActiveFilters ? (
          <Button
            type="button"
            size="sm"
            onClick={onClearFilters}
            className="mt-4 min-h-[40px] rounded-full bg-[#0070D1] px-5 font-semibold text-white hover:bg-[#1a84e0]"
          >
            Limpar Filtros
          </Button>
        ) : null}
      </div>
    );
  }

  return (
    <div ref={gridRef} className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
      {repos.map((repo, index) => {
        const activeVote = myVotes[repo._id];
        const extBadge = getAssetExtensionBadge(repo.latestAssetName);
        const isVoting = votingRepoId === repo._id;
        const installStatus = installStatusBySlug?.[repo.canonicalSlug];
        const firmwareSummary =
          repo.firmwares.length > 0 && repo.firmwares[0] !== "Todos"
            ? `FW ${repo.firmwares.slice(0, 3).join(", ")}${repo.firmwares.length > 3 ? ` +${repo.firmwares.length - 3}` : ""}`
            : "Todos FWs";

        return (
          <article
            key={repo._id}
            onPointerMove={handleCardPointerMove}
            onPointerLeave={handleCardPointerLeave}
            className="ps5-card group relative isolate flex flex-col justify-between gap-3.5 overflow-hidden rounded-2xl border border-slate-800/80 bg-[#0c1424]/90 p-5 transition-[border-color,background-color,box-shadow] duration-150 hover:border-sky-400/45 hover:bg-[#101b30] hover:shadow-[0_14px_34px_-16px_rgba(0,112,209,0.5)] focus-within:border-sky-400 focus-within:bg-[#101b30] focus-within:shadow-[0_0_0_2px_rgba(56,189,248,0.3),0_18px_40px_-16px_rgba(0,112,209,0.6)]"
          >
            <span
              aria-hidden="true"
              className="ps5-card-sheen pointer-events-none absolute inset-0 -z-10 rounded-2xl"
            />
            <span
              aria-hidden="true"
              className="ps5-card-rim pointer-events-none absolute inset-0 z-20 rounded-2xl"
            />
            <div className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <Badge
                  variant="outline"
                  className="h-5 rounded-md border-slate-700/80 bg-slate-900/80 px-2 text-[10px] font-medium text-slate-300"
                >
                  {getCategoryLabel(repo.category)}
                </Badge>

                {installStatus?.kind === "update_available" ? (
                  <span className="inline-flex items-center gap-1 rounded-full border border-amber-500/35 bg-amber-500/10 px-2 py-0.5 font-mono text-[10px] font-semibold text-amber-300 tabular-nums">
                    <ArrowUpCircle className="size-3" />
                    <span>Atualização</span>
                  </span>
                ) : installStatus?.kind === "up_to_date" ||
                  installStatus?.kind === "installed_untracked" ? (
                  <span className="inline-flex items-center gap-1 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 font-mono text-[10px] font-medium text-emerald-300 tabular-nums">
                    <CheckCircle2 className="size-3" />
                    <span>Instalado</span>
                  </span>
                ) : null}
              </div>

              <div className="flex items-start gap-3">
                <RepoAvatar avatarUrl={repo.avatarUrl} displayName={repo.displayName} />
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      translate="no"
                      data-card-trigger="true"
                      onClick={() => onSelectRepo(repo.canonicalSlug)}
                      onKeyDown={(e) => handleCardKeyDown(e, index)}
                      className="max-w-full truncate text-left text-[15px] leading-snug font-semibold tracking-tight text-white transition-colors group-hover:text-sky-200 focus:outline-none after:absolute after:inset-0 after:rounded-2xl"
                    >
                      {repo.displayName}
                    </button>
                    {repo.isRecommended ? <VerifiedBadge /> : null}
                  </div>
                  <p translate="no" className="truncate font-mono text-[11px] text-slate-400">
                    {repo.canonicalSlug}
                  </p>
                </div>
              </div>

              <p className="line-clamp-2 min-h-[2.5rem] text-[13px] leading-relaxed text-slate-300/90">
                {resolveDescription ? resolveDescription(repo.description) : repo.description}
              </p>

              <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] text-slate-400">
                {repo.latestTag ? (
                  <>
                    <span className="font-mono text-slate-200 tabular-nums">{repo.latestTag}</span>
                    <span className="text-slate-700">·</span>
                  </>
                ) : null}

                {extBadge ? (
                  <>
                    <span className="font-mono font-semibold text-sky-400">{extBadge}</span>
                    <span className="text-slate-700">·</span>
                  </>
                ) : null}

                <span className="font-mono text-slate-400 tabular-nums">{firmwareSummary}</span>
              </div>
            </div>

            <div className="flex items-center justify-between gap-2 border-t border-slate-800/70 pt-3">
              <div className="flex min-w-0 items-center gap-2 text-xs text-slate-400">
                <span className="inline-flex items-center gap-1 font-mono text-xs font-medium text-amber-300 tabular-nums">
                  <Star className="size-3.5 fill-amber-400/80 text-amber-400" />
                  {formatCompactNumber(repo.stars)}
                </span>

                {repo.latestReleaseAt ? (
                  <>
                    <span className="text-slate-700">·</span>
                    <span className="truncate text-[11px] text-slate-400 tabular-nums">
                      {formatRelativeDate(repo.latestReleaseAt)}
                    </span>
                  </>
                ) : repo.syncStatus === "queued" || repo.syncStatus === "syncing" ? (
                  <>
                    <span className="text-slate-700">·</span>
                    <span className="text-[11px] text-sky-400">Sincronizando</span>
                  </>
                ) : null}

                {repo.latestAssetSha256 ? (
                  <Tooltip>
                    <TooltipTrigger
                      render={
                        <span className="relative z-10 inline-flex items-center text-emerald-400" />
                      }
                    >
                      <ShieldCheck className="size-3.5" />
                    </TooltipTrigger>
                    <TooltipContent>SHA-256 verificado na release</TooltipContent>
                  </Tooltip>
                ) : null}
              </div>

              <div className="relative z-10 flex items-center gap-1.5">
                <button
                  type="button"
                  disabled={isVoting}
                  onClick={(e) => {
                    e.stopPropagation();
                    onVote(repo._id, "up");
                  }}
                  aria-label={`Curtir ${repo.displayName}`}
                  aria-pressed={activeVote === "up"}
                  className={cn(
                    "inline-flex h-8 items-center gap-1.5 rounded-full border px-2.5 font-mono text-[11px] font-medium tabular-nums transition-all duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400 disabled:opacity-50",
                    activeVote === "up"
                      ? "border-emerald-400 bg-emerald-500 text-slate-950 font-semibold shadow-[0_0_16px_-4px_rgba(16,185,129,0.85)]"
                      : "border-emerald-500/25 bg-emerald-500/10 text-emerald-300 hover:border-emerald-400/50 hover:bg-emerald-500/20 hover:text-emerald-200",
                  )}
                >
                  <ThumbsUp className={cn("size-3.5", activeVote === "up" && "fill-current")} />
                  <span>{repo.upVotes}</span>
                </button>

                <button
                  type="button"
                  disabled={isVoting}
                  onClick={(e) => {
                    e.stopPropagation();
                    onVote(repo._id, "down");
                  }}
                  aria-label={`Descurtir ${repo.displayName}`}
                  aria-pressed={activeVote === "down"}
                  className={cn(
                    "inline-flex h-8 items-center gap-1.5 rounded-full border px-2.5 font-mono text-[11px] font-medium tabular-nums transition-all duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-400 disabled:opacity-50",
                    activeVote === "down"
                      ? "border-rose-400 bg-rose-500 text-white font-semibold shadow-[0_0_16px_-4px_rgba(244,63,94,0.85)]"
                      : "border-rose-500/25 bg-rose-500/10 text-rose-300 hover:border-rose-400/50 hover:bg-rose-500/20 hover:text-rose-200",
                  )}
                >
                  <ThumbsDown className={cn("size-3.5", activeVote === "down" && "fill-current")} />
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

"use client";

import { useEffect, useState } from "react";
import { useQuery } from "convex/react";
import { AnimatePresence, motion } from "motion/react";
import { Drawer } from "vaul";
import {
  AlertCircle,
  Bookmark,
  Check,
  Copy,
  Download,
  ExternalLink,
  Loader2,
  Send,
  ShieldAlert,
  ShieldCheck,
  Star,
  ThumbsDown,
  ThumbsUp,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { api } from "../../convex/_generated/api";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Separator } from "@/components/ui/separator";
import {
  sendPayloadViaBridge,
  type BridgeConfig,
} from "@/lib/bridge-client";
import {
  formatBytes,
  formatCompactNumber,
  formatRelativeDate,
  getCategoryLabel,
} from "@/lib/format";
import { cn } from "@/lib/utils";
import { hasWatchlistUpdate, type WatchlistMap } from "@/lib/watchlist";
import type { RepositoryId } from "@/lib/types";

interface PayloadDetailSheetProps {
  slug: string | null;
  onClose: () => void;
  bridgeConfig: BridgeConfig;
  bridgeOnline: boolean;
  onOpenSetup: () => void;
  myVotes: Record<string, "up" | "down">;
  votingRepoId: string | null;
  onVote: (repoId: RepositoryId, direction: "up" | "down") => void;
  watchlist: WatchlistMap;
  onToggleWatchlist: (canonicalSlug: string, latestTag?: string) => void;
  onMarkWatchlistSeen: (canonicalSlug: string, latestTag: string) => void;
}

function useIsMobileViewport(): boolean {
  const [isMobile, setIsMobile] = useState(false);

  useEffect(() => {
    const media = window.matchMedia("(max-width: 767px)");
    const update = () => setIsMobile(media.matches);
    update();
    media.addEventListener("change", update);
    return () => media.removeEventListener("change", update);
  }, []);

  return isMobile;
}

interface DetailContentProps {
  slug: string;
  onClose: () => void;
  bridgeConfig: BridgeConfig;
  bridgeOnline: boolean;
  onOpenSetup: () => void;
  myVotes: Record<string, "up" | "down">;
  votingRepoId: string | null;
  onVote: (repoId: RepositoryId, direction: "up" | "down") => void;
  watchlist: WatchlistMap;
  onToggleWatchlist: (canonicalSlug: string, latestTag?: string) => void;
  onMarkWatchlistSeen: (canonicalSlug: string, latestTag: string) => void;
}

function PayloadDetailSkeleton() {
  return (
    <div className="space-y-5 p-5 animate-pulse">
      <div className="space-y-2">
        <div className="h-5 w-48 rounded bg-zinc-800" />
        <div className="h-3.5 w-60 rounded bg-zinc-800/80" />
      </div>
      <div className="h-28 rounded-xl border border-zinc-800 bg-zinc-900/60" />
      <div className="h-40 rounded-xl border border-zinc-800 bg-zinc-900/60" />
    </div>
  );
}

function PayloadDetailContent({
  slug,
  onClose,
  bridgeConfig,
  bridgeOnline,
  onOpenSetup,
  myVotes,
  votingRepoId,
  onVote,
  watchlist,
  onToggleWatchlist,
  onMarkWatchlistSeen,
}: DetailContentProps) {
  const detail = useQuery(api.repositories.getBySlug, { canonicalSlug: slug });
  const [copiedSha, setCopiedSha] = useState<string | null>(null);
  const [sendingKey, setSendingKey] = useState<string | null>(null);
  const [sendFeedback, setSendFeedback] = useState<{
    ok: boolean;
    message: string;
  } | null>(null);

  if (detail === undefined) {
    return (
      <div className="flex h-full flex-col">
        <div className="flex items-center justify-between border-b border-zinc-800/80 px-5 py-3.5">
          <span className="text-xs font-medium text-zinc-400">Detalhes do Payload</span>
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            onClick={onClose}
            aria-label="Fechar painel"
            className="text-zinc-400 hover:text-zinc-100"
          >
            <X className="size-4" />
          </Button>
        </div>
        <PayloadDetailSkeleton />
      </div>
    );
  }

  if (detail === null) {
    return (
      <div className="flex h-full flex-col">
        <div className="flex items-center justify-between border-b border-zinc-800/80 px-5 py-3.5">
          <span className="text-xs font-medium text-zinc-400">Detalhes do Payload</span>
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            onClick={onClose}
            aria-label="Fechar painel"
          >
            <X className="size-4" />
          </Button>
        </div>
        <div className="flex flex-1 flex-col items-center justify-center p-6 text-center">
          <AlertCircle className="mb-2 size-6 text-zinc-500" />
          <p className="text-sm font-medium text-zinc-200">Repositório não encontrado</p>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={onClose}
            className="mt-4 border-zinc-800 bg-zinc-900 text-zinc-200"
          >
            Voltar ao Catálogo
          </Button>
        </div>
      </div>
    );
  }

  const { repository, releases, assets } = detail;
  const activeVote = myVotes[repository._id];
  const isVoting = votingRepoId === repository._id;
  const isWatched = Boolean(watchlist[repository.canonicalSlug.toLowerCase()]);
  const hasUpdate = hasWatchlistUpdate(watchlist, repository.canonicalSlug, repository.latestTag);
  const isPs5Ready = bridgeOnline && Boolean(bridgeConfig.ps5Host);

  const assetsByRelease = new Map<string, typeof assets>();
  for (const asset of assets) {
    const list = assetsByRelease.get(asset.releaseId) ?? [];
    list.push(asset);
    assetsByRelease.set(asset.releaseId, list);
  }

  const handleCopySha = async (sha: string) => {
    try {
      await navigator.clipboard.writeText(sha);
      setCopiedSha(sha);
      toast.success("SHA-256 copiado.");
      setTimeout(() => setCopiedSha(null), 1800);
    } catch {
      toast.error("Não foi possível copiar o SHA-256.");
    }
  };

  const handleSendPayload = async (params: {
    key: string;
    downloadUrl: string;
    assetName: string;
    expectedSha256?: string;
  }) => {
    if (!isPs5Ready) {
      toast.info("Configure o IP do PS5 e inicie a ponte local antes de enviar.");
      onOpenSetup();
      return;
    }

    setSendingKey(params.key);
    setSendFeedback(null);

    try {
      const result = await sendPayloadViaBridge({
        host: bridgeConfig.ps5Host,
        port: bridgeConfig.ps5Port,
        bridgePort: bridgeConfig.bridgePort,
        downloadUrl: params.downloadUrl,
        assetName: params.assetName,
        expectedSha256: params.expectedSha256,
      });

      if (!result.ok) {
        const errorText = result.error ?? "Falha ao enviar payload para o PS5.";
        setSendFeedback({ ok: false, message: errorText });
        toast.error(errorText);
        return;
      }

      const sizeText = typeof result.bytesSent === "number" ? formatBytes(result.bytesSent) : "";
      const verificationText = result.sha256Verified
        ? "SHA-256 verificado antes do envio"
        : "Enviado sem SHA-256 oficial";
      const successMessage = `${params.assetName} enviado (${sizeText}) • ${verificationText}.`;

      setSendFeedback({ ok: true, message: successMessage });
      toast.success(successMessage);
    } finally {
      setSendingKey(null);
    }
  };

  const totalVotes = repository.upVotes + repository.downVotes;
  const approvalPercent =
    totalVotes > 0 ? Math.round((repository.upVotes / totalVotes) * 100) : null;

  return (
    <div className="flex h-full flex-col overflow-hidden">
      <div className="flex items-start justify-between gap-3 border-b border-zinc-800/80 px-5 py-4">
        <div className="min-w-0 space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="truncate text-base font-semibold tracking-tight text-zinc-100">
              {repository.displayName}
            </h2>
            {repository.isRecommended ? (
              <Badge
                variant="outline"
                className="border-emerald-500/35 bg-emerald-500/15 text-[11px] text-emerald-300"
              >
                <ShieldCheck className="size-3" />
                Recomendado
              </Badge>
            ) : null}
          </div>

          <div className="flex flex-wrap items-center gap-2 text-xs text-zinc-400">
            <span className="font-mono">{repository.canonicalSlug}</span>
            <span>•</span>
            <a
              href={repository.repoUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 text-sky-400 transition-colors hover:text-sky-300"
            >
              <span>GitHub</span>
              <ExternalLink className="size-3" />
            </a>
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => onToggleWatchlist(repository.canonicalSlug, repository.latestTag)}
            className={cn(
              "h-8 border-zinc-800 bg-zinc-900/70 text-xs",
              isWatched ? "border-sky-500/40 bg-sky-500/15 text-sky-300" : "text-zinc-300",
            )}
          >
            <Bookmark className={cn("size-3.5", isWatched && "fill-current")} />
            <span>{isWatched ? "Acompanhando" : "Acompanhar"}</span>
          </Button>

          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            onClick={onClose}
            aria-label="Fechar detalhes"
            className="hidden text-zinc-400 hover:text-zinc-100 md:inline-flex"
          >
            <X className="size-4" />
          </Button>
        </div>
      </div>

      <div className="flex-1 space-y-5 overflow-y-auto px-5 py-4">
        {hasUpdate && repository.latestTag ? (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-sky-500/30 bg-sky-500/10 px-3 py-2.5">
            <span className="text-xs text-sky-200 tabular-nums">
              Nova versão disponível: <strong className="font-mono">{repository.latestTag}</strong>
            </span>
            <Button
              type="button"
              size="xs"
              variant="outline"
              onClick={() =>
                onMarkWatchlistSeen(repository.canonicalSlug, repository.latestTag ?? "")
              }
              className="border-sky-500/40 bg-zinc-950/80 text-sky-200 hover:bg-zinc-900"
            >
              Marcar como Visto
            </Button>
          </div>
        ) : null}

        <p className="text-xs leading-relaxed text-zinc-300">{repository.description}</p>

        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          <div className="rounded-lg border border-zinc-800/80 bg-zinc-900/50 p-2.5">
            <span className="block text-[11px] text-zinc-500">Score</span>
            <span className="mt-0.5 block font-mono text-sm font-semibold text-zinc-100 tabular-nums">
              {repository.recommendedScore}/100
            </span>
          </div>
          <div className="rounded-lg border border-zinc-800/80 bg-zinc-900/50 p-2.5">
            <span className="block text-[11px] text-zinc-500">Estrelas</span>
            <span className="mt-0.5 inline-flex items-center gap-1 font-mono text-sm font-semibold text-zinc-100 tabular-nums">
              <Star className="size-3.5 text-amber-400" />
              {formatCompactNumber(repository.stars)}
            </span>
          </div>
          <div className="rounded-lg border border-zinc-800/80 bg-zinc-900/50 p-2.5">
            <span className="block text-[11px] text-zinc-500">Aprovação</span>
            <span className="mt-0.5 block font-mono text-sm font-semibold text-zinc-100 tabular-nums">
              {approvalPercent !== null ? `${approvalPercent}%` : "—"}
            </span>
          </div>
          <div className="rounded-lg border border-zinc-800/80 bg-zinc-900/50 p-2.5">
            <span className="block text-[11px] text-zinc-500">Licença</span>
            <span className="mt-0.5 block truncate font-mono text-xs font-medium text-zinc-200">
              {repository.licenseName ?? "Código aberto"}
            </span>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5">
            <Badge
              variant="outline"
              className="border-zinc-700 bg-zinc-900 text-xs text-zinc-300"
            >
              {getCategoryLabel(repository.category)}
            </Badge>
            {repository.firmwares.map((fw) => (
              <span
                key={fw}
                className="rounded-md border border-zinc-800 bg-zinc-900/70 px-2 py-0.5 font-mono text-[11px] text-zinc-300 tabular-nums"
              >
                FW {fw}
              </span>
            ))}
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              disabled={isVoting}
              onClick={() => onVote(repository._id, "up")}
              className={cn(
                "inline-flex h-8 items-center gap-1.5 rounded-lg border px-2.5 font-mono text-xs tabular-nums transition-colors",
                activeVote === "up"
                  ? "border-emerald-500/40 bg-emerald-500/15 text-emerald-300"
                  : "border-zinc-800 bg-zinc-900 text-zinc-300 hover:border-zinc-700",
              )}
            >
              <ThumbsUp className="size-3.5" />
              <span>{repository.upVotes}</span>
            </button>

            <button
              type="button"
              disabled={isVoting}
              onClick={() => onVote(repository._id, "down")}
              className={cn(
                "inline-flex h-8 items-center gap-1.5 rounded-lg border px-2.5 font-mono text-xs tabular-nums transition-colors",
                activeVote === "down"
                  ? "border-red-500/40 bg-red-500/15 text-red-300"
                  : "border-zinc-800 bg-zinc-900 text-zinc-300 hover:border-zinc-700",
              )}
            >
              <ThumbsDown className="size-3.5" />
              <span>{repository.downVotes}</span>
            </button>
          </div>
        </div>

        <div className="rounded-xl border border-zinc-800 bg-zinc-900/60 p-4 space-y-3">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <span className="text-[11px] font-medium uppercase tracking-wider text-zinc-500">
                Artefato Principal
              </span>
              <p className="truncate font-mono text-sm font-medium text-zinc-100">
                {repository.latestAssetName ?? "Nenhum binário publicado"}
              </p>
            </div>
            <div className="text-right font-mono text-xs text-zinc-400 tabular-nums">
              {repository.latestTag ? <div>{repository.latestTag}</div> : null}
              {repository.latestAssetSize ? (
                <div>{formatBytes(repository.latestAssetSize)}</div>
              ) : null}
            </div>
          </div>

          {repository.latestAssetSha256 ? (
            <div className="rounded-lg border border-emerald-500/25 bg-zinc-950/80 p-2.5 space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-emerald-300">
                  <ShieldCheck className="size-3.5" />
                  SHA-256 oficial
                </span>
                <Button
                  type="button"
                  variant="ghost"
                  size="xs"
                  onClick={() => handleCopySha(repository.latestAssetSha256!)}
                  className="text-zinc-300 hover:text-zinc-100"
                >
                  {copiedSha === repository.latestAssetSha256 ? (
                    <Check className="size-3 text-emerald-400" />
                  ) : (
                    <Copy className="size-3" />
                  )}
                  <span>Copiar SHA-256</span>
                </Button>
              </div>
              <p className="break-all font-mono text-[11px] text-zinc-400">
                {repository.latestAssetSha256}
              </p>
            </div>
          ) : (
            <div className="flex items-center gap-2 rounded-lg border border-amber-500/25 bg-amber-500/5 px-3 py-2 text-xs text-amber-300">
              <ShieldAlert className="size-4 shrink-0" />
              <span>Checksum não informado pelo autor</span>
            </div>
          )}

          {repository.latestAssetUrl ? (
            <div className="flex flex-col gap-2 sm:flex-row">
              <a
                href={repository.latestAssetUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex h-9 flex-1 items-center justify-center gap-1.5 rounded-lg border border-zinc-700 bg-zinc-950 px-3 text-xs font-medium text-zinc-100 transition-colors hover:border-zinc-600 hover:bg-zinc-800"
              >
                <Download className="size-3.5" />
                <span>Baixar Payload</span>
              </a>

              <Button
                type="button"
                disabled={sendingKey === "primary"}
                onClick={() =>
                  handleSendPayload({
                    key: "primary",
                    downloadUrl: repository.latestAssetUrl!,
                    assetName: repository.latestAssetName ?? `${repository.name}.elf`,
                    expectedSha256: repository.latestAssetSha256,
                  })
                }
                className={cn(
                  "h-9 flex-1 font-medium",
                  isPs5Ready
                    ? "bg-sky-500 text-zinc-950 hover:bg-sky-400"
                    : "border border-zinc-700 bg-zinc-900 text-zinc-200 hover:bg-zinc-800",
                )}
              >
                {sendingKey === "primary" ? (
                  <Loader2 className="size-3.5 animate-spin" />
                ) : (
                  <Send className="size-3.5" />
                )}
                <span>Enviar para PS5</span>
              </Button>
            </div>
          ) : null}

          {!isPs5Ready && repository.latestAssetUrl ? (
            <p className="text-[11px] text-zinc-400">
              Configure o IP do PS5 e inicie a ponte local para envio direto.
            </p>
          ) : null}

          {sendFeedback ? (
            <div
              className={cn(
                "rounded-lg border px-3 py-2 text-xs tabular-nums",
                sendFeedback.ok
                  ? "border-emerald-500/35 bg-emerald-500/10 text-emerald-300"
                  : "border-red-500/35 bg-red-500/10 text-red-300",
              )}
            >
              {sendFeedback.message}
            </div>
          ) : null}
        </div>

        <Separator className="bg-zinc-800/80" />

        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
              Histórico de Releases
            </h3>
            <span className="font-mono text-[11px] text-zinc-500 tabular-nums">
              {releases.length}
            </span>
          </div>

          {releases.length === 0 ? (
            <p className="rounded-lg border border-zinc-800/80 bg-zinc-900/40 p-3 text-xs text-zinc-400">
              Nenhuma release sincronizada ainda para este repositório.
            </p>
          ) : (
            <div className="space-y-3">
              {releases.map((release) => {
                const relAssets = assetsByRelease.get(release._id) ?? [];
                return (
                  <div
                    key={release._id}
                    className="rounded-xl border border-zinc-800/80 bg-zinc-900/40 p-3.5 space-y-2.5"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <span className="font-mono text-xs font-semibold text-zinc-100 tabular-nums">
                          {release.tagName}
                        </span>
                        {release.isPrerelease ? (
                          <Badge
                            variant="outline"
                            className="border-amber-500/30 bg-amber-500/10 text-[10px] text-amber-300"
                          >
                            Pré-lançamento
                          </Badge>
                        ) : null}
                      </div>
                      <span className="font-mono text-[11px] text-zinc-500 tabular-nums">
                        {formatRelativeDate(release.publishedAt)}
                      </span>
                    </div>

                    {release.notes.trim() ? (
                      <p className="whitespace-pre-line line-clamp-4 text-xs leading-relaxed text-zinc-400">
                        {release.notes.trim()}
                      </p>
                    ) : null}

                    {relAssets.length > 0 ? (
                      <div className="space-y-1.5 pt-1">
                        {relAssets.map((asset) => {
                          const assetKey = `asset-${asset._id}`;
                          return (
                            <div
                              key={asset._id}
                              className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-zinc-800/80 bg-zinc-950/70 px-2.5 py-2"
                            >
                              <div className="min-w-0 flex-1">
                                <p className="truncate font-mono text-xs text-zinc-200">
                                  {asset.name}
                                </p>
                                <div className="flex items-center gap-2 text-[11px] text-zinc-500 tabular-nums">
                                  <span>{formatBytes(asset.sizeBytes)}</span>
                                  {asset.sha256 ? (
                                    <span className="text-emerald-400/90">SHA-256</span>
                                  ) : null}
                                </div>
                              </div>

                              <div className="flex items-center gap-1">
                                {asset.sha256 ? (
                                  <Button
                                    type="button"
                                    variant="ghost"
                                    size="icon-xs"
                                    onClick={() => handleCopySha(asset.sha256!)}
                                    aria-label={`Copiar SHA-256 de ${asset.name}`}
                                    className="text-zinc-400 hover:text-zinc-100"
                                  >
                                    {copiedSha === asset.sha256 ? (
                                      <Check className="size-3 text-emerald-400" />
                                    ) : (
                                      <Copy className="size-3" />
                                    )}
                                  </Button>
                                ) : null}

                                <a
                                  href={asset.downloadUrl}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  aria-label={`Baixar ${asset.name}`}
                                  className="inline-flex size-7 items-center justify-center rounded-md border border-zinc-800 bg-zinc-900 text-zinc-300 transition-colors hover:border-zinc-700 hover:text-zinc-100"
                                >
                                  <Download className="size-3.5" />
                                </a>

                                <Button
                                  type="button"
                                  variant="outline"
                                  size="xs"
                                  disabled={sendingKey === assetKey}
                                  onClick={() =>
                                    handleSendPayload({
                                      key: assetKey,
                                      downloadUrl: asset.downloadUrl,
                                      assetName: asset.name,
                                      expectedSha256: asset.sha256,
                                    })
                                  }
                                  className="border-zinc-800 bg-zinc-900 text-zinc-200 hover:bg-zinc-800"
                                >
                                  {sendingKey === assetKey ? (
                                    <Loader2 className="size-3 animate-spin" />
                                  ) : (
                                    <Send className="size-3" />
                                  )}
                                  <span>Enviar</span>
                                </Button>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    ) : null}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

export function PayloadDetailSheet({
  slug,
  onClose,
  bridgeConfig,
  bridgeOnline,
  onOpenSetup,
  myVotes,
  votingRepoId,
  onVote,
  watchlist,
  onToggleWatchlist,
  onMarkWatchlistSeen,
}: PayloadDetailSheetProps) {
  const isMobile = useIsMobileViewport();

  useEffect(() => {
    if (!slug || isMobile) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        onClose();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [slug, isMobile, onClose]);

  if (isMobile) {
    return (
      <Drawer.Root
        open={Boolean(slug)}
        onOpenChange={(open) => {
          if (!open) onClose();
        }}
      >
        <Drawer.Portal>
          <Drawer.Overlay className="fixed inset-0 z-50 bg-black/50" />
          <Drawer.Content className="fixed inset-x-0 bottom-0 z-50 mt-14 flex max-h-[90dvh] flex-col rounded-t-2xl border-t border-zinc-800 bg-zinc-950 pb-[env(safe-area-inset-bottom,0px)] outline-none">
            <div className="mx-auto mt-2.5 mb-1 h-1.5 w-10 shrink-0 rounded-full bg-zinc-700" />
            <Drawer.Title className="sr-only">Detalhes do Payload</Drawer.Title>
            {slug ? (
              <PayloadDetailContent
                key={slug}
                slug={slug}
                onClose={onClose}
                bridgeConfig={bridgeConfig}
                bridgeOnline={bridgeOnline}
                onOpenSetup={onOpenSetup}
                myVotes={myVotes}
                votingRepoId={votingRepoId}
                onVote={onVote}
                watchlist={watchlist}
                onToggleWatchlist={onToggleWatchlist}
                onMarkWatchlistSeen={onMarkWatchlistSeen}
              />
            ) : null}
          </Drawer.Content>
        </Drawer.Portal>
      </Drawer.Root>
    );
  }

  return (
    <AnimatePresence>
      {slug ? (
        <div className="fixed inset-0 z-50">
          <motion.div
            key="detail-overlay"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.16 }}
            onClick={onClose}
            className="fixed inset-0 bg-black/50"
          />
          <motion.aside
            key="detail-panel"
            role="dialog"
            aria-modal="true"
            aria-label="Detalhes do Payload"
            initial={{ x: "100%" }}
            animate={{ x: 0 }}
            exit={{ x: "100%" }}
            transition={{ type: "spring", stiffness: 360, damping: 32 }}
            className="fixed top-0 right-0 z-50 flex h-full w-full max-w-xl flex-col border-l border-zinc-800 bg-zinc-950"
          >
            <PayloadDetailContent
              key={slug}
              slug={slug}
              onClose={onClose}
              bridgeConfig={bridgeConfig}
              bridgeOnline={bridgeOnline}
              onOpenSetup={onOpenSetup}
              myVotes={myVotes}
              votingRepoId={votingRepoId}
              onVote={onVote}
              watchlist={watchlist}
              onToggleWatchlist={onToggleWatchlist}
              onMarkWatchlistSeen={onMarkWatchlistSeen}
            />
          </motion.aside>
        </div>
      ) : null}
    </AnimatePresence>
  );
}

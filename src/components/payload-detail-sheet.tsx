"use client";

import { useEffect, useState } from "react";
import { useQuery } from "convex/react";
import { AnimatePresence, motion } from "motion/react";
import { Drawer } from "vaul";
import {
  AlertCircle,
  Check,
  ChevronDown,
  Copy,
  Download,
  ExternalLink,
  FolderDown,
  Loader2,
  Play,
  ShieldAlert,
  ShieldCheck,
  Star,
  ThumbsDown,
  ThumbsUp,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { api } from "../../convex/_generated/api";
import { RepoAvatar } from "@/components/repo-avatar";
import { VerifiedBadge } from "@/components/verified-badge";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Separator } from "@/components/ui/separator";
import {
  formatBytes,
  formatCompactNumber,
  formatRelativeDate,
  getCategoryLabel,
} from "@/lib/format";
import {
  executePayloadOnConsole,
  isExecutablePayloadAsset,
  savePayloadToManager,
  usePs5ConsoleBridge,
} from "@/lib/ps5-console-bridge";
import { cn } from "@/lib/utils";
import type { RepositoryId } from "@/lib/types";

interface PayloadDetailSheetProps {
  slug: string | null;
  onClose: () => void;
  myVotes: Record<string, "up" | "down">;
  votingRepoId: string | null;
  onVote: (repoId: RepositoryId, direction: "up" | "down") => void;
  resolveDescription?: (rawDescription: string) => string;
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

function PayloadDetailSkeleton() {
  return (
    <div className="space-y-5 p-6 animate-pulse">
      <div className="flex items-center gap-3">
        <div className="size-12 rounded-sm bg-slate-800" />
        <div className="space-y-2">
          <div className="h-5 w-48 rounded-full bg-slate-800" />
          <div className="h-3.5 w-60 rounded-full bg-slate-800/80" />
        </div>
      </div>
      <div className="h-28 rounded-2xl border border-slate-800 bg-[#0c1424]" />
      <div className="h-36 rounded-2xl border border-slate-800 bg-[#0c1424]" />
    </div>
  );
}

function PayloadDetailContent({
  slug,
  onClose,
  myVotes,
  votingRepoId,
  onVote,
  resolveDescription,
}: Omit<PayloadDetailSheetProps, "slug"> & { slug: string }) {
  const detail = useQuery(api.repositories.getBySlug, { canonicalSlug: slug });
  const consoleBridge = usePs5ConsoleBridge();
  const [copiedSha, setCopiedSha] = useState<string | null>(null);
  const [releasesExpanded, setReleasesExpanded] = useState(false);
  const [consoleActionState, setConsoleActionState] = useState<{
    key: string;
    kind: "execute" | "install";
  } | null>(null);

  if (detail === undefined) {
    return (
      <div className="flex h-full flex-col">
        <div className="flex items-center justify-between border-b border-slate-800/80 px-6 py-4">
          <span className="text-xs font-medium text-slate-400">Detalhes do Payload</span>
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            onClick={onClose}
            aria-label="Fechar painel"
            className="rounded-full text-slate-400 hover:bg-slate-800 hover:text-white"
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
        <div className="flex items-center justify-between border-b border-slate-800/80 px-6 py-4">
          <span className="text-xs font-medium text-slate-400">Detalhes do Payload</span>
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            onClick={onClose}
            aria-label="Fechar painel"
            className="rounded-full text-slate-400 hover:bg-slate-800 hover:text-white"
          >
            <X className="size-4" />
          </Button>
        </div>
        <div className="flex flex-1 flex-col items-center justify-center p-6 text-center">
          <AlertCircle className="mb-2 size-6 text-slate-500" />
          <p className="text-sm font-medium text-slate-200">Repositório não encontrado</p>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={onClose}
            className="mt-4 rounded-full border-slate-700 bg-slate-900 px-4 text-slate-200"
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

  const handleConsoleAction = async (
    kind: "execute" | "install",
    asset: { key: string; url: string; sha256?: string; name?: string },
  ) => {
    setConsoleActionState({ key: asset.key, kind });
    try {
      if (kind === "execute") {
        const res = await executePayloadOnConsole({
          url: asset.url,
          sha256: asset.sha256,
          name: asset.name,
        });
        toast.success(`Executando ${res.name} no PS5.`);
      } else {
        const res = await savePayloadToManager({
          url: asset.url,
          sha256: asset.sha256,
          name: asset.name,
        });
        toast.success(`Salvo no Payload Manager: ${res.name}.`);
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : "";
      toast.error(msg || "Falha ao comunicar com o console.");
    } finally {
      setConsoleActionState(null);
    }
  };

  const primaryExecutable = isExecutablePayloadAsset(
    repository.latestAssetName ?? repository.latestAssetUrl,
  );

  const totalVotes = repository.upVotes + repository.downVotes;
  const approvalPercent =
    totalVotes > 0 ? Math.round((repository.upVotes / totalVotes) * 100) : null;

  return (
    <div className="flex h-full flex-col overflow-hidden">
      <div className="flex items-start justify-between gap-3 border-b border-slate-800/80 px-6 py-4">
        <div className="flex min-w-0 items-start gap-3">
          <RepoAvatar
            avatarUrl={repository.avatarUrl}
            displayName={repository.displayName}
            size="lg"
          />
          <div className="min-w-0 space-y-1">
            <div className="flex items-center gap-1.5">
              <h2 translate="no" className="truncate text-base font-bold tracking-tight text-white">
                {repository.displayName}
              </h2>
              {repository.isRecommended ? <VerifiedBadge /> : null}
            </div>

            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-400">
              <span translate="no" className="font-mono">{repository.canonicalSlug}</span>
              <span>•</span>
              <a
                href={repository.repoUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 text-sky-400 transition-colors hover:text-sky-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400"
              >
                <span>GitHub</span>
                <ExternalLink className="size-3" />
              </a>
            </div>
          </div>
        </div>

        <Button
          type="button"
          variant="ghost"
          size="icon-sm"
          onClick={onClose}
          aria-label="Fechar detalhes"
          className="hidden size-9 shrink-0 rounded-full text-slate-400 hover:bg-slate-800 hover:text-white md:inline-flex"
        >
          <X className="size-4" />
        </Button>
      </div>

      <div className="flex-1 space-y-5 overflow-y-auto px-6 py-5">
        <p className="text-[13px] leading-relaxed text-slate-300">
          {resolveDescription ? resolveDescription(repository.description) : repository.description}
        </p>

        <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
          <div className="rounded-2xl border border-slate-800/80 bg-[#0c1424] p-3">
            <span className="block text-[11px] text-slate-400">Score</span>
            <span className="mt-0.5 block font-mono text-sm font-semibold text-white tabular-nums">
              {repository.recommendedScore}/100
            </span>
          </div>
          <div className="rounded-2xl border border-slate-800/80 bg-[#0c1424] p-3">
            <span className="block text-[11px] text-slate-400">Estrelas</span>
            <span className="mt-0.5 inline-flex items-center gap-1 font-mono text-sm font-semibold text-amber-300 tabular-nums">
              <Star className="size-3.5 fill-amber-400 text-amber-400" />
              {formatCompactNumber(repository.stars)}
            </span>
          </div>
          <div className="rounded-2xl border border-slate-800/80 bg-[#0c1424] p-3">
            <span className="block text-[11px] text-slate-400">Aprovação</span>
            <span className="mt-0.5 block font-mono text-sm font-semibold text-white tabular-nums">
              {approvalPercent !== null ? `${approvalPercent}%` : "—"}
            </span>
          </div>
          <div className="rounded-2xl border border-slate-800/80 bg-[#0c1424] p-3">
            <span className="block text-[11px] text-slate-400">Licença</span>
            <span className="mt-0.5 block truncate font-mono text-xs font-medium text-slate-200">
              {repository.licenseName ?? "Código aberto"}
            </span>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex flex-wrap items-center gap-1.5">
            <Badge
              variant="outline"
              className="rounded-full border-slate-700 bg-[#0c1424] px-3 py-1 text-xs text-slate-200"
            >
              {getCategoryLabel(repository.category)}
            </Badge>
            {repository.firmwares.map((fw) => (
              <span
                key={fw}
                className="rounded-full border border-slate-800 bg-[#0c1424] px-2.5 py-1 font-mono text-[11px] text-slate-300 tabular-nums"
              >
                FW {fw}
              </span>
            ))}
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={isVoting}
              onClick={() => onVote(repository._id, "up")}
              aria-label={`Curtir ${repository.displayName}`}
              aria-pressed={activeVote === "up"}
              className={cn(
                "inline-flex h-9 items-center gap-1.5 rounded-full border px-3.5 font-mono text-xs font-medium tabular-nums transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400",
                activeVote === "up"
                  ? "border-emerald-400 bg-emerald-500 text-slate-950 font-semibold shadow-[0_0_16px_-4px_rgba(16,185,129,0.85)]"
                  : "border-emerald-500/25 bg-emerald-500/10 text-emerald-300 hover:border-emerald-400/50 hover:bg-emerald-500/20",
              )}
            >
              <ThumbsUp className={cn("size-3.5", activeVote === "up" && "fill-current")} />
              <span>{repository.upVotes}</span>
            </button>

            <button
              type="button"
              disabled={isVoting}
              onClick={() => onVote(repository._id, "down")}
              aria-label={`Descurtir ${repository.displayName}`}
              aria-pressed={activeVote === "down"}
              className={cn(
                "inline-flex h-9 items-center gap-1.5 rounded-full border px-3.5 font-mono text-xs font-medium tabular-nums transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-400",
                activeVote === "down"
                  ? "border-rose-400 bg-rose-500 text-white font-semibold shadow-[0_0_16px_-4px_rgba(244,63,94,0.85)]"
                  : "border-rose-500/25 bg-rose-500/10 text-rose-300 hover:border-rose-400/50 hover:bg-rose-500/20",
              )}
            >
              <ThumbsDown className={cn("size-3.5", activeVote === "down" && "fill-current")} />
              <span>{repository.downVotes}</span>
            </button>
          </div>
        </div>

        <div className="space-y-3.5 rounded-2xl border border-slate-800/90 bg-[#0c1424] p-4">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                Artefato Principal
              </span>
              <p className="mt-0.5 truncate font-mono text-sm font-semibold text-white">
                {repository.latestAssetName ?? "Nenhum binário publicado"}
              </p>
            </div>
            <div className="text-right font-mono text-xs text-slate-400 tabular-nums">
              {repository.latestTag ? <div className="text-sky-300">{repository.latestTag}</div> : null}
              {repository.latestAssetSize ? (
                <div>{formatBytes(repository.latestAssetSize)}</div>
              ) : null}
            </div>
          </div>

          {repository.latestAssetSha256 ? (
            <div className="space-y-1.5 rounded-xl border border-emerald-500/25 bg-[#060a14] p-3">
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-emerald-300">
                  <ShieldCheck className="size-3.5" />
                  SHA-256 oficial
                </span>
                <Button
                  type="button"
                  variant="ghost"
                  size="xs"
                  onClick={() => handleCopySha(repository.latestAssetSha256!)}
                  className="rounded-full text-slate-300 hover:bg-slate-800 hover:text-white"
                >
                  {copiedSha === repository.latestAssetSha256 ? (
                    <Check className="size-3 text-emerald-400" />
                  ) : (
                    <Copy className="size-3" />
                  )}
                  <span>Copiar SHA-256</span>
                </Button>
              </div>
              <p className="break-all font-mono text-[11px] text-slate-400">
                {repository.latestAssetSha256}
              </p>
            </div>
          ) : (
            <div className="flex items-center gap-2 rounded-xl border border-amber-500/25 bg-amber-500/10 px-3 py-2.5 text-xs text-amber-200">
              <ShieldAlert className="size-4 shrink-0" />
              <span>Checksum não informado pelo autor</span>
            </div>
          )}

          {repository.latestAssetUrl ? (
            consoleBridge.active && primaryExecutable ? (
              <div className="flex flex-col gap-2.5 sm:flex-row">
                <Button
                  type="button"
                  disabled={consoleActionState !== null}
                  onClick={() =>
                    handleConsoleAction("execute", {
                      key: "primary",
                      url: repository.latestAssetUrl!,
                      sha256: repository.latestAssetSha256,
                      name: repository.latestAssetName,
                    })
                  }
                  className="min-h-[44px] flex-1 rounded-full bg-[#0070D1] px-5 text-sm font-semibold text-white shadow-[0_10px_24px_-8px_rgba(0,112,209,0.85)] transition-all hover:bg-[#1a84e0] focus-visible:ring-2 focus-visible:ring-sky-300"
                >
                  {consoleActionState?.key === "primary" && consoleActionState.kind === "execute" ? (
                    <Loader2 className="size-4 animate-spin" />
                  ) : (
                    <Play className="size-4 fill-current" />
                  )}
                  <span>
                    {consoleActionState?.key === "primary" && consoleActionState.kind === "execute"
                      ? "Enviando..."
                      : "Executar no PS5"}
                  </span>
                </Button>

                <Button
                  type="button"
                  variant="outline"
                  disabled={consoleActionState !== null}
                  onClick={() =>
                    handleConsoleAction("install", {
                      key: "primary",
                      url: repository.latestAssetUrl!,
                      sha256: repository.latestAssetSha256,
                      name: repository.latestAssetName,
                    })
                  }
                  className="min-h-[44px] flex-1 rounded-full border-slate-700 bg-slate-900 px-5 text-sm font-semibold text-slate-100 transition-all hover:border-sky-500/50 hover:bg-slate-800 focus-visible:ring-2 focus-visible:ring-sky-400"
                >
                  {consoleActionState?.key === "primary" && consoleActionState.kind === "install" ? (
                    <Loader2 className="size-4 animate-spin" />
                  ) : (
                    <FolderDown className="size-4" />
                  )}
                  <span>
                    {consoleActionState?.key === "primary" && consoleActionState.kind === "install"
                      ? "Salvando..."
                      : "Salvar no Payload Manager"}
                  </span>
                </Button>
              </div>
            ) : (
              <a
                href={repository.latestAssetUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-full bg-[#0070D1] px-5 text-sm font-semibold text-white shadow-[0_10px_24px_-8px_rgba(0,112,209,0.85)] transition-all hover:bg-[#1a84e0] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-300"
              >
                <Download className="size-4" />
                <span>Baixar Payload</span>
              </a>
            )
          ) : null}
        </div>

        <Separator className="bg-slate-800/80" />

        <div className="space-y-2.5">
          <button
            type="button"
            aria-expanded={releasesExpanded}
            onClick={() => setReleasesExpanded((prev) => !prev)}
            className="flex min-h-[44px] w-full items-center justify-between gap-3 rounded-2xl border border-slate-800/80 bg-[#0c1424]/80 px-4 py-2.5 text-left transition-colors hover:border-sky-500/40 hover:bg-[#101a30] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400"
          >
            <div className="flex items-center gap-2">
              <span className="text-xs font-semibold uppercase tracking-wider text-slate-200">
                Histórico de Releases
              </span>
              <span className="rounded-full bg-slate-800 px-2 py-0.5 font-mono text-[11px] text-slate-300 tabular-nums">
                {releases.length}
              </span>
            </div>
            <ChevronDown
              className={cn(
                "size-4 text-slate-400 transition-transform duration-150",
                releasesExpanded && "rotate-180 text-sky-300",
              )}
            />
          </button>

          {releasesExpanded ? (
            releases.length === 0 ? (
              <p className="rounded-2xl border border-slate-800/80 bg-[#0c1424]/60 p-4 text-xs text-slate-400">
                Nenhuma release sincronizada ainda para este repositório.
              </p>
            ) : (
              <div className="space-y-3 pt-1">
                {releases.map((release) => {
                  const relAssets = assetsByRelease.get(release._id) ?? [];
                  return (
                    <div
                      key={release._id}
                      className="space-y-2.5 rounded-2xl border border-slate-800/80 bg-[#0c1424]/70 p-4"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex min-w-0 items-center gap-2">
                          <span className="font-mono text-xs font-semibold text-white tabular-nums">
                            {release.tagName}
                          </span>
                          {release.isPrerelease ? (
                            <Badge
                              variant="outline"
                              className="rounded-full border-amber-500/30 bg-amber-500/10 text-[10px] text-amber-300"
                            >
                              Pré-lançamento
                            </Badge>
                          ) : null}
                        </div>
                        <span className="font-mono text-[11px] text-slate-400 tabular-nums">
                          {formatRelativeDate(release.publishedAt)}
                        </span>
                      </div>

                      {release.notes.trim() ? (
                        <p className="line-clamp-4 whitespace-pre-line text-xs leading-relaxed text-slate-400">
                          {release.notes.trim()}
                        </p>
                      ) : null}

                      {relAssets.length > 0 ? (
                        <div className="space-y-1.5 pt-1">
                          {relAssets.map((asset) => (
                            <div
                              key={asset._id}
                              className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-800/80 bg-[#060a14]/80 px-3 py-2"
                            >
                              <div className="min-w-0 flex-1">
                                <p className="truncate font-mono text-xs text-slate-200">
                                  {asset.name}
                                </p>
                                <div className="flex items-center gap-2 text-[11px] text-slate-500 tabular-nums">
                                  <span>{formatBytes(asset.sizeBytes)}</span>
                                  {asset.sha256 ? (
                                    <span className="text-emerald-400/90">SHA-256</span>
                                  ) : null}
                                </div>
                              </div>

                              <div className="flex items-center gap-1.5">
                                {asset.sha256 ? (
                                  <Button
                                    type="button"
                                    variant="ghost"
                                    size="icon-xs"
                                    onClick={() => handleCopySha(asset.sha256!)}
                                    aria-label={`Copiar SHA-256 de ${asset.name}`}
                                    className="rounded-full text-slate-400 hover:bg-slate-800 hover:text-white"
                                  >
                                    {copiedSha === asset.sha256 ? (
                                      <Check className="size-3 text-emerald-400" />
                                    ) : (
                                      <Copy className="size-3" />
                                    )}
                                  </Button>
                                ) : null}

                                {consoleBridge.active &&
                                isExecutablePayloadAsset(asset.name, asset.kind) ? (
                                  <>
                                    <Button
                                      type="button"
                                      size="xs"
                                      disabled={consoleActionState !== null}
                                      onClick={() =>
                                        handleConsoleAction("execute", {
                                          key: asset._id,
                                          url: asset.downloadUrl,
                                          sha256: asset.sha256,
                                          name: asset.name,
                                        })
                                      }
                                      aria-label={`Executar ${asset.name} no PS5`}
                                      className="h-8 rounded-full bg-[#0070D1] px-2.5 text-[11px] font-semibold text-white hover:bg-[#1a84e0]"
                                    >
                                      {consoleActionState?.key === asset._id &&
                                      consoleActionState.kind === "execute" ? (
                                        <Loader2 className="size-3 animate-spin" />
                                      ) : (
                                        <Play className="size-3 fill-current" />
                                      )}
                                      <span>Executar</span>
                                    </Button>

                                    <Button
                                      type="button"
                                      variant="outline"
                                      size="xs"
                                      disabled={consoleActionState !== null}
                                      onClick={() =>
                                        handleConsoleAction("install", {
                                          key: asset._id,
                                          url: asset.downloadUrl,
                                          sha256: asset.sha256,
                                          name: asset.name,
                                        })
                                      }
                                      aria-label={`Salvar ${asset.name} no Payload Manager`}
                                      className="h-8 rounded-full border-slate-700 bg-slate-900 px-2.5 text-[11px] font-medium text-slate-200 hover:border-sky-400/50 hover:bg-slate-800"
                                    >
                                      {consoleActionState?.key === asset._id &&
                                      consoleActionState.kind === "install" ? (
                                        <Loader2 className="size-3 animate-spin" />
                                      ) : (
                                        <FolderDown className="size-3" />
                                      )}
                                      <span>Salvar</span>
                                    </Button>
                                  </>
                                ) : (
                                  <a
                                    href={asset.downloadUrl}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    aria-label={`Baixar ${asset.name}`}
                                    className="inline-flex size-8 items-center justify-center rounded-full border border-slate-800 bg-slate-900 text-slate-200 transition-colors hover:border-sky-400/50 hover:bg-[#0070D1] hover:text-white"
                                  >
                                    <Download className="size-3.5" />
                                  </a>
                                )}
                              </div>
                            </div>
                          ))}
                        </div>
                      ) : null}
                    </div>
                  );
                })}
              </div>
            )
          ) : null}
        </div>
      </div>
    </div>
  );
}

export function PayloadDetailSheet({
  slug,
  onClose,
  myVotes,
  votingRepoId,
  onVote,
  resolveDescription,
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
          <Drawer.Content className="fixed inset-x-0 bottom-0 z-50 mt-14 flex max-h-[90dvh] flex-col rounded-t-3xl border-t border-slate-800 bg-[#090f1d] pb-[env(safe-area-inset-bottom,0px)] outline-none">
            <div className="mx-auto mt-3 mb-1 h-1.5 w-12 shrink-0 rounded-full bg-slate-700" />
            <Drawer.Title className="sr-only">Detalhes do Payload</Drawer.Title>
            {slug ? (
              <PayloadDetailContent
                key={slug}
                slug={slug}
                onClose={onClose}
                myVotes={myVotes}
                votingRepoId={votingRepoId}
                onVote={onVote}
                resolveDescription={resolveDescription}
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
            className="fixed top-0 right-0 z-50 flex h-full w-full max-w-xl flex-col rounded-l-3xl border-l border-slate-800 bg-[#090f1d]"
          >
            <PayloadDetailContent
              key={slug}
              slug={slug}
              onClose={onClose}
              myVotes={myVotes}
              votingRepoId={votingRepoId}
              onVote={onVote}
              resolveDescription={resolveDescription}
            />
          </motion.aside>
        </div>
      ) : null}
    </AnimatePresence>
  );
}

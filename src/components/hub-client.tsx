"use client";

import { useCallback, useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { useAction, useMutation, useQuery } from "convex/react";
import { RefreshCw } from "lucide-react";
import { toast } from "sonner";
import { api } from "../../convex/_generated/api";
import { ConsoleSetupDialog } from "@/components/console-setup-dialog";
import { FilterBar } from "@/components/filter-bar";
import { HubHeader } from "@/components/hub-header";
import { PayloadDetailSheet } from "@/components/payload-detail-sheet";
import { PayloadGrid } from "@/components/payload-grid";
import { SuggestRepoDialog } from "@/components/suggest-repo-dialog";
import { Button } from "@/components/ui/button";
import {
  checkBridgeHealth,
  getBridgeConfigServerSnapshot,
  getBridgeConfigSnapshot,
  subscribeBridgeConfig,
} from "@/lib/bridge-client";
import { getOrCreateDeviceToken } from "@/lib/device-token";
import { formatRelativeDate, type RepoCategory, type SortOption } from "@/lib/format";
import { cn } from "@/lib/utils";
import {
  getWatchlistServerSnapshot,
  getWatchlistSnapshot,
  hasWatchlistUpdate,
  markWatchlistSeen,
  subscribeWatchlist,
  toggleWatchlistItem,
} from "@/lib/watchlist";
import type { RepositoryId } from "@/lib/types";

const noopSubscribe = () => () => {};
const getEmptyToken = () => "";

export function HubClient() {
  const [search, setSearch] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [category, setCategory] = useState<"all" | RepoCategory>("all");
  const [firmware, setFirmware] = useState("Todos");
  const [recommendedOnly, setRecommendedOnly] = useState(false);
  const [watchlistOnly, setWatchlistOnly] = useState(false);
  const [sortBy, setSortBy] = useState<SortOption>("recommended");

  const [selectedSlug, setSelectedSlug] = useState<string | null>(null);
  const [setupOpen, setSetupOpen] = useState(false);
  const [suggestOpen, setSuggestOpen] = useState(false);
  const [copiedFeed, setCopiedFeed] = useState(false);

  const deviceToken = useSyncExternalStore(
    noopSubscribe,
    getOrCreateDeviceToken,
    getEmptyToken,
  );
  const watchlist = useSyncExternalStore(
    subscribeWatchlist,
    getWatchlistSnapshot,
    getWatchlistServerSnapshot,
  );
  const bridgeConfig = useSyncExternalStore(
    subscribeBridgeConfig,
    getBridgeConfigSnapshot,
    getBridgeConfigServerSnapshot,
  );
  const [bridgeOnline, setBridgeOnline] = useState(false);
  const [bridgeVersion, setBridgeVersion] = useState<string | undefined>(undefined);
  const [ps5VerifiedReachable, setPs5VerifiedReachable] = useState(false);
  const [votingRepoId, setVotingRepoId] = useState<string | null>(null);
  const [syncingCatalog, setSyncingCatalog] = useState(false);

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(search.trim());
    }, 200);
    return () => clearTimeout(timer);
  }, [search]);

  const refreshBridgeHealth = useCallback(async (port: number) => {
    const health = await checkBridgeHealth(port);
    setBridgeOnline(health.online);
    setBridgeVersion(health.version);
    if (!health.online) {
      setPs5VerifiedReachable(false);
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    checkBridgeHealth(bridgeConfig.bridgePort).then((health) => {
      if (cancelled) return;
      setBridgeOnline(health.online);
      setBridgeVersion(health.version);
      if (!health.online) {
        setPs5VerifiedReachable(false);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [bridgeConfig.bridgePort]);

  const repos = useQuery(api.repositories.listPublic, {
    category: category === "all" ? undefined : category,
    search: debouncedSearch || undefined,
    firmware: firmware === "Todos" ? undefined : firmware,
    recommendedOnly: recommendedOnly || undefined,
    sortBy,
    limit: 100,
  });

  const stats = useQuery(api.repositories.getCatalogStats, {});
  const myVotesQuery = useQuery(
    api.votes.getMyVotes,
    deviceToken ? { clientToken: deviceToken } : "skip",
  );
  const myVotes = myVotesQuery ?? {};

  const watchlistSlugs = useMemo(() => Object.keys(watchlist), [watchlist]);
  const watchedRepos = useQuery(
    api.repositories.listBySlugs,
    watchlistSlugs.length > 0 ? { slugs: watchlistSlugs } : "skip",
  );

  const voteMutation = useMutation(api.votes.votePayload);
  const triggerSyncAction = useAction(api.sync.triggerSyncNow);

  const unreadWatchlistCount = useMemo(() => {
    if (!watchedRepos) return 0;
    return watchedRepos.filter((repo) =>
      hasWatchlistUpdate(watchlist, repo.canonicalSlug, repo.latestTag),
    ).length;
  }, [watchedRepos, watchlist]);

  const filteredRepos = useMemo(() => {
    if (!repos) return undefined;
    if (!watchlistOnly) return repos;
    return repos.filter((repo) => Boolean(watchlist[repo.canonicalSlug.toLowerCase()]));
  }, [repos, watchlistOnly, watchlist]);

  const hasActiveFilters =
    Boolean(debouncedSearch) ||
    category !== "all" ||
    firmware !== "Todos" ||
    recommendedOnly ||
    watchlistOnly;

  const handleClearFilters = () => {
    setSearch("");
    setDebouncedSearch("");
    setCategory("all");
    setFirmware("Todos");
    setRecommendedOnly(false);
    setWatchlistOnly(false);
  };

  const handleVote = async (repoId: RepositoryId, direction: "up" | "down") => {
    const token = deviceToken || getOrCreateDeviceToken();
    if (!token) {
      toast.error("Não foi possível identificar este dispositivo para votar.");
      return;
    }

    setVotingRepoId(repoId);
    try {
      await voteMutation({
        repoId,
        clientToken: token,
        direction,
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : "";
      if (/muitos votos|rate limit/i.test(msg)) {
        toast.error("Muitos votos em sequência. Aguarde alguns segundos.");
      } else {
        toast.error("Não foi possível registrar seu voto.");
      }
    } finally {
      setVotingRepoId(null);
    }
  };

  const handleToggleWatchlist = (canonicalSlug: string, latestTag?: string) => {
    const { added } = toggleWatchlistItem(canonicalSlug, latestTag);
    toast.success(added ? "Adicionado aos acompanhados." : "Removido dos acompanhados.");
  };

  const handleMarkWatchlistSeen = (canonicalSlug: string, latestTag: string) => {
    markWatchlistSeen(canonicalSlug, latestTag);
    toast.success("Atualização marcada como vista.");
  };

  const handleTriggerSync = async () => {
    setSyncingCatalog(true);
    try {
      const result = await triggerSyncAction({});
      if (!result.ok) {
        toast.info("Sincronização recente já executada. Tente novamente em instantes.");
        return;
      }

      const count = result.processedCount ?? 0;
      if (result.rateLimited) {
        toast.warning(`Sincronização parcial concluída (${count} repositórios).`);
      } else {
        toast.success(`Catálogo sincronizado (${count} repositórios verificados).`);
      }
    } catch {
      toast.error("Não foi possível sincronizar o catálogo agora.");
    } finally {
      setSyncingCatalog(false);
    }
  };

  const handleCopyFeedSuccess = () => {
    setCopiedFeed(true);
    setTimeout(() => setCopiedFeed(false), 1800);
  };

  return (
    <div className="flex min-h-screen flex-col bg-zinc-950 text-zinc-100">
      <HubHeader
        search={search}
        onSearchChange={setSearch}
        bridgeConfig={bridgeConfig}
        bridgeOnline={bridgeOnline}
        ps5VerifiedReachable={ps5VerifiedReachable}
        onOpenSetup={() => setSetupOpen(true)}
        onOpenSuggest={() => setSuggestOpen(true)}
        copiedFeed={copiedFeed}
        onCopyFeedSuccess={handleCopyFeedSuccess}
      />

      <main className="mx-auto flex w-full max-w-7xl flex-1 flex-col gap-5 px-4 py-6 sm:px-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-semibold tracking-tight text-zinc-100 sm:text-xl">
              Repositórios & Payloads
            </h2>
            <p className="mt-0.5 text-xs text-zinc-400">
              <span className="font-mono text-zinc-200 tabular-nums">
                {stats ? stats.totalRepos : "—"}
              </span>{" "}
              indexados
              <span className="mx-1.5 text-zinc-700">·</span>
              <span className="font-mono text-emerald-400 tabular-nums">
                {stats ? stats.recommendedCount : "—"}
              </span>{" "}
              recomendados
              <span className="mx-1.5 text-zinc-700">·</span>
              <span>
                {stats?.lastSyncedAt
                  ? `Atualizado ${formatRelativeDate(stats.lastSyncedAt)}`
                  : "Sincronização inicial pendente"}
              </span>
            </p>
          </div>

          <Button
            type="button"
            variant="ghost"
            size="sm"
            disabled={syncingCatalog}
            onClick={handleTriggerSync}
            className="h-8 border border-zinc-800/80 bg-zinc-900/50 px-3 text-xs font-medium text-zinc-300 hover:border-zinc-700 hover:bg-zinc-900 hover:text-zinc-100"
          >
            <RefreshCw className={cn("size-3.5", syncingCatalog && "animate-spin")} />
            <span>Sincronizar Catálogo</span>
          </Button>
        </div>

        <FilterBar
          category={category}
          onCategoryChange={setCategory}
          firmware={firmware}
          onFirmwareChange={setFirmware}
          recommendedOnly={recommendedOnly}
          onRecommendedOnlyChange={setRecommendedOnly}
          watchlistOnly={watchlistOnly}
          onWatchlistOnlyChange={setWatchlistOnly}
          unreadWatchlistCount={unreadWatchlistCount}
          watchlistCount={watchlistSlugs.length}
          sortBy={sortBy}
          onSortByChange={setSortBy}
        />

        <PayloadGrid
          repos={filteredRepos}
          isLoading={repos === undefined}
          hasActiveFilters={hasActiveFilters}
          myVotes={myVotes}
          votingRepoId={votingRepoId}
          watchlist={watchlist}
          onSelectRepo={(canonicalSlug) => setSelectedSlug(canonicalSlug)}
          onVote={handleVote}
          onToggleWatchlist={handleToggleWatchlist}
          onClearFilters={handleClearFilters}
          onOpenSuggest={() => setSuggestOpen(true)}
        />
      </main>

      <PayloadDetailSheet
        slug={selectedSlug}
        onClose={() => setSelectedSlug(null)}
        bridgeConfig={bridgeConfig}
        bridgeOnline={bridgeOnline}
        onOpenSetup={() => setSetupOpen(true)}
        myVotes={myVotes}
        votingRepoId={votingRepoId}
        onVote={handleVote}
        watchlist={watchlist}
        onToggleWatchlist={handleToggleWatchlist}
        onMarkWatchlistSeen={handleMarkWatchlistSeen}
      />

      <ConsoleSetupDialog
        open={setupOpen}
        onOpenChange={(open) => {
          setSetupOpen(open);
          if (!open) {
            void refreshBridgeHealth(bridgeConfig.bridgePort);
          }
        }}
        config={bridgeConfig}
        bridgeOnline={bridgeOnline}
        bridgeVersion={bridgeVersion}
        onConfigSaved={(saved) => {
          void refreshBridgeHealth(saved.bridgePort);
        }}
        onBridgeStatusChange={(online, version) => {
          setBridgeOnline(online);
          setBridgeVersion(version);
          if (!online) setPs5VerifiedReachable(false);
        }}
        onReachabilityTested={(reachable) => setPs5VerifiedReachable(reachable)}
      />

      <SuggestRepoDialog
        open={suggestOpen}
        onOpenChange={setSuggestOpen}
        onRepoSuggested={(canonicalSlug) => setSelectedSlug(canonicalSlug)}
      />
    </div>
  );
}

"use client";

import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { useAction, useMutation, useQuery } from "convex/react";
import { toast } from "sonner";
import { api } from "../../convex/_generated/api";
import { FilterBar } from "@/components/filter-bar";
import { HubHeader } from "@/components/hub-header";
import { PayloadDetailSheet } from "@/components/payload-detail-sheet";
import { PayloadGrid } from "@/components/payload-grid";
import { getOrCreateDeviceToken } from "@/lib/device-token";
import { formatRelativeDate, type RepoCategory, type SortOption } from "@/lib/format";
import {
  findConsoleInstalledItem,
  getInstalledPayloadsServerSnapshot,
  getInstalledPayloadsSnapshot,
  resolvePayloadInstallStatus,
  subscribeInstalledPayloads,
  type PayloadInstallStatus,
} from "@/lib/installed-payloads";
import { computeSlotSlug, usePs5ConsoleBridge } from "@/lib/ps5-console-bridge";
import {
  getCachedDescription,
  getDescriptionLanguage,
  makeTranslationCacheKey,
  setCachedDescriptions,
  setDescriptionLanguage,
  subscribeDescriptionLanguage,
  type DescriptionLanguage,
} from "@/lib/translation-cache";
import type { RepositoryId } from "@/lib/types";

const noopSubscribe = () => () => {};
const getEmptyToken = () => "";
const getDefaultDescriptionLang = (): DescriptionLanguage => "en";

export function HubClient() {
  const [search, setSearch] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [category, setCategory] = useState<"all" | RepoCategory>("all");
  const [firmware, setFirmware] = useState("Todos");
  const [sortBy, setSortBy] = useState<SortOption>("recommended");
  const [onlyUpdates, setOnlyUpdates] = useState(false);

  const [selectedSlug, setSelectedSlug] = useState<string | null>(null);
  const [votingRepoId, setVotingRepoId] = useState<string | null>(null);
  const [translatedByCacheKey, setTranslatedByCacheKey] = useState<Record<string, string>>({});
  const [isTranslating, setIsTranslating] = useState(false);

  const consoleBridge = usePs5ConsoleBridge();
  const inFlightKeysRef = useRef<Set<string>>(new Set());
  const failedCooldownRef = useRef<Map<string, number>>(new Map());

  const deviceToken = useSyncExternalStore(
    noopSubscribe,
    getOrCreateDeviceToken,
    getEmptyToken,
  );
  const descriptionLang = useSyncExternalStore(
    subscribeDescriptionLanguage,
    getDescriptionLanguage,
    getDefaultDescriptionLang,
  );
  const installedPayloads = useSyncExternalStore(
    subscribeInstalledPayloads,
    getInstalledPayloadsSnapshot,
    getInstalledPayloadsServerSnapshot,
  );

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(search.trim());
    }, 200);
    return () => clearTimeout(timer);
  }, [search]);

  const repos = useQuery(api.repositories.listPublic, {
    category: category === "all" ? undefined : category,
    search: debouncedSearch || undefined,
    firmware: firmware === "Todos" ? undefined : firmware,
    sortBy,
    limit: 100,
  });

  const stats = useQuery(api.repositories.getCatalogStats, {});
  const myVotesQuery = useQuery(
    api.votes.getMyVotes,
    deviceToken ? { clientToken: deviceToken } : "skip",
  );
  const myVotes = myVotesQuery ?? {};

  const voteMutation = useMutation(api.votes.votePayload);
  const translateDescriptionsAction = useAction(api.translate.translateDescriptions);

  useEffect(() => {
    if (descriptionLang === "en" || !repos || repos.length === 0) {
      return;
    }

    const now = Date.now();
    const pendingItems: Array<{ key: string; text: string }> = [];
    const seenKeys = new Set<string>();

    for (const repo of repos) {
      const trimmed = repo.description.trim();
      if (!trimmed) continue;

      const cacheKey = makeTranslationCacheKey(descriptionLang, trimmed);
      if (translatedByCacheKey[cacheKey] || getCachedDescription(descriptionLang, trimmed)) {
        continue;
      }

      const lastFailedAt = failedCooldownRef.current.get(cacheKey);
      if (lastFailedAt && now - lastFailedAt < 30_000) {
        continue;
      }

      if (inFlightKeysRef.current.has(cacheKey) || seenKeys.has(cacheKey)) {
        continue;
      }

      seenKeys.add(cacheKey);
      pendingItems.push({ key: cacheKey, text: trimmed });
    }

    if (pendingItems.length === 0) {
      return;
    }

    let cancelled = false;
    const requestedKeys = pendingItems.map((item) => item.key);
    for (const key of requestedKeys) {
      inFlightKeysRef.current.add(key);
    }

    void (async () => {
      await Promise.resolve();
      if (cancelled) return;
      setIsTranslating(true);
      try {
        const res = await translateDescriptionsAction({
          targetLang: descriptionLang,
          items: pendingItems.slice(0, 50),
        });
        if (cancelled) return;

        const freshEntries: Array<{ cacheKey: string; translatedText: string }> = [];
        const freshMap: Record<string, string> = {};
        const failureTimestamp = Date.now();

        for (const item of res.translations) {
          if (item.translated && item.translatedText.trim()) {
            freshMap[item.key] = item.translatedText;
            freshEntries.push({ cacheKey: item.key, translatedText: item.translatedText });
            failedCooldownRef.current.delete(item.key);
          } else {
            failedCooldownRef.current.set(item.key, failureTimestamp);
          }
        }

        if (freshEntries.length > 0) {
          setCachedDescriptions(freshEntries);
          setTranslatedByCacheKey((prev) => ({ ...prev, ...freshMap }));
        }
      } catch {
        const failureTimestamp = Date.now();
        for (const key of requestedKeys) {
          failedCooldownRef.current.set(key, failureTimestamp);
        }
      } finally {
        for (const key of requestedKeys) {
          inFlightKeysRef.current.delete(key);
        }
        if (!cancelled && inFlightKeysRef.current.size === 0) {
          setIsTranslating(false);
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [descriptionLang, repos, translateDescriptionsAction, translatedByCacheKey]);

  const resolveDescription = useCallback(
    (rawDescription: string): string => {
      if (descriptionLang === "en") return rawDescription;
      const trimmed = rawDescription.trim();
      if (!trimmed) return rawDescription;
      const key = makeTranslationCacheKey(descriptionLang, trimmed);
      return (
        translatedByCacheKey[key] ??
        getCachedDescription(descriptionLang, trimmed) ??
        rawDescription
      );
    },
    [descriptionLang, translatedByCacheKey],
  );

  const installStatusBySlug = useMemo(() => {
    const map: Record<string, PayloadInstallStatus> = {};
    if (!repos) return map;

    const consoleSlotsSet = new Set(consoleBridge.installedSlots);
    for (const repo of repos) {
      const slotSlug = computeSlotSlug(repo.name || repo.displayName);
      const consoleItem = consoleBridge.active
        ? findConsoleInstalledItem(consoleBridge.installedItems, repo)
        : undefined;
      map[repo.canonicalSlug] = resolvePayloadInstallStatus({
        canonicalSlug: repo.canonicalSlug,
        latestTag: repo.latestTag,
        latestAssetSha256: repo.latestAssetSha256,
        record: installedPayloads[repo.canonicalSlug],
        consoleItem,
        isConsoleSlotPresent: consoleBridge.active && consoleSlotsSet.has(slotSlug),
        consoleSlotsLoaded: consoleBridge.active && consoleBridge.slotsLoaded,
      });
    }
    return map;
  }, [
    repos,
    installedPayloads,
    consoleBridge.active,
    consoleBridge.installedSlots,
    consoleBridge.installedItems,
    consoleBridge.slotsLoaded,
  ]);

  const updatesCount = useMemo(() => {
    if (!repos) return 0;
    let count = 0;
    for (const repo of repos) {
      if (installStatusBySlug[repo.canonicalSlug]?.kind === "update_available") {
        count += 1;
      }
    }
    return count;
  }, [repos, installStatusBySlug]);

  const displayedRepos = useMemo(() => {
    if (!repos || !onlyUpdates) return repos;
    return repos.filter(
      (repo) => installStatusBySlug[repo.canonicalSlug]?.kind === "update_available",
    );
  }, [repos, onlyUpdates, installStatusBySlug]);

  const hasActiveFilters =
    Boolean(debouncedSearch) || category !== "all" || firmware !== "Todos" || onlyUpdates;

  const handleClearFilters = () => {
    setSearch("");
    setDebouncedSearch("");
    setCategory("all");
    setFirmware("Todos");
    setOnlyUpdates(false);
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

  return (
    <div className="flex min-h-screen flex-col text-slate-100">
      <HubHeader
        search={search}
        onSearchChange={setSearch}
        descriptionLang={descriptionLang}
        onDescriptionLangChange={setDescriptionLanguage}
        isTranslating={isTranslating}
      />

      <main className="mx-auto flex w-full max-w-7xl flex-1 flex-col gap-6 px-4 py-6 sm:px-6">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 className="text-xl font-bold tracking-tight text-white sm:text-2xl">
              Biblioteca de Payloads
            </h2>
            <p className="mt-1 text-xs text-slate-400">
              <span className="font-mono text-slate-200 tabular-nums">
                {stats ? stats.totalRepos : "—"}
              </span>{" "}
              repositórios
              <span className="mx-1.5 text-slate-700">·</span>
              <span className="font-mono text-emerald-400 tabular-nums">
                {stats ? stats.recommendedCount : "—"}
              </span>{" "}
              recomendados
              {stats?.lastSyncedAt ? (
                <>
                  <span className="mx-1.5 text-slate-700">·</span>
                  <span>Atualizado {formatRelativeDate(stats.lastSyncedAt)}</span>
                </>
              ) : null}
            </p>
          </div>
          <p className="hidden text-xs text-slate-400 md:block">
            Use as setas do teclado ou controle para navegar entre os cards
          </p>
        </div>

        <FilterBar
          category={category}
          onCategoryChange={setCategory}
          firmware={firmware}
          onFirmwareChange={setFirmware}
          sortBy={sortBy}
          onSortByChange={setSortBy}
          updatesCount={updatesCount}
          onlyUpdates={onlyUpdates}
          onOnlyUpdatesChange={setOnlyUpdates}
        />

        <PayloadGrid
          repos={displayedRepos}
          isLoading={repos === undefined}
          hasActiveFilters={hasActiveFilters}
          myVotes={myVotes}
          votingRepoId={votingRepoId}
          installStatusBySlug={installStatusBySlug}
          onSelectRepo={(canonicalSlug) => setSelectedSlug(canonicalSlug)}
          onVote={handleVote}
          onClearFilters={handleClearFilters}
          resolveDescription={resolveDescription}
        />
      </main>

      <PayloadDetailSheet
        slug={selectedSlug}
        onClose={() => setSelectedSlug(null)}
        myVotes={myVotes}
        votingRepoId={votingRepoId}
        onVote={handleVote}
        resolveDescription={resolveDescription}
        consoleBridge={consoleBridge}
        installedPayloads={installedPayloads}
      />
    </div>
  );
}

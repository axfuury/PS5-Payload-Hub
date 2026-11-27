import type { FunctionReturnType } from "convex/server";
import type { api } from "../../convex/_generated/api";
import type { Id } from "../../convex/_generated/dataModel";

export type PublicRepoCard = FunctionReturnType<typeof api.repositories.listPublic>[number];
export type RepoDetailData = NonNullable<FunctionReturnType<typeof api.repositories.getBySlug>>;
export type CatalogStats = FunctionReturnType<typeof api.repositories.getCatalogStats>;
export type WatchedRepoSummary = FunctionReturnType<typeof api.repositories.listBySlugs>[number];
export type RepositoryId = Id<"repositories">;

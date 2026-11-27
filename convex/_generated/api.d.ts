/* eslint-disable */
/**
 * Generated `api` utility.
 *
 * THIS CODE IS AUTOMATICALLY GENERATED.
 *
 * To regenerate, run `npx convex dev`.
 * @module
 */

import type * as crons from "../crons.js";
import type * as lib_github from "../lib/github.js";
import type * as lib_normalize from "../lib/normalize.js";
import type * as lib_rateLimit from "../lib/rateLimit.js";
import type * as lib_scoring from "../lib/scoring.js";
import type * as lib_search from "../lib/search.js";
import type * as lib_translate from "../lib/translate.js";
import type * as repositories from "../repositories.js";
import type * as sync from "../sync.js";
import type * as translate from "../translate.js";
import type * as votes from "../votes.js";

import type {
  ApiFromModules,
  FilterApi,
  FunctionReference,
} from "convex/server";

declare const fullApi: ApiFromModules<{
  crons: typeof crons;
  "lib/github": typeof lib_github;
  "lib/normalize": typeof lib_normalize;
  "lib/rateLimit": typeof lib_rateLimit;
  "lib/scoring": typeof lib_scoring;
  "lib/search": typeof lib_search;
  "lib/translate": typeof lib_translate;
  repositories: typeof repositories;
  sync: typeof sync;
  translate: typeof translate;
  votes: typeof votes;
}>;

/**
 * A utility for referencing Convex functions in your app's public API.
 *
 * Usage:
 * ```js
 * const myFunctionReference = api.myModule.myFunction;
 * ```
 */
export declare const api: FilterApi<
  typeof fullApi,
  FunctionReference<any, "public">
>;

/**
 * A utility for referencing Convex functions in your app's internal API.
 *
 * Usage:
 * ```js
 * const myFunctionReference = internal.myModule.myFunction;
 * ```
 */
export declare const internal: FilterApi<
  typeof fullApi,
  FunctionReference<any, "internal">
>;

export declare const components: {
  rateLimiter: import("@convex-dev/rate-limiter/_generated/component.js").ComponentApi<"rateLimiter">;
};

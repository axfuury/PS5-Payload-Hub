import { describe, expect, it } from "vitest";
import {
  parseSearchQuery,
  scoreRepositorySearch,
} from "../lib/search";

describe("repository search matching & relevance ranking", () => {
  it("requires ALL tokens to match (no OR explosion for hyphenated queries like payload-manager)", () => {
    const query = parseSearchQuery("payload-manager");
    expect(query.tokens).toEqual(["payload", "manager"]);

    const exactManager = scoreRepositorySearch(
      {
        canonicalSlug: "itsplk/ps5-payload-manager",
        displayName: "ps5-payload-manager",
        name: "ps5-payload-manager",
        owner: "itsplk",
        description: "A modern web-based dashboard to manage, import, and load PS5 payloads.",
        tags: ["ps5", "payload-manager"],
        latestAssetName: "payload-manager.elf",
      },
      query,
    );

    const genericPayloadTool = scoreRepositorySearch(
      {
        canonicalSlug: "john-tornblom/ps5-payload-ftpsrv",
        displayName: "ps5-payload-ftpsrv",
        name: "ps5-payload-ftpsrv",
        owner: "john-tornblom",
        description: "A simple FTP server for jailbroken PS5s",
        tags: ["ftp", "payload"],
        latestAssetName: "ftpsrv.elf",
      },
      query,
    );

    const otherManager = scoreRepositorySearch(
      {
        canonicalSlug: "itsplk/ps5-pkg-manager",
        displayName: "ps5-pkg-manager",
        name: "ps5-pkg-manager",
        owner: "itsplk",
        description: "A clean and intuitive package manager for PS5",
        tags: ["pkg"],
        latestAssetName: "ps5-pkg-manager.elf",
      },
      query,
    );

    const otherManagerWithHiddenPayloadTag = scoreRepositorySearch(
      {
        canonicalSlug: "itsblurf/bfpilot",
        displayName: "BFpilot",
        name: "bfpilot",
        owner: "itsblurf",
        description: "Lightweight PS5 file manager | browser based",
        tags: ["file-manager", "homebrew", "payload", "ps5"],
        latestAssetName: "bfpilot.elf",
      },
      query,
    );

    expect(exactManager).toBeGreaterThan(0);
    expect(genericPayloadTool).toBe(0);
    expect(otherManager).toBe(0);
    expect(otherManagerWithHiddenPayloadTag).toBe(0);
  });

  it("supports substring matching on repo names (upload -> ps5upload, enabler -> NeoEnabler)", () => {
    expect(
      scoreRepositorySearch(
        {
          canonicalSlug: "phantomptr/ps5upload",
          displayName: "ps5upload",
          name: "ps5upload",
          owner: "phantomptr",
          description: "Send games and homebrew to PS5",
          tags: [],
        },
        parseSearchQuery("upload"),
      ),
    ).toBeGreaterThan(0);

    expect(
      scoreRepositorySearch(
        {
          canonicalSlug: "gasb07/neoenabler",
          displayName: "NeoEnabler",
          name: "neoenabler",
          owner: "gasb07",
          description: "Allows PS4 games to receive patches",
          tags: [],
        },
        parseSearchQuery("enabler"),
      ),
    ).toBeGreaterThan(0);
  });

  it("ranks exact title/slug matches higher than incidental description matches", () => {
    const query = parseSearchQuery("payload-manager");

    const canonicalMatch = scoreRepositorySearch(
      {
        canonicalSlug: "itsplk/ps5-payload-manager",
        displayName: "ps5-payload-manager",
        name: "ps5-payload-manager",
        owner: "itsplk",
        description: "Dashboard for PS5 payloads",
        tags: [],
      },
      query,
    );

    const descriptionOnlyMatch = scoreRepositorySearch(
      {
        canonicalSlug: "dev/some-loader",
        displayName: "SomeLoader",
        name: "someloader",
        owner: "dev",
        description: "Works alongside any payload manager on PS5",
        tags: [],
      },
      query,
    );

    expect(canonicalMatch).toBeGreaterThan(descriptionOnlyMatch);
    expect(descriptionOnlyMatch).toBeGreaterThan(0);
  });
});

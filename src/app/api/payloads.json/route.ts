import { NextResponse } from "next/server";
import { fetchQuery } from "convex/nextjs";
import { api } from "../../../../convex/_generated/api";

const FEED_CACHE_HEADERS = {
  "Cache-Control": "public, s-maxage=300, stale-while-revalidate=600",
} as const;

export async function GET() {
  try {
    const payloads = await fetchQuery(api.repositories.listForFeed, { limit: 100 });

    return NextResponse.json(
      {
        name: "PS5 Payload Hub",
        source: "https://github.com/axfuury/PS5-Payload-Hub",
        generatedAt: new Date().toISOString(),
        count: payloads.length,
        payloads,
      },
      {
        status: 200,
        headers: FEED_CACHE_HEADERS,
      },
    );
  } catch {
    return NextResponse.json(
      {
        name: "PS5 Payload Hub",
        source: "https://github.com/axfuury/PS5-Payload-Hub",
        generatedAt: new Date().toISOString(),
        count: 0,
        payloads: [],
      },
      {
        status: 503,
        headers: {
          "Cache-Control": "no-store",
        },
      },
    );
  }
}

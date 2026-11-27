import { HOUR, MINUTE, RateLimiter } from "@convex-dev/rate-limiter";
import { components } from "../_generated/api";

export const rateLimiter = new RateLimiter(components.rateLimiter, {
  votePayload: { kind: "token bucket", rate: 20, period: MINUTE, capacity: 6 },
  suggestRepo: { kind: "fixed window", rate: 15, period: HOUR },
  triggerSync: { kind: "fixed window", rate: 6, period: HOUR },
});

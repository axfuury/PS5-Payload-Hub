import { defineApp } from "convex/server";
import { v } from "convex/values";
import rateLimiter from "@convex-dev/rate-limiter/convex.config.js";

const app = defineApp({
  env: {
    GITHUB_TOKEN: v.optional(v.string()),
    VOTER_HASH_SALT: v.optional(v.string()),
    TURNSTILE_SECRET_KEY: v.optional(v.string()),
  },
});

app.use(rateLimiter);

export default app;

import { cronJobs } from "convex/server";
import { internal } from "./_generated/api";

const crons = cronJobs();

crons.interval(
  "sync github payload catalog",
  { hours: 6 },
  internal.sync.syncAllSources,
  { trigger: "cron" },
);

export default crons;

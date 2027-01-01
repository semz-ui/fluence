import { cronJobs } from "convex/server";
import { internal } from "./_generated/api";

const crons = cronJobs();

// Safety net for the outbox: re-dispatch due retries and expired leases.
crons.interval("sweep outbox", { minutes: 1 }, internal.presentation.outbox.sweep, {});

// Keep inbound webhook-ids for 7 days (replay protection), then drop them.
crons.daily("prune webhook receipts", { hourUTC: 3, minuteUTC: 17 }, internal.presentation.outbox.pruneReceipts, {});

export default crons;

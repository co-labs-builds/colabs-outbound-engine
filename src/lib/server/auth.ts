import { timingSafeEqual } from "node:crypto";
import { getOrCreateIngestKey } from "./store";

/**
 * Webhooks (Clay, sequencers, n8n, Cal.com, recorders) authenticate with the
 * x-ensemble-key header, or ?key= in the URL for tools that can't set headers.
 */
export function ingestAuthorized(req: Request) {
  const raw = req.headers.get("x-ensemble-key") ?? new URL(req.url).searchParams.get("key") ?? "";
  const given = Buffer.from(raw);
  const expected = Buffer.from(getOrCreateIngestKey());
  return given.length === expected.length && timingSafeEqual(given, expected);
}

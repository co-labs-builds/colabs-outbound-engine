/**
 * The live playbook: rebuilt from the timeline, versioned in the database,
 * cached in memory so every Clay row doesn't re-read every touch.
 */
import { selfDomains } from "@/lib/server/selfDomains";
import { buildPlaybook, diffPlaybooks, type Playbook } from "@/lib/playbook";
import { buildFromTouches } from "@/lib/timeline";
import { joinDataset, type Row } from "@/lib/insights";
import { listAssets, listPlaybooks, readAccounts, readTouches, savePlaybook } from "./db";

const TTL_MS = 10 * 60 * 1000;
let cache: { at: number; pb: Playbook | null; rows: Row[] } | null = null;

/** Current playbook, or null when there's no outbound data yet. `force` rebuilds now. */
export async function currentPlaybook({ force = false } = {}): Promise<Playbook | null> {
  if (!force && cache && Date.now() - cache.at < TTL_MS) return cache.pb;
  const [touches, accounts, assets] = await Promise.all([readTouches(new Date(Date.now() - 365 * 864e5).toISOString()), readAccounts(), listAssets()]);
  if (!touches.some((t) => t.type === "email_sent" || t.type === "li_message_sent")) {
    cache = { at: Date.now(), pb: null, rows: [] };
    return null;
  }
  const d = buildFromTouches(touches, accounts, { assets, selfDomains: selfDomains() });
  const pb = buildPlaybook(d);
  try {
    const [prev] = await listPlaybooks(1);
    if (!prev || prev.version !== pb.version) await savePlaybook({ version: pb.version, built_at: pb.built_at, data: pb, changes: diffPlaybooks(prev?.data ?? null, pb) });
  } catch {
    /* read-only host: still serve the fresh playbook */
  }
  cache = { at: Date.now(), pb, rows: joinDataset(d) };
  return pb;
}

/** The joined send rows behind the current playbook (same cache), for per-prospect lookalike mixes. */
export async function currentRows(): Promise<Row[]> {
  await currentPlaybook();
  return cache?.rows ?? [];
}

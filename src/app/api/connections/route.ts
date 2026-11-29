import { NextResponse } from "next/server";
import { getOrCreateIngestKey, isReadOnlyHost, mask, getSecret, saveSecrets, secretSource } from "@/lib/server/store";
import { testHubSpot } from "@/lib/server/hubspot";
import { testOpenAI } from "@/lib/server/openai";
import { dbStatus } from "@/lib/server/db";
import { testComposio } from "@/lib/server/composio";

export const dynamic = "force-dynamic";

export async function GET() {
  const db = await dbStatus();
  const has = (n: Parameters<typeof getSecret>[0]) => Boolean(getSecret(n));
  return NextResponse.json({
    db,
    composio: { connected: Boolean(getSecret("COMPOSIO_API_KEY")), masked: mask(getSecret("COMPOSIO_API_KEY")) },
    secrets: { CALCOM_WEBHOOK_SECRET: has("CALCOM_WEBHOOK_SECRET"), FATHOM_WEBHOOK_SECRET: has("FATHOM_WEBHOOK_SECRET"), FIREFLIES_API_KEY: has("FIREFLIES_API_KEY"), FIREFLIES_WEBHOOK_SECRET: has("FIREFLIES_WEBHOOK_SECRET") },
    readOnlyHost: isReadOnlyHost(),
    accessCodeSet: Boolean(process.env.ENSEMBLE_ACCESS_CODE),
    hubspot: { connected: Boolean(getSecret("HUBSPOT_TOKEN")), source: secretSource("HUBSPOT_TOKEN"), masked: mask(getSecret("HUBSPOT_TOKEN")) },
    openai: { connected: Boolean(getSecret("OPENAI_API_KEY")), source: secretSource("OPENAI_API_KEY"), masked: mask(getSecret("OPENAI_API_KEY")) },
    clay: { ingestKey: getOrCreateIngestKey(), source: secretSource("CLAY_INGEST_KEY") },
  });
}

/** Save a key only after it passes a live test. Send null to disconnect. */
export async function POST(req: Request) {
  const body = (await req.json().catch(() => ({}))) as { service?: string; value?: string | null };
  try {
    if (body.service === "hubspot") {
      if (body.value) await testHubSpot(body.value);
      saveSecrets({ HUBSPOT_TOKEN: body.value ?? null });
    } else if (body.service === "openai") {
      if (body.value) await testOpenAI(body.value);
      saveSecrets({ OPENAI_API_KEY: body.value ?? null });
    } else if (body.service === "composio") {
      if (body.value) await testComposio(body.value);
      saveSecrets({ COMPOSIO_API_KEY: body.value ?? null, ...(body.value ? {} : { COMPOSIO_WEBHOOK_SECRET: null }) });
    } else if (body.service === "secret") {
      const name = (body as { name?: string }).name ?? "";
      const allowed = ["CALCOM_WEBHOOK_SECRET", "FATHOM_WEBHOOK_SECRET", "FIREFLIES_API_KEY", "FIREFLIES_WEBHOOK_SECRET"];
      if (!allowed.includes(name)) return NextResponse.json({ error: "Unknown secret" }, { status: 400 });
      saveSecrets({ [name]: body.value ?? null });
    } else if (body.service === "clay") {
      saveSecrets({ CLAY_INGEST_KEY: null });
      getOrCreateIngestKey();
    } else {
      return NextResponse.json({ error: "Unknown service" }, { status: 400 });
    }
    return NextResponse.json({ ok: true });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "Failed" }, { status: 400 });
  }
}

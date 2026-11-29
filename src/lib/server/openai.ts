import { getSecret } from "./store";

export async function testOpenAI(key = getSecret("OPENAI_API_KEY")) {
  if (!key) throw new Error("OpenAI isn't connected.");
  const r = await fetch("https://api.openai.com/v1/models", { headers: { authorization: `Bearer ${key}` }, cache: "no-store" });
  if (!r.ok) throw new Error(`OpenAI rejected the key (${r.status}).`);
  return { ok: true };
}

import { getSecret } from "./store";

const SENDER = process.env.ENSEMBLE_SENDER ?? "a small B2B team";

const SYSTEM = `You write the first two or three sentences of a cold email from ${SENDER}, to a leader at a PE/VC-backed company.
Rules:
- 25-55 words. Peer-to-peer, plain English.
- Use ONLY the evidence provided. Name at least one tool from detected_stack. Never invent metrics, customers or events.
- Exactly ONE question, and end with it.
- Never use: saw, curious, quick, quick note, pick your brain, game changer, hope this finds you, reaching out, touch base, circle back, synergy, I noticed, just wanted, leverage, revolutionize, exclamation marks, calendar asks.
Return JSON: {"recommended_opening": string, "personalization_hook": string}`;

/** `playbook` is the brief from the playbook memory: what has booked and held meetings for this company size. */
export async function llmOpener(input: { prospect: unknown; signals: unknown; evidence?: string[]; playbook?: string }) {
  const key = getSecret("OPENAI_API_KEY");
  if (!key) throw new Error("OPENAI_API_KEY not set");
  const model = process.env.OPENAI_MODEL || "gpt-4o-mini";
  const res = await fetch("https://api.openai.com/v1/chat/completions", {
    method: "POST",
    headers: { authorization: `Bearer ${key}`, "content-type": "application/json" },
    body: JSON.stringify({
      model,
      temperature: 0.3,
      response_format: { type: "json_object" },
      messages: [
        { role: "system", content: input.playbook ? `${SYSTEM}\n\nWhat has worked so far. Follow it unless it breaks a rule above:\n${input.playbook}` : SYSTEM },
        { role: "user", content: JSON.stringify({ prospect: input.prospect, ...(input.signals as object), evidence_quotes: input.evidence ?? [] }) },
      ],
    }),
  });
  if (!res.ok) throw new Error(`OpenAI ${res.status}: ${(await res.text()).slice(0, 200)}`);
  const data = await res.json();
  const parsed = JSON.parse(data.choices?.[0]?.message?.content ?? "{}");
  return { recommended_opening: String(parsed.recommended_opening ?? ""), personalization_hook: String(parsed.personalization_hook ?? ""), model };
}

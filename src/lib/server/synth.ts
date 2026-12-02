import { getSecret } from "./store";
import { ACTIVE_AI_TELLS, BANNED_PHRASES, QUESTIONS_REQUIRED, TARGET_RANGE } from "@/lib/engine";
import { CONFIG } from "@/lib/config";

const SENDER = process.env.ENSEMBLE_SENDER ?? "a small B2B team";

const TELL_RULES: Record<string, string> = {
  emDash: "No em dashes or en dashes. Use commas or periods.",
  notXButY: "No \"it's not X, it's Y\", \"not just X but Y\" or \"X, not Y\" contrasts.",
  triads: "No lists of three and no three clipped fragments in a row. Use one or two items.",
  aiVocabulary: "No AI vocabulary: delve, landscape, pivotal, crucial, seamless, robust, elevate, unlock, empower, streamline, cutting-edge, holistic, transformative, harness, foster, additionally, moreover, furthermore, in today's.",
  fillerPhrases: "No filler: it's worth noting, in order to, I wanted to, hope you're well.",
  hedging: "No hedging: perhaps, arguably, could potentially.",
  exclamation: "No exclamation marks.",
  rhetoricalSetups: "No rhetorical setups: here's the thing, the result?, imagine if, the truth is.",
};

function systemPrompt() {
  const [lo, hi] = TARGET_RANGE;
  return `You write the first two or three sentences of a cold email from ${SENDER}.
Voice: ${CONFIG.writing.voice}
Rules:
- ${lo}-${hi} words. Plain English. Vary sentence length so it reads like a person wrote it.
- Use ONLY the evidence provided. Name at least one tool from detected_stack. Never invent metrics, customers or events.
- Exactly ${QUESTIONS_REQUIRED === 1 ? "ONE question, and end with it" : `${QUESTIONS_REQUIRED} questions`}.
- Never use these phrases: ${BANNED_PHRASES.map((b) => b.label).join(", ")}. No calendar asks.
${ACTIVE_AI_TELLS.map((t) => `- ${TELL_RULES[t.id]}`).join("\n")}
Return JSON: {"recommended_opening": string, "personalization_hook": string}`;
}

/**
 * `playbook` is the brief from the playbook memory: what has booked and held meetings for this company size.
 * `feedback` + `previous` turn the call into a rewrite: the checker's issues on the last draft.
 */
export async function llmOpener(input: { prospect: unknown; signals: unknown; evidence?: string[]; playbook?: string; feedback?: string[]; previous?: string }) {
  const key = getSecret("OPENAI_API_KEY");
  if (!key) throw new Error("OPENAI_API_KEY not set");
  const model = process.env.OPENAI_MODEL || "gpt-4o-mini";
  const sys = systemPrompt();
  const messages = [
    { role: "system", content: input.playbook ? `${sys}\n\nWhat has worked so far. Follow it unless it breaks a rule above:\n${input.playbook}` : sys },
    { role: "user", content: JSON.stringify({ prospect: input.prospect, ...(input.signals as object), evidence_quotes: input.evidence ?? [] }) },
  ];
  if (input.previous && input.feedback?.length) {
    messages.push({ role: "assistant", content: JSON.stringify({ recommended_opening: input.previous }) });
    messages.push({ role: "user", content: `That draft failed the pre-send check:\n- ${input.feedback.join("\n- ")}\nRewrite it so every check passes. Keep the evidence and the question.` });
  }
  const res = await fetch("https://api.openai.com/v1/chat/completions", {
    method: "POST",
    headers: { authorization: `Bearer ${key}`, "content-type": "application/json" },
    body: JSON.stringify({ model, temperature: 0.3, response_format: { type: "json_object" }, messages }),
  });
  if (!res.ok) throw new Error(`OpenAI ${res.status}: ${(await res.text()).slice(0, 200)}`);
  const data = await res.json();
  const parsed = JSON.parse(data.choices?.[0]?.message?.content ?? "{}");
  return { recommended_opening: String(parsed.recommended_opening ?? ""), personalization_hook: String(parsed.personalization_hook ?? ""), model };
}

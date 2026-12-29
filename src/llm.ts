import type { Lang, Prompt, Verdict } from "./types";
import { buildSystemPrompt, parseVerdict } from "./judge";

export const PRIMARY_MODEL = "qwen/qwen3.8-flash";
export const FALLBACK_MODEL = "qwen/qwen3.7-flash";
export const LLM_TIMEOUT_MS = 4000;
/**
 * Amal 2026-12-22: every refusal of the flash models is judged again by a stronger model (eval: wrong refusals 5 -> 1
 * of 70, research/judge_prompt_eval_2026-12-22.md). Its endpoint refuses reasoning "none", so it thinks a little.
 */
export const ESCALATION_MODEL = "anthropic/claude-sonnet-5.6";
export const ESCALATION_TIMEOUT_MS = 8000;
const URL = "https://openrouter.ai/api/v1/chat/completions";

export async function callModel(
  key: string,
  model: string,
  prompt: Prompt,
  answer: string,
  timeoutMs = LLM_TIMEOUT_MS,
  lang: Lang = "ru",
): Promise<Verdict | null> {
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), timeoutMs);
  try {
    const res = await fetch(URL, {
      method: "POST",
      signal: ctl.signal,
      headers: {
        Authorization: `Bearer ${key}`,
        "Content-Type": "application/json",
        "HTTP-Referer": "https://imangulov.uk",
        "X-Title": "krillioner",
      },
      body: JSON.stringify({
        model,
        messages: [
          { role: "system", content: buildSystemPrompt(prompt, lang) },
          { role: "user", content: `<answer>${answer}</answer>` },
        ],
        temperature: 0,
        max_tokens: model === ESCALATION_MODEL ? 2000 : 400,
        ...(model.startsWith("anthropic/") ? {} : { response_format: { type: "json_object" } }),
        reasoning: { effort: model === ESCALATION_MODEL ? "low" : "none" },
      }),
    });
    if (!res.ok) return null;
    const data = (await res.json()) as { choices?: { message?: { content?: unknown } }[] };
    return parseVerdict(data.choices?.[0]?.message?.content);
  } catch {
    return null;
  } finally {
    clearTimeout(t);
  }
}

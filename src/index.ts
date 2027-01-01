import day0 from "../content/day0.json";
import day1 from "../content/day1.json";
import day2 from "../content/day2.json";
import day3 from "../content/day3.json";
import day4 from "../content/day4.json";
import day5 from "../content/day5.json";
import day6 from "../content/day6.json";
import day7 from "../content/day7.json";
import day8 from "../content/day8.json";
import day9 from "../content/day9.json";
import day10 from "../content/day10.json";
import day11 from "../content/day11.json";
import day12 from "../content/day12.json";
import day13 from "../content/day13.json";
import day14 from "../content/day14.json";
import day15 from "../content/day15.json";
import day16 from "../content/day16.json";
import day17 from "../content/day17.json";
import day18 from "../content/day18.json";
import day19 from "../content/day19.json";
import itDay0 from "../content/it/day0.json";
import itDay1 from "../content/it/day1.json";
import itDay2 from "../content/it/day2.json";
import itDay3 from "../content/it/day3.json";
import itDay4 from "../content/it/day4.json";
import itDay5 from "../content/it/day5.json";
import itDay6 from "../content/it/day6.json";
import itDay7 from "../content/it/day7.json";
import itDay8 from "../content/it/day8.json";
import itDay9 from "../content/it/day9.json";
import itDay10 from "../content/it/day10.json";
import itDay11 from "../content/it/day11.json";
import itDay12 from "../content/it/day12.json";
import itDay13 from "../content/it/day13.json";
import itDay14 from "../content/it/day14.json";
import itDay15 from "../content/it/day15.json";
import itDay16 from "../content/it/day16.json";
import itDay17 from "../content/it/day17.json";
import itDay18 from "../content/it/day18.json";
import itDay19 from "../content/it/day19.json";
import itDay20 from "../content/it/day20.json";
import itDay21 from "../content/it/day21.json";
import itDay22 from "../content/it/day22.json";
import itDay23 from "../content/it/day23.json";
import itDay24 from "../content/it/day24.json";
import itDay25 from "../content/it/day25.json";
import itDay26 from "../content/it/day26.json";
import itDay27 from "../content/it/day27.json";
import itDay28 from "../content/it/day28.json";
import itDay29 from "../content/it/day29.json";
import itDay30 from "../content/it/day30.json";
import aliasesJson from "../content/aliases.json";
import type { DayFile, Env, Prompt } from "./types";
import { cleanAnswer, normKey } from "./text";
import { finalize, findListAnswer, safeReason } from "./judge";
import { buildAliases } from "./aliases";
import { callModel, ESCALATION_MODEL, ESCALATION_TIMEOUT_MS, FALLBACK_MODEL, LLM_TIMEOUT_MS, PRIMARY_MODEL } from "./llm";
import { corsHeaders } from "./cors";
import { dayKey, quotaAllows, sha256Hex } from "./quota";

/** Every day the game has shown or will show; prompt ids carry the day (d0r1 = day 0, rare, prompt 1). */
const DAYS = [day0, day1, day2, day3, day4, day5, day6, day7, day8, day9, day10, day11, day12, day13, day14, day15, day16, day17, day18, day19] as DayFile[];
/** Days of the IT Edition (imangulov-games /krillioner-it): ids i<day>r<n>, rare prompts only. */
const IT_DAYS = [itDay0, itDay1, itDay2, itDay3, itDay4, itDay5, itDay6, itDay7, itDay8, itDay9, itDay10, itDay11, itDay12, itDay13, itDay14, itDay15, itDay16, itDay17, itDay18, itDay19, itDay20, itDay21, itDay22, itDay23, itDay24, itDay25, itDay26, itDay27, itDay28, itDay29, itDay30] as DayFile[];
const PROMPTS = new Map<string, Prompt>([...DAYS, ...IT_DAYS].flatMap((day) => [...day.rare, ...day.common]).map((p) => [p.id, p]));
/** Known spellings of list answers («крокодил геннадий» -> «Крокодил Гена»): answered without the cache or the LLM. */
const ALIASES = buildAliases(aliasesJson as Record<string, unknown>, PROMPTS);
/** Version of the judge's rules; cached verdicts of older versions are judged again (v3 2026-12-20: strict, explains refusals). */
const JUDGE_V = 11; // v11 2026-12-28: famous flag instead of rarity 1..3 (kind scale), reasons name no other answer and say nothing of rarity; v10 2026-12-22: prompt B + refusals judged again by ESCALATION_MODEL (accepted v9 rows were carried over); v5 2026-12-21: a related object is not mapped onto a list answer; v6: descriptions do not count; v8: they may map to a list answer (player confirms), nameless keep the qualifier; v9: too general answers refused
/** The game waits 15 s for the judge (JUDGE_MAX_MS, Amal 2026-12-22), then takes its own fallback; the Worker answers before that. */
const BUDGET_MS = 14000;
/** Less time than this left: no escalation, the flash verdict stands. */
const MIN_ESCALATION_MS = 1500;
const VERDICTS = new Set(["accepted", "wrong", "reject", "length", "timeout", "suggested"]);

/**
 * The reason the player sees: on a refusal and on a stretch only; a flash model's description of an answer it simply
 * accepts is often made up (eval 2026-12-20: «Битва за респект» -> «интеллектуальное шоу-викторина»).
 */
export function playerReason(valid: boolean, reason: string): string {
  return !valid || /^(с натяжкой|a stretch)/iu.test(reason) ? reason : "";
}

function json(body: unknown, status: number, cors: Record<string, string>): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json", ...cors },
  });
}

async function bump(db: D1Database, table: "judge_quota" | "llm_daily", key: string | null, d: string): Promise<number> {
  const stmt =
    table === "judge_quota"
      ? db.prepare("INSERT INTO judge_quota (key, day, calls) VALUES (?, ?, 1) ON CONFLICT(key, day) DO UPDATE SET calls = calls + 1 RETURNING calls").bind(key, d)
      : db.prepare("INSERT INTO llm_daily (day, calls) VALUES (?, 1) ON CONFLICT(day) DO UPDATE SET calls = calls + 1 RETURNING calls").bind(d);
  const r = await stmt.first<{ calls: number }>();
  return r?.calls ?? 0;
}

async function handleJudge(req: Request, env: Env, cors: Record<string, string>): Promise<Response> {
  const t0 = Date.now();
  let body: Record<string, unknown>;
  try {
    body = (await req.json()) as Record<string, unknown>;
  } catch {
    return json({ error: "bad_json" }, 400, cors);
  }
  const prompt = typeof body.promptId === "string" ? PROMPTS.get(body.promptId) : undefined;
  if (!prompt) return json({ error: "unknown_prompt" }, 400, cors);
  const answer = cleanAnswer(body.answer);
  if (!answer) return json({ error: "length" }, 400, cors);
  const clientId = typeof body.clientId === "string" ? body.clientId.slice(0, 64) : "";
  const lang = body.lang === "en" ? "en" : "ru";
  // English verdicts carry English reasons, so they are cached apart from the Russian ones.
  const cacheKey = lang === "en" ? `en:${answer}` : answer;
  // A known spelling is accepted at once (known: true, the game skips its confirmation); source "cache": the game's
  // client accepts only cache | llm | fallback.
  const alias = ALIASES.get(prompt.id)?.get(answer);
  if (alias) return json({ valid: true, canonical: alias.c, share: alias.s, reason: "", source: "cache", known: true }, 200, cors);
  const spelled = await env.DB.prepare(
    "SELECT canonical FROM spellings WHERE prompt_id = ? AND norm_answer = ? AND (client_id IS NULL OR client_id != ?)",
  )
    .bind(prompt.id, answer, clientId)
    .first<{ canonical: string }>();
  const learned = spelled ? findListAnswer(prompt, spelled.canonical) : null;
  if (learned) return json({ valid: true, canonical: learned.c, share: learned.s, reason: "", source: "cache", known: true }, 200, cors);

  const cached = await env.DB.prepare(
    "SELECT valid, canonical, share_est, reason FROM judge_cache WHERE prompt_id = ? AND norm_answer = ? AND judge_v = ?",
  )
    .bind(prompt.id, cacheKey, JUDGE_V)
    .first<{ valid: number; canonical: string; share_est: number; reason: string | null }>();
  const d = dayKey();
  const ip = req.headers.get("CF-Connecting-IP") ?? "unknown";
  const clientCalls = await bump(env.DB, "judge_quota", clientId || "anon", d);
  const ipCalls = await bump(env.DB, "judge_quota", `ip:${await sha256Hex(ip)}`, d);
  if (cached) {
    return json(
      { valid: !!cached.valid, canonical: cached.canonical, share: cached.share_est, reason: playerReason(!!cached.valid, safeReason(prompt, answer, cached.canonical, !!cached.valid, cached.reason ?? "", lang)), source: "cache" },
      200,
      cors,
    );
  }
  const fallback = () => json({ valid: true, canonical: answer, share: 0.5, source: "fallback" }, 200, cors);

  const llmToday = (await env.DB.prepare("SELECT calls FROM llm_daily WHERE day = ?").bind(d).first<{ calls: number }>())?.calls ?? 0;
  if (!quotaAllows(clientCalls, ipCalls, llmToday)) return fallback();

  await bump(env.DB, "llm_daily", null, d);
  let model = PRIMARY_MODEL;
  let v = await callModel(env.OPENROUTER_KEY, model, prompt, answer, LLM_TIMEOUT_MS, lang);
  if (!v) {
    model = FALLBACK_MODEL;
    v = await callModel(env.OPENROUTER_KEY, model, prompt, answer, Math.min(LLM_TIMEOUT_MS, BUDGET_MS - (Date.now() - t0)), lang);
  }
  // A refusal (or no verdict at all) of a Russian answer goes to the stronger model while time is left; its verdict wins.
  const left = Math.min(ESCALATION_TIMEOUT_MS, BUDGET_MS - (Date.now() - t0));
  if (lang === "ru" && (!v || !v.valid) && left >= MIN_ESCALATION_MS) {
    const e = await callModel(env.OPENROUTER_KEY, ESCALATION_MODEL, prompt, answer, left, lang);
    if (e) {
      v = e;
      model = ESCALATION_MODEL;
    }
  }
  if (!v) return fallback();

  const out = finalize(prompt, v);
  await env.DB.prepare(
    // An older version's row for the same answer is overwritten (its copy: research/judge_cache_v1_2026-12-20.json).
    "INSERT INTO judge_cache (prompt_id, norm_answer, valid, canonical, share_est, reason, model, created_at, reviewed, judge_v) " +
      "VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0, ?) ON CONFLICT(prompt_id, norm_answer) DO UPDATE SET valid = excluded.valid, " +
      "canonical = excluded.canonical, share_est = excluded.share_est, reason = excluded.reason, model = excluded.model, " +
      "created_at = excluded.created_at, reviewed = 0, judge_v = excluded.judge_v",
  )
    .bind(prompt.id, cacheKey, out.valid ? 1 : 0, out.canonical, out.share, out.reason, model, Date.now(), JUDGE_V)
    .run();
  return json({ ...out, reason: playerReason(out.valid, safeReason(prompt, answer, out.canonical, out.valid, out.reason, lang)), source: "llm" }, 200, cors);
}

/**
 * A player confirmed the judge's rewrite of an answer onto a list answer: later players get it at once. Only a rewrite
 * the judge itself made counts (its cached verdict), so a forged log line cannot add a spelling.
 */
async function learnSpelling(db: D1Database, promptId: string, norm: unknown, canonical: unknown, clientId: string | null): Promise<void> {
  const prompt = PROMPTS.get(promptId);
  const answer = cleanAnswer(norm);
  const hit = prompt && typeof canonical === "string" ? findListAnswer(prompt, canonical) : null;
  if (!prompt || !answer || !hit || normKey(answer) === normKey(hit.c) || hit.a.some((x) => normKey(x) === normKey(answer))) return;
  const judged = await db
    .prepare("SELECT canonical FROM judge_cache WHERE prompt_id = ? AND norm_answer IN (?, ?) AND valid = 1")
    .bind(promptId, answer, `en:${answer}`)
    .all<{ canonical: string }>();
  if (!judged.results.some((r) => r.canonical === hit.c)) return;
  await db
    .prepare("INSERT OR IGNORE INTO spellings (prompt_id, norm_answer, canonical, client_id, created_at) VALUES (?, ?, ?, ?, ?)")
    .bind(promptId, answer, hit.c, clientId, Date.now())
    .run();
}

async function handleAnswer(req: Request, env: Env, cors: Record<string, string>): Promise<Response> {
  let b: Record<string, unknown> = {};
  try {
    b = JSON.parse(await req.text()) as Record<string, unknown>;
  } catch {
    return new Response(null, { status: 400, headers: cors });
  }
  const s = (x: unknown, n: number) => (typeof x === "string" ? x.slice(0, n) : null);
  const i = (x: unknown) => (typeof x === "number" && Number.isFinite(x) ? Math.round(x) : null);
  const verdict = typeof b.verdict === "string" && VERDICTS.has(b.verdict) ? b.verdict : null;
  if (typeof b.promptId !== "string" || !PROMPTS.has(b.promptId) || !verdict) {
    return new Response(null, { status: 400, headers: cors });
  }
  await env.DB.prepare(
    "INSERT INTO answer_log (ts, client_id, prompt_id, mode, raw, norm, verdict, source, canonical, step, ms) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
  )
    .bind(Date.now(), s(b.clientId, 64), b.promptId, s(b.mode, 16), s(b.raw, 200), s(b.norm, 100), verdict, s(b.source, 16), s(b.canonical, 100), i(b.step), i(b.ms))
    .run();
  if (verdict === "accepted") await learnSpelling(env.DB, b.promptId, b.norm, b.canonical, s(b.clientId, 64));
  return new Response(null, { status: 204, headers: cors });
}

export default {
  async fetch(req: Request, env: Env): Promise<Response> {
    const cors = corsHeaders(req.headers.get("Origin"));
    const { pathname } = new URL(req.url);
    if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: cors });
    if (req.method === "GET" && pathname === "/health") return json({ ok: true }, 200, cors);
    if (req.method === "POST" && pathname === "/judge") return handleJudge(req, env, cors);
    if (req.method === "POST" && pathname === "/answer") return handleAnswer(req, env, cors);
    return json({ error: "not_found" }, 404, cors);
  },
} satisfies ExportedHandler<Env>;

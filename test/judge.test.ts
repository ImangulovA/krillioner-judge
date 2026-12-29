import { describe, it, expect, vi, afterEach } from "vitest";
import { cleanAnswer, normKey } from "../src/text";
import { parseVerdict, finalize, findListAnswer, buildSystemPrompt, safeReason } from "../src/judge";
import { quotaAllows } from "../src/quota";
import { corsHeaders, originAllowed } from "../src/cors";
import { playerReason } from "../src/index";
import { callModel, ESCALATION_MODEL } from "../src/llm";
import { buildAliases } from "../src/aliases";
import day0 from "../content/day0.json";
import day1 from "../content/day1.json";
import aliasesJson from "../content/aliases.json";
import type { Prompt } from "../src/types";

const P: Prompt = {
  id: "t1", text: "Назовите страну", note: "Каспий озеро", strip: [],
  answers: [{ c: "Казахстан", a: ["казахстана"], s: 0.12 }],
  reject: [], golden: null, judgeHint: "Оба значения",
};

describe("cleanAnswer", () => {
  it("lowercases, ё->е, strips junk", () => {
    expect(cleanAnswer("  Ёлка!! <b> ")).toBe("елка b");
    expect(cleanAnswer("Ростов-на-Дону")).toBe("ростов-на-дону");
  });
  it("length bounds", () => {
    expect(cleanAnswer("а")).toBeNull();
    expect(cleanAnswer("а".repeat(61))).toBeNull();
    expect(cleanAnswer("а".repeat(60))).not.toBeNull();
    expect(cleanAnswer(5)).toBeNull();
  });
});

describe("parseVerdict", () => {
  it("maps famous to 0.002 and the rest to 0.0005, and still reads old rarity 1..3", () => {
    expect(parseVerdict('{"valid":true,"canonical":"Лесото","famous":false,"reason":"ok"}')?.share).toBe(0.0005);
    expect(parseVerdict('{"valid":true,"canonical":"Лесото","famous":true,"reason":"ok"}')?.share).toBe(0.002);
    expect(parseVerdict('{"valid":true,"canonical":"Лесото","rarity":3,"reason":"ok"}')?.share).toBe(0.0005);
    expect(parseVerdict('{"valid":true,"canonical":"Лесото","rarity":2,"reason":"ok"}')?.share).toBe(0.0013);
    expect(parseVerdict('{"valid":true,"canonical":"Лесото","rarity":1,"reason":"ok"}')?.share).toBe(0.002);
  });
  it("rejects bad schema", () => {
    expect(parseVerdict("nope")).toBeNull();
    expect(parseVerdict('{"valid":"yes","canonical":"x","share":0.1,"reason":""}')).toBeNull();
    expect(parseVerdict('{"valid":true,"canonical":"","rarity":1,"reason":""}')).toBeNull();
    expect(parseVerdict('{"valid":true,"canonical":"x","rarity":4,"reason":""}')).toBeNull();
    expect(parseVerdict('{"valid":true,"canonical":"x","share":0.1,"reason":""}')).toBeNull();
    expect(parseVerdict('{"valid":true,"canonical":"' + "x".repeat(81) + '","rarity":1,"reason":""}')).toBeNull();
  });
  it("finds the JSON inside fences or prose (Claude models answer without response_format)", () => {
    expect(parseVerdict('```json\n{"meaning":"m","valid":true,"canonical":"Лесото","rarity":3,"reason":""}\n```')?.canonical).toBe("Лесото");
  });
  it("invalid verdict may have empty canonical", () => {
    expect(parseVerdict('{"valid":false,"canonical":"","share":0.3,"reason":"r"}')).toEqual({ valid: false, canonical: "", share: 0, reason: "r" });
  });
});

describe("list matching", () => {
  it("matches canonical and alias", () => {
    expect(findListAnswer(P, "Казахстана")?.c).toBe("Казахстан");
    expect(findListAnswer(P, "Лесото")).toBeNull();
  });
  it("finalize uses list share, else cap", () => {
    expect(finalize(P, { valid: true, canonical: "Казахстан", share: 0.01, reason: "" })).toEqual({ valid: true, canonical: "Казахстан", share: 0.12, reason: "" });
    expect(finalize(P, { valid: true, canonical: "Лесото", share: 0.01, reason: "" }).share).toBe(0.01);
    expect(finalize(P, { valid: false, canonical: "", share: 0, reason: "" }).valid).toBe(false);
  });
  it("normKey", () => expect(normKey("«Ростов-на-Дону»")).toBe("ростов на дону"));
});

describe("prompt", () => {
  it("includes note and hint", () => {
    const s = buildSystemPrompt(P);
    expect(s).toContain("Назовите страну (Каспий озеро)");
    expect(s).toContain("Оба значения");
  });
  it("lists known answers and rejects for synonym mapping", () => {
    const s = buildSystemPrompt(P);
    for (const a of P.answers) expect(s).toContain(a.c);
    if (P.reject.length) expect(s).toContain(`Не засчитываются: ${P.reject.join("; ")}.`);
    expect(s).toContain("верни в canonical этот известный ответ дословно");
    expect(s).toContain("claim: переделай задание в утверждение");
  });
});

describe("quota", () => {
  it("decisions", () => {
    expect(quotaAllows(60, 120, 4999)).toBe(true);
    expect(quotaAllows(61, 1, 0)).toBe(false);
    expect(quotaAllows(1, 121, 0)).toBe(false);
    expect(quotaAllows(1, 1, 5000)).toBe(false);
  });
});

describe("cors", () => {
  it("allows listed origins and localhost", () => {
    expect(originAllowed("https://imangulov.uk")).toBe(true);
    expect(originAllowed("http://localhost:5173")).toBe(true);
    expect(originAllowed("https://evil.example")).toBe(false);
    expect(corsHeaders("https://evil.example")["Access-Control-Allow-Origin"]).toBeUndefined();
    expect(corsHeaders("http://localhost:1")["Access-Control-Allow-Origin"]).toBe("http://localhost:1");
  });
});

describe("callModel", () => {
  afterEach(() => vi.unstubAllGlobals());
  it("sends spec body and parses", async () => {
    const f = vi.fn(async (_u: string, init: RequestInit) => {
      const b = JSON.parse(init.body as string);
      expect(b.temperature).toBe(0);
      expect(b.reasoning).toEqual({ effort: "none" });
      expect(b.messages[1].content).toBe("<answer>лесото</answer>");
      return new Response(JSON.stringify({ choices: [{ message: { content: '{"valid":true,"canonical":"Лесото","rarity":3,"reason":""}' } }] }));
    });
    vi.stubGlobal("fetch", f);
    const v = await callModel("k", "m", P, "лесото");
    expect(v?.canonical).toBe("Лесото");
    expect((f.mock.calls[0][1] as RequestInit).headers).toMatchObject({ "X-Title": "krillioner" });
  });
  it("asks the escalation model with a little reasoning and without response_format", async () => {
    const f = vi.fn(async (_u: string, init: RequestInit) => {
      const b = JSON.parse(init.body as string);
      expect(b.reasoning).toEqual({ effort: "low" });
      expect(b.response_format).toBeUndefined();
      return new Response(JSON.stringify({ choices: [{ message: { content: 'Ответ: {"valid":true,"canonical":"Велосипед","rarity":2,"reason":""}' } }] }));
    });
    vi.stubGlobal("fetch", f);
    expect((await callModel("k", ESCALATION_MODEL, P, "велосипед"))?.canonical).toBe("Велосипед");
  });
  it("returns null on http error and on timeout", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response("x", { status: 500 })));
    expect(await callModel("k", "m", P, "a")).toBeNull();
    vi.stubGlobal("fetch", vi.fn((_u: string, init: RequestInit) => new Promise((_r, rej) => init.signal!.addEventListener("abort", () => rej(new Error("abort"))))));
    expect(await callModel("k", "m", P, "a", 20)).toBeNull();
  });
});

describe("safeReason", () => {
  const L: Prompt = {
    ...P,
    answers: [
      { c: "Гайана", a: [], s: 0.00186, en: "Guyana" },
      { c: "Altalena", a: ["альталена"], s: 0.001 },
      { c: "Бейрутские ночи", a: [], s: 0.001 },
    ],
  };
  it("hides reasons that name another answer of the list (cases from D1, JUDGE_FIX_PLAN § 3.3)", () => {
    expect(safeReason(L, "гвинея", "", false, "Это страна Африки; в Америке Гайана", "ru")).toBe("Не подходит под условие задания");
    expect(safeReason(L, "жаботинский", "", false, "Это фамилия, а его псевдоним был Altalena", "ru")).toBe("Не подходит под условие задания");
    expect(safeReason(L, "guinea", "", false, "An African country; Guyana is in America", "en")).toBe("Does not fit the prompt");
  });
  it("hides reasons that talk about rarity", () => {
    expect(safeReason(L, "x", "X", true, "С натяжкой: редкое название", "ru")).toBe("С натяжкой: засчитано");
    expect(safeReason(L, "x", "X", true, "A stretch: not well known", "en")).toBe("A stretch: accepted");
  });
  it("keeps clean reasons and the player's own answer", () => {
    expect(safeReason(L, "гвинея", "", false, "Это страна Африки", "ru")).toBe("Это страна Африки");
    expect(safeReason(L, "бейрутские ночи", "Бейрутские ночи", true, "С натяжкой: Бейрутские ночи скорее пьеса", "ru")).toBe("С натяжкой: Бейрутские ночи скорее пьеса");
  });
});

describe("playerReason", () => {
  it("shows refusals and stretches, hides plain acceptances", () => {
    expect(playerReason(false, "Это реалити-шоу, а не телеигра")).toBe("Это реалити-шоу, а не телеигра");
    expect(playerReason(true, "С натяжкой: это скорее музыкальное шоу")).toBe("С натяжкой: это скорее музыкальное шоу");
    expect(playerReason(true, "Российская телевикторина")).toBe("");
  });
});

describe("English judge", () => {
  const E: Prompt = {
    ...P,
    answers: [{ c: "Казахстан", a: ["казахстана", "kazakhstan", "qazaqstan"], s: 0.12, en: "Kazakhstan" }],
    reject: ["Каспий", "Caspian"],
    en: { text: "Name a landlocked country", note: "The Caspian counts as a lake", hint: "Both meanings count" },
  };
  it("asks in English with the English prompt, hint and list forms", () => {
    const s = buildSystemPrompt(E, "en");
    expect(s).toContain('"Name a landlocked country (The Caspian counts as a lake)"');
    expect(s).toContain("Both meanings count");
    expect(s).toContain("Known correct answers: Kazakhstan.");
    expect(s).toContain("Not accepted: Каспий; Caspian.");
    expect(s).toContain("Russian names, places and culture count");
    expect(s).not.toContain("Ты судья");
  });
  it("falls back to the Russian prompt and hint when the English layer is missing", () => {
    const s = buildSystemPrompt(P, "en");
    expect(s).toContain('"Назовите страну (Каспий озеро)"');
    expect(s).toContain("Оба значения");
    expect(s).toContain("Known correct answers: Казахстан.");
  });
  it("maps the English form onto the list answer", () => {
    expect(findListAnswer(E, "Kazakhstan")?.c).toBe("Казахстан");
    expect(finalize(E, { valid: true, canonical: "Kazakhstan", share: 0.01, reason: "" })).toEqual({ valid: true, canonical: "Казахстан", share: 0.12, reason: "" });
  });
  it("shows English stretches and hides plain English acceptances", () => {
    expect(playerReason(true, "A stretch: more of a music show")).toBe("A stretch: more of a music show");
    expect(playerReason(true, "A Russian TV quiz")).toBe("");
  });
  it("sends the English system prompt", async () => {
    const f = vi.fn(async (_u: string, init: RequestInit) => {
      const b = JSON.parse(init.body as string);
      expect(b.messages[0].content).toContain("You judge a quiz");
      return new Response(JSON.stringify({ choices: [{ message: { content: '{"valid":false,"canonical":"","share":0,"reason":"A lake, not a country"}' } }] }));
    });
    vi.stubGlobal("fetch", f);
    const v = await callModel("k", "m", E, "caspian", 1000, "en");
    expect(v?.reason).toBe("A lake, not a country");
    vi.unstubAllGlobals();
  });
});

describe("aliases", () => {
  const prompts = new Map<string, Prompt>(([day0, day1] as { rare: Prompt[]; common: Prompt[] }[]).flatMap((d) => [...d.rare, ...d.common]).map((p) => [p.id, p]));
  it("content/aliases.json maps only onto list answers", () => {
    const t = buildAliases(aliasesJson as Record<string, unknown>, prompts);
    expect(t.get("d0r5")?.get("крокодил геннадий")?.c).toBe("Крокодил Гена");
  });
  it("throws on a value that is not a list answer, or an unknown prompt", () => {
    const ps = new Map([[P.id, P]]);
    expect(buildAliases({ t1: { "Kazakhstan!": "Казахстан" } }, ps).get("t1")?.get("kazakhstan")?.c).toBe("Казахстан");
    expect(() => buildAliases({ t1: { "кз": "Казахстанн" } }, ps)).toThrow();
    expect(() => buildAliases({ zz: {} }, ps)).toThrow();
  });
});

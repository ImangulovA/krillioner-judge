export type Lang = "ru" | "en";
/** English display form `en` (DESIGN § 3.5); its English aliases sit in `a`. */
export interface ListAnswer { c: string; a: string[]; s: number; en?: string }
/** English layer of a prompt (DESIGN § 3.5). */
export interface PromptEn { text: string; note?: string; hint?: string }
export interface Prompt {
  id: string;
  text: string;
  note: string;
  strip: string[];
  answers: ListAnswer[];
  reject: string[];
  golden: { c: string; why: string } | null;
  judgeHint: string;
  en?: PromptEn;
}
export interface DayFile { day: number; rare: Prompt[]; common: Prompt[] }
export interface Env { DB: D1Database; OPENROUTER_KEY: string }
export interface Verdict { valid: boolean; canonical: string; share: number; reason: string }

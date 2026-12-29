import type { ListAnswer, Prompt } from "./types";
import { cleanAnswer } from "./text";

export type AliasTable = Map<string, Map<string, ListAnswer>>;

/**
 * The spelling dictionary (content/aliases.json): prompt id -> cleaned variant -> list answer.
 * A value that is not a list answer's c, or an unknown prompt id, throws, so a typo fails the tests and the deploy.
 */
export function buildAliases(raw: Record<string, unknown>, prompts: Map<string, Prompt>): AliasTable {
  const out: AliasTable = new Map();
  for (const [id, entries] of Object.entries(raw)) {
    if (id.startsWith("_")) continue;
    const p = prompts.get(id);
    if (!p) throw new Error(`aliases.json: unknown prompt ${id}`);
    const table = new Map<string, ListAnswer>();
    for (const [variant, c] of Object.entries(entries as Record<string, string>)) {
      const key = cleanAnswer(variant);
      const hit = p.answers.find((a) => a.c === c);
      if (!key || !hit) throw new Error(`aliases.json: ${id} "${variant}" -> "${c}" is not a list answer`);
      table.set(key, hit);
    }
    out.set(id, table);
  }
  return out;
}

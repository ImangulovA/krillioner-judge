/** DESIGN 5.7: keep Cyrillic/Latin letters, digits, space, hyphen, apostrophe; length 2..60. */
export function cleanAnswer(input: unknown): string | null {
  if (typeof input !== "string") return null;
  const s = input
    .toLowerCase()
    .replace(/ё/g, "е")
    .replace(/[^a-zа-я0-9 '\-]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (s.length < 2 || s.length > 60) return null;
  return s;
}

/** Same normalisation used to compare model canonical with list answers (hyphens become spaces). */
export function normKey(s: string): string {
  return s
    .toLowerCase()
    .replace(/ё/g, "е")
    .replace(/[«»"'.,()\[\]]/g, "")
    .replace(/[-\s]+/g, " ")
    .trim();
}

const EXACT = new Set(["https://imangulov.uk", "https://imangulov-games.ru-catfishing.workers.dev"]);

export function originAllowed(origin: string | null): boolean {
  if (!origin) return false;
  if (EXACT.has(origin)) return true;
  return /^http:\/\/localhost(:\d+)?$/.test(origin);
}

export function corsHeaders(origin: string | null): Record<string, string> {
  const h: Record<string, string> = { Vary: "Origin" };
  if (originAllowed(origin)) {
    h["Access-Control-Allow-Origin"] = origin as string;
    h["Access-Control-Allow-Methods"] = "GET, POST, OPTIONS";
    h["Access-Control-Allow-Headers"] = "Content-Type";
    h["Access-Control-Max-Age"] = "86400";
  }
  return h;
}

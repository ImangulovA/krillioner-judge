export const LIMIT_CLIENT = 60;
export const LIMIT_IP = 120;
export const LIMIT_GLOBAL = 5000;

/** calls = counts already used today (including the current request for client/ip). */
export function quotaAllows(clientCalls: number, ipCalls: number, llmCallsToday: number): boolean {
  return clientCalls <= LIMIT_CLIENT && ipCalls <= LIMIT_IP && llmCallsToday < LIMIT_GLOBAL;
}

export async function sha256Hex(s: string): Promise<string> {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

export function dayKey(d = new Date()): string {
  return d.toISOString().slice(0, 10);
}

# krillioner-judge

Cloudflare Worker: LLM judge and answer log for the "Кто хочет стать криллионером?" purgatory test. API: `docs/BUILD_SPEC.md` § 4.

## Setup (run in this folder)

```sh
npm install
npx wrangler@4 d1 create krillioner          # paste the printed database_id into wrangler.jsonc
npx wrangler@4 d1 execute krillioner --remote --file=schema.sql
npx wrangler@4 secret put OPENROUTER_KEY     # prod key
./sync-content.sh                            # copies ../content/days/day*.json into content/
npx wrangler@4 deploy
```

Checks: `npx tsc --noEmit`, `npx vitest run`, `npx wrangler@4 deploy --dry-run --outdir dist`.

## Curl

```sh
B=https://krillioner-judge.ru-catfishing.workers.dev
curl $B/health
curl -X POST $B/judge -H 'Content-Type: application/json' \
  -d '{"promptId":"d0r1","answer":"лесото","clientId":"test-1"}'
curl -X POST $B/answer -H 'Content-Type: text/plain' \
  -d '{"clientId":"test-1","promptId":"d0r1","mode":"rare","raw":"Лесото","norm":"лесото","verdict":"accepted","source":"llm","canonical":"Лесото","step":14,"ms":5200}'
```

`/judge` returns `{valid, canonical, share, source}` with source `cache | llm | fallback`; invalid input gives 400 `{error}`. `/answer` returns 204.

## Notes

- Prompts come from the bundled `content/day*.json` (each imported in `src/index.ts` DAYS); the client never sends prompt text. Redeploy after changing the day file.
- Quotas: 60 calls/day per clientId, 120/day per hashed IP, 5000 LLM calls/day global; over quota (cache miss) returns fallback.
- Cached by `(prompt_id, norm_answer)`, both valid and invalid verdicts. Fallback results are not cached.

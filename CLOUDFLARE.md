# Cloudflare Pages — Tradulimba

Frontend SPA + Pages Functions in `functions/api/`. Vercel resta attivo in
parallelo e il dominio `tradulimba.space` non è toccato: finché questa PR
non è mergiata, su Cloudflare gira solo il frontend statico.

## Route adattate in questa PR

- `/api/translate` — stesso handler Vercel (`api/translate.js`) tramite
  `functions/_lib/vercel-adapter.js`. Italiano↔sardo via Apertium funziona
  senza segreti; le altre lingue e il post-editing varianti richiedono
  `AI_GATEWAY_API_KEY` (su Cloudflare non c'è il token OIDC di Vercel).
- `/api/voice` e alias `/api/speech` — solo motore HTTP
  (`SARDINIAN_TTS_URL`), stessa validazione/limiti/errori di `api/voice.js`
  (`functions/_lib/voice-http.js`). Il fallback eSpeak NG di `api/_voice.js`
  usa `child_process`/filesystem e non è migrabile su Workers: senza
  `SARDINIAN_TTS_URL` la risposta è 503 `VOICE_NOT_CONFIGURED`.

`node:crypto`/`Buffer`/`process.env` sono coperti da `nodejs_compat` in
`wrangler.toml`. Nota: il rate limiter di `api/translate.js` è creato a
import-time e legge `process.env` in quel momento; se le variabili Redis
non fossero ancora visibili, degrada al contatore in memoria (già previsto
dal codice) invece di fallire.

## Non migrabile senza riscrittura

- `api/corvoc/*` — storage su Vercel Blob (`@vercel/blob` in
  `api/corvoc/_storage.js`, token `CORVOC_RECORD_TOKEN`): serve riscrittura
  su R2 (bucket + binding + migrazione dei dati esistenti).
- eSpeak NG locale — vedi sopra; in produzione serve un servizio TTS HTTP.

## Variabili da impostare su Cloudflare Pages (Production e Preview)

Server (secret, solo nomi — valori mai in chat/repo):

- `AI_GATEWAY_API_KEY` — traduzioni non italiano↔sardo e post-editing
- `SARDINIAN_TTS_URL`, `SARDINIAN_TTS_KEY`, `SARDINIAN_TTS_FORMAT` — voce HTTP
- `UPSTASH_REDIS_REST_URL` + `UPSTASH_REDIS_REST_TOKEN` (oppure
  `KV_REST_API_URL` + `KV_REST_API_TOKEN`) — rate limit condiviso, opzionale

Opzionali:

- `TRANSLATION_AI_MODEL` — modello post-editing (ha un default nel codice)

Non servono su Cloudflare: `VERCEL_OIDC_TOKEN`/`VERCEL*` (automatiche solo
su Vercel), `SARDINIAN_ESPEAK_*` (solo locale), `CORVOC_RECORD_TOKEN`
(finché corvoc non è riscritto su R2).

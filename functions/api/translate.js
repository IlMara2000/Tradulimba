import handler from '../../api/translate.js'
import { adapt } from '../_lib/vercel-adapter.js'

// Stesso handler di Vercel (Apertium + AI Gateway via AI_GATEWAY_API_KEY).
// Su Cloudflare non c'e' il token OIDC Vercel: senza AI_GATEWAY_API_KEY
// restano attive solo le traduzioni italiano<->sardo via Apertium.
export const onRequest = adapt(handler)

// Adattatore Cloudflare Pages Functions -> handler stile Vercel (req, res).
//
// Gli handler in api/ restano l'unica implementazione dove possibile: su
// Vercel li chiama la piattaforma, su Cloudflare li chiama questo adattatore.
//
// Richiede compatibility_flags = ["nodejs_compat"] in wrangler.toml: gli
// handler usano Buffer, node:crypto e leggono process.env, che qui viene
// popolato con le variabili/secret impostate su Pages (context.env). Solo i
// valori stringa vengono copiati: eventuali binding (KV, R2, ...) non sono
// variabili d'ambiente.

export function adapt(handler) {
  return async (context) => {
    const { request, env } = context
    const url = new URL(request.url)

    if (typeof process !== 'undefined' && process.env) {
      for (const [key, value] of Object.entries(env || {})) {
        if (typeof value === 'string') process.env[key] = value
      }
    }

    const headers = {}
    request.headers.forEach((value, key) => {
      headers[key.toLowerCase()] = value
    })
    if (!headers.host) headers.host = url.host
    if (!headers['x-forwarded-host']) headers['x-forwarded-host'] = url.host
    if (!headers['x-forwarded-proto']) headers['x-forwarded-proto'] = url.protocol.replace(':', '')
    // Su Cloudflare l'IP reale del client e' cf-connecting-ip (impostato
    // dalla piattaforma, non falsificabile): _requestGuard.getClientId
    // preferisce x-real-ip, quindi lo alimentiamo da li'. Senza questo,
    // x-forwarded-for potrebbe essere scritto dal client.
    if (headers['cf-connecting-ip']) headers['x-real-ip'] = headers['cf-connecting-ip']

    let body
    if (request.method !== 'GET' && request.method !== 'HEAD') {
      const text = await request.text()
      if (text) {
        try {
          body = JSON.parse(text)
        } catch {
          body = text
        }
      }
    }

    const req = {
      method: request.method,
      headers,
      url: `${url.pathname}${url.search}`,
      body,
    }

    const res = {
      statusCode: 200,
      headers: {},
      body: undefined,
      setHeader(name, value) {
        this.headers[name.toLowerCase()] = value
        return this
      },
      status(code) {
        this.statusCode = code
        return this
      },
      json(payload) {
        if (!this.headers['content-type']) {
          this.headers['content-type'] = 'application/json; charset=utf-8'
        }
        return this.end(JSON.stringify(payload))
      },
      end(chunk) {
        this.body = chunk
        return this
      },
    }

    try {
      await handler(req, res)
    } catch (error) {
      console.error(error)
      return new Response(
        JSON.stringify({ error: 'Errore interno del backend.', code: 'INTERNAL_ERROR' }),
        {
          status: 500,
          headers: {
            'content-type': 'application/json; charset=utf-8',
            'cache-control': 'no-store',
          },
        },
      )
    }

    if (!res.headers['cache-control']) res.headers['cache-control'] = 'no-store'

    const responseBody =
      request.method === 'HEAD' || res.body === undefined ? null : res.body
    return new Response(responseBody, { status: res.statusCode, headers: res.headers })
  }
}

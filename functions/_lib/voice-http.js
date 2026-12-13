// Voce sarda su Cloudflare: solo motore HTTP (SARDINIAN_TTS_URL).
//
// api/_voice.js non e' importabile su Workers: importa node:child_process,
// node:fs/promises, node:os e node:path per il fallback eSpeak NG locale,
// che su Cloudflare non esiste (nessun binario, nessun filesystem). Qui c'e'
// la stessa validazione e lo stesso contratto HTTP di _voice.js, senza il
// ramo eSpeak: se SARDINIAN_TTS_URL manca, la risposta e' 503
// VOICE_NOT_CONFIGURED come in produzione Vercel senza motore HTTP.
//
// TODO(parita'): se _voice.js cambia contratto, aggiornare anche qui, oppure
// estrarre la parte HTTP in un modulo condiviso importato da entrambi.

export const MAX_VOICE_CHARACTERS = 1000
export const MAX_AUDIO_BYTES = 4 * 1024 * 1024
const DEFAULT_TIMEOUT_MS = 20_000

const VARIANTS = new Set(['lsc', 'campidanese', 'logudorese'])
const AUDIO_TYPES = new Set([
  'audio/mpeg',
  'audio/mp3',
  'audio/wav',
  'audio/x-wav',
  'audio/ogg',
  'audio/opus',
  'audio/mp4',
  'audio/aac',
])

export class VoiceError extends Error {
  constructor(message, statusCode = 500, code = 'VOICE_ERROR') {
    super(message)
    this.name = 'VoiceError'
    this.statusCode = statusCode
    this.code = code
  }
}

export const normalizeVoiceInput = (input = {}) => {
  const text = typeof input.text === 'string' ? input.text.trim() : ''
  const language = input.language === undefined ? 'srd' : input.language
  const variant = input.variant === undefined ? 'lsc' : input.variant

  if (!text) throw new VoiceError('Non c’è ancora un testo da ascoltare.', 400, 'EMPTY_TEXT')
  if (text.length > MAX_VOICE_CHARACTERS) {
    throw new VoiceError(
      `L’ascolto è disponibile fino a ${MAX_VOICE_CHARACTERS} caratteri.`,
      413,
      'TEXT_TOO_LONG',
    )
  }
  if (language !== 'srd') {
    throw new VoiceError(
      'Il motore vocale sardo legge solo testi sardi. Per l’italiano usa la voce del dispositivo.',
      400,
      'UNSUPPORTED_LANGUAGE',
    )
  }
  if (!VARIANTS.has(variant)) {
    throw new VoiceError('La varietà della voce non è valida.', 400, 'INVALID_VARIANT')
  }

  return { text, language, variant }
}

const parseHttpUrl = (value) => {
  if (typeof value !== 'string' || !value.trim()) return null
  try {
    const url = new URL(value.trim())
    return url.protocol === 'http:' || url.protocol === 'https:' ? url.toString() : null
  } catch {
    return null
  }
}

const readAudioResponse = async (response) => {
  const contentType = (response.headers.get('content-type') || '').split(';', 1)[0].trim().toLowerCase()

  if (contentType === 'application/json' || contentType.endsWith('+json')) {
    const data = await response.json()
    if (typeof data.audio !== 'string' || !data.audio) {
      throw new VoiceError('Il motore vocale ha restituito una risposta senza audio.', 502, 'EMPTY_AUDIO')
    }
    const bytes = Buffer.from(data.audio, 'base64')
    if (bytes.byteLength === 0) {
      throw new VoiceError('Il motore vocale ha restituito un audio vuoto.', 502, 'EMPTY_AUDIO')
    }
    if (bytes.byteLength > MAX_AUDIO_BYTES) {
      throw new VoiceError('L’audio restituito è troppo grande.', 502, 'AUDIO_TOO_LARGE')
    }
    return {
      audio: bytes.toString('base64'),
      mediaType: typeof data.mediaType === 'string' ? data.mediaType : 'audio/mpeg',
      engine: typeof data.engine === 'string' ? data.engine : 'http',
      engineLabel: typeof data.engineLabel === 'string' ? data.engineLabel : 'motore TTS sardo',
      warnings: Array.isArray(data.warnings) ? data.warnings.filter((item) => typeof item === 'string') : [],
    }
  }

  if (!AUDIO_TYPES.has(contentType) && !contentType.startsWith('audio/')) {
    throw new VoiceError('Il motore vocale non ha restituito un file audio.', 502, 'INVALID_AUDIO_TYPE')
  }

  const buffer = Buffer.from(await response.arrayBuffer())
  if (buffer.byteLength === 0) {
    throw new VoiceError('Il motore vocale ha restituito un audio vuoto.', 502, 'EMPTY_AUDIO')
  }
  if (buffer.byteLength > MAX_AUDIO_BYTES) {
    throw new VoiceError('L’audio restituito è troppo grande.', 502, 'AUDIO_TOO_LARGE')
  }
  return {
    audio: buffer.toString('base64'),
    mediaType: contentType,
    engine: 'http',
    engineLabel: 'motore TTS sardo',
    warnings: [],
  }
}

/**
 * @param {Record<string, any>} rawInput
 * @param {Record<string, string | undefined>} env
 */
export const createVoiceHttp = async (rawInput, env = {}) => {
  const input = normalizeVoiceInput(rawInput)

  if (env.SARDINIAN_TTS_URL && !parseHttpUrl(env.SARDINIAN_TTS_URL)) {
    throw new VoiceError(
      'Il motore vocale sardo non è configurato correttamente.',
      503,
      'INVALID_ENGINE_URL',
    )
  }
  const url = parseHttpUrl(env.SARDINIAN_TTS_URL)
  if (!url) {
    throw new VoiceError(
      'Il motore vocale sardo non è configurato. Imposta SARDINIAN_TTS_URL.',
      503,
      'VOICE_NOT_CONFIGURED',
    )
  }
  const key = env.SARDINIAN_TTS_KEY?.trim() || ''
  const format = env.SARDINIAN_TTS_FORMAT?.trim() || 'mp3'

  const controller = new AbortController()
  const timeout = setTimeout(() => controller.abort(), DEFAULT_TIMEOUT_MS)

  try {
    const headers = { 'Content-Type': 'application/json', Accept: 'audio/*, application/json' }
    if (key) headers.Authorization = `Bearer ${key}`

    const response = await fetch(url, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        text: input.text,
        language: 'srd',
        variant: input.variant,
        format,
      }),
      signal: controller.signal,
    })

    if (!response.ok) {
      throw new VoiceError('Il motore vocale sardo non è raggiungibile.', 502, 'VOICE_ENGINE_ERROR')
    }

    const result = await readAudioResponse(response)
    const variantSupported = response.headers.get('x-voice-variant-support')
    const warnings = [...result.warnings]
    if (input.variant !== 'lsc' && variantSupported === 'lsc-only') {
      warnings.push('Il motore legge in LSC: la varietà selezionata non è resa.')
    }

    return { ...result, warnings, variant: input.variant }
  } catch (error) {
    if (error instanceof VoiceError) throw error
    if (error.name === 'AbortError') {
      throw new VoiceError('La generazione della voce sta impiegando troppo tempo.', 504, 'VOICE_TIMEOUT')
    }
    throw new VoiceError('Il motore vocale sardo non è raggiungibile.', 502, 'VOICE_UNAVAILABLE')
  } finally {
    clearTimeout(timeout)
  }
}

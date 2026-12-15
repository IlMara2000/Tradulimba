import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import path from 'node:path'
import test from 'node:test'
import { fileURLToPath } from 'node:url'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')

// Una variabile con prefisso pubblico (VITE_*, NEXT_PUBLIC_*) finisce nel
// bundle del browser: se contiene una chiave AI, chiunque può leggerla.
// Le chiamate AI stanno lato server (api/); il client usa /api/translate.
const PUBLIC_SECRET = /\b(?:VITE|NEXT_PUBLIC)_[A-Z0-9_]*(?:KEY|SECRET|TOKEN)\b/
const DIRECT_AI_HOST = /api\.groq\.com/

const clientFiles = () => {
  const files = [path.join(root, 'index.html')]
  for (const entry of readdirSync(path.join(root, 'src'), { recursive: true, encoding: 'utf8' })) {
    if (/\.(?:js|jsx)$/.test(entry)) files.push(path.join(root, 'src', entry))
  }
  return files
}

test('il client non referenzia chiavi con prefisso pubblico né Groq diretto', () => {
  for (const file of clientFiles()) {
    const source = readFileSync(file, 'utf8')
    const relative = path.relative(root, file)
    assert.doesNotMatch(source, PUBLIC_SECRET, `${relative}: segreto con prefisso pubblico nel client`)
    assert.doesNotMatch(source, DIRECT_AI_HOST, `${relative}: chiamata AI diretta dal browser`)
  }
})

test('.env.example non dichiara segreti con prefisso pubblico', () => {
  const lines = readFileSync(path.join(root, '.env.example'), 'utf8').split('\n')
  for (const line of lines) {
    if (line.trimStart().startsWith('#')) continue
    assert.doesNotMatch(line, PUBLIC_SECRET, `.env.example: ${line.split('=')[0]}`)
  }
})

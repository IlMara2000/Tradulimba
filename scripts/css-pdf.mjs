#!/usr/bin/env node
// Estrazione PDF del CSS, per confrontare il design precedente e quello attuale.
//
//   npm run docs:css-pdf
//   CHROME_BIN="/percorso/Chrome" npm run docs:css-pdf
//
// Scrive docs/confronto-css-precedente.pdf e docs/confronto-css-attuale.pdf:
// A4, monospace, righe numerate e intestazione con file, commit, righe e data.
// La stampa HTML→PDF la fa Chrome/Chromium/Edge: senza browser il comando
// fallisce e lo dice, non produce un PDF vuoto.
//
// Il CSS precedente è ancorato al commit 8ae5e42 (ultimo prima del redesign);
// quello attuale viene dal file di lavoro e riporta il commit che lo ha
// modificato per ultimo, così l'intestazione non cambia a ogni commit di docs.

import { execFileSync, spawnSync } from 'node:child_process'
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { pathToFileURL } from 'node:url'

const USAGE = `Uso: node scripts/css-pdf.mjs [--help]

  --help            mostra questo aiuto
  CHROME_BIN=...    percorso del browser da usare (default: Chrome/Chromium/Edge installati)`

const TARGETS = [
  {
    out: 'docs/confronto-css-precedente.pdf',
    title: 'TraduLimba — CSS precedente al redesign',
    ref: '8ae5e42',
    note: 'Versione neumorfica precedente al redesign editoriale (commit 0e7483e). Da confrontare con docs/confronto-css-attuale.pdf.',
  },
  {
    out: 'docs/confronto-css-attuale.pdf',
    title: 'TraduLimba — CSS attuale',
    ref: null,
    note: 'Sistema visivo editoriale in uso (notte/petra), introdotto dal commit 0e7483e. Da confrontare con docs/confronto-css-precedente.pdf.',
  },
]

const CHROME_CANDIDATES = [
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/Applications/Chromium.app/Contents/MacOS/Chromium',
  '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge',
  '/usr/bin/google-chrome',
  '/usr/bin/chromium',
  '/usr/bin/chromium-browser',
]

const escapeHtml = (value) => value
  .replace(/&/g, '&amp;')
  .replace(/</g, '&lt;')
  .replace(/>/g, '&gt;')

const git = (root, ...args) => execFileSync('git', args, { cwd: root, encoding: 'utf8' }).trim()

const findChrome = () => {
  const configured = process.env.CHROME_BIN
  if (configured) {
    if (!existsSync(configured)) throw new Error(`CHROME_BIN non esiste: ${configured}`)
    return configured
  }
  const found = CHROME_CANDIDATES.find((candidate) => existsSync(candidate))
  if (!found) {
    throw new Error('Chrome/Chromium non trovato: imposta CHROME_BIN con il percorso del browser.')
  }
  return found
}

const hasCommit = (root, ref) => {
  try {
    execFileSync('git', ['rev-parse', '--verify', '--quiet', `${ref}^{commit}`], { cwd: root, stdio: 'ignore' })
    return true
  } catch {
    return false
  }
}

const isShallow = (root) => {
  try {
    return git(root, 'rev-parse', '--is-shallow-repository') === 'true'
  } catch {
    return false
  }
}

const missingCommitError = (root, ref) => new Error([
  `Il commit ${ref}, che contiene il CSS precedente al redesign, non è presente in questo repository.`,
  isShallow(root)
    ? 'Il clone è shallow: la storia non scaricata non include quel commit.'
    : 'Il commit non è raggiungibile dai ref locali.',
  'Recupera la storia completa e riprova:',
  '  git fetch --unshallow',
  'Se il clone non è shallow, prova a scaricare i ref del remoto:',
  '  git fetch origin main',
].join('\n'))

const readCss = (target, root) => {
  if (!target.ref) {
    return {
      css: readFileSync(path.join(root, 'src/index.css'), 'utf8'),
      commit: git(root, 'log', '-1', '--format=%h', '--', 'src/index.css'),
    }
  }
  if (!hasCommit(root, target.ref)) throw missingCommitError(root, target.ref)
  return {
    css: execFileSync('git', ['show', `${target.ref}:src/index.css`], { cwd: root, encoding: 'utf8' }),
    commit: git(root, 'rev-parse', '--short', `${target.ref}^{commit}`),
  }
}

const buildHtml = (title, commit, css, note) => {
  const lines = css.replace(/\n$/, '').split('\n')
  const rows = lines
    .map((line, index) => (
      `<div class="line"><span class="n">${index + 1}</span><code>${escapeHtml(line) || ' '}</code></div>`
    ))
    .join('\n')

  return { lines: lines.length, html: `<!doctype html>
<html lang="it"><head><meta charset="utf-8"><title>${escapeHtml(title)}</title>
<style>
@page { size: A4; margin: 14mm 11mm; }
* { box-sizing: border-box; }
body { margin: 0; color: #15120f; background: #fff; font-family: "SF Mono", Menlo, Consolas, monospace; font-size: 8.2pt; line-height: 1.34; }
header { margin: 0 0 9mm; padding-bottom: 4mm; border-bottom: 1.2pt solid #15120f; }
h1 { margin: 0 0 2mm; font-family: Georgia, serif; font-weight: 600; font-size: 17pt; letter-spacing: -0.01em; }
.meta { display: flex; flex-wrap: wrap; gap: 1mm 6mm; font-size: 8pt; color: #4a443b; }
.meta b { color: #0b6a5b; font-weight: 600; }
.note { margin: 3mm 0 0; font-size: 8pt; color: #4a443b; }
.line { display: grid; grid-template-columns: 10mm 1fr; break-inside: avoid; }
.n { color: #9a9285; text-align: right; padding-right: 2.5mm; border-right: 0.4pt solid #ddd6c9; }
code { white-space: pre-wrap; overflow-wrap: anywhere; padding-left: 3mm; }
.line:nth-child(5n) { background: #faf7f0; }
</style></head><body>
<header>
<h1>${escapeHtml(title)}</h1>
<div class="meta"><span><b>File</b> src/index.css</span><span><b>Commit</b> ${escapeHtml(commit)}</span><span><b>Righe</b> ${lines.length}</span><span><b>Estratto</b> ${new Date().toISOString().slice(0, 10)}</span></div>
<p class="note">${escapeHtml(note)}</p>
</header>
${rows}
</body></html>` }
}

const countPages = (file) => (readFileSync(file, 'latin1').match(/\/Type\s*\/Page[^s]/g) || []).length

const printPdf = (chrome, htmlPath, pdfPath, profileDir) => {
  const result = spawnSync(chrome, [
    '--headless=new',
    '--disable-gpu',
    '--no-first-run',
    '--no-default-browser-check',
    `--user-data-dir=${profileDir}`,
    '--no-pdf-header-footer',
    `--print-to-pdf=${pdfPath}`,
    pathToFileURL(htmlPath).href,
  ], { encoding: 'utf8' })

  if (result.error) {
    throw new Error(`Non riesco ad avviare il browser ${chrome}: ${result.error.message}`)
  }

  if (result.status !== 0 || !existsSync(pdfPath)) {
    const output = `${result.stdout || ''}${result.stderr || ''}`.trim()
    throw new Error([
      `Il browser non ha scritto ${path.basename(pdfPath)} (codice di uscita ${result.status ?? 'sconosciuto'}).`,
      output ? `Output del browser:\n${output}` : 'Il browser non ha prodotto alcun output.',
      `Browser usato: ${chrome}. Imposta CHROME_BIN se il percorso non è quello giusto.`,
    ].join('\n'))
  }
}

const main = () => {
  if (process.argv.includes('--help') || process.argv.includes('-h')) {
    console.log(USAGE)
    return
  }

  const root = process.cwd()
  if (!existsSync(path.join(root, 'src/index.css'))) {
    throw new Error('Esegui il comando dalla radice del progetto (npm run docs:css-pdf).')
  }

  const chrome = findChrome()
  const workDir = mkdtempSync(path.join(os.tmpdir(), 'tradulimba-css-pdf-'))
  const profileDir = path.join(workDir, 'profile')

  try {
    mkdirSync(path.join(root, 'docs'), { recursive: true })
    for (const target of TARGETS) {
      const { css, commit } = readCss(target, root)
      const { lines, html } = buildHtml(target.title, commit, css, target.note)
      const htmlPath = path.join(workDir, `${path.basename(target.out, '.pdf')}.html`)
      writeFileSync(htmlPath, html, 'utf8')
      // Stampa in una cartella temporanea: un PDF già committato resta intatto
      // se il browser fallisce.
      const stagedPdf = path.join(workDir, path.basename(target.out))
      printPdf(chrome, htmlPath, stagedPdf, profileDir)
      copyFileSync(stagedPdf, path.join(root, target.out))
      console.log(`- ${target.out} · ${commit} · ${lines} righe · ${countPages(stagedPdf)} pagine`)
    }
  } finally {
    rmSync(workDir, { recursive: true, force: true })
  }
}

const isMain = process.argv[1]
  && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href

if (isMain) {
  try {
    main()
  } catch (error) {
    console.error(error.message || error)
    process.exitCode = 1
  }
}

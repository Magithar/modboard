// The live demo at the top of the README (docs/board-live.gif): two real
// Claude Code sessions sharing one board.
//   node docs/live.mjs               records a take, then cuts it to the GIF
//   node docs/live.mjs --cut <take>  cuts a take again, without recording
//   node docs/live.mjs --rehearse    starts the sessions and stops: no prompts
//
// Recording takes about a minute of your Claude usage in each session. The
// agents don't do exactly the same thing every time, so look at the GIF before
// you keep it; run it again for another take.
//
// The story: claude 1 takes T-001. claude 2 asks for it too, is refused, and
// takes T-002. claude 1 stops partway through T-003 and leaves a note;
// claude 2 picks the task up from it.
//
// How: a demo project in a temp folder (its own board and settings, never
// yours), each session in a real pseudo-terminal running this copy of the mod
// (--plugin-dir), and the board's page in headless Chrome. A take keeps the
// terminals' raw bytes with their times, and a picture of the page about six
// times a second. The cut replays them, so its layout, headlines and timing can
// change without another take. Everything on screen happened; the waits are cut.
//
// Needs: Google Chrome, ffmpeg, python3, claude, and the network (xterm.js
// from jsDelivr).

import { execFileSync, spawn } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const DIR = path.dirname(fileURLToPath(import.meta.url))
const ROOT = path.join(DIR, '..')
const BIN = path.join(ROOT, 'bin', 'board.mjs')
const CHROME = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
const GIF = path.join(DIR, 'board-live.gif')
const XTERM = 'https://cdn.jsdelivr.net/npm/@xterm/xterm@5.5.0'
const REHEARSE = process.argv.includes('--rehearse')

// A short, fixed place, so the path on screen reads like a project's.
const PROJECT = '/tmp/modboard-demo'
const COLS = 44
const ROWS = 20
const PAGE = { width: 660, height: 760 }
const NAMES = ['a', 'b'] // the board names them as they join: claude 1, claude 2

// dontAsk: what isn't allowed is refused, so no session stops at a question.
const CLAUDE_ARGS = [
  '--model', 'sonnet', '--settings', '{"spinnerTipsEnabled":false}', '--permission-mode', 'dontAsk',
  '--allowedTools', 'Read', 'Edit', 'Write', 'Glob', 'Grep', 'mcp__modboard', 'Bash(node:*)', 'Bash(board:*)', 'Bash(sleep:*)',
]
const TASKS = [
  ['Add a --version flag', 'node todo.js --version prints the version from package.json'],
  ['Add a --help flag', 'node todo.js --help lists every command'],
  ['Write the README', 'README.md covers install, usage and --version'],
]
const CLAUDE_MD = `# Demo project: todo.js

Work from the modBOARD board with the board tools.

- To change a file, always use the Edit or Write tool. Never write files from
  the shell: no python, sed, cat or heredocs. Read files with the Read tool.
- Claim a task before you start it. If another agent holds it, say so in one
  short line and stop.
- Check your work with exactly \`node --test\`, on its own, then mark the task
  done with a note of at most eight words.
- Write the README one section at a time: first the title and Install, then
  Usage, then the --version flag, each with its own edit.
- If you are told to wrap up, release your task at once with a very short
  handoff of three parts, each at most five words: "done: ...; left: ...; see ...".
  Name the sections you wrote and the ones still missing.
- When your task is done, stop. Don't look for more work.
- Keep every reply to one short line.
`

const t0 = Date.now()
const now = () => Date.now() - t0
const mark = m => console.log(`[${(now() / 1000).toFixed(1)}s] ${m}`)
const sleep = ms => new Promise(r => setTimeout(r, ms))

function need(cmd, args, what) {
  try {
    execFileSync(cmd, args, { stdio: 'ignore' })
  } catch {
    console.error(`docs/live.mjs needs ${what}`)
    process.exit(1)
  }
}

// The sessions' environment: no Claude or board settings of yours, and no
// allowctl, whose warnings about your own agents would show in Needs you.
let settings
function sessionEnv(extra = {}) {
  const env = { ...process.env }
  for (const k of Object.keys(env)) if (k.startsWith('CLAUDE') || k.startsWith('BOARD_') || k === 'CODEX_THREAD_ID' || k === 'ANTHROPIC_BASE_URL') delete env[k]
  env.PATH = env.PATH.split(':').filter(p => !fs.existsSync(path.join(p, 'allowctl'))).join(':')
  return { ...env, BOARD_SETTINGS_FILE: settings, ...extra }
}
const board = (...args) => execFileSync(process.execPath, [BIN, ...args], { cwd: PROJECT, env: sessionEnv(), encoding: 'utf8' })

// The demo project, made fresh: a tiny CLI, a passing test, three tasks.
function project() {
  if (!PROJECT.startsWith('/tmp/')) throw new Error('the demo project must live in /tmp')
  fs.rmSync(PROJECT, { recursive: true, force: true })
  fs.mkdirSync(path.join(PROJECT, 'test'), { recursive: true })
  const put = (f, s) => fs.writeFileSync(path.join(PROJECT, f), s)
  put('package.json', JSON.stringify({ name: 'todo', version: '1.2.0', type: 'commonjs' }, null, 2) + '\n')
  put('todo.js', `#!/usr/bin/env node
const fs = require('node:fs')
const FILE = 'todos.json'
const load = () => (fs.existsSync(FILE) ? JSON.parse(fs.readFileSync(FILE, 'utf8')) : [])
const save = list => fs.writeFileSync(FILE, JSON.stringify(list, null, 2))

const [cmd, ...rest] = process.argv.slice(2)
if (cmd === 'add') {
  const list = load()
  list.push(rest.join(' '))
  save(list)
} else if (cmd === 'list') {
  load().forEach((t, i) => console.log(\`\${i + 1}. \${t}\`))
} else {
  console.log('usage: todo add <text> | todo list')
}
`)
  put('test/todo.test.js', `const { test } = require('node:test')
const assert = require('node:assert')
const { execFileSync } = require('node:child_process')

test('prints usage with no command', () => {
  assert.match(execFileSync('node', ['todo.js'], { encoding: 'utf8' }), /usage/)
})
`)
  put('CLAUDE.md', CLAUDE_MD)
  const git = (...args) => execFileSync('git', ['-c', 'user.name=demo', '-c', 'user.email=demo@example.com', ...args], { cwd: PROJECT, stdio: 'pipe' })
  git('init', '-q', '-b', 'main')
  git('add', '-A')
  git('commit', '-q', '-m', 'todo')
  for (const [title, accept] of TASKS) board('add', title, '--accept', accept, '--as', 'you')
}

async function devtools(port) {
  const target = await (await fetch(`http://127.0.0.1:${port}/json/new?about:blank`, { method: 'PUT' })).json()
  const ws = new WebSocket(target.webSocketDebuggerUrl)
  await new Promise((resolve, reject) => ((ws.onopen = resolve), (ws.onerror = reject)))
  let n = 0
  const waiting = new Map()
  const handlers = {}
  ws.onmessage = m => {
    const msg = JSON.parse(m.data)
    if (msg.id && waiting.has(msg.id)) {
      waiting.get(msg.id)(msg)
      waiting.delete(msg.id)
    } else if (msg.method) handlers[msg.method]?.(msg.params)
  }
  const send = (method, params = {}) =>
    new Promise((resolve, reject) => {
      const id = ++n
      waiting.set(id, msg => (msg.error ? reject(new Error(`${method}: ${msg.error.message}`)) : resolve(msg.result)))
      ws.send(JSON.stringify({ id, method, params }))
    })
  return { send, on: (e, fn) => (handlers[e] = fn), close: () => ws.close() }
}

const started = (child, pattern, what) =>
  new Promise((resolve, reject) => {
    let out = ''
    const look = c => {
      out += c
      const m = out.match(pattern)
      if (m) resolve(m)
    }
    child.stdout?.on('data', look)
    child.stderr?.on('data', look)
    child.on('exit', code => reject(new Error(`${what} stopped (exit ${code})`)))
    setTimeout(() => reject(new Error(`${what} did not start`)), 15_000)
  })

async function openChrome() {
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'modboard-chrome-'))
  const chrome = spawn(CHROME, ['--headless=new', '--disable-gpu', '--hide-scrollbars', '--allow-file-access-from-files', '--remote-debugging-port=0', `--user-data-dir=${profile}`, 'about:blank'])
  const [, port] = await started(chrome, /DevTools listening on ws:\/\/127\.0\.0\.1:(\d+)\//, 'Chrome')
  const open = async (url, { width, height }) => {
    const p = await devtools(port)
    await p.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 2, mobile: false })
    await p.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: 'dark' }] })
    await p.send('Runtime.enable')
    await p.send('Page.enable')
    await p.send('Page.navigate', { url })
    p.js = async expression => {
      const r = await p.send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true })
      if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text)
      return r.result.value
    }
    p.shot = async file => fs.writeFileSync(file, Buffer.from((await p.send('Page.captureScreenshot', { format: 'png' })).data, 'base64'))
    return p
  }
  const close = async () => {
    chrome.kill()
    await sleep(500)
    fs.rmSync(profile, { recursive: true, force: true, maxRetries: 5 })
  }
  return { open, close }
}

// Two xterm.js terminals, in #a and #b.
async function terminals(page, fontSize) {
  for (let i = 0; !(await page.js('!!window.Terminal')); i++) {
    if (i > 100) throw new Error('xterm.js did not load')
    await sleep(100)
  }
  await page.js(`(() => { window.terms = {}; for (const n of ${JSON.stringify(NAMES)}) {
    const t = new Terminal({ cols: ${COLS}, rows: ${ROWS}, fontFamily: 'Menlo, monospace', fontSize: ${fontSize}, theme: { background: '#0c0f0d', foreground: '#e6e6e0', cursor: '#0c0f0d' }, allowProposedApi: true })
    t.open(document.getElementById(n)); terms[n] = t } })()`)
  // The text on a terminal's screen, a line for each row.
  return n => page.js(`(() => { const b = terms.${n}.buffer.active; return [...Array(${ROWS}).keys()].map(y => b.getLine(b.viewportY + y)?.translateToString(true) ?? '') })()`)
}
const XTERM_TAGS = `<link rel="stylesheet" href="${XTERM}/css/xterm.css"><script src="${XTERM}/lib/xterm.js"></script>`

// ── The take ────────────────────────────────────────────────────────────────

async function record() {
  const out = fs.mkdtempSync(path.join(os.tmpdir(), 'modboard-take-'))
  fs.mkdirSync(path.join(out, 'board'))
  // The mod copies your saved weather place to the board it opens, so the page
  // that is filmed has settings of its own: your city never gets on it.
  settings = path.join(out, 'settings.json')
  const filmed = path.join(out, 'filmed.json')
  for (const f of [settings, filmed]) fs.writeFileSync(f, JSON.stringify({ blocks: { enabled: [] } }))

  const events = [] // { at, what }
  const event = what => (events.push({ at: now(), what }), mark(what))
  const tops = {} // each picture of the page: how far down Tasks starts, under Needs you
  const log = fs.createWriteStream(path.join(out, 'terms.jsonl'))
  const sessions = {}
  let chrome, serve
  try {
    project()
    chrome = await openChrome()
    serve = spawn(process.execPath, [BIN, 'serve', '--port', '0', '--read-only'], { cwd: PROJECT, env: sessionEnv({ BOARD_NO_RELOAD: '1', BOARD_SETTINGS_FILE: filmed }) })
    const [url] = await started(serve, /http:\/\/127\.0\.0\.1:\d+\//, 'board serve')
    const page = await chrome.open(url, PAGE)

    // The terminals answer the sessions' questions (cursor reports and the
    // like), so the TUI behaves as it does in a real one.
    const html = path.join(out, 'terms.html')
    fs.writeFileSync(html, `<!doctype html><meta charset="utf-8">${XTERM_TAGS}<body style="margin:0;background:#0c0f0d"><div id="a"></div><div id="b" style="margin-top:10px"></div>`)
    const terms = await chrome.open(`file://${html}`, { width: 500, height: 800 })
    await terms.send('Runtime.addBinding', { name: 'toSession' })
    terms.on('Runtime.bindingCalled', ({ name, payload }) => {
      if (name !== 'toSession') return
      const [n, data] = JSON.parse(payload)
      sessions[n]?.stdin.write(data)
    })
    const lines = await terminals(terms, 14)
    const screen = async n => (await lines(n)).join('\n')
    await terms.js(`for (const n in terms) terms[n].onData(d => toSession(JSON.stringify([n, d])))`)

    const run = n => {
      const quoted = [ROOT, ...CLAUDE_ARGS].map(a => `'${a.replaceAll("'", `'\\''`)}'`)
      const cmd = `stty cols ${COLS} rows ${ROWS}; exec claude --plugin-dir ${quoted[0]} --append-system-prompt "$(cat CLAUDE.md)" ${quoted.slice(1).join(' ')}`
      const p = spawn('python3', ['-c', 'import pty,sys; pty.spawn(sys.argv[1:])', 'sh', '-c', cmd], { cwd: PROJECT, env: sessionEnv({ TERM: 'xterm-256color', COLORTERM: 'truecolor' }), detached: true })
      p.stdout.on('data', bytes => {
        const data = bytes.toString('base64')
        log.write(JSON.stringify([now(), n, data]) + '\n')
        terms.js(`terms.${n}.write(Uint8Array.from(atob('${data}'), c => c.charCodeAt(0)))`).catch(() => {})
      })
      sessions[n] = p
    }
    const type = async (n, text) => {
      event(`${n}: ${text}`)
      sessions[n].stdin.write(text)
      await sleep(400)
      sessions[n].stdin.write('\r')
    }

    run('a')
    await sleep(4000) // so the first to join is claude 1
    run('b')
    for (let calm = 0, i = 0; calm < 12; i++) {
      await sleep(1000)
      const both = await Promise.all(NAMES.map(screen))
      if (both.some(s => /trust the files|trust this folder|Not logged in/i.test(s))) throw new Error(`Claude Code asks something only you can answer: run claude once in ${PROJECT}`)
      if (i > 90) throw new Error('the sessions never settled')
      calm = both.every(s => s.includes('❯')) ? calm + 1 : 0
    }

    let filming = true
    const film = (async () => {
      while (filming) {
        const at = now()
        const file = `${String(at).padStart(7, '0')}.png`
        try {
          tops[file] = await page.js(`document.querySelector('#needs h2') ? document.querySelector('#blocks > *').getBoundingClientRect().top : 0`)
          await page.shot(path.join(out, 'board', file))
        } catch {} // one missed picture is fine
        await sleep(Math.max(0, 150 - (now() - at)))
      }
    })()
    try {
      await sleep(1500)
      if (!REHEARSE) await story({ event, type, screen, esc: n => sessions[n].stdin.write('\x1b') })
    } finally {
      filming = false
      await film
    }
  } finally {
    fs.writeFileSync(path.join(out, 'events.json'), JSON.stringify(events, null, 1))
    fs.writeFileSync(path.join(out, 'tops.json'), JSON.stringify(tops))
    for (const p of Object.values(sessions)) try { process.kill(-p.pid, 'SIGHUP') } catch {}
    serve?.kill()
    await chrome?.close()
    fs.rmSync(PROJECT, { recursive: true, force: true })
    mark(`the take is in ${out}`)
  }
  return out
}

// What is typed, and when: each prompt waits for what the one before it did.
async function story({ event, type, screen, esc }) {
  await type('a', 'Take T-001.')
  await sleep(900)
  await type('b', 'Take T-001.')
  const said = new Set()
  const once = k => !said.has(k) && said.add(k)
  const was = {}
  let idle = 0
  let stuck = 0
  let doneAt = 0
  for (let i = 0; i < 200; i++) {
    await sleep(500)
    const tasks = JSON.parse(board('view', '--json')).tasks ?? []
    const by = Object.fromEntries(tasks.map(t => [t.id, { status: t.status, owner: t.claim?.owner }]))
    for (const [id, t] of Object.entries(by)) {
      const is = `${id} ${t.status} ${t.owner ?? ''}`.trim()
      if (was[id] !== is) event((was[id] = is))
    }
    const [a, b] = [await screen('a'), await screen('b')]
    stuck = /Do you want to/.test(a + b) ? stuck + 1 : 0
    if (stuck > 12) throw new Error('a session stopped at a question')
    const twoHolds = tasks.some(t => t.claim?.owner === 'claude 2')

    if (by['T-002']?.status === 'todo' && /already claimed/.test(b) && /· done \d/.test(b) && once('next')) {
      await sleep(1200)
      await type('b', 'Take the next ready one.')
    }
    if (by['T-001']?.status === 'done' && once('readme')) {
      await sleep(1500)
      await type('a', 'Now T-003.')
    }
    if (by['T-003']?.owner === 'claude 1' && once('wrap up')) {
      // Once its claim is back and the first of the README is on disk: Esc
      // any sooner stops the claim itself, any later and the task is done.
      for (let w = 0, held = false; w < 120; w++) {
        held ||= /claimed T-003/.test(await screen('a'))
        if (held && fs.existsSync(path.join(PROJECT, 'README.md'))) break
        await sleep(80)
      }
      await sleep(1000)
      esc('a')
      await sleep(900)
      await type('a', 'Wrap up for today.')
    }
    if (said.has('wrap up') && !twoHolds && by['T-002']?.status === 'done' && by['T-003']?.status === 'todo' && ++idle > 7 && once('pick up')) await type('b', 'Pick up the README.')
    if (tasks.length && tasks.every(t => t.status === 'done')) {
      doneAt ||= Date.now()
      if (Date.now() - doneAt > 6000) return
    }
  }
  throw new Error('not every task was finished')
}

// ── The cut ─────────────────────────────────────────────────────────────────

const FPS = 10
const SHOWN = 13 // of a terminal's rows: the ones above its prompt box
const SCALE = 560 / PAGE.width // the page's picture, in the frame
const CUT_PAGE = `<!doctype html><meta charset="utf-8">${XTERM_TAGS}<style>
*{box-sizing:border-box}
body{margin:0;width:900px;height:525px;background:#101110;color:#f4f3ec;font-family:-apple-system,system-ui,sans-serif;overflow:hidden;position:relative}
h1{position:absolute;left:20px;top:17px;margin:0;font-size:31px;line-height:1.2;letter-spacing:-.5px}
.t{position:absolute;left:14px;width:324px;height:214px;border:1.5px solid #2b2f2c;border-radius:9px;background:#0c0f0d;overflow:hidden}
.t b{position:absolute;left:10px;top:7px;font-size:12.5px;color:#e8875f;z-index:2}
.t .w{position:absolute;left:9px;top:27px;overflow:hidden}
.dim{opacity:.22}.on{border-color:#6fcf8b}
#board{position:absolute;left:350px;top:75px;width:536px;height:438px;border:1.5px solid #2b2f2c;border-radius:9px;overflow:hidden}
#board img{position:absolute;left:-12px;width:560px}
#end{position:absolute;left:350px;width:536px;bottom:135px;text-align:center;font:600 21px Menlo,monospace;color:#6fcf8b}
</style><h1></h1>
<div class="t" style="top:75px"><b>claude 1</b><div class="w"><div id="a"></div></div></div>
<div class="t" style="top:299px"><b>claude 2</b><div class="w"><div id="b"></div></div></div>
<div id="board"><img></div><div id="end" hidden>npm install -g modboard</div>`

// The scenes, in milliseconds of the take, each around what it shows. hold
// keeps its last frame; on is the terminal to look at; note scrolls the page
// down to the whole note, then or from the start.
function scenes(events) {
  const at = (what, after = 0) => {
    const e = events.find(e => e.what === what && e.at > after)
    if (!e) throw new Error(`the take has no "${what}"`)
    return e.at
  }
  const start = at('a: Take T-001.')
  const first = at('T-001 claimed claude 1')
  const next = at('b: Take the next ready one.')
  const second = at('T-002 claimed claude 2')
  const left = at('T-003 todo', at('T-003 claimed claude 1'))
  const pick = at('b: Pick up the README.')
  const over = at('T-003 claimed claude 2')
  const done = at('T-003 done')
  return [
    { from: start - 300, to: start + 1200, hold: 300, title: 'Two agents. One board.' },
    { from: start + 1200, to: first + 550, hold: 800, on: 'a', title: 'claude 1 takes a task.' },
    { from: first + 550, to: next - 250, hold: 1200, on: 'b', title: 'Already claimed by claude 1.' },
    { from: next + 650, to: second + 900, hold: 900, on: 'b', title: 'So claude 2 takes the next one.' },
    { from: left - 700, to: Math.min(left + 3000, pick), hold: 2200, on: 'a', note: left + 1600, title: 'claude 1 stops. Its note stays.' },
    { from: Math.max(pick, over - 900), to: over + 1100, hold: 1200, on: 'b', note: 0, title: 'claude 2 picks it up.' },
    { from: done + 700, to: done + 1900, hold: 2600, end: true, title: 'Done · 3' },
  ]
}

async function cut(take) {
  const read = f => fs.readFileSync(path.join(take, f), 'utf8')
  const log = read('terms.jsonl').trim().split('\n').map(l => JSON.parse(l))
  const tops = JSON.parse(read('tops.json'))
  const shots = fs.readdirSync(path.join(take, 'board')).sort()
  const list = scenes(JSON.parse(read('events.json')))
  const frames = path.join(take, 'frames')
  fs.rmSync(frames, { recursive: true, force: true })
  fs.mkdirSync(frames)

  const chrome = await openChrome()
  let secs = 0
  try {
    const html = path.join(take, 'cut.html')
    fs.writeFileSync(html, CUT_PAGE)
    const page = await chrome.open(`file://${html}`, { width: 900, height: 525 })
    const lines = await terminals(page, 11.4)
    await page.js(`(() => { for (const n in terms) { const e = document.getElementById(n), w = e.parentElement
      window.rowH = w.querySelector('.xterm-screen').offsetHeight / ${ROWS}; w.style.height = e.style.height = rowH * ${SHOWN} + 'px'; e.style.overflow = 'hidden' } })()`)

    let played = 0
    const seek = async ms => {
      const batch = { a: [], b: [] }
      while (played < log.length && log[played][0] <= ms) {
        const [, n, data] = log[played++]
        batch[n].push(data)
      }
      for (const n of NAMES)
        if (batch[n].length) await page.js(`new Promise(r => { const c = ${JSON.stringify(batch[n])}; c.forEach((d, i) => terms.${n}.write(Uint8Array.from(atob(d), x => x.charCodeAt(0)), i === c.length - 1 ? () => r(1) : undefined)) })`)
    }
    // A line that began above the screen leaves only its indented rest: start under it.
    const tidy = async n => {
      const rows = (await lines(n)).slice(0, SHOWN)
      const rest = r => /^ {15,}\S/.test(r)
      let k = rows.findIndex(r => r.trim())
      if (k < 0 || !rest(rows[k])) k = 0
      else while (k < SHOWN && (rest(rows[k]) || !rows[k].trim())) k++
      await page.js(`document.getElementById('${n}').style.marginTop = -${k} * rowH + 'px'`)
    }

    let count = 0
    const play = []
    for (const s of list) {
      await page.js(`(() => { document.querySelector('h1').textContent = ${JSON.stringify(s.title)}
        for (const n in terms) document.getElementById(n).closest('.t').className = 't ' + (n === '${s.on}' ? 'on' : ${!!(s.on || s.end)} ? 'dim' : '')
        document.getElementById('end').hidden = ${!s.end} })()`)
      const n = Math.max(1, Math.round(((s.to - s.from) / 1000) * FPS))
      for (let f = 0; f < n; f++) {
        const ms = s.from + (f * 1000) / FPS
        await seek(ms)
        for (const t of NAMES) await tidy(t)
        const shot = shots.findLast(x => parseInt(x, 10) <= ms) ?? shots[0]
        const u = s.note === undefined ? 0 : Math.min(1, Math.max(0, (ms - s.note) / 900))
        const down = tops[shot] ? Math.max(0, tops[shot] * SCALE - 19) * u * u * (3 - 2 * u) : 0
        await page.js(`(async () => { const i = document.querySelector('#board img'); i.style.top = '${-18 - down}px'; i.src = 'file://${take}/board/${shot}'; await i.decode(); await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))) })()`)
        const file = path.join(frames, `${String(count++).padStart(4, '0')}.png`)
        await page.shot(file)
        const d = 1 / FPS + (f === n - 1 ? s.hold / 1000 : 0)
        play.push(`file '${file}'\nduration ${d.toFixed(3)}`)
        secs += d
      }
    }
    play.push(play.at(-1).split('\n')[0]) // ffmpeg drops the last duration without it
    fs.writeFileSync(path.join(take, 'frames.txt'), play.join('\n') + '\n')
  } finally {
    await chrome.close()
  }
  execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'concat', '-safe', '0', '-i', path.join(take, 'frames.txt'), '-t', secs.toFixed(3), '-vf',
    `fps=${FPS},split[a][b];[a]palettegen=max_colors=160:stats_mode=diff[p];[b][p]paletteuse=dither=none:diff_mode=rectangle`, '-loop', '0', GIF])
  mark(`wrote docs/board-live.gif: ${secs.toFixed(1)} s, ${(fs.statSync(GIF).size / 1e6).toFixed(1)} MB`)
}

if (!fs.existsSync(CHROME)) {
  console.error('docs/live.mjs needs Google Chrome')
  process.exit(1)
}
need('ffmpeg', ['-version'], 'ffmpeg')
const again = process.argv.indexOf('--cut')
try {
  let take = again > 0 && process.argv[again + 1]
  if (again > 0 && !take) throw new Error('--cut needs the folder of a take')
  if (!take) {
    need('python3', ['--version'], 'python3')
    need('claude', ['--version'], 'claude')
    take = await record()
  }
  if (!REHEARSE) await cut(path.resolve(take))
} catch (err) {
  console.error(`docs/live.mjs: ${err.message}`)
  process.exitCode = 1
}
process.exit()

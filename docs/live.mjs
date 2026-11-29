// The live demo at the top of the README (docs/board-live.gif): three real
// Claude Code sessions sharing one board, recorded at real speed.
//   node docs/live.mjs            records a take and writes docs/board-live.gif
//   node docs/live.mjs --keep     also keeps the frames, and says where
//
// It costs three real Claude Code sessions for two or three minutes of your
// usage, and the agents don't do exactly the same thing every time, so look
// at the GIF before you keep it; run it again for another take.
//
// The story: claude 1 opens /board. claude 2 and claude 3 race for T-001;
// one wins, the other is refused and takes T-002. claude 2 writes part of
// T-003 and hands it off; claude 3 reads the handoff and finishes it.
//
// How: a demo project in a temp folder (its own board; your board stays
// out of it), each session in a real pseudo-terminal running this
// copy of the mod (--plugin-dir), drawn live by xterm.js in headless Chrome
// over the DevTools protocol (as docs/page.mjs does). Keys the terminal
// answers with (cursor reports and the like) go back to the session, so the
// TUI behaves as it does in a terminal. Frames are lossless screenshots at
// twice the size, about four a second; the GIF runs from just before the
// workers get their prompts to a few seconds after the last task is done, at
// the speed it happened.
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
const KEEP = process.argv.includes('--keep')

// A short, fixed place, so the path on screen reads like a project's.
const PROJECT = '/tmp/modboard-demo'
const W = 1600
const H = 900
const WIDTH = 1800 // the GIF's, so text stays sharp when GitHub scales it

const ALLOW = ['--permission-mode', 'acceptEdits', '--allowedTools', 'mcp__modboard', 'Bash(node:*)']
// The board names each session as it joins: the viewer first (claude 1),
// then a (claude 2), then b (claude 3).
const SESSIONS = {
  a: {
    cols: 96,
    rows: 22,
    label: 'claude 2 · Claude Code',
    prompt:
      'Use the board tools. Claim T-001 and do it: add farewell(name) to greet.js, returning "goodbye " + name. ' +
      'Mark it done with how you checked it. Then claim T-003, write only a one-line README.md, and release T-003 ' +
      'with a handoff saying what is left. Be brief.',
  },
  b: {
    cols: 96,
    rows: 22,
    label: 'claude 3 · Claude Code',
    prompt:
      'Use the board tools. Claim T-001; if another agent holds it, claim T-002 instead and do it: create greet.test.js ' +
      'with the Write tool (node:test), then run exactly: node --test. Mark it done with what you saw. Then list the board until a task is waiting ' +
      'with a handoff, show it, read the handoff, claim it and finish it. Be brief.',
  },
  viewer: { cols: 96, rows: 46, label: 'claude 1 · /board', prompt: '/board' },
}

const TASKS = [
  ['Add a farewell function to greet.js', 'farewell(n) returns goodbye n', 'feature'],
  ['Add tests for greet.js', 'node --test passes', 'feature'],
  ['Write a README.md', 'explains greet and farewell', 'docs'],
]

const t0 = Date.now()
const mark = m => console.log(`[${((Date.now() - t0) / 1000).toFixed(1)}s] ${m}`)
const sleep = ms => new Promise(r => setTimeout(r, ms))

for (const [what, ok] of [
  ['Google Chrome', fs.existsSync(CHROME)],
  ['ffmpeg', has('ffmpeg')],
  ['python3', has('python3')],
  ['claude', has('claude')],
]) {
  if (!ok) {
    console.error(`docs/live.mjs needs ${what}`)
    process.exit(1)
  }
}
function has(cmd) {
  try {
    execFileSync('which', [cmd], { stdio: 'ignore' })
    return true
  } catch {
    return false
  }
}

// The demo project: one file, a git repo and three tasks.
function project() {
  fs.rmSync(PROJECT, { recursive: true, force: true })
  fs.mkdirSync(PROJECT, { recursive: true })
  fs.writeFileSync(path.join(PROJECT, 'greet.js'), "function greet(name) {\n  return 'hello ' + name\n}\n\nmodule.exports = { greet }\n")
  const git = (...args) => execFileSync('git', ['-c', 'user.name=demo', '-c', 'user.email=demo@example.com', ...args], { cwd: PROJECT, stdio: 'pipe' })
  git('init', '-q', '-b', 'main')
  git('add', '-A')
  git('commit', '-q', '-m', 'greet')
  for (const [title, accept, kind] of TASKS) board('add', title, '--accept', accept, '--label', `kind=${kind}`, '--as', 'lead')
}
const board = (...args) => execFileSync(process.execPath, [BIN, ...args], { cwd: PROJECT, env: sessionEnv(), encoding: 'utf8' })

// Each session starts as a fresh terminal would: no name of ours (the board
// names it), and not as a child of this one (which turns transcript saving
// off and says so on screen).
function sessionEnv() {
  const env = { ...process.env }
  for (const k of Object.keys(env)) if (k.startsWith('CLAUDE') || k.startsWith('BOARD_') || k === 'CODEX_THREAD_ID') delete env[k]
  return env
}

// One DevTools session: send(method, params) → result; on(event, fn).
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
  return { send, on: (event, fn) => (handlers[event] = fn), close: () => ws.close() }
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

const PAGE = `<!doctype html><html><head><meta charset="utf-8">
<link rel="stylesheet" href="https://cdn.jsdelivr.net/npm/@xterm/xterm@5.5.0/css/xterm.css">
<script src="https://cdn.jsdelivr.net/npm/@xterm/xterm@5.5.0/lib/xterm.js"></script>
<style>
body{margin:0;background:#141414;font:600 13px -apple-system,sans-serif;color:#9a9a9a}
.grid{display:inline-grid;grid-template-columns:auto auto;gap:14px 16px;padding:14px 16px}
.col{display:flex;flex-direction:column;gap:14px}
.box{background:#0c0c0c;border:1px solid #2a2a2a;border-radius:8px;padding:8px 10px}
.lab{margin:0 0 6px;color:#d97757}
</style></head><body><div class="grid" id="grid">
<div class="col"><div class="box"><p class="lab">${SESSIONS.a.label}</p><div id="a"></div></div>
<div class="box"><p class="lab">${SESSIONS.b.label}</p><div id="b"></div></div></div>
<div class="box"><p class="lab">${SESSIONS.viewer.label}</p><div id="viewer"></div></div>
</div></body></html>`

const procs = {}
const work = fs.mkdtempSync(path.join(os.tmpdir(), 'modboard-live-'))
const frames = path.join(work, 'frames')
fs.mkdirSync(frames)
const profile = path.join(work, 'chrome')
const chrome = spawn(CHROME, ['--headless=new', '--disable-gpu', '--hide-scrollbars', '--remote-debugging-port=0', `--user-data-dir=${profile}`, 'about:blank'])
let ok = false
try {
  project()
  mark(`demo project in ${PROJECT}: ${TASKS.length} tasks`)
  const [, port] = await started(chrome, /DevTools listening on ws:\/\/127\.0\.0\.1:(\d+)\//, 'Chrome')
  const page = await devtools(port)
  const js = async expression => (await page.send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true })).result.value
  await page.send('Emulation.setDeviceMetricsOverride', { width: W, height: H, deviceScaleFactor: 2, mobile: false })
  await page.send('Runtime.enable')
  // What a terminal sends back (cursor reports and the like) goes to its session.
  await page.send('Runtime.addBinding', { name: 'toSession' })
  page.on('Runtime.bindingCalled', ({ name, payload }) => {
    if (name !== 'toSession') return
    const [n, d] = JSON.parse(payload)
    procs[n]?.stdin.write(d)
  })
  const html = path.join(work, 'page.html')
  fs.writeFileSync(html, PAGE)
  await page.send('Page.enable')
  await page.send('Page.navigate', { url: `file://${html}` })
  for (let i = 0; !(await js('!!window.Terminal')); i++) {
    if (i > 100) throw new Error('xterm.js did not load (it comes from cdn.jsdelivr.net)')
    await sleep(100)
  }
  await js(`(() => {
    window.terms = {}
    for (const [name, s] of Object.entries(${JSON.stringify(SESSIONS)})) {
      const term = new Terminal({ cols: s.cols, rows: s.rows, fontFamily: 'Menlo, monospace', fontSize: 12, lineHeight: 1.0,
        theme: { background: '#0c0c0c', foreground: '#dcdcdc' }, allowProposedApi: true })
      term.open(document.getElementById(name))
      term.onData(d => window.toSession(JSON.stringify([name, d])))
      window.terms[name] = term
    }
  })()`)
  const clip = await js(`(() => { const r = document.getElementById('grid').getBoundingClientRect(); return { x: 0, y: 0, width: Math.ceil(r.width), height: Math.ceil(r.height), scale: 1 } })()`)

  const env = sessionEnv()
  const start = name => {
    const s = SESSIONS[name]
    const cmd = `stty cols ${s.cols} rows ${s.rows}; exec claude --plugin-dir '${ROOT}' ${ALLOW.map(a => `'${a}'`).join(' ')}`
    const p = spawn('python3', ['-c', 'import pty,sys; pty.spawn(sys.argv[1:])', 'sh', '-c', cmd], {
      cwd: PROJECT,
      env: { ...env, TERM: 'xterm-256color', COLORTERM: 'truecolor' },
      detached: true,
    })
    p.stdout.on('data', b => page.send('Runtime.evaluate', { expression: `window.terms[${JSON.stringify(name)}].write(Uint8Array.from(atob(${JSON.stringify(b.toString('base64'))}), c => c.charCodeAt(0)))` }).catch(() => {}))
    p.on('exit', code => mark(`${name} exited ${code}`))
    procs[name] = p
    mark(`started ${name}`)
  }
  const screen = name =>
    js(`(() => { const t = window.terms[${JSON.stringify(name)}], b = t.buffer.active
      return [...Array(t.rows).keys()].map(y => b.getLine(b.viewportY + y)?.translateToString(true) ?? '').join('\\n') })()`)
  const type = async (name, text) => {
    procs[name].stdin.write(text)
    await sleep(400)
    procs[name].stdin.write('\r')
  }

  // Every session idle, in order, so the board names them claude 1, 2, 3.
  start('viewer')
  await sleep(4_000)
  start('a')
  await sleep(2_500)
  start('b')

  // Wait until each one is at its prompt with its start-up notices gone, so
  // nothing but the board is recorded. A new folder first asks whether to
  // trust it: this one is ours, so yes.
  let calm = 0
  for (let i = 0; i < 300 && (calm < 20 || i < 30); i++) {
    await sleep(1000)
    let ready = true
    for (const n of Object.keys(SESSIONS)) {
      const text = await screen(n)
      if (/trust the files|trust this folder/i.test(text)) {
        procs[n].stdin.write('\r')
        ready = false
      } else if (!text.includes('❯') || /Not loaded|Rename it, then restart/.test(text)) ready = false
    }
    calm = ready ? calm + 1 : 0
    if (i % 10 === 0) mark(`waiting for every session to settle (${calm}/20)`)
  }
  if (calm < 20) {
    const { data } = await page.send('Page.captureScreenshot', { format: 'png', clip })
    fs.writeFileSync(path.join(frames, 'stuck.png'), Buffer.from(data, 'base64'))
    throw new Error('the sessions never settled; stuck.png shows where')
  }

  // Lossless frames, about four a second, named by when they were taken.
  let shooting = true
  const shoot = (async () => {
    while (shooting) {
      const at = Date.now() - t0
      try {
        const { data } = await page.send('Page.captureScreenshot', { format: 'png', clip })
        fs.writeFileSync(path.join(frames, `${String(at).padStart(7, '0')}.png`), Buffer.from(data, 'base64'))
      } catch {}
      await sleep(Math.max(0, 250 - (Date.now() - t0 - at)))
    }
  })()

  await sleep(1_000)
  await type('viewer', '/board')
  await sleep(6_000)
  const from = Date.now() - t0 - 1_500
  await type('a', SESSIONS.a.prompt)
  // A moment apart, so a claims first.
  await sleep(2_500)
  await type('b', SESSIONS.b.prompt)

  let doneAt = 0
  for (let i = 0; i < 360; i++) {
    await sleep(1000)
    const tasks = JSON.parse(board('view', '--json')).tasks ?? []
    const done = tasks.filter(t => t.status === 'done').length
    // Any notice in the recording (a usage limit, a warning) is worth knowing.
    for (const n of Object.keys(SESSIONS)) {
      const hit = (await screen(n)).match(/Not loaded[^\n]*|You've used[^\n]*|limit · resets[^\n]*/)
      if (hit) mark(`notice in ${n}: ${hit[0].trim()}`)
    }
    if (i % 10 === 0) mark(`${done}/${tasks.length} done`)
    if (tasks.length && done === tasks.length) {
      doneAt ||= Date.now()
      if (Date.now() - doneAt > 8_000) break
    }
  }
  shooting = false
  await shoot
  if (!doneAt) throw new Error('the agents did not finish every task in six minutes')
  const to = Date.now() - t0

  // The GIF: the frames from just before the prompts to the end, each shown
  // for as long as it was on screen.
  const shot = fs.readdirSync(frames).filter(f => f.endsWith('.png')).sort()
  const kept = shot.filter(f => +f.slice(0, 7) >= from && +f.slice(0, 7) <= to)
  const list = kept.map((f, i) => `file '${path.join(frames, f)}'\nduration ${((+(kept[i + 1] ?? f).slice(0, 7) - +f.slice(0, 7)) / 1000 || 0.25).toFixed(3)}`)
  list.push(`file '${path.join(frames, kept.at(-1))}'`)
  fs.writeFileSync(path.join(work, 'frames.txt'), list.join('\n') + '\n')
  const filter = `fps=8,scale=${WIDTH}:-1:flags=lanczos,split[a][b];[a]palettegen=max_colors=256:stats_mode=diff[p];[b][p]paletteuse=dither=bayer:bayer_scale=5:diff_mode=rectangle`
  execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'concat', '-safe', '0', '-i', path.join(work, 'frames.txt'), '-vf', filter, '-loop', '0', GIF], { stdio: 'inherit' })
  const secs = ((to - from) / 1000).toFixed(0)
  mark(`wrote docs/board-live.gif: ${secs} s, ${(fs.statSync(GIF).size / 1e6).toFixed(1)} MB, ${kept.length} frames`)
  ok = true
} catch (err) {
  console.error(`docs/live.mjs: ${err.message}`)
  process.exitCode = 1
} finally {
  for (const p of Object.values(procs)) {
    try {
      process.kill(-p.pid, 'SIGHUP')
    } catch {}
  }
  chrome.kill()
  await sleep(500)
  fs.rmSync(PROJECT, { recursive: true, force: true })
  if (KEEP || !ok) console.log(`frames kept in ${frames}`)
  else fs.rmSync(work, { recursive: true, force: true })
}
process.exit()

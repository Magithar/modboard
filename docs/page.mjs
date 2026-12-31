// Pictures of the board page for the README and docs/HOSTS.md: the same page
// the dashboard (board serve), Codex, Claude Desktop, Antigravity and the
// Claude desktop app's browser pane all draw.
//   node docs/page.mjs [page-wide] [page-panel] [page-blocks] [page-chat] [cli]
//
// Everything it shows is made up for the picture, the same story as the
// pane pictures (docs/pane.mjs): a board seeded in a temp folder, its own
// task.md and settings. Your board, blocks, city and alarms stay out of it.
// It drives headless Chrome over the DevTools protocol, so each picture is
// exactly as tall as the page, in the dark theme.

import { execFileSync, spawn } from 'node:child_process'
import fs from 'node:fs'
import http from 'node:http'
import os from 'node:os'
import path from 'node:path'
import readline from 'node:readline'
import { fileURLToPath } from 'node:url'

const DIR = path.dirname(fileURLToPath(import.meta.url))
const BIN = path.join(DIR, '..', 'bin', 'board.mjs')
const CHROME = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'

// What each picture is: its width, the blocks on it, and their sizes.
const SHOTS = {
  // The dashboard in a browser: three columns, To do across two.
  'page-wide': { width: 1280, blocks: ['clock', 'weather', 'todo', 'timer'], sizes: { todo: 2 } },
  // As an app's side panel shows it: two narrow columns.
  'page-panel': { width: 560, blocks: ['timer', 'weather', 'todo'], sizes: {} },
  // Edit pressed: the sheet that picks what shows, over the board. Only
  // the window's height, as you'd see it.
  'page-blocks': { width: 1000, height: 760, blocks: ['clock', 'weather', 'todo', 'branch', 'ci', 'limits'], sizes: {}, press: 'edit-btn' },
  // In a chat (Codex, Claude Desktop) it starts short: Needs you, Tasks, and
  // the button for the rest. A few tasks, so the whole of it fits a page.
  'page-chat': { width: 720, blocks: ['clock', 'weather', 'todo', 'timer'], sizes: {}, chat: true, tasks: ['Add a login page', 'Set up the database', 'Ghost task: settings screen', 'Add export to CSV', 'Mobile layout'] },
  // The same board in a terminal: what these commands print, word for word.
  // They print no colour, so there is none here.
  cli: {
    width: 720,
    blocks: ['branch', 'changes', 'tests'],
    sizes: {},
    tasks: ['Add a login page', 'Set up the database', 'Ghost task: settings screen', 'Add export to CSV', 'Benchmark the parser'],
    run: [['list'], ['claim', 'T-004'], ['blocks']],
  },
}
const PLACE = { name: 'Bengaluru', latitude: 12.97, longitude: 77.59 }

// Its last two items are on the board below, one of them done: the card counts
// them under its list instead of showing them.
const TASK_MD = `# Tasks

## P0
- [ ] Login loops on Safari after the token refresh #bug
- [ ] Board page goes blank when the server restarts #bug
- [ ] Ship the alarm block #feature

## P1
- [ ] Readme for board alarm #docs
- [ ] Cache the weather for an hour #perf
- [ ] Export the board to CSV #feature

## P2
- [ ] Bump the test runner #chore
- [ ] Dark mode for the docs site
- [ ] Mobile layout #feature
- [ ] Add a favicon #feature
`

// The board: who holds what, what was left partway, what is done. In order,
// so the IDs come out T-001, T-002, …
const SEED = [
  ['Add a login page', 'feature', { done: 'codex 1', note: 'VERIFIED: login e2e passes' }],
  ['Set up the database', 'feature', { claim: 'claude 4' }],
  ['Fix the signup form', 'bug', { done: 'claude 2', note: 'VERIFIED: npm test' }],
  ['Add a test script', 'feature', { done: 'claude 4', note: 'VERIFIED: npm test runs in CI' }],
  ['Ghost task: settings screen', 'feature', { claim: 'claude 1', check: 'npm test', handoff: "layout done in src/settings.tsx; saving isn't wired yet" }],
  ['Add dark mode', 'feature', { claim: 'codex 1' }],
  ['Review T-003: Cache API results', 'review', { claim: 'claude 2' }],
  ['Fix login redirect', 'bug', { claim: 'codex 1', in: 'app-login', handoff: 'redirect found in src/auth.ts; reads ?next= but never checks it' }],
  ['Add export to CSV', 'feature', {}],
  // Yours: the one with Done and Put back.
  ['Mobile layout', 'feature', { claim: 'you' }],
  ['Benchmark the parser', null, {}],
  ['Add a favicon', 'feature', { done: 'codex 1', note: 'VERIFIED: shows in Safari and Chrome' }],
]

// The project is a small git repo with two worktrees, so each handoff says
// where its work is: the branch, its commit, the files changed since, and
// the check that passed there. claude 1 was on settings in app-settings,
// codex 1 on login in app-login.
function project(root) {
  const git = (cwd, ...args) => execFileSync('git', ['-c', 'user.name=docs', '-c', 'user.email=docs@example.com', ...args], { cwd, stdio: 'pipe' })
  fs.mkdirSync(path.join(root, 'src'))
  fs.writeFileSync(path.join(root, 'src', 'settings.tsx'), 'export const Settings = () => null\n')
  fs.writeFileSync(path.join(root, 'src', 'auth.ts'), 'export const next = "/"\n')
  git(root, 'init', '-q', '-b', 'main')
  git(root, 'add', '-A')
  git(root, 'commit', '-q', '-m', 'start')
  git(root, 'worktree', 'add', '-q', '-b', 'login', path.join(root, '..', 'app-login'))
  git(root, 'checkout', '-q', '-b', 'settings')
}
// What each agent changed before handing off.
const PARTWAY = {
  'app-settings': { 'src/settings.tsx': 'export const Settings = () => <form />\n', 'src/settings.css': 'form { display: grid }\n' },
  'app-login': { 'src/auth.ts': 'export const next = new URL(location.href).searchParams.get("next")\n' },
}
function partway(dir) {
  for (const [file, text] of Object.entries(PARTWAY[path.basename(dir)] ?? {})) fs.writeFileSync(path.join(dir, file), text)
}

function seed(root, env, only) {
  const tasks = SEED.filter(([title]) => !only || only.includes(title))
  project(root)
  const board = (...args) => execFileSync(process.execPath, [BIN, ...args], { cwd: root, env, stdio: 'pipe' })
  // The same, run in another worktree, as an agent working there would.
  const boardIn = (dir, ...args) => execFileSync(process.execPath, [BIN, ...args], { cwd: path.join(root, '..', dir), env, stdio: 'pipe' })
  const agents = [...new Set(tasks.flatMap(([, , s]) => [s.claim, s.done].filter(a => a && a !== 'you')))]
  agents.forEach((a, i) => board('register', a, '--session', `docs-${i}`))
  tasks.forEach(([title, kind]) => board('add', title, ...(kind ? ['--label', `kind=${kind}`] : [])))
  tasks.forEach(([, , s], i) => {
    const id = `T-${String(i + 1).padStart(3, '0')}`
    const who = s.claim ?? s.done
    if (!who) return
    board('claim', id, '--as', who)
    const dir = s.in ?? 'app-settings'
    if (s.check) boardIn(dir, 'check', id, s.check, '--as', who, '--passed')
    if (s.handoff) {
      partway(path.join(root, '..', dir))
      boardIn(dir, 'release', id, '--as', who, '--handoff', s.handoff)
    }
    else if (s.done) board('done', id, '--as', who, '--note', s.note.replace(/^VERIFIED: /, ''))
  })
}

// One DevTools session: send(method, params) → result.
async function devtools(port) {
  const target = await (await fetch(`http://127.0.0.1:${port}/json/new?about:blank`, { method: 'PUT' })).json()
  const ws = new WebSocket(target.webSocketDebuggerUrl)
  await new Promise((resolve, reject) => ((ws.onopen = resolve), (ws.onerror = reject)))
  let n = 0
  const waiting = new Map()
  ws.onmessage = m => {
    const msg = JSON.parse(m.data)
    if (msg.id && waiting.has(msg.id)) {
      waiting.get(msg.id)(msg)
      waiting.delete(msg.id)
    }
  }
  const send = (method, params = {}) =>
    new Promise((resolve, reject) => {
      const id = ++n
      waiting.set(id, msg => (msg.error ? reject(new Error(`${method}: ${msg.error.message}`)) : resolve(msg.result)))
      ws.send(JSON.stringify({ id, method, params }))
    })
  return { send, close: () => ws.close() }
}

// What an app is to the board in a chat, as small as it gets: the real page
// from the real `board mcp`, in a frame as tall as the page asks for.
const FRAME = `<!doctype html><style>body{margin:0}iframe{display:block;border:0;width:100%;height:600px}</style><iframe src="/page"></iframe><script>
const frame = document.querySelector('iframe')
addEventListener('message', async ({ source, data }) => {
  if (source !== frame.contentWindow) return
  const answer = result => source.postMessage({ jsonrpc: '2.0', id: data.id, ...result }, '*')
  if (data.method === 'ui/initialize') answer({ result: { hostContext: { theme: 'dark', displayMode: 'inline' } } })
  if (data.method === 'ui/notifications/size-changed') frame.style.height = data.params.height + 'px'
  if (data.method === 'tools/call') answer(await (await fetch('/call', { method: 'POST', body: JSON.stringify(data.params) })).json())
})
</script>`
async function chatApp(cwd, env) {
  const board = spawn(process.execPath, [BIN, 'mcp'], { cwd, env, stdio: ['pipe', 'pipe', 'ignore'] })
  const waiting = new Map()
  readline.createInterface({ input: board.stdout }).on('line', line => {
    const { id, result, error } = JSON.parse(line)
    waiting.get(id)?.(error ? { error } : { result })
    waiting.delete(id)
  })
  let n = 0
  const ask = (method, params) =>
    new Promise(resolve => {
      waiting.set(++n, resolve)
      board.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', id: n, method, params })}\n`)
    })
  await ask('initialize', { protocolVersion: '2025-06-18', clientInfo: { name: 'docs', version: '1' }, capabilities: { extensions: { 'io.modelcontextprotocol/ui': { mimeTypes: ['text/html;profile=mcp-app'] } } } })
  const { result } = await ask('resources/list', {})
  const page = (await ask('resources/read', { uri: result.resources[0].uri })).result.contents[0].text
  const server = http.createServer(async (req, res) => {
    if (req.url !== '/call') return res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }).end(req.url === '/page' ? page : FRAME)
    let body = ''
    for await (const part of req) body += part
    res.end(JSON.stringify(await ask('tools/call', JSON.parse(body))))
  })
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
  return { url: `http://127.0.0.1:${server.address().port}/`, kill: () => (server.closeAllConnections(), server.close(), board.kill()) }
}

// The commands and their answers, as a terminal shows them.
function terminal(cwd, env, commands) {
  const esc = t => t.replace(/&/g, '&amp;').replace(/</g, '&lt;')
  const said = commands.map(args => `<i>$</i> <b>board ${esc(args.join(' '))}</b>\n${esc(execFileSync(process.execPath, [BIN, ...args], { cwd, env, encoding: 'utf8' }).trimEnd())}`)
  const html = `<!doctype html><meta charset="utf-8"><style>body{margin:0;background:#0c0c0c}pre{margin:0;padding:22px 26px;font:14px/21px Menlo,monospace;color:#d6d6d6;white-space:pre-wrap}i{font-style:normal;color:#8a8a8a}b{color:#fff}</style><pre>${said.join('\n\n')}</pre>`
  return { url: `data:text/html;charset=utf-8,${encodeURIComponent(html)}`, kill: () => {} }
}

const wait = ms => new Promise(r => setTimeout(r, ms))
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

if (!fs.existsSync(CHROME)) {
  console.log('no Chrome found: run board serve --open and screenshot it')
  process.exit(0)
}

const names = process.argv.slice(2).length ? process.argv.slice(2) : Object.keys(SHOTS)
const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'modboard-chrome-'))
const chrome = spawn(CHROME, ['--headless=new', '--disable-gpu', '--hide-scrollbars', '--remote-debugging-port=0', `--user-data-dir=${profile}`, 'about:blank'])
try {
  const [, port] = await started(chrome, /DevTools listening on ws:\/\/127\.0\.0\.1:(\d+)\//, 'Chrome')
  for (const name of names) {
    const shot = SHOTS[name]
    if (!shot) throw new Error(`no picture "${name}"; try ${Object.keys(SHOTS).join(', ')}`)
    // A short, fixed place, so the path reads like a project's.
    const root = '/tmp/code'
    fs.rmSync(root, { recursive: true, force: true })
    fs.mkdirSync(root, { recursive: true })
    const settings = path.join(root, 'cfg', 'settings.json')
    fs.mkdirSync(path.dirname(settings))
    // accessOff: Needs you would show this computer's own permissions.
    fs.writeFileSync(settings, JSON.stringify({ blocks: { enabled: shot.blocks, sizes: shot.sizes, accessOff: true }, weather: PLACE }))
    // The project, in a folder of its own; the board and settings beside it,
    // so they are no change of the project's.
    const app = path.join(root, 'app-settings')
    fs.mkdirSync(app)
    fs.writeFileSync(path.join(app, 'task.md'), TASK_MD)
    const env = { ...process.env, BOARD_DIR: path.join(root, 'board'), BOARD_SETTINGS_FILE: settings, BOARD_NO_RELOAD: '1', BOARD_AGENT: shot.run ? 'human' : 'you' }
    seed(app, env, shot.tasks)
    const server = shot.run ? terminal(app, env, shot.run) : shot.chat ? await chatApp(app, env) : spawn(process.execPath, [BIN, 'serve', '--port', '0'], { cwd: app, env })
    try {
      const [url] = server.url ? [server.url] : await started(server, /http:\/\/127\.0\.0\.1:\d+\//, 'board serve')
      const page = await devtools(port)
      await page.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: 'dark' }] })
      await page.send('Emulation.setDeviceMetricsOverride', { width: shot.width, height: 900, deviceScaleFactor: 2, mobile: false })
      await page.send('Page.enable')
      await page.send('Page.navigate', { url })
      // The board, the weather and the page's first draw.
      await wait(shot.run ? 300 : 5000)
      // An app's first answer can take longer: until the tasks are drawn.
      const there = async () => (await page.send('Runtime.evaluate', { expression: "!!document.querySelector('iframe').contentDocument.querySelector('.block')" })).result.value
      for (let n = 0; shot.chat && !(await there()); n++) {
        if (n === 40) throw new Error('the board never came')
        await wait(500)
      }
      await wait(shot.chat ? 1000 : 0)
      if (shot.press) {
        await page.send('Runtime.evaluate', { expression: `document.getElementById(${JSON.stringify(shot.press)}).click()` })
        await wait(800)
      }
      // In a chat, the frame has the height the page asked for.
      const tall = shot.run ? "document.querySelector('pre').offsetHeight" : shot.chat ? "document.querySelector('iframe').offsetHeight" : 'document.documentElement.scrollHeight'
      const { result } = await page.send('Runtime.evaluate', { expression: tall })
      await page.send('Emulation.setDeviceMetricsOverride', { width: shot.width, height: shot.height ?? result.value, deviceScaleFactor: 2, mobile: false })
      await wait(800)
      const { data } = await page.send('Page.captureScreenshot', { format: 'png' })
      fs.writeFileSync(path.join(DIR, `${name}.png`), Buffer.from(data, 'base64'))
      page.close()
      console.log(`wrote docs/${name}.png`)
    } finally {
      server.kill()
      fs.rmSync(root, { recursive: true, force: true })
    }
  }
} finally {
  chrome.kill()
  await wait(300)
  fs.rmSync(profile, { recursive: true, force: true })
}

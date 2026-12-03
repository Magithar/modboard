// board mcp and board serve pick up new code without a restart (lib/reload.mjs):
// a front process that stays, and a worker it starts again when the code
// changes. These never touch the real code: "changed" is a switch.

import { execFileSync, spawn } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { EventEmitter } from 'node:events'
import { PassThrough } from 'node:stream'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { fileURLToPath } from 'node:url'

import { RELOAD, codeStamp, frontMcp, frontServe, watcher } from '../lib/reload.mjs'

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..')
const BOARD = path.join(ROOT, 'bin', 'board.mjs')
const tmp = () => fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'reload-')))

test('the code stamp changes when a file changes, is added or is removed; changed() says so once', () => {
  const root = tmp()
  fs.mkdirSync(path.join(root, 'lib'))
  fs.writeFileSync(path.join(root, 'lib', 'a.mjs'), 'a')
  const first = codeStamp(root)
  const later = new Date(Date.now() + 5000)
  fs.utimesSync(path.join(root, 'lib', 'a.mjs'), later, later)
  assert.notEqual(codeStamp(root), first)
  const before = codeStamp(root)
  fs.writeFileSync(path.join(root, 'lib', 'notes.txt'), 'not code')
  assert.equal(codeStamp(root), before, 'only code counts')
  fs.writeFileSync(path.join(root, 'lib', 'b.mjs'), 'b')
  fs.utimesSync(path.join(root, 'lib', 'b.mjs'), new Date(0), new Date(0))
  assert.notEqual(codeStamp(root), before, 'a new file counts, however old')

  let stamp = 's1'
  let t = 0
  const w = watcher(root, { every: 1000, stamp: () => stamp, now: () => t })
  stamp = 's2'
  assert.equal(w.changed(), false, 'not looked again within a second')
  t = 1000
  assert.equal(w.changed(), true)
  t = 2000
  assert.equal(w.changed(), false, 'once per change')
})

// A project with a board, and a front for its board mcp whose "code changed"
// is a switch. Returns a way to send a request and wait for its answer.
function mcpFront(t) {
  const dir = tmp()
  const env = { ...process.env, BOARD_DIR: path.join(dir, '.modboard'), BOARD_SETTINGS_FILE: path.join(dir, 'settings.json'), BOARD_WORKER: '1', BOARD_WAIT_MS: '800' }
  delete env.BOARD_AGENT
  execFileSync(process.execPath, [BOARD, 'add', 'free task'], { cwd: dir, env: { ...env, BOARD_AGENT: 'human' }, stdio: 'pipe' })
  const workers = []
  const input = new PassThrough()
  const output = new PassThrough()
  const lines = []
  let wake = () => {}
  let buf = ''
  output.on('data', d => {
    buf += d
    let i
    while ((i = buf.indexOf('\n')) >= 0) {
      lines.push(JSON.parse(buf.slice(0, i)))
      buf = buf.slice(i + 1)
      wake()
    }
  })
  let changed = false
  let exited = null
  frontMcp({
    start: () => {
      const child = spawn(process.execPath, [BOARD, 'mcp'], { cwd: dir, env, stdio: ['pipe', 'pipe', 'ignore'] })
      workers.push(child)
      return child
    },
    watch: { changed: () => (changed ? ((changed = false), true) : false) },
    input,
    output,
    exit: code => (exited = code),
    say: () => {},
  })
  t.after(() => {
    input.end()
    for (const w of workers) w.kill()
  })
  const answer = async id => {
    for (;;) {
      const hit = lines.find(l => l.id === id)
      if (hit) return hit
      await new Promise(r => (wake = r))
    }
  }
  const ask = (id, method, params) => (input.write(JSON.stringify({ jsonrpc: '2.0', id, method, params }) + '\n'), answer(id))
  return { ask, input, lines, workers, change: () => (changed = true), exited: () => exited }
}

test('board mcp starts a fresh worker when the code changes, and the host never sees it go', async t => {
  const f = mcpFront(t)
  const hello = await f.ask(1, 'initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'codex-mcp-client', version: '1' } })
  assert.equal(hello.result.serverInfo.name, 'modboard')
  f.input.write(JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' }) + '\n')
  const before = await f.ask(2, 'tools/call', { name: 'board_view', arguments: {} })
  assert.ok(before.result.structuredContent.blocks.some(b => b.id === 'tasks'))
  assert.equal(f.workers.length, 1)

  f.change()
  const after = await f.ask(3, 'tools/call', { name: 'board_view', arguments: {} })
  assert.ok(after.result.structuredContent.blocks.some(b => b.id === 'tasks'), 'the fresh worker answers')
  assert.equal(f.workers.length, 2, 'a fresh worker')
  // The new worker was told who the host is, as the old one was: its own
  // hello's answer is never passed on.
  assert.deepEqual(f.lines.map(l => l.id), [1, 2, 3])
  await new Promise(r => (f.workers[0].exitCode !== null || f.workers[0].signalCode ? r() : f.workers[0].on('exit', r)))
})

test('a worker that stops by itself answers what it owed, and the next request starts another', async t => {
  const f = mcpFront(t)
  await f.ask(1, 'initialize', { protocolVersion: '2025-06-18', capabilities: {} })
  f.workers[0].kill()
  await new Promise(r => f.workers[0].on('exit', r))
  const next = await f.ask(2, 'tools/call', { name: 'board_view', arguments: {} })
  assert.ok(next.result.structuredContent.blocks.length)
  assert.equal(f.workers.length, 2)
})

test('a replaced worker that answers late is not passed on: the host hears each id once', () => {
  const workers = []
  const start = () => {
    const child = new EventEmitter()
    child.stdout = new PassThrough()
    child.stdin = new PassThrough()
    child.kill = () => {}
    workers.push(child)
    return child
  }
  const input = new PassThrough()
  const output = new PassThrough()
  const lines = []
  output.on('data', d => lines.push(...String(d).trim().split('\n').map(l => JSON.parse(l))))
  let changed = false
  frontMcp({ start, watch: { changed: () => (changed ? ((changed = false), true) : false) }, input, output, exit: () => {}, say: () => {} })
  const send = msg => input.write(JSON.stringify({ jsonrpc: '2.0', ...msg }) + '\n')
  return new Promise(resolve => setImmediate(resolve))
    .then(() => {
      send({ id: 5, method: 'tools/call', params: { name: 'board_changes', arguments: {} } })
      changed = true
      send({ id: 6, method: 'tools/call', params: { name: 'board_view', arguments: {} } })
      return new Promise(resolve => setImmediate(resolve))
    })
    .then(() => {
      assert.equal(workers.length, 2, 'a fresh worker')
      // The old worker's own answer to 5 arrives after the front answered it.
      workers[0].stdout.write(JSON.stringify({ jsonrpc: '2.0', id: 5, result: { content: [] } }) + '\n')
      workers[1].stdout.write(JSON.stringify({ jsonrpc: '2.0', id: 6, result: { content: [] } }) + '\n')
      return new Promise(resolve => setImmediate(resolve))
    })
    .then(() => {
      input.end()
      assert.deepEqual(lines.map(l => l.id), [5, 6])
      assert.deepEqual(lines[0].result.structuredContent.changed, ['reload'])
    })
})

test('board serve starts again when its worker asks (exit RELOAD), without --open; any other exit ends it', async () => {
  const dir = tmp()
  const runs = path.join(dir, 'runs')
  // A stand-in worker: asks for a reload once, then ends with 3.
  const bin = path.join(dir, 'worker.mjs')
  fs.writeFileSync(bin, `import fs from 'node:fs'
fs.appendFileSync(${JSON.stringify(runs)}, JSON.stringify({ argv: process.argv.slice(2), worker: process.env.BOARD_WORKER }) + '\\n')
process.exit(fs.readFileSync(${JSON.stringify(runs)}, 'utf8').trim().split('\\n').length === 1 ? ${RELOAD} : 3)
`)
  const code = await new Promise(resolve => frontServe({ bin, args: ['serve', '--open', '--port', '0'], exit: resolve }))
  assert.equal(code, 3)
  const seen = fs.readFileSync(runs, 'utf8').trim().split('\n').map(l => JSON.parse(l))
  assert.deepEqual(seen, [
    { argv: ['serve', '--open', '--port', '0'], worker: '1' },
    { argv: ['serve', '--port', '0'], worker: '1' },
  ])
})

// The widget nearly always has a board_changes wait open: it mustn't hold a
// reload off for ever. A reload answers it ("reload") and goes ahead.
test('an open board_changes wait never holds off a reload: the reload answers it', async t => {
  const f = mcpFront(t)
  const UI = { extensions: { 'io.modelcontextprotocol/ui': { mimeTypes: ['text/html;profile=mcp-app'] } } }
  await f.ask(1, 'initialize', { protocolVersion: '2025-06-18', capabilities: UI })
  f.input.write(JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' }) + '\n')
  const first = (await f.ask(2, 'tools/call', { name: 'board_changes', arguments: {} })).result
  assert.ok(first.structuredContent.stamp, 'a widget host is offered the wait')
  // A wait is open (it waits seconds) when the code changes and a press comes.
  const open = f.ask(3, 'tools/call', { name: 'board_changes', arguments: { since: first.structuredContent.stamp } })
  await new Promise(r => setTimeout(r, 200))
  f.change()
  const pressed = await f.ask(4, 'tools/call', { name: 'board_view', arguments: {} })
  assert.ok(pressed.result.structuredContent.blocks.length, 'the request is answered by a fresh worker')
  assert.equal(f.workers.length, 2, 'reloaded, though a wait was open')
  assert.deepEqual((await open).result.structuredContent.changed, ['reload'], 'the open wait was answered')
})

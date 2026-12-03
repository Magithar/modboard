// board mcp and board serve pick up new code without anyone restarting them.
//
// A host (Codex, Claude Desktop, Antigravity's panel) starts `board mcp` once
// and keeps it for as long as it runs, and Node reads code once, when a
// process starts: an update, or an edit here, would otherwise show only after
// the host was restarted. So each command runs as a small front process that
// stays and a worker (the same command, BOARD_WORKER=1) that does the work.
// When the board's code changes, the front starts a fresh worker:
//  - mcp: between requests, never during one. The front keeps the host's
//    pipe, and says hello to the new worker as the host did (initialize), so
//    the host sees one server that never went away;
//  - serve: the worker sees the change itself and exits with RELOAD; the front
//    starts it again on the same port.
// The front is kept small and plain: it is the one part that can't reload.

import { spawn } from 'node:child_process'
import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import readline from 'node:readline'

// The exit code a worker uses to ask for a fresh start.
export const RELOAD = 75

// When the board's code last changed: the newest file under bin/ and lib/,
// and how many there are (a file removed changes the count).
export function codeStamp(root) {
  let newest = 0
  let count = 0
  const walk = dir => {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      const p = path.join(dir, e.name)
      if (e.isDirectory()) walk(p)
      else if (/\.(mjs|js|json)$/.test(e.name)) {
        count++
        newest = Math.max(newest, fs.statSync(p).mtimeMs)
      }
    }
  }
  for (const d of ['bin', 'lib']) {
    try {
      walk(path.join(root, d))
    } catch {}
  }
  try {
    newest = Math.max(newest, fs.statSync(path.join(root, 'package.json')).mtimeMs)
  } catch {}
  return `${newest}:${count}`
}

// changed() → true once for each change to the code, looking at most every
// `every` ms (a host can call many times a second).
export function watcher(root, { every = 1000, stamp = () => codeStamp(root), now = Date.now } = {}) {
  let seen = stamp()
  let looked = now()
  return {
    changed() {
      if (now() - looked < every) return false
      looked = now()
      const s = stamp()
      if (s === seen) return false
      seen = s
      return true
    },
  }
}

const workerEnv = () => ({ ...process.env, BOARD_WORKER: '1' })

// The front of `board mcp`: the host's JSON-RPC lines go to the worker and
// its answers come back, one line each. start() → a worker process with piped
// stdin and stdout.
export function frontMcp({ start, watch, input = process.stdin, output = process.stdout, exit = code => process.exit(code), say = m => process.stderr.write(`board: ${m}\n`) }) {
  let worker = null
  let hello = null // the host's initialize, said again to each new worker
  let ready = null // and its notifications/initialized
  const pending = new Set() // ids of host requests the worker owes an answer
  // Of those, the widget's waits for a change (board_changes): one is nearly
  // always open, so they don't hold off a reload. A reload answers them
  // ("reload"), and the widget asks the new worker.
  const waits = new Set()
  const quiet = new Set() // ids of our own hellos, whose answers the host never asked for
  let n = 0
  let closing = false

  function open() {
    const child = start()
    const me = { child }
    readline.createInterface({ input: child.stdout }).on('line', line => {
      // One we replaced: what it owed was answered when it was replaced, so a
      // late answer of its own would reach the host twice.
      if (worker !== me) return
      let msg
      try {
        msg = JSON.parse(line)
      } catch {
        return
      }
      if (quiet.delete(msg.id)) return
      pending.delete(msg.id)
      waits.delete(msg.id)
      output.write(line + '\n')
    })
    child.on('exit', code => {
      if (worker !== me) return // one we replaced
      worker = null
      // It stopped by itself: what it owed is answered, so the host isn't left waiting.
      for (const id of pending) output.write(JSON.stringify({ jsonrpc: '2.0', id, error: { code: -32603, message: 'the board stopped; try again' } }) + '\n')
      pending.clear()
      waits.clear()
      if (closing) exit(0)
      else if (code) say(`the board stopped (exit ${code}); it starts again on the next request`)
    })
    child.stdin.on('error', () => {})
    worker = me
    if (hello) {
      const id = `reload-${++n}`
      quiet.add(id)
      child.stdin.write(JSON.stringify({ ...hello, id }) + '\n')
      if (ready) child.stdin.write(ready + '\n')
    }
    return me
  }

  function send(line) {
    let msg
    try {
      msg = JSON.parse(line)
    } catch {
      msg = null
    }
    const isRequest = msg && msg.id !== undefined && msg.id !== null && typeof msg.method === 'string'
    if (msg?.method === 'initialize') hello = msg
    if (msg?.method === 'notifications/initialized') ready = line
    // A new worker only between requests, and never for the hello itself.
    if (isRequest && msg.method !== 'initialize' && pending.size === waits.size && worker && watch.changed()) {
      for (const id of waits) {
        pending.delete(id)
        output.write(JSON.stringify({ jsonrpc: '2.0', id, result: { content: [{ type: 'text', text: 'the board reloaded' }], structuredContent: { changed: ['reload'] } } }) + '\n')
      }
      waits.clear()
      const old = worker.child
      worker = null
      old.stdin.end()
      old.kill()
      say('the board changed; reloaded')
    }
    if (!worker) open()
    if (isRequest) pending.add(msg.id)
    if (isRequest && msg.method === 'tools/call' && msg.params?.name === 'board_changes') waits.add(msg.id)
    worker.child.stdin.write(line + '\n')
  }

  open()
  readline.createInterface({ input, crlfDelay: Infinity }).on('line', line => line.trim() && send(line)).on('close', () => {
    closing = true
    if (!worker) return exit(0)
    worker.child.stdin.end()
  })
}

// Start `board <args>` as a worker, its stdio as given.
export const startWorker = (bin, args, stdio) => () => spawn(process.execPath, [bin, ...args], { stdio, env: workerEnv() })

// The front of `board serve`: runs the worker, and again whenever it exits
// with RELOAD; any other exit ends the front with the same code. --open only
// the first time: a reload keeps the browser tab that's there.
// The page's token is made here, once, and given to every worker: a tab
// opened before a reload still has the right one, so its buttons still work.
export function frontServe({ bin, args, exit = code => process.exit(code) }) {
  let child
  const token = crypto.randomBytes(24).toString('hex')
  const run = (argv, first) => {
    child = spawn(process.execPath, [bin, ...argv], { stdio: 'inherit', env: { ...workerEnv(), BOARD_PAGE_TOKEN: token } })
    child.on('exit', (code, signal) => {
      if (code === RELOAD) {
        process.stderr.write('board: the board changed; reloaded\n')
        return run(argv.filter(a => a !== '--open'), false)
      }
      exit(signal ? 1 : code ?? 0)
    })
  }
  for (const sig of ['SIGINT', 'SIGTERM']) process.on(sig, () => child?.kill(sig))
  run(args, true)
}

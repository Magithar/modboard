// The localhost dashboard (board serve): the board as a web page in your own
// browser, the same page Codex and Claude Desktop draw.
//
// Only this machine can reach it: it listens on 127.0.0.1, and a request
// whose Host isn't 127.0.0.1 or localhost on this port is refused, so a web
// page can't reach it through DNS rebinding. Reading is GET.
//
// Its buttons (add, claim, note, release, done, for the person) are one POST,
// /api/act, and only when all of these hold:
//   - it carries this run's token, which only the page this run served has
//     (another site can't read that page: there's no CORS, and the Host
//     check stops rebinding);
//   - it comes from this page's origin, as JSON, and is small;
//   - lib/board-actions.mjs and then the engine allow it.
// Without act (createBench(read)), the dashboard is read-only.

import crypto from 'node:crypto'
import fs from 'node:fs'
import http from 'node:http'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

import { safeBlock } from './block-data.mjs'

const PAGE = path.join(path.dirname(fileURLToPath(import.meta.url)), 'web', 'board.html')
const MAX_BODY = 4096

const HEADERS = {
  'cache-control': 'no-store',
  'x-content-type-options': 'nosniff',
  'referrer-policy': 'no-referrer',
}
const CSP = "default-src 'none'; script-src 'self' 'unsafe-inline'; style-src 'unsafe-inline'; connect-src 'self'; img-src 'self' data:; base-uri 'none'; form-action 'none'; frame-ancestors 'none'"

// The page, carrying this run's token for its buttons.
const pageWith = token =>
  fs.readFileSync(PAGE, 'utf8').replace('<meta charset="utf-8">', `<meta charset="utf-8">\n<meta name="modboard-token" content="${token}">`)

// A page's request the board can't use: a 400, said why.
const bad = () => {
  throw Object.assign(new Error('give a short text'), { code: 2 })
}
const same = (a, b) => typeof a === 'string' && a.length === b.length && crypto.timingSafeEqual(Buffer.from(a), Buffer.from(b))

// The request's body, at most MAX_BODY bytes; past that it is read to the
// end and dropped, so the answer (413) still reaches the page.
function body(req) {
  return new Promise((resolve, reject) => {
    let size = 0
    const chunks = []
    req.on('data', c => {
      size += c.length
      if (size <= MAX_BODY) chunks.push(c)
    })
    req.on('end', () => (size > MAX_BODY ? reject(Object.assign(new Error('too large'), { status: 413 })) : resolve(Buffer.concat(chunks).toString('utf8'))))
    req.on('error', reject)
  })
}

// read() → the blocks to show (lib/block-data.mjs), read fresh each request.
// act({ action, target, text }) → what it did; throws with the board's reason.
// token: the page's token, when it must outlive this process (lib/reload.mjs
// gives each fresh worker the same one, so a tab already open keeps working).
// resize(id, size): a card's width in columns (lib/ready-blocks.mjs setSize).
// look() → the colours, their look and the looks there are; setLook(name)
// picks one (lib/ready-blocks.mjs).
// alarms: { set, clear, take, timer, timerOff, timerTake } (lib/alarms.mjs,
// lib/timer.mjs), for the
// Clock and Timer blocks.
// sync: the doorbell (lib/sync.mjs createSync); with it, GET /api/changes
// tells an open page the moment the board, the alarms or the task file change.
export function createBench(read, { act, catalog, arrange, resize, look, setLook, place, alarms, sync, which, token: given } = {}) {
  const token = typeof given === 'string' && /^[0-9a-f]{48}$/.test(given) ? given : crypto.randomBytes(24).toString('hex')
  const blocks = async () => (await read()).map(b => safeBlock(b))
  const board = async () => ({ blocks: await blocks(), ...(catalog ? { catalog: catalog() } : {}), ...(look ? { look: look() } : {}) })

  // Whatever a request sets off, the bench answers it and keeps serving.
  const answer = async (req, res) => {
    const port = req.socket.localPort
    const host = req.headers.host ?? ''
    if (host !== `127.0.0.1:${port}` && host !== `localhost:${port}`) return send(res, 403, 'text/plain', 'not from this machine')
    let url
    try {
      url = new URL(req.url, `http://${host}`)
    } catch {
      return send(res, 400, 'text/plain', 'bad request')
    }

    // The page's writes: a task's button, the Blocks list, the weather's place
    // and the alarms (take answers with the one-offs due, for this page to ring).
    const writes = {
      '/api/act': act && { keys: ['action', 'target', 'text', 'accept', 'labels'], run: act },
      '/api/blocks': arrange && { keys: ['enabled'], run: args => (arrange(args.enabled), `showing ${args.enabled.filter(id => id !== 'tasks').length} blocks`) },
      // A card's width: { id, size } in columns, or size null for its usual one.
      '/api/size': resize && {
        keys: ['id', 'size'],
        run: args => {
          const r = resize(args.id, args.size ?? null)
          return r.size ? `${r.id} is ${r.size} wide` : `${r.id} is back to its usual size`
        },
      },
      '/api/look': setLook && { keys: ['look'], run: args => `look: ${setLook(args.look).look}` },
      '/api/weather': place && { keys: ['place', 'here', 'name'], run: args => place(args) },
      '/api/alarms': alarms && {
        keys: ['set', 'days', 'off', 'take', 'timer', 'note', 'timerTake', 'active', 'leave', 'ring', 'by', 'stop'],
        run: args => {
          const given = Object.keys(args).filter(k => k !== 'days' && k !== 'note' && k !== 'by')
          if (given.length !== 1 || (args.days !== undefined && given[0] !== 'set') || (args.note !== undefined && given[0] !== 'timer') || (args.by !== undefined && given[0] !== 'ring'))
            throw Object.assign(new Error('takes one of set, off, take, timer, active, leave, ring or stop; days only with set, note only with timer, by only with ring'), { code: 2 })
          // Which display the person is using, a ring this page saw, a stop.
          const word = v => typeof v === 'string' && v.length <= 80
          if (args.active !== undefined) return word(args.active) ? alarms.active(args.active) : bad()
          if (args.leave !== undefined) return word(args.leave) ? alarms.leave(args.leave) : bad()
          if (args.ring !== undefined) return word(args.ring) && word(args.by) ? alarms.ring(args.ring, args.by) : bad()
          if (args.stop !== undefined) return word(args.stop) ? alarms.stop(args.stop) : bad()
          // The timer that ran out: whether this page is the one to ring it.
          if (args.timerTake !== undefined) return alarms.timerTake(Number(args.timerTake))
          // The shared timer: minutes starts it, "off" stops it.
          if (args.timer !== undefined) {
            if (args.timer === 'off') return (alarms.timerOff(), 'timer stopped')
            const r = alarms.timer({ minutes: args.timer, note: typeof args.note === 'string' ? args.note : '' })
            return `timer set for ${r.timer.min} min`
          }
          if (args.take === true) return alarms.take()
          if (typeof args.set === 'string') {
            const r = alarms.set(args.set, args.days ?? null)
            return `alarm set for ${r.set}, ${r.on ?? 'every day'}`
          }
          if (typeof args.off === 'string') return args.off === 'all' ? (alarms.clear(), 'alarms off') : `alarm off for ${alarms.clear(args.off).off.join(', ')}`
          throw Object.assign(new Error('takes one of set, off or take'), { code: 2 })
        },
      },
    }
    const write = Object.hasOwn(writes, url.pathname) && writes[url.pathname]
    if (write) {
      if (req.method !== 'POST') return send(res, 405, 'text/plain', 'POST only', { allow: 'POST' })
      const origin = req.headers.origin
      if (origin !== undefined && origin !== `http://${host}`) return send(res, 403, 'text/plain', 'not from this page')
      if (!same(req.headers['x-modboard-token'], token)) return send(res, 403, 'text/plain', 'not from this page')
      if (!String(req.headers['content-type'] ?? '').startsWith('application/json')) return send(res, 415, 'text/plain', 'JSON only')
      let args
      try {
        args = JSON.parse(await body(req))
      } catch (err) {
        return send(res, err.status ?? 400, 'text/plain', err.status ? 'too large' : 'bad JSON')
      }
      if (!args || typeof args !== 'object' || Array.isArray(args)) return send(res, 400, 'text/plain', 'bad request')
      const extra = Object.keys(args).filter(k => !write.keys.includes(k))
      if (extra.length) return send(res, 400, 'text/plain', `takes ${write.keys.join(', ')} (got ${extra.join(', ')})`)
      try {
        const said = await write.run(args)
        return json(res, 200, { ok: true, said, ...(await board()) })
      } catch (err) {
        if (typeof err?.code !== 'number') throw err
        // The board said no: the page shows why, and the board as it is.
        return json(res, 409, { ok: false, said: err.message, ...(await board().catch(() => ({}))) })
      }
    }

    if (req.method !== 'GET') return send(res, 405, 'text/plain', 'read-only', { allow: 'GET' })
    if (url.pathname === '/') return send(res, 200, 'text/html; charset=utf-8', act ? pageWith(token) : fs.readFileSync(PAGE), { 'content-security-policy': CSP })
    // Which Board this is, for board open (lib/open.mjs).
    if (url.pathname === '/api/which' && which) return json(res, 200, { board: which })
    // Server-sent events: "change" with the parts that changed, so the page
    // reads the board again at once; "hello" first, saying whether the board
    // itself has a file to watch (if not, the page keeps polling it).
    // A comment every 20 s keeps the connection from being dropped as idle.
    if (url.pathname === '/api/changes') {
      if (!sync) return send(res, 404, 'text/plain', 'not found')
      res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-store', ...HEADERS })
      res.write(`retry: 3000\nevent: hello\ndata: ${JSON.stringify({ board: sync.watchesBoard() })}\n\n`)
      const stop = sync.listen(parts => res.write(`event: change\ndata: ${JSON.stringify(parts)}\n\n`))
      const alive = setInterval(() => res.write(': still here\n\n'), 20_000)
      // res, not req: req's close can come once the request is read, on some Node versions.
      res.on('close', () => (stop(), clearInterval(alive)))
      return
    }
    if (url.pathname === '/blocks.json') {
      try {
        // page: when the page last changed, so an open tab reloads to a new one.
        return json(res, 200, { ...(await board()), page: String(fs.statSync(PAGE, { throwIfNoEntry: false })?.mtimeMs ?? '') })
      } catch (err) {
        return json(res, 500, { error: String(err?.message ?? err) })
      }
    }
    return send(res, 404, 'text/plain', 'not found')
  }
  return http.createServer((req, res) =>
    answer(req, res).catch(err => (res.headersSent ? res.destroy() : send(res, 500, 'text/plain', String(err?.message ?? err)))),
  )
}

function send(res, status, type, body, extra = {}) {
  res.writeHead(status, { 'content-type': type, ...HEADERS, ...extra })
  res.end(body)
}
const json = (res, status, value) => send(res, status, 'application/json', JSON.stringify(value))

// Start listening on 127.0.0.1; resolves with the page's address.
export function listen(server, port) {
  return new Promise((resolve, reject) => {
    server.once('error', reject)
    server.listen(port, '127.0.0.1', () => resolve(`http://127.0.0.1:${server.address().port}/`))
  })
}

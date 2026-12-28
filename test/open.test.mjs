// board open: finds this project's Board, or starts one, and never opens
// another's. Real servers on free ports; a stand-in opener on PATH notes what
// a browser would have been given.

import { spawn, spawnSync } from 'node:child_process'
import fs from 'node:fs'
import http from 'node:http'
import net from 'node:net'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { test } from 'node:test'
import assert from 'node:assert/strict'

import { boardId, endWhenIdle, findOrStart, whoIsOn } from '../lib/open.mjs'
import { createBench, listen } from '../lib/serve.mjs'

const BIN = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'bin', 'board.mjs')
const freePort = () =>
  new Promise(done => {
    const s = net.createServer().listen(0, '127.0.0.1', () => {
      const { port } = s.address()
      s.close(() => done(port))
    })
  })
const portOf = url => Number(new URL(url).port)
const bench = async (t, which) => {
  const server = createBench(async () => [], { which })
  const url = await listen(server, 0)
  t.after(() => (server.closeAllConnections(), server.close()))
  return { server, port: portOf(url) }
}
const never = () => assert.fail('started a second one')

test('a Board says which it is; anything else on a port is not one, and nothing is nothing', async t => {
  const id = boardId('/a/.modboard', '/a', 'human')
  assert.match(id, /^[0-9a-f]{16}$/)
  assert.notEqual(id, boardId('/b/.modboard', '/b', 'human'))
  assert.notEqual(id, boardId('/a/.modboard', '/a', ''))
  assert.equal(await whoIsOn((await bench(t, id)).port), id)
  const other = http.createServer((_, res) => res.end('hello')).listen(0, '127.0.0.1')
  await new Promise(done => other.once('listening', done))
  t.after(() => (other.closeAllConnections(), other.close()))
  assert.equal(await whoIsOn(other.address().port), '')
  assert.equal(await whoIsOn(await freePort()), null)
})

test("this project's Board is opened where it runs, past another project's", async t => {
  const other = await bench(t, 'theirs')
  const mine = await bench(t, 'mine')
  assert.deepEqual(await findOrStart('mine', never, { ports: [other.port, mine.port] }), { url: `http://127.0.0.1:${mine.port}/`, started: false })
})

test('none running: one is started on a free port; one that ends at once is said, not waited for', async t => {
  const other = await bench(t, 'theirs')
  const port = await freePort()
  const start = p => {
    const server = createBench(async () => [], { which: 'mine' })
    void listen(server, p)
    t.after(() => (server.closeAllConnections(), server.close()))
    return { stopped: () => false }
  }
  assert.deepEqual(await findOrStart('mine', start, { ports: [other.port, port] }), { url: `http://127.0.0.1:${port}/`, started: true })
  await assert.rejects(findOrStart('x', () => ({ stopped: () => true }), { ports: [await freePort()] }), /did not start; board serve says why/)
  await assert.rejects(findOrStart('x', never, { ports: [other.port] }), /all in use/)
})

test('it ends once no page has been connected a while, not while one is', async () => {
  let open = 1
  let ended = 0
  const timer = endWhenIdle({ getConnections: done => done(null, open) }, 50 / 60_000, () => ended++, 10)
  await new Promise(done => setTimeout(done, 150))
  assert.equal(ended, 0)
  open = 0
  await new Promise(done => setTimeout(done, 200))
  clearInterval(timer)
  assert.ok(ended > 0)
})

test('serve --open on a Board already running opens it; without --open it says where it is', { skip: process.platform === 'win32' }, async t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'board-open-'))
  const seen = path.join(dir, 'opened')
  for (const name of ['open', 'xdg-open']) fs.writeFileSync(path.join(dir, name), `#!/bin/sh\necho "$1" >> '${seen}'\n`, { mode: 0o755 })
  const env = { ...process.env, PATH: `${dir}${path.delimiter}${process.env.PATH}`, BOARD_DIR: path.join(dir, '.modboard'), BOARD_SETTINGS_FILE: path.join(dir, 'settings.json') }
  delete env.BOARD_AGENT
  const port = String(await freePort())
  const run = (...args) => spawnSync(process.execPath, [BIN, 'serve', '--port', port, ...args], { cwd: dir, env, encoding: 'utf8', timeout: 20_000 })
  const first = spawn(process.execPath, [BIN, 'serve', '--port', port], { cwd: dir, env })
  t.after(() => first.kill())
  await new Promise(done => first.stdout.once('data', done))
  const again = run('--open')
  assert.equal(again.status, 0)
  assert.match(again.stdout, new RegExp(`already running at http://127\\.0\\.0\\.1:${port}/`))
  for (let i = 0; i < 50 && !fs.existsSync(seen); i++) await new Promise(done => setTimeout(done, 50))
  assert.equal(fs.readFileSync(seen, 'utf8').trim(), `http://127.0.0.1:${port}/`)
  const plain = run()
  assert.equal(plain.status, 2)
  assert.match(plain.stderr, /already running at .*board open opens it/)
})

test('open --print says the address and opens nothing', { skip: process.platform === 'win32' }, async t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'board-print-'))
  const seen = path.join(dir, 'opened')
  for (const name of ['open', 'xdg-open']) fs.writeFileSync(path.join(dir, name), `#!/bin/sh\necho "$1" >> '${seen}'\n`, { mode: 0o755 })
  // The one it starts ends soon after: it has no page to wait for.
  const env = { ...process.env, PATH: `${dir}${path.delimiter}${process.env.PATH}`, BOARD_DIR: path.join(dir, '.modboard'), BOARD_SETTINGS_FILE: path.join(dir, 'settings.json'), BOARD_IDLE_MINUTES: '0.01' }
  delete env.BOARD_AGENT
  const out = spawnSync(process.execPath, [BIN, 'open', '--print'], { cwd: dir, env, encoding: 'utf8', timeout: 30_000 })
  assert.equal(out.status, 0, out.stderr)
  assert.match(out.stdout, /^http:\/\/127\.0\.0\.1:\d+\/\n$/)
  assert.equal(fs.existsSync(seen), false)
})

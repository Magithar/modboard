// Sync (lib/sync.mjs): a change to the board, the alarms or the task file
// rings every listener, and board serve passes it to the page at once.

import fs from 'node:fs'
import http from 'node:http'
import os from 'node:os'
import path from 'node:path'
import { test } from 'node:test'
import assert from 'node:assert/strict'

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'board-sync-'))
process.env.BOARD_SETTINGS_FILE = path.join(dir, 'settings.json')
const { changed, createSync, stamp, waitForChange, watchPaths } = await import('../lib/sync.mjs')
const { createBench, listen } = await import('../lib/serve.mjs')
const { tasksBlock } = await import('../lib/block-data.mjs')

const wait = ms => new Promise(r => setTimeout(r, ms))

function project() {
  const root = fs.mkdtempSync(path.join(dir, 'p-'))
  fs.mkdirSync(path.join(root, '.modboard'))
  fs.writeFileSync(path.join(root, '.modboard', 'board.json'), '{"seq":1}')
  fs.writeFileSync(path.join(root, 'task.md'), '- [ ] one\n')
  return root
}

test('the files: the board, the alarms and the task file; none for a board kept in a storage block', () => {
  const root = project()
  const p = watchPaths({ boardDir: path.join(root, '.modboard'), root })
  assert.equal(p.board, path.join(root, '.modboard', 'board.json'))
  assert.equal(p.alarms, path.join(dir, 'alarms.json'))
  assert.equal(p.taskfile, path.join(root, 'task.md'))
  fs.writeFileSync(path.join(root, '.modboard', 'config.json'), '{"store":"supabase"}')
  assert.equal(watchPaths({ boardDir: path.join(root, '.modboard'), root }).board, null)
})

test('a stamp changes with each write, and says which part', () => {
  const root = project()
  const p = watchPaths({ boardDir: path.join(root, '.modboard'), root })
  const before = stamp(p)
  assert.equal(before.alarms, '-')
  fs.writeFileSync(p.board, '{"seq":2,"more":true}')
  assert.deepEqual(changed(before, stamp(p)), ['board'])
})

test('listeners hear each change, and the doorbell stops with the last one', async () => {
  const root = project()
  const sync = createSync(() => watchPaths({ boardDir: path.join(root, '.modboard'), root }), { every: 10 })
  const heard = []
  const stop = sync.listen(parts => heard.push(...parts))
  assert.equal(sync.watchesBoard(), true)
  fs.writeFileSync(path.join(root, 'task.md'), '- [ ] one\n- [ ] two\n')
  await wait(60)
  assert.deepEqual(heard, ['taskfile'])
  stop()
  fs.writeFileSync(path.join(root, 'task.md'), '- [ ] one\n')
  await wait(60)
  assert.deepEqual(heard, ['taskfile'])
})

test('board serve tells an open page the moment the board changes', async () => {
  const root = project()
  const sync = createSync(() => watchPaths({ boardDir: path.join(root, '.modboard'), root }), { every: 10 })
  const server = createBench(async () => [tasksBlock([])], { sync })
  const url = new URL(await listen(server, 0))
  const got = []
  const req = http.get({ host: url.hostname, port: url.port, path: '/api/changes', headers: { host: url.host } }, res => {
    assert.equal(res.headers['content-type'], 'text/event-stream')
    res.setEncoding('utf8')
    res.on('data', d => got.push(d))
  })
  await wait(60)
  fs.writeFileSync(path.join(root, '.modboard', 'board.json'), '{"seq":3,"changed":1}')
  await wait(60)
  req.destroy()
  server.close()
  const text = got.join('')
  assert.match(text, /event: hello\ndata: \{"board":true\}/)
  assert.match(text, /event: change\ndata: \["board"\]/)
})

test('a file that cannot be read counts as not there, and never stops the doorbell', async () => {
  // A file where a folder should be: stat says ENOTDIR.
  const file = path.join(dir, 'plain-file')
  fs.writeFileSync(file, 'x')
  const broken = { board: path.join(file, 'board.json'), alarms: null, taskfile: null }
  assert.deepEqual(stamp(broken), { board: '-', alarms: '', settings: '', taskfile: '' })
  const sync = createSync(() => broken, { every: 20 })
  const stop = sync.listen(() => {})
  await wait(80)
  stop()
  // Paths that can't be worked out at all leave nothing to watch.
  const none = createSync(() => {
    throw new Error('no root')
  })
  assert.equal(none.watchesBoard(), false)
})

test('a wait for a change ends at once when the host has gone', async () => {
  const gone = new AbortController()
  const paths = { board: null, alarms: null, taskfile: null }
  const started = Date.now()
  const waiting = waitForChange(paths, null, { waitMs: 10_000, lookMs: 20, signal: gone.signal })
  gone.abort()
  const r = await waiting
  assert.deepEqual(r.changed, [])
  assert.ok(Date.now() - started < 1000)
})

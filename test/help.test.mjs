// board help, and who a person is at a terminal: the first things a new user meets.

import { execFileSync, spawnSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { test } from 'node:test'
import assert from 'node:assert/strict'

import { HELPED, help } from '../lib/help.mjs'

const BOARD = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'bin', 'board.mjs')
const SOURCE = fs.readFileSync(BOARD, 'utf8')
function fresh() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'board-help-'))
  const env = { ...process.env, BOARD_DIR: path.join(dir, '.modboard') }
  for (const v of ['BOARD_AGENT', 'CODEX_THREAD_ID', 'CLAUDECODE', 'CURSOR_AGENT', 'GEMINI_CLI', 'OPENCODE', 'AGENT', 'AI_AGENT']) delete env[v]
  return { dir, env, run: (...args) => spawnSync(process.execPath, [BOARD, ...args], { cwd: dir, env, encoding: 'utf8', timeout: 20_000 }) }
}

test('board, board help and board --help list the commands, and are not an error', () => {
  const b = fresh()
  for (const args of [[], ['help'], ['--help'], ['-h']]) {
    const r = b.run(...args)
    assert.equal(r.status, 0, args.join(' '))
    assert.equal(r.stdout.trim(), help())
  }
  assert.equal(fs.existsSync(path.join(b.dir, '.modboard')), false)
})

test('a command says how to use it, and does nothing else', () => {
  const b = fresh()
  for (const args of [['claim', '--help'], ['claim', '-h'], ['claim', 'T-001', '--help'], ['help', 'claim']]) {
    const r = b.run(...args)
    assert.equal(r.status, 0, args.join(' '))
    assert.match(r.stdout, /^board claim <id> \| --next/)
  }
  // These two start a server otherwise.
  for (const cmd of ['serve', 'mcp', 'setup']) assert.equal(b.run(cmd, '--help').stdout.trim(), help(cmd))
})

test('an unknown command is named, and still an error', () => {
  const b = fresh()
  for (const args of [['foo'], ['help', 'foo'], ['toString']]) {
    const r = b.run(...args)
    assert.equal(r.status, 2)
    assert.match(r.stderr, new RegExp(`no command "${args.at(-1)}"; board help lists them`))
  }
})

test('--help after a bare -- is text, not a question', () => {
  const b = fresh()
  b.run('add', 'x')
  b.run('claim', 'T-001', '--as', 'a')
  assert.match(b.run('note', 'T-001', '--as', 'a', '--', '--help').stdout, /^noted on T-001/)
})

test('every command and flag a person can use is in the help', () => {
  const flags = new Function(`return ${/^const FLAGS = (\{[\s\S]*?^\})/m.exec(SOURCE)[1]}`)()
  const hidden = ['secret', 'limits', 'sync']
  // Between the apps showing the board: not for people.
  const internal = { alarm: ['take', 'active', 'leave', 'ring', 'by', 'stop'], timer: ['take'], weather: ['name'] }
  for (const [cmd, list] of Object.entries(flags)) {
    if (hidden.includes(cmd)) continue
    for (const f of list) if (!internal[cmd]?.includes(f)) assert.ok(help(cmd)?.includes(`--${f}`), `board help ${cmd} leaves out --${f}`)
  }
  const said = /\nconst commands = \{([\s\S]*?)\n\}\n/.exec(SOURCE)[1]
  const commands = [...said.matchAll(/^  (?:async )?'?([a-z][a-z-]*)'?(?:\(|:)/gm)].map(m => m[1]).filter(c => !hidden.includes(c))
  assert.deepEqual([...new Set(commands)].sort(), [...HELPED].sort())
})

test('a command that needs a task says how to use it when given none', () => {
  const b = fresh()
  for (const cmd of ['show', 'done', 'release']) {
    const r = b.run(cmd, '--as', 'x')
    assert.equal(r.status, 2, cmd)
    assert.match(r.stderr, new RegExp(`usage: board ${cmd} <id>`))
  }
})

test('with no name and no terminal, a claim is refused and says how to give one', () => {
  const b = fresh()
  b.run('add', 'x')
  const r = b.run('claim', 'T-001')
  assert.equal(r.status, 2)
  assert.match(r.stderr, /export BOARD_AGENT=<name>/)
})

// A terminal of its own, as a person has: python's pty, on macOS and Linux.
let python = process.platform !== 'win32'
try {
  execFileSync('python3', ['-c', 'import pty'], { stdio: 'ignore' })
} catch {
  python = false
}
test('a person at a terminal is human; an agent there must still say, and human is not claimed twice', { skip: !python }, () => {
  const b = fresh()
  const tty = (args, extra = {}) =>
    spawnSync('python3', ['-c', 'import pty,os,sys\ns=pty.spawn(sys.argv[1:])\nsys.exit(os.WEXITSTATUS(s))', process.execPath, BOARD, ...args], { cwd: b.dir, env: { ...b.env, ...extra }, encoding: 'utf8', timeout: 20_000 })
  // An empty board says how to begin, to a person; an agent or a script gets the answer alone.
  assert.match(tty(['list']).stdout, /no open tasks\)\s+add one: board add/)
  assert.equal(b.run('list').stdout.trim(), '(no open tasks)')
  assert.doesNotMatch(tty(['list'], { CLAUDECODE: '1' }).stdout, /add one/)
  // Until an agent has worked here, adding one says how to put one to work: to a person, not an agent or a script.
  assert.match(tty(['add', 'x']).stdout, /added ○ T-001  x\s+next, tell your agent: "take the next task on the board and do it"/)
  for (const r of [b.run('add', 'y'), tty(['add', 'z'], { CLAUDECODE: '1' })]) assert.doesNotMatch(r.stdout, /tell your agent/)
  assert.match(tty(['claim', 'T-001'], { CLAUDECODE: '1' }).stdout, /who are you/)
  // A person's claim has no time limit, unless they give one.
  assert.match(tty(['claim', 'T-001'], { BOARD_LEASE_MS: '1' }).stdout, /claimed T-001  x\s+it's yours until you finish it or give it back/)
  assert.match(tty(['show', 'T-001']).stdout, /claimed by you\s*$/m)
  assert.match(tty(['claim', 'T-002', '--lease', '1h']).stdout, /yours until \d.*renews it/)
  b.run('claim', 'T-003', '--as', 'codex 1')
  assert.doesNotMatch(tty(['add', 'w']).stdout, /tell your agent/)
  const again = tty(['claim', 'T-001'])
  assert.equal(again.status, 6)
  assert.match(again.stdout, /already claimed by you; it is still yours/)
  // "you" is only for the person reading: an agent, a script or JSON gets the name.
  assert.match(tty(['list']).stdout, /T-001  x  you\s/)
  assert.match(tty(['list', '--as', 'human']).stdout, /T-001  x  you\s/)
  for (const r of [b.run('list'), tty(['list'], { CLAUDECODE: '1' }), tty(['list'], { CODEX_THREAD_ID: 't1' }), tty(['list'], { BOARD_AGENT: 'codex 1' }), tty(['list', '--as', 'codex 1'])]) assert.match(r.stdout, /T-001  x  human\s/)
  assert.match(tty(['list', '--json']).stdout, /"owner": "human"/)
  assert.match(tty(['list']).stdout, /T-003  z  codex 1\s/)
  assert.match(tty(['remove', 'T-001']).stdout, /held by you; it can't be removed/)
  assert.match(tty(['release', 'T-002']).stdout, /released T-002; it's ready for anyone/)
  assert.match(tty(['done', 'T-001', '--note', 'looked']).stdout, /VERIFIED: looked/)
  assert.match(tty(['show', 'T-001']).stdout, /\] you: VERIFIED: looked/)
  assert.match(b.run('show', 'T-001').stdout, /\] human: VERIFIED: looked/)
})

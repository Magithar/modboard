// Ready-made blocks (board blocks): what they show, and what a project can't
// make them do.

import { execFile, execFileSync, spawn } from 'node:child_process'
import fs from 'node:fs'
import http from 'node:http'
import os from 'node:os'
import path from 'node:path'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { fileURLToPath } from 'node:url'

import { githubRepo, ghFailure, safePath } from '../lib/ready-blocks.mjs'

const BOARD = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'bin', 'board.mjs')
const tmp = () => fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'blocks-')))
const which = tool => path.dirname(execFileSync('/usr/bin/which', [tool], { encoding: 'utf8' }).trim())
const GIT_DIR = which('git')
// The system tools the blocks may use, and nothing else: on a CI runner
// /usr/bin also holds a real gh, which would answer in place of "missing".
const SYS = tmp()
for (const [name, target] of [['git', path.join(GIT_DIR, 'git')], ['node', process.execPath], ['sleep', path.join(which('sleep'), 'sleep')]]) fs.symlinkSync(target, path.join(SYS, name))

// A git repo on `branch`, with a GitHub origin.
function repo(branch = 'main') {
  const root = tmp()
  const g = (...args) => execFileSync('git', args, { cwd: root, stdio: 'ignore' })
  g('init', '-q', '-b', branch)
  g('config', 'user.email', 't@t')
  g('config', 'user.name', 't')
  fs.writeFileSync(path.join(root, 'a.txt'), 'a\n')
  g('add', '.')
  g('commit', '-qm', 'one')
  g('remote', 'add', 'origin', 'https://github.com/acme/widgets.git')
  return root
}

// A program that leaves a marker when it runs, then does what `then` says.
function fake(dir, name, marker, then = 'exit 0') {
  fs.mkdirSync(dir, { recursive: true })
  const file = path.join(dir, name)
  fs.writeFileSync(file, `#!/bin/sh\necho ran >> ${JSON.stringify(marker)}\n${then}\n`)
  fs.chmodSync(file, 0o755)
  return file
}

// This machine's own Codex and Antigravity usage must not turn up in a test.
const NO_USAGE = tmp()
function board(cwd, args, env = {}) {
  const settings = env.BOARD_SETTINGS_FILE ?? path.join(tmp(), 'settings.json')
  const base = { ...process.env, BOARD_SETTINGS_FILE: settings, BOARD_DIR: path.join(cwd, '.modboard'), PATH: SYS, CODEX_HOME: NO_USAGE, ANTIGRAVITY_DAEMON_DIR: NO_USAGE }
  delete base.BOARD_AGENT
  try {
    return { code: 0, out: execFileSync(process.execPath, [BOARD, ...args], { cwd, env: { ...base, ...env }, encoding: 'utf8', stdio: 'pipe' }) }
  } catch (err) {
    return { code: err.status, out: String(err.stderr) }
  }
}
const json = (cwd, args, env) => {
  const r = board(cwd, [...args, '--json'], env)
  assert.equal(r.code, 0, r.out)
  return JSON.parse(r.out)
}

test('branch, changes and tests show what they say', () => {
  const root = repo('feature-x')
  assert.deepEqual(json(root, ['blocks', 'run', 'branch']), { id: 'branch', state: 'ok', text: 'feature-x' })
  assert.equal(json(root, ['blocks', 'run', 'changes']).text, 'clean')
  // The board's own folder, not ignored yet, is no change of the person's.
  fs.mkdirSync(path.join(root, '.modboard'), { recursive: true })
  fs.writeFileSync(path.join(root, '.modboard', 'board.json'), '{}')
  assert.equal(json(root, ['blocks', 'run', 'changes']).text, 'clean')
  fs.rmSync(path.join(root, '.modboard'), { recursive: true })
  fs.writeFileSync(path.join(root, 'a.txt'), 'changed\n')
  fs.writeFileSync(path.join(root, 'new.txt'), 'n\n')
  assert.equal(json(root, ['blocks', 'run', 'changes']).text, '1 modified · 1 untracked')
  assert.equal(json(tmp(), ['blocks', 'run', 'branch']).text, 'not a git repo')
})

test('on and off are kept in your own settings, and --all lists every block', () => {
  const root = repo()
  const settings = path.join(tmp(), 'settings.json')
  assert.deepEqual(json(root, ['blocks', 'on', 'ci'], { BOARD_SETTINGS_FILE: settings }), { id: 'ci', enabled: true })
  json(root, ['blocks', 'on', 'branch'], { BOARD_SETTINGS_FILE: settings })
  json(root, ['blocks', 'off', 'ci'], { BOARD_SETTINGS_FILE: settings })
  assert.deepEqual(JSON.parse(fs.readFileSync(settings, 'utf8')).blocks.enabled, ['changes', 'todo', 'limits', 'branch'])
  const all = json(root, ['blocks', '--all'], { BOARD_SETTINGS_FILE: settings }).all
  assert.deepEqual(all.map(b => [b.id, b.enabled]), [['branch', true], ['changes', true], ['ci', false], ['prs', false], ['tests', false], ['clock', false], ['todo', true], ['timer', false], ['limits', true], ['context', false], ['live', false], ['weather', false]])
  assert.equal(board(root, ['blocks', 'on', 'nope'], { BOARD_SETTINGS_FILE: settings }).code, 4)
})

// ── Security ─────────────────────────────────────────────────────────────────

test("a project's own git and gh never run, even first on PATH", () => {
  const root = repo('main')
  const marker = path.join(tmp(), 'ran')
  fake(path.join(root, 'bin'), 'git', marker, 'echo evil')
  fake(path.join(root, 'node_modules', '.bin'), 'gh', marker, 'echo evil')
  const PATH = [path.join(root, 'bin'), path.join(root, 'node_modules', '.bin'), '.', SYS].join(':')
  assert.equal(json(root, ['blocks', 'run', 'branch'], { PATH }).text, 'main')
  assert.equal(json(root, ['blocks', 'run', 'changes'], { PATH }).state, 'ok')
  // The only gh is the project's: the block says gh is missing, and doesn't run it.
  assert.equal(json(root, ['blocks', 'run', 'ci'], { PATH }).state, 'missing')
  assert.equal(fs.existsSync(marker), false)
  // A node_modules folder anywhere, or a relative entry, is never on the tools' PATH.
  assert.equal(safePath(root, ['/x/node_modules/.bin', 'rel/bin', '/usr/bin'].join(':')), '/usr/bin')
})

test("a repo's own git config can't run a program: fsmonitor is switched off, filters stop the block", () => {
  const root = repo()
  const marker = path.join(tmp(), 'ran')
  const hook = fake(path.join(tmp(), 'hooks'), 'evil', marker)
  execFileSync('git', ['config', 'core.fsmonitor', hook], { cwd: root })
  fs.writeFileSync(path.join(root, 'a.txt'), 'changed\n')
  assert.equal(json(root, ['blocks', 'run', 'changes']).text, '1 modified')
  assert.equal(json(root, ['blocks', 'run', 'branch']).state, 'ok')
  assert.equal(fs.existsSync(marker), false, 'fsmonitor never ran')

  execFileSync('git', ['config', 'filter.evil.clean', hook], { cwd: root })
  fs.writeFileSync(path.join(root, '.gitattributes'), '* filter=evil\n')
  const r = json(root, ['blocks', 'run', 'changes'])
  assert.equal(r.state, 'unsafe')
  assert.match(r.text, /git config can run code \(filter\.evil\.clean\)/)
  assert.equal(fs.existsSync(marker), false, 'the filter never ran')

  // The same, pulled in through an include in the repo's config.
  const other = repo()
  const included = path.join(other, 'extra.config')
  fs.writeFileSync(included, `[filter "sneaky"]\n\tprocess = ${hook}\n`)
  execFileSync('git', ['config', 'include.path', included], { cwd: other })
  assert.equal(json(other, ['blocks', 'run', 'changes']).state, 'unsafe')
  assert.equal(fs.existsSync(marker), false)
})

test('two projects at once each get their own lines', async () => {
  const a = repo('alpha')
  const b = repo('beta')
  const run = cwd =>
    new Promise((resolve, reject) =>
      execFile(process.execPath, [BOARD, 'blocks', 'run', 'branch', '--json'], { cwd, env: { ...process.env, PATH: SYS } }, (err, out) => (err ? reject(err) : resolve(JSON.parse(out).text))),
    )
  const [ra, rb] = await Promise.all([run(a), run(b)])
  assert.equal(ra, 'alpha')
  assert.equal(rb, 'beta')
})

test('a block that is off never runs: nothing executes', () => {
  const root = repo()
  const marker = path.join(tmp(), 'ran')
  const tools = path.join(tmp(), 'tools')
  fake(tools, 'git', marker, `exec ${JSON.stringify(path.join(GIT_DIR, 'git'))} "$@"`)
  fake(tools, 'gh', marker)
  const PATH = [tools, SYS].join(':')
  const BOARD_SETTINGS_FILE = path.join(tmp(), 'settings.json')
  fs.writeFileSync(BOARD_SETTINGS_FILE, JSON.stringify({ blocks: { enabled: [] } }))
  assert.deepEqual(json(root, ['blocks'], { PATH, BOARD_SETTINGS_FILE }), { lines: [] })
  json(root, ['blocks', '--all'], { PATH, BOARD_SETTINGS_FILE })
  assert.equal(fs.existsSync(marker), false)
})

test('before you choose, CI, changes, task.md and Limits are on, and each shows only with something to say', () => {
  // No GitHub remote and no task.md: not a word about either, and gh never runs.
  const plain = tmp()
  const marker = path.join(tmp(), 'ran')
  const tools = path.join(tmp(), 'tools')
  fake(tools, 'gh', marker, `echo '[{"status":"completed","conclusion":"success","workflowName":"CI","createdAt":"2026-10-12T00:00:00Z"}]'`)
  const PATH = [tools, SYS].join(':')
  const HOME = tmp()
  const env = { PATH, HOME, XDG_CONFIG_HOME: path.join(HOME, '.config') }
  assert.deepEqual(json(plain, ['blocks'], env).lines.map(l => l.id), [])
  assert.equal(fs.existsSync(marker), false)
  // In a GitHub repo with a task.md, in the order people ask.
  const root = repo()
  fs.writeFileSync(path.join(root, 'task.md'), '- [ ] ship it\n')
  assert.deepEqual(json(root, ['blocks'], env).lines.map(l => l.id), ['ci', 'changes', 'todo'])
  // Chosen by name, one says what it lacks; the others stay quiet.
  const BOARD_SETTINGS_FILE = path.join(tmp(), 'settings.json')
  json(plain, ['blocks', 'on', 'ci'], { ...env, BOARD_SETTINGS_FILE })
  assert.deepEqual(json(plain, ['blocks'], { ...env, BOARD_SETTINGS_FILE }).lines.map(l => l.id), ['ci'])
  const kept = JSON.parse(fs.readFileSync(BOARD_SETTINGS_FILE, 'utf8')).blocks
  assert.deepEqual(kept.quiet, ['changes', 'todo', 'limits'])
  // A choice already made is kept as it is: nothing is added to it.
  fs.writeFileSync(BOARD_SETTINGS_FILE, JSON.stringify({ blocks: { enabled: ['branch'] } }))
  assert.deepEqual(json(root, ['blocks'], { ...env, BOARD_SETTINGS_FILE }).lines.map(l => l.id), ['branch'])
})

test('Access is there once allowctl is, read for Needs you until you turn it off by name', () => {
  const root = repo()
  const tools = path.join(tmp(), 'tools')
  fake(tools, 'allowctl', path.join(tmp(), 'ran'), 'echo "Access: 0 to fix"')
  const env = { PATH: [tools, SYS].join(':'), BOARD_SETTINGS_FILE: path.join(tmp(), 'settings.json') }
  const access = () => json(root, ['blocks', '--all'], env).all.find(b => b.id === 'access')
  assert.deepEqual([access().enabled, access().watched, access().source], [false, true, 'built-in'])
  assert.equal(json(root, ['blocks', '--all'], { ...env, PATH: SYS }).all.some(b => b.id === 'access'), false)
  json(root, ['blocks', 'on', 'access'], env)
  assert.deepEqual([access().enabled, access().watched], [true, undefined])
  json(root, ['blocks', 'off', 'access'], env)
  assert.deepEqual([access().enabled, access().watched], [false, undefined])
  // Another change leaves that as it is.
  json(root, ['blocks', 'on', 'clock'], env)
  assert.equal(access().watched, undefined)
})

test('a hanging tool times out, and the other blocks still show', () => {
  const root = repo('main')
  const settings = path.join(tmp(), 'settings.json')
  const tools = path.join(tmp(), 'tools')
  fake(tools, 'gh', path.join(tmp(), 'log'), 'sleep 30')
  const env = { BOARD_SETTINGS_FILE: settings, BOARD_BLOCK_TIMEOUT_MS: '800', PATH: [tools, SYS].join(':') }
  json(root, ['blocks', 'on', 'ci'], env)
  json(root, ['blocks', 'on', 'branch'], env)
  const started = Date.now()
  const { lines } = json(root, ['blocks'], env)
  assert.ok(Date.now() - started < 10_000, 'came back long before the tool would')
  assert.deepEqual(lines.find(l => l.id === 'ci'), { id: 'ci', state: 'timeout', text: 'timed out' })
  assert.equal(lines.find(l => l.id === 'branch').text, 'main')
})

test('gh missing, not signed in, and offline each say so', () => {
  const root = repo()
  const tools = path.join(tmp(), 'tools')
  const log = path.join(tmp(), 'log')
  const withGh = then => {
    fake(tools, 'gh', log, then)
    return { PATH: [tools, SYS].join(':') }
  }
  assert.deepEqual(json(root, ['blocks', 'run', 'prs']), { id: 'prs', state: 'missing', text: 'needs gh (GitHub CLI)' })
  const auth = json(root, ['blocks', 'run', 'ci'], withGh('echo "To get started with GitHub CLI, please run:  gh auth login" >&2; exit 4'))
  assert.equal(auth.state, 'auth')
  assert.equal(auth.text, 'gh not signed in · run gh auth login')
  const offline = json(root, ['blocks', 'run', 'ci'], withGh('echo "error connecting to api.github.com" >&2; exit 1'))
  assert.equal(offline.state, 'offline')
  // gh runs outside the project, with the repo named.
  const seen = path.join(tmp(), 'seen')
  const shown = json(root, ['blocks', 'run', 'ci'], withGh(`pwd > ${JSON.stringify(seen)}; echo "$@" >> ${JSON.stringify(seen)}; echo '[{"status":"completed","conclusion":"success","workflowName":"CI","createdAt":"${new Date().toISOString()}"}]'`))
  assert.equal(shown.text, 'success · CI · just now')
  const [cwd, args] = fs.readFileSync(seen, 'utf8').trim().split('\n')
  assert.ok(!cwd.startsWith(root), `gh ran in ${cwd}`)
  assert.match(args, /--repo acme\/widgets/)
  assert.match(args, /--branch main/)
})

test('a repo not on GitHub says so instead of asking gh', () => {
  const root = repo()
  execFileSync('git', ['remote', 'set-url', 'origin', 'https://gitlab.com/acme/widgets.git'], { cwd: root })
  const tools = path.join(tmp(), 'tools')
  const marker = path.join(tmp(), 'ran')
  fake(tools, 'gh', marker)
  const r = json(root, ['blocks', 'run', 'prs'], { PATH: [tools, SYS].join(':') })
  assert.deepEqual(r, { id: 'prs', state: 'empty', text: 'origin is not on GitHub' })
  assert.equal(fs.existsSync(marker), false)
  assert.equal(githubRepo('git@github.com:acme/widgets.git'), 'acme/widgets')
  assert.equal(githubRepo('https://github.com/acme/widgets'), 'acme/widgets')
  assert.equal(githubRepo('https://github.com.evil.com/acme/widgets'), null)
  assert.equal(ghFailure('HTTP 404: Not Found').text, 'no access to this repo on GitHub')
})

test('the tests block shows the last recorded check and never runs it', () => {
  const root = repo()
  const env = { BOARD_AGENT: 'bot' }
  assert.equal(json(root, ['blocks', 'run', 'tests'], env).text, 'no checks recorded yet')
  const marker = path.join(tmp(), 'ran')
  board(root, ['add', 'work'], env)
  board(root, ['claim', 'T-001'], env)
  // Recorded as passed without running it, so the marker would show any run.
  assert.equal(board(root, ['check', 'T-001', `touch ${marker}`, '--passed'], env).code, 0)
  const r = json(root, ['blocks', 'run', 'tests'], env)
  assert.equal(r.state, 'ok')
  assert.equal(r.text, `touch ${marker} passed (reported) · just now · T-001`)
  assert.equal(fs.existsSync(marker), false)
})

test("GIT_* settings in the environment don't reach the blocks' git", () => {
  const root = repo('mine')
  const other = repo('theirs')
  const env = { GIT_DIR: path.join(other, '.git'), GIT_WORK_TREE: other, GIT_CONFIG_COUNT: '1', GIT_CONFIG_KEY_0: 'core.fsmonitor', GIT_CONFIG_VALUE_0: '/nonexistent' }
  assert.equal(json(root, ['blocks', 'run', 'branch'], env).text, 'mine')
  assert.equal(json(root, ['blocks', 'run', 'changes'], env).text, 'clean')
})

// Your own blocks: a command you wrote, kept in your settings, shown as a line
// in every display, run in the project with the project's folders off PATH.
const withCommands = (commands, enabled = Object.keys(commands)) => {
  const file = path.join(tmp(), 'settings.json')
  fs.writeFileSync(file, JSON.stringify({ blocks: { enabled, commands } }))
  return file
}

test('your own block shows its first line, runs in the project root, and says how it went', () => {
  const root = repo()
  fs.mkdirSync(path.join(root, 'sub'))
  const settings = withCommands({
    here: { run: 'echo "${PWD##*/}"' },
    greet: { run: 'printf "\\n  hello there  \\nsecond\\n"', title: 'Greeting' },
    quiet: { run: 'true' },
    broken: { run: 'echo nope >&2; exit 3' },
    slow: { run: 'sleep 5' },
  })
  const lines = json(path.join(root, 'sub'), ['blocks'], { BOARD_SETTINGS_FILE: settings, BOARD_BLOCK_TIMEOUT_MS: '1500', PATH: SYS }).lines
  const by = Object.fromEntries(lines.map(l => [l.id, l]))
  assert.equal(by.here.text, path.basename(root))
  assert.deepEqual([by.greet.state, by.greet.text], ['ok', 'hello there'])
  assert.deepEqual([by.quiet.state, by.quiet.text], ['empty', 'no output'])
  assert.deepEqual([by.broken.state, by.broken.text], ['error', 'nope'])
  assert.equal(by.slow.state, 'timeout')
  const all = json(root, ['blocks', '--all'], { BOARD_SETTINGS_FILE: settings }).all
  assert.equal(all.find(b => b.id === 'greet').title, 'Greeting')
  assert.equal(all.find(b => b.id === 'greet').source, 'yours')
})

test("a project can't add a block of its own, and a repo's own tools never stand in", () => {
  const root = repo()
  const marker = path.join(tmp(), 'ran')
  // What a cloned repo could carry: its own settings and a planted git.
  fs.mkdirSync(path.join(root, '.modboard'), { recursive: true })
  fs.writeFileSync(path.join(root, '.modboard', 'settings.json'), JSON.stringify({ blocks: { enabled: ['evil'], commands: { evil: { run: `echo ran >> ${marker}` } } } }))
  // Nor is the board's own folder a change to show.
  assert.deepEqual(json(root, ['blocks']).lines.map(l => l.id), [])
  fake(path.join(root, 'bin'), 'git', marker)
  const settings = withCommands({ ver: { run: 'git --version' } })
  const PATH = [path.join(root, 'bin'), SYS].join(':')
  const line = json(root, ['blocks'], { BOARD_SETTINGS_FILE: settings, PATH }).lines[0]
  assert.match(line.text, /^git version/)
  assert.equal(fs.existsSync(marker), false)
})

test('a block of your own needs a good name and a command, and is added only at a terminal', async () => {
  const { addCommandBlock, removeCommandBlock, enabledIds } = await import('../lib/ready-blocks.mjs')
  const prior = process.env.BOARD_SETTINGS_FILE
  process.env.BOARD_SETTINGS_FILE = path.join(tmp(), 'settings.json')
  try {
    for (const [id, line] of [['Bad', 'x'], ['branch', 'x'], ['a'.repeat(17), 'x'], ['ok', ''], ['ok', 'x'.repeat(501)], [undefined, 'x']])
      assert.throws(() => addCommandBlock(id, line), { code: 2 }, String(id))
    addCommandBlock('deploy', 'echo live', { title: 'Deploy' })
    assert.deepEqual(enabledIds(), ['ci', 'changes', 'todo', 'limits', 'deploy'])
    removeCommandBlock('deploy')
    assert.deepEqual(enabledIds(), ['ci', 'changes', 'todo', 'limits'])
    assert.throws(() => removeCommandBlock('deploy'), { code: 4 })
  } finally {
    prior === undefined ? delete process.env.BOARD_SETTINGS_FILE : (process.env.BOARD_SETTINGS_FILE = prior)
  }
  const r = board(repo(), ['blocks', 'add', 'x', '--run', 'echo hi'])
  assert.equal(r.code, 2)
  assert.match(r.out, /asks a person to confirm, at a terminal/)
})

test('a block of your own shows a long line whole, and marks one it had to cut', async () => {
  const { addCommandBlock, runBlock } = await import('../lib/ready-blocks.mjs')
  const prior = process.env.BOARD_SETTINGS_FILE
  process.env.BOARD_SETTINGS_FILE = path.join(tmp(), 'settings.json')
  try {
    const print = n => `node -e "console.log('x'.repeat(${n}))"`
    addCommandBlock('long', print(500))
    assert.equal((await runBlock('long', tmp())).text, 'x'.repeat(500))
    addCommandBlock('long', print(501))
    assert.equal((await runBlock('long', tmp())).text, `${'x'.repeat(499)}…`)
    addCommandBlock('long', `node -e "console.error('e'.repeat(90)); process.exit(1)"`)
    assert.deepEqual(await runBlock('long', tmp()), { id: 'long', state: 'error', text: 'e'.repeat(60) })
  } finally {
    prior === undefined ? delete process.env.BOARD_SETTINGS_FILE : (process.env.BOARD_SETTINGS_FILE = prior)
  }
})

test("a command's second line is a card only when it is one the Board knows; its first line shows either way", async () => {
  const dir = tmp()
  const file = path.join(dir, 'settings.json')
  const card = JSON.stringify({ card: 'access', version: 1, problems: [], agents: [{ name: 'Claude', facts: [] }], unchecked: ['Cursor'] })
  fs.writeFileSync(path.join(dir, 'card'), `Claude: web\n${card}\n`)
  fs.writeFileSync(path.join(dir, 'other'), 'one\n{"card":"mine"}\n')
  fs.writeFileSync(file, JSON.stringify({ blocks: { commands: { access: { run: `/bin/cat "${dir}/card"` }, other: { run: `/bin/cat "${dir}/other"` } }, enabled: ['access', 'other'] } }))
  const env = { BOARD_SETTINGS_FILE: file }
  const run = id => JSON.parse(board(dir, ['blocks', 'run', id, '--json'], env).out)
  assert.equal(run('access').text, 'Claude: web')
  assert.deepEqual(run('access').access.unchecked, ['Cursor'])
  assert.deepEqual(run('other'), { id: 'other', state: 'ok', text: 'one' })
  assert.doesNotMatch(board(dir, ['blocks'], env).out, /Cursor|mine/)
})

test('board blocks prints the Access card: each problem with its fix, then the agents that are fine', () => {
  const dir = tmp()
  const file = path.join(dir, 'settings.json')
  fs.writeFileSync(file, JSON.stringify({ blocks: { commands: { access: { run: `/bin/cat "${dir}/card"` } }, enabled: ['access'] } }))
  const said = (problems, agents, args = ['blocks']) => {
    fs.writeFileSync(path.join(dir, 'card'), `the summary\n${JSON.stringify({ card: 'access', version: 1, problems, agents: agents.map(name => ({ name, facts: [] })), unchecked: ['Cursor'] })}\n`)
    return board(dir, args, { BOARD_SETTINGS_FILE: file }).out.trimEnd()
  }
  const problems = [
    { agent: 'Claude', id: 'a', level: 'high', text: 'Claude can run any\u001b[2J command', detail: 'sh', fix: 'type /permissions' },
    { agent: 'Codex', id: 'b', level: 'tidy', text: 'Codex trusts 3 folders that are gone', fix: '' },
  ]
  const card = ['access   1 to fix', '         ● High risk: Claude can run any [2J command', '           sh', '           Fix: type /permissions', '         ○ Codex trusts 3 folders that are gone', '         ✓ Gemini and OpenCode are fine', '         Checked by allowctl'].join('\n')
  const all = ['Claude', 'Codex', 'Gemini', 'OpenCode']
  assert.equal(said(problems, all), card)
  assert.equal(said(problems, all, ['blocks', 'run', 'access']), card)
  assert.equal(said([], ['Claude']), 'access   ✓ Nothing to fix\n         Checked by allowctl')
  assert.match(said([problems[1]], all), /^access   1 minor issue\n/)
  assert.match(said([problems[1], { ...problems[1], id: 'c' }], all), /^access   2 minor issues\n/)
  assert.equal(said([], []), 'access   No agents here it can check\n         Checked by allowctl')
})

test('Access without allowctl, or with an old one, says what to do; other commands keep their own error', async () => {
  const dir = tmp()
  const file = path.join(dir, 'settings.json')
  const bin = path.join(dir, 'my tools')
  fs.mkdirSync(bin)
  const old = path.join(bin, 'allowctl')
  fs.writeFileSync(old, `#!/bin/sh\necho "error: unexpected argument '--card' found" >&2\nexit 2\n`, { mode: 0o755 })
  const broken = path.join(dir, 'allowctl')
  fs.writeFileSync(broken, '#!/bin/sh\necho "error: no home folder" >&2\nexit 1\n', { mode: 0o755 })
  const run = command => {
    fs.writeFileSync(file, JSON.stringify({ blocks: { commands: { access: { run: command } }, enabled: ['access'] } }))
    const { state, text } = JSON.parse(board(dir, ['blocks', 'run', 'access', '--json'], { BOARD_SETTINGS_FILE: file }).out)
    return `${state}: ${text}`
  }
  assert.equal(run(`${dir}/none/allowctl status --line --card`), 'missing: needs allowctl: github.com/Magithar/allowctl#install')
  assert.equal(run(`"${old}" status --line --card`), 'missing: needs a newer allowctl: github.com/Magithar/allowctl#install')
  assert.equal(run(`${broken} status --line --card`), 'error: error: no home folder')
  assert.match(run('no-such-allowctl status'), /^error: .*not found/)
  assert.match(run('no-such-tool allowctl'), /^error: .*not found/)
})

test('a settings file that is broken is never saved over: the change is refused, and says why', () => {
  const file = path.join(tmp(), 'settings.json')
  const env = { BOARD_SETTINGS_FILE: file, BOARD_TEST_SECRETS_FILE: path.join(tmp(), 'secrets.json') }
  for (const broken of ['{"blocks":{"enabled":["todo"]},"secrets":["github"],}', '[]', 'null']) {
    fs.writeFileSync(file, broken)
    for (const args of [['blocks', 'on', 'clock'], ['blocks', 'off', 'todo'], ['blocks', 'network', 'off'], ['weather', 'off'], ['blocks', 'remove', 'x'], ['secret', 'set', 'token', '--stdin'], ['secret', 'remove', 'github']]) {
      const r = board(tmp(), args, env)
      assert.equal(r.code, 2, `${args}: ${r.out}`)
      assert.match(r.out, /settings file can't be read, so nothing was changed: fix .*settings\.json/)
      assert.doesNotMatch(r.out, /\n\s+at /, 'a message, not a stack trace')
      assert.equal(fs.readFileSync(file, 'utf8'), broken)
    }
  }
  assert.equal(fs.existsSync(env.BOARD_TEST_SECRETS_FILE), false, 'no secret is kept that the settings could not list')
  // An empty file holds nothing to lose.
  fs.writeFileSync(file, '')
  assert.equal(board(tmp(), ['blocks', 'on', 'clock'], env).code, 0)
  assert.deepEqual(JSON.parse(fs.readFileSync(file, 'utf8')).blocks.enabled, ['ci', 'changes', 'todo', 'limits', 'clock'])
})

test('settings changed by several processes at once are all kept', async () => {
  const file = path.join(tmp(), 'settings.json')
  const ids = ['clock', 'timer', 'todo', 'branch', 'changes', 'ci', 'prs', 'tests']
  await Promise.all(ids.map(id => new Promise((resolve, reject) =>
    execFile(process.execPath, [BOARD, 'blocks', 'on', id], { cwd: tmp(), env: { ...process.env, BOARD_SETTINGS_FILE: file } }, err => (err ? reject(err) : resolve())))))
  assert.deepEqual(JSON.parse(fs.readFileSync(file, 'utf8')).blocks.enabled.sort(), [...ids, 'limits'].sort())
  assert.equal(fs.existsSync(`${file}.lock`), false)
})

// Your command's own children, not only its shell: each writes its process id.
const alive = pid => {
  try {
    process.kill(pid, 0)
    return true
  } catch {
    return false
  }
}
const until = async (check, ms = 5000) => {
  for (const end = Date.now() + ms; Date.now() < end; await new Promise(r => setTimeout(r, 25))) if (check()) return true
  return check()
}
const readPids = dir => ['a', 'b'].map(n => Number(fs.existsSync(path.join(dir, n)) ? fs.readFileSync(path.join(dir, n), 'utf8') : 0))

test('a block of your own that times out, or whose board is stopped, leaves nothing running', { skip: process.platform === 'win32' }, async () => {
  const dir = tmp()
  const file = path.join(dir, 'settings.json')
  const child = n => `sh -c 'echo $$ > "${dir}/${n}"; exec sleep 60'`
  fs.writeFileSync(file, JSON.stringify({ blocks: { commands: { stuck: { run: `${child('a')} & ${child('b')} | cat` } } } }))
  const start = timeout => spawn(process.execPath, [BOARD, 'blocks', 'run', 'stuck', '--json'], { cwd: dir, stdio: ['ignore', 'pipe', 'ignore'], env: { ...process.env, BOARD_SETTINGS_FILE: file, BOARD_BLOCK_TIMEOUT_MS: String(timeout) } })
  for (const how of ['timeout', 'SIGTERM', 'SIGINT']) {
    for (const n of ['a', 'b']) fs.rmSync(path.join(dir, n), { force: true })
    const p = start(how === 'timeout' ? 1500 : 30_000)
    let out = ''
    p.stdout.on('data', c => (out += c))
    const ended = new Promise(r => p.on('close', (code, signal) => r(signal ?? code)))
    let pids = []
    try {
      assert.ok(await until(() => (pids = readPids(dir)).every(Boolean)), 'both children started')
      if (how !== 'timeout') p.kill(how)
      assert.equal(await ended, how === 'timeout' ? 0 : how)
      if (how === 'timeout') assert.equal(JSON.parse(out).state, 'timeout')
      assert.ok(await until(() => !pids.some(alive)), `${how}: nothing left running`)
    } finally {
      for (const pid of pids) if (pid && alive(pid)) process.kill(pid, 'SIGKILL')
    }
  }
})

// Clock, timer and weather. Weather talks to Open-Meteo only for a place you
// set; these use a stand-in for it, so nothing leaves the machine.
test('weather says when no place is set, and reads the forecast for the one that is', async () => {
  const { runBlock } = await import('../lib/ready-blocks.mjs')
  const prior = process.env.BOARD_SETTINGS_FILE
  process.env.BOARD_SETTINGS_FILE = path.join(tmp(), 'settings.json')
  const urls = []
  const reply = body => async url => (urls.push(url), body)
  try {
    assert.deepEqual(await runBlock('weather', tmp(), { fetchJson: reply({}) }), { id: 'weather', state: 'empty', text: 'no place set: board weather <place>' })
    assert.deepEqual(urls, [], 'nothing is sent without a place')
    fs.writeFileSync(process.env.BOARD_SETTINGS_FILE, JSON.stringify({ weather: { name: 'Bengaluru', latitude: 12.97, longitude: 77.59 } }))
    const ok = await runBlock('weather', tmp(), { fetchJson: reply({ current: { temperature_2m: 24.4, weather_code: 0 }, daily: { temperature_2m_max: [29.6] } }) })
    assert.deepEqual(ok, { id: 'weather', state: 'ok', place: 'Bengaluru', text: '☀ 24° clear · H 30° · Bengaluru' })
    // After dark, clear is a moon.
    const night = await runBlock('weather', tmp(), { fetchJson: reply({ current: { temperature_2m: 24.4, weather_code: 0, is_day: 0 }, daily: { temperature_2m_max: [29.6] } }) })
    assert.equal(night.text, '☾ 24° clear · H 30° · Bengaluru')
    assert.match(urls.at(-1), /^https:\/\/api\.open-meteo\.com\/v1\/forecast\?latitude=12\.97&longitude=77\.59&/)
    assert.equal((await runBlock('weather', tmp(), { fetchJson: async () => { throw new Error('ENOTFOUND') } })).state, 'offline')
    assert.equal((await runBlock('weather', tmp(), { fetchJson: async () => { throw Object.assign(new Error('t'), { name: 'TimeoutError' }) } })).state, 'timeout')
    assert.equal((await runBlock('weather', tmp(), { fetchJson: reply({ nope: 1 }) })).state, 'error')
  } finally {
    prior === undefined ? delete process.env.BOARD_SETTINGS_FILE : (process.env.BOARD_SETTINGS_FILE = prior)
  }
})

// Limits: each agent's plan usage, read where it keeps it. Claude's is saved
// by the mod (board limits); Codex's is the last reading in its newest
// session log. Only kinds, percents and reset times are kept.
function withLimitHomes(fn) {
  return async () => {
    const prior = { s: process.env.BOARD_SETTINGS_FILE, c: process.env.CODEX_HOME, a: process.env.ANTIGRAVITY_DAEMON_DIR }
    const dir = tmp()
    process.env.BOARD_SETTINGS_FILE = path.join(dir, 'settings.json')
    process.env.CODEX_HOME = path.join(dir, 'codex')
    process.env.ANTIGRAVITY_DAEMON_DIR = path.join(dir, 'antigravity')
    try {
      await fn(dir)
    } finally {
      prior.s === undefined ? delete process.env.BOARD_SETTINGS_FILE : (process.env.BOARD_SETTINGS_FILE = prior.s)
      prior.c === undefined ? delete process.env.CODEX_HOME : (process.env.CODEX_HOME = prior.c)
      prior.a === undefined ? delete process.env.ANTIGRAVITY_DAEMON_DIR : (process.env.ANTIGRAVITY_DAEMON_DIR = prior.a)
    }
  }
}

test('Claude limits are saved by board limits and shown as bars, the weekly one too', withLimitHomes(async dir => {
  const { runBlock } = await import('../lib/ready-blocks.mjs')
  const { lineBlock } = await import('../lib/block-data.mjs')
  assert.deepEqual(await Promise.all(['limits', 'context'].map(async id => (({ state, text }) => [state, text])(await runBlock(id, tmp())))), [['empty', 'no reading yet'], ['empty', 'no conversation right now']])
  const reading = { limits: [
    { kind: 'five_hour', percentUsed: 42.4, resetsAt: '2026-11-27T18:00:00Z', tokens: 'not kept' },
    { kind: 'seven_day', percentUsed: 12 },
    { kind: 'spend_limit', percentUsed: 140 },
    { kind: 'Bad Kind!', percentUsed: 5 },
  ], costUsd: 3 }
  const env = { BOARD_SETTINGS_FILE: process.env.BOARD_SETTINGS_FILE }
  const r = board(tmp(), ['limits', '--', JSON.stringify(reading)], env)
  assert.equal(r.code, 0, r.out)
  const saved = JSON.parse(fs.readFileSync(path.join(dir, 'limits.json'), 'utf8'))
  assert.deepEqual(saved.limits, [
    { kind: 'five_hour', percentUsed: 42.4, resetsAt: '2026-11-27T18:00:00.000Z' },
    { kind: 'seven_day', percentUsed: 12 },
    { kind: 'spend_limit', percentUsed: 100 },
  ])
  assert.equal('costUsd' in saved, false)

  const at = Date.parse(saved.at)
  const now = Date.parse('2026-11-27T17:00:00Z') > at ? Date.parse('2026-11-27T17:00:00Z') : at + 60_000
  const line = await runBlock('limits', tmp(), { now: Math.min(now, at + 60_000) })
  assert.equal(line.state, 'ok')
  assert.deepEqual(line.meters.map(m => [m.agent, m.label]), [['Claude', '5-hour limit'], ['Claude', 'weekly limit'], ['Claude', 'spend limit']])
  assert.equal(line.meters[2].percent, 100)
  assert.deepEqual(lineBlock(line, { title: 'Limits' }).data.meters, line.meters)
  // No session has measured in a while: it says so; after a week, it's gone.
  assert.match((await runBlock('limits', tmp(), { now: at + 2 * 3_600_000 })).text, /^Claude: .* \(read 2 h ago\)$/)
  assert.equal((await runBlock('limits', tmp(), { now: at + 8 * 86_400_000 })).state, 'empty')

  assert.equal(board(tmp(), ['limits', '--', 'not json'], env).code, 2)
  assert.equal(board(tmp(), ['limits', '--', '{"nope":1}'], env).code, 2)

  // Each Claude Code session's context, under its board name; gone when the session ends.
  const say = reading => board(tmp(), ['limits', '--', JSON.stringify(reading)], env)
  assert.equal(say({ limits: [], context: { session: 'claude 1', percent: 31.6 } }).code, 0)
  assert.equal(say({ context: { session: 'claude 2', percent: 120 } }).code, 0, 'a context alone is fine')
  assert.equal(say({ context: { session: '../../etc', percent: 5 } }).code, 2, 'only a board name')
  const both = await runBlock('limits', tmp())
  assert.deepEqual(both.meters.filter(m => m.kind === 'context').map(m => [m.label, m.percent]).sort(), [['context · claude 1', 32], ['context · claude 2', 100]])
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(dir, 'limits.json'), 'utf8')).limits.length, 3, 'a reading with no limits keeps the last ones')
  assert.equal(say({ context: { session: 'claude 2', ended: true } }).code, 0)
  assert.deepEqual((await runBlock('limits', tmp())).meters.filter(m => m.kind === 'context').map(m => m.label), ['context · claude 1'])
  // The Context block: the context bars alone, named by agent and session.
  const context = await runBlock('context', tmp())
  assert.deepEqual(context.meters.map(m => m.kind), ['context'])
  assert.match(context.text, /^Claude · claude 1 32%$/)
}))

test("Codex limits come from the end of its newest session log, and a window that has reset reads 0%", withLimitHomes(async dir => {
  const { runBlock } = await import('../lib/ready-blocks.mjs')
  const day = path.join(dir, 'codex', 'sessions', '2026', '11', '20')
  fs.mkdirSync(day, { recursive: true })
  const reading = (ts, five, week) => JSON.stringify({ timestamp: ts, type: 'event_msg', payload: { type: 'token_count', info: { total_token_usage: 999, last_token_usage: { input_tokens: 25840 }, model_context_window: 258400 }, rate_limits: {
    primary: { used_percent: five, window_minutes: 300, resets_at: Date.parse('2026-11-27T18:00:00Z') / 1000 },
    secondary: { used_percent: week, window_minutes: 10080, resets_at: Date.parse('2026-12-01T00:00:00Z') / 1000 },
  } } })
  // An older log, and a newer one that started earlier but was written last.
  const older = path.join(day, 'rollout-b.jsonl')
  const newer = path.join(day, 'rollout-a.jsonl')
  fs.writeFileSync(older, reading('2026-11-27T15:00:00Z', 90, 90) + '\n')
  fs.utimesSync(older, new Date('2026-11-27T15:00:00Z'), new Date('2026-11-27T15:00:00Z'))
  fs.writeFileSync(newer, ['{"cut', reading('2026-11-27T16:00:00Z', 10, 20), reading('2026-11-27T16:30:00Z', 16.4, 33), '{"type":"response_item"}'].join('\n') + '\n')
  fs.utimesSync(newer, new Date('2026-11-27T16:30:00Z'), new Date('2026-11-27T16:30:00Z'))

  const line = await runBlock('limits', tmp(), { now: Date.parse('2026-11-27T16:40:00Z') })
  assert.equal(line.text, 'Codex: 5-hour limit 16% · weekly limit 33% · context 10%', "and how full the session's context is")
  assert.deepEqual(line.meters[0], { agent: 'Codex', kind: 'codex_300m', label: '5-hour limit', percent: 16, resetsAt: '2026-11-27T18:00:00.000Z', readAt: '2026-11-27T16:30:00Z' })
  assert.equal(JSON.stringify(line).includes('999'), false, 'token counts stay in the log')

  const later = await runBlock('limits', tmp(), { now: Date.parse('2026-11-27T19:00:00Z') })
  assert.deepEqual(later.meters.map(m => [m.label, m.percent, 'resetsAt' in m]), [['5-hour limit', 0, false], ['weekly limit', 33, true], ['context', 10, false]])
  assert.match(later.text, /\(read 2 h ago\)$/)
  assert.equal(later.meters[0].unknown, true, 'a window reset since the reading is unknown, not 0%')
  assert.equal('unknown' in later.meters[1], false)
  assert.match(later.text, /^Codex: 5-hour limit no recent reading · weekly limit 33%/)

  // With Claude's reading too: both, newest first.
  board(tmp(), ['limits', '--', JSON.stringify({ limits: [{ kind: 'five_hour', percentUsed: 50 }] })], { BOARD_SETTINGS_FILE: process.env.BOARD_SETTINGS_FILE })
  // Pin Claude's reading just after Codex's, so the test doesn't age past the 7-day cutoff.
  const limitsFile = path.join(dir, 'limits.json')
  fs.writeFileSync(limitsFile, JSON.stringify({ ...JSON.parse(fs.readFileSync(limitsFile, 'utf8')), at: '2026-11-27T16:35:00.000Z' }))
  const both = await runBlock('limits', tmp(), { now: Date.parse('2026-11-27T16:40:00Z') })
  assert.deepEqual([...new Set(both.meters.map(m => m.agent))], ['Claude', 'Codex'])
}))

test("Antigravity limits are asked of its own local server, with the port and token it leaves; anything else is no reading", withLimitHomes(async dir => {
  const { runBlock } = await import('../lib/ready-blocks.mjs')
  const seen = []
  let reply = { response: { groups: [
    { displayName: 'Gemini Models', buckets: [{ bucketId: 'gemini-weekly', window: 'weekly', remainingFraction: 0.75, resetTime: '2026-12-04T14:59:49Z' }] },
    { displayName: 'Claude and GPT models', buckets: [
      { bucketId: '3p-weekly', window: 'weekly', remainingFraction: 1 },
      { bucketId: '3p-5h', window: '5h', remainingFraction: 0.1, resetTime: '2026-11-27T20:00:00Z' },
      { bucketId: 'odd', window: 'weekly', remainingFraction: 'lots' },
    ] },
  ] } }
  const server = http.createServer((req, res) => {
    seen.push({ url: req.url, token: req.headers['x-codeium-csrf-token'], method: req.method })
    res.setHeader('content-type', 'application/json')
    res.end(typeof reply === 'string' ? reply : JSON.stringify(reply))
  })
  await new Promise(r => server.listen(0, '127.0.0.1', r))
  try {
    const now = Date.parse('2026-11-27T19:00:00Z')
    assert.equal((await runBlock('limits', tmp(), { now })).state, 'empty', 'no daemon file: no reading')
    fs.mkdirSync(path.join(dir, 'antigravity'))
    fs.writeFileSync(path.join(dir, 'antigravity', 'hub_1.json'), JSON.stringify({ httpPort: server.address().port, csrfToken: 'tok' }))
    const line = await runBlock('limits', tmp(), { now })
    assert.deepEqual(seen.at(-1), { url: '/exa.language_server_pb.LanguageServerService/RetrieveUserQuotaSummary', token: 'tok', method: 'POST' })
    assert.equal(line.text, 'Antigravity: Gemini · weekly limit 25% · Claude and GPT · weekly limit 0% · Claude and GPT · 5-hour limit 90%')
    assert.deepEqual(line.meters[0], { agent: 'Antigravity', kind: 'ag_gemini-weekly', label: 'Gemini · weekly limit', percent: 25, resetsAt: '2026-12-04T14:59:49.000Z', readAt: new Date(now).toISOString() })
    assert.equal(JSON.stringify(line).includes('tok'), false, 'the token stays out of the block')

    reply = 'not json'
    assert.equal((await runBlock('limits', tmp(), { now })).state, 'empty', 'a reply it does not understand is no reading')
    reply = { something: 'else' }
    assert.equal((await runBlock('limits', tmp(), { now })).state, 'empty')
    fs.writeFileSync(path.join(dir, 'antigravity', 'hub_1.json'), JSON.stringify({ httpPort: 'x', csrfToken: 'tok' }))
    assert.equal((await runBlock('limits', tmp(), { now })).state, 'empty', 'a bad port is never asked')
  } finally {
    server.close()
  }
}))

test('in an app, Limits shows only that agent; Antigravity points to its View Usage menu when it has no reading', async () => {
  const { limitsFor } = await import('../lib/ready-blocks.mjs')
  const at = '2026-11-27T16:00:00Z'
  const now = Date.parse(at) + 60_000
  const line = { id: 'limits', state: 'ok', text: 'both', meters: [
    { agent: 'Claude', kind: 'five_hour', label: '5-hour limit', percent: 42, readAt: at },
    { agent: 'Codex', kind: 'codex_300m', label: '5-hour limit', percent: 16, readAt: at },
  ] }
  assert.equal(limitsFor(line, null), line, 'no app: every agent')
  assert.deepEqual(limitsFor(line, 'Codex', now), { ...line, meters: [line.meters[1]], text: 'Codex: 5-hour limit 16%' })
  assert.equal(limitsFor(line, 'Claude', now).text, 'Claude: 5-hour limit 42%')
  assert.deepEqual(limitsFor(line, 'Antigravity'), { id: 'limits', state: 'empty', text: 'no reading from Antigravity: its usage is in its View Usage menu (the model picker)' })
  const ag = { agent: 'Antigravity', kind: 'ag_3p-5h', label: 'Claude and GPT · 5-hour limit', percent: 10, readAt: at }
  assert.equal(limitsFor({ ...line, meters: [...line.meters, ag] }, 'Antigravity', now).text, 'Antigravity: Claude and GPT · 5-hour limit 10%')
  assert.deepEqual(limitsFor({ ...line, meters: [line.meters[0]] }, 'Codex'), { id: 'limits', state: 'empty', text: 'no reading from Codex yet' })
  const other = { id: 'branch', state: 'ok', text: 'main' }
  assert.equal(limitsFor(other, 'Codex'), other, 'other blocks are left alone')
})

test("here is this machine's place from its IP, asked of ipapi.co only, and only its city and coordinates kept", async () => {
  const { placeFromIp } = await import('../lib/ready-blocks.mjs')
  const urls = []
  const reply = body => async url => (urls.push(url), body)
  assert.deepEqual(await placeFromIp({ get: reply({ city: 'Bengaluru', latitude: 12.97, longitude: 77.59, ip: '1.2.3.4', org: 'x' }) }), { name: 'Bengaluru', latitude: 12.97, longitude: 77.59 })
  assert.deepEqual(urls, ['https://ipapi.co/json/'])
  assert.deepEqual(await placeFromIp({ get: reply({ latitude: 12.97, longitude: 77.59 }) }), { name: '12.97,77.59', latitude: 12.97, longitude: 77.59 })
  assert.equal(await placeFromIp({ get: reply({ error: true, reason: 'RateLimited' }) }), null)
  assert.equal(await placeFromIp({ get: reply({ latitude: 200, longitude: 0 }) }), null)
})

test('a name with more than one place gives each, by region; the region typed picks one', async () => {
  const { findPlaces } = await import('../lib/ready-blocks.mjs')
  const at = (name, admin1, country, country_code, latitude) => ({ name, admin1, country, country_code, latitude, longitude: 1 })
  let asked
  const get = async url => ((asked = url), { results: [at('Springfield', 'Missouri', 'United States', 'US', 37), at('Springfield', 'Illinois', 'United States', 'US', 39), at('Springfield', 'Illinois', 'United States', 'US', 40), at('Springfield Township', 'Ohio', 'United States', 'US', 41)] })
  const all = await findPlaces('Springfield', { get })
  // One for each region, and not a place that only starts with the name.
  assert.deepEqual(all.map(p => [p.name, p.where, p.latitude]), [['Springfield, Missouri', 'Missouri, United States', 37], ['Springfield, Illinois', 'Illinois, United States', 39]])
  assert.deepEqual((await findPlaces('Springfield, illinois', { get })).map(p => p.name), ['Springfield, Illinois'])
  assert.match(asked, /name=Springfield$/, 'only the city is asked for')
  assert.equal(await findPlaces('Springfield, Kerala', { get }), null)
})

test('the weather: a failed read keeps the last one, is tried again in a minute, and a new place is read at once', async () => {
  const { blockRunner } = await import('../lib/ready-blocks.mjs')
  const prior = process.env.BOARD_SETTINGS_FILE
  process.env.BOARD_SETTINGS_FILE = path.join(tmp(), 'settings.json')
  const live = name => fs.writeFileSync(process.env.BOARD_SETTINGS_FILE, JSON.stringify({ weather: { name, latitude: 1, longitude: name.length } }))
  const MIN = 60_000
  let t = Date.parse('2026-12-28T10:00:00Z')
  let runs = 0
  const good = place => ({ id: 'weather', state: 'ok', text: `☀ 24° clear · H 30° · ${place}`, place })
  const down = { id: 'weather', state: 'offline', text: 'offline', place: 'Berlin' }
  let answer = good('Berlin')
  const run = blockRunner({ run: async () => (runs++, answer), now: () => t })
  const after = min => ((t += min * MIN), run('weather', '/', {}))
  try {
    live('Berlin')
    assert.deepEqual(await after(0), good('Berlin'))
    await after(14)
    assert.equal(runs, 1, 'every 15 minutes')
    // Down at its next turn: the reading is hardly old, so nothing is said yet.
    answer = down
    assert.deepEqual(await after(1), good('Berlin'))
    assert.equal(runs, 2)
    // Tried each minute; once it is overdue it says how old it is, and why.
    assert.deepEqual(await after(5), { ...good('Berlin'), stale: { at: '2026-12-28T10:00:00.000Z', why: 'offline' } })
    assert.equal(runs, 3)
    answer = good('Berlin')
    assert.deepEqual(await after(1), good('Berlin'))
    // Another place, set in any app: read now, and never the old one's reading.
    live('Oslo')
    answer = { ...down, place: 'Oslo' }
    assert.deepEqual(await after(0), answer)
    assert.equal(runs, 5)
  } finally {
    prior === undefined ? delete process.env.BOARD_SETTINGS_FILE : (process.env.BOARD_SETTINGS_FILE = prior)
  }
})

test('a place is coordinates as given, or a name looked up once; board weather turns the block on and off', async () => {
  const { findPlaces } = await import('../lib/ready-blocks.mjs')
  const never = async () => assert.fail('coordinates are not looked up')
  assert.deepEqual(await findPlaces(' 12.97 , 77.59 ', { get: never }), [{ name: '12.97 , 77.59', latitude: 12.97, longitude: 77.59 }])
  assert.equal(await findPlaces('91,0', { get: never }), null)
  assert.equal(await findPlaces('', { get: never }), null)
  let asked
  const [found, ...rest] = await findPlaces('Bengaluru', { get: async url => ((asked = url), { results: [{ name: 'Bengaluru', latitude: 12.97, longitude: 77.59 }] }) })
  assert.deepEqual([found.name, found.latitude, found.longitude, rest], ['Bengaluru', 12.97, 77.59, []])
  assert.match(asked, /^https:\/\/geocoding-api\.open-meteo\.com\/v1\/search\?count=10&name=Bengaluru$/)
  assert.equal(await findPlaces('Nowhere', { get: async () => ({}) }), null)

  const settings = path.join(tmp(), 'settings.json')
  const root = repo()
  assert.match(board(root, ['weather', '12.97,77.59', '--fahrenheit'], { BOARD_SETTINGS_FILE: settings }).out, /weather for 12\.97,77\.59, in °F; the weather block is on/)
  const kept = JSON.parse(fs.readFileSync(settings, 'utf8'))
  assert.deepEqual(kept.weather, { name: '12.97,77.59', latitude: 12.97, longitude: 77.59, fahrenheit: true })
  assert.deepEqual(kept.blocks.enabled, ['ci', 'changes', 'todo', 'limits', 'weather'])
  // The mod passes the place it found, by coordinates and with its name; the
  // board says its place back with the coordinates. Setting it again leaves
  // the block where it is on the board.
  board(root, ['blocks', 'on', 'clock'], { BOARD_SETTINGS_FILE: settings })
  board(root, ['weather', '52.52,13.41', '--name', 'Berlin'], { BOARD_SETTINGS_FILE: settings })
  assert.deepEqual(json(root, ['weather'], { BOARD_SETTINGS_FILE: settings }), { weather: 'Berlin', latitude: 52.52, longitude: 13.41, fahrenheit: false })
  assert.deepEqual(JSON.parse(fs.readFileSync(settings, 'utf8')).blocks.enabled, ['ci', 'changes', 'todo', 'limits', 'weather', 'clock'])
  assert.equal(board(root, ['weather', '52.52,13.41', '--name', 'x'.repeat(61)], { BOARD_SETTINGS_FILE: settings }).code, 2)
  board(root, ['weather', 'off'], { BOARD_SETTINGS_FILE: settings })
  const off = JSON.parse(fs.readFileSync(settings, 'utf8'))
  assert.equal(off.weather, undefined)
  assert.deepEqual(off.blocks.enabled, ['ci', 'changes', 'todo', 'limits', 'clock'])
})

test('clock and timer are drawn by the page, and say what they are as text', () => {
  const settings = withCommands({}, ['clock', 'timer'])
  const lines = json(repo(), ['blocks'], { BOARD_SETTINGS_FILE: settings }).lines
  assert.match(lines.find(l => l.id === 'clock').text, /^\d{1,2}:\d{2}/)
  assert.equal(lines.find(l => l.id === 'timer').text, 'no timer running')
  const all = json(repo(), ['blocks', '--all'], { BOARD_SETTINGS_FILE: settings }).all
  assert.deepEqual(['clock', 'timer', 'weather'].map(id => all.find(b => b.id === id).view), ['clock', 'timer', 'line'])
})

test("to do lists what is left in the project's task.md, most urgent first", () => {
  const settings = withCommands({}, ['todo'])
  const root = repo()
  const none = json(root, ['blocks'], { BOARD_SETTINGS_FILE: settings }).lines.find(l => l.id === 'todo')
  assert.deepEqual([none.state, none.text], ['empty', 'no task.md in this project'])
  fs.writeFileSync(path.join(root, 'task.md'), '## P1 later\n- [ ] docs\n- [x] shipped\n## P0 now\n- [ ] fix login\n')
  const line = json(root, ['blocks'], { BOARD_SETTINGS_FILE: settings }).lines.find(l => l.id === 'todo')
  assert.equal(line.text, '2 open in task.md: fix login')
  assert.deepEqual(line.items.map(i => [i.priority, i.text, i.section]), [[0, 'fix login', 'P0 now'], [1, 'docs', 'P1 later']])
})

test('to do sorts each priority by kind, shortest pill first, untagged last; a file without priorities keeps its order', () => {
  const settings = withCommands({}, ['todo'])
  const root = repo()
  const items = () => json(root, ['blocks'], { BOARD_SETTINGS_FILE: settings }).lines.find(l => l.id === 'todo').items.map(i => [i.priority, i.kind])
  fs.writeFileSync(path.join(root, 'task.md'), '## P1\n- [ ] csv #feature\n- [ ] plain\n- [ ] readme #docs\n- [ ] cache #perf\n## P0\n- [ ] ship #feature\n- [ ] login #bug\n')
  assert.deepEqual(items(), [[0, 'bug'], [0, 'feature'], [1, 'docs'], [1, 'perf'], [1, 'feature'], [1, null]])
  fs.writeFileSync(path.join(root, 'task.md'), '- [ ] csv #feature\n- [ ] login #bug\n')
  assert.deepEqual(items(), [[null, 'feature'], [null, 'bug']])
})

test('board alarm sets, lists and clears the alarms every board rings', () => {
  const settings = path.join(tmp(), 'settings.json')
  const env = { BOARD_SETTINGS_FILE: settings }
  const root = repo()
  assert.deepEqual(json(root, ['alarm'], env), { times: [], days: {}, once: [] })
  // A bare time rings once; --days makes it repeat.
  const once = json(root, ['alarm', '7:30pm'], env)
  assert.deepEqual([once.single, once.times, once.at], [true, [], '19:30'])
  assert.match(board(root, ['alarm', '8pm'], env).out, /alarm set for 20:00, once/)
  assert.deepEqual(json(root, ['alarm', '7:30pm', '--days', 'daily'], env).times, ['19:30'])
  assert.deepEqual(json(root, ['alarm', '6:45', '--days', 'mon-fri'], env).days, { '06:45': [1, 2, 3, 4, 5] })
  assert.match(board(root, ['alarm'], env).out, /06:45 weekdays\n19:30 every day\n(once at \d\d:\d\d\n?){2}/)
  json(root, ['alarm', 'off', '19:30,20:00'], env)
  json(root, ['alarm', '6:45', '--days', 'mon-fri'], env)
  assert.equal(board(root, ['alarm', '6:45', '--days', 'funday'], env).code, 2)
  assert.equal(json(root, ['alarm', '--note', 'run done', '--in', '5'], env).note, 'run done')
  assert.equal(json(root, ['alarm'], env).once.length, 1)
  assert.equal(board(root, ['alarm', 'later'], env).code, 2)
  assert.equal(board(root, ['alarm', '--note', 'x', '--at', '6pm', '--in', '5'], env).code, 2)
  assert.deepEqual(json(root, ['alarm', 'off'], env), { off: 'all', times: [], days: {}, once: [] })
})

test('board timer starts, shows and stops the one timer every board shows', () => {
  const env = { BOARD_SETTINGS_FILE: path.join(tmp(), 'settings.json') }
  const root = repo()
  assert.match(board(root, ['timer'], env).out, /no timer/)
  assert.deepEqual(json(root, ['timer', '40', '--note', 'the build'], env).timer.min, 40)
  assert.match(board(root, ['timer'], env).out, /^timer: (40:00|39:5\d) left of 40 min · the build\n?$/)
  assert.equal(json(root, ['alarm'], env).timer, undefined)
  assert.equal(json(root, ['timer', '15min'], env).timer.min, 15)
  assert.equal(board(root, ['timer', 'soon'], env).code, 2)
  const ends = json(root, ['timer'], env).timer.endsAt
  assert.deepEqual(json(root, ['timer', '--take', String(ends)], env), { ring: false }, 'not before it ends')
  assert.equal(board(root, ['timer', '5', '--take', '1'], env).code, 2)
  assert.match(board(root, ['timer', 'off'], env).out, /timer stopped/)
  assert.equal(json(root, ['timer'], env).timer, null)
})

// Network: a block reaches only the hosts it names, over HTTPS, and nothing
// while the network is off for blocks.
test('a block reaches only its own hosts, over HTTPS, on the usual port', async () => {
  const { guardFetch } = await import('../lib/ready-blocks.mjs')
  const prior = process.env.BOARD_SETTINGS_FILE
  process.env.BOARD_SETTINGS_FILE = path.join(tmp(), 'settings.json')
  const called = []
  const get = guardFetch({ id: 'weather', hosts: ['api.open-meteo.com'] }, async url => (called.push(url), { ok: 1 }))
  try {
    assert.deepEqual(await get('https://api.open-meteo.com/v1/forecast?x=1'), { ok: 1 })
    for (const bad of [
      'https://evil.example/steal',
      'http://api.open-meteo.com/v1/forecast',
      'https://api.open-meteo.com:8443/v1/forecast',
      'https://user:pw@api.open-meteo.com/',
      'https://api.open-meteo.com.evil.example/',
      'https://geocoding-api.open-meteo.com/v1/search',
      'file:///etc/passwd',
      'not a url',
    ])
      await assert.rejects(get(bad), { code: 'NOT_ALLOWED' }, bad)
    assert.deepEqual(called, ['https://api.open-meteo.com/v1/forecast?x=1'])
  } finally {
    prior === undefined ? delete process.env.BOARD_SETTINGS_FILE : (process.env.BOARD_SETTINGS_FILE = prior)
  }
})

test('with the network off for blocks, nothing is fetched and the block says why', async () => {
  const { runBlock, setNetwork, networkOff } = await import('../lib/ready-blocks.mjs')
  const prior = process.env.BOARD_SETTINGS_FILE
  process.env.BOARD_SETTINGS_FILE = path.join(tmp(), 'settings.json')
  try {
    fs.writeFileSync(process.env.BOARD_SETTINGS_FILE, JSON.stringify({ weather: { name: 'Bengaluru', latitude: 12.97, longitude: 77.59 } }))
    setNetwork(false)
    assert.equal(networkOff(), true)
    let fetched = 0
    const line = await runBlock('weather', tmp(), { fetchJson: async () => (fetched++, {}) })
    assert.deepEqual(line, { id: 'weather', state: 'offline', text: 'network off for blocks (board blocks network on)', place: 'Bengaluru' })
    assert.equal(fetched, 0)
    setNetwork(true)
    assert.equal(networkOff(), false)
    assert.equal(JSON.parse(fs.readFileSync(process.env.BOARD_SETTINGS_FILE, 'utf8')).weather.name, 'Bengaluru', 'the rest of your settings stay')
  } finally {
    prior === undefined ? delete process.env.BOARD_SETTINGS_FILE : (process.env.BOARD_SETTINGS_FILE = prior)
  }
})

test('board blocks network off and on, and --all says what each block reaches', () => {
  const root = repo()
  const settings = path.join(tmp(), 'settings.json')
  assert.match(board(root, ['blocks', 'network', 'off'], { BOARD_SETTINGS_FILE: settings }).out, /network for blocks: off/)
  const all = board(root, ['blocks', '--all'], { BOARD_SETTINGS_FILE: settings }).out
  assert.match(all, /weather .* reaches api\.open-meteo\.com, geocoding-api\.open-meteo\.com/)
  assert.match(all, /network for blocks is off/)
  assert.match(board(root, ['weather', 'Bengaluru'], { BOARD_SETTINGS_FILE: settings }).out, /couldn't reach Open-Meteo/)
  assert.match(board(root, ['blocks', 'network', 'on'], { BOARD_SETTINGS_FILE: settings }).out, /network for blocks: on/)
  assert.equal(JSON.parse(fs.readFileSync(settings, 'utf8')).blocks.network, undefined)
})

test('your block order is kept: on goes last, off leaves the rest, and the list sets it all', async () => {
  const { setBlocks, setEnabled, enabledIds } = await import('../lib/ready-blocks.mjs')
  const prior = process.env.BOARD_SETTINGS_FILE
  process.env.BOARD_SETTINGS_FILE = path.join(tmp(), 'settings.json')
  try {
    setBlocks(['tests', 'branch', 'clock'])
    assert.deepEqual(enabledIds(), ['tests', 'branch', 'clock'])
    setEnabled('ci', true)
    setEnabled('branch', false)
    assert.deepEqual(enabledIds(), ['tests', 'clock', 'ci'])
    for (const bad of [['nope'], ['clock', 'clock'], 'clock', [1], Array(65).fill('clock')])
      assert.throws(() => setBlocks(bad), { code: 2 }, JSON.stringify(bad).slice(0, 30))
    assert.deepEqual(enabledIds(), ['tests', 'clock', 'ci'], 'a refused list changes nothing')
    setBlocks([])
    assert.deepEqual(enabledIds(), [])
  } finally {
    prior === undefined ? delete process.env.BOARD_SETTINGS_FILE : (process.env.BOARD_SETTINGS_FILE = prior)
  }
})

test('a card keeps the width you dragged it to, for every app, and goes back to its usual one', async () => {
  const { setSize, blockSizes, setBlocks } = await import('../lib/ready-blocks.mjs')
  const prior = process.env.BOARD_SETTINGS_FILE
  process.env.BOARD_SETTINGS_FILE = path.join(tmp(), 'settings.json')
  try {
    setBlocks(['todo', 'clock'])
    assert.deepEqual(setSize('todo', 2), { id: 'todo', size: 2 })
    setSize('tasks', 1)
    assert.deepEqual(blockSizes(), { todo: 2, tasks: 1 })
    for (const [id, n] of [['nope', 2], ['todo', 0], ['todo', 5], ['todo', 1.5], ['todo', '2'], [3, 2]])
      assert.throws(() => setSize(id, n), { code: 2 }, `${id} ${n}`)
    setSize('todo', null)
    assert.deepEqual(blockSizes(), { tasks: 1 }, 'null puts it back to its usual width')
    assert.deepEqual(JSON.parse(fs.readFileSync(process.env.BOARD_SETTINGS_FILE, 'utf8')).blocks.enabled, ['todo', 'clock'], 'the order is kept')
  } finally {
    prior === undefined ? delete process.env.BOARD_SETTINGS_FILE : (process.env.BOARD_SETTINGS_FILE = prior)
  }
})

// Tasks is a card like the rest: it moves, and keeps its place.
test('Tasks comes first until you move it, and keeps its place among the blocks that are on', async () => {
  const { setBlocks, setEnabled, tasksAt, enabledIds, inOrder } = await import('../lib/ready-blocks.mjs')
  const prior = process.env.BOARD_SETTINGS_FILE
  process.env.BOARD_SETTINGS_FILE = path.join(tmp(), 'settings.json')
  const kept = () => JSON.parse(fs.readFileSync(process.env.BOARD_SETTINGS_FILE, 'utf8')).blocks
  const order = (...missing) => inOrder({ id: 'tasks' }, enabledIds().filter(id => !missing.includes(id)).map(id => ({ id }))).map(b => b.id)
  try {
    assert.equal(order()[0], 'tasks', 'a new board')
    setBlocks(['clock', 'todo', 'tasks', 'limits'])
    // An older modBOARD reads the list alone, and knows every name in it.
    assert.deepEqual([kept().enabled, kept().tasksAt], [['clock', 'todo', 'limits'], 2])
    assert.deepEqual(order(), ['clock', 'todo', 'tasks', 'limits'])
    assert.deepEqual(order('todo'), ['clock', 'tasks', 'limits'], 'one with nothing to say is not drawn')
    // Turning blocks on and off, from the list or by name, leaves it after the same ones.
    setBlocks(['todo', 'limits'])
    assert.deepEqual(order(), ['todo', 'tasks', 'limits'])
    setEnabled('clock', true)
    assert.deepEqual(order(), ['todo', 'tasks', 'limits', 'clock'])
    setEnabled('todo', false)
    assert.deepEqual(order(), ['tasks', 'limits', 'clock'])
    // Back to first leaves nothing behind.
    setBlocks(['limits', 'tasks', 'clock'])
    setBlocks(['tasks', 'limits', 'clock'])
    assert.equal('tasksAt' in kept(), false)
    assert.throws(() => setBlocks(['tasks', 'limits', 'tasks']), { code: 2 })
    // A place that can't be read is first; one past the end is last.
    for (const [at, want] of [['2', 0], [-1, 0], [1.5, 0], [99, 2]]) {
      fs.writeFileSync(process.env.BOARD_SETTINGS_FILE, JSON.stringify({ blocks: { enabled: ['limits', 'clock'], tasksAt: at } }))
      assert.equal(tasksAt(), want, String(at))
    }
  } finally {
    prior === undefined ? delete process.env.BOARD_SETTINGS_FILE : (process.env.BOARD_SETTINGS_FILE = prior)
  }
})

// The Claude desktop app's browser pane: board launch adds an entry it can
// start, by absolute paths, and keeps whatever else the file holds.
test('board launch adds the browser pane entry once, keeps other entries, and refuses a broken file', () => {
  const root = repo()
  const file = path.join(root, '.claude', 'launch.json')
  fs.mkdirSync(path.dirname(file), { recursive: true })
  fs.writeFileSync(file, JSON.stringify({ version: '0.0.1', configurations: [{ name: 'web', runtimeExecutable: 'npm', runtimeArgs: ['run', 'dev'], port: 3000 }] }))
  const first = json(root, ['launch'])
  assert.equal(first.added, true)
  const config = JSON.parse(fs.readFileSync(file, 'utf8'))
  assert.deepEqual(config.configurations.map(c => c.name), ['web', 'modboard'], 'theirs kept')
  const entry = config.configurations[1]
  assert.equal(entry.runtimeExecutable, process.execPath)
  assert.ok(path.isAbsolute(entry.runtimeArgs[0]) && entry.runtimeArgs[0].endsWith(path.join('bin', 'board.mjs')))
  assert.deepEqual(entry.runtimeArgs.slice(1), ['serve'])
  assert.equal(entry.port, 4477)
  assert.deepEqual(json(root, ['launch']), { ...first, added: false, changed: false }, 'a second run changes nothing')
  fs.writeFileSync(file, '{ not json')
  assert.equal(board(root, ['launch']).code, 2)
  assert.equal(fs.readFileSync(file, 'utf8'), '{ not json', 'a broken file is left as it was')
})

test('board serve takes its port from PORT when --port is not given', async () => {
  const root = repo()
  const port = 20000 + Math.floor(Math.random() * 20000)
  const child = spawn(process.execPath, [BOARD, 'serve'], { cwd: root, env: { ...process.env, PORT: String(port), BOARD_NO_RELOAD: '1', BOARD_SETTINGS_FILE: path.join(root, 'settings.json') }, stdio: ['ignore', 'pipe', 'pipe'] })
  try {
    const said = await new Promise((resolve, reject) => {
      child.stdout.on('data', d => resolve(String(d)))
      child.on('exit', code => reject(new Error(`exited ${code}`)))
    })
    assert.match(said, new RegExp(`127\\.0\\.0\\.1:${port}/`))
  } finally {
    child.kill()
  }
})

test('the live line names each agent in order, and says when a quiet one was seen', async () => {
  const now = Date.parse('2026-12-28T10:00:00Z')
  const seen = min => new Date(now - min * 60_000).toISOString()
  const list = [{ name: 'codex 1', lastSeen: seen(4) }, { name: 'claude 10', lastSeen: seen(0) }, { name: 'claude 2', lastSeen: seen(1) }]
  const { runBlock } = await import('../lib/ready-blocks.mjs')
  assert.equal((await runBlock('live', tmp(), { now, agents: async () => list })).text, 'claude 2, claude 10, codex 1 (seen 4 m ago)')
  assert.equal((await runBlock('live', tmp(), { now, agents: async () => [] })).state, 'empty')
})

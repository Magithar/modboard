// board setup (lib/setup.mjs): connects every app on this machine that can
// show the board. These tests use fake apps: a `claude` and a `codex` that
// only log what they are asked, and settings files in a temp folder.

import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { test } from 'node:test'
import assert from 'node:assert/strict'

import { gitignoreStep, setupSteps, which } from '../lib/setup.mjs'

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..')
const BIN = path.join(ROOT, 'bin', 'board.mjs')

// A machine: a project, fake apps on PATH (only those named), and where each
// app keeps its settings.
function machine({ apps = [], claudeList = '[]' } = {}) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'board-setup-'))
  const project = path.join(root, 'project')
  const bin = path.join(root, 'bin')
  const log = path.join(root, 'calls.log')
  fs.mkdirSync(project)
  fs.mkdirSync(bin)
  for (const app of apps.filter(a => a === 'claude' || a === 'codex')) {
    const file = path.join(bin, app)
    // Logs each call; `claude plugin list --json` answers with claudeList.
    fs.writeFileSync(file, `#!/bin/sh\necho "${app} $*" >> '${log}'\nif [ "$1 $2" = "plugin list" ]; then printf '%s' '${claudeList}'; fi\n`)
    fs.chmodSync(file, 0o755)
  }
  const codexHome = path.join(root, 'codex')
  const desktop = path.join(root, 'Claude', 'claude_desktop_config.json')
  const plugins = path.join(root, '.gemini', 'config', 'plugins')
  if (apps.includes('desktop')) fs.mkdirSync(path.dirname(desktop), { recursive: true })
  if (apps.includes('antigravity')) fs.mkdirSync(path.join(root, '.gemini'), { recursive: true })
  const env = { PATH: `${bin}${path.delimiter}/usr/bin${path.delimiter}/bin`, CODEX_HOME: codexHome, BOARD_CLAUDE_DESKTOP_CONFIG: desktop, BOARD_ANTIGRAVITY_PLUGINS: plugins }
  const calls = () => (fs.existsSync(log) ? fs.readFileSync(log, 'utf8').trim().split('\n') : [])
  return { root, project, env, desktop, codexHome, plugins, calls, done: () => fs.rmSync(root, { recursive: true, force: true }) }
}

const steps = (m, installed = []) =>
  setupSteps({ home: ROOT, bin: BIN, node: '/usr/bin/node', dir: m.project, env: m.env, antigravity: { plugins: m.plugins, install: d => installed.push(d) } })
const byId = list => Object.fromEntries(list.map(st => [st.id, st]))

test('which finds a command on PATH, and only an executable file', () => {
  const m = machine({ apps: ['claude'] })
  try {
    assert.match(which('claude', m.env), /\/bin\/claude$/)
    assert.equal(which('codex', m.env), null)
  } finally {
    m.done()
  }
})

test('an app that is not installed is found as not there, and nothing is offered for it', () => {
  const m = machine()
  try {
    const st = steps(m)
    assert.deepEqual(st.map(s => s.app), ['Claude Code', 'Codex', 'Claude Desktop', 'Antigravity'])
    assert.ok(st.every(s => !s.found))
  } finally {
    m.done()
  }
})

test('every app found and not set up: each step installs from this copy of modBOARD', () => {
  const m = machine({ apps: ['claude', 'codex', 'desktop', 'antigravity'] })
  const installed = []
  try {
    const st = byId(steps(m, installed))
    for (const s of Object.values(st)) assert.deepEqual([s.found, s.done], [true, false], s.app)
    st['claude-code'].apply()
    st.codex.apply()
    st['claude-desktop'].apply()
    st.antigravity.apply()
    // The mod and the plugin come from this folder: no network, and they match `board`.
    assert.deepEqual(m.calls().filter(c => !c.includes('plugin list')), [
      `claude plugin install modboard --marketplace ${ROOT}`,
      `codex plugin marketplace add ${ROOT}`,
      'codex plugin add modboard@modboard',
    ])
    // Claude Desktop starts servers in /: the entry names the board's folder,
    // and carries PATH so the blocks find gh and git.
    const entry = JSON.parse(fs.readFileSync(m.desktop, 'utf8')).mcpServers.modboard
    assert.deepEqual(entry, { command: '/usr/bin/node', args: [BIN, 'mcp', '--dir', m.project], env: { PATH: m.env.PATH } })
    assert.deepEqual(installed, [m.project])
  } finally {
    m.done()
  }
})

test('what is set up already is left alone, so setup can run again', () => {
  const m = machine({ apps: ['claude', 'codex', 'desktop'], claudeList: '[{"id":"modboard@modboard","enabled":true}]' })
  try {
    fs.mkdirSync(m.codexHome, { recursive: true })
    fs.writeFileSync(path.join(m.codexHome, 'config.toml'), '[marketplaces.modboard]\nsource = "x"\n\n[plugins."modboard@modboard"]\nenabled = true\n')
    byId(steps(m))['claude-desktop'].apply()
    const st = byId(steps(m))
    assert.equal(st['claude-code'].done, true)
    assert.equal(st.codex.done, true)
    assert.equal(st['claude-desktop'].done, true)
  } finally {
    m.done()
  }
})

// After `npm update -g modboard`, the apps still hold the old copies: setup
// offers the update, so one command brings them all to this version.
test('an app holding an older version is offered the update, and updated in place', () => {
  const version = file => JSON.parse(fs.readFileSync(path.join(ROOT, file), 'utf8')).version
  const mod = version('.claude-plugin/plugin.json')
  const plugin = version('integrations/codex/.codex-plugin/plugin.json')
  const m = machine({ apps: ['claude', 'codex'], claudeList: '[{"id":"modboard@modboard","version":"0.0.1","enabled":true}]' })
  try {
    fs.mkdirSync(path.join(m.codexHome, 'plugins', 'cache', 'modboard', 'modboard', '0.0.1'), { recursive: true })
    fs.writeFileSync(path.join(m.codexHome, 'config.toml'), '[marketplaces.modboard]\nsource = "x"\n\n[plugins."modboard@modboard"]\nenabled = true\n')
    const st = byId(steps(m))
    assert.equal(st['claude-code'].done, false)
    assert.equal(st['claude-code'].change, `update the mod (0.0.1 → ${mod})`)
    assert.equal(st.codex.change, `update the plugin (0.0.1 → ${plugin})`)
    assert.equal(st['claude-code'].apply(), `updated the mod (0.0.1 → ${mod})`)
    assert.equal(st.codex.apply(), `updated the plugin (0.0.1 → ${plugin})`)
    assert.deepEqual(m.calls().filter(c => !c.includes('plugin list')), ['claude plugin update modboard@modboard', 'codex plugin add modboard@modboard'])
    // Holding this version: nothing to do.
    fs.mkdirSync(path.join(m.codexHome, 'plugins', 'cache', 'modboard', 'modboard', plugin))
    assert.equal(byId(steps(m)).codex.done, true)
  } finally {
    m.done()
  }
})

test("Claude Desktop's other settings are kept, the file is backed up first, and a broken file is never touched", () => {
  const m = machine({ apps: ['desktop'] })
  try {
    fs.writeFileSync(m.desktop, JSON.stringify({ theme: 'dark', mcpServers: { other: { command: 'x' }, modboard: { command: '/bin/sh' } } }))
    const step = byId(steps(m))['claude-desktop']
    assert.match(step.change, /^replace your modboard entry/)
    const said = step.apply()
    const now = JSON.parse(fs.readFileSync(m.desktop, 'utf8'))
    assert.equal(now.theme, 'dark')
    assert.deepEqual(now.mcpServers.other, { command: 'x' })
    assert.equal(now.mcpServers.modboard.args[1], 'mcp')
    const backup = said.match(/in (\S+)\)$/)[1]
    assert.deepEqual(JSON.parse(fs.readFileSync(backup, 'utf8')).mcpServers.modboard, { command: '/bin/sh' })
    // A file that isn't JSON: refused, and left as it was.
    fs.writeFileSync(m.desktop, '{ not json')
    assert.throws(() => byId(steps(m))['claude-desktop'].apply(), /isn't valid JSON/)
    assert.equal(fs.readFileSync(m.desktop, 'utf8'), '{ not json')
  } finally {
    m.done()
  }
})

test('a failing app install is reported, not hidden', () => {
  const m = machine({ apps: ['codex'] })
  try {
    fs.writeFileSync(path.join(m.root, 'bin', 'codex'), '#!/bin/sh\necho "marketplace unreachable" >&2\nexit 3\n')
    assert.throws(() => byId(steps(m)).codex.apply(), /codex plugin marketplace add failed: marketplace unreachable/)
  } finally {
    m.done()
  }
})

// The command: --dry-run lists and changes nothing; without a terminal it
// refuses to change anything unless told --yes (the person agreed in chat).
test('board setup --dry-run lists the plan; run without a terminal it changes nothing', () => {
  const m = machine({ apps: ['codex', 'desktop'] })
  try {
    const run = (...args) => spawnSync(process.execPath, [BIN, 'setup', '--dir', m.project, ...args], { env: { ...process.env, ...m.env, HOME: m.root }, encoding: 'utf8' })
    const dry = run('--dry-run')
    assert.equal(dry.status, 0, dry.stderr)
    assert.match(dry.stdout, /Codex +add the modBOARD plugin/)
    assert.match(dry.stdout, /Claude Code +not installed, skipped/)
    assert.match(dry.stdout, /Nothing changed \(--dry-run\)/)
    const json = JSON.parse(run('--dry-run', '--json').stdout)
    assert.deepEqual(json.steps.map(s => [s.id, s.found]), [['claude-code', false], ['codex', true], ['claude-desktop', true], ['antigravity', false]])
    const real = run()
    assert.equal(real.status, 2)
    assert.match(real.stderr, /asks you at a terminal before it changes your apps/)
    assert.equal(fs.existsSync(m.desktop), false, 'nothing was written')
    assert.deepEqual(m.calls(), [])
    // --yes: the person said yes in the chat, so an agent sets up every app listed.
    const yes = run('--yes')
    assert.equal(yes.status, 0, yes.stderr)
    assert.match(yes.stdout, /✓ Codex/)
    assert.match(yes.stdout, /✓ Claude Desktop/)
    // What works now comes before what needs a restart.
    assert.match(yes.stdout, /See it now: board open --dir "[^"]+"\n\nRestart to load it in your apps:\n(  .+\n)+\nThen, in any of these apps, say:\n  "show the board"/)
    assert.equal(fs.existsSync(m.desktop), true, 'Claude Desktop was set up')
  } finally {
    m.done()
  }
})

test('a mod that is turned off is turned back on, not installed again', () => {
  const m = machine({ apps: ['claude'], claudeList: '[{"id":"modboard@modboard","enabled":false}]' })
  try {
    const st = byId(steps(m))['claude-code']
    assert.equal(st.done, false)
    assert.match(st.change, /^turn the modBOARD mod back on/)
    assert.equal(st.apply(), 'turned the mod back on')
    assert.deepEqual(m.calls().filter(c => !c.includes('plugin list')), ['claude plugin enable modboard@modboard'])
  } finally {
    m.done()
  }
})

test('versions compare as numbers: a newer one held is not "behind", and the update names the newest held', () => {
  const plugin = JSON.parse(fs.readFileSync(path.join(ROOT, 'integrations/codex/.codex-plugin/plugin.json'), 'utf8')).version
  const m = machine({ apps: ['codex'] })
  try {
    fs.mkdirSync(m.codexHome, { recursive: true })
    fs.writeFileSync(path.join(m.codexHome, 'config.toml'), '[marketplaces.modboard]\nsource = "x"\n\n[plugins."modboard@modboard"]\nenabled = true\n')
    const cache = v => fs.mkdirSync(path.join(m.codexHome, 'plugins', 'cache', 'modboard', 'modboard', v), { recursive: true })
    cache('0.0.9')
    cache('0.0.10')
    assert.equal(byId(steps(m)).codex.change, `update the plugin (0.0.10 → ${plugin})`)
    cache('99.0.0')
    assert.equal(byId(steps(m)).codex.done, true, 'a newer plugin is never put back to this one')
  } finally {
    m.done()
  }
})

test("Claude Desktop's entry from another terminal (another PATH) still counts as set up", () => {
  const m = machine({ apps: ['desktop'] })
  try {
    byId(steps(m))['claude-desktop'].apply()
    m.env.PATH = `/opt/elsewhere/bin${path.delimiter}${m.env.PATH}`
    assert.equal(byId(steps(m))['claude-desktop'].done, true)
  } finally {
    m.done()
  }
})

test('setup offers to keep the board out of git, once, and leaves the file as it was otherwise', () => {
  const m = machine()
  try {
    const git = (...args) => spawnSync('git', args, { cwd: m.project, encoding: 'utf8' })
    const setup = (...args) => spawnSync(process.execPath, [BIN, 'setup', ...args], { cwd: m.project, env: { ...m.env, HOME: m.root }, encoding: 'utf8' }).stdout
    // Not a git repo: nothing to offer.
    assert.doesNotMatch(setup('--dry-run'), /gitignore/)
    git('init', '-q')
    const file = path.join(m.project, '.gitignore')
    fs.writeFileSync(file, 'node_modules')
    assert.match(setup('--dry-run'), /\.gitignore +add \.modboard\/ to it/)
    assert.equal(fs.readFileSync(file, 'utf8'), 'node_modules')
    assert.match(setup('--yes'), /✓ \.gitignore +added \.modboard\//)
    assert.equal(fs.readFileSync(file, 'utf8'), 'node_modules\n.modboard/\n')
    assert.match(setup('--yes'), /\.gitignore +already set up/)
    assert.equal(fs.readFileSync(file, 'utf8'), 'node_modules\n.modboard/\n')
    // From a worktree, it is the main checkout's, where the board is.
    git('add', '.')
    git('-c', 'user.name=a', '-c', 'user.email=a@a', 'commit', '-qm', 'x')
    git('worktree', 'add', '-q', '../wt')
    const run = args => {
      const r = spawnSync('git', args, { encoding: 'utf8' })
      if (r.status) throw new Error(r.stderr)
      return r.stdout
    }
    assert.equal(gitignoreStep({ dir: path.join(m.root, 'wt'), git: run, folder: () => '.modboard' }).done, true)
  } finally {
    m.done()
  }
})

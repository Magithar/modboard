// board setup: connects modBOARD to every app on this machine that can show
// it, in one go. For each app it finds, it says what it would change, and
// changes it only when the person says yes:
//
//   Claude Code     installs the mod (also the Claude desktop app's Code tab)
//   Codex           adds the modBOARD plugin
//   Claude Desktop  adds the board to its settings, the file backed up first
//   Antigravity     installs the side panel (board antigravity)
//
// Both installs come from this copy of modBOARD (its folder is the
// marketplace), so the mod and the plugin always match the `board` command,
// and nothing is fetched. Every step can tell whether it is already done, so
// setup can be run again at any time: after an update, or to point the apps
// at another default board.
//
// This file works out the steps and runs them; asking the person is
// bin/board.mjs's. Everything outside it is passed in (where the apps keep
// their settings, how a command runs), so tests use fake apps and files.

import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

// A command on PATH, or null.
export function which(cmd, env = process.env) {
  for (const dir of String(env.PATH ?? '').split(path.delimiter).filter(Boolean)) {
    const file = path.join(dir, cmd)
    try {
      fs.accessSync(file, fs.constants.X_OK)
      if (fs.statSync(file).isFile()) return file
    } catch {}
  }
  return null
}

// Runs a command: { ok, out } with what it printed, never throwing. Slow
// steps (an app's own install) get two minutes.
export function runCommand(cmd, args, { env = process.env, timeout = 120_000 } = {}) {
  try {
    const out = execFileSync(cmd, args, { env, encoding: 'utf8', timeout, stdio: ['ignore', 'pipe', 'pipe'] })
    return { ok: true, out: out.trim() }
  } catch (err) {
    const said = `${err.stderr ?? ''}${err.stdout ?? ''}`.trim() || err.message
    return { ok: false, out: said.split('\n').slice(-3).join(' ') }
  }
}

// Where Claude Desktop keeps its settings, or null where it doesn't run.
export function claudeDesktopConfig(env = process.env) {
  if (env.BOARD_CLAUDE_DESKTOP_CONFIG) return env.BOARD_CLAUDE_DESKTOP_CONFIG
  if (process.platform === 'darwin') return path.join(os.homedir(), 'Library', 'Application Support', 'Claude', 'claude_desktop_config.json')
  if (process.platform === 'win32' && env.APPDATA) return path.join(env.APPDATA, 'Claude', 'claude_desktop_config.json')
  return null
}

const readJson = file => JSON.parse(fs.readFileSync(file, 'utf8'))
// Versions compared as numbers, part by part: 0.12.0 is newer than 0.9.0.
export const compareVersions = (a, b) => {
  const pa = String(a).split(/[.-]/).map(n => parseInt(n, 10) || 0)
  const pb = String(b).split(/[.-]/).map(n => parseInt(n, 10) || 0)
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) if ((pa[i] ?? 0) !== (pb[i] ?? 0)) return (pa[i] ?? 0) - (pb[i] ?? 0)
  return 0
}
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b)

function writeJson(file, value) {
  fs.mkdirSync(path.dirname(file), { recursive: true })
  const tmp = `${file}.${process.pid}.tmp`
  fs.writeFileSync(tmp, JSON.stringify(value, null, 2) + '\n')
  fs.renameSync(tmp, file)
}

// The steps for this machine, in order. Each is
//   { id, app, found, done, change, restart, apply() → what it did }
// found: the app is here; done: nothing to change; change: what apply does.
// home: this copy of modBOARD; bin: its board.mjs; node: this node; dir: the
// default board (the project setup ran in). antigravity: { plugins, install }
// from bin/board.mjs, which owns the panel's install.
export function setupSteps({ home, bin, node = process.execPath, dir, env = process.env, run = runCommand, antigravity }) {
  const steps = []
  // The versions this copy ships: an app holding an older one is offered the
  // update, so `npm update -g modboard` then `board setup` updates them all.
  const shipped = file => {
    try {
      return String(readJson(path.join(home, file)).version ?? '')
    } catch {
      return ''
    }
  }

  // Claude Code, and the Claude desktop app's Code tab, which loads the same
  // plugins.
  {
    const found = !!which('claude', env)
    const want = shipped('.claude-plugin/plugin.json')
    let mod = null
    if (found) {
      const listed = run('claude', ['plugin', 'list', '--json'], { env })
      try {
        if (listed.ok) mod = JSON.parse(listed.out).find(p => /^modboard@/.test(String(p?.id))) ?? null
      } catch {}
    }
    // Only the copy from this folder's marketplace (modboard@modboard) is
    // held to this version: one from another marketplace updates from there.
    const behind = mod?.id === 'modboard@modboard' && !!want && !!mod.version && compareVersions(mod.version, want) < 0
    // Turned off: turned back on, not installed again.
    const off = !!mod && mod.enabled === false
    steps.push({
      id: 'claude-code',
      app: 'Claude Code',
      found,
      done: !!mod && !off && !behind,
      change: behind ? `update the mod (${mod.version} → ${want})` : off ? 'turn the modBOARD mod back on (it is installed, but off)' : 'install the modBOARD mod (the board line, /board, and the board beside your chat in the desktop app)',
      restart: 'Claude Code: start a new session',
      apply() {
        if (off) {
          const e = run('claude', ['plugin', 'enable', mod.id], { env })
          if (!e.ok) throw new Error(`claude plugin enable failed: ${e.out}`)
          if (!behind) return 'turned the mod back on'
        }
        if (behind) {
          const u = run('claude', ['plugin', 'update', mod.id], { env })
          if (!u.ok) throw new Error(`claude plugin update failed: ${u.out}`)
          return `updated the mod (${mod.version} → ${want})`
        }
        const r = run('claude', ['plugin', 'install', 'modboard', '--marketplace', home], { env })
        if (!r.ok) throw new Error(`claude plugin install failed: ${r.out}`)
        return 'installed the mod'
      },
    })
  }

  // Codex: the plugin brings the board widget and the skill.
  {
    const found = !!which('codex', env)
    const codexHome = env.CODEX_HOME ?? path.join(os.homedir(), '.codex')
    const config = path.join(codexHome, 'config.toml')
    const text = fs.existsSync(config) ? fs.readFileSync(config, 'utf8') : ''
    const added = text.includes('[plugins."modboard@modboard"]')
    // Codex keeps each installed version in its cache; adding the plugin
    // again installs this one in its place.
    const want = shipped('integrations/codex/.codex-plugin/plugin.json')
    let held = []
    try {
      held = fs.readdirSync(path.join(codexHome, 'plugins', 'cache', 'modboard', 'modboard'))
    } catch {}
    // The newest version held; behind only when it is older than this one.
    const was = held.filter(v => /^\d/.test(v)).sort(compareVersions).at(-1)
    const behind = added && !!want && !!was && compareVersions(was, want) < 0
    steps.push({
      id: 'codex',
      app: 'Codex',
      found,
      done: added && !behind,
      change: behind ? `update the plugin (${was} → ${want})` : 'add the modBOARD plugin (the live board, and the skill to work from it)',
      restart: 'Codex: quit the ChatGPT app and open it again',
      apply() {
        if (behind) {
          const u = run('codex', ['plugin', 'add', 'modboard@modboard'], { env })
          if (!u.ok) throw new Error(`codex plugin add failed: ${u.out}`)
          return `updated the plugin (${was} → ${want})`
        }
        if (!text.includes('[marketplaces.modboard]')) {
          const m = run('codex', ['plugin', 'marketplace', 'add', home], { env })
          if (!m.ok) throw new Error(`codex plugin marketplace add failed: ${m.out}`)
        }
        const r = run('codex', ['plugin', 'add', 'modboard@modboard'], { env })
        if (!r.ok) throw new Error(`codex plugin add failed: ${r.out}`)
        return 'added the plugin'
      },
    })
  }

  // Claude Desktop: starts its servers in /, so the board is named by --dir,
  // and with a bare PATH, so the entry carries this terminal's: the blocks
  // that run gh or git find them as they do here.
  {
    const file = claudeDesktopConfig(env)
    const found = !!file && fs.existsSync(path.dirname(file))
    const entry = { command: node, args: [bin, 'mcp', '--dir', dir], ...(env.PATH ? { env: { PATH: env.PATH } } : {}) }
    let done = false
    let current = null
    if (found && fs.existsSync(file)) {
      try {
        current = readJson(file)
        // Done when it starts the same board the same way. PATH is left out:
        // it differs from terminal to terminal (nvm, direnv), and the one
        // saved still works.
        const had = current?.mcpServers?.modboard
        done = same(had?.command, entry.command) && same(had?.args, entry.args)
      } catch {
        current = undefined // not valid JSON: apply refuses, below
      }
    }
    steps.push({
      id: 'claude-desktop',
      app: 'Claude Desktop',
      found,
      done,
      change: `${current?.mcpServers?.modboard ? 'replace your modboard entry in' : 'add the board to'} its settings (${file ?? 'no settings file'}), showing ${dir}`,
      restart: 'Claude Desktop: quit it and open it again',
      apply() {
        if (current === undefined) throw new Error(`${file} isn't valid JSON; fix it, then run board setup again`)
        const settings = current && typeof current === 'object' && !Array.isArray(current) ? current : {}
        let backup = null
        if (fs.existsSync(file)) {
          backup = `${file}.before-modboard-${Date.now()}`
          fs.copyFileSync(file, backup)
        }
        settings.mcpServers = { ...(settings.mcpServers ?? {}), modboard: entry }
        writeJson(file, settings)
        return backup ? `added the board (your old settings are in ${backup})` : 'added the board'
      },
    })
  }

  // Antigravity: its side panel, showing this project where a conversation's
  // folder has no board.
  {
    const plugins = antigravity.plugins
    const found = fs.existsSync(path.dirname(path.dirname(plugins)))
    const installed = path.join(plugins, 'modboard')
    let done = false
    const there = fs.existsSync(installed)
    try {
      const sidecar = readJson(path.join(installed, 'sidecars', 'board', 'sidecar.json'))
      const fresh = fs.readFileSync(path.join(installed, 'sidecars', 'board', 'main.mjs'), 'utf8') === fs.readFileSync(path.join(home, 'integrations', 'antigravity', 'modboard', 'sidecars', 'board', 'main.mjs'), 'utf8')
      done = fresh && sidecar.env?.MODBOARD_DEFAULT_DIR === fs.realpathSync(dir) && sidecar.env?.MODBOARD_HOME === fs.realpathSync(home)
    } catch {}
    steps.push({
      id: 'antigravity',
      app: 'Antigravity',
      found,
      done,
      change: there ? `update the modBOARD side panel, showing ${dir} where a conversation has no board` : `install the modBOARD side panel, showing ${dir} where a conversation has no board`,
      restart: 'Antigravity: Customizations > Installed, turn modboard off and on',
      apply() {
        antigravity.install(dir)
        return there ? 'updated the panel' : 'installed the panel'
      },
    })
  }

  return steps
}

// Keep the board out of git: it is runtime state, and names this machine's
// paths. Null outside a git repo, and where the board's folder isn't at the
// top of one (a submodule's). git(args) → what it printed, or throws.
export function gitignoreStep({ dir, git, folder }) {
  let root
  try {
    root = path.dirname(git(['-C', dir, 'rev-parse', '--path-format=absolute', '--git-common-dir']).trim())
    if (fs.realpathSync(git(['-C', root, 'rev-parse', '--show-toplevel']).trim()) !== fs.realpathSync(root)) return null
  } catch {
    return null
  }
  const line = `${folder(root)}/`
  let done = true
  try {
    git(['-C', root, 'check-ignore', '-q', line])
  } catch {
    done = false
  }
  return {
    id: 'gitignore',
    app: '.gitignore',
    found: true,
    done,
    change: `add ${line} to it, to keep the board out of git`,
    ask: `Add ${line} to .gitignore?`,
    apply() {
      const file = path.join(root, '.gitignore')
      const had = fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : ''
      const eol = had.includes('\r\n') ? '\r\n' : '\n'
      fs.appendFileSync(file, `${had && !had.endsWith('\n') ? eol : ''}${line}${eol}`)
      return `added ${line}`
    },
  }
}

// Ready-made blocks: reviewed, fixed commands that show one line about the
// project (its branch, CI, pull requests, changes, last test), for any agent
// through `board blocks`, and in Claude Code's band and pane.
//
// The registry is one list of definitions. Which ones are on is yours, kept in
// your own settings (~/.config/modboard/settings.json, or BOARD_SETTINGS_FILE),
// never in a project, so a project can't switch a block on. Every block has
// the same shape, so a block from the Store can join the list later:
//
//   { id, title, about, needs: ['git', 'gh'], every: ms, timeout: ms,
//     source: 'built-in', view?: 'line', run(ctx) → { text, state } }
//
// `view` names the renderer that draws it (lib/block-data.mjs VIEW_TYPES);
// every ready-made block today is one line.
//
// state: ok · empty (nothing to show) · missing (a tool isn't installed) ·
// auth (gh isn't signed in) · offline · unsafe (the repo's own git config
// could run code) · timeout · error. `text` is one short line for people.
//
// Running a project's tools safely takes more than fixed arguments:
//   - git and gh are looked up on PATH with the project's own folders left
//     out (its bin/, node_modules/.bin, `.`), so a `git` the project ships
//     never runs.
//   - The environment is rebuilt from a short list: no GIT_* or GH_REPO
//     overrides, no pager, no prompts, no optional locks.
//   - git runs with -c overrides that switch off what can run code
//     (core.fsmonitor, hooks, external diff, pagers, network protocols),
//     and before `git status` the repo's own config is read: a local setting
//     that can run a program (a filter, fsmonitor, textconv, an include…)
//     stops the block with "unsafe" rather than run it.
//   - gh never reads the project: it runs outside it, with --repo named.

import { execFile, spawn } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

import { accessCard } from './block-data.mjs'
import { withFileLock } from './lock.mjs'
import { readTimer } from './timer.mjs'
import { getSecret, mask } from './secrets.mjs'
import { readTaskFile } from './taskfile.mjs'
import { LOOKS, ROLES, colourOf, coloursFrom, lookOf } from './colours.mjs'

// ── Settings: which blocks are on ────────────────────────────────────────────

export const settingsFile = () =>
  process.env.BOARD_SETTINGS_FILE ?? path.join(process.env.XDG_CONFIG_HOME ?? path.join(os.homedir(), '.config'), 'modboard', 'settings.json')

const isObject = v => !!v && typeof v === 'object' && !Array.isArray(v)

// For showing: a file that is missing or broken reads as no settings.
function readSettings() {
  try {
    const settings = JSON.parse(fs.readFileSync(settingsFile(), 'utf8'))
    return isObject(settings) ? settings : {}
  } catch {
    return {}
  }
}

// For changing: a missing or empty file is a fresh start, but one that is
// there and can't be read is refused, since saving would replace all it holds.
export function settingsToChange() {
  const refuse = why => Object.assign(new Error(`your settings file can't be read, so nothing was changed: fix ${settingsFile()} (${why})`), { code: 2 })
  let raw
  try {
    raw = fs.readFileSync(settingsFile(), 'utf8')
  } catch (err) {
    if (err.code === 'ENOENT') return {}
    throw refuse(err.message)
  }
  if (!raw.trim()) return {}
  let settings
  try {
    settings = JSON.parse(raw)
  } catch (err) {
    throw refuse(`not valid JSON: ${err.message}`)
  }
  if (!isObject(settings)) throw refuse('not a JSON object')
  return settings
}

function writeSettings(settings) {
  const tmp = `${settingsFile()}.${process.pid}.tmp`
  fs.writeFileSync(tmp, JSON.stringify(settings, null, 2) + '\n')
  fs.renameSync(tmp, settingsFile())
}

// change(settings) changes them in place and returns what to answer; if it
// throws, nothing is saved. One change at a time across processes, so two
// made at once are both kept.
function changeSettings(change) {
  const busy = () => Object.assign(new Error('your settings are busy; try again'), { code: 1 })
  return withFileLock(settingsFile(), busy, mine => {
    const settings = settingsToChange()
    const out = change(settings)
    if (!mine()) throw busy()
    writeSettings(settings)
    return out
  })
}

// What a board shows until you choose: is the code OK, what's next, can I keep
// going. In this order, after Tasks.
export const DEFAULTS = ['ci', 'changes', 'todo', 'limits']

export const enabledIds = () => {
  const on = readSettings().blocks?.enabled
  const known = new Set(allBlocks().map(b => b.id))
  return Array.isArray(on) ? on.filter(id => typeof id === 'string' && known.has(id)) : [...DEFAULTS]
}

// The ones on by default that you haven't chosen yourself: each shows only
// when it has something to say, so a folder with no GitHub remote and no
// task.md isn't told so. Turning one on makes it yours.
export const quietIds = () => {
  const { enabled, quiet } = readSettings().blocks ?? {}
  if (!Array.isArray(enabled)) return [...DEFAULTS]
  return Array.isArray(quiet) ? quiet.filter(id => DEFAULTS.includes(id) && enabled.includes(id)) : []
}
// Whether a block's line is worth a place: always, but for a quiet one that
// has nothing to say (hooks/blocks/checks.tsx has the same rule).
export const worthShowing = line => !quietIds().includes(line.id) || (line.state === 'ok' && !(line.id === 'changes' && line.text === 'clean'))

// Where Tasks sits among the blocks that are on: how many come before it. 0,
// first, until you move it. Kept beside the list and not in it, so an older
// modBOARD reading the same settings finds only blocks it knows.
export const tasksAt = () => {
  const at = readSettings().blocks?.tasksAt
  return Number.isInteger(at) && at > 0 ? Math.min(at, enabledIds().length) : 0
}
// The board's cards in your order: tasks, and the rest as enabledIds has them.
// Some of the rest may be missing: one with nothing to say isn't drawn.
export function inOrder(tasks, rest) {
  const before = new Set(enabledIds().slice(0, tasksAt()))
  return [...rest.filter(b => before.has(b.id)), tasks, ...rest.filter(b => !before.has(b.id))]
}

// The blocks as they are to be kept: on, in this order. `chosen` is the one
// just turned on by name. Access is watched for Needs you even with its card
// off, until you turn it off by name.
// at: Tasks' new place, if it moved; else it stays after the same blocks.
function keepEnabled(settings, ids, { chosen, off, at, ...more } = {}) {
  const place = at ?? enabledIds().slice(0, tasksAt()).filter(id => ids.includes(id)).length
  const quiet = quietIds().filter(id => ids.includes(id) && id !== chosen)
  const { quiet: _, accessOff, tasksAt: __, ...blocks } = settings.blocks ?? {}
  const unwatched = off === 'access' || (accessOff === true && !ids.includes('access'))
  settings.blocks = { ...blocks, ...more, enabled: [...ids], ...(place ? { tasksAt: place } : {}), ...(quiet.length ? { quiet } : {}), ...(unwatched ? { accessOff: true } : {}) }
}

// Whether Needs you reads Access with its card off: allowctl is installed, the
// block is modBOARD's own, and you haven't turned it off.
export const accessWatched = () => {
  const block = blockById('access')
  return block?.source === 'built-in' && !enabledIds().includes('access') && readSettings().blocks?.accessOff !== true
}

// ── Sizes: how many columns each card takes on the board page ───────────────
// Kept with the order, so every app draws the same: { todo: 2 }. A card with
// no size takes its usual width (Tasks two columns, the rest one). The page
// never draws a card wider than the columns it has.
export const SIZE_MAX = 4
const sizable = () => new Set(['tasks', ...allBlocks().map(b => b.id)])

export const blockSizes = () => {
  const raw = readSettings().blocks?.sizes
  const known = sizable()
  const out = {}
  if (raw && typeof raw === 'object' && !Array.isArray(raw))
    for (const [id, n] of Object.entries(raw)) if (known.has(id) && Number.isInteger(n) && n >= 1 && n <= SIZE_MAX) out[id] = n
  return out
}

// A card's size: 1 to SIZE_MAX columns, or null for its usual width.
export function setSize(id, span) {
  return changeSettings(settings => {
    const bad = m => Object.assign(new Error(m), { code: 2 })
    if (typeof id !== 'string' || !sizable().has(id)) throw bad(`no block "${id}"`)
    if (span !== null && (!Number.isInteger(span) || span < 1 || span > SIZE_MAX)) throw bad(`a size is 1 to ${SIZE_MAX} columns`)
    const sizes = { ...blockSizes() }
    if (span === null) delete sizes[id]
    else sizes[id] = span
    settings.blocks = { ...(settings.blocks ?? {}), sizes }
    return { id, size: span }
  })
}

// ── Colours: what each of the board's colours is, in every display ──────────
export const readColours = () => coloursFrom(readSettings().colours)
// What a display needs: the colours, which look they are, and the looks there are.
export const readLook = () => {
  const colours = readColours()
  return { colours, look: lookOf(colours), looks: LOOKS }
}
// A look, whole: whatever was chosen before is replaced.
export function setLook(name) {
  return changeSettings(settings => {
    const look = LOOKS.find(l => l.name === name)
    if (!look) throw Object.assign(new Error(`no look called "${String(name).slice(0, 40)}"; there are ${LOOKS.map(l => l.name).join(', ')}`), { code: 2 })
    settings.colours = { ...look.colours }
    return { look: look.name }
  })
}

// changes: { role: colour }, laid over what is kept; a role's default (or
// 'default') puts it back. All or nothing.
export function setColours(changes) {
  return changeSettings(settings => {
    const bad = m => Object.assign(new Error(m), { code: 2 })
    if (!isObject(changes)) throw bad('colours: give each role its colour')
    const next = coloursFrom(settings.colours)
    for (const [role, input] of Object.entries(changes)) {
      if (!Object.hasOwn(ROLES, role)) throw bad(`no colour called "${role}"; there are ${Object.keys(ROLES).join(', ')}`)
      const name = colourOf(role, input)
      if (name === null) throw bad(`"${String(input).slice(0, 40)}" isn't a colour here; try blue, cyan or #ff8800`)
      if (name) next[role] = name
      else delete next[role]
    }
    settings.colours = next
    return next
  })
}

// The blocks that are on, in your order: one turned on goes to the end,
// one turned off leaves the rest where they are.
function withEnabled(id, on) {
  const now = enabledIds().filter(b => b !== id)
  return on ? [...now, id] : now
}

export function setEnabled(id, on) {
  return changeSettings(settings => {
    if (!blockById(id)) throw Object.assign(new Error(`no block "${id}"; board blocks --all lists them`), { code: 4 })
    keepEnabled(settings, withEnabled(id, on), on ? { chosen: id } : { off: id })
    return { id, enabled: on }
  })
}

// Which blocks are on, and in what order, all at once (the board's Blocks
// list). Only names of blocks that exist; it can't add or change one. 'tasks'
// among them says where Tasks goes; without it, Tasks stays where it is.
export function setBlocks(ids) {
  return changeSettings(settings => {
    const bad = m => Object.assign(new Error(m), { code: 2 })
    if (!Array.isArray(ids) || ids.length > 64) throw bad('blocks: a list of block names')
    const known = new Set(['tasks', ...allBlocks().map(b => b.id)])
    const seen = new Set()
    for (const id of ids) {
      if (typeof id !== 'string' || !known.has(id)) throw bad(`no block "${id}"`)
      if (seen.has(id)) throw bad(`"${id}" is listed twice`)
      seen.add(id)
    }
    const at = ids.indexOf('tasks')
    const enabled = ids.filter(id => id !== 'tasks')
    keepEnabled(settings, enabled, at >= 0 ? { at } : {})
    return { enabled }
  })
}

// The names of the secrets you set (board secret), never their values.
export const secretNames = () => {
  const n = readSettings().secrets
  return Array.isArray(n) ? n.filter(x => typeof x === 'string') : []
}
export function rememberSecret(name, present) {
  return changeSettings(settings => {
    const names = new Set(secretNames())
    present ? names.add(name) : names.delete(name)
    settings.secrets = [...names].sort()
  })
}

// ── Your own blocks: a command you wrote, as a line ──────────────────────────
//
// Kept in your settings only (blocks.commands), never in a project, so
// opening someone else's repo can't make a display run its commands; adding
// one asks you at a terminal (board blocks add). It runs in the project's
// root, through your shell (it's a command line you wrote), with your
// environment, except that PATH leaves out the project's own folders, as for
// the built-ins, so a `git` a repo ships never stands in for yours. It shows
// its first line of output, up to 500 characters; a longer one ends in "…",
// so a cut never passes for the whole line. An error keeps to 60.

export const COMMAND_ID = /^[a-z][a-z0-9-]{0,15}$/
const COMMAND_MAX = 500
const OUTPUT_MAX = 500
const EVERY = { min: 5_000, default: 30_000 }

const commandSettings = () => {
  const c = readSettings().blocks?.commands
  return c && typeof c === 'object' && !Array.isArray(c) ? c : {}
}

function shellFor(line) {
  return process.platform === 'win32'
    ? [process.env.ComSpec || 'cmd.exe', ['/d', '/s', '/c', line]]
    : ['/bin/sh', ['-c', line]]
}

const ENV_NAME = /^[A-Z_][A-Z0-9_]{0,63}$/

// Access runs allowctl, which modBOARD doesn't install. The shell's own words
// ("command not found", "unexpected argument") don't say what to do; these do.
// null when it is something else, which then shows as it is.
const ALLOWCTL = /^\s*(?:"[^"]*[\\/])?(?:[^\s"]*[\\/])?allowctl(?:\.exe)?"?(?:\s|$)/
function allowctlHelp(line, status, stderr) {
  if (!ALLOWCTL.test(line)) return null
  if (status === 127 || status === 9009 || /is not recognized as an internal or external command/.test(stderr))
    return { state: 'missing', text: 'needs allowctl: github.com/Magithar/allowctl#install' }
  if (/unexpected argument '--(?:card|line|names)'/.test(stderr))
    return { state: 'missing', text: 'needs a newer allowctl: github.com/Magithar/allowctl#install' }
  return null
}

function commandBlock(id, { run: line, title, every, secrets }) {
  const wants = secrets && typeof secrets === 'object' ? Object.entries(secrets).filter(([k, v]) => ENV_NAME.test(k) && typeof v === 'string') : []
  return {
    id,
    title: typeof title === 'string' && title ? title : id,
    about: `your own: ${line}${wants.length ? `  (secrets: ${wants.map(([k, v]) => `${k}=${v}`).join(', ')})` : ''}`,
    needs: [],
    every: Number.isFinite(every) && every >= EVERY.min ? every : EVERY.default,
    timeout: 10_000,
    source: 'yours',
    async run(ctx) {
      const [sh, args] = shellFor(line)
      // The secrets it asked for, from the keychain, as environment variables;
      // whatever it prints, their values are masked.
      const given = {}
      for (const [name, secret] of wants) {
        let value
        try {
          value = getSecret(secret)
        } catch (err) {
          return { state: 'missing', text: err.message.slice(0, 60) }
        }
        if (value == null) return { state: 'missing', text: `needs secret ${secret}: board secret set ${secret}`.slice(0, 60) }
        given[name] = value
      }
      const env = { ...process.env, ...given, PATH: safePath(ctx.root), NO_COLOR: '1', PAGER: 'cat', GIT_PAGER: 'cat', GIT_TERMINAL_PROMPT: '0' }
      const r = await runGroup(sh, args, { cwd: ctx.root, env, timeout: ctx.timeout })
      if (r.timedOut) return TIMED_OUT
      const values = Object.values(given)
      const lines = s => mask(s, values).split('\n').map(l => l.trim()).filter(Boolean)
      const first = s => lines(s)[0]
      const help = r.status === 0 ? null : allowctlHelp(line, r.status, r.stderr)
      if (help) return help
      if (r.status !== 0) return { state: 'error', text: (first(r.stderr) ?? first(r.stdout) ?? `exited ${r.status}`).slice(0, 60) }
      const [text, more] = lines(r.stdout)
      if (!text) return { state: 'empty', text: 'no output' }
      // A second line may be a card, which the Board, modPanel and `board blocks`
      // draw; everywhere else shows the first.
      const access = more ? accessCard(more) : null
      return { state: 'ok', text: text.length > OUTPUT_MAX ? `${text.slice(0, OUTPUT_MAX - 1)}…` : text, ...(access ? { access } : {}) }
    },
  }
}

const commandBlocks = () =>
  Object.entries(commandSettings())
    .filter(([id, c]) => COMMAND_ID.test(id) && !BLOCKS.some(b => b.id === id) && typeof c?.run === 'string' && c.run.trim())
    .map(([id, c]) => commandBlock(id, c))

// Access, ready-made: there once allowctl is installed. One of your own named
// access (board blocks add access) takes its place.
const accessBlock = () => ({
  ...commandBlock('access', { run: 'allowctl status --line --card', title: 'Access', every: 60_000 }),
  about: 'what your agents may do without asking, checked by allowctl',
  needs: ['allowctl'],
  source: 'built-in',
})

export const allBlocks = () => {
  const yours = commandBlocks()
  const access = !yours.some(b => b.id === 'access') && findTool('allowctl', projectRoot(process.cwd()))
  return [...BLOCKS, ...yours, ...(access ? [accessBlock()] : [])]
}

// Add (or replace) one of your own blocks, and turn it on.
export function addCommandBlock(id, line, { title, every, secrets } = {}) {
  return changeSettings(settings => {
    const bad = m => Object.assign(new Error(m), { code: 2 })
    if (!COMMAND_ID.test(id ?? '')) throw bad('a block name is lowercase letters, digits and dashes, up to 16, starting with a letter')
    if (BLOCKS.some(b => b.id === id)) throw bad(`"${id}" is a ready-made block's name`)
    if (typeof line !== 'string' || !line.trim()) throw bad('a block needs a command: --run "<command>"')
    if (line.length > COMMAND_MAX) throw bad(`a command is at most ${COMMAND_MAX} characters`)
    for (const [k, v] of Object.entries(secrets ?? {}))
      if (!ENV_NAME.test(k) || typeof v !== 'string' || !v) throw bad(`--secret takes VAR=name, like GH_TOKEN=github (got ${k}=${v})`)
    const commands = { ...commandSettings(), [id]: { run: line.trim(), ...(title ? { title } : {}), ...(every ? { every } : {}), ...(secrets && Object.keys(secrets).length ? { secrets } : {}) } }
    const enabled = enabledIds().filter(b => b !== id)
    keepEnabled(settings, [...enabled, id], { chosen: id, commands })
    return { id, added: true }
  })
}

export function removeCommandBlock(id) {
  return changeSettings(settings => {
    const commands = { ...commandSettings() }
    if (!(id in commands)) throw Object.assign(new Error(`no block of your own named "${id}"`), { code: 4 })
    delete commands[id]
    keepEnabled(settings, enabledIds().filter(b => b !== id), { off: id, commands })
    return { id, removed: true }
  })
}

// ── Finding tools outside the project ────────────────────────────────────────

const real = p => {
  try {
    return fs.realpathSync(p)
  } catch {
    return null
  }
}
const within = (p, root) => !!p && !!root && (p === root || p.startsWith(root + path.sep))

// The project's root: the nearest folder above cwd with a .git, else cwd.
// Found by looking, not by running git.
export function projectRoot(cwd) {
  for (let d = path.resolve(cwd); ; d = path.dirname(d)) {
    if (fs.existsSync(path.join(d, '.git'))) return real(d) ?? d
    if (path.dirname(d) === d) return real(cwd) ?? path.resolve(cwd)
  }
}

// PATH with what a project could plant in it left out: relative entries, `.`,
// anything inside the project, and any node_modules folder.
export function safePath(root, pathEnv = process.env.PATH ?? '') {
  return pathEnv
    .split(path.delimiter)
    .filter(d => d && path.isAbsolute(d) && !d.split(path.sep).includes('node_modules'))
    .filter(d => !within(real(d) ?? d, root))
    .join(path.delimiter)
}

// A tool's absolute path on the safe PATH, its real file outside the project,
// or null.
export function findTool(name, root, pathEnv) {
  for (const dir of safePath(root, pathEnv).split(path.delimiter)) {
    if (!dir) continue
    const at = path.join(dir, name)
    try {
      fs.accessSync(at, fs.constants.X_OK)
    } catch {
      continue
    }
    const target = real(at)
    if (target && fs.statSync(target).isFile() && !within(target, root)) return at
  }
  return null
}

// The environment a tool runs with: a short list kept from yours, the rest
// set so nothing prompts, pages or takes a lock another agent needs.
const KEEP = ['HOME', 'USER', 'LOGNAME', 'LANG', 'LC_ALL', 'LC_CTYPE', 'TMPDIR', 'XDG_CONFIG_HOME', 'SSH_AUTH_SOCK',
  'GH_TOKEN', 'GITHUB_TOKEN', 'GH_HOST', 'GH_ENTERPRISE_TOKEN', 'GITHUB_ENTERPRISE_TOKEN', 'GH_CONFIG_DIR',
  'HTTPS_PROXY', 'HTTP_PROXY', 'NO_PROXY', 'https_proxy', 'http_proxy', 'no_proxy', 'SSL_CERT_FILE', 'SSL_CERT_DIR']

export function toolEnv(root) {
  const env = {}
  for (const k of KEEP) if (process.env[k] !== undefined) env[k] = process.env[k]
  return {
    ...env,
    PATH: safePath(root),
    GIT_TERMINAL_PROMPT: '0',
    GIT_OPTIONAL_LOCKS: '0',
    GIT_PAGER: 'cat',
    PAGER: 'cat',
    GH_PAGER: 'cat',
    GH_PROMPT_DISABLED: '1',
    GH_NO_UPDATE_NOTIFIER: '1',
    NO_COLOR: '1',
  }
}

// Run a tool by its absolute path, never a shell. Resolves with its output,
// or a timeout, however it ends.
function run(file, args, { cwd, env, timeout }) {
  return new Promise(resolve => {
    execFile(file, args, { cwd, env, timeout, killSignal: 'SIGKILL', maxBuffer: 4 * 1024 * 1024, windowsHide: true }, (err, stdout, stderr) => {
      if (err?.killed || err?.signal === 'SIGKILL') return resolve({ status: null, stdout: '', stderr: '', timedOut: true })
      resolve({ status: err ? (typeof err.code === 'number' ? err.code : 1) : 0, stdout: String(stdout), stderr: String(stderr), error: err && typeof err.code !== 'number' ? err : null })
    })
  })
}

// Run your own command as a process group of its own, so that when it times
// out everything it started goes with it, not only the shell. Being in its
// own group, Ctrl+C at the terminal doesn't reach it, so while one runs, this
// process ending (or being told to) ends it too.
const OUTPUT_BYTES = 4 * 1024 * 1024
const groups = new Set()
const ENDINGS = ['SIGINT', 'SIGTERM', 'SIGHUP']

function killGroup(child) {
  if (!child.pid) return
  if (process.platform === 'win32') {
    spawn(path.join(process.env.SystemRoot ?? 'C:\\Windows', 'System32', 'taskkill.exe'), ['/pid', String(child.pid), '/t', '/f'], { stdio: 'ignore', windowsHide: true }).on('error', () => child.kill('SIGKILL'))
    return
  }
  try {
    process.kill(-child.pid, 'SIGKILL')
  } catch {}
}
const killGroups = () => {
  for (const child of groups) killGroup(child)
}
function ending(signal) {
  killGroups()
  for (const s of ENDINGS) process.off(s, ending)
  // Whoever else listens decides what the signal does; with nobody, it ends us.
  if (!process.listenerCount(signal)) process.kill(process.pid, signal)
}
function track(child) {
  if (!groups.size) {
    process.on('exit', killGroups)
    for (const s of ENDINGS) process.on(s, ending)
  }
  groups.add(child)
}
function untrack(child) {
  if (!groups.delete(child) || groups.size) return
  process.off('exit', killGroups)
  for (const s of ENDINGS) process.off(s, ending)
}

function runGroup(file, args, { cwd, env, timeout }) {
  return new Promise(resolve => {
    const child = spawn(file, args, { cwd, env, detached: process.platform !== 'win32', windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] })
    track(child)
    const out = { stdout: '', stderr: '' }
    let done = false
    const finish = result => {
      if (done) return
      done = true
      clearTimeout(timer)
      untrack(child)
      child.stdout?.destroy()
      child.stderr?.destroy()
      resolve(result)
    }
    const timer = setTimeout(() => {
      killGroup(child)
      finish({ status: null, stdout: '', stderr: '', timedOut: true })
    }, timeout)
    for (const from of ['stdout', 'stderr']) {
      child[from]?.setEncoding('utf8')
      child[from]?.on('data', chunk => {
        out[from] += chunk
        if (out[from].length <= OUTPUT_BYTES) return
        killGroup(child)
        finish({ status: 1, stdout: '', stderr: 'too much output' })
      })
    }
    child.on('error', err => finish({ status: 1, stdout: '', stderr: err.message }))
    child.on('close', code => finish({ status: code ?? 1, ...out }))
  })
}

// ── git, hardened ────────────────────────────────────────────────────────────

// -c overrides that beat the repo's own config for anything our commands
// could be made to run.
const GIT_SAFE = [
  '-c', 'core.fsmonitor=false',
  '-c', 'core.hooksPath=/dev/null',
  '-c', 'core.pager=cat',
  '-c', 'core.untrackedCache=false',
  '-c', 'diff.external=',
  '-c', 'protocol.allow=never',
  '-c', 'submodule.recurse=false',
  '--no-optional-locks',
]

// Settings in a repo's own config (or a file it includes) that can make the
// commands we run start a program and that -c can't switch off by name:
// filter drivers, which `git status` may run to check whether a file
// changed, and diff drivers. (core.fsmonitor, hooks, pagers, external diff
// and protocols are overridden in GIT_SAFE; the rest of git's program-running
// settings, such as editors, ssh, credential helpers and merge drivers, are
// used only by commands the blocks never run.) Global and system config are
// yours and are trusted.
const UNSAFE_KEY = /^(filter\..+\.(clean|smudge|process)|diff\..+\.(textconv|command))$/i
const TRUSTED_SCOPES = new Set(['global', 'system', 'unknown'])

export async function git(ctx, args, { scan = false } = {}) {
  const file = ctx.tools.git
  if (!file) return { missing: 'git' }
  const opts = { cwd: ctx.cwd, env: ctx.env, timeout: ctx.timeout }
  if (scan) {
    const listed = await run(file, [...GIT_SAFE, 'config', '--list', '--show-scope', '--name-only'], opts)
    if (listed.timedOut) return { timedOut: true }
    const risky = listed.stdout
      .split('\n')
      .map(l => l.split('\t'))
      .filter(([scope, key]) => key && !TRUSTED_SCOPES.has(scope) && UNSAFE_KEY.test(key))
      .map(([, key]) => key)
    if (risky.length) return { unsafe: [...new Set(risky)] }
  }
  return run(file, [...GIT_SAFE, ...args], opts)
}

// Where a board is kept, as git status names it; .agent-board/ is from before the rename.
const OWN_FOLDERS = new Set(['.modboard/', '.agent-board/'])

// owner/name from a GitHub remote URL, or null.
export function githubRepo(url) {
  const m = /^(?:https?:\/\/(?:[^@/]+@)?github\.com\/|(?:ssh:\/\/)?git@github\.com[:/])([\w.-]+)\/([\w.-]+?)(?:\.git)?\/?$/i.exec(url.trim())
  return m ? `${m[1]}/${m[2]}` : null
}

// ── gh, outside the project ──────────────────────────────────────────────────

// What a failed gh call means, in words a person can act on.
export function ghFailure(stderr) {
  const s = stderr.toLowerCase()
  if (/gh auth login|not logged in|authentication required|bad credentials|http 401|requires authentication/.test(s)) return { state: 'auth', text: 'gh not signed in · run gh auth login' }
  if (/error connecting|could not resolve|no such host|dial tcp|network is unreachable|tls handshake|timeout|i\/o timeout|connection refused|enotfound/.test(s))
    return { state: 'offline', text: "offline · can't reach GitHub" }
  if (/http 404|could not resolve to a repository|not found/.test(s)) return { state: 'error', text: 'no access to this repo on GitHub' }
  if (/http 403|rate limit/.test(s)) return { state: 'error', text: 'GitHub refused: rate limit or permissions' }
  const line = stderr.split('\n').map(l => l.trim()).find(Boolean) ?? 'gh failed'
  return { state: 'error', text: line.slice(0, 60) }
}

async function gh(ctx, args) {
  const file = ctx.tools.gh
  if (!file) return { missing: 'gh' }
  // gh runs outside the project, with the repo named, so it never reads it.
  return run(file, args, { cwd: os.tmpdir(), env: ctx.env, timeout: ctx.timeout })
}

// The GitHub repo and branch the project is on, or what's wrong.
async function githubContext(ctx) {
  const remote = await git(ctx, ['remote', 'get-url', 'origin'])
  if (remote.missing) return { result: missing(remote.missing) }
  if (remote.timedOut) return { result: TIMED_OUT }
  if (remote.status !== 0) return { result: { state: 'empty', text: 'no origin remote' } }
  const repo = githubRepo(remote.stdout)
  if (!repo) return { result: { state: 'empty', text: 'origin is not on GitHub' } }
  const head = await git(ctx, ['symbolic-ref', '--short', '-q', 'HEAD'])
  return { repo, branch: head.status === 0 ? head.stdout.trim() : '' }
}

// ── The blocks ───────────────────────────────────────────────────────────────

const TIMED_OUT = { state: 'timeout', text: 'timed out' }
const TOOL = { git: 'git', gh: 'gh (GitHub CLI)' }
const missing = tool => ({ state: 'missing', text: `needs ${TOOL[tool] ?? tool}` })
const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`

export function ago(ms) {
  const min = Math.max(0, Math.floor(ms / 60_000))
  if (min < 1) return 'just now'
  if (min < 60) return `${min} min ago`
  const h = Math.floor(min / 60)
  return h < 24 ? `${h} h ago` : `${Math.floor(h / 24)} d ago`
}

// Is an agent connected? In name order, so none moves, each with when it was
// last seen: '' within the last 90 seconds. Codex sends no check-in, so one
// not seen for a while isn't "gone"; the board drops an agent when it is.
// In the page's words (lib/web/board.html, heldFor), as the panel's are too.
const held = ms => {
  const min = Math.max(1, Math.floor(ms / 60_000))
  return min < 60 ? `${min} m` : min < 1440 ? `${Math.floor(min / 60)} h` : `${Math.floor(min / 1440)} d`
}
export const agentsSeen = (agents, now = Date.now()) =>
  [...agents]
    .sort((a, b) => a.name.localeCompare(b.name, 'en', { numeric: true }))
    .map(a => {
      const quiet = now - Date.parse(a.lastSeen)
      return { name: a.name, seen: quiet < 90_000 ? '' : `seen ${held(quiet)} ago` }
    })
export const agentsLine = (agents, now) => agentsSeen(agents, now).map(a => (a.seen ? `${a.name} (${a.seen})` : a.name)).join(', ')

// ── Limits: your plan's usage, from each agent you use ───────────────────────
//
// Each agent knows its own limits, so each is read where it keeps them:
//  - Claude Code tells the mod (hooks/register.tsx, on session.measure), and
//    the mod saves each reading here (board limits);
//  - Codex writes them into its own session logs (~/.codex/sessions), with
//    every reply: the newest log's last reading is read, nothing else in it;
//  - Antigravity keeps them in its own local server, which its View Usage
//    menu asks: the board asks the same, on this machine only, with the port
//    and token Antigravity leaves for its own tools (~/.gemini/antigravity/
//    daemon). Not an API made for plugins, so a reply it doesn't understand
//    is no reading, never a guess.
// A reading is your account's, not a project's, so Claude's sits beside your
// settings. Only kinds, percents and reset times are kept: no tokens, no costs.

export const limitsFile = () => path.join(path.dirname(settingsFile()), 'limits.json')
const LIMIT_KIND = /^[a-z0-9_]{1,32}$/
// A reading older than this says how old it is: no session has measured since.
const LIMITS_STALE_MS = 30 * 60_000
const LIMIT_LABEL = { five_hour: '5-hour limit', spend_limit: 'spend limit', seven_day: 'weekly limit' }

// Each Claude Code session's context, one file per session (its board name),
// beside the limits: { session, percent, at }. A session that ends removes
// its own; one that stopped without saying so is left off after a while.
export const contextDir = () => path.join(path.dirname(settingsFile()), 'context')
const SESSION_NAME = /^[\w .:@-]{1,40}$/
const contextFile = session => path.join(contextDir(), `${session.replace(/[^a-z0-9-]/gi, '_')}.json`)
const CONTEXT_GONE_MS = 6 * 3_600_000

function writeJson(file, value) {
  fs.mkdirSync(path.dirname(file), { recursive: true })
  const tmp = `${file}.${process.pid}.tmp`
  fs.writeFileSync(tmp, JSON.stringify(value) + '\n')
  fs.renameSync(tmp, file)
}

export function saveLimits(reading, now = Date.now()) {
  const bad = () => Object.assign(new Error('limits: {"limits":[{"kind","percentUsed","resetsAt"}], "context":{"session","percent"}}'), { code: 2 })
  if (!reading || typeof reading !== 'object') throw bad()
  const ctx = reading.context
  const hasContext = ctx && typeof ctx === 'object' && typeof ctx.session === 'string' && SESSION_NAME.test(ctx.session)
  if (!Array.isArray(reading.limits) && !hasContext) throw bad()
  const saved = {}
  if (hasContext) {
    if (ctx.ended === true) {
      fs.rmSync(contextFile(ctx.session), { force: true })
      saved.context = 'removed'
    } else if (Number.isFinite(ctx.percent)) {
      writeJson(contextFile(ctx.session), { session: ctx.session, percent: Math.min(100, Math.max(0, ctx.percent)), at: new Date(now).toISOString() })
      saved.context = ctx.session
    }
  }
  if (!Array.isArray(reading.limits)) return saved
  const limits = reading.limits
    .slice(0, 8)
    .filter(l => l && typeof l.kind === 'string' && LIMIT_KIND.test(l.kind) && Number.isFinite(l.percentUsed))
    .map(l => ({
      kind: l.kind,
      percentUsed: Math.min(100, Math.max(0, l.percentUsed)),
      ...(typeof l.resetsAt === 'string' && !Number.isNaN(Date.parse(l.resetsAt)) ? { resetsAt: new Date(l.resetsAt).toISOString() } : {}),
    }))
  // A session with no plan limits to tell (an API key) keeps the last ones.
  if (limits.length) writeJson(limitsFile(), { at: new Date(now).toISOString(), limits })
  return { ...saved, limits: limits.length }
}

// The Claude Code sessions' context bars, newest first.
function claudeContexts(now) {
  let names
  try {
    names = fs.readdirSync(contextDir()).filter(n => n.endsWith('.json'))
  } catch {
    return []
  }
  return names
    .map(n => {
      try {
        return JSON.parse(fs.readFileSync(path.join(contextDir(), n), 'utf8'))
      } catch {
        return null
      }
    })
    .filter(c => c && typeof c.session === 'string' && SESSION_NAME.test(c.session) && Number.isFinite(c.percent) && typeof c.at === 'string' && now - Date.parse(c.at) < CONTEXT_GONE_MS)
    .sort((a, b) => Date.parse(b.at) - Date.parse(a.at))
    .slice(0, 6)
    .map(c => ({ kind: 'context', label: `context · ${c.session}`, percentUsed: c.percent, at: c.at }))
}

// Claude's last reading, as the mod saved it: the 5-hour and weekly
// windows, as Claude's own usage menu shows them. Then each session's
// context bar.
function claudeLimits(now) {
  let r = null
  try {
    r = JSON.parse(fs.readFileSync(limitsFile(), 'utf8'))
  } catch {}
  const plan =
    r && typeof r.at === 'string' && Array.isArray(r.limits)
      ? r.limits
          .filter(l => l && LIMIT_KIND.test(l.kind) && Number.isFinite(l.percentUsed))
          .map(l => ({ kind: l.kind, label: LIMIT_LABEL[l.kind] ?? l.kind.replace(/_/g, ' '), percentUsed: l.percentUsed, resetsAt: l.resetsAt, at: r.at }))
      : []
  const limits = [...plan, ...claudeContexts(now)]
  if (!limits.length) return null
  return { at: limits.map(l => l.at).sort().at(-1), limits }
}

export const codexHome = () => process.env.CODEX_HOME ?? path.join(os.homedir(), '.codex')
// Codex's logs can run to hundreds of MB: only the end of the newest is read,
// and only a few logs are tried.
const CODEX_TAIL = 2 * 1024 * 1024
const CODEX_TRIES = 3
const windowLabel = min => (min === 300 ? '5-hour limit' : min === 10080 ? 'weekly limit' : min % 1440 === 0 ? `${min / 1440}-day limit` : min % 60 === 0 ? `${min / 60}-hour limit` : `${min}-min limit`)

// Codex's session logs, newest first: sessions/<year>/<month>/<day>/rollout-*.jsonl.
// A log is filed by the day its session began and grows while it runs, so
// they're sorted by when they last changed.
function codexLogs() {
  const found = []
  const walk = (dir, depth) => {
    let names
    try {
      names = fs.readdirSync(dir, { withFileTypes: true })
    } catch {
      return
    }
    for (const n of names) {
      if (found.length > 5000) return
      const p = path.join(dir, n.name)
      if (n.isDirectory() && depth < 3 && /^\d+$/.test(n.name)) walk(p, depth + 1)
      else if (n.isFile() && depth === 3 && /^rollout-.*\.jsonl$/.test(n.name)) {
        try {
          found.push({ p, at: fs.statSync(p).mtimeMs })
        } catch {}
      }
    }
  }
  walk(path.join(codexHome(), 'sessions'), 0)
  return found.sort((a, b) => b.at - a.at).map(f => f.p)
}

// The last rate-limit reading in the end of one log, or null.
function lastCodexReading(file) {
  let fd
  try {
    fd = fs.openSync(file, 'r')
    const size = fs.fstatSync(fd).size
    const len = Math.min(size, CODEX_TAIL)
    const buf = Buffer.alloc(len)
    fs.readSync(fd, buf, 0, len, size - len)
    const lines = buf.toString('utf8').split('\n')
    for (let i = lines.length - 1; i >= 0; i--) {
      if (!lines[i].includes('"rate_limits"')) continue
      let e
      try {
        e = JSON.parse(lines[i])
      } catch {
        continue // the first line of the tail is usually cut
      }
      const rl = e?.payload?.type === 'token_count' ? e.payload.rate_limits : null
      if (rl && typeof e.timestamp === 'string') return { at: e.timestamp, rl, info: e.payload.info }
    }
  } catch {
  } finally {
    if (fd !== undefined) fs.closeSync(fd)
  }
  return null
}

function codexLimits() {
  for (const file of codexLogs().slice(0, CODEX_TRIES)) {
    const r = lastCodexReading(file)
    if (!r) continue
    const limits = ['primary', 'secondary']
      .map(k => r.rl[k])
      .filter(w => w && Number.isFinite(w.used_percent) && Number.isInteger(w.window_minutes) && w.window_minutes > 0)
      .map(w => ({
        kind: `codex_${w.window_minutes}m`,
        label: windowLabel(w.window_minutes),
        percentUsed: w.used_percent,
        resetsAt: Number.isFinite(w.resets_at) ? new Date(w.resets_at * 1000).toISOString() : undefined,
      }))
    // How full the session's context is: the last request's input against
    // the model's window, as Codex itself logs them.
    const used = r.info?.last_token_usage?.input_tokens
    const window = r.info?.model_context_window
    if (Number.isFinite(used) && Number.isFinite(window) && window > 0) limits.push({ kind: 'codex_context', label: 'context', percentUsed: (used / window) * 100 })
    return { at: r.at, limits }
  }
  return null
}

export const antigravityDaemonDir = () => process.env.ANTIGRAVITY_DAEMON_DIR ?? path.join(os.homedir(), '.gemini', 'antigravity', 'daemon')
const AG_TIMEOUT_MS = 1_500
const agWindow = w => (w === '5h' ? '5-hour limit' : w === 'weekly' ? 'weekly limit' : w === 'daily' ? 'daily limit' : `${w} limit`)

// Antigravity's usage, as its View Usage menu shows it: each group of models
// ("Gemini Models", "Claude and GPT models") with its windows. Read live, so
// only while Antigravity runs; null when it isn't, or answers otherwise.
async function antigravityLimits(now) {
  let hub
  try {
    const dir = antigravityDaemonDir()
    const newest = fs
      .readdirSync(dir)
      .filter(n => /^hub_\d+\.json$/.test(n))
      .map(n => path.join(dir, n))
      .sort((a, b) => fs.statSync(b).mtimeMs - fs.statSync(a).mtimeMs)[0]
    hub = newest && JSON.parse(fs.readFileSync(newest, 'utf8'))
  } catch {
    return null
  }
  const port = hub?.httpPort
  if (!Number.isInteger(port) || port < 1 || port > 65535 || typeof hub.csrfToken !== 'string' || !hub.csrfToken) return null
  let body
  try {
    const res = await fetch(`http://127.0.0.1:${port}/exa.language_server_pb.LanguageServerService/RetrieveUserQuotaSummary`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'connect-protocol-version': '1', 'x-codeium-csrf-token': hub.csrfToken },
      body: '{}',
      signal: AbortSignal.timeout(AG_TIMEOUT_MS),
    })
    if (!res.ok) return null
    body = await res.json()
  } catch {
    return null
  }
  const groups = Array.isArray(body?.response?.groups) ? body.response.groups : []
  const limits = groups.slice(0, 8).flatMap(g =>
    (Array.isArray(g?.buckets) ? g.buckets : [])
      .filter(b => b && Number.isFinite(b.remainingFraction) && typeof b.window === 'string' && /^[a-z0-9]{1,16}$/i.test(b.window))
      .slice(0, 4)
      .map(b => ({
        kind: `ag_${String(b.bucketId ?? b.window).replace(/[^a-z0-9_-]/gi, '').slice(0, 32)}`,
        label: `${String(g.displayName ?? 'models').replace(/\s*models?$/i, '').slice(0, 40)} · ${agWindow(b.window)}`,
        percentUsed: (1 - b.remainingFraction) * 100,
        resetsAt: typeof b.resetTime === 'string' ? b.resetTime : undefined,
      })),
  )
  return { at: new Date(now).toISOString(), limits }
}

// Every agent with a reading, newest first. One not used in a week has
// nothing current to say, and is left off.
const LIMIT_AGENTS = [
  { agent: 'Claude', read: claudeLimits },
  { agent: 'Codex', read: codexLimits },
  { agent: 'Antigravity', read: antigravityLimits },
]
const LIMITS_GONE_MS = 7 * 86_400_000

// The text for some meters, one part per agent, saying when an old reading
// was taken: "Codex: 5-hour limit 16% · weekly limit 33% (read 2 h ago)".
// Every agent's latest reading, as meters, newest agent first; null when
// none has read any lately. Shared by the Limits and Context blocks.
async function limitMeters(ctx) {
  const readings = (await Promise.all(LIMIT_AGENTS.map(async ({ agent, read }) => ({ agent, r: await read(ctx.now) }))))
    .filter(({ r }) => r && r.limits.length && ctx.now - Date.parse(r.at) < LIMITS_GONE_MS)
    .sort((a, b) => Date.parse(b.r.at) - Date.parse(a.r.at))
  if (!readings.length) return null
  return readings.flatMap(({ agent, r }) =>
    r.limits.map(l => {
      const reset = l.resetsAt && !Number.isNaN(Date.parse(l.resetsAt)) ? Date.parse(l.resetsAt) : null
      const passed = reset !== null && reset <= ctx.now
      return {
        agent,
        kind: l.kind,
        label: l.label,
        percent: passed ? 0 : Math.round(Math.min(100, Math.max(0, l.percentUsed))),
        ...(reset !== null && !passed ? { resetsAt: new Date(reset).toISOString() } : {}),
        // Its window reset since the reading: what's used now is unknown until
        // the agent reads it again, so it says so rather than claim 0%.
        ...(passed ? { unknown: true } : {}),
        readAt: l.at ?? r.at,
      }
    }),
  )
}
// A context bar, not a plan's limit: 'context' (Claude Code), 'codex_context'.
const isContext = kind => /(^|_)context$/.test(String(kind ?? ''))

function limitsText(meters, now) {
  return [...new Set(meters.map(m => m.agent))]
    .map(agent => {
      const own = meters.filter(m => m.agent === agent)
      const age = now - Date.parse(own[0].readAt)
      return `${agent}: ${own.map(m => `${m.label} ${m.unknown ? 'no recent reading' : `${m.percent}%`}`).join(' · ')}${age > LIMITS_STALE_MS ? ` (read ${ago(age)})` : ''}`
    })
    .join(' | ')
}

// The Limits line for the app the board is open in: only that agent's.
export function limitsFor(line, agent, now = Date.now()) {
  if (!agent || line.id !== 'limits') return line
  if (!Array.isArray(line.meters)) {
    if (agent === 'Antigravity') return { id: line.id, state: 'empty', text: "no reading from Antigravity: its usage is in its View Usage menu (the model picker)" }
    return line
  }
  const meters = line.meters.filter(m => m.agent === agent)
  if (!meters.length)
    return {
      id: line.id,
      state: 'empty',
      text:
        agent === 'Claude' ? 'no reading yet: open a Claude Code session with modBOARD'
        : agent === 'Antigravity' ? "no reading from Antigravity: its usage is in its View Usage menu (the model picker)"
        : `no reading from ${agent} yet`,
    }
  return { ...line, meters, text: limitsText(meters, now) }
}

// ── Weather: Open-Meteo, for the place you set ───────────────────────────────
//
// Nothing is sent anywhere until you name a place (board weather <place>):
// the place's name goes to Open-Meteo's geocoding once, then only its
// coordinates, to the forecast, every 15 minutes. No key, no account, and no
// guess from your IP. The place is kept in your settings, not a project's.

export const WEATHER_HOSTS = ['api.open-meteo.com', 'geocoding-api.open-meteo.com']

export const weatherSettings = () => {
  const w = readSettings().weather
  const ok = w && typeof w.latitude === 'number' && typeof w.longitude === 'number' && typeof w.name === 'string'
  return ok ? { name: w.name, latitude: w.latitude, longitude: w.longitude, fahrenheit: w.fahrenheit === true } : null
}

// "Bengaluru" is looked up; "12.97,77.59" is used as it is.
// Every place it could be: [{ name, latitude, longitude, region?, where? }],
// the likeliest first, or null. More than one, and each name says its region.
export async function findPlaces(text, { get = guardFetch({ id: 'weather', hosts: WEATHER_HOSTS }) } = {}) {
  const coords = /^\s*(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)\s*$/.exec(text ?? '')
  if (coords) {
    const [latitude, longitude] = [Number(coords[1]), Number(coords[2])]
    if (Math.abs(latitude) > 90 || Math.abs(longitude) > 180) return null
    return [{ name: text.trim(), latitude, longitude }]
  }
  if (typeof text !== 'string' || !text.trim()) return null
  // "Springfield, Illinois": the city is asked for, the rest picks among them.
  const [city, ...parts] = text.split(',').map(s => s.trim())
  const found = await get(`https://geocoding-api.open-meteo.com/v1/search?count=10&name=${encodeURIComponent(city)}`)
  const all = samePlaces(found?.results, parts.filter(Boolean))
  return all.length ? all.map(p => ({ ...p, name: all.length > 1 || parts.length ? [p.name, p.region].filter(Boolean).join(', ') : p.name })) : null
}

// The places called what the first one is, one for each region, up to five.
// parts: what must be in where it is ("Illinois", "US").
const plain = s => String(s ?? '').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()
function samePlaces(results, parts) {
  const good = (Array.isArray(results) ? results : []).filter(r => r && typeof r.name === 'string' && typeof r.latitude === 'number' && typeof r.longitude === 'number')
  const seen = new Set()
  return good
    .filter(r => plain(r.name) === plain(good[0].name))
    .filter(r => parts.every(p => plain(r.country_code) === plain(p) || [r.admin1, r.admin2, r.country].some(w => plain(w).startsWith(plain(p)))))
    .map(r => ({ name: r.name, region: r.admin1 || r.country || '', where: [r.admin1, r.country].filter(Boolean).join(', '), latitude: r.latitude, longitude: r.longitude }))
    .filter(r => !seen.has(r.where) && seen.add(r.where))
    .slice(0, 5)
}

// Where this machine is, from its IP: asked of ipapi.co only when the person
// asks for it (the Clock block's Set place, board weather here), never on
// its own. Its city, to the nearest place the IP says; null if it can't tell.
export const IP_HOSTS = ['ipapi.co']
export async function placeFromIp({ get = guardFetch({ id: 'weather', hosts: IP_HOSTS }) } = {}) {
  const at = await get('https://ipapi.co/json/')
  const ok = at && typeof at.latitude === 'number' && typeof at.longitude === 'number' && Math.abs(at.latitude) <= 90 && Math.abs(at.longitude) <= 180
  if (!ok) return null
  const name = typeof at.city === 'string' && at.city.trim() ? at.city.trim().slice(0, 60) : `${at.latitude.toFixed(2)},${at.longitude.toFixed(2)}`
  return { name, latitude: at.latitude, longitude: at.longitude }
}

export function setWeather(place, { fahrenheit = false } = {}) {
  return changeSettings(settings => {
    if (place) settings.weather = { ...place, ...(fahrenheit ? { fahrenheit: true } : {}) }
    else delete settings.weather
    // On where it is, if it's on already: setting a place doesn't move it.
    const on = enabledIds()
    keepEnabled(settings, place && on.includes('weather') ? on : withEnabled('weather', !!place))
    return place ? { weather: place.name, latitude: place.latitude, longitude: place.longitude, fahrenheit } : { weather: null }
  })
}

// A redirect is refused, not followed: it could lead to a host the block
// may not reach.
// It says it is modboard, nothing about who runs it: some services (ipapi.co)
// refuse Node's own user agent with a 429.
async function fetchJson(url, { timeout = 8000 } = {}) {
  const res = await fetch(url, { signal: AbortSignal.timeout(timeout), headers: { accept: 'application/json', 'user-agent': 'modboard' }, redirect: 'error' })
  if (!res.ok) throw Object.assign(new Error(`HTTP ${res.status}`), { status: res.status })
  return res.json()
}

// ── Network: each block reaches only the hosts it names ─────────────────────
//
// A block never gets fetch itself, only this: HTTPS, to a host on its own
// `hosts` list, with no redirects, and nothing at all while you have the
// network off for blocks (board blocks network off). A block of your own is
// a shell command and isn't limited this way: it runs with your access.

export const networkOff = () => readSettings().blocks?.network === 'off'

export function setNetwork(on) {
  return changeSettings(settings => {
    settings.blocks = { ...(settings.blocks ?? {}) }
    if (on) delete settings.blocks.network
    else settings.blocks.network = 'off'
    return { network: on ? 'on' : 'off' }
  })
}

export function guardFetch(block, get = fetchJson) {
  const hosts = new Set(block?.hosts ?? [])
  return async (url, opts) => {
    let u
    try {
      u = new URL(url)
    } catch {
      throw Object.assign(new Error(`${block?.id}: not a URL`), { code: 'NOT_ALLOWED' })
    }
    if (u.protocol !== 'https:' || !hosts.has(u.hostname) || u.port || u.username || u.password)
      throw Object.assign(new Error(`${block?.id} may not reach ${u.protocol === 'https:' ? u.hostname : u.href}`), { code: 'NOT_ALLOWED' })
    if (networkOff()) throw Object.assign(new Error('network off for blocks'), { code: 'NETWORK_OFF' })
    return get(url, opts)
  }
}

// Open-Meteo's weather codes (WMO), as a sign and a word or two. Each sign
// is one column wide in every terminal (the line reaches Claude Code's band
// too, where emoji can draw two wide and leave stray characters).
export function conditions(code, day = true) {
  if (code === 0) return { sign: day ? '☀' : '☾', word: 'clear' }
  if (code <= 2) return { sign: '☁', word: 'partly cloudy' }
  if (code === 3) return { sign: '☁', word: 'cloudy' }
  if (code === 45 || code === 48) return { sign: '≋', word: 'fog' }
  if (code >= 51 && code <= 57) return { sign: '☂', word: 'drizzle' }
  if ((code >= 61 && code <= 67) || (code >= 80 && code <= 82)) return { sign: '☂', word: 'rain' }
  if ((code >= 71 && code <= 77) || code === 85 || code === 86) return { sign: '❄', word: 'snow' }
  if (code >= 95) return { sign: '☇', word: 'thunderstorm' }
  return { sign: '·', word: 'unknown' }
}

export const BLOCKS = [
  {
    id: 'branch',
    title: 'Branch',
    about: "the git branch you're on",
    needs: ['git'],
    every: 10_000,
    timeout: 5_000,
    source: 'built-in',
    async run(ctx) {
      const head = await git(ctx, ['symbolic-ref', '--short', '-q', 'HEAD'])
      if (head.missing) return missing(head.missing)
      if (head.timedOut) return TIMED_OUT
      if (head.status === 0 && head.stdout.trim()) return { state: 'ok', text: head.stdout.trim() }
      const at = await git(ctx, ['rev-parse', '--short', 'HEAD'])
      if (at.timedOut) return TIMED_OUT
      if (at.status === 0) return { state: 'ok', text: `detached @ ${at.stdout.trim()}` }
      return { state: 'empty', text: 'not a git repo' }
    },
  },
  {
    id: 'changes',
    title: 'Git Changes',
    about: 'files changed and not committed yet',
    needs: ['git'],
    every: 15_000,
    timeout: 5_000,
    source: 'built-in',
    async run(ctx) {
      const st = await git(ctx, ['status', '--porcelain=v1', '-z', '--untracked-files=normal', '--ignore-submodules=all'], { scan: true })
      if (st.missing) return missing(st.missing)
      if (st.timedOut) return TIMED_OUT
      if (st.unsafe) return { state: 'unsafe', text: `not read: this repo's git config can run code (${st.unsafe[0]})` }
      if (st.status !== 0) return { state: 'empty', text: 'not a git repo' }
      let modified = 0
      let untracked = 0
      const entries = st.stdout.split('\0')
      for (let i = 0; i < entries.length; i++) {
        const e = entries[i]
        if (!e) continue
        // The board's own folder is no change of yours.
        if (OWN_FOLDERS.has(e.slice(3))) continue
        if (e.startsWith('??')) untracked++
        else {
          modified++
          // A rename or copy is followed by its old path.
          if (e[0] === 'R' || e[0] === 'C') i++
        }
      }
      if (!modified && !untracked) return { state: 'ok', text: 'clean' }
      return { state: 'ok', text: [modified && `${modified} modified`, untracked && `${untracked} untracked`].filter(Boolean).join(' · ') }
    },
  },
  {
    id: 'ci',
    title: 'CI',
    about: 'whether the last GitHub check passed',
    needs: ['git', 'gh'],
    every: 60_000,
    timeout: 15_000,
    source: 'built-in',
    async run(ctx) {
      if (!ctx.tools.gh) return missing('gh')
      const where = await githubContext(ctx)
      if (where.result) return where.result
      const out = await gh(ctx, ['run', 'list', '--repo', where.repo, ...(where.branch ? ['--branch', where.branch] : []), '--limit', '1', '--json', 'status,conclusion,workflowName,createdAt'])
      if (out.missing) return missing(out.missing)
      if (out.timedOut) return TIMED_OUT
      if (out.status !== 0) return ghFailure(out.stderr)
      const [last] = JSON.parse(out.stdout || '[]')
      if (!last) return { state: 'empty', text: `no runs on ${where.branch || 'this repo'}` }
      const when = ago(ctx.now - Date.parse(last.createdAt))
      const result = last.status !== 'completed' ? 'running' : last.conclusion === 'success' ? 'success' : last.conclusion || 'done'
      return { state: 'ok', text: `${result} · ${last.workflowName} · ${when}` }
    },
  },
  {
    id: 'prs',
    title: 'Pull Requests',
    about: 'your open pull requests and reviews',
    needs: ['git', 'gh'],
    every: 120_000,
    timeout: 15_000,
    source: 'built-in',
    async run(ctx) {
      if (!ctx.tools.gh) return missing('gh')
      const where = await githubContext(ctx)
      if (where.result) return where.result
      const out = await gh(ctx, ['pr', 'status', '--repo', where.repo, '--json', 'number,reviewDecision,isDraft,headRefName'])
      if (out.missing) return missing(out.missing)
      if (out.timedOut) return TIMED_OUT
      if (out.status !== 0) return ghFailure(out.stderr)
      const data = JSON.parse(out.stdout || '{}')
      const mine = (data.createdBy ?? []).length
      const review = (data.needsReview ?? []).length
      const parts = [mine ? `${mine} open` : 'none open', review ? `${review} to review` : '']
      // This branch's own pull request, if it has one.
      const here = [...(data.createdBy ?? []), ...(data.needsReview ?? [])].find(p => where.branch && p.headRefName === where.branch) ?? data.currentBranch
      if (here?.number) parts.push(`#${here.number} ${here.isDraft ? 'draft' : (here.reviewDecision || 'open').toLowerCase().replace(/_/g, ' ')}`)
      return { state: 'ok', text: parts.filter(Boolean).join(' · ') }
    },
  },
  {
    id: 'tests',
    title: 'Tests',
    about: 'the last test result an agent saved',
    needs: [],
    every: 15_000,
    timeout: 5_000,
    source: 'built-in',
    // From the board's own records (board check), never by running the tests.
    async run(ctx) {
      const tasks = ctx.tasks ? await ctx.tasks() : []
      let last = null
      for (const t of tasks)
        for (const n of t.notes ?? []) if (n.check && (!last || n.at > last.note.at)) last = { note: n, task: t.id }
      if (!last) return { state: 'empty', text: 'no checks recorded yet' }
      const { note, task } = last
      const how = note.check.ran ? '' : ' (reported)'
      return { state: 'ok', text: `${note.check.cmd} passed${how} · ${ago(ctx.now - Date.parse(note.at))} · ${task}` }
    },
  },
  {
    id: 'clock',
    title: 'Clock',
    about: 'the time where you are, ticking in the page',
    needs: [],
    every: 60_000,
    timeout: 1_000,
    source: 'built-in',
    view: 'clock',
    // The page draws the time itself, in the viewer's time zone; the line is
    // for a display that shows text.
    async run(ctx) {
      return { state: 'ok', text: new Date(ctx.now).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) }
    },
  },
  {
    id: 'todo',
    title: 'From task.md',
    about: "what is left in the project's own task.md (or tasks.md, todo.md), most urgent first",
    needs: [],
    every: 10_000,
    timeout: 2_000,
    source: 'built-in',
    // Read only: the board never writes the file. Add, on the page, puts an
    // item on the board as a task of its own. Items left open, by priority, then by kind (shortest
    // pill first, then a to z, untagged last), then the file's order. A file
    // with no priorities keeps its own order, so its headings still hold their
    // items.
    async run(ctx) {
      const { file, items } = readTaskFile(process.env.BOARD_TASKFILE_DIR ?? ctx.root ?? ctx.cwd)
      if (!file) return { state: 'empty', text: 'no task.md in this project', items: [] }
      const open = items.filter(i => i.done !== true)
      const rank = i => i.priority ?? 99
      const ranked = open.some(i => i.priority != null)
      const byKind = (a, b) => !ranked ? 0 : (a.kind ? 0 : 1) - (b.kind ? 0 : 1) || (a.kind ?? '').length - (b.kind ?? '').length || (a.kind ?? '').localeCompare(b.kind ?? '')
      const sorted = open.map((i, n) => ({ i, n })).sort((a, b) => rank(a.i) - rank(b.i) || byKind(a.i, b.i) || a.n - b.n).map(({ i }) => ({ text: i.text, priority: i.priority ?? null, depth: i.depth ?? 0, section: i.section ?? '', kind: i.kind ?? null }))
      if (!sorted.length) return { state: 'ok', text: `${file}: nothing left`, items: [], file }
      return { state: 'ok', text: `${sorted.length} open in ${file}: ${sorted[0].text}`, items: sorted, file }
    },
  },
  {
    id: 'timer',
    title: 'Timer',
    about: 'one countdown for every board and the Claude Code mod: 5, 15, 25 min, your own, or one an agent starts',
    needs: [],
    every: 3_600_000,
    timeout: 1_000,
    source: 'built-in',
    view: 'timer',
    // The countdown is kept in your shared file (lib/timer.mjs), so every
    // display shows the same one; the board adds it to the block (timer).
    async run() {
      const t = readTimer()
      if (!t) return { state: 'ok', text: 'no timer running' }
      const left = Math.max(0, Math.round((t.endsAt - Date.now()) / 60_000))
      return { state: 'ok', text: `${left > 0 ? `${left} min left of ${t.min}` : `${t.min} min up`}${t.note ? ` · ${t.note}` : ''}` }
    },
  },
  {
    id: 'limits',
    title: 'Limits',
    about: 'your plan limits in Claude Code (with the mod), Codex and Antigravity, each as its agent last read them',
    needs: [],
    every: 15_000,
    timeout: 3_000,
    source: 'built-in',
    // Each agent's meters carry its name and when it read them. A window
    // whose reset has passed since is unknown until the agent reads it again. Context bars
    // stay in too (the Context block shows them on their own).
    async run(ctx) {
      const meters = await limitMeters(ctx)
      if (!meters) return { state: 'empty', text: 'no reading yet' }
      return { state: 'ok', text: limitsText(meters, ctx.now), meters }
    },
  },
  {
    id: 'context',
    title: 'Context',
    about: "how full each agent's conversation is: Claude Code sessions (with the mod) and Codex",
    needs: [],
    every: 15_000,
    timeout: 3_000,
    source: 'built-in',
    async run(ctx) {
      const meters = ((await limitMeters(ctx)) ?? []).filter(m => isContext(m.kind))
      // Never one yet, or the last one ended (its reading goes with it): true of both.
      if (!meters.length) return { state: 'empty', text: 'no conversation right now' }
      return { state: 'ok', text: meters.map(m => `${[m.agent, m.label.replace(/^context\s*·?\s*/i, '')].filter(Boolean).join(' · ')} ${m.percent}%`).join(' · '), meters }
    },
  },
  {
    id: 'live',
    title: 'Agents',
    about: 'who is on the board: every Claude Code, Codex and Antigravity session, green while it checks in',
    needs: [],
    every: 15_000,
    timeout: 2_000,
    source: 'built-in',
    view: 'live',
    // The page draws each agent with its dot; the line is for a display that
    // shows text.
    async run(ctx) {
      const agents = ctx.agents ? await ctx.agents() : []
      if (!agents.length) return { state: 'empty', text: 'no agent on the board yet' }
      return { state: 'ok', text: agentsLine(agents, ctx.now) }
    },
  },
  {
    id: 'weather',
    title: 'Weather',
    about: 'the weather where you set (board weather <place>), from Open-Meteo',
    needs: ['network'],
    hosts: WEATHER_HOSTS,
    every: 15 * 60_000,
    timeout: 8_000,
    source: 'built-in',
    async run(ctx) {
      const at = weatherSettings()
      if (!at) return { state: 'empty', text: 'no place set: board weather <place>' }
      const get = ctx.fetchJson
      let body
      try {
        body = await get(
          `https://api.open-meteo.com/v1/forecast?latitude=${at.latitude}&longitude=${at.longitude}` +
            '&current=temperature_2m,weather_code,is_day&daily=temperature_2m_max&forecast_days=1&timezone=auto' +
            (at.fahrenheit ? '&temperature_unit=fahrenheit' : ''),
          { timeout: ctx.timeout },
        )
      } catch (err) {
        if (err?.name === 'TimeoutError') return { ...TIMED_OUT, place: at.name }
        if (err?.code === 'NETWORK_OFF') return { state: 'offline', text: 'network off for blocks (board blocks network on)', place: at.name }
        if (err?.code === 'NOT_ALLOWED') return { state: 'unsafe', text: err.message, place: at.name }
        return { state: 'offline', place: at.name, text: err?.status ? `Open-Meteo answered ${err.status}` : 'offline' }
      }
      const temp = body?.current?.temperature_2m
      if (typeof temp !== 'number') return { state: 'error', text: 'Open-Meteo sent no reading', place: at.name }
      const high = body.daily?.temperature_2m_max?.[0]
      const { sign, word } = conditions(body.current.weather_code, body.current.is_day !== 0)
      const deg = n => `${Math.round(n)}°`
      return { state: 'ok', place: at.name, text: `${sign} ${deg(temp)} ${word} · H ${deg(high ?? temp)} · ${at.name}` }
    },
  },
]

export const blockById = id => allBlocks().find(b => b.id === id)
export const viewOf = id => blockById(id)?.view ?? 'line'

// What a block needs to run, for this project.
export function context(cwd, { tasks, agents, now = Date.now(), timeout } = {}) {
  const root = projectRoot(cwd)
  return {
    cwd,
    root,
    now,
    env: toolEnv(root),
    tools: { git: findTool('git', root), gh: findTool('gh', root) },
    tasks,
    agents,
    timeout,
  }
}

// One block, for this project: its line and state, never a throw. The
// block's own timeout bounds each tool it runs; BOARD_BLOCK_TIMEOUT_MS
// shortens it (for tests).
export async function runBlock(id, cwd, opts = {}) {
  const block = blockById(id)
  if (!block) return { id, state: 'error', text: `no block "${id}"` }
  const timeout = Number(process.env.BOARD_BLOCK_TIMEOUT_MS) || block.timeout
  try {
    // Each block gets only its own guarded fetch (opts.fetchJson stands in
    // for the network in tests, and is guarded the same way).
    const ctx = { ...context(cwd, { ...opts, timeout }), fetchJson: guardFetch(block, opts.fetchJson) }
    const out = await block.run(ctx)
    return { id, ...out }
  } catch (err) {
    return { id, state: 'error', text: String(err?.message ?? err).slice(0, 60) }
  }
}

// Runs each block at most as often as it asks, and keeps its line between.
// One that couldn't reach its network is tried again in a minute, not at its
// next turn. The weather is read again at once when its place changes, in
// whichever app; and when it can't be, its last reading stays, marked with
// how old it is and why (stale) once a fresh one is overdue.
export const RETRY_MS = 60_000
export const OLD_MS = 20 * 60_000
export function blockRunner({ run = runBlock, now = Date.now } = {}) {
  const last = new Map()
  return (id, cwd, opts) => {
    const was = last.get(id)
    const every = blockById(id)?.every ?? 0
    const about = id === 'weather' ? JSON.stringify(weatherSettings()) : ''
    const net = id === 'weather' && networkOff()
    if (was && was.about === about && was.net === net && now() - was.at < (was.failed ? Math.min(every, RETRY_MS) : every)) return was.line
    const entry = { at: now(), about, net, failed: false, good: was?.about === about ? was.good : null }
    entry.line = Promise.resolve(run(id, cwd, opts)).then(line => {
      entry.failed = line.state === 'offline' || line.state === 'timeout'
      if (id !== 'weather') return line
      if (line.state === 'ok') entry.good = { line, at: now() }
      if (line.state === 'ok' || line.state === 'empty' || !entry.good) return line
      return now() - entry.good.at < OLD_MS ? entry.good.line : { ...entry.good.line, stale: { at: new Date(entry.good.at).toISOString(), why: line.text } }
    })
    last.set(id, entry)
    return entry.line
  }
}

// The registry as data, for a display to list: id, title, about, needs, how
// often, and whether it's on.
export const registry = () => {
  const on = new Set(enabledIds())
  const quiet = new Set(quietIds())
  const watched = accessWatched()
  return allBlocks().map(({ run: _, ...def }) => ({ ...def, view: def.view ?? 'line', enabled: on.has(def.id), ...(quiet.has(def.id) ? { quiet: true } : {}), ...(watched && def.id === 'access' ? { watched: true } : {}) }))
}

#!/usr/bin/env node
// board — an agent-neutral shared board. Any agent (Claude, Codex, a human)
// coordinates through this one CLI; nothing else writes the board.
//
// The board lives in <repo>/.modboard/, beside the git *common* dir so
// every worktree of a repo shares one board (BOARD_DIR overrides). A board
// made before the rename, in .agent-board/, is used where it already exists.
// Which storage block holds it is named in .modboard/config.json (see
// lib/load-store.mjs); the default is the built-in "file" block.

import { execFileSync, spawn } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import readline from 'node:readline/promises'
import { fileURLToPath } from 'node:url'

import { BoardError, KEEP_MS, createEngine, isKept } from '../lib/engine.mjs'
import { createHolder } from '../lib/holder.mjs'
import { blockPlan, blocksDir, installBlock, listBlocks, loadStore, removeBlock, storeStatus } from '../lib/load-store.mjs'
import { readTaskFile } from '../lib/taskfile.mjs'
import { createSync, waitForChange, watchPaths } from '../lib/sync.mjs'
import { addOnce, alarmsView, claimRing, clearAlarms, daysLabel, leaveActive, parseDays, setActive, setAlarm, setOnce, stopRing, takeDue } from '../lib/alarms.mjs'
import { LOOKS, ROLES } from '../lib/colours.mjs'
import { readTimer, startTimer, stopTimer, takeRing } from '../lib/timer.mjs'
import { accessWatched, addCommandBlock, agentsLine, agentsSeen, blockById, blockRunner, findPlaces, findTool, inOrder, networkOff, projectRoot, quietIds, registry, rememberSecret, removeCommandBlock, runBlock, placeFromIp, saveLimits, limitsFor, secretNames, setBlocks, setEnabled, setSize, readLook, setColours, setLook, settingsToChange, blockSizes, setNetwork, setWeather, enabledIds, viewOf, weatherSettings, worthShowing } from '../lib/ready-blocks.mjs'
import { removeSecret, setSecret } from '../lib/secrets.mjs'
import { accessLines, agentWorked, labelsOf, lineBlock, onBoard, sameTitle, tasksBlock, titleOf } from '../lib/block-data.mjs'
import { createBench, listen } from '../lib/serve.mjs'
import { createMcp, runStdio } from '../lib/mcp.mjs'
import { gitignoreStep, setupSteps } from '../lib/setup.mjs'
import { help, usage } from '../lib/help.mjs'
import { boardActions } from '../lib/board-actions.mjs'
import { IDLE_MINUTES, boardId, endWhenIdle, findOrStart, whoIsOn } from '../lib/open.mjs'
import { RELOAD, frontMcp, frontServe, startWorker, watcher } from '../lib/reload.mjs'

// board mcp and board serve pick up new code by themselves (lib/reload.mjs):
// this process stays as the front, the board runs in a worker it restarts
// when the code changes. BOARD_NO_RELOAD=1 runs them in one process.
const SELF = fileURLToPath(import.meta.url)
const ROOT = path.dirname(path.dirname(SELF))
{
  const [cmd, ...rest] = process.argv.slice(2)
  if ((cmd === 'mcp' || cmd === 'serve') && !asksHelp(rest) && !process.env.BOARD_WORKER && !process.env.BOARD_NO_RELOAD) {
    if (cmd === 'mcp') frontMcp({ start: startWorker(SELF, process.argv.slice(2), ['pipe', 'pipe', 'inherit']), watch: watcher(ROOT) })
    else frontServe({ bin: SELF, args: process.argv.slice(2) })
    await new Promise(() => {})
  }
}

// git, found on PATH with the project's own folders left out (its bin/,
// node_modules/.bin), so a git the project ships never runs, even just to
// find the board (lib/ready-blocks.mjs). A missing git throws, as a failed
// run does, and every caller falls back.
function gitSync(args) {
  const git = findTool('git', projectRoot(process.cwd()))
  if (!git) throw Object.assign(new Error('git not found'), { code: 'ENOENT' })
  return execFileSync(git, args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] })
}

function boardDir() {
  if (process.env.BOARD_DIR) return path.resolve(process.env.BOARD_DIR)
  try {
    const common = gitSync(['rev-parse', '--path-format=absolute', '--git-common-dir']).trim()
    return inside(path.dirname(common))
  } catch {
    return inside(process.cwd())
  }
}

// The checkout the command runs in (its own worktree, not the shared board's
// repo), else the current directory: where a task.md is looked for.
function projectDir() {
  try {
    return gitSync(['rev-parse', '--show-toplevel']).trim()
  } catch {
    return process.cwd()
  }
}

// Where the work is: the worktree this command runs in, its branch, the commit
// it is at, whether anything is uncommitted, and the files the work changed.
// Nothing outside a git repo.
const FILES_KEPT = 50
function whereNow() {
  const raw = (...args) => gitSync(args)
  const git = (...args) => raw(...args).trim()
  const or = (f, fallback) => {
    try {
      return f()
    } catch {
      return fallback
    }
  }
  const worktree = or(() => git('rev-parse', '--show-toplevel'), '')
  if (!worktree) return undefined
  return {
    worktree,
    branch: or(() => git('symbolic-ref', '--short', '-q', 'HEAD'), ''),
    commit: or(() => git('rev-parse', '--short', 'HEAD'), ''),
    // Uncommitted work, not counting the board's own folder (.modboard/ in a
    // repo that doesn't ignore it yet): the board writing is not your work.
    dirty: or(() => raw('status', '--porcelain').split('\n').some(l => l.length > 3 && !inBoardDir(worktree, l.slice(3).replace(/^.* -> /, '').replace(/^"|"$/g, ''))), false),
    files: or(() => changedFiles(raw, or).filter(f => !inBoardDir(worktree, f)), []),
  }
}

// The files this worktree's work changed: those its branch changed since it
// left the main line (origin's default branch, else main or master), and
// those changed and not yet committed. Each worktree is one agent's, so this
// is what that agent touched.
function changedFiles(raw, or) {
  const files = new Set()
  const branch = or(() => raw('symbolic-ref', '--short', '-q', 'HEAD').trim(), '')
  const base = ['origin/HEAD', 'main', 'master']
    .filter(ref => ref !== branch)
    .map(ref => or(() => raw('merge-base', 'HEAD', ref).trim(), ''))
    .find(Boolean)
  if (base) for (const f of or(() => raw('diff', '--name-only', base, 'HEAD'), '').split('\n')) if (f.trim()) files.add(f.trim())
  // Porcelain lines are "XY path" or "XY old -> new"; their leading space matters.
  for (const l of or(() => raw('status', '--porcelain', '--untracked-files=all'), '').split('\n'))
    if (l.length > 3) files.add(l.slice(3).replace(/^.* -> /, '').replace(/^"|"$/g, ''))
  return [...files].sort().slice(0, FILES_KEPT)
}

// The board's own files (board.json, the ledger) are never the work, even in
// a repo that doesn't ignore .modboard/.
function inBoardDir(worktree, file) {
  // git answers with real paths (/private/var on macOS), so compare those.
  const real = p => {
    try {
      return fs.realpathSync(p)
    } catch {
      return p
    }
  }
  const rel = path.relative(real(worktree), real(DIR))
  return !rel.startsWith('..') && (file === rel || file.startsWith(`${rel}/`))
}

// "/repo/wt-login · login @ a1b2c3d, uncommitted changes"
const at = w => `${w.commit || 'no commits'}${w.dirty ? ', uncommitted changes' : ''}`
const place = w => `${w.worktree}${w.branch ? ` · ${w.branch}` : ' · detached'} @ ${at(w)}${w.stale ? ' (last known, may be stale)' : ''}`

function inside(root) {
  const old = path.join(root, '.agent-board')
  const now = path.join(root, '.modboard')
  return !fs.existsSync(now) && fs.existsSync(old) ? old : now
}

// board claim --help, or -h. After a bare -- it is someone else's (board run T-1 -- npm --help).
function asksHelp(rest) {
  const end = rest.indexOf('--')
  return rest[0] === '-h' || (end < 0 ? rest : rest.slice(0, end)).includes('--help')
}

function parseArgs(argv) {
  const pos = []
  const flags = {}
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i]
    // After a bare --, everything is a word: board note T-1 -- "--force was needed".
    if (a === '--') {
      pos.push(...argv.slice(i + 1))
      break
    }
    if (a.startsWith('--')) {
      // --note=--anything keeps a value that starts with dashes.
      const eq = a.indexOf('=')
      const name = eq > 0 ? a.slice(2, eq) : a.slice(2)
      const val = eq > 0 ? a.slice(eq + 1) : argv[i + 1] !== undefined && !argv[i + 1].startsWith('--') ? argv[++i] : true
      // A flag given twice (--label a --label b) keeps both.
      flags[name] = name in flags ? [flags[name], val].flat() : val
    } else pos.push(a)
  }
  return { pos, flags }
}

const text = v => (typeof v === 'string' ? v : Array.isArray(v) ? text(v.at(-1)) : undefined)

// A list flag, given twice or comma-separated: --label kind=bug,area=api.
const many = v => [v ?? []].flat().filter(x => typeof x === 'string').flatMap(x => x.split(',')).map(x => x.trim()).filter(Boolean)

// A length of time: 90s, 10m, 1h, or a bare number of minutes.
function duration(v, flag) {
  if (v === undefined) return undefined
  const m = /^(\d+(?:\.\d+)?)\s*(s|m|h)?$/.exec(String(text(v) ?? ''))
  if (!m || Number(m[1]) <= 0) throw new BoardError(2, `--${flag} takes a length of time: 90s, 10m, 1h`)
  return Number(m[1]) * { s: 1000, m: 60_000, h: 3_600_000 }[m[2] ?? 'm']
}

// Who is asking: --as, else BOARD_AGENT, else a Codex thread (Codex marks every
// shell it runs with CODEX_THREAD_ID), named "codex 1", "codex 2" by when it
// joined. Codex sends no presence ping, so its leases end its claims, or
// sooner the end of the process that holds them (lib/holder.mjs).
// A person typing at a terminal with no name is "human", as on the Board.
// Anything else must say: two agents under one name would share every claim.
const PERSON = 'human'
const AGENT_SHELLS = ['CLAUDECODE', 'CURSOR_AGENT', 'GEMINI_CLI', 'OPENCODE', 'AGENT', 'AI_AGENT']
const atTerminal = () => !!process.stdin.isTTY && !!process.stdout.isTTY && !AGENT_SHELLS.some(v => process.env[v])
const unnamed = flags => !text(flags.as) && !process.env.BOARD_AGENT && !process.env.CODEX_THREAD_ID
async function actorOf(board, flags) {
  const a = text(flags.as) ?? process.env.BOARD_AGENT
  if (a) return a
  const thread = process.env.CODEX_THREAD_ID
  if (thread) return (await board.join('codex', thread, { presence: false })).name
  if (atTerminal()) return PERSON
  throw new BoardError(2, 'who are you? pass --as <name>, or set it once: export BOARD_AGENT=<name>')
}

// Whether a person is reading this at a terminal: then their own name reads
// "you", as on the page. An agent or a script still reads "human": told "you",
// it could take the person's task for its own. --json is never changed.
let personReads = false
const called = name => (personReads && name === PERSON ? 'you' : name)
// The same, in a refusal, which names who holds a task.
const calledIn = words => (personReads ? words.replace(/\b(by|owner:) human\b/g, '$1 you').replace('; if that is you, ', '; ') : words)

const SYMBOL = { todo: '○', claimed: '◐', done: '●' }
const line = t =>
  `${SYMBOL[t.status]} ${t.id}  ${t.title}${t.labels?.length ? `  [${t.labels.join(' ')}]` : ''}${t.claim ? `  ${called(t.claim.owner)}` : ''}${t.waitingOn?.length ? `  waits on ${t.waitingOn.join(', ')}` : ''}`

function describe(t) {
  const out = [line(t), '']
  if (t.description) out.push(t.description, '')
  if (t.accept) out.push(`Accept when: ${t.accept}`, '')
  if (t.ring) out.push('Rings an alarm when done.', '')
  if (t.labels?.length) out.push(`Labels: ${t.labels.join(', ')}`, '')
  if (t.reviewOf) out.push(`Reviews ${t.reviewOf}.`, '')
  if (t.after?.length) out.push(`Waits on ${t.after.join(', ')}${t.waitingOn?.length ? `; still open: ${t.waitingOn.join(', ')}` : '; all done'}`, '')
  if (t.claim) out.push(`claimed by ${called(t.claim.owner)}${isKept(t.claim) ? '' : ` until ${hhmm(t.claim.expiresAt)}`}`)
  for (const n of t.notes) {
    out.push(`- [${day(n.at)} ${hhmm(n.at)}] ${called(n.by)}: ${n.text}${n.check ? (n.check.ran ? ' (run by the board, passed)' : ' (passed, as reported)') : ''}`)
    if (n.where) out.push(`    in ${place(n.where)}`)
    if (n.where?.files?.length) out.push(`    files: ${n.where.files.join(', ')}`)
  }
  return out.join('\n')
}

// --secret VAR=name (given once or more) -> { VAR: name }.
function secretFlags(v) {
  const out = {}
  for (const pair of [v ?? []].flat()) {
    const at = typeof pair === 'string' ? pair.indexOf('=') : -1
    if (at < 1) throw new BoardError(2, `--secret takes VAR=name, like GH_TOKEN=github${typeof pair === 'string' ? ` (got ${pair})` : ''}`)
    out[pair.slice(0, at)] = pair.slice(at + 1)
  }
  return out
}

const readAll = stream =>
  new Promise((resolve, reject) => {
    let out = ''
    stream.setEncoding('utf8')
    stream.on('data', c => (out += c))
    stream.on('end', () => resolve(out))
    stream.on('error', reject)
  })

// A line typed at the terminal, not echoed. Ctrl+C or Ctrl+D gives nothing.
function askHidden(prompt) {
  return new Promise(resolve => {
    const input = process.stdin
    process.stderr.write(prompt)
    input.setRawMode(true)
    input.resume()
    input.setEncoding('utf8')
    let value = ''
    const done = v => {
      input.setRawMode(false)
      input.pause()
      input.off('data', onData)
      process.stderr.write('\n')
      resolve(v)
    }
    const onData = chunk => {
      for (const ch of chunk) {
        if (ch === '\r' || ch === '\n') return done(value)
        if (ch === '\u0003' || ch === '\u0004') return done('')
        if (ch === '\u007f' || ch === '\b') value = value.slice(0, -1)
        else value += ch
      }
    }
    input.on('data', onData)
  })
}

// Open a page in the person's browser: the system's own opener, no shell.
function openInBrowser(url) {
  const [cmd, args] =
    process.platform === 'darwin' ? ['open', [url]] : process.platform === 'win32' ? ['explorer.exe', [url]] : ['xdg-open', [url]]
  try {
    spawn(cmd, args, { stdio: 'ignore', detached: true }).on('error', () => console.error(`open ${url} in your browser`)).unref()
  } catch {
    console.error(`open ${url} in your browser`)
  }
}

// Antigravity's plugins folder (BOARD_ANTIGRAVITY_PLUGINS for tests).
const antigravityPlugins = () => process.env.BOARD_ANTIGRAVITY_PLUGINS ?? path.join(os.homedir(), '.gemini', 'config', 'plugins')

function installAntigravity(flags = {}) {
  const want = flags.dir === undefined ? projectDir() : typeof flags.dir === 'string' ? path.resolve(flags.dir) : ''
  if (!want || !fs.statSync(want, { throwIfNoEntry: false })?.isDirectory()) throw new BoardError(2, 'usage: board antigravity [--dir <project folder>]')
  const fallback = fs.realpathSync(want)
  const home = path.join(path.dirname(fileURLToPath(import.meta.url)), '..')
  const from = path.join(home, 'integrations', 'antigravity', 'modboard')
  const dir = path.join(antigravityPlugins(), 'modboard')
  const existing = fs.existsSync(dir)
  if (existing) {
    let ours = false
    try {
      ours = JSON.parse(fs.readFileSync(path.join(dir, 'plugin.json'), 'utf8')).name === 'modboard' && fs.existsSync(path.join(dir, 'sidecars', 'board', 'main.mjs'))
    } catch {}
    if (!ours) throw new BoardError(2, `${dir} holds another plugin; move it away first`)
    fs.rmSync(dir, { recursive: true })
  }
  fs.mkdirSync(path.dirname(dir), { recursive: true })
  fs.cpSync(from, dir, { recursive: true })
  const manifest = path.join(dir, 'sidecars', 'board', 'sidecar.json')
  const sidecar = JSON.parse(fs.readFileSync(manifest, 'utf8'))
  sidecar.env = { ...(sidecar.env ?? {}), MODBOARD_HOME: fs.realpathSync(home), MODBOARD_DEFAULT_DIR: fallback }
  fs.writeFileSync(manifest, JSON.stringify(sidecar, null, 2) + '\n')
  return { dir, updated: existing, board: fallback }
}

// board mcp|serve --dir <project>: the project to show, for a host that
// starts its servers somewhere else (Claude Desktop starts them in /, with no
// setting for the folder). Read before anything else looks at the folder.
function chdirFromFlag() {
  const [cmd, ...rest] = process.argv.slice(2)
  const dir = parseArgs(rest).flags.dir
  if (dir === undefined || !DIR_COMMANDS.has(cmd)) return
  const at = typeof dir === 'string' ? path.resolve(dir) : ''
  if (!at || !fs.statSync(at, { throwIfNoEntry: false })?.isDirectory()) {
    console.error(`board: --dir needs a folder that exists${typeof dir === 'string' ? ` (not ${dir})` : ''}`)
    process.exit(2)
  }
  process.chdir(at)
}
const DIR_COMMANDS = new Set(['mcp', 'serve', 'open'])
chdirFromFlag()

const DIR = boardDir()
const LEASE_MS = Number(process.env.BOARD_LEASE_MS ?? 15 * 60 * 1000)

// Local clock time, for people: "19:45".
const hhmm = iso => new Date(iso).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
// The local day, for what may be days old: "2026-12-29".
const day = iso => {
  const d = new Date(iso)
  return [d.getFullYear(), d.getMonth() + 1, d.getDate()].map(n => String(n).padStart(2, '0')).join('-')
}
// How long a claim just made or renewed is held: a person's, until they end it.
const yours = c => (isKept(c) ? 'yours until you finish it or give it back' : `yours until ${hhmm(c.expiresAt)}`)
const ids = list => (list.length ? list.join(', ') : 'nothing')

// A ready-made block for a person: its line, or Access's card, each line under
// the first.
const blockSaid = l => `${l.id.padEnd(8)} ${l.access ? accessLines(l.access).join(`\n${' '.repeat(9)}`) : l.text}`

// What each command says to a person. --json prints the data instead, and
// view and events (for programs) always do.
const SAY = {
  secret: r => (r.secrets ? (r.secrets.length ? r.secrets.join('\n') : 'no secrets set; board secret set <name>') : r.set ? `kept ${r.secret} in the keychain` : `removed ${r.secret}`),
  alarm: r => {
    if (r.single) return `alarm set for ${r.at}, once`
    if (r.sound !== undefined) return r.stopped ? 'stopped already' : r.sound ? 'sound it here' : 'show it, quietly'
    if (r.stopped !== undefined) return `stopped ${r.key} everywhere`
    if ('active' in r && !r.times) return r.active ? `active: ${r.active}` : 'no active chat'
    if (Array.isArray(r.due)) return [...r.due.map(a => `ring: ${a.at} · ${a.note}`), ...r.missed.map(a => `missed: ${a.at} · ${a.note}`)].join('\n') || 'nothing due'
    if (r.note) return r.now ? `rings now, on the first board open: ${r.note}` : `rings once at ${r.at}, on the first board open then: ${r.note}`
    const lines = [...r.times.map(t => `${t} ${daysLabel(r.days?.[t])}`), ...r.once.map(a => `once at ${a.at}${a.note ? `: ${a.note}` : ''}`)]
    const set = r.set ? `alarm set for ${r.set}, ${r.on}\n` : ''
    return set + (lines.length ? lines.join('\n') : 'no alarm set; board alarm 7:30 sets one, board alarm 7:30 --days daily one that repeats')
  },
  timer: r => {
    if (r.ring !== undefined) return r.ring ? 'ring it' : 'not this one'
    if (r.stopped !== undefined) return r.stopped ? 'timer stopped' : 'no timer was running'
    const t = r.timer
    if (!t) return 'no timer; board timer 25 starts one'
    const left = Math.max(0, Math.round((t.endsAt - Date.now()) / 1000))
    const note = t.note ? ` · ${t.note}` : ''
    return left ? `timer: ${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')} left of ${t.min} min${note}` : `timer: ${t.min} min up${note}`
  },
  launch: r =>
    `${r.added ? 'added' : r.changed ? 'updated' : 'already set:'} "${r.launch}" in ${r.file}\n` +
    'in the Claude desktop app, start "modboard" in its own browser',
  weather: r => (r.weather ? `weather for ${r.weather}${r.fahrenheit ? ', in °F' : ''}; the weather block is on${r.others ? `\nnot that one? board weather "${r.others[0]}"${r.others.length > 1 ? `, or ${r.others.slice(1).map(o => `"${o}"`).join(', ')}` : ''}` : ''}` : 'no weather place set; board weather <place> sets one'),
  colours: r =>
    [
      `look: ${r.look || 'your own'}  (${LOOKS.map(l => l.name).join(', ')})`,
      ...Object.entries(ROLES).map(([role, name]) => `  ${role.padEnd(11)}${r.colours[role] ?? name}`),
    ].join('\n'),
  antigravity: r =>
    [
      `${r.updated ? 'updated' : 'installed'} the modBOARD panel in ${r.dir}`,
      `where a conversation's folder has no board, it shows ${r.board}'s`,
      'In Antigravity: Customizations > Installed, turn modboard on (off and on again after an update),',
      'then in a conversation: the ⋮ menu (top right) > Plugins > modBOARD.',
    ].join('\n'),
  add: t => t.already ? `already on the board: ${line(t)}` : `added ${line(t)}${t.ring ? '\nit rings an alarm when done' : ''}${t.tell ? `\nnext, tell your agent: "${PUT_TO_WORK}"` : ''}`,
  remove: t => `removed ${t.id}  ${t.title}`,
  ring: t => (t.ring ? `${t.id} rings an alarm when done` : `${t.id} no longer rings when done`),
  claim: t => `claimed ${t.id}  ${t.title}\nit's ${yours(t.claim)}${isKept(t.claim) ? '' : '; a note or heartbeat renews it'}`,
  tail: () => '',
  heartbeat: r => `renewed ${ids(r.renewed)}`,
  note: t => `noted on ${t.id}; ${yours(t.claim)}`,
  release: t => {
    const n = t.notes.at(-1)
    const handoff = n?.text.startsWith('HANDOFF:')
    return `released ${t.id}${handoff ? ' with a handoff' : ''}; it's ready for anyone${handoff && n.where ? `\nthe work is in ${place(n.where)}` : ''}`
  },
  who: r =>
    r.hits.length
      ? r.hits.map(h => `${h.task}  ${h.title}  · ${called(h.by)} · ${h.kind} ${hhmm(h.at)} · ${place(h.where)}`).join('\n')
      : `no handoff or check recorded a change to ${r.file}`,
  check: t => {
    const n = t.notes.at(-1)
    return `checked ${t.id}: ${n.check.cmd} passed${n.where ? ` at ${at(n.where)}` : ''}; ${yours(t.claim)}`
  },
  done: t => `done ${line(t)}\n${t.notes.at(-1).text}${t.review ? `\nadded ${t.review} to review it` : ''}`,
  'release-all': r => `released ${ids(r.released)}`,
  blocks: r => {
    if (r.network) return `network for blocks: ${r.network}${r.network === 'off' ? ' (board blocks network on turns it back on)' : ''}`
    if (r.all)
      return [
        ...r.all.map(b => `${b.enabled ? '[x]' : '[ ]'} ${b.id.padEnd(8)} ${b.about}${b.needs.length ? `  (needs ${b.needs.join(', ')})` : ''}${b.hosts?.length ? `  reaches ${b.hosts.join(', ')}` : ''}`),
        ...(r.networkOff ? ['network for blocks is off: board blocks network on'] : []),
      ].join('\n')
    if (r.lines) return r.lines.length ? r.lines.map(blockSaid).join('\n') : 'nothing to show here; board blocks --all lists every block, board blocks on <id> turns one on'
    if (r.added) return `added ${r.id}, and turned it on; every display shows it`
    if (r.removed) return `removed ${r.id}`
    if (r.text !== undefined) return blockSaid(r)
    return `${r.id} is ${r.enabled ? 'on' : 'off'}`
  },
  register: r => `you are ${r.name}`,
  join: r => `you are ${r.name}`,
  whoami: r => `you are ${r.name}`,
  // In words, not dots: in `list`, ● is done and ○ is to do.
  agents: list => {
    const named = list.map(a => (a.you ? { ...a, name: `${a.name} (you)` } : a))
    const wide = Math.max(...named.map(a => a.name.length))
    return list.length ? agentsSeen(named).map(a => `${a.name.padEnd(wide)}  ${a.seen || 'here now'}`).join('\n') : '(no agent on the board yet)'
  },
  taskfile: r =>
    r.file
      ? [r.file, ...r.items.map(i => `${'  '.repeat(i.depth)}${i.done === null ? '-' : i.done ? '[x]' : '[ ]'} ${i.priority === null ? '' : `P${i.priority} `}${i.text}${i.task ? `  (${i.task}${i.taskDone ? ', done' : ''})` : ''}`), ...taken(r.items)].join('\n')
      : '(no task.md here)',
  block: r =>
    r.blocks
      ? r.blocks.length
        ? [`in ${r.dir}:`, ...r.blocks.map(b => `  ${b}`)].join('\n')
        : `no blocks installed (${r.dir})`
      : r.removed
        ? `removed ${r.removed}`
        : `installed ${r.name} at ${r.at}\nname it in a board's .modboard/config.json: "store": "${r.name}"`,
  doctor: r =>
    [`storage block: ${r.block}`, ...(r.tasks !== undefined ? [`${r.tasks} ${r.tasks === 1 ? 'task' : 'tasks'}, ${r.events ?? '?'} events`] : []), r.ok ? 'ok: the ledger and the state agree' : 'problems:', ...r.problems.map(p => `- ${p}`)].join('\n'),
}

// The task file's open items that are on the board, counted as the page does.
const taken = items => {
  const on = items.filter(i => i.task && i.done !== true)
  const done = on.filter(i => i.taskDone).length
  return on.length ? ['', `${on.length} on the board${done ? ` · ${done} done` : ''}`] : []
}

// What each ledger event says, for tail: "claimed T-004".
const DID = {
  add: 'added', claim: 'claimed', 'claim-rejected': 'lost the claim on', note: 'noted on', check: 'checked',
  release: 'released', done: 'finished', remove: 'removed', expire: 'took back', ring: 'set to ring', unring: 'stopped the ring on', register: 'joined',
}
const said = e => `${hhmm(e.at)}  ${called(e.actor)}  ${DID[e.type] ?? e.type}${e.task ? ` ${e.task}` : ''}${e.holder ? ` (held by ${called(e.holder)})` : ''}${e.reason === 'silent' ? ' (its session went silent)' : e.reason === 'exited' ? ' (its process exited)' : ''}`

const sleep = ms => new Promise(resolve => setTimeout(resolve, ms))

// The board's tasks, read only when a block asks (tests): blocks run without
// loading the board otherwise, and a board that can't load leaves the others
// working.
async function boardTasks() {
  const { store } = await loadStore(DIR)
  return createEngine(store, { leaseMs: LEASE_MS }).list({ all: true })
}

// board add --todo "<words>": an open item of the task file, as a task, with
// its priority and kind as labels. Its whole text, or any part only it has.
async function addTodo(board, title, flags) {
  const words = titleOf(text(flags.todo))
  const more = ['label', 'desc'].filter(f => flags[f] !== undefined)
  if (!words || title !== undefined || more.length) throw new BoardError(2, 'usage: board add --todo "<words from the item>" [--accept "..."] [--after T-001] [--ring]; its title and labels come from the file')
  const { file, items } = readTaskFile(process.env.BOARD_TASKFILE_DIR ?? projectDir())
  if (!file) throw new BoardError(4, 'no task.md in this project')
  const open = items.filter(i => i.done !== true)
  const exact = open.filter(i => sameTitle(i.text, words))
  const found = exact.length ? exact.slice(0, 1) : open.filter(i => titleOf(i.text).toLowerCase().includes(words.toLowerCase()))
  if (!found.length) throw new BoardError(4, `nothing open in ${file} says "${words}"; board taskfile lists it`)
  if (found.length > 1) throw new BoardError(2, `${found.length} items in ${file} say "${words}"; use more of one:\n${found.map(i => `  ${i.text}`).join('\n')}`)
  const item = found[0]
  const by = text(flags.as) ?? process.env.BOARD_AGENT ?? (process.env.CODEX_THREAD_ID ? await actorOf(board, flags) : PERSON)
  return board.add(by, {
    title: titleOf(item.text),
    accept: text(flags.accept),
    ring: !!flags.ring,
    after: many(flags.after),
    labels: labelsOf(item),
    unless: t => sameTitle(t.title, item.text),
  })
}

// Who is on the board, for the Live block; the same lazy load.
async function boardAgents() {
  const { store } = await loadStore(DIR)
  return createEngine(store, { leaseMs: LEASE_MS }).agents()
}

// A display may ask every few seconds, and from many widgets at once: each
// ready-made block runs at most once per its own `every` (gh calls count
// against GitHub's hourly limit), and callers in between share that run.
const runAtMostEvery = blockRunner()

// The files sync watches: this board's, the alarms', the project's task file.
const syncPaths = () => watchPaths({ boardDir: DIR, root: process.env.BOARD_TASKFILE_DIR ?? projectDir() })

// The alarms, for a display's Clock block and an agent's board_alarm.
// A page's alarm, like a chat's (lib/alarms.mjs, Which chat rings): it says
// when the person uses it, asks whether it sounds a ring, and stops one for all.
const ALARM_TOOLS = {
  set: setAlarm,
  clear: clearAlarms,
  once: addOnce,
  take: () => takeDue(),
  timer: args => startTimer(args),
  timerOff: () => stopTimer(),
  timerTake: endsAt => takeRing(endsAt),
  active: id => setActive(id),
  leave: id => leaveActive(id),
  ring: (at, by) => claimRing(at, by),
  stop: key => stopRing(key),
}

// The weather place, from the board's own Clock block: here (where this
// machine is, from its IP), or a city (or latitude,longitude) looked up once
// at Open-Meteo; saved as board weather <place> saves it, and the block shown
// again at once.
async function placeWeather({ place: said, here, name } = {}) {
  let place
  if (here === true) {
    try {
      place = await placeFromIp()
    } catch (err) {
      throw new BoardError(3, err?.code === 'NETWORK_OFF' ? 'the network is off for blocks (board blocks network on)' : "couldn't tell where you are; type a city instead")
    }
    if (!place) throw new BoardError(4, "couldn't tell where you are; type a city instead")
    setWeather(place, { fahrenheit: weatherSettings()?.fahrenheit ?? false })
    return `weather for ${place.name}`
  }
  const text = typeof said === 'string' ? said.trim() : ''
  if (!text || text.length > 100) throw new BoardError(2, 'a place is a city, or latitude,longitude')
  if (name !== undefined && (typeof name !== 'string' || !name.trim() || name.length > 60)) throw new BoardError(2, 'a name is up to 60 characters')
  let found
  try {
    found = await findPlaces(text)
  } catch (err) {
    throw new BoardError(3, `couldn't reach Open-Meteo to find "${text}"`)
  }
  if (!found) throw new BoardError(4, `no place called "${text}"`)
  // More than one: the page asks which, and sends back that one's coordinates.
  if (found.length > 1) return { choices: found }
  place = { name: name?.trim() ?? found[0].name, latitude: found[0].latitude, longitude: found[0].longitude }
  setWeather(place, { fahrenheit: weatherSettings()?.fahrenheit ?? false })
  return `weather for ${place.name}`
}
// Every block there is, for a display's Blocks list: on or off, in your
// order (on ones first, as they show), then the rest.
const blockCatalog = () => {
  const all = registry()
  const on = enabledIds()
  const byId = new Map(all.map(b => [b.id, b]))
  const pick = ({ id, title, about, source, enabled }) => ({ id, title, about, source, enabled })
  return [...on.map(id => byId.get(id)).filter(Boolean), ...all.filter(b => !b.enabled)].map(pick)
}

// Every block, in the shared shape (lib/block-data.mjs): the tasks, read
// fresh each call, then the ready-made blocks that are on, for this project.
// agent: the app the board is open in (agentOf), whose limits alone show.
const boardBlocks = (board, me) => async ({ agent } = {}) => {
  const cwd = process.cwd()
  const tasks = await board.list({ all: true })
  const agents = await board.agents().catch(() => [])
  const run = id => runAtMostEvery(id, cwd, { tasks: async () => tasks, agents: async () => agents })
  const quiet = new Set(quietIds())
  const [read, watched] = await Promise.all([Promise.all(enabledIds().map(run)), accessWatched() ? run('access') : undefined])
  // Needs you reads the checks before the quiet ones with nothing to say go.
  const check = id => {
    const l = read.find(l => l.id === id)
    return l && { ...l, quiet: quiet.has(id) }
  }
  const lines = read.filter(worthShowing)
  // The clock carries the alarms, read fresh: one just set shows at once.
  // Live carries the agents, read fresh too, each marked when it is you.
  const withAlarms = l =>
    l.id === 'clock' ? { ...l, alarms: alarmsView() } : l.id === 'timer' ? { ...l, timer: readTimer() } : l.id === 'live' ? { ...l, ...(agents.length ? { text: agentsLine(agents) } : {}), agents: agents.map(a => ({ name: a.name, lastSeen: a.lastSeen, you: a.name === me })) } : l
  // Each card's size, where you set one (lib/ready-blocks.mjs blockSizes).
  const sizes = blockSizes()
  const sized = b => (sizes[b.id] ? { ...b, size: sizes[b.id] } : b)
  // The task file's items, each with the task it is on the board as.
  const withTasks = l => (l.id === 'todo' && Array.isArray(l.items) ? { ...l, items: onBoard(l.items, tasks) } : l)
  // The task file's card is named after the file it found.
  const title = l => (l.id === 'todo' && l.file ? `From ${l.file}` : blockById(l.id)?.title)
  // On by default: its card starts folded (the page's To do and Limits).
  const marked = b => (quiet.has(b.id) ? { ...b, quiet: true } : b)
  return inOrder(
    tasksBlock(tasks, { me, agents, ci: check('ci'), access: check('access') ?? (watched && { ...watched, quiet: true }) }),
    lines.map(l => withTasks(withAlarms(limitsFor(l, agent)))).map(l => marked(lineBlock(l, { title: title(l), type: viewOf(l.id) }))),
  ).map(sized)
}

// Refuse, with the board's own words, unless actor holds the task.
async function holding(board, id, actor) {
  const t = await board.show(id)
  if (t.status !== 'claimed' || t.claim.owner !== actor)
    throw new BoardError(5, `${t.id} is not claimed by ${actor}${t.claim ? ` (owner: ${t.claim.owner})` : ''}`)
  return t
}

// Run a shell command, renewing actor's claims as it goes, so a long run (a
// full test suite, a build) can't outlast the lease.
async function keepingClaim(board, actor, cmd, stdio) {
  const renew = setInterval(() => board.heartbeat(actor).catch(() => {}), Math.max(1000, LEASE_MS / 3))
  return new Promise(resolve => {
    const child = spawn(cmd, { shell: true, stdio })
    child.on('error', error => resolve({ status: null, error }))
    child.on('close', (status, signal) => resolve({ status, signal }))
  }).finally(() => clearInterval(renew))
}

// The task a command is for; with none, how the command is typed.
function needsId(cmd, id) {
  if (!id) throw new BoardError(2, usage(cmd))
  return id
}

const commands = {
  async list(board, _, flags) {
    const tasks = await board.list({ all: !!flags.all, ready: !!flags.ready, labels: many(flags.label) })
    if (flags.json) return tasks
    return tasks.length ? tasks.map(line).join('\n') : flags.ready || flags.label ? '(nothing matches)' : `(no open tasks)${atTerminal() ? '\nadd one: board add "Add a login page"' : ''}`
  },
  async show(board, [id], flags) {
    needsId('show', id)
    const t = await board.show(id)
    return flags.json ? t : describe(t)
  },
  async add(board, [title], flags) {
    if (flags.todo !== undefined) return addTodo(board, title, flags)
    if (!title) throw new BoardError(2, 'usage: board add "<title>" [--desc "..."] [--accept "how to tell it is done"] [--after T-001] [--label kind=bug] [--ring]')
    const by = text(flags.as) ?? process.env.BOARD_AGENT ?? (process.env.CODEX_THREAD_ID ? await actorOf(board, flags) : 'human')
    const t = await board.add(by, {
      title,
      description: text(flags.desc),
      accept: text(flags.accept),
      ring: !!flags.ring,
      after: many(flags.after),
      labels: many(flags.label),
    })
    // Until an agent has worked here, a person is told how to put one to work, as on the page.
    const tell = !flags.json && atTerminal() && !t.after?.length && !agentWorked(await board.list({ all: true }), by)
    return tell ? { ...t, tell } : t
  },
  // board remove <id>: take back a task nobody has started. An agent, only its own.
  async remove(board, [id], flags) {
    needsId('remove', id)
    const actor = await actorOf(board, flags)
    return board.remove(id, actor, { person: actor === PERSON })
  },
  // board ring <id>: ring an alarm when it is done. --off takes that back.
  async ring(board, [id], flags) {
    if (!id) throw new BoardError(2, 'usage: board ring <id> [--off]')
    const by = text(flags.as) ?? process.env.BOARD_AGENT ?? (process.env.CODEX_THREAD_ID ? await actorOf(board, flags) : 'human')
    return board.ring(id, by, !flags.off)
  },
  // board claim <id>, or --next: the first ready task (with --label, carrying
  // them), picked and claimed in one step. --wait 10m waits for one to come
  // ready. --lease 1h holds it that long between renewals.
  async claim(board, [id], flags) {
    const actor = await actorOf(board, flags)
    // A person's is theirs until they end it, unless they asked for a time.
    const leaseMs = duration(flags.lease, 'lease') ?? (actor === PERSON ? KEEP_MS : undefined)
    if (!flags.next) {
      if (!id || flags.label || flags.wait) throw new BoardError(2, 'usage: board claim <id> [--lease 1h], or board claim --next [--label kind=bug] [--wait 10m] [--lease 1h]')
      // With no name given, "human" may be someone else (an agent in a
      // terminal of its own), so a claim it already has is refused, not renewed.
      return board.claim(id, actor, { leaseMs, fresh: unnamed(flags) })
    }
    if (id) throw new BoardError(2, 'claim --next picks the task itself; leave out the id')
    const labels = many(flags.label)
    const until = Date.now() + (duration(flags.wait, 'wait') ?? 0)
    for (;;) {
      const t = await board.claimNext(actor, { labels, leaseMs })
      if (t) return t
      if (Date.now() >= until) throw new BoardError(10, `nothing ready to claim${labels.length ? ` with ${labels.join(', ')}` : ''}`)
      await sleep(Math.min(1000, until - Date.now()))
    }
  },
  heartbeat: async (board, _, flags) => board.heartbeat(await actorOf(board, flags), { leaseMs: duration(flags.lease, 'lease') }),
  async note(board, [id, note], flags) {
    if (!note) throw new BoardError(2, 'usage: board note <id> "<text>"')
    return board.note(id, await actorOf(board, flags), note)
  },
  release: async (board, [id], flags) => board.release(needsId('release', id), await actorOf(board, flags), text(flags.handoff), whereNow()),
  // Which agents changed a file, from the files each handoff and check
  // recorded: the latest first, with the task and where the work was.
  async who(board, [file]) {
    if (!file) throw new BoardError(2, 'usage: board who <file>')
    const rel = path.relative(projectDir(), path.resolve(file))
    const wanted = rel && !rel.startsWith('..') ? rel : file
    const hits = []
    // Archived tasks as they were, files and all.
    const whole = new Map((await board.archived()).map(t => [t.id, t]))
    for (const listed of await board.list({ all: true })) {
      const t = whole.get(listed.id) ?? listed
      // Each task once: its latest note that changed the file.
      const at = t.notes.findLastIndex(n => n.where?.files?.some(f => f === wanted || f.endsWith(`/${wanted}`)))
      if (at < 0) continue
      const n = t.notes[at]
      // A handoff the board wrote for a session that went away names that agent.
      const by = n.by === 'board' ? (t.notes.slice(0, at).findLast(m => m.by !== 'board')?.by ?? 'board') : n.by
      hits.push({ task: t.id, title: t.title, by, at: n.at, kind: n.check ? 'check' : 'handoff', where: n.where })
    }
    return { file: wanted, hits: hits.sort((a, b) => b.at.localeCompare(a.at)) }
  },
  // Run a check on a task you hold, in this checkout; record it only if it
  // passes. --passed records a check you ran yourself, without running it.
  async check(board, [id, cmd], flags) {
    if (!id || !cmd) throw new BoardError(2, 'usage: board check <id> "<command>" [--passed]')
    const actor = await actorOf(board, flags)
    await holding(board, id, actor)
    const ran = !flags.passed
    if (ran) {
      // Its output goes to stderr, so stdout stays the board's answer (and
      // --json stays JSON).
      const run = await keepingClaim(board, actor, cmd, ['ignore', 2, 2])
      if (run.status !== 0)
        throw new BoardError(8, `check failed: ${cmd} ${run.status === null ? `was stopped (${run.signal ?? run.error?.message})` : `exited ${run.status}`}; nothing recorded`)
    }
    return board.check(id, actor, { cmd, ran, where: whereNow() })
  },
  // board run <id> -- <command>: run any command on a task you hold, keeping
  // the claim alive however long it takes. Nothing is recorded (that is
  // board check); its output is its own, and board exits with its exit code.
  async run(board, [id, ...words], flags) {
    const cmd = words.join(' ')
    if (!id || !cmd) throw new BoardError(2, 'usage: board run <id> -- <command>')
    const actor = await actorOf(board, flags)
    await holding(board, id, actor)
    const run = await keepingClaim(board, actor, cmd, 'inherit')
    const t = await board.show(id)
    const still = t.claim?.owner === actor ? `${t.id} is still ${yours(t.claim)}` : `${t.id} is no longer yours`
    console.error(`board: ${cmd} ${run.status === null ? `was stopped (${run.signal ?? run.error?.message})` : `exited ${run.status}`}; ${still}`)
    process.exit(run.status ?? 1)
  },
  done: async (board, [id], flags) => board.done(needsId('done', id), await actorOf(board, flags), text(flags.note), { review: !!flags.review }),
  'release-all': async (board, _, flags) => board.releaseAll(await actorOf(board, flags), { handoff: text(flags.handoff), session: text(flags.session), where: whereNow() }),
  register(board, [name], flags) {
    const session = text(flags.session)
    if (!name || !session) throw new BoardError(2, 'usage: board register <name> --session <id>')
    return board.register(name, session)
  },
  // A name from what the session runs and when it joined: "claude 1".
  join(board, [kind], flags) {
    const session = text(flags.session)
    if (!kind || !session) throw new BoardError(2, 'usage: board join <claude|codex|...> --session <id>')
    return board.join(kind, session)
  },
  whoami: async (board, _, flags) => ({ name: await actorOf(board, flags) }),
  // Marked when one is you, as on the panel; at a terminal with no name, none is.
  agents: async (board, _, flags) => {
    const me = unnamed(flags) ? undefined : await actorOf(board, flags)
    return (await board.agents()).map(a => (a.name === me ? { ...a, you: true } : a))
  },
  // Everything a display needs, in one call: every task and the live agents.
  // A done task comes with its last note only (who finished it, and how): a
  // display polls this every few seconds, and done tasks pile up. `dir` says
  // which board it is, so a display that follows several can tell them apart.
  view: async board => ({
    look: readLook(),
    dir: DIR,
    tasks: (await board.list({ all: true })).map(t => (t.status === 'done' ? { ...t, notes: t.notes.slice(-1) } : t)),
    agents: await board.agents(),
  }),
  events: (board, [since]) => board.events(Number(since ?? 0)),
  // Follow the board as it changes, one line an event (--json: one JSON
  // object a line), until stopped. From now on, or from --since <seq> (0 for
  // everything). For scripts that act on what happens: post to a chat, start
  // an agent. The board itself never does.
  async tail(board, _, flags) {
    const all = await board.events(0)
    let since = flags.since === undefined ? (all.at(-1)?.seq ?? 0) : Number(text(flags.since))
    if (!Number.isInteger(since) || since < 0) throw new BoardError(2, '--since takes an event number: 0 for everything')
    for (;;) {
      for (const e of await board.events(since)) {
        console.log(flags.json ? JSON.stringify(e) : said(e))
        since = e.seq
      }
      await sleep(500)
    }
  },
  doctor: async (board, _, __, store) => ({ block: store, ...(await board.doctor()) }),
  where: () => DIR,
  // Your own storage blocks, in your blocks folder (never the project's):
  //   board block add <file or folder> [--name n]   install one; asks first
  //   board block list                               what is installed
  //   board block remove <name>
  // A project's config.json can name only what is installed here. Adding asks
  // a person at a terminal: an agent's shell has none, so an agent talked
  // into it by a repo's text can't install that repo's code.
  async block(_, [sub, arg], flags) {
    // What's installed, and which one this board names.
    if (sub === 'list') return { ...listBlocks(), board: storeStatus(DIR) }
    if (sub === 'remove') {
      if (!arg) throw new BoardError(2, 'usage: board block remove <name>')
      return { removed: removeBlock(arg).name }
    }
    if (sub !== 'add' || !arg) throw new BoardError(2, 'usage: board block add <file or folder> [--name <name>] | board block list | board block remove <name>')
    const plan = blockPlan(arg, text(flags.name))
    if (!process.stdin.isTTY || !process.stderr.isTTY)
      throw new BoardError(2, `board block add asks a person to confirm, at a terminal. Read ${plan.from}, then run board block add yourself`)
    const shown = plan.files.slice(0, 20)
    console.error(
      [
        `Install storage block "${plan.name}" from ${plan.from}`,
        `into ${blocksDir()}?`,
        ...(plan.files.length ? [`its code (${plan.files.length} files):`, ...shown.map(f => `  ${path.relative(process.cwd(), f) || f}`), ...(plan.files.length > shown.length ? [`  … ${plan.files.length - shown.length} more`] : [])] : []),
        'It runs with modBOARD\'s own access: your files, environment and network.',
        `Any board whose config.json says "store": "${plan.name}" will run it.`,
      ].join('\n'),
    )
    const rl = readline.createInterface({ input: process.stdin, output: process.stderr })
    // Ctrl+D or Ctrl+C is a no.
    const answer = await rl
      .question('Install it? Type yes: ')
      .catch(() => '')
      .finally(() => rl.close())
    if (answer.trim().toLowerCase() !== 'yes') throw new BoardError(2, 'not installed; nothing changed')
    return installBlock(arg, text(flags.name))
  },
  // Ready-made blocks: reviewed commands that show a line about this project.
  //   board blocks                 the ones you turned on, with their lines now
  //   board blocks --all           every block, on or off (nothing runs)
  //   board blocks on <id>         turn one on (off: off), in your own settings
  //   board blocks run <id>        one block's line, for a display that polls
  //   board blocks add <name> --run "<command>" [--title T] [--every 30s]
  //                                one of your own: a command's first line, in
  //                                every display; asks you at a terminal first
  //   board blocks remove <name>
  // Which are on, and your own, are yours (~/.config/modboard/settings.json);
  // a project can't add or turn one on. Each runs in this checkout, so it is
  // about this project.
  async blocks(_, [sub, id], flags) {
    if (sub === 'add') {
      const line = text(flags.run)
      if (!id || !line) throw new BoardError(2, 'usage: board blocks add <name> --run "<command>" [--title <title>] [--every 30s]')
      const every = duration(flags.every, 'every')
      const secrets = secretFlags(flags.secret)
      if (!process.stdin.isTTY || !process.stderr.isTTY)
        throw new BoardError(2, `board blocks add asks a person to confirm, at a terminal: run it yourself to add "${id}"`)
      console.error(
        [
          `Add your own block "${id}", which runs:`,
          `  ${line}`,
          `every ${Math.round((every ?? 30_000) / 1000)}s while a display shows the board, in whichever project it shows,`,
          'with your access: your files, environment and network. It shows the first line it prints.',
          ...(Object.keys(secrets).length ? [`It gets ${Object.entries(secrets).map(([k, v]) => `$${k} from secret ${v}`).join(', ')}.`] : []),
        ].join('\n'),
      )
      const rl = readline.createInterface({ input: process.stdin, output: process.stderr })
      const answer = await rl
        .question('Add it? Type yes: ')
        .catch(() => '')
        .finally(() => rl.close())
      if (answer.trim().toLowerCase() !== 'yes') throw new BoardError(2, 'not added; nothing changed')
      try {
        return addCommandBlock(id, line, { title: text(flags.title), every, secrets })
      } catch (err) {
        throw new BoardError(err.code ?? 2, err.message)
      }
    }
    // board blocks network off|on: every block's network, at once (yours,
    // which are shell commands, aren't limited by this).
    if (sub === 'network') {
      if (id !== 'on' && id !== 'off') return { network: networkOff() ? 'off' : 'on' }
      return setNetwork(id === 'on')
    }
    if (sub === 'remove') {
      if (!id) throw new BoardError(2, 'usage: board blocks remove <name>')
      try {
        return removeCommandBlock(id)
      } catch (err) {
        throw new BoardError(err.code ?? 2, err.message)
      }
    }
    if (sub === 'on' || sub === 'off') {
      if (!id) throw new BoardError(2, `usage: board blocks ${sub} <id>`)
      try {
        return setEnabled(id, sub === 'on')
      } catch (err) {
        throw new BoardError(err.code ?? 2, err.message)
      }
    }
    const opts = { tasks: boardTasks, agents: boardAgents }
    if (sub === 'run') {
      if (!id || !blockById(id)) throw new BoardError(id ? 4 : 2, id ? `no block "${id}"; board blocks --all lists them` : 'usage: board blocks run <id>')
      return runBlock(id, process.cwd(), opts)
    }
    if (sub) throw new BoardError(2, 'usage: board blocks [--all] | board blocks on|off|run <id> | board blocks add <name> --run "<command>" | board blocks remove <name> | board blocks network on|off')
    if (flags.all) return { all: registry(), ...(networkOff() ? { networkOff: true } : {}) }
    // Every block that's on, at once: one that is slow or fails holds up none of the others.
    // One on by default with nothing to say is left out.
    return { lines: (await Promise.all(enabledIds().map(b => runBlock(b, process.cwd(), opts)))).filter(worthShowing) }
  },
  // board secret set <name> [--stdin] | board secret remove <name> | board secret list
  // A secret for your blocks (an API token), kept in the OS keychain. Set
  // asks for it at a terminal, not shown as you type (--stdin reads it from a
  // pipe instead); it never goes in an argument, a file or your history.
  // There is no command that prints one back.
  async secret(_, [sub, name], flags) {
    const ok = f => {
      try {
        return f()
      } catch (err) {
        throw new BoardError(typeof err.code === 'number' ? err.code : 3, err.message)
      }
    }
    if (sub === 'list') return { secrets: secretNames() }
    if (sub === 'remove') {
      if (!name) throw new BoardError(2, 'usage: board secret remove <name>')
      settingsToChange()
      const r = ok(() => removeSecret(name))
      rememberSecret(name, false)
      return r
    }
    if (sub !== 'set' || !name) throw new BoardError(2, 'usage: board secret set <name> [--stdin] | board secret remove <name> | board secret list')
    // Settings that can't take the name: say so before asking for the secret.
    settingsToChange()
    let value
    if (flags.stdin) value = (await readAll(process.stdin)).replace(/\r?\n$/, '')
    else if (process.stdin.isTTY && process.stderr.isTTY) value = await askHidden(`Secret ${name} (not shown): `)
    else throw new BoardError(2, 'board secret set asks at a terminal; to pipe the value in, add --stdin')
    const r = ok(() => setSecret(name, value))
    rememberSecret(name, true)
    return r
  },
  // board weather <place> [--fahrenheit] | board weather off | board weather
  // The place for the weather block, in your settings, and turns it on. A
  // name is looked up once at Open-Meteo; "12.97,77.59" is used as it is.
  // --name names a place given as latitude,longitude (the mod passes the
  // place it found, so both show the same name). With no place, it says the
  // one set, with its coordinates, for the mod to read.
  async weather(_, words, flags) {
    const said = words.join(' ').trim()
    if (!said) {
      const w = weatherSettings()
      return w ? { weather: w.name, latitude: w.latitude, longitude: w.longitude, fahrenheit: w.fahrenheit } : { weather: null, fahrenheit: false }
    }
    if (said === 'off') return setWeather(null)
    if (said === 'here') {
      const p = await placeFromIp().catch(err => {
        throw new BoardError(3, `couldn't tell where you are (${err.message}); try a city`)
      })
      if (!p) throw new BoardError(4, "couldn't tell where you are; try a city")
      return setWeather(p, { fahrenheit: !!flags.fahrenheit })
    }
    const name = text(flags.name)
    if (name !== undefined && (!name.trim() || name.length > 60)) throw new BoardError(2, '--name: up to 60 characters')
    let found
    try {
      found = await findPlaces(said)
    } catch (err) {
      throw new BoardError(3, `couldn't reach Open-Meteo to find "${said}" (${err.message}); try latitude,longitude`)
    }
    if (!found) throw new BoardError(4, `no place called "${said}"; try a city, or latitude,longitude`)
    // The likeliest, saying which it is, and how to have another.
    const [first, ...others] = found
    const place = { name: name && /^\s*-?\d/.test(said) ? name.trim() : first.name, latitude: first.latitude, longitude: first.longitude }
    return { ...setWeather(place, { fahrenheit: !!flags.fahrenheit }), ...(others.length ? { others: others.map(o => o.name) } : {}) }
  },
  // board alarm [7:30 [--days daily|mon-fri] | off [7:30]] · board alarm --note "why" [--at 18:00 | --in 5]
  // The alarms every board rings (lib/alarms.mjs): a time rings once, at the
  // next 7:30; with --days it repeats (daily, weekdays, weekends, mon-fri,
  // mon,wed,fri). Off clears them (or those times), none lists them. With --note it is
  // an agent's: once, now, at a time or in some minutes. --take (for a
  // display) takes the one-offs now due, so only it rings them.
  alarm(_, words, flags) {
    const wrap = f => {
      try {
        return f()
      } catch (err) {
        throw new BoardError(err.code ?? 1, err.message)
      }
    }
    if (flags.take) return wrap(() => takeDue())
    // For the displays (lib/alarms.mjs, Which chat rings): the chat in use,
    // one closing, a daily alarm's minute seen, and a stop.
    if (flags.active !== undefined) return wrap(() => setActive(text(flags.active)))
    if (flags.leave !== undefined) return wrap(() => leaveActive(text(flags.leave)))
    if (flags.ring !== undefined) return wrap(() => claimRing(text(flags.ring), text(flags.by) ?? ''))
    if (flags.stop !== undefined) return wrap(() => stopRing(text(flags.stop)))
    if (flags.note !== undefined) {
      if (words.length) throw new BoardError(2, 'usage: board alarm --note "why" [--at 18:00 | --in 5]')
      if (flags.at !== undefined && flags.in !== undefined) throw new BoardError(2, 'give --at or --in, not both')
      return wrap(() => addOnce({ note: text(flags.note), at: flags.at === undefined ? undefined : text(flags.at), inMinutes: flags.in }))
    }
    const said = words.join(' ').trim()
    if (!said) return alarmsView()
    const [first, ...more] = words
    if (first === 'off' || first === 'clear') return wrap(() => clearAlarms(more.join(',')))
    // No days: once. Days (daily among them) make it repeat.
    if (flags.days === undefined) return wrap(() => setOnce(said))
    const days = parseDays(text(flags.days))
    if (days === undefined) throw new BoardError(2, `"${flags.days}" is not days; try daily, mon-fri, weekdays, weekends or mon,wed,fri`)
    return wrap(() => setAlarm(said, days))
  },
  // board timer [25 [--note "why"] | off]: the one countdown every board and
  // the Claude Code mod show and ring (lib/alarms.mjs). None says how it stands.
  timer(_, words, flags) {
    const said = words.join(' ').trim()
    try {
      // --take <endsAt>, for a display: whether it is the one to ring the
      // timer that just ran out.
      if (flags.take !== undefined) {
        if (said) throw Object.assign(new Error('usage: board timer --take <endsAt>'), { code: 2 })
        return takeRing(Number(text(flags.take)))
      }
      if (!said) {
        if (flags.note !== undefined) throw Object.assign(new Error('usage: board timer 25 --note "why"'), { code: 2 })
        return { timer: readTimer() }
      }
      if (said === 'off' || said === 'stop') return stopTimer()
      return startTimer({ minutes: said.replace(/\s*(m|min|mins|minutes?)$/i, ''), note: flags.note === undefined ? '' : text(flags.note) })
    } catch (err) {
      throw new BoardError(err.code ?? 1, err.message)
    }
  },
  // board limits -- <json>: the mod saves Claude Code's latest plan-limit
  // reading ({"limits":[{kind, percentUsed, resetsAt}]}) for the Limits block.
  // Not for people: Claude Code is where the numbers come from.
  limits(_, words) {
    let reading
    try {
      reading = JSON.parse(words.join(' '))
    } catch {
      throw new BoardError(2, 'usage: board limits -- <json reading>')
    }
    try {
      return saveLimits(reading)
    } catch (err) {
      throw new BoardError(err.code ?? 2, err.message)
    }
  },
  // The project's own task.md, for display; it never touches the board.
  // Each item says the task it is on the board as; a board that can't be
  // read, or isn't there yet, leaves the file as it is.
  async taskfile() {
    const r = readTaskFile(process.env.BOARD_TASKFILE_DIR ?? projectDir())
    const tasks = r.items.length && fs.existsSync(DIR) ? await boardTasks().catch(() => []) : []
    return { ...r, items: onBoard(r.items, tasks) }
  },
  // board launch: shows the board beside the chat in the Claude desktop app.
  // Adds (or brings up to date) a "modboard" entry in this project's
  // .claude/launch.json, which the app's browser pane starts and opens:
  // board serve, run by this node and this install, by absolute path, so it
  // works whatever the app's PATH holds (nvm, a project-local install).
  // Other entries in the file are kept as they are.
  launch: () => writeLaunch(projectDir()),
  // board colours [<look> | <role> <colour>]: the board's look, in every
  // display, or one colour of it. With none given, says what each is now.
  colours(_, words) {
    if (words.length === 1) setLook(words[0] === 'reset' ? 'classic' : words[0].toLowerCase())
    else if (words.length) setColours({ [words[0]]: words.slice(1).join(' ') })
    return readLook()
  },
  // board sync: the files whose change is news (lib/sync.mjs), for a display
  // that watches them itself (the Claude Code mod). Not for people.
  sync: () => syncPaths(),
  // board antigravity [--dir <project>]: install (or update) modBOARD's side
  // panel in Antigravity, which doesn't draw MCP Apps but runs plugins with a
  // panel. The panel shows the conversation's project's board when it has
  // one, else this one: --dir, or the project this is run in.
  // Copies integrations/antigravity/modboard into its plugins folder and names
  // this install in the panel's settings, so updating modboard updates it.
  antigravity: (_, __, flags) => installAntigravity(flags),
  // board setup [--dir <project>] [--dry-run]: connects every app on this
  // machine that can show the board (lib/setup.mjs): Claude Code, Codex,
  // Claude Desktop, Antigravity. It lists what it would change, then asks a
  // person at a terminal before each app: it changes other apps' settings.
  // --dry-run only lists. --yes sets up every app listed without asking:
  // for an agent, once the person said yes in the chat to the --dry-run
  // list it showed them ("set up the board"). The project it
  // runs in (or --dir) is the default board, for apps that don't know your
  // project. Safe to run again: what is set up already is left alone.
  async setup(_, __, flags) {
    const yes = flags.yes === true
    const want = flags.dir === undefined ? projectDir() : typeof flags.dir === 'string' ? path.resolve(flags.dir) : ''
    if (!want || !fs.statSync(want, { throwIfNoEntry: false })?.isDirectory()) throw new BoardError(2, 'usage: board setup [--dir <project folder>] [--dry-run | --yes]')
    const dir = fs.realpathSync(want)
    const steps = setupSteps({ home: ROOT, bin: SELF, dir, antigravity: { plugins: antigravityPlugins(), install: d => installAntigravity({ dir: d }) } })
    const ignore = process.env.BOARD_DIR ? null : gitignoreStep({ dir, git: gitSync, folder: root => path.basename(inside(root)) })
    if (ignore) steps.push(ignore)
    const width = Math.max(...steps.map(st => st.app.length)) + 3
    const state = st => (!st.found ? 'not installed, skipped' : st.done ? 'already set up' : st.change)
    const plan = [`modBOARD setup · default board: ${dir}`, '', ...steps.map(st => `  ${st.app.padEnd(width)}${state(st)}`), '']
    const todo = steps.filter(st => st.found && !st.done)
    // The browser needs no restart, so it is the first thing to try.
    const seeNow = ['', `See it now: board open${flags.dir === undefined ? '' : ` --dir ${JSON.stringify(dir)}`}`, '']
    if (flags.json && flags['dry-run']) return { dir, steps: steps.map(({ id, app, found, done, change }) => ({ id, app, found, done, change })) }
    if (flags['dry-run']) return [...plan, todo.length ? 'Nothing changed (--dry-run). Run board setup to make these changes (board setup --yes, once the person agreed).' : 'Nothing to change.'].join('\n')
    if (!todo.length) return [...plan, 'Everything here is set up.', ...seeNow, 'In any of these apps, say:', ...TO_SAY].join('\n')
    if (!yes && (!process.stdin.isTTY || !process.stderr.isTTY))
      throw new BoardError(2, 'board setup asks you at a terminal before it changes your apps: run it yourself, or show the person board setup --dry-run and, once they say yes, run board setup --yes')
    console.error(plan.join('\n'))
    const rl = yes ? null : readline.createInterface({ input: process.stdin, output: process.stderr })
    const results = []
    try {
      for (const st of todo) {
        const answer = yes ? 'y' : (await rl.question(`${st.ask ?? `Set up ${st.app}?`} [Y/n] `).catch(() => 'n')).trim().toLowerCase()
        if (answer && answer !== 'y' && answer !== 'yes') {
          results.push({ st, mark: '–', said: 'skipped' })
          continue
        }
        try {
          results.push({ st, mark: '✓', said: st.apply(), ok: true })
        } catch (err) {
          results.push({ st, mark: '✗', said: `failed: ${err.message}`, failed: true })
        }
      }
    } finally {
      rl?.close()
    }
    const restart = results.filter(r => r.ok && r.st.restart).map(r => `  ${r.st.restart}`)
    const summary = [
      '',
      ...results.map(r => `  ${r.mark} ${r.st.app.padEnd(width)}${r.said}`),
      ...(results.some(r => r.ok) ? seeNow : ['']),
      ...(restart.length ? ['Restart to load it in your apps:', ...restart, ''] : []),
      ...(results.some(r => r.ok) ? ['Then, in any of these apps, say:', ...TO_SAY] : ['Nothing changed. Run board setup again whenever you like.']),
    ].join('\n')
    if (results.some(r => r.failed)) {
      console.log(summary)
      throw new BoardError(1, 'some apps were not set up (see above); fix that, then run board setup again')
    }
    return summary
  },
  // board serve [--port 4477] [--dir <project>] [--open] [--read-only]: the
  // board as a dashboard in your own browser, this machine only, the same page
  // the apps draw. Its buttons act for you (BOARD_AGENT, else "human"), as
  // board mcp's do; --read-only turns them off. Runs until stopped.
  // With no --port, PORT if set (the Claude desktop app's browser pane sets
  // it when it moves a server off a port in use), else 4477.
  async serve(board, _, flags) {
    const given = flags.port ?? (process.env.PORT || undefined)
    const port = given === undefined ? 4477 : typeof given === 'string' && /^\d+$/.test(given) ? Number(given) : NaN
    if (!Number.isInteger(port) || port < 0 || port > 65535) throw new BoardError(2, 'usage: board serve [--port 4477] [--dir <project>] [--open] [--read-only]')
    const me = process.env.BOARD_AGENT || 'human'
    const act = flags['read-only'] ? undefined : boardActions(board, me)
    const which = boardId(DIR, projectDir(), act ? me : '')
    let url
    try {
      const server = createBench(boardBlocks(board, act ? me : undefined), { look: readLook, sync: createSync(syncPaths), act, token: process.env.BOARD_WORKER ? process.env.BOARD_PAGE_TOKEN : undefined, ...(act ? { catalog: blockCatalog, arrange: setBlocks, resize: setSize, setLook, place: placeWeather, alarms: ALARM_TOOLS } : {}), which })
      url = await listen(server, port)
      const idle = Number(process.env.BOARD_IDLE_MINUTES)
      if (idle > 0) endWhenIdle(server, idle, () => process.exit(0))
    } catch (err) {
      // Already up: --open wants the page, not a second server.
      if (err.code === 'EADDRINUSE' && (await whoIsOn(port)) === which) {
        const at = `http://127.0.0.1:${port}/`
        if (!flags.open) throw new BoardError(2, `the board is already running at ${at}; board open opens it`)
        openInBrowser(at)
        return `modBOARD is already running at ${at}`
      }
      throw new BoardError(2, err.code === 'EADDRINUSE' ? `port ${port} is in use by something else; board open finds a free one, or try board serve --port <another>` : err.message)
    }
    console.log(`modBOARD at ${url}  (this machine only; ${act ? `its buttons act as ${me}` : 'read-only'}; Ctrl-C stops it)`)
    if (flags.open) openInBrowser(url)
    // Under the front (lib/reload.mjs): new code, a fresh start on this port.
    if (process.env.BOARD_WORKER) {
      const code = watcher(ROOT, { every: 0 })
      setInterval(() => code.changed() && process.exit(RELOAD), 2000)
    }
    return new Promise(() => {})
  },
  // board open: the Board in your browser. The one already running for this
  // project, else one started in the background, which stops by itself once
  // its last page has been closed a while (lib/open.mjs).
  async open(_board, _, flags) {
    const start = port => {
      const env = { ...process.env, BOARD_IDLE_MINUTES: process.env.BOARD_IDLE_MINUTES ?? String(IDLE_MINUTES) }
      const child = spawn(process.execPath, [SELF, 'serve', '--port', String(port)], { detached: true, stdio: 'ignore', windowsHide: true, env })
      let stopped = false
      child.on('error', () => (stopped = true)).on('exit', () => (stopped = true))
      child.unref()
      return { stopped: () => stopped }
    }
    const { url, started } = await findOrStart(boardId(DIR, projectDir(), process.env.BOARD_AGENT || 'human'), start)
    // Only its address, for an app that shows it in a browser of its own.
    if (flags.print) return url
    openInBrowser(url)
    return `opened ${url} in your browser${started ? `; it stops ${IDLE_MINUTES} minutes after you close the page` : ''}`
  },
  // board mcp [--dir <project>]: the board as a local MCP server on stdio, drawn as an MCP App
  // where the host can (codex mcp add modboard -- board mcp). Its buttons act
  // for the person, as BOARD_AGENT, else "human". stdout carries the protocol
  // only, so it exits when the host hangs up.
  async mcp(board) {
    const { version } = JSON.parse(fs.readFileSync(new URL('../package.json', import.meta.url), 'utf8'))
    const me = process.env.BOARD_AGENT || 'human'
    // The host gone (stdin ended): open waits answer now, so the process can exit.
    const hostGone = new AbortController()
    process.stdin.once('end', () => hostGone.abort())
    await runStdio(createMcp({ read: boardBlocks(board, me), look: readLook, act: boardActions(board, me), catalog: blockCatalog, arrange: setBlocks, resize: setSize, setLook, place: placeWeather, alarms: ALARM_TOOLS, changes: since => waitForChange(syncPaths(), since, { waitMs: Number(process.env.BOARD_WAIT_MS) || undefined, signal: hostGone.signal }), version }))
    process.exit(0)
  },
}

// The flags each command reads, besides --as and --json, which every command
// takes. Anything else is refused: a guessed flag (--description for --desc)
// would otherwise be dropped without a word, and the task saved without it.
const FLAGS = {
  list: ['all', 'ready', 'label'],
  add: ['desc', 'accept', 'ring', 'after', 'label', 'todo'],
  claim: ['next', 'label', 'wait', 'lease'],
  heartbeat: ['lease'],
  tail: ['since'],
  ring: ['off'],
  release: ['handoff'],
  check: ['passed'],
  run: [],
  block: ['name'],
  blocks: ['all', 'run', 'title', 'every', 'secret'],
  secret: ['stdin'],
  open: ['dir', 'print'],
  serve: ['port', 'dir', 'open', 'read-only'],
  mcp: ['dir'],
  antigravity: ['dir'],
  setup: ['dir', 'dry-run', 'yes'],
  weather: ['fahrenheit', 'name'],
  alarm: ['note', 'at', 'in', 'take', 'days', 'active', 'leave', 'ring', 'by', 'stop'],
  timer: ['note', 'take'],
  done: ['note', 'review'],
  'release-all': ['handoff', 'session'],
  register: ['session'],
  join: ['session'],
}

function checkFlags(cmd, flags) {
  const known = ['as', 'json', ...(FLAGS[cmd] ?? [])]
  const unknown = Object.keys(flags).filter(f => !known.includes(f))
  if (unknown.length)
    throw new BoardError(
      2,
      `${cmd} doesn't take ${unknown.map(f => `--${f}`).join(', ')}; it takes ${known.map(f => `--${f}`).join(', ')}`,
    )
}

// What to say in an app once it's connected: the page says the second too.
const PUT_TO_WORK = 'take the next task on the board and do it'
const TO_SAY = ['  "show the board"                               to see it', `  "${PUT_TO_WORK}"    to put an agent to work`]

// The browser pane's entry for the board (board launch).
export const LAUNCH_NAME = 'modboard'
export function launchEntry() {
  return { name: LAUNCH_NAME, runtimeExecutable: process.execPath, runtimeArgs: [SELF, 'serve'], port: 4477 }
}
function writeLaunch(root) {
  const file = path.join(root, '.claude', 'launch.json')
  let config = { version: '0.0.1', configurations: [] }
  if (fs.existsSync(file)) {
    try {
      config = JSON.parse(fs.readFileSync(file, 'utf8'))
    } catch {
      throw new BoardError(2, `${file} isn't valid JSON; fix it, or move it aside, then run board launch again`)
    }
    if (!config || typeof config !== 'object' || Array.isArray(config)) throw new BoardError(2, `${file} isn't a launch configuration; fix it, or move it aside`)
    if (!Array.isArray(config.configurations)) config.configurations = []
    config.version ??= '0.0.1'
  }
  const entry = launchEntry()
  const at = config.configurations.findIndex(c => c?.name === LAUNCH_NAME)
  const before = at >= 0 ? JSON.stringify(config.configurations[at]) : null
  if (at >= 0) config.configurations[at] = entry
  else config.configurations.push(entry)
  const changed = before !== JSON.stringify(entry)
  if (changed) {
    fs.mkdirSync(path.dirname(file), { recursive: true })
    const tmp = `${file}.${process.pid}.tmp`
    fs.writeFileSync(tmp, JSON.stringify(config, null, 2) + '\n')
    fs.renameSync(tmp, file)
  }
  return { launch: LAUNCH_NAME, file, added: at < 0, changed }
}

// Commands that read no board, so no storage block is loaded for them.
// Commands that work but aren't offered yet, or are for programs.
const HIDDEN = new Set(['secret', 'limits', 'sync'])

const BOARDLESS = new Set(['setup', 'open', 'launch', 'where', 'taskfile', 'block', 'blocks', 'antigravity', 'weather', 'alarm', 'timer', 'colours', 'secret', 'limits', 'sync'])
// Displays act for a person, who has no process to watch: their claims end by
// lease alone, not when the app showing the board quits (lib/holder.mjs).
const DISPLAYS = new Set(['serve', 'mcp'])

async function main() {
  const [cmd, ...rest] = process.argv.slice(2)
  // board --version (or -v, or version): which modboard this is.
  if (cmd === '--version' || cmd === '-v' || cmd === 'version') {
    console.log(JSON.parse(fs.readFileSync(new URL('../package.json', import.meta.url), 'utf8')).version)
    return
  }
  // board, board help, board --help; board help claim, board claim --help.
  // Hidden commands have none: secrets wait for a block that needs a key (plan 4.1).
  const general = cmd === undefined || cmd === 'help' || cmd === '--help' || cmd === '-h'
  const about = general ? rest[0] : asksHelp(rest) ? cmd : undefined
  if (general || about !== undefined) {
    const said = help(about)
    if (said) return console.log(said)
  }
  const { pos, flags } = parseArgs(rest)
  const run = !general && Object.hasOwn(commands, cmd) && commands[cmd]
  if (!run) {
    console.error(`board: no command "${general ? about : cmd}"; board help lists them`)
    process.exit(2)
  }
  personReads = !flags.json && atTerminal() && (text(flags.as) ?? process.env.BOARD_AGENT ?? (process.env.CODEX_THREAD_ID ? '' : PERSON)) === PERSON
  try {
    checkFlags(cmd, flags)
    const { store, name } = BOARDLESS.has(cmd) ? { store: null, name: '' } : await loadStore(DIR)
    const board =
      store &&
      createEngine(store, {
        leaseMs: LEASE_MS,
        presenceMs: Number(process.env.BOARD_PRESENCE_MS ?? 3 * 60 * 1000),
        holder: DISPLAYS.has(cmd) ? undefined : createHolder(),
      })
    const out = await run(board, pos, flags, name)
    const say = !flags.json && SAY[cmd]
    console.log(say ? say(out) : flags.json || typeof out !== 'string' ? JSON.stringify(out, null, 2) : out)
  } catch (err) {
    // The libraries' own refusals carry an exit code too; anything else is a bug.
    if (!(err instanceof BoardError) && !Number.isInteger(err.code)) throw err
    if (flags.json) console.log(JSON.stringify({ error: err.message, code: err.code }))
    else console.error(`board: ${calledIn(err.message)}`)
    process.exit(err.code)
  }
}

main()

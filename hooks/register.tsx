import { atom, read, update } from 'claude-code'
import type { EngineInterface, Register } from 'claude-code'
import { scrolled } from './scroll'

import type { Agent, AskAbout, ReadyBlock, ReadyValue, Task, TaskFile, Weather } from '../types'
import { BLOCKS, type BandForm, type Block, type Ctx } from './blocks'
import type { Asked, Tidied, CommandState } from './blocks/types'
import { CAP } from './blocks/board'
import { alertInk, LookTab, painted, PRESS, type Looks } from './blocks/colours'
import { Preview } from './blocks/preview'
import { apart, lineUnder, link, pressable } from './blocks/types'
import { commandBlock, firstLine, parseCommandBlocks } from './blocks/command'
import { DONE_FIRST, groupOpen, taskOpen, Title, type GroupName } from './blocks/tasks'
import { NeedsYou } from './blocks/needs'
import { Problem } from './blocks/problem'
import { tone } from './blocks/meter'
import { nextKind, nextTier, splitItems, tierItems } from './blocks/taskfile'
import { startSync } from './sync'
import { cli, same } from './cli'
import {
  agentAlarm,
  agentTimer,
  alarmCommand,
  clearAlarmAt,
  timerCommand,
  alarmTime,
  loadAlarms,
  loadReminders,
  pullAlarms,
  pullTimer,
  ringFinished,
  setAlarmSetting,
  setAlarmSession,
  markActive,
  leaveActive,
  stopAlarmEverywhere,
  alarmState,
  stopAlarm,
  startTimer,
  stopTimer,
  tick,
  TICK_MS,
  timerTick,
} from './alarms'
import { hhmm } from './blocks/clock'
import { LONGER, minutesOf } from './blocks/timer'

// The mod is an adapter: every board read and write goes through bin/board.mjs,
// the same CLI Codex or a human runs, so it works whatever storage block holds
// the board. The mod adds what only Claude's host can: the session's identity,
// heartbeats, usage readings, and a display built from blocks (./blocks): a
// one-line band above the prompt, and the /board pane.

const PANE = 'modboard'
const HEARTBEAT_MS = 60_000
const PRESENCE_MS = 60_000
// Pane blocks that draw a bar; together they make one section.
const BARS = new Set(['compact', 'usage', 'context'])
// Both ticked, the timer draws inside the clock's section.
const CLOCK = new Set(['pixel-clock', 'timer'])
const COMMAND_MS = 30_000
// How old a command block's result gets before it says its age, and how long
// its command fails before it says it is not updating: the `stale` setting, in minutes.
let staleMs = 5 * 60_000
let commandNames: string[] = []
const NAME_TRIES = 9

const tasks = atom({ plugin: 'modboard', key: 'tasks' } as const, [])
const agents = atom({ plugin: 'modboard', key: 'agents' } as const, [])
const me = atom({ plugin: 'modboard', key: 'me' } as const, '')
const usage = atom({ plugin: 'modboard', key: 'usage' } as const, { limits: [] })
const model = atom({ plugin: 'modboard', key: 'model' } as const, '')
const effort = atom({ plugin: 'modboard', key: 'effort' } as const, '')
const custom = atom({ plugin: 'modboard', key: 'custom' } as const, {} as Record<string, string>)
// When each command block last succeeded, and since when it has failed.
const commandState = atom({ plugin: 'modboard', key: 'commandState' } as const, {} as Record<string, CommandState>)
const taskfile = atom({ plugin: 'modboard', key: 'taskfile' } as const, { file: null, items: [] } as TaskFile)
const taskfileOpen = atom({ plugin: 'modboard', key: 'taskfileOpen' } as const, false)
// Whether the pane is open now: set when it is placed, cleared when it closes,
// by modBOARD on the band or by its own ✕.
const paneOpen = atom({ plugin: 'modboard', key: 'paneOpen' } as const, false)
const taskfileTier = atom({ plugin: 'modboard', key: 'taskfileTier' } as const, '')
// The tag To do is filtered to; '' is every tag.
const taskfileKind = atom({ plugin: 'modboard', key: 'taskfileKind' } as const, '')
const groupsOpen = atom({ plugin: 'modboard', key: 'groupsOpen' } as const, {} as Record<string, boolean>)
const doneShown = atom({ plugin: 'modboard', key: 'doneShown' } as const, DONE_FIRST)
// On the Blocks tab, the groups whose ▶ was pressed to open their rows.
const listOpen = atom({ plugin: 'modboard', key: 'listOpen' } as const, {} as Record<string, boolean>)
// The task whose worktree path was just copied, for a moment; and the home
// directory, so a path reads ~/code/app.
const copied = atom({ plugin: 'modboard', key: 'copied' } as const, '')
const home = atom({ plugin: 'modboard', key: 'home' } as const, '')
const COPIED_MS = 2_000
// Why the last read of the board failed, or '' when it worked: the pane would
// otherwise go on showing old tasks as if they were current.
// The board's look (blocks/colours.tsx), as the board last gave it.
const looks = atom({ plugin: 'modboard', key: 'looks' } as const, { colours: {}, look: 'classic', looks: [] } as Looks)
const boardError = atom({ plugin: 'modboard', key: 'boardError' } as const, '')
// What the pane shows: the board, or the list of blocks to tick on and off.
const paneView = atom({ plugin: 'modboard', key: 'paneView' } as const, 'board')
// The pane's blocks by name, in order: the `pane` setting, until the person
// ticks blocks on the list; then their choice, kept between sessions.
// The block just moved on the Order screen, lit for a moment.
const moved = atom({ plugin: 'modboard', key: 'moved' } as const, '')
const MOVED_MS = 1_500
// How long the note beside the tabs stays after the last change.
const NOTE_MS = 3_000
// The board's blocks, in order, when the open tab of the list was opened: the
// note beside the tabs says what changed since.
const listStart = atom({ plugin: 'modboard', key: 'listStart' } as const, [] as string[])
// The same for Project's blocks, which are ticked in your settings and not in the pane's list.
const readyStart = atom({ plugin: 'modboard', key: 'readyStart' } as const, {} as Record<string, boolean>)
const paneBlocks = atom({ plugin: 'modboard', key: 'paneBlocks' } as const, [] as string[])
// Ready-made blocks (board blocks): the registry as the CLI reports it, with
// which are on; and each one's last line, for this session's project.
const readyList = atom({ plugin: 'modboard', key: 'readyList' } as const, [] as ReadyBlock[])
const readyValues = atom({ plugin: 'modboard', key: 'readyValues' } as const, {} as Record<string, ReadyValue>)
// What `Ask me first` changed last, and how long the panel offers its undo
// (`allowctl undo` in a terminal does after that).
const asked = atom({ plugin: 'modboard', key: 'asked' } as const, null as Asked | null)
const tidied = atom({ plugin: 'modboard', key: 'tidied' } as const, null as Tidied | null)
const UNDO_MS = 5 * 60_000

// The weather. (The clock's minute, the alarms and the timer are
// hooks/alarms.ts's alone: the pane asks it for them, alarmState.)
const weather = atom({ plugin: 'modboard', key: 'weather' } as const, null as Weather | null)
// Whether the weather has a place to be read for; the clock says how to give one when not.
const located = atom({ plugin: 'modboard', key: 'located' } as const, false)
const WEATHER_MS = 15 * 60_000
const WEATHER_RETRY_MS = 60_000

let session = ''
let lastBeat = 0


async function board($: EngineInterface, args: string[]) {
  // --as goes last, but before a bare --, after which everything is text.
  const as = ['--as', await read($, me)]
  const end = args.indexOf('--')
  return cli($, end < 0 ? [...args, ...as] : [...args.slice(0, end), ...as, ...args.slice(end)])
}

// The plan limits, saved for the board's Limits block (board limits): only
// Claude Code knows them, so a display outside the session reads them from
// there. Saved when a whole percent or a reset changes, and at least every
// ten minutes so the board can tell a fresh reading from an old one. Never
// waited on, and a failure is dropped: the next reading tries again.
let limitsSaved = { key: '', at: 0 }
// This session's context goes with them, under the session's board name, so
// the board can show a context bar for each Claude Code session.
async function saveLimits($: EngineInterface, limits: { kind: string; percentUsed: number; resetsAt?: string }[], context?: number) {
  if (!limits.length && context === undefined) return
  const key = JSON.stringify([limits.map(l => [l.kind, Math.round(l.percentUsed), l.resetsAt ?? null]), context === undefined ? null : Math.round(context)])
  const now = Date.now()
  if (key === limitsSaved.key && now - limitsSaved.at < 10 * 60_000) return
  limitsSaved = { key, at: now }
  const who = await read($, me)
  await cli($, ['limits', '--', JSON.stringify({ limits, ...(context !== undefined ? { context: { session: who, percent: context } } : {}) })])
}

// Tool calls under way in this session, and a heartbeat for its claims.
let toolsRunning = 0
async function beat($: EngineInterface) {
  const who = await read($, me)
  // A failed heartbeat must never fail the tool call it rode in on.
  if ((await read($, tasks)).some(t => t.claim?.owner === who)) await board($, ['heartbeat']).catch(() => {})
}

// The board names the session by what it runs and when it joined ("claude 1",
// "claude 2"), unless BOARD_AGENT asks for a name: then that one, or the next
// free one after it.
async function joined($: EngineInterface) {
  const out = await cli($, ['join', 'claude', '--session', session, '--json'])
  try {
    if (out.ok) return (JSON.parse(out.text) as { name: string }).name
  } catch {}
  // A storage block the project names that isn't installed: say so once, at start.
  if (out.code === 12) $.ui.toast(`board: ${reason(out.text)}`)
  return `claude:${session.slice(0, 8)}`
}

async function takeName($: EngineInterface, wanted: string | undefined) {
  if (!wanted) return joined($)
  for (let i = 1; i <= NAME_TRIES; i++) {
    const name = i === 1 ? wanted : `${wanted}-${i}`
    const taken = await cli($, ['register', name, '--session', session])
    if (taken.ok) {
      if (i > 1) $.ui.toast(`board: "${wanted}" is in use by another live session, so this one is "${name}"`)
      return name
    }
    if (taken.code !== 7) break
  }
  const name = await joined($)
  $.ui.toast(`board: could not take the name "${wanted}", so this session is "${name}"`)
  return name
}

// The context window's fill before the session's first reply, when Claude Code
// has not measured it yet: its own local estimate, as /context makes, with no
// API call. Each reply's measurement (session.measure) replaces it.
async function estimateContext($: EngineInterface) {
  if ((await read($, usage)).context !== undefined) return
  try {
    const now = await $.session.usage({ breakdown: 'summary' })
    const percent = now.context.percent ?? now.context.breakdown?.percentage
    if (percent !== undefined) await update($, usage, u => ({ ...u, context: percent }))
  } catch {}
}

// Whether any shown block reads task.md; when none does, it is never read.
let readsTaskfile = false
let bandReadsTodo = false
// The `pane` setting as written, the blocks the pane can show, and the
// setting's own choice of them (see register).
let paneSetting = ''
let paneChoosable: string[] = []
let paneFromSetting: string[] = []

function reads(names: string[]) {
  readsTaskfile = bandReadsTodo || names.includes('todo')
}

// What the pane shows until you choose, in the order people ask: who's doing
// what, is the code OK, what's next, can I keep going. A list ticked while the
// default was the older one is still that person's list.
const PANE_DEFAULT = 'work,project,todo,compact,usage'
const PANE_WAS = 'work,todo,compact,usage'

// The list kept in the store, while the setting is the one it was ticked
// from: a `pane` changed in /config since wins over it.
async function loadPane($: EngineInterface) {
  const had: any = await $.store.get('pageBlocks').catch(() => undefined)
  pageHad = had && typeof had === 'object' ? Object.fromEntries(Object.entries(had).filter((x): x is [string, boolean] => typeof x[1] === 'boolean')) : {}
  const kept: any = await $.store.get('paneBlocks').catch(() => undefined)
  const names =
    kept && (kept.from === paneSetting || (paneSetting === PANE_DEFAULT && kept.from === PANE_WAS)) && Array.isArray(kept.blocks)
      ? [...new Set((kept.blocks as unknown[]).filter((n): n is string => typeof n === 'string').map(n => RENAMED[n] ?? n))].filter(n => paneChoosable.includes(n))
      : paneFromSetting
  // A list still open from before a reload starts afresh, with no old note.
  await update($, paneBlocks, () => names)
  await markStart($)
  reads(names)
}

// ── Ready-made blocks ────────────────────────────────────────────────────────
// The registry and which blocks are on come from the CLI (board blocks), the
// same list every agent reads. Each block that's on runs through the CLI in
// this session's folder, on its own schedule, never twice at once; one that's
// off never runs. A command block of your own with the same name wins, and
// the ready-made one is left out.
const READY_TICK_MS = 5_000
// Access is the one block here that draws what the CLI runs, so it stays in the list.
const OWN = new Set(['limits', ...BLOCKS.map(b => b.name).filter(n => n !== 'access')])
// The block on the pane that shows a ready-made one: its own, or the Project group.
const homeOf = (id: string) => (id === 'access' ? 'access' : 'project')
// The blocks the board page has too, under its own names: on or off in one is
// on or off in all, as Access and Project's blocks are. Their order and size
// stay each display's own, and Limits is several blocks here.
const SHARED: Record<string, string> = { agents: 'live', timer: 'timer', 'pixel-clock': 'clock', todo: 'todo' }
// Which were on for the page when this session last looked: only a change is
// followed. Kept, so one made while Claude Code was closed is followed too.
let pageHad: Record<string, boolean> = {}
// Counts the presses here, so a reading that began before one can't undo it.
let shareTurn = 0
let sharing = 0
let shares: Promise<unknown> = Promise.resolve()

// What the page has on now, brought to the panel. The first time, it only adds:
// one ticked here and off there stays until you change it, and one the page has
// only by default (quiet) isn't added to a panel you arranged.
async function followPage($: EngineInterface, all: ReadyBlock[], turn: number) {
  if (sharing || turn !== shareTurn) return
  const flips: string[] = []
  let learned = false
  const shown = await read($, paneBlocks)
  if (sharing || turn !== shareTurn) return
  for (const [name, id] of Object.entries(SHARED)) {
    const b = all.find(x => x.id === id)
    if (!b || !paneChoosable.includes(name) || commandNames.includes(name)) continue
    const had = pageHad[id]
    if (had === b.enabled) continue
    pageHad[id] = b.enabled
    learned = true
    const follow = had !== undefined || (b.enabled && !b.quiet)
    if (follow && shown.includes(name) !== b.enabled) flips.push(name)
  }
  for (const name of flips) await toggleBlock($, name, false)
  if (learned) await $.store.set('pageBlocks', pageHad).catch(() => {})
}

// One of them ticked or unticked here: the tick changes at once, and the
// page's follows, one at a time. If that can't be saved, the tick goes back.
async function toggleShared($: EngineInterface, name: string) {
  const id = SHARED[name]
  if (!id || pageHad[id] === undefined || commandNames.includes(name)) return toggleBlock($, name)
  const turnOn = !(await read($, paneBlocks)).includes(name)
  const turn = ++shareTurn
  sharing++
  await toggleBlock($, name)
  shares = shares
    .then(async () => {
      const out = await cli($, ['blocks', turnOn ? 'on' : 'off', id]).catch(() => ({ ok: false, text: '' }))
      if (out.ok) {
        pageHad[id] = turnOn
        await $.store.set('pageBlocks', pageHad).catch(() => {})
        return
      }
      $.ui.toast(`board: ${reason(out.text) || `could not turn ${blockLabel(name)} ${turnOn ? 'on' : 'off'}`}`)
      if (turn === shareTurn && (await read($, paneBlocks)).includes(name) === turnOn) await toggleBlock($, name, false)
    })
    .catch(() => {})
    .finally(() => sharing--)
}

const readyRunning = new Set<string>()
const readyLastRun = new Map<string, number>()

async function loadReady($: EngineInterface) {
  const turn = shareTurn
  const out = await cli($, ['blocks', '--all', '--json']).catch(() => undefined)
  let list: ReadyBlock[] = []
  try {
    // Only blocks that are a line of text: a clock or a timer is drawn by the
    // board page (board serve, the apps), and Claude Code has its own clock.
    // Limits is the mod's own reading, saved for the board: the pane shows it
    // already, under Limits. And a ready-made block the pane has a block of
    // its own for (To do, Weather, Context) stays with that block, never a
    // second line under Project.
    const all = out?.ok ? ((JSON.parse(out.text) as { all: ReadyBlock[] }).all ?? []) : []
    void followPage($, all, turn).catch(() => {})
    list = all.filter(b => !commandNames.includes(b.id) && !OWN.has(b.id) && (b.view ?? 'line') === 'line')
  } catch {}
  if (!same(await read($, readyList), list)) await update($, readyList, () => list)
  // A block turned off drops its line.
  const on = new Set(list.filter(b => b.enabled || b.watched).map(b => b.id))
  const values = await read($, readyValues)
  if (Object.keys(values).some(id => !on.has(id))) await update($, readyValues, all => Object.fromEntries(Object.entries(all).filter(([id]) => on.has(id))))
}

async function runReady($: EngineInterface, force = false) {
  // Hidden means no work: with the Project group off the pane, nothing runs.
  // The blocks stay on in your settings, for board blocks and other agents.
  // Access is read for Needs you even with its card off (accessWatched).
  const shown = await read($, paneBlocks)
  const now = await $.clock.now()
  const due = (await read($, readyList)).filter(
    b => ((b.enabled && shown.includes(homeOf(b.id))) || b.watched) && !readyRunning.has(b.id) && (force || now - (readyLastRun.get(b.id) ?? 0) >= b.every),
  )
  await Promise.all(
    due.map(async b => {
      readyRunning.add(b.id)
      readyLastRun.set(b.id, now)
      try {
        const out = await cli($, ['blocks', 'run', b.id, '--json'])
        let value: ReadyValue = { state: 'error', text: reason(out.text) || 'the block failed', at: await $.clock.now() }
        try {
          if (out.ok) value = { ...(JSON.parse(out.text) as Omit<ReadyValue, 'at'>), at: await $.clock.now() }
        } catch {}
        const before = (await read($, readyValues))[b.id]
        if (!before || before.state !== value.state || before.text !== value.text || !same(before.access, value.access)) await update($, readyValues, all => ({ ...all, [b.id]: value }))
      } finally {
        readyRunning.delete(b.id)
      }
    }),
  )
}

// Access's `Ask me first`: allowctl takes away the very rules its card named,
// so the agent asks again. The command is fixed here; only the rules' ids come
// from the card, and it changes nothing if one of them has gone. One at a
// time: a second press waits for nothing and does nothing.
let asking = false
async function allowctl($: EngineInterface, args: string[], failed: string) {
  if (asking) return null
  asking = true
  try {
    const run = await $.process.run(['allowctl', ...args]).catch(() => undefined)
    if (run?.exitCode === 0) return run.stdout
    $.ui.toast(`board: ${reason(run?.stderr || run?.stdout || '').replace(/^error:\s*/, '') || failed}`)
    return null
  } finally {
    asking = false
  }
}

// Which commands to ask about: a box in the chat to tick them in, or, with one
// command, no box: there is nothing to choose. It holds four choices, so past
// that the riskiest three (allowctl's order) and all of them. Esc, nothing
// ticked, or anything typed changes nothing.
const ALL_OF_THEM = 'All of them'
let choosing = false
async function chooseCommands($: EngineInterface, agent: string, commands: AskAbout[]) {
  if (commands.length === 1) return commands
  if (choosing) return []
  choosing = true
  try {
    // The answer comes back joined by commas, so a label has none.
    const label = (a: AskAbout) => `${a.name}${a.why ? `: ${a.why}` : ''}`.replace(/,/g, '')
    const offered = commands.length > 4 ? commands.slice(0, 3) : commands
    const options = [...offered.map(label), ...(commands.length > 4 ? [ALL_OF_THEM] : [])]
    let answer = ''
    try {
      answer = await $.ui.ask(`Which commands should ${agent} ask you about first?`, { header: 'Access', options, multiSelect: true })
    } catch {}
    const ticked = answer.split(',').map(a => a.trim()).filter(Boolean)
    if (ticked.some(a => !options.includes(a))) {
      $.ui.toast('board: nothing was changed; tick the commands in the list')
      return []
    }
    return ticked.includes(ALL_OF_THEM) ? commands : offered.filter(a => ticked.includes(label(a)))
  } finally {
    choosing = false
  }
}

// What allowctl --json says it did.
function applied(out: string) {
  try {
    const said = JSON.parse(out)
    return { snapshot: String(said.snapshot_id ?? ''), count: Array.isArray(said.grant_ids) ? said.grant_ids.length : 0 }
  } catch {
    return { snapshot: '', count: 0 }
  }
}

// A fixed problem is gone from the panel at once. The check that follows has
// the last word.
async function dropProblem($: EngineInterface, agent: string, id: string) {
  await update($, readyValues, values => {
    const value = values.access
    if (!value?.access) return values
    return { ...values, access: { ...value, access: { ...value.access, problems: value.access.problems.filter(p => p.agent !== agent || p.id !== id) } } }
  })
}

// Access's `Clean up`: Codex stops trusting folders that are gone.
async function tidy($: EngineInterface, agent: string, id: string) {
  const out = await allowctl($, ['tidy', '--yes', '--json'], 'could not clean up; run allowctl tidy in a terminal')
  if (out === null) return
  const { snapshot, count } = applied(out)
  const at = await $.clock.now()
  await dropProblem($, agent, id)
  if (snapshot && count) await update($, tidied, () => ({ count, snapshot, at }))
  void checkAccess($)
}

// The board's page, in the browser (board open): found running, or
// started. A second press while one is on its way opens no second tab.
let opening = false
async function openPage($: EngineInterface, surface = '') {
  if (opening) return ''
  opening = true
  try {
    // The tab coming forward says it: a notice would land under the pointer that
    // pressed, and the app keeps a notice for as long as the pointer is on it.
    const inApp = surface === 'desktop' ? await openInApp($).catch(() => '') : ''
    if (inApp) return inApp === 'in front' ? '' : 'board: opened; it is in the modBOARD tab beside this one'
    return `board: ${(await cli($, ['open'])).text.replace(/^board: /, '')}`
  } finally {
    opening = false
  }
}

// The desktop app has a browser of its own, beside the chat, so nobody is sent
// to another app. These are the app's tools: where one is missing, refuses or
// never answers, openPage opens the person's own browser instead. Only this
// project's page, on this machine, is ever opened with them.
const PAGE = /^http:\/\/127\.0\.0\.1:\d+\/$/
const APP_MS = 15_000
async function openInApp($: EngineInterface) {
  const ask = async (tool: string, input: Record<string, unknown> = {}) => {
    const out = await Promise.race([$.tool.call({ tool, ...input } as any), $.clock.sleep(APP_MS).then(() => null)])
    if (!out || out.deny !== undefined || out.isError) throw new Error(`${tool} did not answer`)
    return out.text ?? ''
  }
  const url = (await cli($, ['open', '--print'])).text.trim()
  if (!PAGE.test(url)) return ''
  // A tab that has it already comes forward; opening it again would add one.
  const tabs = await ask('mcp__Claude_Browser__tabs_context').catch(() => '')
  const there = [...tabs.matchAll(/"tabId":\s*"([^"]+)",\s*"origin":\s*"([^"]+)"/g)].find(m => m[2] === url.slice(0, -1))?.[1]
  const shown = there ? await ask('mcp__Claude_Browser__tabs_select', { tabId: there }).then(() => true, () => false) : false
  if (!shown) await ask('mcp__Claude_Browser__preview_start', { url })
  // The page is open by now, so this only brings its tab to the front. The app
  // may leave it behind the tab in use, this panel, and still call that shown:
  // what is in front is asked, or a press would seem to do nothing.
  const said = await ask('mcp__ccd_view__show_pane', { pane: 'preview' }).catch(() => null)
  if (said === null || /\bbehind\b/i.test(said)) return 'behind'
  const layout = await ask('mcp__ccd_view__get_layout').catch(() => '')
  const pages = [...layout.matchAll(/\{[^{}]*"pane":\s*"preview"[^{}]*\}/g)].map(m => m[0])
  return pages.length && !pages.some(p => /"shown":\s*true/.test(p)) ? 'behind' : 'in front'
}

async function undoTidy($: EngineInterface) {
  const was = await read($, tidied)
  if (!was) return
  const out = await allowctl($, ['undo', '--snapshot', was.snapshot, '--yes'], 'could not undo it; run allowctl undo in a terminal')
  if (out === null) return
  await update($, tidied, () => null)
  void checkAccess($)
}

async function askFirst($: EngineInterface, agent: string, id: string, commands: AskAbout[]) {
  const chosen = await chooseCommands($, agent, commands)
  if (!chosen.length) return
  const all = chosen.length === commands.length
  const names = chosen.map(a => a.name)
  const about = all ? '' : names.length > 1 ? `${names.slice(0, -1).join(', ')} and ${names.at(-1)}` : names[0]!
  const rules = chosen.flatMap(a => a.ids)
  const out = await allowctl($, ['revoke', '--ask', ...rules.flatMap(rule => ['--grant', rule]), '--yes', '--json'], 'could not set it; type /permissions instead')
  if (out === null) return
  const { snapshot } = applied(out)
  const at = await $.clock.now()
  if (all) await dropProblem($, agent, id)
  if (snapshot) await update($, asked, () => ({ agent, about, snapshot, at }))
  void checkAccess($)
}

async function undoAskFirst($: EngineInterface) {
  const was = await read($, asked)
  if (!was) return
  const out = await allowctl($, ['undo', '--snapshot', was.snapshot, '--yes'], 'could not undo it; run allowctl undo in a terminal')
  if (out === null) return
  await update($, asked, () => null)
  void checkAccess($)
}

// Access read again now, not on its next turn.
async function checkAccess($: EngineInterface) {
  readyLastRun.delete('access')
  await runReady($).catch(() => {})
}

// A ready-made block's row on the Blocks tab, pressed: on or off, for every
// agent (your own settings). Turned on, it shows under Checks, which the pane
// gains if it hadn't it, and it runs at once.
async function toggleReady($: EngineInterface, id: string) {
  const turnOn = !(await read($, readyList)).find(b => b.id === id)?.enabled
  const out = await cli($, ['blocks', turnOn ? 'on' : 'off', id])
  if (!out.ok) return void $.ui.toast(`board: ${reason(out.text) || `could not turn ${id} ${turnOn ? 'on' : 'off'}`}`)
  await loadReady($)
  void fadeNote($).catch(() => {})
  await syncProject($)
  if (turnOn) await runReady($, true)
}

// The Project group is on the pane while any block in it is on. It has no tick of its own, so
// the list can't say a group is off while its rows say on. At session start
// it only adds the group: a list that failed to load must not take it away.
async function syncProject($: EngineInterface, addOnly = false) {
  const now = await read($, paneBlocks)
  const shown = now.includes('project')
  // Your own blocks count, unless the pane already shows them by name (a
  // pane set before the Project group).
  const mine = commandNames.length > 0 && !commandNames.some(n => now.includes(n))
  const list = (await read($, readyList)).filter(b => b.enabled)
  const on = list.map(b => homeOf(b.id))
  const ready = on.includes('project')
  // Blocks on only by default don't add the group to a pane you arranged.
  const chosen = list.some(b => !b.quiet && homeOf(b.id) === 'project')
  // A block on adds the group; it goes only when nothing is left in it.
  if ((chosen || mine) && !shown) await toggleBlock($, 'project')
  else if (!ready && shown && !addOnly && commandNames.length === 0) await toggleBlock($, 'project')
  // Access is on the pane while it is on in your settings, the same way.
  const access = now.includes('access')
  if (on.includes('access') ? !access : access && !addOnly && paneChoosable.includes('access') && !commandNames.includes('access')) await toggleBlock($, 'access')
}

// The note beside the tabs leaves by itself, a moment after the last change:
// what changed so far is where the next note starts from.
let noteTurn = 0
async function fadeNote($: EngineInterface) {
  const turn = ++noteTurn
  await $.clock.sleep(NOTE_MS)
  if (turn !== noteTurn) return
  await markStart($)
}

// What is on now is what the next note counts from.
const readyTicks = (list: ReadyBlock[]) => Object.fromEntries(list.filter(b => homeOf(b.id) === 'project').map(b => [b.id, b.enabled]))
async function markStart($: EngineInterface) {
  const [shown, list] = await Promise.all([read($, paneBlocks), read($, readyList)])
  await Promise.all([update($, listStart, () => shown), update($, readyStart, () => readyTicks(list))])
}

// Where a block goes when it is ticked: a usual one in the order a new user
// gets, right after the nearest usual one above it, else on top; any other
// last. The bars draw as one section, so a bar goes beside the bars there are,
// and the section stays put. The others keep their order.
const USUAL = PANE_DEFAULT.split(',')
function addBlock(names: string[], name: string) {
  const at = USUAL.indexOf(name)
  if (at < 0) return [...names, name]
  const bars = BARS.has(name) ? names.filter(n => BARS.has(n)) : []
  const above = USUAL.slice(0, at).reverse().find(n => (bars.length ? bars : names).includes(n))
  const to = above ? names.indexOf(above) + 1 : bars.length ? names.indexOf(bars[0]!) : 0
  return [...names.slice(0, to), name, ...names.slice(to)]
}

// A row on the list of blocks pressed: ticked, the block goes to its place;
// unticked, it leaves the pane. Kept between sessions.
async function toggleBlock($: EngineInterface, name: string, pressed = true) {
  const now = await read($, paneBlocks)
  const names = now.includes(name) ? now.filter(n => n !== name) : addBlock(now, name)
  // The tick changes first; saving follows.
  await update($, paneBlocks, () => names)
  void fadeNote($).catch(() => {})
  reads(names)
  await $.store.set('paneBlocks', { from: paneSetting, blocks: names }).catch(() => $.ui.toast('board: could not save the list of blocks'))
  if (name === 'todo' && names.includes('todo')) await refresh($)
  if ((name === 'project' || name === 'access') && names.includes(name)) void runReady($, true).catch(() => {})
  // Only a press asks where you are, not a clock turned on somewhere else.
  if (pressed && name === 'pixel-clock' && names.includes('pixel-clock')) void askOnTick($)
}

// On the Order screen (▲ ▼): a ticked block moves to place `to` among the ticked
// blocks the list shows (0 is the top), and the board follows that order. The
// row lights up for a moment, so you can see where it landed. Kept between
// sessions, as the ticks are.
// The rows of the Order screen: one per block, except that the bars (two or
// more ticked) are one `limits` row where the first of them sits, as the pane
// draws them under one Limits heading.
// A block's name on the Blocks and Order tabs: its own label (work shows as
// Tasks), else its name capitalised, as the board's headings are. The
// ready-made blocks whose name is not a word are spelled out.
const SPELLED: Record<string, string> = { ci: 'CI', prs: 'Pull Requests', changes: 'Git Changes' }
function blockLabel(name: string) {
  return SPELLED[name] ?? BLOCKS.find(b => b.name === name)?.label ?? `${name[0]!.toUpperCase()}${name.slice(1)}`
}

// The clock and the timer are one `clock` row the same way.
function orderRows(names: string[]) {
  const together = [
    { key: 'limits', names: names.filter(n => BARS.has(n)) },
    { key: 'clock', names: names.filter(n => CLOCK.has(n)) },
  ].filter(g => g.names.length > 1)
  const rows: { key: string; names: string[] }[] = []
  for (const n of names) {
    const group = together.find(g => g.names.includes(n))
    if (!group) rows.push({ key: n, names: [n] })
    else if (n === group.names[0]) rows.push(group)
  }
  return rows
}

async function moveBlock($: EngineInterface, key: string, to: number, shown: string[]) {
  const now = await read($, paneBlocks)
  const rows = orderRows(now.filter(n => shown.includes(n)))
  const from = rows.findIndex(row => row.key === key)
  if (from < 0) return
  const [row] = rows.splice(from, 1)
  rows.splice(Math.max(0, Math.min(to, rows.length)), 0, row!)
  // The bars land side by side, so the saved order reads as the pane draws.
  const order = rows.flatMap(row => row.names)
  // Hidden blocks (named in `pane`, off the list) keep their places.
  let k = 0
  const names = now.map(n => (shown.includes(n) ? order[k++]! : n))
  // The move and the light show at once; saving and the light's fading go on
  // after the press returns, so the next press never waits for them.
  await update($, paneBlocks, () => names)
  await update($, moved, () => key)
  void fadeNote($).catch(() => {})
  void $.store.set('paneBlocks', { from: paneSetting, blocks: names }).catch(() => $.ui.toast('board: could not save the list of blocks'))
  void (async () => {
    await $.clock.sleep(MOVED_MS)
    await update($, moved, now => (now === key ? '' : now))
  })().catch(() => {})
}

// What went wrong, in one line: the board's own message, or the error line of
// a crash ("EACCES: permission denied, open '…/board.json'"), not its stack.
function reason(text: string) {
  // A command run with --json answers an error as JSON: {"error": "...", "code": 12}.
  try {
    const parsed = JSON.parse(text)
    if (parsed && typeof parsed.error === 'string') return parsed.error
  } catch {}
  const lines = text.split('\n').map(l => l.trim())
  const line = lines.find(l => /^board:/.test(l)) ?? lines.find(l => /^\w*Error\b/.test(l)) ?? lines.find(Boolean) ?? ''
  return line.replace(/^board:\s*/, '').replace(/^\w*Error:\s*/, '')
}


// One read of the board at a time: a poll that comes round while the last
// is still running (a slow disk, a big board) waits for the next one.
let refreshing: Promise<void> | null = null

// The folder this session runs in (session.start), so a board that can't run
// at all can say why when the cause is that the folder was deleted.
let sessionDir = ''
async function cannotRun($: EngineInterface) {
  if (sessionDir && !(await $.fs.stat(sessionDir).catch(() => null))) return `this session's folder no longer exists (${sessionDir}); start Claude Code in a folder that does`
  return 'the board CLI could not run (is node on PATH?)'
}

// Put a look on, for every display (board colours <look>).
// It shows at once and is saved behind it, one save at a time, so the last
// press is the last one saved. One that can't be saved goes back to the look
// the board has, and says why. `picks` counts the changes, so a read of the
// board that began before one can't put the old look back.
let picking = ''
let picks = 0
async function pickLook($: EngineInterface, name: string) {
  const was = await read($, looks)
  const picked = was.looks.find(l => l.name === name)
  if (!picked) return
  const saving = picking !== ''
  picking = name
  picks++
  await update($, looks, () => ({ ...was, colours: picked.colours, look: name }))
  if (saving) return
  let kept = was
  for (;;) {
    const sending = picking
    const out = await cli($, ['colours', sending, '--json']).catch(() => ({ ok: false, text: 'the board CLI could not run' }))
    if (out.ok) kept = JSON.parse(out.text) as Looks
    // Another was pressed meanwhile: save that one.
    if (picking !== sending) continue
    picking = ''
    picks++
    await update($, looks, () => kept)
    if (!out.ok) $.ui.toast(`board: ${reason(out.text)}`)
    return
  }
}

function refresh($: EngineInterface) {
  if (!refreshing) refreshing = readBoard($).finally(() => (refreshing = null))
  return refreshing
}

async function readBoard($: EngineInterface) {
  let problem = ''
  const before = picks
  try {
    const out = await cli($, ['view', '--json'])
    if (out.ok) {
      const view = JSON.parse(out.text) as { dir?: string; tasks: Task[]; agents: Agent[]; look?: Looks }
      // An older board CLI doesn't say which board; this session's folder stands in.
      await ringFinished($, view.tasks, view.dir ?? sessionDir)
      if (!same(await read($, tasks), view.tasks)) await update($, tasks, () => view.tasks)
      if (!same(await read($, agents), view.agents)) await update($, agents, () => view.agents)
      if (view.look && !picking && picks === before && !same(await read($, looks), view.look)) await update($, looks, () => view.look!)
    } else problem = reason(out.text) || `the board CLI exited with ${out.code}`
  } catch {
    problem = await cannotRun($)
  }
  if ((await read($, boardError)) !== problem) await update($, boardError, () => problem)
  if (readsTaskfile) {
    const file = await cli($, ['taskfile', '--json'])
    let parsed: TaskFile | undefined
    try {
      parsed = file.ok ? (JSON.parse(file.text) as TaskFile) : undefined
    } catch {}
    if (parsed && !same(await read($, taskfile), parsed)) await update($, taskfile, () => parsed!)
  }
}

const TOOLS = [
  {
    name: 'board_list',
    description:
      'List open tasks on the shared board several agents work from at once (○ todo, ◐ claimed, with owner). ' +
      'Protocol: claim a task before working on it, note progress, release with a handoff if you stop, never touch a task another agent holds.',
    args: () => ['list'],
  },
  {
    name: 'board_show',
    description:
      'Show one task with its acceptance criteria, notes and handoffs. Read this before resuming a task someone else released: ' +
      'the handoff says which worktree, branch and commit the work is in, and the last check that passed.',
    schema: { id: { type: 'string' } },
    required: ['id'],
    args: (i: any) => ['show', i.id],
  },
  {
    name: 'board_add',
    description:
      'Add a task to the shared board, with a title, or with todo to add an item of the project\'s task.md. Give it acceptance criteria: how to tell it is done.',
    schema: {
      title: { type: 'string' },
      todo: { type: 'string', description: 'Instead of title: words from one open item in task.md (`board taskfile` lists them and which are on the board). Its title, priority and kind come along, and one already on the board is not added twice. Only when the person asks you to work from task.md.' },
      description: { type: 'string' },
      accept: { type: 'string' },
      ring: { type: 'boolean', description: 'Ring the person\'s alarm when this task is done, whoever finishes it. Only for what they asked to hear about, or a milestone worth interrupting them for.' },
      after: { type: 'array', items: { type: 'string' }, description: 'Task ids this one waits on: nobody can claim it until they are done. For work that needs another task finished first.' },
      labels: { type: 'array', items: { type: 'string' }, description: 'Labels to sort work by, as key=value ("kind=bug", "area=api") or a plain word.' },
    },
    required: [],
    args: (i: any) => [
      'add',
      // Text goes as --flag=value, or after --, so text that starts with dashes stays text.
      ...(i.description ? [`--desc=${i.description}`] : []),
      ...(i.accept ? [`--accept=${i.accept}`] : []),
      ...(i.ring ? ['--ring'] : []),
      ...(i.after?.length ? ['--after', i.after.join(',')] : []),
      ...(i.labels?.length ? ['--label', i.labels.join(',')] : []),
      ...(i.todo ? [`--todo=${i.todo}`] : []),
      ...(i.title || !i.todo ? ['--', i.title ?? ''] : []),
    ],
  },
  {
    name: 'board_remove',
    description: 'Take back a task you added by mistake. Only one nobody has started: never claimed, no notes, nothing waiting on it.',
    schema: { id: { type: 'string' } },
    required: ['id'],
    args: (i: any) => ['remove', i.id],
  },
  {
    name: 'board_claim',
    description:
      'Claim a task before working on it. Fails if another agent holds it, or if it waits on a task not yet done: then pick another. ' +
      'Leave out id to take the next ready task instead (with labels, one carrying them): picked and claimed in one step, so agents never pick the same one. ' +
      'Your lease renews automatically while you work.',
    schema: {
      id: { type: 'string' },
      labels: { type: 'array', items: { type: 'string' }, description: 'With no id: only a task carrying every one of these labels.' },
    },
    required: [],
    args: (i: any) => (i.id ? ['claim', i.id] : ['claim', '--next', ...(i.labels?.length ? ['--label', i.labels.join(',')] : [])]),
  },
  {
    name: 'board_note',
    description: 'Record progress on a task you hold (what is done, what is next, decisions).',
    schema: { id: { type: 'string' }, text: { type: 'string' } },
    required: ['id', 'text'],
    args: (i: any) => ['note', i.id, '--', i.text],
  },
  {
    name: 'board_release',
    description:
      'Give up a task you hold without finishing it. Always write a handoff: what is done, what is left, where to look, each part separated by a semicolon ("done X; left Y; see Z") — the next agent starts from it. ' +
      'The board records the worktree, branch and commit with it; record your last passing check with board_check first.',
    schema: { id: { type: 'string' }, handoff: { type: 'string' } },
    required: ['id', 'handoff'],
    args: (i: any) => ['release', i.id, `--handoff=${i.handoff ?? ''}`],
  },
  {
    name: 'board_check',
    description:
      'Record a check that just passed on a task you hold: the command you ran (tests, build, lint) and saw succeed. ' +
      'The board adds the worktree, branch and commit, so whoever picks the task up knows what was green and where. ' +
      'Record only checks that passed.',
    schema: { id: { type: 'string' }, command: { type: 'string' } },
    required: ['id', 'command'],
    args: (i: any) => ['check', i.id, '--passed', '--', i.command],
  },
  {
    name: 'board_who',
    description:
      'Which agents changed a file, and on which task: from the files each handoff and check recorded (committed or not, in that agent\'s worktree). ' +
      'The latest first. Use it before editing a file another agent may be working on.',
    schema: { file: { type: 'string' } },
    required: ['file'],
    args: (i: any) => ['who', '--', i.file],
  },
  {
    name: 'board_done',
    description:
      'Mark a task you hold as done. Only after you have checked it against its acceptance criteria (board_show lists them). ' +
      'The note says how you verified it: what you ran or checked and what you saw. ' +
      'review: true also adds a task to review it, which another agent or a person picks up; never you.',
    schema: { id: { type: 'string' }, note: { type: 'string' }, review: { type: 'boolean' } },
    required: ['id', 'note'],
    args: (i: any) => ['done', i.id, `--note=${i.note ?? ''}`, ...(i.review ? ['--review'] : [])],
  },
]

const AGENT_ALARM =
  "Ring the person's alarm: a toast, a notification and a chime, with your note. Now (leave out at and inMinutes), or once at a time. " +
  'Use it sparingly: when they asked to be told, or something important finished or needs them (a release shipped, a long run done, a blocker). ' +
  'Never for routine progress. To ring when a board task is done, whoever finishes it, add it with board_add ring: true instead.'

const SYMBOL = { todo: '○', claimed: '◐', done: '●' } as const

// Names blocks had before they were renamed, so a setting written then still
// shows them. They stay taken: a command block can't use them either.
const RENAMED: Record<string, string> = { tasks: 'work', taskfile: 'todo', checks: 'project' }

const pick = (all: Block[], setting: unknown, fallback: string) =>
  String(setting ?? fallback)
    .split(',')
    .map(name => name.trim())
    .map(name => all.find(b => b.name === (RENAMED[name] ?? name)))
    .filter(b => b !== undefined)

// Each command block's first line of output. A failing command keeps its last
// good line, and the time it last succeeded and since when it has failed are
// kept beside it, so the block can say how old its result is.
// Command blocks still running from an earlier round. One that hangs (a
// network call with no answer) is left to finish and not started again on
// top of itself every 30 seconds; the others run alongside it, and each
// writes its own result when it ends, so none waits behind a slow one.
const running = new Set<string>()

async function runCommands($: EngineInterface, commands: Record<string, string>) {
  // Names no longer in the setting drop out.
  const names = Object.keys(commands)
  const keep = <T,>(all: Record<string, T>) => Object.fromEntries(Object.entries(all).filter(([n]) => names.includes(n)))
  const [before, was] = await Promise.all([read($, custom), read($, commandState)])
  if (!same(before, keep(before))) await update($, custom, all => keep(all))
  if (!same(was, keep(was))) await update($, commandState, all => keep(all))
  await Promise.all(
    Object.entries(commands)
      .filter(([name]) => !running.has(name))
      .map(async ([name, command]) => {
        running.add(name)
        try {
          const run = await $.process.run(['sh', '-c', command]).catch(() => undefined)
          const now = await $.clock.now()
          const prev = (await read($, commandState))[name]
          let next: CommandState
          if (run && run.exitCode === 0) {
            const line = firstLine(run.stdout)
            if ((await read($, custom))[name] !== line) await update($, custom, all => ({ ...all, [name]: line }))
            // A success keeps its time until it is half way to stale: the age
            // never shows while the command keeps working, and the pane isn't
            // redrawn every 30 seconds for a time nobody sees (a redraw
            // mid-scroll jolts it).
            const fresh = prev && prev.failing === null && prev.ok !== null && now - prev.ok < staleMs / 2
            next = fresh ? prev : { ok: now, failing: null }
          } else {
            // A failure keeps its last good line.
            next = { ok: prev?.ok ?? null, failing: prev?.failing ?? now }
          }
          if (!same(prev, next)) await update($, commandState, all => ({ ...all, [name]: next }))
        } finally {
          running.delete(name)
        }
      }),
  )
}

const GAP = 3
// Claude Code draws its own collapse control ([-]) at the line's right end.
const CONTROL = 4

// The band never wraps. The `band` setting's order is the order of importance,
// so the first block (the board's summary, by default) holds its full form
// longest: first the others narrow, last first; then the others go, last
// first; only then does the first block narrow. The board's own buttons at
// the right end (blocks, modBOARD) are kept out of that until the rest have
// gone: blocks is the only way to the list of blocks, and the model and
// effort are in Claude Code's header too.
function fit(offered: BandForm[][], columns: number): BandForm[] {
  const chosen = offered.map(() => 0)
  const on = offered.map(() => true)
  const width = () => {
    const shown = offered.map((forms, i) => (on[i] ? forms[chosen[i]!]!.width : -1)).filter(w => w >= 0)
    return shown.reduce((sum, w) => sum + w, 0) + GAP * Math.max(0, shown.length - 1)
  }
  const isEnd = (i: number) => offered[i]!.every(f => f.end)
  const narrow = (i: number) => {
    while (on[i] && chosen[i]! < offered[i]!.length - 1 && width() > columns) chosen[i]!++
  }
  const others = offered.map((_, i) => i).filter(i => i >= 1 && !isEnd(i)).reverse()
  const ends = offered.map((_, i) => i).filter(i => i >= 1 && isEnd(i)).reverse()
  for (const i of others) narrow(i)
  for (const i of others) if (width() > columns) on[i] = false
  for (const i of ends) narrow(i)
  for (const i of ends) if (width() > columns) on[i] = false
  if (width() > columns) narrow(0)
  if (width() > columns) on.fill(false)
  return offered.flatMap((forms, i) => (on[i] ? [forms[chosen[i]!]!] : []))
}

const list = (setting: unknown, fallback: string) =>
  String(setting ?? fallback)
    .split(',')
    .map(item => item.trim())
    .filter(Boolean)

// The entry after `current` in `cycle`, wrapping from the last to the first;
// the first when `current` matches none. An exact match wins, so "xhigh" is
// never taken for "high"; otherwise the longest name inside it, so a model
// named in full ("claude-opus-5-5") matches its short name ("opus").
function after(cycle: string[], current: string) {
  const now = current.toLowerCase()
  let at = cycle.findIndex(item => item.toLowerCase() === now)
  if (at < 0) {
    const inside = cycle.filter(item => now.includes(item.toLowerCase())).sort((a, b) => b.length - a.length)[0]
    at = inside === undefined ? -1 : cycle.indexOf(inside)
  }
  return cycle[(at + 1) % cycle.length]!
}

// ── The weather ─────────────────────────────────────────────────────────────
// Open-Meteo needs no key. Nothing is sent until there is a location: the one
// set in /config, else the one the person gave when asked (kept between
// sessions). Only that location is sent, through Claude Code's own fetch, so
// the organization's network policy holds. "Use my location" asks ipapi.co
// for the city of this machine's IP, once, and keeps that city.

type Place = { latitude: number; longitude: number; name: string }
let place: Place | null = null
let configLocation = ''
let fahrenheit = false
const ASK_LOCATION = 'Show the weather beside the clock? Type your city under Other, or:'
const FROM_IP = 'Use my location (from my IP)'
const NOT_NOW = 'Not now'
const LOCATION_TOOL =
  "Ask the person where they are, for the weather beside modboard's pixel clock: a question with their location from their IP, " +
  'or a city they type. Call it when they ask to add, set or change the weather location. It asks them itself; pass nothing.'

// "Bengaluru" is looked up; "12.97,77.59" is used as it is.
async function lookUp($: EngineInterface, text: string): Promise<Place | null> {
  const coords = text.match(/^\s*(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)\s*$/)
  if (coords) return { latitude: Number(coords[1]), longitude: Number(coords[2]), name: text.trim() }
  // "Springfield, Illinois": the city is asked for, the rest picks among them.
  // As the board does (lib/ready-blocks.mjs findPlaces): the likeliest, its
  // region in its name when there is more than one.
  const [city, ...parts] = text.split(',').map(s => s.trim())
  const found = await $.http.fetch(`https://geocoding-api.open-meteo.com/v1/search?count=10&name=${encodeURIComponent(city!)}`)
  if (!found.ok) return null
  const results = (JSON.parse(found.text) as { results?: (Place & { admin1?: string; admin2?: string; country?: string; country_code?: string })[] }).results ?? []
  const flat = (s?: string) => (s ?? '').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()
  const wanted = parts.filter(Boolean)
  const same = results
    .filter(r => flat(r.name) === flat(results[0]!.name))
    .filter(r => wanted.every(p => flat(r.country_code) === flat(p) || [r.admin1, r.admin2, r.country].some(w => flat(w).startsWith(flat(p)))))
  const first = same[0]
  if (!first) return null
  const many = parts.length > 0 || new Set(same.map(r => `${r.admin1}, ${r.country}`)).size > 1
  return { latitude: first.latitude, longitude: first.longitude, name: many ? [first.name, first.admin1 || first.country].filter(Boolean).join(', ') : first.name }
}

async function fromIp($: EngineInterface): Promise<Place | null> {
  const out = await $.http.fetch('https://ipapi.co/json/')
  if (!out.ok) return null
  const at = JSON.parse(out.text) as { city?: string; latitude?: number; longitude?: number }
  return typeof at.latitude === 'number' && typeof at.longitude === 'number' ? { latitude: at.latitude, longitude: at.longitude, name: at.city || 'here' } : null
}

const weatherKey = () => `${place?.latitude},${place?.longitude}|${fahrenheit}`

// One place for the mod and the board (board serve, Codex, Claude Desktop,
// Antigravity): the board's settings hold it. A place set here is saved
// there; one set there (its Clock block's Set place) is read here.
async function boardPlace($: EngineInterface): Promise<Place | null> {
  const out = await cli($, ['weather', '--json'])
  if (!out.ok) return null
  const w = JSON.parse(out.text) as { weather?: string | null; latitude?: number; longitude?: number }
  return w.weather && typeof w.latitude === 'number' && typeof w.longitude === 'number' ? { name: w.weather, latitude: w.latitude, longitude: w.longitude } : null
}
async function sharePlace($: EngineInterface, p: Place) {
  await cli($, ['weather', `${p.latitude},${p.longitude}`, '--name', p.name, ...(fahrenheit ? ['--fahrenheit'] : [])]).catch(() => {})
}
const samePlace = (a: Place | null, b: Place | null) => !!a && !!b && a.latitude === b.latitude && a.longitude === b.longitude && a.name === b.name

// The place to read the weather for: /config's, looked up once a session;
// else the one kept from the question; else none, and nothing is fetched.
async function loadPlace($: EngineInterface) {
  if (configLocation.trim()) {
    // Offline, the place this setting was found at last time.
    const kept: any = await $.store.get('configPlace').catch(() => undefined)
    const looked = await lookUp($, configLocation).catch(() => undefined)
    place = looked ?? (kept && kept.from === configLocation ? (kept.place as Place) : null)
    if (looked) await $.store.set('configPlace', { from: configLocation, place: looked }).catch(() => {})
    if (looked === null) $.ui.toast(`board: no place called "${configLocation.trim()}" for the weather`)
    if (looked && !samePlace(looked, await boardPlace($).catch(() => null))) await sharePlace($, looked)
  } else {
    // The board's place, if it has one; else the one kept here, saved to the
    // board too, so both show the same weather from now on.
    const shared = await boardPlace($).catch(() => null)
    const kept: any = await $.store.get('location').catch(() => undefined)
    place = shared ?? (kept && typeof kept.latitude === 'number' ? (kept as Place) : null)
    if (shared) await $.store.set('location', shared).catch(() => {})
    else if (place) await sharePlace($, place)
  }
  await update($, located, () => !!place)
}

// Your settings changed: a place set on the board shows here at once.
async function followPlace($: EngineInterface) {
  if (configLocation.trim()) return
  const shared = await boardPlace($).catch(() => null)
  if (shared && !samePlace(shared, place)) await fetchWeather($)
}

// A failed fetch keeps the last reading; the block says how old it is. It is
// tried again in a minute, not at its next turn.
let weatherFailed = false
async function fetchWeather($: EngineInterface) {
  // A place set on the board since (its Set place), unless /config names one.
  if (!configLocation.trim()) {
    const shared = await boardPlace($).catch(() => null)
    if (shared && !samePlace(shared, place)) {
      place = shared
      await $.store.set('location', shared).catch(() => {})
      await update($, located, () => true)
    }
  }
  if (!place) return
  try {
    const at = place
    // Another city's reading never stands in for this one's.
    const shown = await read($, weather)
    if (shown && shown.place !== at.name) await update($, weather, () => null)
    const url =
      `https://api.open-meteo.com/v1/forecast?latitude=${at.latitude}&longitude=${at.longitude}` +
      `&current=temperature_2m,weather_code,is_day&daily=temperature_2m_max&forecast_days=1&timezone=auto` +
      (fahrenheit ? '&temperature_unit=fahrenheit' : '')
    weatherFailed = true
    const out = await $.http.fetch(url)
    if (!out.ok) return
    const body = JSON.parse(out.text) as { current: { temperature_2m: number; weather_code: number; is_day?: number }; daily: { temperature_2m_max: number[] } }
    const reading: Weather = {
      temp: body.current.temperature_2m,
      high: body.daily.temperature_2m_max[0] ?? body.current.temperature_2m,
      code: body.current.weather_code,
      day: body.current.is_day !== 0,
      place: at.name,
      at: await $.clock.now(),
    }
    weatherFailed = false
    await update($, weather, () => reading)
    await $.store.set('weather', { from: weatherKey(), reading }).catch(() => {})
  } catch {}
}

// Asks where the person is: their IP's city, a city they type, or not now.
// Esc or Not now: no weather, and Done doesn't ask again; /board location or
// asking Claude does. Returns what to tell them.
async function askLocation($: EngineInterface): Promise<string> {
  if (configLocation.trim()) return `The weather location is set in /config: ${configLocation.trim()}. Change it there.`
  let answer: string
  try {
    answer = await $.ui.ask(ASK_LOCATION, { header: 'Weather', options: [FROM_IP, NOT_NOW] })
  } catch {
    answer = NOT_NOW
  }
  if (answer === NOT_NOW || !answer.trim()) {
    // Asked for another city, and none given: the one it has stays.
    if (place) return `Weather stays at ${place.name}.`
    await $.store.set('locationAsked', true).catch(() => {})
    return 'No weather for now. Type /board location, or ask Claude to add a location for the weather, when you want it.'
  }
  const found = await (answer === FROM_IP ? fromIp($) : lookUp($, answer)).catch(() => null)
  if (!found) return answer === FROM_IP ? "board: couldn't tell your location from your IP; try /board location and type your city" : `board: no place called "${answer.trim()}"; try /board location again`
  place = found
  await $.store.set('location', found).catch(() => {})
  await sharePlace($, found)
  await $.store.set('locationAsked', true).catch(() => {})
  await update($, located, () => true)
  await fetchWeather($)
  return `Weather for ${found.name}. Change it with /board location.`
}

// Asks when to ring: a length from now, or a time typed the way /board alarm
// takes it. Esc sets nothing.
const ALARM_IN: Record<string, number> = { 'In 30 minutes': 30, 'In 1 hour': 60 }
async function askAlarm($: EngineInterface) {
  let answer = ''
  try {
    answer = (await $.ui.ask('When should the alarm ring? Pick one, or type a time under Other: 7:30, 6:45pm, or 7:30 daily to repeat.', { header: 'Alarm', options: Object.keys(ALARM_IN) })).trim()
  } catch {}
  if (!answer) return
  const min = ALARM_IN[answer]
  const at = min ? hhmm((await $.clock.now()) + min * 60_000) : answer
  $.ui.toast(await alarmCommand($, at))
}

async function pressTimer($: EngineInterface, min: number) {
  await stopAlarm($)
  const failed = await startTimer($, min)
  if (failed) $.ui.toast(`board: ${failed}`)
}

// `other` on the Timer: any length. Esc starts none, and neither does an
// answer that comes when a timer has been started meanwhile.
async function askTimer($: EngineInterface) {
  let answer = ''
  try {
    answer = (await $.ui.ask('How many minutes? Pick one, or type a number under Other, 1 to 600.', { header: 'Timer', options: LONGER.map(m => `${m} min`) })).trim()
  } catch {}
  if (!answer) return
  const min = minutesOf(answer)
  if (!min) return void $.ui.toast(`board: "${answer}" is not a number of minutes, 1 to 600`)
  if ((await alarmState($)).timer) return void $.ui.toast('A timer was started meanwhile, so this one was not.')
  await pressTimer($, min)
}

// Done on the list of blocks with the pixel clock ticked asks once, while no
// location is set and the person hasn't answered before.
// What changed since this tab was opened, in one line beside the tabs, each
// tab its own part: "Agents off, here and on the page" on Blocks (only "Tasks
// off" for one the page doesn't follow), "order changed" on Order, or '' for
// nothing. A Project block counts only where both readings have it: a list
// that failed to load turned nothing off.
const onPageToo = (name: string) => !commandNames.includes(name) && (name === 'access' || (!!SHARED[name] && pageHad[SHARED[name]!] !== undefined))
function changes(view: 'blocks' | 'order', before: string[], after: string[], readyBefore: Record<string, boolean>, readyAfter: Record<string, boolean>) {
  const kept = (list: string[]) => list.filter(n => before.includes(n) && after.includes(n))
  // The rows as drawn, not the saved list: a move puts the bars side by side
  // there, which moves no row.
  const rows = (list: string[]) => orderRows(kept(list)).map(row => row.key)
  if (view === 'order') return same(rows(before), rows(after)) ? '' : 'order changed'
  // Project itself has no tick: it comes and goes with its blocks.
  const flips = [
    ...after.filter(n => !before.includes(n)).map(name => ({ name, on: true, page: onPageToo(name) })),
    ...before.filter(n => !after.includes(n)).map(name => ({ name, on: false, page: onPageToo(name) })),
  ].filter(f => f.name !== 'project')
  for (const [name, on] of Object.entries(readyAfter)) if (name in readyBefore && readyBefore[name] !== on) flips.push({ name, on, page: true })
  const say = (page: boolean) =>
    [true, false]
      .map(on => ({ on, names: flips.filter(f => f.page === page && f.on === on).map(f => blockLabel(f.name)) }))
      .filter(x => x.names.length)
      .map(x => `${x.names.join(', ')} ${x.on ? 'on' : 'off'}`)
      .join(', ')
  const both = say(true)
  return [both && `${both}, here and on the page`, say(false)].filter(Boolean).join(' · ')
}

// A tab pressed: its note starts afresh, so what was changed on the last visit
// is said once and not again.
async function openTab($: EngineInterface, to: 'blocks' | 'order' | 'look') {
  await Promise.all([markStart($), update($, paneView, () => to)])
}

// Leaving the list (modBOARD on the band, the logo): the board shows,
// in its new order. Every tick and move was saved as it was made.
async function leaveList($: EngineInterface) {
  await update($, paneView, () => 'board')
}

// Ticking the pixel clock asks once where you are, while no location is set
// and you haven't answered before.
async function askOnTick($: EngineInterface) {
  if (place || configLocation.trim() || !(await read($, paneBlocks)).includes('pixel-clock')) return
  if (await $.store.get('locationAsked').catch(() => false)) return
  $.ui.toast(await askLocation($))
}

// Switch the way the person would, through Claude Code's own commands, so
// everything else in the session sees the change.
// Open the /board pane, then read the board and the task file again.
// Ask for room for the whole board; the surface may give less, and the pane's
// body scrolls with the wheel when it does.

async function openBoard($: EngineInterface) {
  // Open at once on what sync last read (hooks/sync.ts); the fresh read follows,
  // and the pane redraws when it lands.
  await update($, paneView, () => 'board')
  const opened = await $.ui.open({ id: PANE, title: 'modboard', rows: 30 })
  if (opened.isPlaced) await update($, paneOpen, () => true)
  await refresh($)
  await estimateContext($)
  return opened
}

function actions($: EngineInterface, cycles: { models: string[]; efforts: string[] }): Ctx['act'] {
  return {
    nextModel: async () => {
      const to = after(cycles.models, await read($, model))
      await $.command.run({ command: 'model', args: to }).catch(() => $.ui.toast(`board: could not switch the model to ${to}`))
      const now = await $.session.model()
      await update($, model, () => now || to)
    },
    // The band shows the new level at once; it goes back if /effort refuses.
    nextEffort: async () => {
      const from = await read($, effort)
      const to = after(cycles.efforts, from)
      await update($, effort, () => to)
      await $.command.run({ command: 'effort', args: to }).catch(async () => {
        $.ui.toast(`board: could not set effort to ${to}`)
        await update($, effort, now => (now === to ? from : now))
      })
    },
    // modBOARD on the band: opens the pane, or closes it when it is already open.
    // Open at the list of blocks, it turns the pane to the board instead.
    openBoard: async () => {
      const [isOpen, viewNow] = await Promise.all([read($, paneOpen), read($, paneView)])
      if (!isOpen) return void (await openBoard($))
      if (viewNow !== 'board') return void (await leaveList($))
      await $.ui.close({ id: PANE }).catch(() => {})
      await update($, paneOpen, () => false)
    },
    // blocks on the band: the pane, open at the list of blocks alone.
    // Pressed again while the list shows, it closes the pane.
    openBlocks: async () => {
      const [isOpen, viewNow] = await Promise.all([read($, paneOpen), read($, paneView)])
      if (isOpen && viewNow !== 'board') {
        await $.ui.close({ id: PANE }).catch(() => {})
        return void (await update($, paneOpen, () => false))
      }
      await Promise.all([markStart($), update($, paneView, () => 'blocks')])
      if (isOpen) return
      // Straight to the list: it needs no fresh read of the board, and the
      // board's sync (hooks/sync.ts) keeps it current for Done.
      const opened = await $.ui.open({ id: PANE, title: 'modboard', rows: 30 })
      if (opened.isPlaced) await update($, paneOpen, () => true)
    },
    // The same call /compact makes. Claude Code refuses it while a turn runs.
    compact: async () => {
      $.ui.toast('board: compacting the conversation…')
      await $.session.compact().catch(() => $.ui.toast("board: can't compact while Claude is working; press again when it's idle"))
    },
    // A worktree's path under a handoff: copies `cd '<path>'`, and the row says
    // ✓ copied for a moment. Where the surface can't copy, a toast gives the path.
    // `start` and `pick up` on a task: the words go in the prompt box, after
    // anything typed there, and the person sends them. Pressed twice, once.
    askClaude: async (text: string) => {
      const box = await $.prompt.read().catch(() => ({ text: '' }))
      if (box.text.includes(text)) return
      const put = await $.prompt.fill(box.text.trim() ? { text: `${box.text.endsWith('\n') ? '' : '\n'}${text}`, mode: 'append' } : { text }).catch(() => null)
      if (!put?.isFilled) $.ui.toast(`Tell Claude: "${text}"`)
    },
    copyPath: (id: string, path: string, surface: string) => copyText($, id, `cd ${shellQuote(path)}`, surface, `the worktree is ${path}`),
    // Any text, the same way: ✓ copied on the row named `key` for a moment;
    // where the surface can't copy, a toast says `instead`.
    copy: (key: string, text: string, surface: string, instead: string) => copyText($, key, text, surface, instead),
    // Access's fixes. /permissions opens as if typed, once Claude is idle; where
    // it can't be opened from here, it is copied, to paste.
    openPermissions: async (surface: string) => {
      const opened = await $.command.run({ command: 'permissions' }).then(() => true, () => false)
      if (opened) return
      const out = await $.ui.copy({ text: '/permissions', surface: surface as any }).catch(() => ({ isCopied: false }))
      $.ui.toast(out.isCopied ? 'board: copied /permissions; paste it in the prompt' : 'board: type /permissions in the prompt')
    },
    // Not waited for: the box may stay up a while.
    askFirst: async (agent: string, id: string, commands: AskAbout[]) => {
      void askFirst($, agent, id, commands).catch(() => $.ui.toast('board: could not set it; type /permissions instead'))
    },
    undoAskFirst: () => undoAskFirst($),
    tidy: (agent: string, id: string) => tidy($, agent, id),
    undoTidy: () => undoTidy($),
    // Not waited for: starting the Board can take a moment. It says where it
    // opened, for a session whose browser is on another machine.
    openPage: async (surface: string) => {
      void openPage($, surface).then(said => said && $.ui.toast(said)).catch(() => $.ui.toast('board: could not open it; run board open in a terminal'))
    },
    // Opens in the text editor. Where nothing here can open it, its path is copied.
    openCodexConfig: async (key: string, surface: string) => {
      const folder = (await $.env.get('CODEX_HOME').catch(() => undefined)) || `${await read($, home)}/.codex`
      const file = `${folder}/config.toml`
      for (const opener of [['open', '-t'], ['xdg-open']]) {
        const run = await $.process.run([...opener, file]).catch(() => undefined)
        if (run?.exitCode === 0) return
      }
      await copyText($, key, file, surface, `the file is ${file}`)
    },
    // Stop on the clock stops it on every chat and board page, and says this
    // chat is the one in use.
    stopAlarm: async () => {
      await stopAlarmEverywhere($)
      void markActive($).catch(() => {})
    },
    // The clock's `set alarm`. Not waited for: the question may stay up a while.
    setAlarm: async () => {
      void askAlarm($).catch(() => $.ui.toast('board: could not set the alarm; try /board alarm 7:30'))
    },
    // `clear` beside the next alarm: that one, on every display. Any left stay.
    clearAlarm: async (at: string) => {
      await clearAlarmAt($, at).then(
        ok => $.ui.toast(ok ? `Alarm at ${at} cleared.` : `board: could not clear ${at}; try /board alarm off ${at}`),
        () => $.ui.toast(`board: could not clear ${at}; try /board alarm off ${at}`),
      )
    },
    // `set city`, or the city's name pressed: where the weather is for.
    setCity: async () => {
      void askLocation($).then(said => $.ui.toast(said)).catch(() => $.ui.toast('board: could not set the city; try /board location'))
    },
    // The Timer: a length pressed starts it on every board; `other` asks for
    // one; stop (or clear, once it's up) ends it.
    startTimer: (min: number) => pressTimer($, min),
    askTimer: async () => {
      void askTimer($).catch(() => $.ui.toast('board: could not start the timer; try /board timer 40'))
    },
    stopTimer: async () => {
      await stopAlarm($)
      await stopTimer($)
    },
    // `open`: how it is drawn now, where that isn't its fixed default.
    toggleGroup: async (name: string, open?: boolean) => {
      await update($, groupsOpen, chosen => ({ ...chosen, [name]: !(chosen[name] ?? open ?? groupOpen(chosen, name as GroupName)) }))
      // Folded, Done is short again the next time it opens, as on the page.
      if (name === 'done') await update($, doneShown, () => DONE_FIRST)
    },
    // More of the finished tasks, or the first few again.
    showDone: async (count: number) => {
      await update($, doneShown, () => count)
    },
    // A task's title under a handoff: shows or hides the handoff and its facts.
    toggleTask: async (id: string) => {
      await update($, groupsOpen, chosen => ({ ...chosen, [`task:${id}`]: !taskOpen(chosen, id) }))
    },
    // A press opens or folds at once on what sync last read (hooks/sync.ts); a
    // fresh read of the file follows, so what was just added shows a moment later.
    toggleTaskfile: async () => {
      await update($, taskfileOpen, open => !open)
      void refresh($).catch(() => {})
    },
    // Turn to the next priority the file has, wrapping through "all": like
    // effort, one press, one step. Turned at once on what sync last read; a
    // fresh read follows.
    nextTier: async () => {
      const [file, tier, on] = await Promise.all([read($, taskfile), read($, taskfileTier), read($, tasks)])
      const to = nextTier(splitItems(file.items, on).left, tier)
      await update($, taskfileTier, () => to)
      void refresh($).catch(() => {})
    },
    // Turn to the next tag this priority has, then every tag, and round again.
    nextKind: async () => {
      const [file, tier, kind, on] = await Promise.all([read($, taskfile), read($, taskfileTier), read($, taskfileKind), read($, tasks)])
      const to = nextKind(tierItems(splitItems(file.items, on).left, tier), kind)
      await update($, taskfileKind, () => to)
    },
  }
}

// In the Claude desktop app, which can show the board's live page beside
// the chat (the skill's "Show the board beside the chat"), say so once:
// the first session there after install. Never in a terminal, never twice.
export const PANE_HINT = 'modBOARD: ask Claude to "open the board" to see it live beside the chat.'
async function paneHint($: EngineInterface) {
  if ((await $.env.get('CLAUDE_CODE_ENTRYPOINT').catch(() => undefined)) !== 'claude-desktop') return
  if (await $.store.get('paneHintShown').catch(() => true)) return
  await $.store.set('paneHintShown', true)
  $.ui.toast(PANE_HINT)
}

const shellQuote = (text: string) => `'${text.replace(/'/g, `'\\''`)}'`

async function copyText($: EngineInterface, key: string, text: string, surface: string, instead: string) {
  const out = await $.ui.copy({ text, surface: surface as any }).catch(() => ({ isCopied: false }))
  if (!out.isCopied) return void $.ui.toast(`board: couldn't copy; ${instead}`)
  await update($, copied, () => key)
  // The "copied" mark fades after a moment; a host with no clock keeps it.
  await $.clock.sleep(COPIED_MS).catch(() => {})
  await update($, copied, now => (now === key ? '' : now))
}

// Everything a drawing reads, asked for at once: a pane is drawn again on
// every wheel tick, so reads one after another would slow scrolling.
async function context($: EngineInterface, width: number, surface: string, ui: Ctx['ui'], act: Ctx['act']): Promise<Ctx> {
  const [now, who, tasksNow, agentsNow, usageNow, modelNow, effortNow, customNow, commandStateNow, taskfileNow, taskfileOpenNow, taskfileTierNow, taskfileKindNow, groupsOpenNow, doneShownNow, homeNow, copiedNow, weatherNow, locatedNow, movedNow, problemNow, readyNow, readyValuesNow, looksNow, askedNow, tidiedNow, shownNow, alarmsNow] =
    await Promise.all([
      $.clock.now(),
      read($, me),
      read($, tasks),
      read($, agents),
      read($, usage),
      read($, model),
      read($, effort),
      read($, custom),
      read($, commandState),
      read($, taskfile),
      read($, taskfileOpen),
      read($, taskfileTier),
      read($, taskfileKind),
      read($, groupsOpen),
      read($, doneShown),
      read($, home),
      read($, copied),
      read($, weather),
      read($, located),
      read($, moved),
      read($, boardError),
      read($, readyList),
      read($, readyValues),
      read($, looks),
      read($, asked),
      read($, tidied),
      read($, paneBlocks),
      // Read so a drawing of the clock redraws when the minute turns, and
      // the timer's each second while it runs.
      alarmState($),
    ])
  return {
    ui,
    surface,
    width,
    now,
    who,
    tasks: tasksNow,
    agents: agentsNow,
    usage: usageNow,
    model: modelNow,
    effort: effortNow,
    custom: customNow,
    commands: commandNames,
    commandState: commandStateNow,
    staleMs,
    taskfile: taskfileNow,
    taskfileOpen: taskfileOpenNow,
    taskfileTier: taskfileTierNow,
    taskfileKind: taskfileKindNow,
    groupsOpen: groupsOpenNow,
    doneShown: doneShownNow,
    home: homeNow,
    copied: copiedNow,
    weather: weatherNow,
    ...alarmsNow,
    located: locatedNow,
    moved: movedNow,
    problem: problemNow,
    asked: askedNow && now - askedNow.at < UNDO_MS ? askedNow : null,
    tidied: tidiedNow && now - tidiedNow.at < UNDO_MS ? tidiedNow : null,
    timerInClock: false,
    alertInk: alertInk(looksNow.colours),
    // One on by default runs only while its group is on the pane.
    ready: readyNow.filter(b => b.enabled && (!b.quiet || shownNow.includes(homeOf(b.id)))),
    watched: readyNow.filter(b => b.watched && !b.enabled),
    readyValues: readyValuesNow,
    act,
  }
}

export const register: Register = (on, options) => {
  const { commands, problems } = parseCommandBlocks(options.blocks, [...BLOCKS.map(b => b.name).filter(n => n !== 'access'), ...Object.keys(RENAMED)])
  // A command block of your own named access, set in /config, wins over Access.
  const all = [...BLOCKS.filter(b => !(b.name in commands)), ...Object.entries(commands).map(([name, command]) => commandBlock(name, command))]
  commandNames = Object.keys(commands)
  const minutes = Number(options.stale)
  staleMs = (Number.isFinite(minutes) && minutes > 0 ? minutes : 5) * 60_000
  const band = pick(all, options.band, 'summary,board').filter(b => b.band)
  // Every block the pane can show, and the `pane` setting's own choice of them.
  const choosable = all.filter(b => b.pane)
  const setting = String(options.pane ?? PANE_DEFAULT)
  const fromSetting = pick(choosable, setting, '').map(b => b.name)
  bandReadsTodo = band.some(b => b.name === 'todo')
  paneSetting = setting
  paneChoosable = choosable.map(b => b.name)
  paneFromSetting = fromSetting
  reads(fromSetting)
  configLocation = String(options.location ?? '')
  fahrenheit = /^f/i.test(String(options.units ?? ''))
  setAlarmSetting(String(options.alarm ?? ''))
  place = null
  const cycles = { models: list(options.models, 'opus,sonnet,haiku'), efforts: list(options.efforts, 'low,medium,high,xhigh,max') }

  on('session.start', async ($, e, next) => {
    sessionDir = typeof (e as { cwd?: unknown }).cwd === 'string' ? (e as { cwd: string }).cwd : ''
    // Clears a status line an earlier version of this mod left behind.
    $.ui.status(undefined)
    const startModel = await $.session.model()
    // Before the first request, the level the session will start on: the env
    // override, else the model's own effortLevel (modelSettings), else the
    // general one (what /effort saves). The first request's effort
    // (turn.step below) then replaces it with the truth.
    const level = (v: unknown) => (typeof v === 'string' && !['auto', 'unset', ''].includes(v) ? v : undefined)
    const settings: any = await $.settings.read().catch(() => ({}))
    const perModel = Object.entries(settings?.modelSettings ?? {}).find(([key]) => key === startModel || startModel.includes(key))?.[1] as any
    const startEffort =
      level(await $.env.get('CLAUDE_CODE_EFFORT_LEVEL')) ?? level(perModel?.effortLevel) ?? level(settings?.effortLevel) ?? ''
    await update($, model, () => startModel)
    await update($, effort, () => startEffort)
    session = await $.session.id()
    setAlarmSession(session)
    const homeDir = await $.env.get('HOME').catch(() => undefined)
    if (homeDir) await update($, home, () => homeDir)
    const name = await takeName($, await $.env.get('BOARD_AGENT'))
    await update($, me, () => name)

    for (const t of TOOLS)
      await $.tool.register({
        name: t.name,
        description: t.description,
        inputSchema: { type: 'object', properties: t.schema ?? {}, required: t.required ?? [] },
        isDeferred: false,
      })
    await $.tool.register({
      name: 'board_alarm',
      description: AGENT_ALARM,
      inputSchema: {
        type: 'object',
        properties: {
          note: { type: 'string', description: 'Why the person should look, in a few words: "T-004 done: deploy is green".' },
          at: { type: 'string', description: 'A time to ring once: 13:30, 6pm, or 1:30 for whichever 1:30 comes next. Leave out to ring now.' },
          inMinutes: { type: 'number', description: 'Ring once this many minutes from now, instead of at.' },
        },
        required: ['note'],
      },
      isDeferred: false,
    })
    await $.tool.register({
      name: 'board_alarm_off',
      description: "Turn off the person's alarm: stop one ringing, and clear the alarms set (the daily ones and one-offs). Give a time to clear only that one.",
      inputSchema: { type: 'object', properties: { at: { type: 'string', description: 'Clear only the alarm at this time (14:00, 2pm). Leave out to clear all.' } }, required: [] },
      isDeferred: false,
    })
    await $.tool.register({
      name: 'board_timer',
      description:
        "Start the person's timer, the one every board page and this panel show (it replaces the one running), or stop it with off. " +
        'Only when they ask for one: "set a 40 min timer", "time the build for 20 minutes".',
      inputSchema: {
        type: 'object',
        properties: {
          minutes: { type: 'number', description: 'How long, in whole minutes: 1 to 600.' },
          note: { type: 'string', description: 'What it is for, in a few words: "the build".' },
          off: { type: 'boolean', description: 'true to stop the timer instead.' },
        },
        required: [],
      },
      isDeferred: false,
    })
    await $.tool.register({
      name: 'board_panel',
      description:
        'Open the board in the panel beside this chat (what /board, and modBOARD on the line above the prompt, open): tasks, limits, to do, clock. ' +
        'Call it whenever the person asks to open, show or see the board, the panel or /board (older names: modPanel, modBar, the pane), in a terminal or the desktop app. ' +
        'Only when they say browser or web page, open its page instead (the modboard skill says how); never both. ' +
        'The line above the prompt is always on: asked to open it, open the panel. ' +
        'blocks: true opens it at the list of blocks, to choose what it shows.',
      inputSchema: { type: 'object', properties: { blocks: { type: 'boolean', description: 'true to open at the list of blocks.' } }, required: [] },
      isDeferred: false,
    })
    await $.tool.register({ name: 'board_location', description: LOCATION_TOOL, inputSchema: { type: 'object', properties: {}, required: [] }, isDeferred: false })
    await $.command.register({ name: 'board', description: 'Open the board · /board browser opens it in your browser · /board alarm 7:30 sets an alarm, /board alarm off clears it · /board timer 25 starts the timer, /board timer off stops it · /board location sets the weather\'s · /board look changes the colours' })
    await estimateContext($)
    await loadPane($)

    await loadAlarms($)
    await loadReminders($)
    // A chat just opened is where the person is: alarms sound here now.
    await markActive($).catch(() => {})
    await tick($)
    $.clock.every(TICK_MS, () => tick($).catch(() => {}))
    await pullTimer($)
    $.clock.every(1_000, () => timerTick($).catch(() => {}))
    // Weather, only once there is a location: the last reading at once, then
    // a fresh one, then one every 15 minutes.
    await loadPlace($)
    const kept: any = await $.store.get('weather').catch(() => undefined)
    if (place && kept && kept.from === weatherKey() && kept.reading) await update($, weather, () => kept.reading as Weather)
    void fetchWeather($)
    $.clock.every(WEATHER_MS, () => fetchWeather($).catch(() => {}))
    $.clock.every(WEATHER_RETRY_MS, async () => weatherFailed && (await fetchWeather($).catch(() => {})))

    await refresh($)
    // Sync (hooks/sync.ts): each part read again the moment its file
    // changes: the board and the task file, the alarms and the timer.
    void startSync($, args => cli($, args), {
      board: () => refresh($),
      // Your settings hold the page's blocks too: one turned on or off there follows here.
      settings: changed => Promise.all([refresh($), changed ? followPlace($) : null, changed ? loadReady($).then(() => syncProject($, true)) : null]),
      taskfile: () => refresh($),
      alarms: async () => {
        await pullTimer($)
        await pullAlarms($)
      },
    }).catch(() => {})
    for (const problem of problems) $.ui.toast(`board: ${problem}`)
    void paneHint($).catch(() => {})
    if (Object.keys(commands).length) {
      // Not awaited: a command that hangs must not hold up the session's start.
      void runCommands($, commands).catch(() => {})
      $.clock.every(COMMAND_MS, () => runCommands($, commands).catch(() => {}))
    }
    // Ready-made blocks: the list, then each one that's on, on its own
    // schedule. The list is read again now and then, so one turned on or off
    // through the CLI shows here too. Not awaited: nothing here may hold up
    // the session's start.
    void loadReady($).then(() => syncProject($, true)).then(() => runReady($)).catch(() => {})
    $.clock.every(READY_TICK_MS, () => runReady($).catch(() => {}))
    $.clock.every(60_000, () => loadReady($).then(() => syncProject($, true)).catch(() => {}))
    // Presence: keeps this session's name while it is open, so no other
    // session can take it; leases stay tied to work (see tool.call below).
    $.clock.every(PRESENCE_MS, async () => {
      await cli($, ['register', name, '--session', session]).catch(() => {})
      if (toolsRunning > 0) await beat($)
    })

    return next(e)
  })

  for (const t of TOOLS)
    on('tool.call', { tool: `mcp__modboard__${t.name}` }, async ($, e) => {
      const out = await board($, t.args(e))
      await refresh($)
      return { result: out.ok ? out.text : `error: ${out.text}` }
    }).catch(() => ({ result: 'error: the board CLI could not run (is node on PATH?)' }))

  // The model's way to what /board and modBOARD open. Opening only, never
  // closing: asked to open what is open, it says so and leaves it.
  on('tool.call', { tool: 'mcp__modboard__board_panel' } as any, async ($, e: any) => {
    const blocks = e.blocks === true
    const [isOpen, viewNow] = await Promise.all([read($, paneOpen), read($, paneView)])
    if (isOpen && (viewNow === 'board') === !blocks) return { result: `The panel is already open${blocks ? ' at the list of blocks' : ''}.` }
    if (blocks) {
      // As edit on modBar does: the list starts from what the pane shows now.
      await Promise.all([markStart($), update($, paneView, () => 'blocks')])
      if (!isOpen) {
        const opened = await $.ui.open({ id: PANE, title: 'modboard', rows: 30 })
        if (opened.isPlaced) await update($, paneOpen, () => true)
      }
    } else if (isOpen) await leaveList($)
    else await openBoard($)
    return {
      result: (await read($, paneOpen))
        ? `The panel is open beside the chat${blocks ? ', at the list of blocks' : ''}. The line above the prompt has modBOARD and edit to open it again.`
        : 'The panel could not be placed here: type /board, or press modBOARD on the line above the prompt.',
    }
  }).catch(() => ({ result: 'error: the panel could not be opened; type /board' }))

  on('tool.call', { tool: 'mcp__modboard__board_location' } as any, async $ => ({ result: await askLocation($) })).catch(() => ({
    result: 'error: could not ask for the location',
  }))

  on('tool.call', { tool: 'mcp__modboard__board_alarm' } as any, async ($, e: any) => ({ result: await agentAlarm($, e) })).catch(() => ({
    result: 'error: the alarm could not be set',
  }))

  on('tool.call', { tool: 'mcp__modboard__board_timer' } as any, async ($, e: any) => ({ result: await agentTimer($, e) })).catch(() => ({
    result: 'error: the timer could not be set',
  }))

  on('tool.call', { tool: 'mcp__modboard__board_alarm_off' } as any, async ($, e: any) => {
    const at = e.at === undefined || e.at === '' ? '' : String(e.at)
    if (at && !alarmTime(at)) return { result: `error: "${at}" is not a time; give HH:MM (14:00) or 2pm` }
    return { result: await alarmCommand($, `off ${at}`) }
  }).catch(() => ({ result: 'error: the alarm could not be turned off' }))

  // Leases need a heartbeat; an LLM won't send one, so tool activity does:
  // after each tool call, and, while one is still running (a 20-minute test
  // run in Bash), with each presence ping, so a long call can't outlast the
  // lease.
  on('tool.call', async ($, e, next) => {
    toolsRunning++
    let ran
    try {
      ran = await next(e)
    } finally {
      toolsRunning--
    }
    const now = await $.clock.now()
    if (now - lastBeat > HEARTBEAT_MS) {
      lastBeat = now
      await beat($)
    }
    return ran
  })

  // Each main-session request names the model and effort it runs with: the
  // truth when the person switched with /model or /effort themselves.
  on('turn.step', async function* ($, e, next) {
    if (e.agentId === undefined) {
      try {
        await update($, model, () => e.model)
        if (e.effort !== undefined) await update($, effort, () => String(e.effort))
      } catch {}
    }
    return yield* next(e)
  })

  // A window started drawing this chat (the desktop app shows the chat picked
  // in its sidebar): the person is looking at it, so alarms sound here.
  on('session.attach', ($, e, next) => {
    void markActive($).catch(() => {})
    return next(e)
  }).catch(($, e, next) => next(e))

  // A prompt typed here: this is the chat the person is using, where an
  // alarm sounds (hooks/alarms.ts, markActive).
  on('prompt.submit', ($, e, next) => {
    void markActive($).catch(() => {})
    return next(e)
  }).catch(($, e, next) => next(e))

  on('session.measure', async ($, e, next) => {
    const limits = e.rateLimits.map(l => ({ kind: l.kind, percentUsed: l.percentUsed, resetsAt: l.resetsAt }))
    await update($, usage, () => ({ limits, context: e.context.percent, costUsd: e.cost?.usd }))
    saveLimits($, limits, e.context.percent).catch(() => {})
    return next(e)
  })

  // A session that ends (exit, /clear, resume, logout) releases what it holds
  // and gives up its name, so neither sits orphaned until a lease runs out.
  on('session.end', async ($, e, next) => {
    // It no longer sounds the alarms: the next chat used does.
    await leaveActive($)
    await board($, ['release-all', '--session', session]).catch(() => {})
    // Its context bar goes with it.
    await cli($, ['limits', '--', JSON.stringify({ context: { session: await read($, me), ended: true } })]).catch(() => {})
    return next(e)
  }).catch(($, e, next) => next(e))

  on('command.run', { command: 'board' }, async ($, e) => {
    void markActive($).catch(() => {})
    const [sub, ...rest] = (e.args ?? '').trim().split(/\s+/)
    if (sub === 'alarm') return { text: await alarmCommand($, rest.join(' ')) }
    if (sub === 'timer') return { text: await timerCommand($, rest.join(' ')) }
    if (sub === 'browser') return { text: (await openPage($)) || 'board: already opening' }
    if (sub === 'location') return { text: await askLocation($) }
    if (sub === 'look' || sub === 'colours' || sub === 'colors') {
      await Promise.all([markStart($), update($, paneView, () => 'look')])
      const opened = await $.ui.open({ id: PANE, title: 'modboard', rows: 30 })
      if (!opened.isPlaced) return { text: 'board: the looks open in the panel, which could not be placed here' }
      await update($, paneOpen, () => true)
      return { text: 'Looks opened.' }
    }
    const opened = await openBoard($)
    if (opened.isPlaced) return { text: 'Board opened.' }
    const list = (await read($, tasks)).filter(t => t.status !== 'done')
    return { text: list.map(t => `${SYMBOL[t.status]} ${t.id}  ${t.title}${t.claim ? `  ${t.claim.owner}` : ''}`).join('\n') || '(no open tasks)' }
  })

  // The pane's own ✕ closes it too.
  on('ui.close', async ($, e, next) => {
    const result = await next(e)
    if (e.id === PANE && (result as any)?.deny === undefined) await update($, paneOpen, () => false)
    return result
  })

  // The band: one line above the prompt, quiet when no block has anything to say.
  on('ui.render', { component: 'AbovePrompt' }, async ($, e, next) => {
    if (e.props.hasSurvey || !band.length) return next(e)
    const { Box, Button, Link, Text: plain } = $.ui.resolve(e)
    const Text = painted(plain, (await read($, looks)).colours)
    const c = await context($, e.props.bodyColumns, String((e as { surface?: string }).surface ?? 'terminal'), { Box, Text, Button, Link }, actions($, cycles))
    const offered = band.map(b => b.band!(c)).filter((forms): forms is BandForm[] => forms !== null && forms.length > 0)
    // A part at the line's end is placed last but kept second only to the
    // first block: on a short line, the parts between it and the first go first.
    const ranked = offered.map((forms, at) => ({ forms, at })).sort((x, y) => (x.at === 0 ? -1 : y.at === 0 ? 1 : Number(!!y.forms[0]!.end) - Number(!!x.forms[0]!.end)))
    const kept = fit(ranked.map(r => r.forms), e.props.bodyColumns - CONTROL)
    const parts = kept.map((part, i) => ({ part, at: ranked[i]!.at })).sort((x, y) => x.at - y.at).map(r => r.part)
    if (!parts.length) return next(e)
    // A part marked `end` takes the room left over and sits at its right edge.
    // Claude Code keeps its [-] outside bodyColumns, so the line may run its
    // full width: the end part then sits a space from the [-].
    const ends = parts.some(part => part.end)
    return (
      <Box gap={GAP} flexWrap="nowrap" width={ends ? e.props.bodyColumns : undefined}>
        {parts.map(part =>
          part.end ? (
            <Box flexGrow={1} flexShrink={0} justifyContent="flex-end">
              {part.tree}
            </Box>
          ) : (
            <Box flexShrink={0}>{part.tree}</Box>
          ),
        )}
      </Box>
    )
  })

  // The wheel on the pane moves three rows a tick, as a terminal does.
  on('ui.scroll', { component: 'Pane', requestId: PANE }, ($, e, next) => next({ ...e, offset: scrolled(e) }))

  on('ui.render', { component: 'Pane', requestId: PANE }, async ($, e) => {
    const { Box, Button, Link, Text: plain, ...more } = $.ui.resolve(e)
    const surface = String((e as { surface?: string }).surface ?? 'terminal')
    // An image, where the surface draws them. The terminal names the element
    // too, but draws nothing for it.
    const Svg = surface !== 'terminal' && 'Svg' in more ? (more.Svg as any) : undefined
    const [chosen, view, k] = await Promise.all([read($, paneBlocks), read($, paneView), read($, looks)])
    const Text = painted(plain, k.colours)
    // The list of blocks, alone: each row ticks its block on or off; Done
    // turns the pane to the board, as modBOARD does.
    // The list of blocks, alone, on three tabs. Blocks: each row ticks its block
    // on or off. Order: the ticked blocks, numbered, with buttons to move them.
    // Look: three sets of colours, a click puts one on.
    // Done turns the pane to the board, as modBOARD does.
    if (view !== 'board') {
      // Access is listed once you have added it (board blocks add access).
      const accessOn = (await read($, readyList)).find(b => b.id === 'access')?.enabled
      const offered = choosable.filter(b => b.listed !== false && (b.name !== 'access' || accessOn !== undefined))
      const names = offered.map(b => b.name).filter(n => n !== 'access' || accessOn)
      const ticked = chosen.filter(n => names.includes(n))
      // The line under the open tab is a row of its own, so there is a gap
      // between it and the label, on the desktop as in the terminal. The tab is
      // a plain Button around text, which the desktop draws as its own button:
      // around a Box, its highlight cut into the label. The outer box has a
      // fixed width, so bold and ━, wider in the desktop's proportional font,
      // never move the tabs beside it; the inner one is as wide as the button,
      // so the highlight doesn't stretch. Label and line start at the panel's left
      // edge, as the way back above and the groups below do.
      const tab = (to: 'blocks' | 'order' | 'look', label: string) => (
        <Box key={`tabbox-${to}`} flexShrink={0} width={label.length + 3}>
          <Box flexDirection="column" alignItems="flex-start" flexShrink={0}>
            {pressable({ ui: { Box, Button }, surface } as any, `tab-${to}`, () => openTab($, to), <Text bold={view === to} dimColor={view !== to}>{label}</Text>)}
            <Box height={1} overflow="hidden">
              <Text color={CAP}>{view === to ? '━'.repeat(label.length) : ' '}</Text>
            </Box>
          </Box>
        </Box>
      )
      // What changed since this tab was opened, in grey at the right end of the
      // tabs' line. Each tick and move is saved as it is made: there is no Done.
      // The list needs only these two, not the whole board, so it opens fast.
      const [start, readyThen, readyNow, movedNow] = await Promise.all([read($, listStart), read($, readyStart), read($, readyList), read($, moved)])
      // Look says nothing: its row and the sample under it already show the press.
      const changed = view === 'look' ? '' : changes(view === 'order' ? 'order' : 'blocks', start, chosen, readyThen, readyTicks(readyNow))
      const tabs = (
        <Box flexDirection="column">
          {/* The list takes the board's place, so the way back is on it. */}
          <Box key="list-back-box">
            {link({ ui: { Box, Button }, surface } as any, 'list-back', () => leaveList($), <Text color={PRESS} {...lineUnder(surface)}>‹ back to the board</Text>)}
          </Box>
          {/* A row, not a margin: the desktop draws a margin of 1 as half a line. */}
          <Box key="list-back-gap" height={1} />
          <Box gap={1} alignItems="flex-start">
            {tab('blocks', 'Blocks')}
            {tab('order', 'Order')}
            {tab('look', 'Look')}
            {changed ? (
              <Box flexGrow={1} justifyContent="flex-end">
                <Text dimColor wrap="truncate">
                  {`saved · ${changed}`}
                </Text>
              </Box>
            ) : null}
          </Box>
        </Box>
      )
      if (view === 'look')
        return (
          <Box flexDirection="column" paddingX={1} paddingBottom={1}>
            {tabs}
            <Box flexDirection="column" marginTop={1} paddingLeft={2}>
              {LookTab({ Box, Button, Text }, surface, k, CAP, name => pickLook($, name))}
              {/* A blank line, so the sample isn't read as a fourth look: the desktop draws a margin of 1 as half a line. */}
              <Box marginTop={surface === 'terminal' ? 1 : 2}>{Preview({ Box, Button, Link, Text } as any)}</Box>
            </Box>
          </Box>
        )
      if (view === 'blocks') {
        // Grouped as the pane draws them: the bars under one `limits` row, and
        // the ready-made blocks and your own command blocks under `project`.
        // A group has no tick of its own: it is on the pane while any row
        // in it is ticked. Its ▸ opens or folds its rows, and folded, what is on is beside it.
        const [all, unfolded] = await Promise.all([read($, readyList), read($, listOpen)])
        const ready = all.filter(b => homeOf(b.id) === 'project')
        const bars = offered.filter(b => BARS.has(b.name))
        const pad = Math.max(...offered.map(b => blockLabel(b.name).length), ...ready.map(b => blockLabel(b.id).length), ...commandNames.map(n => blockLabel(n).length)) + 2
        // Two left edges: a group's arrow starts where the tabs do, and every
        // tick two columns in. A group's row is only its arrow and name,
        // and the whole of it is the button that opens or folds it. Its
        // rows line up with the rest.
        const row = (key: string, ticked: boolean, name: string, about: string, press?: () => unknown) => {
          // Capitalised, as on the Order tab and the board's headings. The
          // name sits in a box of fixed width, so every description starts in
          // one column: the desktop draws in a proportional font, where
          // padding with spaces leaves them ragged. A Button holds only text,
          // so the name and the description are each a Button, both pressing
          // the same thing. Only the tick is orange: a ticked block's name is
          // plain text, its description grey, and an unticked row all grey.
          // Not pressable (your own block, set in /config): all grey too.
          const part = (k: string, text: any) =>
            press ? (
              <Button key={k} plain onPress={press}>
                {text}
              </Button>
            ) : (
              text
            )
          const grey = (text: string) => (
            <Text dimColor wrap="truncate">
              {text}
            </Text>
          )
          const label = blockLabel(name)
          const named =
            ticked && press ? (
              <Text wrap="truncate">
                <Text color={CAP}>[x]</Text>
                {` ${label}`}
              </Text>
            ) : (
              grey(`${ticked ? '[x]' : '[ ]'} ${label}`)
            )
          return (
            <Box key={`row-${key}`} paddingLeft={2}>
              <Box width={pad + 4} flexShrink={0}>
                {part(key, named)}
              </Box>
              {about ? part(`${key}-about`, grey(about)) : null}
            </Box>
          )
        }
        // A blank line above a group, parting it from the rows above, and,
        // open, one under its name. Two folded groups sit together.
        const group = (name: string, shown: string[], kids: any[], gap = true) => {
          const open = !!unfolded[name]
          return [
            ...(gap ? [<Box key={`gap-${name}`} height={1} />] : []),
            <Box key={`group-row-${name}`}>
              {/* As the board's headings are: capitalised, bold, the same arrow. */}
              {pressable({ ui: { Box, Button }, surface } as any, `fold-${name}`, () => update($, listOpen, all => ({ ...all, [name]: !open })), <Text bold>{`${open ? '▾' : '▸'} ${name[0]!.toUpperCase()}${name.slice(1)}`}</Text>)}
              {open ? null : <Text dimColor wrap="truncate">{` · ${shown.join(', ') || 'all off'}`}</Text>}
            </Box>,
            // Open, a blank line under its name too, as the board's groups have.
            ...(open ? [<Box key={`under-${name}`} height={1} />, ...kids] : []),
          ]
        }
        // The single blocks first, then the groups.
        const rows: any[] = offered.filter(b => !BARS.has(b.name) && b.name !== 'project').map(b => row(`pick-${b.name}`, chosen.includes(b.name), b.name, b.about ?? '', () => (b.name === 'access' ? toggleReady($, 'access') : toggleShared($, b.name))))
        const groups: any[] = []
        if (offered.some(b => b.name === 'project') && ready.length + commandNames.length > 0)
          groups.push(
            ...group('project', [...ready.filter(r => r.enabled).map(r => r.id), ...commandNames].map(blockLabel), [
              ...ready.map(r => row(`pick-ready-${r.id}`, r.enabled, r.id, r.about, () => toggleReady($, r.id))),
              ...commandNames.map(n => row(`mine-${n}`, true, n, 'your own · /config')),
            ]),
          )
        if (bars.length) groups.push(...group('limits', bars.filter(x => chosen.includes(x.name)).map(x => blockLabel(x.name)), bars.map(x => row(`pick-${x.name}`, chosen.includes(x.name), x.name, x.about ?? '', () => toggleBlock($, x.name))), !groups.length || !!unfolded.project))
        rows.push(...groups)
        return (
          // A blank line under the last row, on both tabs.
          <Box flexDirection="column" paddingX={1} paddingBottom={1}>
            {tabs}
            <Box flexDirection="column" marginTop={1}>
              {rows}
            </Box>
          </Box>
        )
      }
      // ▲ and ▼ on every row, in two fixed columns; where one would do nothing
      // (▲ on the first row, ▼ on the last) it is grey and can't be pressed.
      // The bars are one row, `Limits`, and the clock and timer one, `Clock`:
      // they draw together. Capitalised, as
      // the board's headings are.
      const rows = orderRows(ticked).map(row => ({ ...row, label: blockLabel(row.key) }))
      const pad = Math.max(0, ...rows.map(row => row.label.length)) + 3
      const last = rows.length - 1
      const slot = (key: string, label: string, show: boolean, to: number, name: string) =>
        show ? (
          <Button key={key} plain onPress={() => moveBlock($, name, to, names)}>
            <Text bold color={CAP}>
              {label}
            </Text>
          </Button>
        ) : (
          // Grey and not pressable: ▲ on the first row, ▼ on the last.
          <Text dimColor>{label}</Text>
        )
      return (
        <Box flexDirection="column" paddingX={1} paddingBottom={1}>
          {tabs}
          <Box flexDirection="column" marginTop={1} paddingLeft={2}>
            {rows.length ? (
              rows.map(({ key: name, label }, at) => (
                <Box gap={1}>
                  {/* Fixed widths, so the arrows line up in a proportional font. */}
                  <Box width={String(rows.length).length} flexShrink={0} justifyContent="flex-end">
                    <Text color={movedNow === name ? CAP : undefined} bold={movedNow === name}>
                      {String(at + 1)}
                    </Text>
                  </Box>
                  <Box width={pad + 1} flexShrink={0}>
                    <Text color={movedNow === name ? CAP : undefined} bold={movedNow === name} wrap="truncate">
                      {label}
                    </Text>
                  </Box>
                  {/* Each arrow in its own fixed box: bold orange and grey differ in width in a proportional font.
                      Five letters in seven columns leave one each side; in six, the terminal
                      put the odd one left of a button but right of grey text. */}
                  <Box key={`arrow-up-${name}`} width={7} flexShrink={0} justifyContent="center">
                    {slot(`up-${name}`, '[ ▲ ]', at > 0, at - 1, name)}
                  </Box>
                  <Box key={`arrow-down-${name}`} width={7} flexShrink={0} justifyContent="center">
                    {slot(`down-${name}`, '[ ▼ ]', at < last, at + 1, name)}
                  </Box>
                </Box>
              ))
            ) : (
              <Text dimColor>Nothing ticked yet: tick blocks on the Blocks tab.</Text>
            )}
          </Box>
        </Box>
      )
    }
    const there = chosen.filter(name => choosable.some(b => b.name === name))
    // The clock and the timer, both ticked, are one section where the first sits.
    const timerInClock = [...CLOCK].every(name => there.includes(name))
    const c = { ...(await context($, e.props.bodyColumns ?? 40, surface, { Box, Text, Button, Link, Svg }, actions($, cycles))), timerInClock }
    const first = there.find(name => CLOCK.has(name))
    const pane = there
      .flatMap(name => (!timerInClock || !CLOCK.has(name) ? [name] : name === first ? ['pixel-clock'] : []))
      .map(name => choosable.find(b => b.name === name)!)
    const parts = pane.map(b => ({ block: b, part: b.pane!(c) })).filter(p => p.part !== null)
    // Sections, in order: each block on its own, except that bars side by
    // side (context, the 5-hour limit) make one, under a Limits heading.
    // Every bar joins the one Limits section, where the first bar sits, even
    // with other blocks between them in the order: never two Limits headings.
    const sections: (typeof parts)[] = []
    for (const p of parts) {
      const bars = BARS.has(p.block.name) ? sections.find(s => BARS.has(s[0]!.block.name)) : undefined
      if (bars) bars.push(p)
      else sections.push([p])
    }
    const figures = (bars: typeof parts) => {
      const seen = new Set<string>()
      return bars.flatMap(b => b.block.brief?.(c) ?? []).filter(f => !seen.has(f.name) && seen.add(f.name))
    }
    // One line while there is room; open, with its compact button, once a
    // figure turns yellow. As the person left it, after that.
    const limitsOpen = (bars: typeof parts) => c.groupsOpen.limits ?? figures(bars).some(f => f.percent >= 70)
    const limits = (bars: typeof parts) => {
      // Folded, the heading keeps the figures, each in its bar's colour.
      const all = figures(bars)
      // When a low one is back goes first where the line is too short for it.
      const long = ' ▸ Limits '.length + all.reduce((n, f) => n + ` · ${f.name} 100%${f.after ? `, ${f.after}` : ''}`.length, 0)
      const brief = long <= c.width ? all : all.map(f => ({ ...f, after: undefined }))
      const open = limitsOpen(bars)
      return (
        <Box flexDirection="column">
          <Box>
            <Button key="group-limits" plain onPress={() => c.act.toggleGroup('limits', open)}>
              <Text bold>{`${open ? '▾' : '▸'} Limits`}</Text>
            </Button>
            {!open &&
              brief.flatMap(f => [
                <Text dimColor> · </Text>,
                <Text color={tone(f.percent)} dimColor={!tone(f.percent)}>{`${f.name} ${Math.round(f.percent)}%`}</Text>,
                ...(f.after ? [<Text dimColor>{`, ${f.after}`}</Text>] : []),
              ])}
          </Box>
          {open && (
            <Box flexDirection="column" paddingLeft={2}>
              {bars.map((b, i) => (i ? <Box marginTop={1}>{b.part}</Box> : b.part))}
            </Box>
          )}
        </Box>
      )
    }
    const isBars = (section: typeof parts) => BARS.has(section[0]!.block.name)
    const body = (section: typeof parts) => {
      if (isBars(section)) return limits(section)
      const { block, part } = section[0]!
      return block.open ? part : <Box paddingLeft={2}>{part}</Box>
    }
    const isOpen = (section: typeof parts) => (isBars(section) ? limitsOpen(section) : !!section[0]!.block.open?.(c))
    return (
      // A blank line under the last section, as on the list of blocks.
      <Box flexDirection="column" paddingX={1} paddingBottom={1}>
        {/* These three are the panel's own, first whatever the blocks' order: a
            title drawn by a block would move with it. */}
        {Title(c)}
        {/* In red when the board stopped answering: what is below is old. */}
        {Problem(c)}
        {NeedsYou(c, there.includes('work'))}
        {sections.map((section, i) =>
          i === 0 ? (
            body(section)
          ) : (
            // Two that are one line each are a list; one that is open stands apart.
            <Box key={`section-${section[0]!.block.name}`} flexDirection="column" marginTop={isOpen(section) || isOpen(sections[i - 1]!) ? apart(surface) : 0}>
              {body(section)}
            </Box>
          ),
        )}
      </Box>
    )
  })
}

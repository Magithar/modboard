// board mcp: the board as a local MCP server over stdio, with the board as an
// MCP App (io.modelcontextprotocol/ui). A host that draws MCP Apps (the Codex
// and Claude desktop apps) shows lib/web/board.html with the blocks; one
// that doesn't (a terminal) gets the same blocks as text.
//
// Two tools. board_view (the model and the widget) shows the board and takes
// no input; the widget refreshes by calling it. board_act (the widget only)
// claims, notes or releases one task for the person, by name, checked by
// lib/board-actions.mjs and then the engine. Nothing the host or the widget
// sends can name a command, a path or a block to run.
//
// Hand-written JSON-RPC, no SDK: the server needs six methods. Everything is
// one JSON message per line on stdin and stdout; logs go to stderr only.

import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import readline from 'node:readline'
import { fileURLToPath } from 'node:url'

import { LOOKS } from './colours.mjs'
import { TASK_ACTIONS, safeBlock } from './block-data.mjs'

const PAGE = path.join(path.dirname(fileURLToPath(import.meta.url)), 'web', 'board.html')
export const UI_URI = 'ui://modboard/board.html'
// The page's address as apps are given it: with a fingerprint of the page, so
// a new page is a new address. Apps keep a widget's page by its address
// (Codex kept drawing an old one after updates); a new address makes them
// fetch it again. Worked out each time it is asked, from the file as it is now.
let uiCache = { key: '', uri: UI_URI }
export function uiUri(file = PAGE) {
  try {
    const s = fs.statSync(file)
    const key = `${s.mtimeMs}:${s.size}`
    if (key !== uiCache.key) uiCache = { key, uri: `ui://modboard/board-${crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex').slice(0, 12)}.html` }
    return uiCache.uri
  } catch {
    return UI_URI
  }
}
// Any address the page has had: the plain one, or one with a fingerprint.
const isPageUri = uri => typeof uri === 'string' && /^ui:\/\/modboard\/board(-[0-9a-f]{12})?\.html$/.test(uri)
// A tool or resource with the page's address as it is now.
const atPage = t => {
  if (!t._meta) return t
  const meta = { ...t._meta }
  if (meta.ui?.resourceUri) meta.ui = { ...meta.ui, resourceUri: uiUri() }
  if (meta['ui/resourceUri']) meta['ui/resourceUri'] = uiUri()
  return { ...t, _meta: meta }
}
export const UI_MIME = 'text/html;profile=mcp-app'
const PROTOCOLS = ['2025-11-25', '2025-06-18', '2025-03-26', '2024-11-05']

// The blocks as plain text, for the model and for hosts that can't draw.
export function blocksText(blocks) {
  // Tasks first, with what needs a person, wherever its card is on the page.
  return [...blocks]
    .sort((a, b) => Number(b.type === 'tasks') - Number(a.type === 'tasks'))
    .map(b => {
      if (b.status === 'error') return `${b.title}: ${b.error}`
      if (b.type === 'tasks') {
        const { counts, tasks } = b.data
        const head = `Tasks: ${counts.inProgress} in progress · ${counts.waiting} waiting · ${counts.done} done`
        const rows = tasks.map(t => `  ${t.status === 'claimed' ? '●' : '○'} ${t.id}  ${t.title}${t.owner ? `  (${t.owner})` : t.waitingOn.length ? `  (after ${t.waitingOn.join(', ')})` : ''}`)
        // What waits on a person comes first, as on the page.
        const needs = (b.data.needs?.items ?? []).map(n => `  ● ${n.id ? `${n.id}  ` : ''}${n.text}${n.by ? `  (stopped partway by ${n.by})` : ''}`)
        return [...(needs.length ? ['Needs you:', ...needs] : []), head, ...rows].join('\n')
      }
      // A clock or a timer runs in the page; as text, its line says what it is.
      // The Agents line already names who is on the board, and when a quiet one was seen.
      if (['line', 'clock', 'timer', 'live'].includes(b.type)) return `${b.title}: ${b.data.text}${b.data.stale ? ` (${b.data.stale.why}; read at ${b.data.stale.at})` : ''}`
      return `${b.title}: ${JSON.stringify(b.data)}`
    })
    .join('\n')
}

const TOOL = {
  name: 'board_view',
  title: 'modBOARD',
  description:
    "Show the modBOARD shared board: open tasks (who holds each), and the project blocks the user turned on (branch, changes, CI, pull requests, tests). Read-only. To claim or release tasks, use the `board` CLI.",
  inputSchema: { type: 'object', properties: {}, additionalProperties: false },
  annotations: { readOnlyHint: true, openWorldHint: false },
  _meta: { ui: { resourceUri: UI_URI, visibility: ['model', 'app'] }, 'ui/resourceUri': UI_URI },
}

// Only the widget calls this: hosts keep app-only tools from the model.
const ACT = {
  name: 'board_act',
  title: 'modBOARD action',
  description: "The board page's buttons: add a task or take it back, or claim, note on, release or finish one, for the person using it. Only the page calls this; agents use the board CLI.",
  inputSchema: {
    type: 'object',
    properties: {
      action: { type: 'string', enum: Object.keys(TASK_ACTIONS) },
      target: { type: 'string', pattern: '^T-\\d{1,6}$' },
      text: { type: 'string', maxLength: 500 },
      accept: { type: 'string', maxLength: 500 },
      labels: { type: 'array', maxItems: 2, items: { type: 'string', maxLength: 45 } },
    },
    required: ['action'],
    additionalProperties: false,
  },
  annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: false },
  _meta: { ui: { resourceUri: UI_URI, visibility: ['app'] } },
}

// Whether a host draws MCP Apps, from the capabilities it sent with
// initialize: the io.modelcontextprotocol/ui extension, taking our page's
// MIME type when it names the types it takes.
export function drawsMcpApps(capabilities) {
  const ui = capabilities?.extensions?.['io.modelcontextprotocol/ui']
  if (!ui || typeof ui !== 'object') return false
  return !Array.isArray(ui.mimeTypes) || ui.mimeTypes.includes(UI_MIME)
}

// The Blocks list in the widget: which blocks show, and in what order. Only
// the widget calls this, and only names of blocks that exist; it can't add a
// block or change what one runs.
const ARRANGE = {
  name: 'board_blocks',
  title: 'modBOARD blocks',
  description: "The board page's Blocks list: which blocks show, in order. Only the page calls this; agents use board blocks on|off.",
  inputSchema: {
    type: 'object',
    properties: { enabled: { type: 'array', items: { type: 'string', pattern: '^[a-z][a-z0-9-]{0,15}$' }, maxItems: 64, uniqueItems: true } },
    required: ['enabled'],
    additionalProperties: false,
  },
  annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: false },
  _meta: { ui: { resourceUri: UI_URI, visibility: ['app'] } },
}

// The board's look, from the widget: one of the three by name, never a colour.
const LOOK = {
  name: 'board_look',
  title: 'modBOARD look',
  description: "The board page's look: one of its named sets of colours. Only the page calls this; agents use board colours.",
  inputSchema: { type: 'object', properties: { look: { type: 'string', enum: LOOKS.map(l => l.name) } }, required: ['look'], additionalProperties: false },
  annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: false },
  _meta: { ui: { resourceUri: UI_URI, visibility: ['app'] } },
}

// A card's width on the board page, in columns: the widget's edge handle.
const SIZE = {
  name: 'board_size',
  title: 'modBOARD card size',
  description: "The board page's card sizes: how many columns a card takes, or null for its usual width. Only the page calls this.",
  inputSchema: {
    type: 'object',
    properties: { id: { type: 'string', pattern: '^[a-z][a-z0-9-]{0,15}$' }, size: { oneOf: [{ type: 'integer', minimum: 1, maximum: 4 }, { type: 'null' }] } },
    required: ['id', 'size'],
    additionalProperties: false,
  },
  annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: false },
  _meta: { ui: { resourceUri: UI_URI, visibility: ['app'] } },
}

const PLACE = {
  name: 'board_weather',
  title: 'modBOARD weather place',
  description: "The board page's Clock block: the place to show the weather for, a city or here (this machine's, from its IP). A city there is more than one of answers with choices; the one picked comes back as latitude,longitude with its name. Only the page calls this; agents use board weather <place>.",
  inputSchema: {
    type: 'object',
    properties: { place: { type: 'string', minLength: 1, maxLength: 100 }, here: { type: 'boolean', const: true }, name: { type: 'string', minLength: 1, maxLength: 60 } },
    additionalProperties: false,
  },
  annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: true },
  _meta: { ui: { resourceUri: UI_URI, visibility: ['app'] } },
}

// An agent rings the person: now, at a time, or in some minutes, with a note.
// Every board page rings it (the first open one, once). Not offered to Claude
// Code: the mod gives it its own board_alarm, which rings in the terminal.
const ALARM = {
  name: 'board_alarm',
  title: 'modBOARD alarm',
  description:
    "Ring the person's alarm on the board, with your note: now (leave out at and inMinutes), or once at a time. " +
    'Use it sparingly: when they asked to be told, or something important finished or needs them (a release shipped, a long run done, a blocker). Never for routine progress.',
  inputSchema: {
    type: 'object',
    properties: {
      note: { type: 'string', minLength: 1, maxLength: 200, description: 'Why the person should look.' },
      at: { type: 'string', maxLength: 10, description: 'A time: 18:00, 6pm.' },
      inMinutes: { type: 'number', minimum: 0, maximum: 1440 },
    },
    required: ['note'],
    additionalProperties: false,
  },
  annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: false },
}

// An agent starts the person's timer, the one every board and the Claude
// Code mod show: a number of minutes, with a note saying what it's for, or
// off. Like board_alarm, not offered to Claude Code: the mod gives its own.
const TIMER = {
  name: 'board_timer',
  title: 'modBOARD timer',
  description:
    "Start the person's timer on the board (it replaces the one running), or stop it with off. " +
    'Only when they ask for one: "set a 40 min timer", "time the build for 20 minutes".',
  inputSchema: {
    type: 'object',
    properties: {
      minutes: { type: 'integer', minimum: 1, maximum: 600 },
      note: { type: 'string', maxLength: 200, description: 'What it is for, in a few words.' },
      off: { type: 'boolean', const: true },
    },
    additionalProperties: false,
  },
  annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: false },
}

// The widget's Clock block: set a daily alarm, clear one (or all), or take
// the one-offs now due, so this page rings them and no other does.
const ALARMS = {
  name: 'board_alarms',
  title: 'modBOARD alarms',
  description: "The board page's alarms and timer: set a time (every day, or on some days), clear one or all, take the ones due; start or stop the timer. Only the page calls this; agents use board_alarm and board_timer.",
  inputSchema: {
    type: 'object',
    properties: {
      set: { type: 'string', maxLength: 10 },
      timer: { oneOf: [{ type: 'integer', minimum: 1, maximum: 600 }, { const: 'off' }], description: 'The Timer block: minutes to start it, or "off".' },
      note: { type: 'string', maxLength: 200, description: 'With timer: what it is for.' },
      timerTake: { type: 'integer', description: 'The timer that ran out, by its endsAt: whether this page is the one to ring it.' },
      days: { type: 'array', items: { type: 'integer', minimum: 0, maximum: 6 }, minItems: 1, maxItems: 7, description: 'With set: the days it rings, 0 is Sunday. Left out: every day.' },
      off: { type: 'string', maxLength: 10, description: 'A time, or "all".' },
      take: { type: 'boolean', const: true },
      active: { type: 'string', maxLength: 80, description: 'This page is the one the person is using: alarms sound here.' },
      leave: { type: 'string', maxLength: 80, description: 'This page is closing: it no longer sounds alarms.' },
      ring: { type: 'string', maxLength: 10, description: "A daily alarm's minute this page saw: whether it was stopped, and whether this page sounds it." },
      by: { type: 'string', maxLength: 80, description: 'With ring: this page, as it named itself with active.' },
      stop: { type: 'string', maxLength: 40, description: 'Stop a ring on every display, by its key ("2026-12-04 06:00").' },
    },
    additionalProperties: false,
  },
  annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: false },
  _meta: { ui: { resourceUri: UI_URI, visibility: ['app'] } },
}

// The widget's sync: it can't be told when the board changes, so it asks
// this, which answers the moment the board, the alarms or the task file
// change (or after a few seconds with nothing), with the board when it
// changed. Only the widget calls this.
const CHANGES = {
  name: 'board_changes',
  title: 'modBOARD changes',
  description: "The board page's sync: answers when the board changes, with the board. Only the page calls this.",
  inputSchema: {
    type: 'object',
    properties: { since: { type: 'object', description: 'The stamp the last answer gave.' } },
    additionalProperties: false,
  },
  annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: false },
  _meta: { ui: { resourceUri: UI_URI, visibility: ['app'] } },
}

const RESOURCE = { uri: UI_URI, name: 'modboard_board', title: 'modBOARD', description: 'The board, drawn', mimeType: UI_MIME }

class RpcError extends Error {
  constructor(code, message) {
    super(message)
    this.code = code
  }
}

// One JSON-RPC message in, its response out (null for a notification).
// read({ agent }) → the blocks (lib/block-data.mjs), fresh on every call;
// agent is the app that connected (agentOf: Codex, Claude, Antigravity, or
// null), so a block can show what belongs to it (Limits).
// act({ action, target, text }) → what it did; throws with the board's reason.
// Without act, the server is read-only and offers board_view alone.
// catalog() → every block there is, on or off, for the Blocks list:
// [{ id, title, about, enabled, source }]. arrange(ids) sets which are on,
// in order (lib/ready-blocks.mjs setBlocks). Both optional.
// Which agent an app is, from the name it gives when it connects to board mcp
// (clientInfo.name): Codex, Claude (Claude Code or Desktop: one plan), or
// Antigravity (its panel, lib/sidecar.mjs). Anything else: null, all agents.
export function agentOf(clientName) {
  const n = String(clientName ?? '')
  return /codex/i.test(n) ? 'Codex' : /claude/i.test(n) ? 'Claude' : /antigravity|modboard-sidecar/i.test(n) ? 'Antigravity' : null
}

const pageStamp = () => {
  try {
    return String(fs.statSync(PAGE).mtimeMs)
  } catch {
    return ''
  }
}

// place({ place } | { here: true }) → what it did: sets the weather's place,
// a city looked up at Open-Meteo or this machine's, from its IP. Optional,
// like act and arrange.
// alarms: { set(time), clear(time?), once({ note, at, inMinutes }), take() }
// (lib/alarms.mjs), each → what it did or throws with a code. Optional.
// changes(since) → { changed, stamp }, waiting for a change (lib/sync.mjs
// waitForChange), for the widget's board_changes. Optional.
// look() → the colours, their look and the looks there are, sent with the
// board; setLook(name) picks one, for the widget's board_look. Optional.
export function createMcp({ read, act, catalog, arrange, resize, look, setLook, place, alarms, changes, version, html = () => fs.readFileSync(PAGE, 'utf8') }) {
  const view = async () => {
    const blocks = (await read({ agent })).map(b => safeBlock(b))
    const list = catalog ? catalog() : undefined
    // page: when the page last changed, so a page kept open (a side panel)
    // can reload itself to the new one.
    return { content: [{ type: 'text', text: blocksText(blocks) }], structuredContent: { blocks, ...(list ? { catalog: list } : {}), ...(look ? { look: look() } : {}) }, _meta: { page: pageStamp() } }
  }
  const tools = {
    ...(changes && {
      board_changes: async args => {
        const extra = Object.keys(args).filter(k => k !== 'since')
        if (extra.length) throw new RpcError(-32602, `board_changes takes since (got ${extra.join(', ')})`)
        const r = await changes(args.since)
        const text = { type: 'text', text: r.changed.length ? `changed: ${r.changed.join(', ')}` : 'no change' }
        if (!r.changed.length) return { content: [text], structuredContent: { changed: [], stamp: r.stamp } }
        // Changed: the board comes with the answer, so the widget draws it
        // without asking again.
        const now = await view()
        return { ...now, content: [text], structuredContent: { ...now.structuredContent, changed: r.changed, stamp: r.stamp } }
      },
    }),
    board_view: async args => {
      const extra = Object.keys(args)
      if (extra.length) throw new RpcError(-32602, `board_view takes no arguments (got ${extra.join(', ')})`)
      try {
        return await view()
      } catch (err) {
        return { content: [{ type: 'text', text: `the board could not be read: ${err?.message ?? err}` }], isError: true }
      }
    },
    ...(act && {
      board_act: async args => {
        const extra = Object.keys(args).filter(k => !['action', 'target', 'text', 'accept', 'labels'].includes(k))
        if (extra.length) throw new RpcError(-32602, `board_act takes action, target, text, accept and labels (got ${extra.join(', ')})`)
        let did
        try {
          did = await act(args)
        } catch (err) {
          if (typeof err?.code !== 'number') throw err
          // The board said no: the widget shows why, and the board as it is.
          const now = await view().catch(() => null)
          return { content: [{ type: 'text', text: err.message }], ...(now ? { structuredContent: now.structuredContent } : {}), isError: true }
        }
        const now = await view()
        return { ...now, content: [{ type: 'text', text: did }] }
      },
    }),
    ...(place && {
      board_weather: async args => {
        const extra = Object.keys(args).filter(k => !['place', 'here', 'name'].includes(k))
        if (extra.length) throw new RpcError(-32602, `board_weather takes place or here, and name with place (got ${extra.join(', ')})`)
        if ((args.place === undefined) === (args.here === undefined)) throw new RpcError(-32602, 'board_weather takes place or here')
        if (args.name !== undefined && args.place === undefined) throw new RpcError(-32602, 'board_weather takes name with place')
        let did
        try {
          did = await place(args)
        } catch (err) {
          if (typeof err?.code !== 'number') throw err
          const now = await view().catch(() => null)
          return { content: [{ type: 'text', text: err.message }], ...(now ? { structuredContent: now.structuredContent } : {}), isError: true }
        }
        const now = await view()
        // More than one place is called that: nothing is saved yet.
        if (did?.choices) return { ...now, content: [{ type: 'text', text: 'which one?' }], structuredContent: { ...now.structuredContent, choices: did.choices } }
        return { ...now, content: [{ type: 'text', text: did }] }
      },
    }),
    ...(alarms && {
      board_alarm: async args => {
        const extra = Object.keys(args).filter(k => !['note', 'at', 'inMinutes'].includes(k))
        if (extra.length) throw new RpcError(-32602, `board_alarm takes note, at and inMinutes (got ${extra.join(', ')})`)
        if (args.at !== undefined && args.inMinutes !== undefined) throw new RpcError(-32602, 'board_alarm takes at or inMinutes, not both')
        try {
          const r = alarms.once(args)
          return { content: [{ type: 'text', text: r.now ? `the board rings now: ${r.note}` : `the board rings once at ${r.at}: ${r.note}` }] }
        } catch (err) {
          if (typeof err?.code !== 'number') throw err
          return { content: [{ type: 'text', text: err.message }], isError: true }
        }
      },
      board_timer: async args => {
        const extra = Object.keys(args).filter(k => !['minutes', 'note', 'off'].includes(k))
        if (extra.length) throw new RpcError(-32602, `board_timer takes minutes, note and off (got ${extra.join(', ')})`)
        if ((args.off === true) === (args.minutes !== undefined)) throw new RpcError(-32602, 'board_timer takes minutes (and a note), or off')
        try {
          if (args.off) return { content: [{ type: 'text', text: alarms.timerOff().stopped ? 'the timer is stopped' : 'no timer was running' }] }
          const r = alarms.timer({ minutes: args.minutes, note: args.note ?? '' })
          return { content: [{ type: 'text', text: `the timer runs ${r.timer.min} min, on every board${r.timer.note ? `: ${r.timer.note}` : ''}` }] }
        } catch (err) {
          if (typeof err?.code !== 'number') throw err
          return { content: [{ type: 'text', text: err.message }], isError: true }
        }
      },
      board_alarms: async args => {
        const given = Object.keys(args).filter(k => k !== 'days' && k !== 'note' && k !== 'by')
        if (
          given.length !== 1 ||
          !['set', 'off', 'take', 'timer', 'timerTake', 'active', 'leave', 'ring', 'stop'].includes(given[0]) ||
          (args.days !== undefined && given[0] !== 'set') ||
          (args.note !== undefined && given[0] !== 'timer') ||
          (args.by !== undefined && given[0] !== 'ring') ||
          (given[0] === 'ring' && typeof args.by !== 'string')
        )
          throw new RpcError(-32602, 'board_alarms takes one of set, off, take, timer, timerTake, active, leave, ring (with by) or stop; days only with set, note only with timer')
        let said
        try {
          // Which display sounds an alarm, and a stop for every display.
          if (args.ring !== undefined) {
            const r = alarms.ring(args.ring, args.by)
            return { content: [{ type: 'text', text: JSON.stringify(r) }], structuredContent: { claim: r } }
          }
          for (const k of ['active', 'leave', 'stop'])
            if (args[k] !== undefined) {
              const r = alarms[k](args[k])
              return { content: [{ type: 'text', text: JSON.stringify(r) }], structuredContent: { [k]: r } }
            }
          if (args.timerTake !== undefined) {
            const r = alarms.timerTake(args.timerTake)
            return { content: [{ type: 'text', text: JSON.stringify(r) }], structuredContent: { ring: r.ring } }
          }
          if (args.timer !== undefined) {
            if (args.timer === 'off') alarms.timerOff()
            else alarms.timer({ minutes: args.timer, note: args.note ?? '' })
            const now = await view()
            return { ...now, content: [{ type: 'text', text: args.timer === 'off' ? 'timer stopped' : `timer set for ${args.timer} min` }] }
          }
          if (args.take) {
            const r = alarms.take()
            return { content: [{ type: 'text', text: JSON.stringify(r) }], structuredContent: { taken: r } }
          }
          said = args.set !== undefined ? alarms.set(args.set, args.days ?? null) : alarms.clear(args.off === 'all' ? undefined : args.off)
        } catch (err) {
          if (typeof err?.code !== 'number') throw err
          const now = await view().catch(() => null)
          return { content: [{ type: 'text', text: err.message }], ...(now ? { structuredContent: now.structuredContent } : {}), isError: true }
        }
        const now = await view()
        return { ...now, content: [{ type: 'text', text: said.set ? `alarm set for ${said.set}, ${said.on ?? 'every day'}` : said.off === 'all' ? 'alarms off' : `alarm off for ${said.off.join(', ')}` }] }
      },
    }),
    ...(resize && {
      board_size: async args => {
        const extra = Object.keys(args).filter(k => k !== 'id' && k !== 'size')
        if (extra.length) throw new RpcError(-32602, `board_size takes id and size (got ${extra.join(', ')})`)
        let r
        try {
          r = resize(args.id, args.size ?? null)
        } catch (err) {
          if (typeof err?.code !== 'number') throw err
          const now = await view().catch(() => null)
          return { content: [{ type: 'text', text: err.message }], ...(now ? { structuredContent: now.structuredContent } : {}), isError: true }
        }
        const now = await view()
        return { ...now, content: [{ type: 'text', text: r.size ? `${r.id} is ${r.size} wide` : `${r.id} is back to its usual size` }] }
      },
    }),
    ...(setLook && {
      board_look: async args => {
        const extra = Object.keys(args).filter(k => k !== 'look')
        if (extra.length) throw new RpcError(-32602, `board_look takes look (got ${extra.join(', ')})`)
        try {
          setLook(args.look)
        } catch (err) {
          if (typeof err?.code !== 'number') throw err
          const now = await view().catch(() => null)
          return { content: [{ type: 'text', text: err.message }], ...(now ? { structuredContent: now.structuredContent } : {}), isError: true }
        }
        return { ...(await view()), content: [{ type: 'text', text: `look: ${args.look}` }] }
      },
    }),
    ...(arrange && {
      board_blocks: async args => {
        const extra = Object.keys(args).filter(k => k !== 'enabled')
        if (extra.length) throw new RpcError(-32602, `board_blocks takes enabled (got ${extra.join(', ')})`)
        try {
          arrange(args.enabled)
        } catch (err) {
          if (typeof err?.code !== 'number') throw err
          const now = await view().catch(() => null)
          return { content: [{ type: 'text', text: err.message }], ...(now ? { structuredContent: now.structuredContent } : {}), isError: true }
        }
        const now = await view()
        return { ...now, content: [{ type: 'text', text: `showing ${args.enabled.filter(id => id !== 'tasks').length} blocks` }] }
      },
    }),
  }
  // The buttons' tool is offered only to a host that said, when it
  // connected, that it draws MCP Apps: only its widget can press them. A host
  // that doesn't (a terminal, Antigravity) would hand the tool to the model,
  // which could then act for the person.
  let drawsApps = false
  // Which agent's app this is, from the name it connected with.
  let agent = null
  // Claude Code has the mod, whose own board_alarm rings in the terminal.
  let claudeCode = false
  const canAct = () => !!act && drawsApps
  const canArrange = () => !!arrange && drawsApps
  const canResize = () => !!resize && drawsApps
  const canLook = () => !!setLook && drawsApps
  const canPlace = () => !!place && drawsApps
  // Antigravity's panel (lib/sidecar.mjs) is a display, not an agent: it
  // gets the widget's tools, never an agent's.
  let panel = false
  const canRing = () => !!alarms && !claudeCode && !panel
  const canSetAlarms = () => !!alarms && drawsApps
  const canWait = () => !!changes && drawsApps
  const methods = {
    initialize: params => {
      drawsApps = drawsMcpApps(params?.capabilities)
      agent = agentOf(params?.clientInfo?.name)
      claudeCode = /^claude-code$/i.test(String(params?.clientInfo?.name ?? ''))
      panel = /^modboard-sidecar$/.test(String(params?.clientInfo?.name ?? ''))
      return {
        protocolVersion: PROTOCOLS.includes(params?.protocolVersion) ? params.protocolVersion : PROTOCOLS[1],
        capabilities: { tools: {}, resources: {}, extensions: { 'io.modelcontextprotocol/ui': {} } },
        serverInfo: { name: 'modboard', title: 'modBOARD', version },
        instructions: 'modBOARD is the shared task board for every agent and person on this project. Call board_view to show it; if you have board_panel (Claude Code), call that instead, not both.',
      }
    },
    ping: () => ({}),
    'tools/list': () => ({ tools: [TOOL, ...(canAct() ? [ACT] : []), ...(canArrange() ? [ARRANGE] : []), ...(canResize() ? [SIZE] : []), ...(canLook() ? [LOOK] : []), ...(canPlace() ? [PLACE] : []), ...(canRing() ? [ALARM, TIMER] : []), ...(canSetAlarms() ? [ALARMS] : []), ...(canWait() ? [CHANGES] : [])].map(atPage) }),
    'tools/call': async params => {
      const allowed = { board_act: canAct, board_blocks: canArrange, board_size: canResize, board_look: canLook, board_weather: canPlace, board_alarm: canRing, board_timer: canRing, board_alarms: canSetAlarms, board_changes: canWait }
      const tool = Object.hasOwn(tools, params?.name) && (!Object.hasOwn(allowed, params.name) || allowed[params.name]()) && tools[params.name]
      if (!tool) throw new RpcError(-32602, `no tool "${params?.name}"`)
      const args = params.arguments ?? {}
      if (typeof args !== 'object' || Array.isArray(args)) throw new RpcError(-32602, 'arguments must be an object')
      return tool(args)
    },
    'resources/list': () => ({ resources: [{ ...RESOURCE, uri: uiUri() }] }),
    'resources/read': params => {
      if (!isPageUri(params?.uri)) throw new RpcError(-32602, `no resource "${params?.uri}"`)
      return { contents: [{ uri: params.uri, mimeType: UI_MIME, text: html(), _meta: { ui: { prefersBorder: true } } }] }
    },
  }

  return async function handle(msg) {
    const isRequest = msg && msg.id !== undefined && msg.id !== null
    if (!msg || msg.jsonrpc !== '2.0' || typeof msg.method !== 'string') {
      return isRequest ? { jsonrpc: '2.0', id: msg.id, error: { code: -32600, message: 'invalid request' } } : null
    }
    if (!isRequest) return null // notifications (initialized, cancelled…) need no answer
    const method = Object.hasOwn(methods, msg.method) && methods[msg.method]
    if (!method) return { jsonrpc: '2.0', id: msg.id, error: { code: -32601, message: `no method "${msg.method}"` } }
    try {
      return { jsonrpc: '2.0', id: msg.id, result: await method(msg.params) }
    } catch (err) {
      // JSON-RPC codes are integers; a system error's code ("ENOENT") is not.
      return { jsonrpc: '2.0', id: msg.id, error: { code: Number.isInteger(err?.code) ? err.code : -32603, message: String(err?.message ?? err) } }
    }
  }
}

// Serve one handler on stdin/stdout until stdin closes and every answer
// still being worked out has been written.
export function runStdio(handle, { input = process.stdin, output = process.stdout } = {}) {
  const lines = readline.createInterface({ input, crlfDelay: Infinity })
  const pending = new Set()
  // A host that hangs up mid-reply (EPIPE) ends the session, not the process
  // with an uncaught error.
  let gone = false
  const write = reply => reply && !gone && output.write(JSON.stringify(reply) + '\n')
  return new Promise(resolve => {
    output.on('error', () => {
      gone = true
      lines.close()
    })
    lines.on('line', line => {
      if (!line.trim()) return
      let msg
      try {
        msg = JSON.parse(line)
      } catch {
        return write({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'parse error' } })
      }
      const p = handle(msg).then(write)
      pending.add(p)
      p.finally(() => pending.delete(p))
    })
    lines.on('close', () => Promise.allSettled([...pending]).then(() => resolve()))
  })
}

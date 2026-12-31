// The block contract: what any renderer gets for one block. The localhost
// page, an MCP App and the Claude Code mod all draw from this same shape, so
// nothing here knows about any of them.
//
//   { id, type, schemaVersion, title, status: ready|loading|error, error?,
//     data, updatedAt, actions: [{ id, label, target?, input? }] }
//
// `type` picks the renderer. An action is a name the server knows and checks
// (claim T-005), never a command: a renderer can only ask. `input: 'text'`
// says the action needs a line of text from the person (a note).

import { waitingOn } from './engine.mjs'
import { needsYou } from './needs.mjs'

export const SCHEMA_VERSION = 1

// The views every renderer draws (the widget, the bench, the text for a
// model or a terminal). A block's `type` is one of these; a renderer shows
// any other type as its raw data. A new view is added to each renderer and
// here together (test/renderers.test.mjs checks they agree).
export const VIEW_TYPES = ['tasks', 'line', 'clock', 'timer', 'live']

// v1 is stable. Within v1 a field may be added, never removed, renamed or
// given a new meaning; a renderer ignores fields it doesn't know. Anything
// else is v2, and a renderer shows a block of a version it doesn't speak as
// "needs a newer modBOARD" rather than guess.

const STATUSES = new Set(['ready', 'loading', 'error'])

export function blockData({ id, type, title, status = 'ready', error, data = null, actions = [], now = Date.now() }) {
  if (!id || !type || !title) throw new Error('a block needs an id, a type and a title')
  if (!STATUSES.has(status)) throw new Error(`a block's status is ready, loading or error, not "${status}"`)
  return {
    id,
    type,
    schemaVersion: SCHEMA_VERSION,
    title,
    status,
    ...(status === 'error' ? { error: error || 'failed' } : {}),
    data,
    updatedAt: new Date(now).toISOString(),
    actions: actions.map(({ id, label, target, input }) => ({ id, label, ...(target ? { target } : {}), ...(input === 'text' ? { input } : {}) })),
  }
}

const kindOf = t => (t.labels ?? []).find(l => l.startsWith('kind='))?.slice(5) ?? null

// A task released with a handoff (by its agent, or by the board for one that
// went away): back to todo, its last note the handoff, which says where.
const handedOff = t => t.status === 'todo' && (!!t.notes?.at(-1)?.where || /^HANDOFF:/.test(t.notes?.at(-1)?.text ?? ''))

// Who left it: the last to write a note. One the board wrote, for a session
// that went away, names the agent that went: the last to write before it.
const handedOffBy = t => {
  const notes = t.notes ?? []
  const last = notes.at(-1)
  if (last?.by !== 'board') return last?.by ?? null
  return [...notes].reverse().find(n => n.by !== 'board')?.by ?? null
}

// The board's tasks as one block. Open tasks are listed; done ones are only
// counted. `me` is who the person at this display acts as: claim is offered
// on a task nobody holds and nothing blocks; release and note on one `me`
// holds. Offering is only a hint: the server checks every action again.
// Every action a task can offer, in one table: what its button says, whether
// it needs a line of text, and when it is offered to the person at a
// display. The server's checks (lib/board-actions.mjs) and the widget tool's
// schema (lib/mcp.mjs) read this same table, so a button, its check and its
// schema can't drift apart. A new action is a new row here and its run there.
export const TASK_ACTIONS = {
  // Said as what it does: it gives the task to the person, not to an agent.
  claim: { label: "I'll do it", offered: t => t.status === 'todo' && !(t.waitingOn ?? []).length },
  note: { label: 'Note', input: 'text', offered: (t, me) => !!me && t.status === 'claimed' && t.claim?.owner === me },
  release: { label: 'Release', offered: (t, me) => !!me && t.status === 'claimed' && t.claim?.owner === me },
  // Its text is how the work was checked: done means verified, for a person too.
  done: { label: 'Done', input: 'text', offered: (t, me) => !!me && t.status === 'claimed' && t.claim?.owner === me },
  // On the board, not on a task: its text is the new task's title.
  add: { label: 'Add task', input: 'text', offered: () => false },
  // Takes back a task nobody has started: Undo, in the message after adding one.
  remove: { label: 'Undo', offered: () => false },
}

export const actionsFor = (t, me) =>
  Object.entries(TASK_ACTIONS)
    .filter(([, a]) => a.offered(t, me))
    .map(([id, a]) => ({ id, label: a.label, target: t.id, ...(a.input ? { input: a.input } : {}) }))

// A handoff as the mod's Unfinished group shows it (hooks/blocks/tasks.tsx):
// its points (one per semicolon), where the work is, and the last check that
// passed, said against that place.
const DONE_SHOWN = 20
function handoffOf(t) {
  const note = t.notes?.at(-1)
  if (!note || !/^HANDOFF:/.test(note.text ?? '')) return null
  const points = note.text.replace(/^HANDOFF:\s*/, '').split(';').map(p => p.trim()).filter(Boolean)
  const where = note.where
    ? { branch: note.where.branch || 'detached', commit: note.where.commit || 'no commits', dirty: !!note.where.dirty, worktree: note.where.worktree, ...(note.where.stale ? { stale: true } : {}), ...(note.where.files?.length ? { files: note.where.files } : {}) }
    : null
  const check = [...(t.notes ?? [])].reverse().find(n => n.check)
  let passed = null
  if (check) {
    const w = check.where
    const later = w && note.where && w.commit !== note.where.commit
    const since = w && note.where && !later && note.where.dirty && !w.dirty
    passed = `${check.check.cmd} passed${w ? ` at ${w.commit || 'no commits'}` : ''}${later ? ' (before later changes)' : since ? ', before uncommitted changes' : w?.dirty && !note.where ? ', uncommitted changes' : ''}`
  }
  return { points, ...(where ? { where } : {}), ...(passed ? { check: passed } : {}) }
}

// Why a task nobody holds can't be removed; null, it can be. The engine has the
// last word (engine.remove): only it reads the ledger, for an old claim.
const staysOf = (t, tasks, me) => {
  const other = t.heldBy?.findLast(name => name !== me)
  if (other || t.notes?.length) {
    const who = other ?? handedOffBy(t)
    return who ? `${who === me ? 'you' : who} worked on it` : 'it was worked on'
  }
  const waiting = waitingOn(t, tasks)
  return waiting.length ? `${waiting.join(', ')} ${waiting.length > 1 ? 'wait' : 'waits'} on it` : null
}

// Whether any agent has worked on this board yet: one that isn't the person
// at it holds a task or has written on one. Until then the page says how to
// put one to work.
const isAgent = (name, me) => !!name && name !== me && name !== 'human' && name !== 'board'
export const agentWorked = (tasks, me) => {
  const agent = name => isAgent(name, me)
  return tasks.some(t => agent(t.claim?.owner) || (t.notes ?? []).some(n => agent(n.by)))
}

// Whether any agent has carried on from a handoff yet: one holds a task that
// has one, or wrote on it after. Until then Needs you says how to have one do
// it. An archived task keeps its last note only, so a board old enough to have
// one is past needing to be told.
const handoffTaken = (tasks, me) =>
  tasks.some(t => {
    if (t.archived) return true
    const notes = t.notes ?? []
    const at = notes.findIndex(n => /^HANDOFF:/.test(n.text ?? ''))
    return at >= 0 && (isAgent(t.claim?.owner, me) || notes.slice(at + 1).some(n => isAgent(n.by, me)))
  })

// agents: who is live on the board ([{ name, lastSeen }], engine.agents()),
// for the Agents card; me is marked as you.
// ci, access: those checks' lines, when they are on, for Needs you.
export function tasksBlock(tasks, { now, me, agents, ci, access } = {}) {
  const open = tasks.filter(t => t.status !== 'done')
  // The first of them has the words to tell an agent, until one has done it once.
  const teach = !handoffTaken(tasks, me)
  const partway = open.filter(handedOff).map((t, i) => ({ id: t.id, title: t.title, by: handedOffBy(t), ...(teach && i === 0 ? { say: `pick up ${t.id} from its handoff` } : {}) }))
  return blockData({
    id: 'tasks',
    type: 'tasks',
    title: 'Tasks',
    now,
    data: {
      // Who the display acts as, which it calls "you".
      ...(me ? { me } : {}),
      ...(tasks.length && !agentWorked(tasks, me) ? { noAgentYet: true } : {}),
      counts: {
        inProgress: tasks.filter(t => t.status === 'claimed').length,
        waiting: open.filter(t => t.status === 'todo').length,
        done: tasks.length - open.length,
      },
      tasks: open.map(t => ({
        id: t.id,
        title: t.title,
        status: t.status,
        kind: kindOf(t),
        owner: t.claim?.owner ?? null,
        since: t.claim?.since ?? null,
        // When the claim's lease runs out: a display warns as it nears (the
        // agent stopped working, or stopped renewing).
        expiresAt: t.claim?.expiresAt ?? null,
        waitingOn: t.waitingOn ?? [],
        handedOff: handedOff(t),
        ...(handedOff(t) ? { handedOffBy: handedOffBy(t) } : {}),
        ...(handedOff(t) && handoffOf(t) ? { handoff: handoffOf(t) } : {}),
        // For a display that offers Remove: why it can't be.
        ...(t.status === 'todo' && staysOf(t, tasks, me) ? { stays: staysOf(t, tasks, me) } : {}),
        ring: !!t.ring,
        labels: (t.labels ?? []).filter(l => typeof l === 'string'),
        ...(me && t.claim?.owner === me ? { yours: true, ...(t.accept ? { accept: t.accept } : {}) } : {}),
      })),
      // The newest done first, as the mod's Done group: who finished each, and when.
      done: tasks
        .filter(t => t.status === 'done')
        .sort((a, b) => (b.notes?.at(-1)?.at ?? '').localeCompare(a.notes?.at(-1)?.at ?? ''))
        .slice(0, DONE_SHOWN)
        .map(t => ({ id: t.id, title: t.title, kind: kindOf(t), labels: (t.labels ?? []).filter(l => typeof l === 'string'), by: t.notes?.at(-1)?.by ?? null, at: t.notes?.at(-1)?.at ?? null })),
      // What waits on a person, and what was checked to say so (lib/needs.mjs).
      needs: needsYou({ ci, access, tasks: tasks.length, partway }),
      // Done tasks that ring when done, so a display can ring as one turns done.
      rung: tasks.filter(t => t.status === 'done' && t.ring).map(t => ({ id: t.id, title: t.title, by: t.notes?.at(-1)?.by ?? null })),
      ...(Array.isArray(agents) ? { agents: agents.map(a => ({ name: a.name, lastSeen: a.lastSeen, you: a.name === me })) } : {}),
    },
    actions: open.flatMap(t => actionsFor(t, me)),
  })
}

// A ready-made block's line (lib/ready-blocks.mjs) as a block. ok and empty
// are both ready; every other state is an error that says why.
// A block may add meters (Limits: [{ agent, kind, label, percent, resetsAt?,
// readAt }]): a display that draws bars uses them, any other shows the text,
// which says the same.
// So may a list (To do: items [{ text, priority, depth }]) and the clock's
// alarms ({ times: ['07:30'], once: [{ at, note, due }] }).
// A command's second line may say more than its first, for the Board to draw as
// a card: JSON that names its card. One is known, allowctl's:
//
//   allowctl status --line --card
//   { card: 'access', version: 1, unchecked: ['Cursor'],
//     problems: [{ agent, id, level: 'high' | 'review' | 'tidy', text, detail?, fix }],
//     agents: [{ name, facts: [{ label, text }] }] }
//
// Anything else is null, and the first line shows as it always does. What a
// command prints is not trusted: only these fields pass, as text, to a limit.
const ACCESS_LEVELS = new Set(['high', 'review', 'tidy'])
// The commands `allowctl revoke --ask` can make an agent ask about: a name, the
// risk in a few words, and the ids of the rules that let it. All of them or
// none: a list with a hole would not be the whole choice.
const asksOf = (list, text) => {
  if (!Array.isArray(list) || !list.length || list.length > 60) return {}
  const ask = list.map(a => ({ name: text(a?.name, 40), why: text(a?.why, 60), ids: Array.isArray(a?.ids) ? a.ids : [] }))
  const good = ask.every(a => a.name && a.ids.length && a.ids.length <= 60 && a.ids.every(id => typeof id === 'string' && /^[0-9a-f]{8,64}$/.test(id)))
  return good ? { ask } : {}
}
// allowctl counts the commands it has no name for: "find, nohup and one allowctl
// can't name". Beside named ones they are "1 other"; alone, there is no other.
const unnamed = said =>
  said.replace(/\b(one|\d+) allowctl can['’]t name\b/g, (_, n, at) => {
    const count = n === 'one' ? 1 : Number(n)
    return `${count} ${at ? 'other' : 'unnamed command'}${count === 1 ? '' : 's'}`
  })

export function accessCard(line) {
  let raw
  try {
    raw = JSON.parse(line)
  } catch {
    return null
  }
  if (raw?.card !== 'access' || raw.version !== 1 || !Array.isArray(raw.agents) || !Array.isArray(raw.problems)) return null
  // No control characters: a terminal prints these too (accessLines).
  const text = (v, max) => (typeof v === 'string' ? v.replace(/[\u0000-\u001f\u007f-\u009f]+/g, ' ').trim().slice(0, max) : '')
  const list = (v, max, of) => (Array.isArray(v) ? v : []).slice(0, max).map(of)
  const problems = list(raw.problems, 24, p => ({
    agent: text(p?.agent, 40),
    id: text(p?.id, 40),
    // One it doesn't know is not shown as something that can wait.
    level: ACCESS_LEVELS.has(p?.level) ? p.level : 'review',
    text: text(p?.text, 160),
    detail: unnamed(text(p?.detail, 200)),
    fix: text(p?.fix, 200),
    ...asksOf(p?.ask, text),
    // `allowctl tidy` fixes it.
    ...(p?.tidy === true ? { tidy: true } : {}),
  }))
  const agents = list(raw.agents, 12, a => ({
    name: text(a?.name, 40),
    facts: list(a?.facts, 12, f => ({ label: text(f?.label, 24), text: unnamed(text(f?.text, 300)) })).filter(f => f.label && f.text),
  }))
  // A problem that can't be read must not leave a card that says all is well.
  if (agents.some(a => !a.name) || problems.some(p => !p.agent || !p.text)) return null
  return { problems, agents, unchecked: list(raw.unchecked, 30, n => text(n, 40)).filter(Boolean) }
}

// The card as plain lines, for a terminal (board blocks): how many to fix, each
// problem with its fix, worst first, then the agents with none. The facts,
// and the agents it found but can't check, are left to --json.
const CHECKED_BY = 'Checked by allowctl'
const ACCESS_MARK = { high: '●', review: '●', tidy: '○' }
export function accessLines({ problems, agents }) {
  if (!agents.length && !problems.length) return ['No agents here it can check', CHECKED_BY]
  if (!problems.length) return ['✓ Nothing to fix', CHECKED_BY]
  // The worst thing only, as the page and the panel count it.
  const fix = problems.filter(p => p.level !== 'tidy').length
  const fine = agents.map(a => a.name).filter(n => !problems.some(p => p.agent === n))
  const names = fine.length > 1 ? `${fine.slice(0, -1).join(', ')} and ${fine.at(-1)}` : fine[0]
  return [
    fix ? `${fix} to fix` : `${problems.length} minor issue${problems.length === 1 ? '' : 's'}`,
    ...problems.flatMap(p => [
      `${ACCESS_MARK[p.level]} ${p.level === 'high' ? 'High risk: ' : ''}${p.text}`,
      ...(p.detail ? [`  ${p.detail}`] : []),
      ...(p.fix ? [`  Fix: ${p.fix}`] : []),
    ]),
    ...(fine.length ? [`✓ ${names} ${fine.length > 1 ? 'are' : 'is'} fine`] : []),
    CHECKED_BY,
  ]
}

export function lineBlock({ id, state, text, meters, items, file, alarms, agents, timer, access, place, stale }, { title, now, type = 'line' } = {}) {
  const fine = state === 'ok' || state === 'empty'
  return blockData({
    id,
    type,
    title: title ?? id,
    now,
    status: fine ? 'ready' : 'error',
    error: fine ? undefined : text,
    data: { text, state, ...(Array.isArray(meters) ? { meters } : {}), ...(Array.isArray(items) ? { items, ...(typeof file === 'string' ? { file } : {}) } : {}), ...(alarms && typeof alarms === 'object' ? { alarms } : {}), ...(Array.isArray(agents) ? { agents } : {}), ...(timer !== undefined ? { timer } : {}), ...(access ? { access } : {}), ...(place ? { place } : {}), ...(stale ? { stale } : {}) },
  })
}

// The task file's items, each with the task it is on the board as, if any:
// one under the same words, open or done, so finished work isn't added twice.
// An open one wins, then the newest. Titles are cut where the add action cuts them.
export const TITLE_MAX = 500
export const titleOf = text => String(text ?? '').replace(/\s+/g, ' ').trim().slice(0, TITLE_MAX).trim()
const key = text => titleOf(text).toLowerCase()
export const sameTitle = (a, b) => key(a) === key(b)
// The labels an item brings along: its priority and its kind.
export const labelsOf = i => [i.priority == null ? '' : `P${i.priority}`, i.kind ? `kind=${i.kind.slice(0, 40)}` : ''].filter(Boolean)
export function onBoard(items, tasks) {
  const on = new Map()
  for (const done of [true, false]) for (const t of tasks) if ((t.status === 'done') === done) on.set(key(t.title), t)
  return items.map(i => {
    const t = on.get(key(i.text))
    return t ? { ...i, task: t.id, ...(t.status === 'done' ? { taskDone: true } : {}) } : i
  })
}

// What is wrong with a block, as a list of reasons; empty when it keeps the
// v1 contract. A display runs this on every block before it shows it, so a
// block someone else wrote can only break its own card.
export function checkBlock(b) {
  if (!b || typeof b !== 'object' || Array.isArray(b)) return ['not an object']
  const why = []
  const str = (k, v = b[k]) => (typeof v === 'string' && v.length > 0) || why.push(`${k} is not a string`)
  str('id')
  str('type')
  str('title')
  if (b.schemaVersion !== SCHEMA_VERSION) why.push(`schemaVersion is ${JSON.stringify(b.schemaVersion)}, not ${SCHEMA_VERSION}`)
  if (!STATUSES.has(b.status)) why.push(`status is ${JSON.stringify(b.status)}`)
  if (b.status === 'error') str('error')
  if (typeof b.updatedAt !== 'string' || Number.isNaN(Date.parse(b.updatedAt))) why.push('updatedAt is not a time')
  if (!('data' in b)) why.push('data is missing')
  if (!Array.isArray(b.actions)) why.push('actions is not a list')
  else
    b.actions.forEach((a, i) => {
      if (!a || typeof a.id !== 'string' || !a.id || typeof a.label !== 'string' || !a.label) why.push(`action ${i} needs an id and a label`)
      else if ((a.target !== undefined && typeof a.target !== 'string') || (a.input !== undefined && a.input !== 'text')) why.push(`action ${i} (${a.id}) is malformed`)
    })
  return why
}

// A block as a display may show it: itself when it keeps the contract,
// otherwise an error card that says what is wrong with it.
export function safeBlock(b, { now } = {}) {
  const why = checkBlock(b)
  if (!why.length) return b
  const id = typeof b?.id === 'string' && b.id ? b.id : 'unknown'
  return blockData({ id, type: 'line', title: typeof b?.title === 'string' && b.title ? b.title : id, status: 'error', error: `this block is malformed: ${why.join('; ')}`, now })
}

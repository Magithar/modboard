// What a display may ask the board to do for the person at it: claim, note,
// release or finish one task, by name, add one, or take back one just added. Nothing else, and never a
// command.
//
// Every request is checked twice: here, that it is one the board would offer
// that person on that task right now (lib/block-data.mjs actionsFor), and
// then by the engine itself, whose ownership rules decide in the end.

import { BoardError, KEEP_MS } from './engine.mjs'
import { TASK_ACTIONS, TITLE_MAX, actionsFor, sameTitle, titleOf } from './block-data.mjs'

export const ACTION_IDS = Object.keys(TASK_ACTIONS)

// What each action does, once every check has passed; one per row of
// TASK_ACTIONS, or modBOARD refuses to start.
const RUN = {
  claim: (board, id, me, _, { leaseMs }) => board.claim(id, me, { leaseMs }),
  note: (board, id, me, text) => board.note(id, me, text),
  release: (board, id, me) => board.release(id, me),
  done: (board, id, me, text) => board.done(id, me, text),
  add: (board, _, me, title, { accept, labels }) => board.add(me, { title, accept, labels: labels ?? [], unless: labels && (t => sameTitle(t.title, title)) }),
  // The person at the display: any task nobody has started.
  remove: (board, id, me) => board.remove(id, me, { person: true }),
}
const DID = { claim: 'claimed', note: 'noted on', release: 'released', done: 'finished', add: 'added', remove: 'removed' }
const unrun = ACTION_IDS.filter(id => !RUN[id] || !DID[id])
if (unrun.length) throw new Error(`no run for the action(s) ${unrun.join(', ')}`)
const TASK_ID = /^T-\d{1,6}$/
const NOTE_MAX = TITLE_MAX
// What an item from the task file brings along: its priority and its kind.
const ITEM_LABEL = /^(P\d|kind=[a-z0-9][a-z0-9-]{0,39})$/
const REPEAT_MS = 10 * 60 * 1000
const ADD_REPEAT_MS = 60 * 1000

// The person's last note on the task says the same, within a few minutes.
function repeated(t, me, text) {
  const last = t.notes?.findLast(n => n.by === me)
  return !!last && last.text === text && Date.now() - Date.parse(last.at) < REPEAT_MS
}

// me: the name the person acts under. leaseMs: how long their claim lasts
// unasked: until they finish it or release it.
export function boardActions(board, me, { leaseMs = KEEP_MS } = {}) {
  if (!me) throw new Error('a display acts as someone')
  // The task each title was just added as: a call a host delivers twice adds once.
  const added = new Map()
  async function add(title, accept, labels) {
    const key = JSON.stringify([title, accept, labels])
    for (const [k, a] of added) if (Date.now() - a.at > ADD_REPEAT_MS) added.delete(k)
    if (added.has(key)) return `already added ${(await added.get(key).task).id}`
    const task = RUN.add(board, null, me, title, { accept, labels })
    added.set(key, { at: Date.now(), task })
    try {
      const t = await task
      return `${t.already ? 'already on the board:' : 'added'} ${t.id}`
    } catch (err) {
      added.delete(key)
      throw err
    }
  }
  return async function act({ action, target, text, accept, labels } = {}) {
    if (typeof action !== 'string' || !Object.hasOwn(TASK_ACTIONS, action)) throw new BoardError(2, `no action "${action}"`)
    if (action === 'add' ? target !== undefined : accept !== undefined) throw new BoardError(2, `${action} takes no ${action === 'add' ? 'task id' : 'accept'}`)
    if (action !== 'add' && labels !== undefined) throw new BoardError(2, `${action} takes no labels`)
    if (action !== 'add' && (typeof target !== 'string' || !TASK_ID.test(target))) throw new BoardError(2, `"${target}" is not a task id`)
    if (TASK_ACTIONS[action].input === 'text') {
      if (typeof text !== 'string' || !text.trim()) throw new BoardError(2, `a ${action} needs some text`)
      if (text.length > NOTE_MAX) throw new BoardError(2, `a ${action} is at most ${NOTE_MAX} characters`)
    } else if (text !== undefined) throw new BoardError(2, `${action} takes no text`)

    if (action === 'add') {
      if (accept !== undefined && (typeof accept !== 'string' || accept.length > NOTE_MAX)) throw new BoardError(2, `accept is a text of at most ${NOTE_MAX} characters`)
      if (labels !== undefined && (!Array.isArray(labels) || labels.length > 2 || !labels.every(l => typeof l === 'string' && ITEM_LABEL.test(l)))) throw new BoardError(2, 'labels are a priority (P0) and a kind (kind=bug)')
      return add(titleOf(text), titleOf(accept), labels)
    }

    if (action === 'remove') {
      await RUN.remove(board, target, me)
      // Added again, it is a new task, not a call delivered twice.
      for (const [k, a] of added) if ((await a.task.catch(() => null))?.id === target) added.delete(k)
      return `${DID.remove} ${target}`
    }

    const t = await board.show(target)
    // A host may deliver a call the widget already gave up on, and the person
    // may have asked again: the same claim or note twice is done once.
    if (action === 'claim' && t.status === 'claimed' && t.claim?.owner === me) return `${target} is already yours`
    if (action === 'done' && t.status === 'done' && t.notes?.at(-1)?.by === me) return `${target} is already finished`
    if (!actionsFor(t, me).some(a => a.id === action))
      throw new BoardError(5, t.claim && t.claim.owner !== me ? `${t.id} is held by ${t.claim.owner}` : `can't ${action === 'done' ? 'finish' : action} ${t.id} now`)

    if (action === 'note' && repeated(t, me, text.trim())) return `already noted on ${target}`
    await RUN[action](board, target, me, text?.trim(), { leaseMs })
    return `${DID[action]} ${target}`
  }
}

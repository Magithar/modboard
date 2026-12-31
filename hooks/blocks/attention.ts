import type { Note, Task, Where } from '../../types'

// A CI line that says the run failed, as lib/needs.mjs has it.
export const CI_FAILED = /^(failure|timed_out|startup_failure|action_required)( |$)/

const QUIET_MS = 5 * 60 * 1000

// A task someone released with a handoff, that nobody has picked up yet.
export const handoffWaiting = (t: Task) => t.status === 'todo' && (t.notes.at(-1)?.text.startsWith('HANDOFF:') ?? false)

// The last agent to hand a task off, read from its handoff note. One the
// board wrote, for a session that went away, names the agent that went: the
// last to write anything before it.
export const handedOffBy = (t: Task) => {
  const last = t.notes.at(-1)
  if (last?.by !== 'board') return last?.by ?? ''
  return [...t.notes].reverse().find(n => n.by !== 'board')?.by ?? 'board'
}

// How long since: "12 m", "3 h", "2 d", as the page says it. '' when it can't be told.
export function heldFor(since: string | undefined, now: number) {
  const min = Math.floor((now - Date.parse(since ?? '')) / 60_000)
  if (!(min >= 0)) return ''
  return min < 60 ? `${Math.max(1, min)} m` : min < 1440 ? `${Math.floor(min / 60)} h` : `${Math.floor(min / 1440)} d`
}

// A claim whose lease is nearly out: its agent has stopped working, or stopped
// renewing, for most of a lease.
export const goingQuiet = (t: Task, now: number) =>
  t.status === 'claimed' && t.claim !== null && Date.parse(t.claim.expiresAt) - now < QUIET_MS

// Whether any agent has worked on this board yet, as lib/block-data.mjs has it
// for the page: the person is `human`, and `board` is the board itself.
const isAgent = (name?: string) => !!name && name !== PERSON && name !== 'board'
// A name as the panel says it: "you" is the person, as on the page, and each
// agent its own name, this session's too (the panel's title says which that is).
export const PERSON = 'human'
export const called = (name: string) => (name === PERSON ? 'you' : name)
export const agentWorked = (tasks: Task[]) => tasks.some(t => isAgent(t.claim?.owner) || t.notes.some(n => isAgent(n.by)))

// The last check that passed on a task, if any agent recorded one.
export const lastCheck = (t: Task): Note | undefined => [...t.notes].reverse().find(n => n.check)

// "a1b2c3d, uncommitted changes"; "login @ a1b2c3d".
export const commitOf = (w: Where) => `${w.commit || 'no commits'}${w.dirty ? ', uncommitted changes' : ''}`
export const branchOf = (w: Where) => `${w.branch || 'detached'} @ ${commitOf(w)}${w.stale ? ' · last known, may be stale' : ''}`

// A path under the home directory reads from ~.
export const tilde = (path: string, home: string) => (home && (path === home || path.startsWith(`${home}/`)) ? `~${path.slice(home.length)}` : path)

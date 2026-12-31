// The board's rules, written once. Storage is a Store (see lib/store-file.mjs
// for the contract): the engine reads a snapshot, decides, and commits its
// writes conditionally, each guarded by the version it read. A commit that
// finds a version moved fails as a whole and the engine decides again from a
// fresh snapshot. That is the one property every backend must give: local
// files under a lock, or a database in one transaction.

export class BoardError extends Error {
  constructor(code, message) {
    super(message)
    this.code = code
  }
}

const ATTEMPTS = 50

// A person's claim is theirs until they finish it or give it back: people stop
// for lunch, or for the day, where an agent that goes quiet has crashed. It is
// a claim with a lease too long to run out, so a board read by an older
// modboard keeps it too, and it is tied to no process: closing the terminal
// it was made in doesn't end it.
export const KEEP_MS = 100 * 365 * 24 * 60 * 60 * 1000
export const isKept = claim => (claim?.leaseMs ?? 0) >= KEEP_MS

const clock = iso => new Date(iso).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })

// Notes the board writes begin with these, and displays read them by it.
const MARKER = /^\s*(VERIFIED|HANDOFF|CHECKED):/i
const MARKS_BY = { VERIFIED: 'board done --note', HANDOFF: 'board release --handoff', CHECKED: 'board check' }
// The board writes the marker itself, so text that already starts with it
// ("VERIFIED: tests pass") keeps one, not two.
const bare = (mark, text) => text.replace(new RegExp(`^\\s*${mark}:\\s*`, 'i'), '')

// `holder` (lib/holder.mjs): finds which process holds a claim, and whether it
// is gone. Without one, only leases and presence end claims.
export function createEngine(store, { leaseMs = 15 * 60 * 1000, presenceMs = 3 * 60 * 1000, holder } = {}) {
  async function transact(decide) {
    for (let i = 0; i < ATTEMPTS; i++) {
      const snap = await store.snapshot()
      const tx = newTx(snap, await store.now())
      settle(snap, tx, presenceMs, holder)
      const result = decide(tx)
      if (tx.writes.length || tx.events.length) {
        const committed = await store.commit({ writes: tx.writes, events: tx.events })
        if (!committed.ok) {
          await new Promise(resolve => setTimeout(resolve, 5 + Math.random() * 20))
          continue
        }
      }
      if (tx.refusal) throw tx.refusal
      return result
    }
    throw new BoardError(3, 'the board is busy; try again')
  }

  // A claim keeps the lease length it was given (claim --lease 1h), so every
  // renewal grants the same again; otherwise the board's. Only the owner
  // renews, so the process it calls from is the one that holds the claim.
  const lease = (tx, ms = leaseMs) => new Date(tx.now + ms).toISOString()
  const held = (tx, prev) => {
    const h = holder?.hold(prev, tx.now)
    return h ? { holder: h } : {}
  }
  const renewed = (tx, { holder: prev, ...claim }, ms) => {
    const next = { ...claim, ...(ms ? { leaseMs: ms } : {}), expiresAt: lease(tx, ms ?? claim.leaseMs) }
    return isKept(next) ? next : { ...next, ...(prev ? { holder: prev } : {}), ...held(tx, prev) }
  }
  const stamp = tx => new Date(tx.now).toISOString()

  // Working on the board is a sign of life too, for an agent that registered.
  function seen(tx, actor) {
    const agent = tx.agent(actor)
    if (agent) tx.put('agent', actor, { ...agent, lastSeen: tx.now })
  }

  function owned(tx, id, actor) {
    const t = tx.task(id)
    if (t.status !== 'claimed' || t.claim.owner !== actor) {
      // A claim the board took back: say when and why, so the agent knows to claim again.
      const lost = t.notes.findLast(n => n.by === 'board' && (n.text.includes(`${actor} went quiet`) || n.text.includes(`of ${actor} expired`) || n.text.includes(`${actor} stopped responding`)))
      const when = lost && clock(lost.at)
      const why = lost
        ? `; the board took it back at ${when} (${lost.text.replace(/^HANDOFF:\s*/, '').split(';')[0]}). Claim it again${t.claim ? ' once it is free' : ''}, with --lease for long work`
        : ''
      throw new BoardError(5, `${t.id} is not claimed by ${actor}${t.claim ? ` (owner: ${t.claim.owner})` : ''}${why}`)
    }
    return t
  }

  const keep = ({ leaseMs, holder }) => ({ ...(leaseMs ? { leaseMs } : {}), ...(holder ? { holder } : {}) })

  // Take a task for actor: refused while another agent holds it, or while a
  // task it waits on is not done. Shared by claim and claimNext.
  // `fresh`: refused even where the actor holds it already.
  function take(tx, t, actor, ms, fresh = false) {
    if (t.status === 'done') throw new BoardError(5, `${t.id} is done`)
    if (t.status === 'claimed' && (fresh || t.claim.owner !== actor)) {
      // A lost race is evidence too: keep it in the ledger, not only in a transcript.
      tx.event(actor, 'claim-rejected', t.id, { holder: t.claim.owner })
      tx.refusal = new BoardError(6, `${t.id} is already claimed by ${t.claim.owner}${isKept(t.claim) ? '' : ` until ${clock(t.claim.expiresAt)}`}${t.claim.owner === actor ? `; if that is you, ${isKept(t.claim) ? 'it is still yours' : 'a note or heartbeat renews it'}` : ''}`)
      return null
    }
    if (t.reviewOf && finisher(tx, t.reviewOf) === actor)
      throw new BoardError(11, `${t.id} reviews ${t.reviewOf}, which ${actor} finished; another agent or a person reviews it`)
    const open = waitsOn(tx, t)
    if (open.length) throw new BoardError(9, `${t.id} waits on ${open.join(', ')}; claim it once ${open.length > 1 ? 'they are' : 'that is'} done`)
    const since = t.status === 'claimed' ? t.claim.since : stamp(tx)
    // `heldBy`: everyone who has held it, for whether it can be removed.
    const claimed = { ...t, heldBy: [...new Set([...(t.heldBy ?? []), actor])], status: 'claimed', claim: renewed(tx, { owner: actor, since, ...(t.claim?.owner === actor ? keep(t.claim) : {}) }, ms) }
    tx.put('task', t.id, claimed)
    tx.event(actor, 'claim', t.id)
    seen(tx, actor)
    return claimed
  }

  return {
    // `ready`: only what can be claimed now (waiting, nothing it waits on open).
    // `labels`: only tasks carrying every one of them.
    list: ({ all = false, ready = false, labels = [] } = {}) =>
      transact(tx =>
        tx.tasks().filter(t => (all || t.status !== 'done') && (!ready || isReady(tx, t)) && hasLabels(t, labels)).map(t => withWaits(tx, t)),
      ),

    // An archived task comes back whole, from the store's archive.
    show: async id => {
      const t = await transact(tx => withWaits(tx, tx.task(id)))
      const full = t.archived && store.archived ? await store.archived(t.id) : null
      return full ? { ...full, archived: true } : t
    },

    // Every archived task, whole: for readers of the whole history (board who).
    archived: async () => (store.archived ? (await store.archived()).filter(t => !t.removed) : []),

    // `ring`: the person wants to hear when it is done; a display that can
    // (the Claude mod) rings an alarm then, whoever finished it.
    // `after`: tasks this one waits on; it can't be claimed until they are done.
    // `labels`: "kind=bug", "area=api" or a plain word, to filter by.
    // `unless`: a test for a task that is this one already; with one on the
    // board, nothing is added and that task comes back, marked `already`.
    add: (actor, { title, description = '', accept = '', ring = false, after = [], labels = [], unless }) =>
      transact(tx => {
        const there = unless && (tx.tasks().find(t => t.status !== 'done' && unless(t)) ?? tx.tasks().findLast(unless))
        return there ? { ...there, already: true } : addTask(tx, actor, { title, description, accept, ring, after, labels })
      }),

    // Take back a task nobody has started: never claimed, no notes, nothing
    // waiting on it. An agent takes back only what it added; `person`: any, and
    // one that only they held, and put back with nothing written: a wrong press.
    // What is left is a marker no reader sees, so its ID is never given to
    // another task; it reads as finished to a modboard too old to know it.
    remove: async (id, actor, { person = false } = {}) => {
      const key = String(id).toUpperCase()
      const claimed = (await store.events(0)).some(e => e.type === 'claim' && e.task === key && !(person && e.actor === actor))
      return transact(tx => {
        const t = tx.task(id)
        if (t.status === 'claimed') throw new BoardError(5, `${t.id} is held by ${t.claim.owner}; it can't be removed`)
        if (t.status === 'done') throw new BoardError(5, `${t.id} is done; it stays on the board`)
        if (claimed || t.notes.length) throw new BoardError(5, `${t.id} has been worked on; it can't be removed`)
        const waiting = waitingOn(t, tx.tasks())
        if (waiting.length) throw new BoardError(5, `${waiting.join(', ')} ${waiting.length > 1 ? 'wait' : 'waits'} on ${t.id}; it can't be removed`)
        if (!person && t.createdBy !== actor) throw new BoardError(5, `${t.id} was added by ${t.createdBy ?? 'someone else'}; an agent removes only what it added`)
        tx.put('task', t.id, { ...t, status: 'done', removed: true, notes: [{ at: stamp(tx), by: actor, text: 'removed' }] })
        tx.event(actor, 'remove', t.id)
        return { id: t.id, title: t.title, removed: true }
      })
    },

    // Flag a task to ring when it is done, or (on = false) take the flag off.
    ring: (id, actor, on = true) =>
      transact(tx => {
        const t = tx.task(id)
        if (t.archived) throw new BoardError(5, `${t.id} is done and archived; there is nothing left to ring for`)
        const { ring: _, ...rest } = t
        tx.put('task', t.id, on ? { ...rest, ring: true } : rest)
        tx.event(actor, on ? 'ring' : 'unring', t.id)
        return tx.task(t.id)
      }),

    // `leaseMs`: hold it this long between renewals instead of the board's lease.
    claim: (id, actor, { leaseMs: ms, fresh } = {}) => transact(tx => take(tx, tx.task(id), actor, ms, fresh)),

    // Pick and claim in one step, so agents racing for work never pick the
    // same task: the first ready task (lowest id) carrying every label. A
    // review is not handed to whoever finished the work it reviews. Null when
    // nothing is ready.
    claimNext: (actor, { labels = [], leaseMs: ms } = {}) =>
      transact(tx => {
        const t = tx.tasks().find(t => isReady(tx, t) && hasLabels(t, labels) && !(t.reviewOf && finisher(tx, t.reviewOf) === actor))
        return t ? take(tx, t, actor, ms) : null
      }),

    // Renew every lease this actor holds, and its presence. `leaseMs` sets a
    // new length for each of them from now on.
    heartbeat: (actor, { leaseMs: ms } = {}) =>
      transact(tx => {
        const mine = tx.tasks().filter(t => t.claim?.owner === actor)
        for (const t of mine) tx.put('task', t.id, { ...t, claim: renewed(tx, t.claim, ms) })
        const agent = tx.agent(actor)
        if (agent) tx.put('agent', actor, { ...agent, lastSeen: tx.now })
        return { renewed: mine.map(t => t.id) }
      }),

    note: (id, actor, text) =>
      transact(tx => {
        const t = owned(tx, id, actor)
        const marker = MARKER.exec(text ?? '')
        if (marker)
          throw new BoardError(2, `a note can't start with ${marker[1].toUpperCase()}:, which the board writes itself; use ${MARKS_BY[marker[1].toUpperCase()]} instead`)
        tx.put('task', t.id, { ...t, notes: [...t.notes, { at: stamp(tx), by: actor, text }], claim: renewed(tx, t.claim) })
        tx.event(actor, 'note', t.id)
        seen(tx, actor)
        return tx.task(t.id)
      }),

    // A check that passed on a task you hold: what was run, and where (the
    // worktree, branch and commit it ran at). `ran` says the board ran it itself;
    // false means the agent ran it and reports that it passed.
    check: (id, actor, { cmd, ran = false, where }) =>
      transact(tx => {
        const t = owned(tx, id, actor)
        const note = { at: stamp(tx), by: actor, text: `CHECKED: ${cmd}`, check: { cmd, ran }, ...(where ? { where } : {}) }
        tx.put('task', t.id, { ...t, notes: addNote(t.notes, note), claim: renewed(tx, t.claim) })
        tx.event(actor, 'check', t.id)
        seen(tx, actor)
        return tx.task(t.id)
      }),

    // `where` is the checkout the work sits in, so the next agent can pick it up there.
    release: (id, actor, handoff, where) =>
      transact(tx => {
        const t = owned(tx, id, actor)
        const notes = handoff ? addNote(t.notes, { at: stamp(tx), by: actor, text: `HANDOFF: ${bare('HANDOFF', handoff)}`, ...(where ? { where } : {}) }) : t.notes
        tx.put('task', t.id, { ...t, status: 'todo', claim: null, notes })
        tx.event(actor, 'release', t.id)
        return tx.task(t.id)
      }),

    // Done means verified: the note says how, against the task's acceptance if it has one.
    // `review`: also add a task to review it, for another agent or a person:
    // it waits on this one and is never handed to whoever finished it.
    done: (id, actor, note, { review = false } = {}) =>
      transact(tx => {
        const t = owned(tx, id, actor)
        note = bare('VERIFIED', note ?? '')
        if (!note.trim())
          throw new BoardError(2, `done needs --note saying how you verified ${t.id}` + (t.accept ? ` against: ${t.accept}` : ''))
        tx.put('task', t.id, { ...t, status: 'done', claim: null, notes: [...t.notes, { at: stamp(tx), by: actor, text: `VERIFIED: ${note}` }] })
        tx.event(actor, 'done', t.id)
        const done = tx.task(t.id)
        if (!review) return done
        const r = addTask(tx, actor, {
          title: `Review ${t.id}: ${t.title}`,
          description: `${actor} finished ${t.id} and verified it: ${note}`,
          accept: `${t.id} does what it says${t.accept ? ` (${t.accept})` : ''}; if not, add a task with what to fix`,
          after: [t.id],
          labels: ['kind=review'],
          reviewOf: t.id,
        })
        return { ...done, review: r.id }
      }),

    // Free everything this actor holds and give up its name, e.g. when its session ends.
    releaseAll: (actor, { handoff, session, where } = {}) =>
      transact(tx => {
        const text = `HANDOFF: ${handoff != null ? bare('HANDOFF', handoff) : `${actor} ended without releasing; read the notes above`}`
        const mine = tx.tasks().filter(t => t.claim?.owner === actor)
        for (const t of mine) {
          tx.put('task', t.id, { ...t, status: 'todo', claim: null, notes: addNote(t.notes, { at: stamp(tx), by: actor, text, ...(where ? { where } : {}) }) })
          tx.event(actor, 'release', t.id)
        }
        const agent = tx.agent(actor)
        if (agent && (!session || agent.session === session)) tx.put('agent', actor, null)
        return { released: mine.map(t => t.id) }
      }),

    // Take or keep a name. Refused while another live session holds it, since two
    // sessions under one name would share every claim.
    register: (name, session) =>
      transact(tx => {
        const agent = tx.agent(name)
        // Held as join holds it: a session with no presence ping (Codex) for
        // the lease, not the ping's few minutes, and any session with a claim.
        const held = agent && (tx.now - agent.lastSeen < (agent.presence === false ? leaseMs : presenceMs) || tx.tasks().some(t => t.status === 'claimed' && t.claim.owner === name))
        if (held && agent.session !== session)
          throw new BoardError(7, `the name ${name} is in use by another live session`)
        tx.put('agent', name, { session, lastSeen: tx.now })
        if (agent?.session !== session) tx.event(name, 'register', undefined, { session })
        return { name }
      }),

    // Name a session by what it runs and when it joined: "claude 1", then
    // "claude 2". A session that joined before keeps its name; otherwise it
    // gets the lowest number no session still holds. A held name belongs to a
    // live session, or to one with a claim. A session with no presence ping
    // (Codex, through the CLI) holds its name while it works the board, so
    // only its leases end its claims, never silence.
    join: (kind, session, { presence = true } = {}) =>
      transact(tx => {
        const all = tx.agentsAll()
        const mine = Object.entries(all).find(([, a]) => a.session === session)?.[0]
        const claimed = new Set(tx.tasks().filter(t => t.status === 'claimed').map(t => t.claim.owner))
        const held = (name, a) => claimed.has(name) || tx.now - a.lastSeen < (a.presence === false ? leaseMs : presenceMs)
        let name = mine
        for (let n = 1; !name; n++) if (!all[`${kind} ${n}`] || !held(`${kind} ${n}`, all[`${kind} ${n}`])) name = `${kind} ${n}`
        const agent = tx.agent(name)
        tx.put('agent', name, { session, lastSeen: tx.now, ...(presence ? {} : { presence: false }) })
        if (agent?.session !== session) tx.event(name, 'register', undefined, { session })
        return { name }
      }),

    agents: () =>
      transact(tx => Object.entries(tx.agentsLive(presenceMs, leaseMs)).map(([name, a]) => ({ name, lastSeen: new Date(a.lastSeen).toISOString() }))),

    events: since => store.events(since),
    doctor: () => store.verify(),
  }
}

function addTask(tx, actor, { title, description = '', accept = '', ring = false, after = [], labels = [], reviewOf }) {
  const waits = [...new Set(after.map(a => tx.task(a).id))]
  const id = `T-${String(tx.nextNumber()).padStart(3, '0')}`
  const task = {
    id,
    title,
    description,
    accept,
    ...(ring ? { ring: true } : {}),
    ...(waits.length ? { after: waits } : {}),
    ...(labels.length ? { labels: [...new Set(labels)] } : {}),
    ...(reviewOf ? { reviewOf } : {}),
    status: 'todo',
    claim: null,
    notes: [],
    createdBy: actor,
  }
  tx.put('task', id, task)
  tx.event(actor, 'add', id)
  return task
}

// Add a note. One that records where the work is, with the files it changed,
// takes the file list off earlier notes from the same checkout and branch: a
// branch's changes since it left the main line only grow, so the newest list
// covers them, and a board that kept every list would grow by one per note.
function addNote(notes, note) {
  const w = note.where
  if (!w?.files) return [...notes, note]
  const same = n => n.where?.files && n.where.worktree === w.worktree && n.where.branch === w.branch
  return [...notes.map(n => (same(n) ? { ...n, where: (({ files, ...rest }) => rest)(n.where) } : n)), note]
}

// The tasks t waits on that are not done yet. One that no longer exists
// holds nothing up.
export function waitsOn(tx, t) {
  return (t.after ?? []).filter(id => {
    try {
      return tx.task(id).status !== 'done'
    } catch {
      return false
    }
  })
}

// The tasks that wait on t.
export const waitingOn = (t, tasks) => tasks.filter(o => o.after?.includes(t.id)).map(o => o.id)

// For readers: `waitingOn`, the tasks it still waits on. Worked out each
// read, never stored.
function withWaits(tx, t) {
  const open = t.status === 'done' ? [] : waitsOn(tx, t)
  return open.length ? { ...t, waitingOn: open } : t
}

const isReady = (tx, t) => t.status === 'todo' && !waitsOn(tx, t).length
const hasLabels = (t, labels) => labels.every(l => (t.labels ?? []).includes(l))
// Who finished a task: whoever wrote its verification note.
const finisher = (tx, id) => {
  try {
    return tx.task(id).notes.findLast(n => n.text.startsWith('VERIFIED:'))?.by
  } catch {
    return undefined
  }
}

// Expiry is a real transition, written like any other, so every reader sees it.
// A claim ends when its lease runs out, or sooner when its owner registered a
// session and that session has gone silent (killed outright, so it never said
// goodbye): no presence ping for presenceMs. An owner with no presence ping (a
// plain CLI agent, or Codex) loses it sooner when the process that holds the
// claim is gone (lib/holder.mjs); otherwise the lease alone ends it.
//
// An owner that recorded work on the task (a note or a check) and then went
// away left it partway, though it could write no handoff: the board writes one
// for it, so the task shows as unfinished, with the last place the work was
// seen (the latest note that carries one), marked stale, since the work may
// have moved on after. An owner that recorded nothing leaves it not started.
function settle(snap, tx, presenceMs, holder) {
  for (const t of Object.values(snap.tasks)) {
    if (t.status !== 'claimed') continue
    const agent = snap.agents[t.claim.owner]
    const pinged = agent !== undefined && agent.presence !== false
    // A holder recorded where processes can't be seen (Codex's sandbox) is
    // found by the first reader that can see them.
    const found = !pinged && holder?.resolve?.(t.claim.holder)
    if (found) {
      t.claim = { ...t.claim, holder: found }
      if (!holder.gone(found) && Date.parse(t.claim.expiresAt) >= tx.now) {
        tx.put('task', t.id, t)
        continue
      }
    }
    const silent = pinged && tx.now - agent.lastSeen >= presenceMs
    const exited = !pinged && Boolean(holder?.gone(t.claim.holder))
    if (!silent && !exited && Date.parse(t.claim.expiresAt) >= tx.now) continue
    const owner = t.claim.owner
    const why = silent
      ? `${owner} stopped responding (its session went silent)`
      : exited
        ? `${owner} stopped responding (its process, ${t.claim.holder.name}, exited)`
        : `${owner} went quiet, and its time on the task ran out`
    const worked = t.notes.some(n => n.by === owner && n.at >= t.claim.since)
    const seen = [...t.notes].reverse().find(n => n.where)?.where
    const note = worked
      ? { at: new Date(tx.now).toISOString(), by: 'board', text: `HANDOFF: ${why}; read the notes above`, ...(seen ? { where: { ...seen, stale: true } } : {}) }
      : { at: new Date(tx.now).toISOString(), by: 'board', text: why }
    tx.put('task', t.id, { ...t, status: 'todo', claim: null, notes: addNote(t.notes, note) })
    tx.event('board', 'expire', t.id, silent ? { reason: 'silent' } : exited ? { reason: 'exited' } : {})
  }
}

// T-999 before T-1000: by number, then by the id itself.
const idNumber = id => Number(String(id).replace(/\D/g, '')) || 0
const byId = (a, b) => idNumber(a.id) - idNumber(b.id) || a.id.localeCompare(b.id)

function newTx(snap, now) {
  const pending = new Map()
  const current = (kind, key) => {
    const write = pending.get(`${kind}:${key}`)
    if (write) return write.value ?? undefined
    return (kind === 'task' ? snap.tasks : snap.agents)[key]
  }
  return {
    now,
    events: [],
    refusal: null,
    get writes() {
      return [...pending.values()]
    },
    // Each write carries the version this decision read, not a later one.
    put(kind, key, value) {
      const base = (kind === 'task' ? snap.tasks : snap.agents)[key]
      pending.set(`${kind}:${key}`, { kind, key, value, expect: base?.version ?? 0 })
    },
    event(actor, type, task, extra = {}) {
      this.events.push({ actor, type, task, ...extra })
    },
    task(id) {
      const t = current('task', String(id).toUpperCase())
      if (!t) throw new BoardError(4, `no task ${id}`)
      if (t.removed) throw new BoardError(4, `${t.id} was removed`)
      return t
    },
    tasks() {
      return Object.keys({ ...snap.tasks, ...Object.fromEntries([...pending.values()].filter(w => w.kind === 'task').map(w => [w.key, 1])) })
        .map(id => current('task', id))
        .filter(t => t && !t.removed)
        .sort(byId)
    },
    agent: name => current('agent', name),
    agentsAll: () => ({ ...snap.agents, ...Object.fromEntries([...pending.values()].filter(w => w.kind === 'agent').map(w => [w.key, w.value]).filter(([, v]) => v)) }),
    // Live as join counts it: an agent with no presence ping (Codex) for the lease.
    agentsLive(presenceMs, leaseMs = presenceMs) {
      return Object.fromEntries(Object.entries(snap.agents).filter(([, a]) => now - a.lastSeen < (a.presence === false ? leaseMs : presenceMs)))
    },
    nextNumber() {
      return Math.max(0, ...Object.keys(snap.tasks).map(idNumber)) + 1
    },
  }
}

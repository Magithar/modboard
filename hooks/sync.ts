import type { EngineInterface } from 'claude-code'

// Sync, the mod's side (the board's is lib/sync.mjs): the moment the board,
// the alarms and timer, your settings, or the task file change, read them again. Not what
// they are or how they draw: only when to read.
//
// `board sync --json` names the files; this stamps them every second (a stat
// each, in this process: no CLI runs while nothing changes) and calls the
// reader for each part that changed. Everything is read anyway every 30 s,
// for what changes no file (a lease running out), and the board every 3 s
// when it has no file to watch (a storage block).

export type Part = 'board' | 'alarms' | 'settings' | 'taskfile'
export type Paths = Record<Part, string | null>
// changed: whether its file did, or it is only the fallback's turn.
export type Readers = Record<Part, (changed: boolean) => Promise<unknown>>

export const STAMP_MS = 1_000
export const FALLBACK_MS = 30_000
export const UNWATCHED_MS = 3_000
// The files are asked for again this often: a task.md made since, a board
// made by its first write.
const PATHS_MS = 30_000

type Run = (args: string[]) => Promise<{ ok: boolean; text: string }>

const PARTS: Part[] = ['board', 'alarms', 'settings', 'taskfile']

export async function paths(run: Run): Promise<Paths | null> {
  const out = await run(['sync', '--json']).catch(() => null)
  if (!out?.ok) return null
  try {
    const v = JSON.parse(out.text)
    const one = (x: unknown) => (typeof x === 'string' && x ? x : null)
    return { board: one(v?.board), alarms: one(v?.alarms), settings: one(v?.settings), taskfile: one(v?.taskfile) }
  } catch {
    return null
  }
}

async function mark($: EngineInterface, file: string | null) {
  if (!file) return ''
  const s = await $.fs.stat(file).catch(() => null)
  return s ? `${s.mtimeMs}:${s.size}` : '-'
}

// Starts the doorbell: from now, each part's reader runs when its file
// changes, and on the fallback's schedule.
export async function startSync($: EngineInterface, run: Run, read: Readers) {
  let files = await paths(run)
  let filesAt = await $.clock.now()
  let last: Record<Part, string> | null = null
  let lastFull = filesAt
  let lastBoard = filesAt
  const stamp = async () => {
    const now = await $.clock.now()
    if (!files || now - filesAt > PATHS_MS) {
      files = (await paths(run)) ?? files
      filesAt = now
    }
    const marks = await Promise.all(PARTS.map(p => mark($, files?.[p] ?? null)))
    return Object.fromEntries(PARTS.map((p, i) => [p, marks[i]!])) as Record<Part, string>
  }
  last = await stamp()
  $.clock.every(STAMP_MS, async () => {
    const now = await $.clock.now()
    const marks = await stamp()
    const moved = PARTS.filter(p => last && last[p] !== marks[p])
    const due = new Set<Part>(moved)
    last = marks
    if (now - lastFull >= FALLBACK_MS) {
      lastFull = now
      for (const p of PARTS) due.add(p)
    }
    if (!files?.board && now - lastBoard >= UNWATCHED_MS) due.add('board')
    if (due.has('board')) lastBoard = now
    await Promise.all([...due].map(p => read[p](moved.includes(p)).catch(() => {})))
  })
}

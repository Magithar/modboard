// Sync: how a change reaches every display. Not what the data is (tasks are
// lib/engine.mjs, alarms and the timer lib/alarms.mjs, the task file
// lib/taskfile.mjs), only that it changed, so a display reads it again at
// once instead of on its next poll.
//
// The doorbell is the files themselves: each write to the board, the alarms,
// your settings (colours, blocks) or the task file changes its file's time and size. A stamp of them is
// cheap to take (a stat each, no reading), so it is taken twice a second in
// one process and a change rings every listener:
//
//   board serve   pushes "change" to each open page (GET /api/changes)
//   the mod       takes the same stamp itself (board sync --json names the
//                 files) and re-reads what changed
//
// Some changes touch no file (an agent's lease running out turns it from
// live to quiet), and a board kept elsewhere than files (a storage block:
// lib/load-store.mjs) has no file to watch: displays still read everything
// now and then for those (FALLBACK_MS), and every few seconds when the
// board has no file.

import fs from 'node:fs'
import path from 'node:path'

import { settingsFile } from './ready-blocks.mjs'
import { sharedFile } from './shared.mjs'
import { findTaskFile } from './taskfile.mjs'

export const STAMP_MS = 500
export const FALLBACK_MS = 30_000
// Files are looked up again this often: a task.md made after the display
// opened, a board made by its first write.
const PATHS_MS = 5_000

// The files whose change is news. board is null when the board lives in a
// storage block (config.json names one other than "file"): no file says it
// changed.
export function watchPaths({ boardDir, root }) {
  let store = 'file'
  try {
    store = JSON.parse(fs.readFileSync(path.join(boardDir, 'config.json'), 'utf8'))?.store ?? 'file'
  } catch {}
  return {
    board: boardDir && store === 'file' ? path.join(boardDir, 'board.json') : null,
    alarms: sharedFile(),
    settings: settingsFile(),
    taskfile: root ? (findTaskFile(root) ?? null) : null,
  }
}

// A file that can't be read (no right to, or a file where a folder should
// be) counts as not there: the doorbell never stops the process watching.
const mark = file => {
  if (!file) return ''
  try {
    const s = fs.statSync(file, { throwIfNoEntry: false })
    return s ? `${s.mtimeMs}:${s.size}` : '-'
  } catch {
    return '-'
  }
}

// Each file's mark: { board, alarms, settings, taskfile }, '' for no file, '-' for one
// not there yet.
export const stamp = paths => ({ board: mark(paths.board), alarms: mark(paths.alarms), settings: mark(paths.settings), taskfile: mark(paths.taskfile) })

// Which parts changed between two stamps: ['board', 'taskfile'], or [].
export const changed = (was, now) => Object.keys(now).filter(k => was?.[k] !== now[k])

// One doorbell for a process: listen(fn) calls fn(parts) with the parts
// that changed, and returns a function that stops listening. It stamps
// only while someone listens. paths() gives the files to watch.
export function createSync(paths, { every = STAMP_MS } = {}) {
  const listeners = new Set()
  let timer = null
  let files = null
  let filesAt = 0
  let last = null
  const take = () => {
    if (!files || Date.now() - filesAt > PATHS_MS) {
      try {
        files = paths()
      } catch {
        files ??= { board: null, alarms: null, settings: null, taskfile: null }
      }
      filesAt = Date.now()
    }
    return stamp(files)
  }
  const check = () => {
    const now = take()
    const parts = last ? changed(last, now) : []
    last = now
    if (parts.length) for (const fn of [...listeners]) fn(parts)
  }
  return {
    listen(fn) {
      listeners.add(fn)
      if (!timer) {
        last = take()
        timer = setInterval(check, every)
        timer.unref?.()
      }
      return () => {
        listeners.delete(fn)
        if (!listeners.size && timer) {
          clearInterval(timer)
          timer = null
        }
      }
    },
    // Whether a display can count on the doorbell for the board.
    watchesBoard: () => (take(), !!files.board),
    check,
  }
}

// ── Waiting for a change ────────────────────────────────────────────────────
// For a display that can't be told (the widget in Codex and Claude Desktop,
// Antigravity's panel): it asks board_changes, which answers as soon as a
// file differs from `since` (the stamp the last answer gave), or after
// waitMs with nothing: { changed: ['board'], stamp }. paths are watchPaths'.
export const WAIT_MS = 12_000
export const LOOK_MS = 300

// signal: aborted when the host has gone, so a wait doesn't keep the
// process alive for the rest of waitMs.
export async function waitForChange(paths, since, { waitMs = WAIT_MS, lookMs = LOOK_MS, signal } = {}) {
  const until = Date.now() + waitMs
  let last = since && typeof since === 'object' ? since : stamp(paths)
  for (;;) {
    const now = stamp(paths)
    const parts = changed(last, now)
    if (parts.length || Date.now() >= until || signal?.aborted) return { changed: parts, stamp: now }
    last = now
    await new Promise(r => setTimeout(r, lookMs))
  }
}

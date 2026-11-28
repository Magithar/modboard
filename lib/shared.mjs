// Your own file, shared by every display: ~/.config/modboard/alarms.json,
// beside settings.json. The board page (in the browser, Codex, Claude
// Desktop, Antigravity) and the Claude Code mod all read and write it. It
// holds what is yours, not one project's: the alarms (lib/alarms.mjs) and
// the timer (lib/timer.mjs), each under its own keys. This file only reads
// and writes it, one change at a time; what the keys mean is theirs.
//
// The name is from when it held only alarms; it is kept so nothing set
// before is lost.

import fs from 'node:fs'
import path from 'node:path'

import { settingsFile } from './ready-blocks.mjs'

export const sharedFile = () => path.join(path.dirname(settingsFile()), 'alarms.json')

// The whole file as written, or {} when there is none or it is broken (the
// next change mends it).
export function readShared() {
  try {
    const raw = JSON.parse(fs.readFileSync(sharedFile(), 'utf8'))
    return raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {}
  } catch {
    return {}
  }
}

function write(all) {
  const file = sharedFile()
  fs.mkdirSync(path.dirname(file), { recursive: true })
  const tmp = `${file}.${process.pid}.tmp`
  fs.writeFileSync(tmp, JSON.stringify(all) + '\n')
  fs.renameSync(tmp, file)
}

// change(raw) changes the file's object in place and returns what to answer.
// One change at a time across processes: two displays taking the same
// one-off alarm must not both ring it. A lock left by a process that died
// is old after a few seconds and taken over. Keys change() leaves alone are
// written back as they were.
export function changeShared(change) {
  const lock = `${sharedFile()}.lock`
  fs.mkdirSync(path.dirname(lock), { recursive: true })
  const until = Date.now() + 2_000
  for (;;) {
    try {
      fs.mkdirSync(lock)
      break
    } catch (err) {
      if (err.code !== 'EEXIST') throw err
      try {
        if (Date.now() - fs.statSync(lock).mtimeMs > 5_000) fs.rmSync(lock, { recursive: true, force: true })
      } catch {}
      if (Date.now() > until) throw Object.assign(new Error('the alarms and timer are busy; try again'), { code: 1 })
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 20)
    }
  }
  try {
    const raw = readShared()
    const out = change(raw)
    write(raw)
    return out
  } finally {
    fs.rmSync(lock, { recursive: true, force: true })
  }
}

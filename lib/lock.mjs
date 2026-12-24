// One change at a time to a file, across processes: a lock beside it (mkdir
// is atomic). A lock left by a process that died is old after a few seconds
// and taken over. It carries a token, so a process that stalled past the
// takeover can tell (mine()) it must not write, and never removes the lock
// another process now holds.

import fs from 'node:fs'
import path from 'node:path'

const STALE_MS = 5_000
const WAIT_MS = 2_000

// fn(mine) runs while this process holds the lock; what it returns is
// returned. busy() makes the error thrown when the lock can't be had.
export function withFileLock(file, busy, fn) {
  const lock = `${file}.lock`
  const owner = path.join(lock, 'owner')
  const token = `${process.pid}.${Math.random().toString(36).slice(2)}`
  const mine = () => {
    try {
      return fs.readFileSync(owner, 'utf8') === token
    } catch {
      return false
    }
  }
  fs.mkdirSync(path.dirname(lock), { recursive: true })
  const until = Date.now() + WAIT_MS
  for (;;) {
    try {
      fs.mkdirSync(lock)
      fs.writeFileSync(owner, token)
      break
    } catch (err) {
      if (err.code !== 'EEXIST') throw err
      try {
        if (Date.now() - fs.statSync(lock).mtimeMs > STALE_MS) fs.rmSync(lock, { recursive: true, force: true })
      } catch {}
      if (Date.now() > until) throw busy()
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 20)
    }
  }
  try {
    return fn(mine)
  } finally {
    if (mine()) fs.rmSync(lock, { recursive: true, force: true })
  }
}

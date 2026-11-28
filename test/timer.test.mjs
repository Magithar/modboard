// The timer every display shares (lib/timer.mjs), kept beside the alarms
// in your shared file (lib/shared.mjs) without touching them.

import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { test } from 'node:test'
import assert from 'node:assert/strict'

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'board-timer-'))
process.env.BOARD_SETTINGS_FILE = path.join(dir, 'settings.json')
const { readAlarms, setAlarm, alarmsView } = await import('../lib/alarms.mjs')
const { readTimer, startTimer, stopTimer, takeRing } = await import('../lib/timer.mjs')
const { sharedFile } = await import('../lib/shared.mjs')

const reset = () => fs.rmSync(sharedFile(), { force: true })
const at = (h, m) => new Date(2026, 10, 28, h, m, 0, 0).getTime()

test('the timer: one for every display, it stays up an hour after it ends, then goes', () => {
  reset()
  const t0 = at(9, 0)
  assert.deepEqual(startTimer({ minutes: 25, note: 'the build' }, t0).timer, { endsAt: t0 + 25 * 60_000, min: 25, note: 'the build' })
  assert.equal(readTimer(t0 + 60_000).min, 25)
  // Another replaces it; setting alarms leaves it be.
  startTimer({ minutes: 5 }, t0)
  setAlarm('7:30')
  assert.deepEqual(readTimer(t0), { endsAt: t0 + 5 * 60_000, min: 5 })
  // Each keeps to its own keys in the one file.
  assert.deepEqual(readAlarms().times, ['07:30'])
  assert.equal(alarmsView().timer, undefined)
  // Ended: still there, so every display can say it's up, for an hour.
  assert.equal(readTimer(t0 + 5 * 60_000 + 59 * 60_000).min, 5)
  assert.equal(readTimer(t0 + 5 * 60_000 + 61 * 60_000), null)
  assert.deepEqual(stopTimer(), { timer: null, stopped: true })
  assert.deepEqual(stopTimer(), { timer: null, stopped: false })
  for (const bad of [0, -1, 601, 2.5, 'soon']) assert.throws(() => startTimer({ minutes: bad }), { code: 2 }, String(bad))
})

test('setting or clearing an alarm leaves the timer running', () => {
  reset()
  startTimer({ minutes: 25 })
  setAlarm('6:00')
  assert.equal(readTimer().min, 25)
})

test('a timer that ran out rings once: the first display to ask rings it, no other does', () => {
  reset()
  const t0 = at(9, 0)
  const { endsAt } = startTimer({ minutes: 5 }, t0).timer
  assert.deepEqual(takeRing(endsAt, t0 + 60_000), { ring: false }, 'not before it ends')
  assert.deepEqual(takeRing(endsAt + 1, endsAt + 1), { ring: false }, 'not one since replaced')
  assert.deepEqual(takeRing(endsAt, endsAt + 1_000), { ring: true })
  assert.deepEqual(takeRing(endsAt, endsAt + 2_000), { ring: false }, 'rung already')
  assert.equal(readTimer(endsAt + 2_000).min, 5, 'still shows as up')
  // A new one rings again.
  const next = startTimer({ minutes: 1 }, endsAt + 3_000).timer
  assert.deepEqual(takeRing(next.endsAt, next.endsAt), { ring: true })
})

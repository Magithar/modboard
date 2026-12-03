// The alarms every board and the mod share (lib/alarms.mjs): daily times,
// an agent's one-offs, and taking what's due so only one display rings it.

import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { test } from 'node:test'
import assert from 'node:assert/strict'

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'board-alarms-'))
process.env.BOARD_SETTINGS_FILE = path.join(dir, 'settings.json')
const { addOnce, alarmTime, alarmsFile, alarmsView, clearAlarms, daysLabel, parseDays, readAlarms, ringsOn, setAlarm, soonest, takeDue } = await import('../lib/alarms.mjs')

const reset = () => fs.rmSync(alarmsFile(), { force: true })
const at = (h, m) => new Date(2026, 10, 28, h, m, 0, 0).getTime()

test('times read as people write them, and anything else is not one', () => {
  assert.equal(alarmTime('7:30'), '07:30')
  assert.equal(alarmTime('7:30pm'), '19:30')
  assert.equal(alarmTime('12am'), '00:00')
  assert.equal(alarmTime('19'), '19:00')
  for (const bad of ['25:00', '7:61', '13pm', 'soon', '']) assert.equal(alarmTime(bad), undefined, bad)
  // An agent's bare "1:30" is whichever comes next.
  assert.equal(soonest('1:30', at(12, 0)), '13:30')
  assert.equal(soonest('1:30', at(0, 10)), '01:30')
  assert.equal(soonest('13:30', at(14, 0)), '13:30')
})

test('an alarm in a day rings in a day, not now, though the clock reads the same', () => {
  reset()
  const now = at(10, 0)
  const r = addOnce({ note: 'tomorrow', inMinutes: 1440 }, now)
  assert.notEqual(r.now, true)
  assert.equal(r.at, '10:00')
  assert.equal(r.due, now + 1440 * 60_000)
  // And the minute after it was asked for still isn't due.
  assert.deepEqual(takeDue(now + 60_000).due, [])
})

test('daily alarms: set, listed in order, cleared one at a time or all', () => {
  reset()
  assert.deepEqual(alarmsView(), { times: [], days: {}, once: [] })
  setAlarm('19:30')
  assert.deepEqual(setAlarm('7:30').times, ['07:30', '19:30'])
  assert.deepEqual(setAlarm('07:30').times, ['07:30', '19:30'], 'no twice')
  assert.throws(() => setAlarm('later'), { code: 2 })
  assert.deepEqual(clearAlarms('7:30').times, ['19:30'])
  assert.throws(() => clearAlarms('nope'), { code: 2 })
  assert.deepEqual(clearAlarms().times, [])
})

test('an alarm can ring on some days; setting its time again keeps them', () => {
  reset()
  assert.deepEqual(parseDays('mon-fri'), [1, 2, 3, 4, 5])
  assert.deepEqual(parseDays('weekends'), [0, 6])
  assert.deepEqual(parseDays('fri-mon'), [0, 1, 5, 6])
  assert.deepEqual(parseDays('mon wed,friday'), [1, 3, 5])
  assert.equal(parseDays('daily'), null)
  assert.equal(parseDays('sun-sat'), null, 'all seven is every day')
  assert.equal(parseDays('funday'), undefined)
  const weekday = setAlarm('6:45', [1, 2, 3, 4, 5])
  assert.equal(weekday.on, 'weekdays')
  assert.deepEqual(weekday.days, { '06:45': [1, 2, 3, 4, 5] })
  assert.equal(setAlarm('6:45').on, 'weekdays', 'no days given keeps them')
  assert.equal(setAlarm('6:45', null).on, 'every day', 'null is every day again')
  setAlarm('9:00', [6, 0])
  assert.equal(daysLabel(readAlarms().days['09:00']), 'weekends')
  assert.equal(daysLabel([1, 3, 5]), 'Mon, Wed, Fri')
  assert.throws(() => setAlarm('9:00', []), { code: 2 })
  assert.throws(() => setAlarm('9:00', [7]), { code: 2 })
  const saturday = new Date(2026, 10, 28, 9, 0).getTime()
  assert.equal(ringsOn('09:00', readAlarms().days, saturday), true)
  assert.equal(ringsOn('09:00', { '09:00': [1, 2, 3, 4, 5] }, saturday), false)
  assert.equal(ringsOn('07:30', readAlarms().days, saturday), true, 'no days: every day')
  assert.deepEqual(clearAlarms('9:00').days, {}, 'off takes its days too')
})

test("an agent's one-off: needs a note, rings now at most once a minute, or later", () => {
  reset()
  const now = at(10, 0)
  assert.throws(() => addOnce({ note: ' ' }, now), { code: 2 })
  assert.deepEqual(addOnce({ note: 'release shipped' }, now), { now: true, at: '10:00', note: 'release shipped' })
  assert.throws(() => addOnce({ note: 'again' }, now + 10_000), { code: 5 })
  const later = addOnce({ note: 'run done', inMinutes: 5 }, now + 10_000)
  assert.equal(later.at, '10:05')
  assert.equal(later.due, now + 10_000 + 5 * 60_000)
  assert.equal(addOnce({ note: 'standup', at: '6pm' }, now).due, at(18, 0))
  assert.throws(() => addOnce({ note: 'x', at: 'soon' }, now), { code: 2 })
  assert.deepEqual(readAlarms().once.map(r => r.note), ['release shipped', 'run done', 'standup'])
})

test('taking what is due: once, by the first display; an hour late is missed', () => {
  reset()
  const now = at(10, 0)
  addOnce({ note: 'old', at: '8:30' }, at(8, 0))
  addOnce({ note: 'now' }, now)
  addOnce({ note: 'later', inMinutes: 30 }, now)
  const first = takeDue(now + 1000)
  assert.deepEqual(first.due.map(r => r.note), ['now'])
  assert.deepEqual(first.missed.map(r => r.note), ['old'])
  assert.deepEqual(takeDue(now + 2000), { due: [], missed: [] }, 'nothing left for a second display')
  assert.deepEqual(readAlarms().once.map(r => r.note), ['later'])
  // Clearing a time clears a one-off at it too.
  assert.deepEqual(clearAlarms('10:30').once, [])
})

test('a broken file reads as no alarms, and the next write mends it', () => {
  fs.writeFileSync(alarmsFile(), '{nope')
  assert.deepEqual(alarmsView(), { times: [], days: {}, once: [] })
  assert.deepEqual(setAlarm('6:00').times, ['06:00'])
})


test('a process that stalled past the lock takeover writes nothing and leaves the new holder its lock', async () => {
  reset()
  const { changeShared } = await import('../lib/shared.mjs')
  const lock = `${alarmsFile()}.lock`
  assert.throws(
    () =>
      changeShared(raw => {
        // Meanwhile another process took the lock over as stale.
        fs.writeFileSync(path.join(lock, 'owner'), 'someone-else')
        raw.lost = true
      }),
    { code: 1 },
  )
  assert.equal(fs.readFileSync(path.join(lock, 'owner'), 'utf8'), 'someone-else', 'their lock is still theirs')
  assert.equal(readAlarms().lost, undefined)
  assert.equal(JSON.parse(fs.existsSync(alarmsFile()) ? fs.readFileSync(alarmsFile(), 'utf8') : '{}').lost, undefined, 'nothing written')
  fs.rmSync(lock, { recursive: true, force: true })
})

test('a daily alarm sounds in the chat in use alone, and a stop anywhere holds for every display that day', async () => {
  reset()
  const { claimRing, leaveActive, ringKey, setActive, stopRing } = await import('../lib/alarms.mjs')
  const six = at(6, 0)
  // No chat in use: the first to see the minute sounds it, the rest show it.
  assert.deepEqual(claimRing('6:00', 'a', six), { key: ringKey('06:00', six), stopped: false, sound: true })
  assert.equal(claimRing('6:00', 'b', six).sound, false)
  assert.equal(claimRing('6:00', 'a', six).sound, true)
  // The chat in use sounds it, whoever asks first.
  setActive('b') // now: the listing reads the real clock
  assert.equal(claimRing('6:00', 'a', six).sound, false)
  assert.equal(claimRing('6:00', 'b', six).sound, true)
  assert.equal(alarmsView().active, 'b')
  // Stopped once: every display, and any chat opened later, reads it stopped.
  stopRing(ringKey('06:00', six))
  assert.deepEqual(claimRing('6:00', 'c', six), { key: ringKey('06:00', six), stopped: true, sound: false })
  assert.deepEqual(alarmsView().rang, { key: ringKey('06:00', six), stopped: true })
  // Tomorrow's ring is its own.
  const tomorrow = six + 24 * 60 * 60_000
  assert.equal(claimRing('6:00', 'b', tomorrow).stopped, false)
  // A chat closing gives up the ring; a chat not used in a day holds it no more.
  leaveActive('b')
  assert.equal(alarmsView().active, undefined)
  setActive('a', six)
  assert.equal(claimRing('6:00', 'z', six + 49 * 60 * 60_000).sound, true)
})

test('an alarm taken to ring is marked rung, so the other displays show it and one stop ends it', async () => {
  reset()
  const { ringKey, setOnce, stopRing } = await import('../lib/alarms.mjs')
  const before = at(6, 0)
  assert.equal(setOnce('6:05', before).single, true)
  const taken = takeDue(at(6, 5))
  assert.equal(taken.due.length, 1)
  assert.equal(taken.key, ringKey('06:05', at(6, 5)))
  assert.deepEqual(alarmsView().rang, { key: taken.key, stopped: false })
  stopRing(taken.key)
  assert.deepEqual(alarmsView().rang, { key: taken.key, stopped: true })
  // Rung once: gone, not carried into tomorrow.
  assert.deepEqual(alarmsView().once, [])
})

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


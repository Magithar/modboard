// The timer: one countdown for every display. Started on the board page, in
// the Claude Code mod, or by an agent (board_timer), it shows and rings on
// all of them. Kept in your shared file (lib/shared.mjs) as
//
//   timer: { endsAt: ms, min: 25, note?: 'the build' }   or null
//
// It rings once, on the first display that watched it run down and asks
// (takeRing): not once per display. One that ended while nothing was open
// just says so. It stays, "25 min up", until stopped or
// another starts, and goes an hour after it ended. Nothing here plays a
// sound or draws: that is the display's.

import { changeShared, readShared } from './shared.mjs'

export const TIMER_MAX = 600
// How long a timer that ran out still shows as up.
export const UP_MS = 60 * 60_000

const clean = t =>
  t && Number.isFinite(t.endsAt) && Number.isFinite(t.min) && t.min > 0
    ? { endsAt: t.endsAt, min: t.min, ...(t.note ? { note: String(t.note).slice(0, 200) } : {}), ...(t.rang === true ? { rang: true } : {}) }
    : null

// The timer as a display shows it: null once it has been up an hour.
export const timerView = (timer, now = Date.now()) => (timer && now - timer.endsAt <= UP_MS ? timer : null)

export const readTimer = (now = Date.now()) => timerView(clean(readShared().timer), now)

// Start one for this many minutes (1 to 600), with a note or none. It
// replaces the one running.
export function startTimer({ minutes, note }, now = Date.now()) {
  const min = Number(minutes)
  if (!Number.isFinite(min) || min < 1 || min > TIMER_MAX || Math.round(min) !== min)
    throw Object.assign(new Error(`a timer is a whole number of minutes, 1 to ${TIMER_MAX}`), { code: 2 })
  const why = String(note ?? '').trim().slice(0, 200)
  return changeShared(raw => {
    raw.timer = { endsAt: now + min * 60_000, min, ...(why ? { note: why } : {}) }
    return { timer: raw.timer }
  })
}

export function stopTimer() {
  return changeShared(raw => {
    const was = clean(raw.timer)
    raw.timer = null
    return { timer: null, stopped: !!was }
  })
}

// A display saw the timer ending at endsAt run out: true for the first to
// ask, which rings it; false for every other, and for a timer since
// stopped or replaced.
export function takeRing(endsAt, now = Date.now()) {
  const t = readTimer(now)
  if (!t || t.endsAt !== endsAt || t.rang || t.endsAt > now) return { ring: false }
  return changeShared(raw => {
    const cur = clean(raw.timer)
    if (!cur || cur.endsAt !== endsAt || cur.rang) return { ring: false }
    raw.timer = { ...cur, rang: true }
    return { ring: true }
  })
}

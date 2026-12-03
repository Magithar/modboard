// The alarms, one list for every display: the board page (in the browser,
// Codex, Claude Desktop, Antigravity) and the Claude Code mod all read and
// set them, in your shared file (lib/shared.mjs), as
//
//   { times: ['07:30', '18:00'],          rings at each, every day unless
//     days: { '07:30': [1, 2, 3, 4, 5] }, it names its days (0 is Sunday)
//     once: [{ at, note, due }],          an agent's: rings once, then goes
//     lastNow: ms }                       when an agent last rang one now
//
// A file from before days, or a reader that doesn't know them, has every
// time ring every day.
//
// Every open display rings a daily time itself. A one-off is taken from the
// file by the first display to see it due (takeDue), so it rings once, not
// once per display. Nothing here plays a sound: that is the display's.

import { changeShared, readShared, sharedFile } from './shared.mjs'

export const alarmsFile = sharedFile

// A one-off whose time passed this long ago (the machine slept, or nothing
// was open) is missed: said, not rung late.
export const MISSED_MS = 60 * 60_000
// An agent may ring now at most this often, so a chatty one can't drown you.
export const AGENT_RING_MS = 60_000

const pad = n => String(n).padStart(2, '0')
export const hhmm = ms => {
  const d = new Date(ms)
  return `${pad(d.getHours())}:${pad(d.getMinutes())}`
}

// "7:30", "07:30", "7:30pm", "19:30" → "07:30"; anything else → undefined.
export function alarmTime(text) {
  const m = String(text ?? '').trim().toLowerCase().replace(/\s*:\s*/, ':').match(/^(\d{1,2})(?::(\d{2}))?\s*(am|pm)?$/)
  if (!m) return undefined
  let h = Number(m[1])
  const min = Number(m[2] ?? '0')
  if (m[3]) {
    if (h < 1 || h > 12) return undefined
    h = (h % 12) + (m[3] === 'pm' ? 12 : 0)
  }
  if (h > 23 || min > 59) return undefined
  return `${pad(h)}:${pad(min)}`
}

export const alarmList = text => [...new Set(String(text ?? '').split(',').map(alarmTime).filter(Boolean))].sort()

// An agent's "1:30" with no am or pm: whichever of 01:30 and 13:30 comes
// next, since a one-off means the next one. "13:30", "0:15", "6pm" say which.
export function soonest(text, now) {
  const at = alarmTime(text)
  const bare = String(text ?? '').trim().match(/^([1-9]|1[0-2])(?::\d{2})?$/)
  if (!at || !bare) return at
  const [h, m] = at.split(':').map(Number)
  const other = `${pad((h + 12) % 24)}:${pad(m)}`
  return dueAt(at, now) <= dueAt(other, now) ? at : other
}

// The next time the clock reads `at`, from now, in ms.
export function dueAt(at, now) {
  const [h, m] = at.split(':').map(Number)
  const d = new Date(now)
  d.setHours(h, m, 0, 0)
  if (d.getTime() <= now) d.setDate(d.getDate() + 1)
  return d.getTime()
}

// Days: 0 is Sunday, as Date.getDay. A time with all seven, or none, has no
// entry: it rings every day.
export const DAY_NAMES = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat']
const dayList = list => [...new Set((Array.isArray(list) ? list : []).filter(d => Number.isInteger(d) && d >= 0 && d <= 6))].sort((a, b) => a - b)
const cleanDays = (days, times) => {
  const out = {}
  for (const t of times) {
    const d = dayList(days?.[t])
    if (d.length && d.length < 7) out[t] = d
  }
  return out
}

// "mon-fri", "weekdays", "weekends", "mon,wed,fri", "daily" → [1, 2, 3, 4, 5]
// and the like; every day → null. Anything else → undefined.
export function parseDays(text) {
  const said = String(text ?? '').trim().toLowerCase()
  if (!said || /^(daily|every ?day|all)$/.test(said)) return null
  if (said === 'weekdays') return [1, 2, 3, 4, 5]
  if (said === 'weekends') return [0, 6]
  const day = w => DAY_NAMES.indexOf(w.slice(0, 3))
  const out = []
  for (const part of said.split(/[\s,]+/).filter(Boolean)) {
    const range = part.match(/^([a-z]+)-([a-z]+)$/)
    if (range) {
      let a = day(range[1])
      const b = day(range[2])
      if (a < 0 || b < 0) return undefined
      for (;;) {
        out.push(a)
        if (a === b) break
        a = (a + 1) % 7
      }
    } else if (day(part) >= 0 && /^[a-z]{3,9}$/.test(part)) out.push(day(part))
    else return undefined
  }
  const d = dayList(out)
  return d.length === 7 ? null : d
}

// What a person reads: "every day", "weekdays", "weekends", "Mon, Wed, Fri".
export function daysLabel(days) {
  const d = dayList(days)
  if (!d.length || d.length === 7) return 'every day'
  if (d.join() === '1,2,3,4,5') return 'weekdays'
  if (d.join() === '0,6') return 'weekends'
  const order = [1, 2, 3, 4, 5, 6, 0]
  return order.filter(x => d.includes(x)).map(x => DAY_NAMES[x][0].toUpperCase() + DAY_NAMES[x].slice(1)).join(', ')
}

// Whether a time rings on this date's day.
export const ringsOn = (at, days, ms) => {
  const d = days?.[at]
  return !Array.isArray(d) || !d.length || d.includes(new Date(ms).getDay())
}

const clean = raw => ({
  times: Array.isArray(raw?.times) ? alarmList(raw.times.join(',')) : [],
  days: Array.isArray(raw?.times) ? cleanDays(raw.days, alarmList(raw.times.join(','))) : {},
  once: Array.isArray(raw?.once)
    ? raw.once
        .filter(r => r && alarmTime(r.at) && Number.isFinite(r.due))
        .map(r => ({ at: alarmTime(r.at), note: String(r.note ?? '').slice(0, 200), due: r.due }))
        .sort((a, b) => a.due - b.due)
    : [],
  lastNow: Number.isFinite(raw?.lastNow) ? raw.lastNow : 0,
})

export const readAlarms = () => clean(readShared())

// A change to the alarms alone: the timer, kept in the same file, is
// written back as it was.
const locked = change =>
  changeShared(raw => {
    const all = clean(raw)
    const out = change(all)
    Object.assign(raw, all)
    return out
  })

// What a display shows: the times, their days, and the one-offs, soonest
// first.
export const alarmsView = () => {
  const { times, days, once } = readAlarms()
  return { times, days, once, ...ringView() }
}

const notTime = text => Object.assign(new Error(`"${text}" is not a time; try 7:30, 19:30 or 7:30pm`), { code: 2 })

// Ring at this time: every day, or on these days (an array, 0 is Sunday).
// No days given keeps the days it had, so setting a time again (the Claude
// Code mod does) doesn't turn a weekday alarm into a daily one.
export function setAlarm(text, days) {
  const at = alarmTime(text)
  if (!at) throw notTime(text)
  if (days !== undefined && days !== null && (!Array.isArray(days) || !dayList(days).length || dayList(days).length !== days.length))
    throw Object.assign(new Error('days are numbers 0 (Sunday) to 6 (Saturday), at least one'), { code: 2 })
  return locked(all => {
    all.times = [...new Set([...all.times, at])].sort()
    if (days !== undefined) all.days = cleanDays({ ...all.days, [at]: days ?? [] }, all.times)
    return { set: at, on: daysLabel(all.days[at]), ...view(all) }
  })
}

// A person's alarm with no days: it rings once, at the next time the clock
// reads it, then goes, as an agent's one-off does. Repeating is asked for
// with days (setAlarm), so an alarm never carries on into tomorrow unasked.
export function setOnce(text, now = Date.now()) {
  const at = alarmTime(text)
  if (!at) throw notTime(text)
  const due = dueAt(at, now)
  return locked(all => {
    all.once = all.once.filter(r => !(r.at === at && !r.note))
    all.once.push({ at, note: '', due })
    all.once.sort((a, b) => a.due - b.due)
    return { ...view(all), at, single: true, due }
  })
}

// Off: every alarm (no times), or the ones at these times, daily or once.
export function clearAlarms(text) {
  const drop = text === undefined || text === '' ? null : alarmList(text)
  if (drop && !drop.length) throw notTime(text)
  return locked(all => {
    all.times = drop ? all.times.filter(t => !drop.includes(t)) : []
    all.days = cleanDays(all.days, all.times)
    all.once = drop ? all.once.filter(r => !drop.includes(r.at)) : []
    return { off: drop ?? 'all', ...view(all) }
  })
}

// An agent's alarm, always with a note: now (no at and no inMinutes), at a
// time, or in some minutes. Now is due at once, for the next display to ring.
export function addOnce({ note, at, inMinutes }, now = Date.now()) {
  const why = String(note ?? '').trim()
  if (!why) throw Object.assign(new Error('an alarm needs a note saying why the person should look'), { code: 2 })
  // `due` stays undefined for now. In minutes is counted from now, not read
  // back off the clock: a day from now reads the same time as now.
  let time
  let due
  if (at !== undefined && at !== '') {
    time = soonest(String(at), now)
    if (!time) throw notTime(at)
    if (time !== hhmm(now)) due = dueAt(time, now)
  } else if (inMinutes !== undefined) {
    const m = Number(inMinutes)
    if (!Number.isFinite(m) || m < 0 || m > 24 * 60) throw Object.assign(new Error('inMinutes is a number of minutes, up to a day'), { code: 2 })
    if (m >= 1) {
      due = now + Math.round(m) * 60_000
      time = hhmm(due)
    }
  }
  return locked(all => {
    if (due === undefined) {
      if (now - all.lastNow < AGENT_RING_MS)
        throw Object.assign(new Error(`the alarm rang ${Math.round((now - all.lastNow) / 1000)} s ago; ring only for what needs the person, and not twice in a minute`), { code: 5 })
      all.lastNow = now
      all.once.push({ at: hhmm(now), note: why, due: now })
      return { now: true, at: hhmm(now), note: why }
    }
    all.once.push({ at: time, note: why, due })
    all.once.sort((a, b) => a.due - b.due)
    return { at: time, note: why, due }
  })
}

// The one-offs that are due, taken from the file so no other display rings
// them too, and the ones missed (due over an hour ago), taken as well.
export function takeDue(now = Date.now()) {
  if (!readAlarms().once.some(r => r.due <= now)) return { due: [], missed: [] }
  return locked(all => {
    const due = all.once.filter(r => r.due <= now && now - r.due <= MISSED_MS)
    const missed = all.once.filter(r => now - r.due > MISSED_MS)
    all.once = all.once.filter(r => r.due > now)
    // Rung: the other displays show it (quietly) and a stop in any ends it.
    if (!due.length) return { due, missed }
    const key = ringKey(hhmm(now), now)
    all.rang = { key, stopped: false }
    return { due, missed, key }
  })
}

const view = all => ({ times: all.times, days: all.days, once: all.once })

// ── Which chat rings ────────────────────────────────────────────────────────
// A daily alarm shows on every display, but sounds in one: the chat the
// person last used (a prompt, a press, /board), kept here as `active`. A chat
// that ends gives it up; one not used in a day no longer holds it. With no
// active chat, the first display to see the minute sounds it.
//
// Each day's ring is `rang`, under its own key ("2026-12-04 06:00"), so a stop
// today never silences tomorrow: stopped in one display, every display goes
// quiet (sync reads the file the moment it changes), and a chat opened later
// in the minute never rings it.
export const ACTIVE_MS = 24 * 60 * 60_000

const day = ms => {
  const d = new Date(ms)
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}
export const ringKey = (at, now = Date.now()) => `${day(now)} ${at}`

const activeOf = (raw, now) =>
  raw.active && typeof raw.active.id === 'string' && Number.isFinite(raw.active.at) && now - raw.active.at < ACTIVE_MS ? raw.active.id : null

// This chat is the one the person is using.
export function setActive(id, now = Date.now()) {
  if (!id) throw Object.assign(new Error('usage: board alarm --active <session>'), { code: 2 })
  return changeShared(raw => {
    raw.active = { id: String(id), at: now }
    return { active: String(id) }
  })
}

// This chat is closing: it no longer holds the ring.
export function leaveActive(id) {
  return changeShared(raw => {
    if (raw.active?.id === String(id)) delete raw.active
    return { active: activeOf(raw, Date.now()) }
  })
}

// A display saw a daily alarm's minute: whether it was stopped already, and
// whether this display sounds it (the active chat; with none, the first).
export function claimRing(at, id, now = Date.now()) {
  const time = alarmTime(at)
  if (!time) throw notTime(at)
  const key = ringKey(time, now)
  return changeShared(raw => {
    const was = raw.rang?.key === key ? raw.rang : null
    if (was?.stopped) return { key, stopped: true, sound: false }
    const active = activeOf(raw, now)
    const sound = active ? active === String(id) : !was?.sounder || was.sounder === String(id)
    raw.rang = { key, stopped: false, ...(was?.sounder ? { sounder: was.sounder } : sound ? { sounder: String(id) } : {}) }
    return { key, stopped: false, sound }
  })
}

// Stopped in one display: stopped in all.
export function stopRing(key) {
  if (!key) throw Object.assign(new Error('usage: board alarm --stop "<day> <time>"'), { code: 2 })
  return changeShared(raw => {
    raw.rang = { key: String(key), stopped: true }
    return { key: String(key), stopped: true }
  })
}

// What a display needs to know about rings: today's ring, and whether it is
// the active chat (a one-off sounds there alone, as a daily alarm does).
export const ringView = (now = Date.now()) => {
  const raw = readShared()
  const active = activeOf(raw, now)
  // Only what is there, so a listing with neither reads as before.
  return {
    ...(raw.rang && typeof raw.rang.key === 'string' ? { rang: { key: raw.rang.key, stopped: !!raw.rang.stopped } } : {}),
    ...(active ? { active } : {}),
  }
}
